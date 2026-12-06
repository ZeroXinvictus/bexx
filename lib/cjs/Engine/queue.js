"use strict";
// engine — sock.queue: priority message queue with concurrency, rate control,
// connection-aware pause/resume, exponential-backoff retry, duplicate prevention,
// abort, and metrics. Built on p-queue (already a dep) so we don't hand-roll.
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeMessageQueue = void 0;
const node_events_1 = require("node:events");

let PQueueClass = null;
async function getPQueueClass() {
    if (!PQueueClass) {
        const mod = await import("p-queue");
        PQueueClass = mod.default || mod;
    }
    return PQueueClass;
}

// ponytail: p-queue v9 ships { default, PriorityQueue }. We want the default class.
class MessageQueue extends node_events_1.EventEmitter {
    constructor(sock, options = {}) {
        super();
        const concurrency = options.concurrency ?? 4;
        const ratePerSecond = options.ratePerSecond ?? null; // null = unlimited
        this._sock = sock;
        this._emitter = new node_events_1.EventEmitter();
        this._queue = null;
        this._rateMs = ratePerSecond ? Math.round(1000 / ratePerSecond) : 0;
        this._lastSend = 0;
        this._paused = false;
        this._online = true;
        this._abort = new Set(); // msgId -> true
        this._inflight = new Map(); // msgId -> promise (dedup)
        this._seen = new Set(); // msgId we already finished (dedup guard)
        this._metrics = {
            submitted: 0, sent: 0, failed: 0, retried: 0, dropped: 0,
            inFlight: 0, queued: 0
        };
        this._maxRetries = options.maxRetries ?? 4;
        this._baseBackoffMs = options.baseBackoffMs ?? 1000;
        this._maxBackoffMs = options.maxBackoffMs ?? 30000;
        // connection-aware: pause when socket drops, auto-resume on open.
        this._sock?.ev?.on("connection.update", ({ connection: status }) => {
            this._online = status === "open";
            if (status === "open" && this._paused)
                this.resume();
            this.emit("connection", { online: this._online });
        });
        // Initialize queue asynchronously
        this._initQueue(concurrency);
    }

    async _initQueue(concurrency) {
        const PQueue = await getPQueueClass();
        this._queue = new PQueue({ concurrency });
    }

    async send(jid, content, options = {}) {
        if (!this._queue) {
            await this._initQueue(4);
        }
        const msgId = options.msgId || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        if (this._abort.has(msgId)) {
            this._metrics.dropped++;
            return { key: { id: msgId, remoteJid: jid }, status: "aborted" };
        }
        if (this._seen.has(msgId)) {
            this._metrics.dropped++;
            return { key: { id: msgId, remoteJid: jid }, status: "duplicate", deduped: true };
        }
        if (this._inflight.has(msgId)) {
            return this._inflight.get(msgId);
        }
        const promise = this._queue.add(async () => {
            if (this._paused || !this._online) {
                await new Promise(resolve => {
                    const check = setInterval(() => {
                        if (!this._paused && this._online) {
                            clearInterval(check);
                            resolve();
                        }
                    }, 100);
                });
            }
            if (this._rateMs > 0) {
                const now = Date.now();
                const wait = this._lastSend + this._rateMs - now;
                if (wait > 0) await new Promise(r => setTimeout(r, wait));
                this._lastSend = Date.now();
            }
            this._metrics.submitted++;
            this._metrics.inFlight++;
            this._metrics.queued = this._queue.size;
            try {
                const result = await this._sock.sendMessage(jid, content, options);
                this._metrics.sent++;
                this._seen.add(msgId);
                return result;
            }
            catch (error) {
                this._metrics.failed++;
                if (options.retries !== 0 && this._metrics.retried < this._maxRetries) {
                    this._metrics.retried++;
                    const backoff = Math.min(this._baseBackoffMs * Math.pow(2, this._metrics.retried), this._maxBackoffMs);
                    await new Promise(r => setTimeout(r, backoff));
                    return this.send(jid, content, { ...options, retries: (options.retries ?? this._maxRetries) - 1 });
                }
                throw error;
            }
            finally {
                this._metrics.inFlight--;
                this._metrics.queued = this._queue.size;
            }
        });
        this._inflight.set(msgId, promise);
        try {
            return await promise;
        }
        finally {
            this._inflight.delete(msgId);
        }
    }

    pause() {
        this._paused = true;
    }

    resume() {
        this._paused = false;
    }

    cancel(id) {
        if (id) {
            this._abort.add(id);
        }
        else {
            this._abort.clear();
        }
    }

    metrics() {
        return { ...this._metrics };
    }
}

function makeMessageQueue(sock, options = {}) {
    return new MessageQueue(sock, options);
}
exports.makeMessageQueue = makeMessageQueue;
