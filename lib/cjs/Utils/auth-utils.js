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
    const txMutexRefCounts = new Map();
    const preKeyManager = new pre_key_manager_1.PreKeyManager(state, logger);
    /**
     * Get or create a queue for a specific key type
     */
    async function getQueue(key) {
        if (!keyQueues.has(key)) {
            const PQueueClass = await getPQueue();
            keyQueues.set(key, new PQueueClass({ concurrency: 1 }));
        }
        return keyQueues.get(key);
    }
    /**
     * Get or create a transaction mutex
     */
    function getTxMutex(key) {
        if (!txMutexes.has(key)) {
            txMutexes.set(key, new async_mutex_1.Mutex());
            txMutexRefCounts.set(key, 0);
        }
        return txMutexes.get(key);
    }
    /**
     * Acquire a reference to a transaction mutex
     */
    function acquireTxMutexRef(key) {
        const count = txMutexRefCounts.get(key) ?? 0;
        txMutexRefCounts.set(key, count + 1);
    }
    /**
     * Release a reference to a transaction mutex and cleanup if no longer needed
     */
    function releaseTxMutexRef(key) {
        const count = (txMutexRefCounts.get(key) ?? 1) - 1;
        txMutexRefCounts.set(key, count);
        if (count <= 0) {
            const mutex = txMutexes.get(key);
            if (mutex && !mutex.isLocked()) {
                txMutexes.delete(key);
                txMutexRefCounts.delete(key);
            }
        }
    }
    /**
     * Check if currently in a transaction
     */
    function isInTransaction() {
        return !!txStorage.getStore();
    }
    /**
     * Commit transaction with retries
     */
    async function commitWithRetry(mutations) {
        if (Object.keys(mutations).length === 0) {
            logger.trace('no mutations in transaction');
            return;
        }
        logger.trace('committing transaction');
        for (let attempt = 0; attempt < maxCommitRetries; attempt++) {
            try {
                await state.set(mutations);
                logger.trace('transaction committed');
                return;
            }
            catch (err) {
                logger.warn({ attempt, err: err.message }, 'transaction commit failed, retrying');
                if (attempt < maxCommitRetries - 1) {
                    await new Promise(r => setTimeout(r, delayBetweenTriesMs));
                }
            }
        }
        throw new boom_1.Boom('Transaction commit failed after retries', { statusCode: 500 });
    }
    return {
        async get(type, ids) {
            const queue = await getQueue(type);
            return queue.add(() => state.get(type, ids));
        },
        async set(data) {
            const queue = await getQueue('set');
            return queue.add(() => state.set(data));
        },
        async clear() {
            const queue = await getQueue('clear');
            return queue.add(() => state.clear());
        },
        async transaction(mutations) {
            const txId = crypto_1.randomBytes(8).toString('hex');
            return txStorage.run({ txId, mutations: {} }, async () => {
                const store = txStorage.getStore();
                for (const [type, entries] of Object.entries(mutations)) {
                    for (const [id, value] of Object.entries(entries)) {
                        store.mutations[`${type}.${id}`] = value;
                    }
                }
                await commitWithRetry(store.mutations);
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

const initAuthCreds = () => ({
    me: { id: '', name: '' },
    noiseKey: crypto_1.generateKeyPairSync('x25519'),
    pairingEphemeralKeyPair: crypto_1.generateKeyPairSync('x25519'),
    signedIdentityKey: crypto_1.generateKeyPairSync('x25519'),
    signedPreKey: { keyId: 1, keyPair: crypto_1.generateKeyPairSync('x25519'), signature: Buffer.alloc(0) },
    registrationId: crypto_1.randomInt(1, 16380),
    advSecretKey: crypto_1.randomBytes(32),
    processedHistoryMessages: [],
    nextPreKeyId: 1,
    firstUnuploadedPreKeyId: 1,
    accountSyncCounter: 0,
    accountSettings: {},
    platform: 'bexx',
    deviceId: 'bexx-device',
    identityId: crypto_1.randomBytes(16).toString('hex'),
    registered: false,
    pairingCode: undefined,
    lastPropHash: undefined,
    routingInfo: undefined
});
exports.initAuthCreds = initAuthCreds;
