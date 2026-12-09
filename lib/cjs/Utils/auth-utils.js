"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initAuthCreds = exports.assertMeId = exports.addTransactionCapability = void 0;
exports.makeCacheableSignalKeyStore = makeCacheableSignalKeyStore;
const node_cache_1 = __importDefault(require("@cacheable/node-cache"));
const boom_1 = require("@hapi/boom");
const async_hooks_1 = require("async_hooks");
const async_mutex_1 = require("async-mutex");
const crypto_1 = require("crypto");
const Defaults_1 = require("../Defaults");
const crypto_2 = require("./crypto");
const generics_1 = require("./generics");
const pre_key_manager_1 = require("./pre-key-manager");

let PQueue = null;
async function getPQueue() {
    if (!PQueue) {
        const mod = await import("p-queue");
        PQueue = mod.default || mod;
    }
    return PQueue;
}

/**
 * Adds caching capability to a SignalKeyStore
 * @param store the store to add caching to
 * @param logger to log trace events
 * @param _cache cache store to use
 */
function makeCacheableSignalKeyStore(store, logger, _cache) {
    const cache = _cache ||
        new node_cache_1.default({
            stdTTL: Defaults_1.DEFAULT_CACHE_TTLS.SIGNAL_STORE, // 5 minutes
            useClones: false,
            deleteOnExpire: true
        });
    const cacheMutex = new async_mutex_1.Mutex();
    function getUniqueId(type, id) {
        return `${type}.${id}`;
    }
    return {
        async get(type, ids) {
            return cacheMutex.runExclusive(async () => {
                const data = {};
                const idsToFetch = [];
                for (const id of ids) {
                    const item = (await cache.get(getUniqueId(type, id)));
                    if (typeof item !== 'undefined') {
                        data[id] = item;
                    }
                    else {
                        idsToFetch.push(id);
                    }
                }
                if (idsToFetch.length) {
                    logger?.trace({ items: idsToFetch.length }, 'loading from store');
                    const fetched = await store.get(type, idsToFetch);
                    for (const id of idsToFetch) {
                        const item = fetched[id];
                        if (item) {
                            data[id] = item;
                            await cache.set(getUniqueId(type, id), item);
                        }
                    }
                }
                return data;
            });
        },
        async set(data) {
            return cacheMutex.runExclusive(async () => {
                let keys = 0;
                for (const type in data) {
                    for (const id in data[type]) {
                        await cache.set(getUniqueId(type, id), data[type][id]);
                        keys += 1;
                    }
                }
                logger?.trace({ keys }, 'updated cache');
                await store.set(data);
            });
        },
        async clear() {
            await cache.flushAll();
            await store.clear?.();
        }
    };
}

/**
 * Adds DB-like transaction capability to the SignalKeyStore
 * Uses AsyncLocalStorage for automatic context management
 * @param state the key store to apply this capability to
 * @param logger logger to log events
 * @returns SignalKeyStore with transaction capability
 */
const addTransactionCapability = (state, logger, { maxCommitRetries, delayBetweenTriesMs }) => {
    const txStorage = new async_hooks_1.AsyncLocalStorage();
    const keyQueues = new Map();
    const txMutexes = new Map();
    const preKeyManager = new pre_key_manager_1.PreKeyManager(state, logger);
    async function getQueue(type) {
        const PQueueClass = await getPQueue();
        if (!keyQueues.has(type)) {
            keyQueues.set(type, new PQueueClass({ concurrency: 1 }));
        }
        return keyQueues.get(type);
    }
    function getTxMutex(key) {
        if (!txMutexes.has(key)) {
            txMutexes.set(key, new async_mutex_1.Mutex());
        }
        return txMutexes.get(key);
    }
    async function commitWithRetry(mutations) {
        if (!Object.keys(mutations).length) {
            return;
        }
        for (let attempt = 1; ; attempt++) {
            try {
                await state.set(mutations);
                return;
            }
            catch (error) {
                if (attempt >= maxCommitRetries) {
                    throw error;
                }
                logger.warn({ attempt, error }, 'transaction commit failed, retrying');
                await new Promise(resolve => setTimeout(resolve, delayBetweenTriesMs));
            }
        }
    }
    return {
        async get(type, ids) {
            const ctx = txStorage.getStore();
            if (!ctx) {
                return state.get(type, ids);
            }
            const cached = (ctx.cache[type] = ctx.cache[type] || {});
            const missing = ids.filter(id => !(id in cached));
            if (missing.length) {
                const fetched = await getTxMutex(type).runExclusive(() => state.get(type, missing));
                Object.assign(cached, fetched);
            }
            const result = {};
            for (const id of ids) {
                if (cached[id] !== undefined && cached[id] !== null) {
                    result[id] = cached[id];
                }
            }
            return result;
        },
        async set(data) {
            const ctx = txStorage.getStore();
            if (!ctx) {
                if (data['pre-key']) {
                    await preKeyManager.validateDeletions(data, 'pre-key');
                }
                await Promise.all(Object.keys(data).map(async (type) => {
                    const queue = await getQueue(type);
                    await queue.add(() => state.set({ [type]: data[type] }));
                }));
                return;
            }
            for (const type in data) {
                ctx.cache[type] = ctx.cache[type] || {};
                ctx.mutations[type] = ctx.mutations[type] || {};
                if (type === 'pre-key') {
                    await preKeyManager.processOperations(data, type, ctx.cache, ctx.mutations, true);
                }
                else {
                    Object.assign(ctx.cache[type], data[type]);
                    Object.assign(ctx.mutations[type], data[type]);
                }
            }
        },
        clear: async () => state.clear?.(),
        isInTransaction: () => !!txStorage.getStore(),
        async transaction(work, key) {
            if (txStorage.getStore()) {
                return work();
            }
            return getTxMutex(key).runExclusive(async () => {
                const ctx = { cache: {}, mutations: {} };
                const result = await txStorage.run(ctx, work);
                await commitWithRetry(ctx.mutations);
                return result;
            });
        },
        preKeyManager
    };
};
exports.addTransactionCapability = addTransactionCapability;

const assertMeId = (creds) => {
    if (!creds.me?.id) {
        throw new boom_1.Boom('Not authenticated: missing me.id', { statusCode: 401 });
    }
};
exports.assertMeId = assertMeId;

const initAuthCreds = () => {
    const identityKey = crypto_2.Curve.generateKeyPair();
    return {
        noiseKey: crypto_2.Curve.generateKeyPair(),
        pairingEphemeralKeyPair: crypto_2.Curve.generateKeyPair(),
        signedIdentityKey: identityKey,
        signedPreKey: (0, crypto_2.signedKeyPair)(identityKey, 1),
        registrationId: (0, generics_1.generateRegistrationId)(),
        advSecretKey: crypto_1.randomBytes(32).toString('base64'),
        processedHistoryMessages: [],
        nextPreKeyId: 1,
        firstUnuploadedPreKeyId: 1,
        accountSyncCounter: 0,
        accountSettings: { unarchiveChats: false },
        registered: false,
        pairingCode: undefined,
        lastPropHash: undefined,
        routingInfo: undefined
    };
};
exports.initAuthCreds = initAuthCreds;
