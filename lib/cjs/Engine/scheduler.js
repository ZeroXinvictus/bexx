"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeSchedulerEngine = void 0;
exports.persistenceStore = new Map();
const node_timers_1 = require("node:timers");
const fs = require("node:fs");
const path = require("node:path");

const persistenceStore = exports.persistenceStore;

class FilePersistence {
    constructor(file) {
        this.file = file;
        // Use shared store if already loaded for this file
        if (persistenceStore.has(file)) {
            this.data = persistenceStore.get(file);
        } else {
            this.data = new Map();
            this.load();
            persistenceStore.set(file, this.data);
        }
    }
    load() {
        try {
            if (fs.existsSync(this.file)) {
                const content = fs.readFileSync(this.file, "utf8");
                const parsed = JSON.parse(content);
                for (const [key, value] of Object.entries(parsed)) {
                    this.data.set(key, value);
                }
            }
        } catch (e) {
            // ignore
        }
    }
    save() {
        try {
            const obj = {};
            for (const [key, value] of this.data.entries()) {
                obj[key] = value;
            }
            fs.writeFileSync(this.file, JSON.stringify(obj, null, 2));
        } catch (e) {
            // ignore
        }
    }
    async set(key, value) {
        this.data.set(key, value);
        this.save();
    }
    async get(key) {
        return this.data.get(key);
    }
    async getAll() {
        return Array.from(this.data.values());
    }
    async delete(key) {
        this.data.delete(key);
        this.save();
    }
}

class SchedulerEngine {
    constructor(sock, options = {}) {
        this.sock = sock;
        this.jobs = new Map();
        this.options = {
            persistence: options.persistence,
            timezone: options.timezone ?? 'Asia/Jakarta',
            ...options
        };
        // Support file-based persistence
        if (options.file && !this.options.persistence) {
            this.options.persistence = new FilePersistence(options.file);
        }
        if (this.options.persistence) {
            // Load jobs synchronously in constructor
            this.loadJobsSync();
        }
    }
    loadJobsSync() {
        if (!this.options.persistence) return;
        const all = this.options.persistence.data ? Array.from(this.options.persistence.data.values()) : [];
        const now = Date.now();
        for (const job of all) {
            if (job.status === 'scheduled' && job.nextRun > now) {
                const delay = job.nextRun - now;
                const timeout = setTimeout(async () => {
                    await this.executeJob(job.id);
                }, delay);
                job.timeout = timeout;
                this.jobs.set(job.id, job);
            } else if (job.status === 'scheduled' && job.nextRun <= now) {
                // Execute immediately
                this.executeJob(job.id);
            }
        }
    }
    async loadJobs() {
        // Async version for compatibility
        return this.loadJobsSync();
    }
    schedule(jid, content, options = {}) {
        const jobId = options.id ?? `job_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        const runAt = options.runAt instanceof Date ? options.runAt.getTime() : options.runAt;
        const delay = runAt - Date.now();
        if (delay <= 0) {
            throw new Error('runAt must be in the future');
        }
        const job = {
            id: jobId,
            jid,
            content,
            sendOptions: options.sendOptions ?? {},
            runAt,
            delay,
            recurring: options.recurring,
            interval: options.interval,
            count: options.count ?? 0,
            maxRuns: options.maxRuns,
            status: 'scheduled',
            createdAt: Date.now(),
            nextRun: runAt,
            metadata: options.metadata ?? {}
        };
        const timeout = setTimeout(async () => {
            await this.executeJob(jobId);
        }, delay);
        job.timeout = timeout;
        this.jobs.set(jobId, job);
        this.persistJob(job);
        return { jobId, runAt: new Date(runAt).toISOString() };
    }
    scheduleRecurring(jid, content, intervalMs, options = {}) {
        return this.schedule(jid, content, {
            ...options,
            recurring: true,
            interval: intervalMs,
            maxRuns: options.maxRuns,
            runAt: options.runAt ?? Date.now() + intervalMs
        });
    }
    async executeJob(jobId) {
        const job = this.jobs.get(jobId);
        if (!job || job.status === 'cancelled') return;
        try {
            await this.sock.sendMessage(job.jid, job.content, job.sendOptions);
            job.lastRun = Date.now();
            job.count++;
            if (job.recurring && (!job.maxRuns || job.count < job.maxRuns)) {
                job.nextRun = Date.now() + job.interval;
                job.status = 'scheduled';
                const timeout = setTimeout(async () => {
                    await this.executeJob(jobId);
                }, job.interval);
                job.timeout = timeout;
                this.persistJob(job);
            } else {
                job.status = 'completed';
                job.completedAt = Date.now();
                this.persistJob(job);
                this.jobs.delete(jobId);
                if (this.options.persistence) {
                    await this.options.persistence.delete(jobId);
                }
            }
        } catch (error) {
            job.status = 'failed';
            job.lastError = error.message;
            job.failedAt = Date.now();
            this.persistJob(job);
            if (this.options.onError) {
                await this.options.onError(job, error);
            }
        }
    }
    cancel(jobId) {
        const job = this.jobs.get(jobId);
        if (!job) return false;
        if (job.timeout) {
            clearTimeout(job.timeout);
        }
        job.status = 'cancelled';
        job.cancelledAt = Date.now();
        this.persistJob(job);
        this.jobs.delete(jobId);
        if (this.options.persistence) {
            this.options.persistence.delete(jobId);
        }
        return true;
    }
    getJob(jobId) {
        return this.jobs.get(jobId);
    }
    getAllJobs() {
        return Array.from(this.jobs.values());
    }
    getJobsByJid(jid) {
        return Array.from(this.jobs.values()).filter(j => j.jid === jid);
    }
    async persistJob(job) {
        if (this.options.persistence) {
            const { timeout, ...persistable } = job;
            await this.options.persistence.set(job.id, persistable);
        }
    }
    stop() {
        for (const job of this.jobs.values()) {
            if (job.timeout) clearTimeout(job.timeout);
        }
        this.jobs.clear();
    }
}
const makeSchedulerEngine = (sock, options) => new SchedulerEngine(sock, options);
exports.makeSchedulerEngine = makeSchedulerEngine;
