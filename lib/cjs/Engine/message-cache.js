"use strict";
// engine — sock.messages: LRU message cache with TTL + duplicate-event
// detection. Wraps the in-memory store so handlers don't re-process the same
// message and memory stays bounded.
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeMessageCache = void 0;

class SimpleLRUCache {
    constructor(options = {}) {
        this.max = options.max || 5000;
        this.ttl = options.ttl || 0;
        this.cache = new Map();
        this.accessOrder = new Map();
        this.timer = null;
        if (this.ttl > 0) {
            this.timer = setInterval(() => this._cleanup(), Math.min(this.ttl, 60000));
            this.timer.unref?.();
        }
    }
    _cleanup() {
        const now = Date.now();
        for (const [key, entry] of this.cache.entries()) {
            if (this.ttl > 0 && now - entry.timestamp > this.ttl) {
                this.cache.delete(key);
                this.accessOrder.delete(key);
            }
        }
    }
    get(key) {
        const entry = this.cache.get(key);
        if (!entry) return undefined;
        if (this.ttl > 0 && Date.now() - entry.timestamp > this.ttl) {
            this.cache.delete(key);
            this.accessOrder.delete(key);
            return undefined;
        }
        this.accessOrder.set(key, Date.now());
        return entry.value;
    }
    set(key, value) {
        if (this.cache.size >= this.max && !this.cache.has(key)) {
            const oldestKey = this.accessOrder.keys().next().value;
            if (oldestKey) {
                this.cache.delete(oldestKey);
                this.accessOrder.delete(oldestKey);
            }
        }
        this.cache.set(key, { value, timestamp: Date.now() });
        this.accessOrder.set(key, Date.now());
    }
    has(key) {
        return this.get(key) !== undefined;
    }
    delete(key) {
        this.cache.delete(key);
        this.accessOrder.delete(key);
    }
    clear() {
        this.cache.clear();
        this.accessOrder.clear();
    }
    size() {
        return this.cache.size;
    }
}

class MessageCache {
    constructor(options = {}) {
        this._cache = new SimpleLRUCache({
            max: options.max ?? 5000,
            ttl: options.ttl ?? 10 * 60 * 1000,
            ttlAutopurge: true,
            updateAgeOnGet: true
        });
        this._recentKeys = new SimpleLRUCache({
            max: options.recentMax ?? 2000,
            ttl: options.recentTtl ?? 2 * 60 * 1000,
            ttlAutopurge: true
        });
        this._dedup = options.dedup !== false;
        this._metrics = { hits: 0, misses: 0, deduped: 0, evicted: 0, stored: 0 };
    }
    key(jid, msgId) {
        return `${jid ?? ""}\u0000${msgId ?? ""}`;
    }
    get(msgId, jid) {
        const k = this.key(jid, msgId);
        const v = this._cache.get(k);
        if (v === undefined) {
            this._metrics.misses += 1;
            return undefined;
        }
        this._metrics.hits += 1;
        return v;
    }
    has(msgId, jid) {
        return this._cache.has(this.key(jid, msgId));
    }
    set(msgId, message, jid) {
        this._cache.set(this.key(jid, msgId), message);
        this._metrics.stored += 1;
    }
    delete(msgId, jid) {
        this._cache.delete(this.key(jid, msgId));
    }
    clear() {
        this._cache.clear();
    }
    size() {
        return this._cache.size();
    }
    isDuplicate(msgId, jid) {
        if (!this._dedup) return false;
        const k = this.key(jid, msgId);
        if (this._recentKeys.has(k)) {
            this._metrics.deduped += 1;
            return true;
        }
        this._recentKeys.set(k, true);
        return false;
    }
    metrics() {
        return { ...this._metrics };
    }
}

function makeMessageCache(options = {}) {
    return new MessageCache(options);
}
exports.makeMessageCache = makeMessageCache;
