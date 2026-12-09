"use strict";
// engine — sock.messages: LRU message cache with TTL + duplicate-event
// detection. Wraps the in-memory store so handlers don't re-process the same
// message and memory stays bounded.
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeMessageCache = void 0;

const { LRUCache } = require("lru-cache");

class MessageCache {
    constructor(options = {}) {
        this._cache = new LRUCache({
            max: options.max ?? 5000,
            ttl: options.ttl ?? 10 * 60 * 1000,
            ttlAutopurge: true,
            updateAgeOnGet: true
        });
        this._recentKeys = new LRUCache({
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
        return this._cache.size;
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
