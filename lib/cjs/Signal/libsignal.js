"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeLibSignalRepository = makeLibSignalRepository;
const libsignal = __importStar(require("libsignal"));
const protobufs_1 = require("libsignal/src/protobufs.js");
const lid_mapping_js_1 = require("./lid-mapping.js");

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

function makeLibSignalRepository(auth, logger, pnToLIDFunc) {
    const lidMapping = new lid_mapping_js_1.LIDMappingStore(auth.keys, logger, pnToLIDFunc);
    const storage = signalStorage(auth, lidMapping);
    const parsedKeys = auth.keys;
    const migratedSessionCache = new SimpleLRUCache({
        max: 1000,
        ttl: 3 * 24 * 60 * 60 * 1000 // 7 days
    });
    const ensureSenderKeyAndCreateSkdm = async (group, meId, resetSenderKey = false) => {
        const senderName = jidToSignalSenderKeyName(group, meId);
        const senderNameStr = senderName.toString();
        const { [senderNameStr]: senderKey } = await auth.keys.get('sender-key', [senderNameStr]);
        if (resetSenderKey || !senderKey) {
            await storage.storeSenderKey(senderName, new sender_key_record_js_1.SenderKeyRecord());
        }
        const skdm = await new index_js_3.GroupSessionBuilder(storage).create(senderName);
        return { senderName, skdm };
    };
    const repository = {
        decryptGroupMessage({ group, authorJid, msg }) {
            const senderName = jidToSignalSenderKeyName(group, authorJid);
            const cipher = new index_js_3.GroupCipher(storage, senderName);
            return parsedKeys.transaction(async () => {
                return cipher.decrypt(msg);
            }, group);
        },
        async processSenderKeyDistributionMessage({ item, authorJid }) {
            const builder = new index_js_3.GroupSessionBuilder(storage);
            if (!item.groupId) {
                throw new Error('Group ID is required for sender key distribution message');
            }
            const senderName = jidToSignalSenderKeyName(item.groupId, authorJid);
            const senderMsg = new index_js_3.SenderKeyDistributionMessage(null, null, null, null, item.axolotlSenderKeyDistributionMessage);
            const senderNameStr = senderName.toString();
            const { [senderNameStr]: senderKey } = await auth.keys.get('sender-key', [senderNameStr]);
            if (!senderKey) {
                await storage.storeSenderKey(senderName, new sender_key_record_js_1.SenderKeyRecord());
            }
            return parsedKeys.transaction(async () => {
                const { [senderNameStr]: senderKey } = await auth.keys.get('sender-key', [senderNameStr]);
                if (!senderKey) {
                    await storage.storeSenderKey(senderName, new sender_key_record_js_1.SenderKeyRecord());
                }
                await builder.process(senderName, senderMsg);
            }, item.groupId);
        },
        async decryptMessage({ jid, type, ciphertext }) {
            const addr = jidToSignalProtocolAddress(jid);
            const session = new libsignal.SessionCipher(storage, addr);
            if (type === 'pkmsg') {
                const identityKey = extractIdentityFromPkmsg(ciphertext);
                if (identityKey) {
                    const addrStr = addr.toString();
                    const identityChanged = await storage.saveIdentity(addrStr, identityKey);
                    if (identityChanged) {
                        logger.info({ jid, addr: addrStr }, 'identity key changed or new contact, session will be re-established');
                    }
                }
            }
            async function doDecrypt() {
                return parsedKeys.transaction(async () => {
                    return session.decrypt(ciphertext);
                }, jid);
            }
            return doDecrypt();
        },
        async encryptMessage({ jid, data }) {
            const addr = jidToSignalProtocolAddress(jid);
            const session = new libsignal.SessionCipher(storage, addr);
            return parsedKeys.transaction(async () => {
                return session.encrypt(data);
            }, jid);
        }
    };
    return { repository, storage, lidMapping, migratedSessionCache };
}

function signalStorage(auth, lidMapping) {
    return {
        getIdentityKeyPair: () => Promise.resolve({
            pubKey: auth.creds.signedIdentityKey.publicKey,
            privKey: auth.creds.signedIdentityKey.privateKey
        }),
        getLocalRegistrationId: () => Promise.resolve(auth.creds.registrationId),
        getPreKey: async (keyId) => {
            const { [keyId]: key } = await auth.keys.get('pre-key', [keyId.toString()]);
            return key ? { keyId: key.keyId, publicKey: key.keyPair.publicKey, privateKey: key.keyPair.privateKey } : null;
        },
        getSignedPreKey: async (keyId) => {
            const { [keyId]: key } = await auth.keys.get('signed-pre-key', [keyId.toString()]);
            return key ? { keyId: key.keyId, publicKey: key.keyPair.publicKey, privateKey: key.keyPair.privateKey, signature: key.signature } : null;
        },
        getSession: async (address) => {
            const addrStr = address.toString();
            const cached = migratedSessionCache.get(addrStr);
            if (cached) return cached;
            const { [addrStr]: session } = await auth.keys.get('session', [addrStr]);
            if (session) {
                migratedSessionCache.set(addrStr, session);
            }
            return session || null;
        },
        storeSession: async (address, session) => {
            const addrStr = address.toString();
            await auth.keys.set({ session: { [addrStr]: session } });
            migratedSessionCache.set(addrStr, session);
        },
        storePreKey: async (keyId, key) => {
            await auth.keys.set({ 'pre-key': { [keyId.toString()]: { keyId: key.keyId, keyPair: { publicKey: key.publicKey, privateKey: key.privateKey } } } });
        },
        storeSignedPreKey: async (keyId, key) => {
            await auth.keys.set({ 'signed-pre-key': { [keyId.toString()]: { keyId: key.keyId, keyPair: { publicKey: key.publicKey, privateKey: key.privateKey }, signature: key.signature } } });
        },
        storeSenderKey: async (senderName, record) => {
            const senderNameStr = senderName.toString();
            await auth.keys.set({ 'sender-key': { [senderNameStr]: record.serialize() } });
        },
        loadSenderKey: async (senderName) => {
            const senderNameStr = senderName.toString();
            const { [senderNameStr]: record } = await auth.keys.get('sender-key', [senderNameStr]);
            return record ? new sender_key_record_js_1.SenderKeyRecord(record) : null;
        },
        saveIdentity: async (address, identityKey) => {
            const addrStr = address.toString();
            const { [addrStr]: existing } = await auth.keys.get('identity', [addrStr]);
            if (existing && Buffer.compare(existing, identityKey) === 0) {
                return false;
            }
            await auth.keys.set({ identity: { [addrStr]: identityKey } });
            return true;
        },
        isTrustedIdentity: async (address, identityKey) => {
            const addrStr = address.toString();
            const { [addrStr]: existing } = await auth.keys.get('identity', [addrStr]);
            return !existing || Buffer.compare(existing, identityKey) === 0;
        }
    };
}

const index_js_3 = require("./Group/index.js");
const sender_key_record_js_1 = require("./Group/sender-key-record.js");

function jidToSignalProtocolAddress(jid) {
    const [user, server] = jid.split('@');
    return new libsignal.ProtocolAddress(user, server || 's.whatsapp.net');
}

function jidToSignalSenderKeyName(groupJid, authorJid) {
    const [groupUser] = groupJid.split('@');
    const [authorUser] = authorJid.split('@');
    return new libsignal.SenderKeyName(groupUser, authorUser);
}

function extractIdentityFromPkmsg(pkmsg) {
    try {
        const msg = protobufs_1.PreKeySignalMessage.decode(pkmsg);
        return msg.identityKey;
    }
    catch {
        return null;
    }
}
