"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeConversationFlowEngine = void 0;
const crypto_1 = require("crypto");
class ConversationFlowEngine {
    constructor(sock, options = {}) {
        this.sock = sock;
        this.flows = new Map();
        this.sessions = new Map();
        this.options = {
            sessionTTL: options.sessionTTL ?? 30 * 60 * 1000,
            storage: options.storage,
            onStepComplete: options.onStepComplete,
            onFlowComplete: options.onFlowComplete,
            onFlowTimeout: options.onFlowTimeout,
            ...options
        };
        if (this.options.storage) {
            this.loadSessions();
        }
        this.startCleanupInterval();
    }
    defineFlow(flowDef) {
        const flow = {
            id: flowDef.id,
            name: flowDef.name,
            steps: flowDef.steps.map((step, idx) => ({
                id: step.id ?? `step_${idx}`,
                prompt: step.prompt,
                validator: step.validator ?? (() => ({ valid: true })),
                transformer: step.transformer,
                next: step.next,
                skipIf: step.skipIf,
                retries: step.retries ?? 3,
                timeout: step.timeout ?? 5 * 60 * 1000,
                meta: step.meta ?? {}
            })),
            startStep: flowDef.startStep ?? 0,
            onComplete: flowDef.onComplete,
            onCancel: flowDef.onCancel
        };
        this.flows.set(flow.id, flow);
        return this;
    }
    async startFlow(jid, flowId, initialData = {}, opts = {}) {
        const flow = this.flows.get(flowId);
        if (!flow) throw new Error(`Flow "${flowId}" not found`);
        const sessionId = `${jid}:${flowId}`;
        const existing = this.sessions.get(sessionId);
        if (existing && !opts.forceRestart) {
            throw new Error(`Flow already active for ${jid}. Use forceRestart: true to restart.`);
        }
        const session = {
            id: sessionId,
            jid,
            flowId,
            currentStep: flow.startStep,
            data: { ...initialData },
            history: [],
            retries: 0,
            startedAt: Date.now(),
            updatedAt: Date.now(),
            status: 'active',
            metadata: opts.metadata ?? {}
        };
        this.sessions.set(sessionId, session);
        await this.persistSession(session);
        const firstStep = flow.steps[session.currentStep];
        if (firstStep.skipIf && await firstStep.skipIf(session.data, this.sock)) {
            return this.advanceStep(sessionId);
        }
        await this.sendPrompt(session, firstStep);
        return { sessionId, step: firstStep };
    }
    async handleMessage(jid, message) {
        const sessionId = this.findSessionId(jid);
        if (!sessionId) return null;
        const session = this.sessions.get(sessionId);
        if (!session || session.status !== 'active') return null;
        const flow = this.flows.get(session.flowId);
        const step = flow.steps[session.currentStep];
        const validation = await step.validator(message, session.data, this.sock);
        if (!validation.valid) {
            session.retries++;
            if (session.retries >= step.retries) {
                await this.cancelFlow(sessionId, 'max_retries_exceeded');
                return { cancelled: true, reason: 'max_retries_exceeded' };
            }
            await this.sendPrompt(session, step, validation.error ?? 'Input tidak valid, coba lagi.');
            return { retry: true, error: validation.error };
        }
        let value = message;
        if (step.transformer) {
            value = await step.transformer(message, session.data, this.sock);
        }
        session.data[step.id] = value;
        session.history.push({ stepId: step.id, value, timestamp: Date.now() });
        session.retries = 0;
        session.updatedAt = Date.now();
        await this.persistSession(session);
        if (this.options.onStepComplete) {
            await this.options.onStepComplete(session, step, value);
        }
        return this.advanceStep(sessionId);
    }
    async advanceStep(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session) return null;
        const flow = this.flows.get(session.flowId);
        let nextStepIndex = session.currentStep + 1;
        if (flow.steps[session.currentStep].next) {
            const nextFn = flow.steps[session.currentStep].next;
            nextStepIndex = await nextFn(session.data, this.sock);
        }
        while (nextStepIndex < flow.steps.length) {
            const nextStep = flow.steps[nextStepIndex];
            if (nextStep.skipIf && await nextStep.skipIf(session.data, this.sock)) {
                nextStepIndex++;
                continue;
            }
            break;
        }
        if (nextStepIndex >= flow.steps.length) {
            return this.completeFlow(sessionId);
        }
        session.currentStep = nextStepIndex;
        session.updatedAt = Date.now();
        await this.persistSession(session);
        const step = flow.steps[session.currentStep];
        await this.sendPrompt(session, step);
        return { sessionId, step };
    }
    async sendPrompt(session, step, customPrompt) {
        const prompt = customPrompt ?? step.prompt;
        if (typeof prompt === 'function') {
            await prompt(this.sock, session.jid, session.data);
        } else if (typeof prompt === 'string') {
            await this.sock.sendMessage(session.jid, { text: prompt });
        } else if (prompt && typeof prompt === 'object') {
            await this.sock.sendMessage(session.jid, prompt);
        }
    }
    async completeFlow(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session) return null;
        const flow = this.flows.get(session.flowId);
        session.status = 'completed';
        session.completedAt = Date.now();
        await this.persistSession(session);
        if (flow.onComplete) {
            await flow.onComplete(session.data, this.sock, session.jid);
        }
        if (this.options.onFlowComplete) {
            await this.options.onFlowComplete(session);
        }
        this.sessions.delete(sessionId);
        if (this.options.storage) {
            await this.options.storage.delete(sessionId);
        }
        return { sessionId, completed: true, data: session.data };
    }
    async cancelFlow(sessionId, reason = 'user_cancelled') {
        const session = this.sessions.get(sessionId);
        if (!session) return null;
        const flow = this.flows.get(session.flowId);
        session.status = 'cancelled';
        session.cancelReason = reason;
        session.cancelledAt = Date.now();
        await this.persistSession(session);
        if (flow.onCancel) {
            await flow.onCancel(session.data, reason, this.sock, session.jid);
        }
        this.sessions.delete(sessionId);
        if (this.options.storage) {
            await this.options.storage.delete(sessionId);
        }
        return { sessionId, cancelled: true, reason };
    }
    findSessionId(jid) {
        for (const [id, session] of this.sessions) {
            if (session.jid === jid && session.status === 'active') {
                return id;
            }
        }
        return null;
    }
    getSession(jid) {
        const sessionId = this.findSessionId(jid);
        return sessionId ? this.sessions.get(sessionId) : null;
    }
    getAllSessions() {
        return Array.from(this.sessions.values());
    }
    async persistSession(session) {
        if (this.options.storage) {
            await this.options.storage.set(session.id, session);
        }
    }
    async loadSessions() {
        if (!this.options.storage) return;
        const all = await this.options.storage.getAll();
        const now = Date.now();
        for (const session of all) {
            if (session.status === 'active' && now - session.updatedAt < this.options.sessionTTL) {
                this.sessions.set(session.id, session);
            } else if (session.status === 'active') {
                await this.options.storage.delete(session.id);
            }
        }
    }
    startCleanupInterval() {
        this.cleanupInterval = setInterval(async () => {
            const now = Date.now();
            for (const [id, session] of this.sessions) {
                if (session.status === 'active' && now - session.updatedAt > this.options.sessionTTL) {
                    await this.cancelFlow(id, 'timeout');
                    if (this.options.onFlowTimeout) {
                        await this.options.onFlowTimeout(session);
                    }
                }
            }
        }, 60 * 1000);
    }
    stop() {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
        }
    }
}
const makeConversationFlowEngine = (sock, options) => new ConversationFlowEngine(sock, options);
exports.makeConversationFlowEngine = makeConversationFlowEngine;
