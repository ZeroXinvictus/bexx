"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeAutoReplyEngine = void 0;
class AutoReplyEngine {
    constructor(sock, options = {}) {
        this.sock = sock;
        this.rules = [];
        this.options = {
            ignoreGroups: options.ignoreGroups ?? false,
            ignoreSelf: options.ignoreSelf ?? true,
            cooldown: options.cooldown ?? 5000,
            ...options
        };
        this.lastTriggered = new Map();
        this.setupListener();
    }
    addRule(rule) {
        const compiled = {
            id: rule.id ?? `rule_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
            name: rule.name,
            match: this.compileMatcher(rule.match),
            reply: rule.reply,
            condition: rule.condition,
            once: rule.once ?? false,
            priority: rule.priority ?? 0,
            enabled: rule.enabled !== false
        };
        this.rules.push(compiled);
        this.rules.sort((a, b) => b.priority - a.priority);
        return compiled.id;
    }
    compileMatcher(match) {
        if (typeof match === 'string') {
            const lower = match.toLowerCase();
            return (text) => text.toLowerCase().includes(lower);
        }
        if (match instanceof RegExp) {
            return (text) => match.test(text);
        }
        if (typeof match === 'function') {
            return match;
        }
        if (Array.isArray(match)) {
            return (text) => match.some(m => this.compileMatcher(m)(text));
        }
        return () => false;
    }
    removeRule(ruleId) {
        const idx = this.rules.findIndex(r => r.id === ruleId);
        if (idx >= 0) {
            this.rules.splice(idx, 1);
            return true;
        }
        return false;
    }
    enableRule(ruleId, enabled = true) {
        const rule = this.rules.find(r => r.id === ruleId);
        if (rule) rule.enabled = enabled;
    }
    setupListener() {
        this.sock.ev.on('messages.upsert', async ({ messages, type }) => {
            if (type !== 'notify') return;
            for (const msg of messages) {
                if (this.options.ignoreSelf && msg.key.fromMe) continue;
                if (this.options.ignoreGroups && msg.key.remoteJid?.endsWith('@g.us')) continue;
                await this.processMessage(msg);
            }
        });
    }
    async processMessage(msg) {
        const text = this.extractText(msg);
        if (!text) return;
        const jid = msg.key.remoteJid;
        for (const rule of this.rules) {
            if (!rule.enabled) continue;
            const cooldownKey = `${jid}:${rule.id}`;
            const lastTime = this.lastTriggered.get(cooldownKey) ?? 0;
            if (Date.now() - lastTime < this.options.cooldown) continue;
            if (rule.condition && !(await rule.condition(msg, this.sock))) continue;
            const matched = await rule.match(text, msg, this.sock);
            if (!matched) continue;
            this.lastTriggered.set(cooldownKey, Date.now());
            let replyContent;
            if (typeof rule.reply === 'function') {
                replyContent = await rule.reply(msg, this.sock);
            } else if (typeof rule.reply === 'string') {
                replyContent = { text: rule.reply };
            } else {
                replyContent = rule.reply;
            }
            await this.sock.sendMessage(jid, replyContent, { quoted: msg });
            if (rule.once) {
                this.removeRule(rule.id);
            }
            break;
        }
    }
    extractText(msg) {
        if (msg.message?.conversation) return msg.message.conversation;
        if (msg.message?.extendedTextMessage?.text) return msg.message.extendedTextMessage.text;
        if (msg.message?.imageMessage?.caption) return msg.message.imageMessage.caption;
        if (msg.message?.videoMessage?.caption) return msg.message.videoMessage.caption;
        if (msg.message?.documentMessage?.caption) return msg.message.documentMessage.caption;
        return null;
    }
    getRules() {
        return [...this.rules];
    }
    clearRules() {
        this.rules = [];
    }
}
const makeAutoReplyEngine = (sock, options) => new AutoReplyEngine(sock, options);
exports.makeAutoReplyEngine = makeAutoReplyEngine;
