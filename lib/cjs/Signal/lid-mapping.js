"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIDMappingStore = void 0;
const WABinary_1 = require("../WABinary");

class SimpleLRUCache {
    constructor(options = {}) {
        this.max = options.max || 1000;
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
}

class LIDMappingStore {
    constructor(keys, logger, pnToLIDFunc) {
        this.mappingCache = new SimpleLRUCache({
            max: 1000,
            ttl: 3 * 24 * 60 * 60 * 1000 // 7 days
        });
        this.inflightLIDLookups = new Map();
        this.inflightPNLookups = new Map();
        this.keys = keys;
        this.pnToLIDFunc = pnToLIDFunc;
        this.logger = logger;
    }
    async storeLIDPNMappings(pairs) {
        if (pairs.length === 0)
            return;
        const validatedPairs = [];
        for (const { lid, pn } of pairs) {
            if (!(((0, WABinary_1.isLidUser)(lid) && (0, WABinary_1.isPnUser)(pn)) || ((0, WABinary_1.isPnUser)(lid) && (0, WABinary_1.isLidUser)(pn)))) {
                this.logger.warn(`Invalid LID-PN mapping: ${lid}, ${pn}`);
                continue;
            }
            const lidDecoded = (0, WABinary_1.jidDecode)(lid);
            const pnDecoded = (0, WABinary_1.jidDecode)(pn);
            if (!lidDecoded || !pnDecoded)
                continue;
            validatedPairs.push({ pnUser: pnDecoded.user, lidUser: lidDecoded.user });
        }
        if (validatedPairs.length === 0)
            return;
        const cacheMissSet = new Set();
        const existingMappings = new Map();
        for (const { pnUser } of validatedPairs) {
            const cached = this.mappingCache.get(`pn:${pnUser}`);
            if (cached) {
                existingMappings.set(pnUser, cached);
            }
            else {
                cacheMissSet.add(pnUser);
            }
        }
        if (cacheMissSet.size > 0) {
            const cacheMisses = [...cacheMissSet];
            this.logger.trace(`Batch fetching ${cacheMisses.length} LID mappings from database`);
            const stored = await this.keys.get('lid-mapping', cacheMisses);
            for (const pnUser of cacheMisses) {
                const existingLidUser = stored[pnUser];
                if (existingLidUser) {
                    existingMappings.set(pnUser, existingLidUser);
                    this.mappingCache.set(`pn:${pnUser}`, existingLidUser);
                    this.mappingCache.set(`lid:${existingLidUser}`, pnUser);
                }
            }
        }
        const pairMap = {};
        for (const { pnUser, lidUser } of validatedPairs) {
            const existingLidUser = existingMappings.get(pnUser);
            if (existingLidUser === lidUser) {
                this.logger.debug({ pnUser, lidUser }, 'LID mapping already exists, skipping');
                continue;
            }
            pairMap[pnUser] = lidUser;
        }
        if (Object.keys(pairMap).length === 0)
            return;
        this.logger.trace({ pairMap }, `Storing ${Object.keys(pairMap).length} pn mappings`);
        const batchData = {};
        for (const [pnUser, lidUser] of Object.entries(pairMap)) {
            batchData[pnUser] = lidUser;
            batchData[`${lidUser}_reverse`] = pnUser;
        }
        await this.keys.transaction(async () => {
            await this.keys.set({ 'lid-mapping': batchData });
        }, 'lid-mapping');
        for (const [pnUser, lidUser] of Object.entries(pairMap)) {
            this.mappingCache.set(`pn:${pnUser}`, lidUser);
            this.mappingCache.set(`lid:${lidUser}`, pnUser);
        }
    }
    async getLIDForPN(pn) {
        return (await this.getLIDsForPNs([pn]))?.[0]?.lid || null;
    }
    async getLIDsForPNs(pns) {
        if (pns.length === 0)
            return null;
        const sortedPns = [...new Set(pns)].sort();
        const cacheKey = sortedPns.join(',');
        const inflight = this.inflightLIDLookups.get(cacheKey);
        if (inflight)
            return inflight;
        const promise = this._getLIDsForPNsInternal(sortedPns);
        this.inflightLIDLookups.set(cacheKey, promise);
        try {
            return await promise;
        }
        finally {
            this.inflightLIDLookups.delete(cacheKey);
        }
    }
    async _getLIDsForPNsInternal(pns) {
        const results = [];
        const cacheMisses = [];
        for (const pn of pns) {
            const cached = this.mappingCache.get(`pn:${pn}`);
            if (cached) {
                results.push({ pn, lid: cached });
            }
            else {
                cacheMisses.push(pn);
            }
        }
        if (cacheMisses.length > 0) {
            const stored = await this.keys.get('lid-mapping', cacheMisses);
            for (const pn of cacheMisses) {
                const lid = stored[pn];
                if (lid) {
                    results.push({ pn, lid });
                    this.mappingCache.set(`pn:${pn}`, lid);
                    this.mappingCache.set(`lid:${lid}`, pn);
                }
            }
        }
        return results;
    }
    async getPNForLID(lid) {
        return (await this.getPNsForLIDs([lid]))?.[0]?.pn || null;
    }
    async getPNsForLIDs(lids) {
        if (lids.length === 0)
            return null;
        const sortedLids = [...new Set(lids)].sort();
        const cacheKey = sortedLids.join(',');
        const inflight = this.inflightPNLookups.get(cacheKey);
        if (inflight)
            return inflight;
        const promise = this._getPNsForLIDsInternal(sortedLids);
        this.inflightPNLookups.set(cacheKey, promise);
        try {
            return await promise;
        }
        finally {
            this.inflightPNLookups.delete(cacheKey);
        }
    }
    async _getPNsForLIDsInternal(lids) {
        const results = [];
        const cacheMisses = [];
        for (const lid of lids) {
            const cached = this.mappingCache.get(`lid:${lid}`);
            if (cached) {
                results.push({ lid, pn: cached });
            }
            else {
                cacheMisses.push(lid);
            }
        }
        if (cacheMisses.length > 0) {
            const stored = await this.keys.get('lid-mapping', cacheMisses.map(l => `${l}_reverse`));
            for (const lid of cacheMisses) {
                const pn = stored[`${lid}_reverse`];
                if (pn) {
                    results.push({ lid, pn });
                    this.mappingCache.set(`lid:${lid}`, pn);
                    this.mappingCache.set(`pn:${pn}`, lid);
                }
            }
        }
        return results;
    }
}
exports.LIDMappingStore = LIDMappingStore;
