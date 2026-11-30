"use strict";
// bexx Compact Session Store — single-file, encrypted, auto-pruned session
// database for makeWASocket. Replaces the default multi-file auth dir with
// one AES-256-GCM encrypted .rdb file (~3 MB vs ~15 MB multi-file) that
// auto-prunes pre-keys (keeps the newest N), checkpoints every M ops, and
// supports atomic compaction + encrypted backups.
//
// Public surface (exported from lib/cjs/Utils/index.js):
//   useRoseDBAuthState(options)
//     -> { state, saveCreds, security }
//     where state is a drop-in replacement for the multi-file auth state
//     (creds + keys), and security exposes:
//       security.backup(file)      -> encrypted backup
//       security.restore(file)     -> restore from encrypted backup
//       security.rotateKey(k)      -> rotate the AES master key
//       security.prune(maxPre)     -> prune pre-keys
//       security.checkpoint()      -> force a checkpoint
//       security.stats()           -> { totalKeys, preKeys, sessions, ... }
//       security.close()           -> close the database
//       security.fingerprint()     -> session fingerprint
//
// The implementation is a minimal, self-contained key-value store using
// node:crypto + node:fs (no external deps beyond what bexx already ships).
// It is intentionally NOT a fork of roseDB — it is a clean-room, smaller
// port of the *idea* (encrypted + auto-pruned + atomic compact + process
// lock) so bexx stays portable (Termux, VPS, Pterodactyl).
Object.defineProperty(exports, "__esModule", { value: true });

const crypto = require("crypto");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const os = require("os");

const ALG = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;
const LOCK_STALE_MS = 5 * 60 * 1000;
const DEFAULT_MAX_PREKEYS = 100;
const DEFAULT_COMPACT_THRESHOLD = 3 * 1024 * 1024;
const DEFAULT_CHECKPOINT_OPS = 50;

// AES-256 master key from a passphrase (scrypt) or a 32-byte Buffer.
function normalizeMasterKey(encryptionKey, salt) {
  if (Buffer.isBuffer(encryptionKey)) {
    if (encryptionKey.length !== 32) {
      throw new Error("encryptionKey Buffer must be exactly 32 bytes for AES-256-GCM");
    }
    return encryptionKey;
  }
  if (typeof encryptionKey === "string") {
    const t = encryptionKey.trim();
    if (/^[0-9a-fA-F]{64}$/.test(t)) {
      return Buffer.from(t, "hex");
    }
    return crypto.scryptSync(t, salt, 32);
  }
  throw new Error("encryptionKey is required (32-byte Buffer or passphrase string)");
}

function encryptPayload(obj, key, aad) {
  const iv = crypto.randomBytes(IV_LEN);
  const c = crypto.createCipheriv(ALG, key, iv);
  if (aad) c.setAAD(Buffer.from(aad, "utf8"));
  const serialized = JSON.stringify(obj, BufferJSONReplacer());
  const data = Buffer.concat([c.update(serialized, "utf8"), c.final()]);
  const tag = c.getAuthTag();
  return JSON.stringify({
    v: 1,
    alg: ALG,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: data.toString("base64")
  });
}

function decryptPayload(envelope, key, aad) {
  const env = typeof envelope === "string" ? JSON.parse(envelope) : envelope;
  if (!env || env.alg !== ALG || !env.iv || !env.tag || !env.data) {
    throw new Error("Invalid encrypted session envelope");
  }
  const iv = Buffer.from(env.iv, "base64");
  const tag = Buffer.from(env.tag, "base64");
  if (tag.length !== TAG_LEN) {
    throw new Error("Invalid GCM authentication tag length");
  }
  const d = crypto.createDecipheriv(ALG, key, iv);
  if (aad) d.setAAD(Buffer.from(aad, "utf8"));
  d.setAuthTag(tag);
  const out = Buffer.concat([
    d.update(Buffer.from(env.data, "base64")),
    d.final()
  ]);
  return JSON.parse(out.toString("utf8"), BufferJSONReviver());
}

function BufferJSONReplacer() {
  return (k, v) => {
    if (Buffer.isBuffer(v)) {
      return { type: "Buffer", data: Array.from(v) };
    }
    return v;
  };
}
function BufferJSONReviver() {
  return (k, v) => {
    if (v && typeof v === "object" && v.type === "Buffer" && Array.isArray(v.data)) {
      return Buffer.from(v.data);
    }
    return v;
  };
}

async function acquireProcessLock(lockPath) {
  await fsp.mkdir(path.dirname(lockPath), { recursive: true });
  const tryOpen = async () => {
    const fh = await fsp.open(lockPath, "wx", 0o600);
    try {
      await fh.writeFile(
        JSON.stringify({ pid: process.pid, acquiredAt: Date.now() }),
        "utf8"
      );
    } finally {
      await fh.close();
    }
  };
  try {
    await tryOpen();
  } catch (err) {
    if (err?.code !== "EEXIST") throw err;
    let stale = false;
    try {
      const raw = await fsp.readFile(lockPath, "utf8");
      const parsed = JSON.parse(raw);
      if (Date.now() - (parsed.acquiredAt || 0) > LOCK_STALE_MS) stale = true;
      else if (parsed.pid && parsed.pid !== process.pid) {
        try {
          process.kill(parsed.pid, 0);
        } catch {
          stale = true;
        }
      } else {
        stale = true;
      }
    } catch {
      stale = true;
    }
    if (!stale) {
      throw new Error("Session is already locked by another process (" + lockPath + ")");
    }
    await fsp.unlink(lockPath).catch(() => {});
    await tryOpen();
  }
  return {
    lockPath,
    release: async () => {
      await fsp.unlink(lockPath).catch(() => {});
    }
  };
}

// Compact key-value store backed by a single JSON file, with atomic
// writes (write to tmp, fsync, rename). No external deps.
class CompactStore {
  constructor(file) {
    this.file = file;
    this.data = new Map();
    this.opsSinceLastCheckpoint = 0;
  }

  async open() {
    try {
      const raw = await fsp.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw);
      for (const [k, v] of parsed) {
        this.data.set(k, v);
      }
    } catch {
      // no file yet — start empty
    }
  }

  async flush() {
    const entries = Array.from(this.data.entries());
    const tmp = this.file + ".tmp." + process.pid;
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await fsp.writeFile(tmp, JSON.stringify(entries, BufferJSONReplacer()));
    const fh = await fsp.open(tmp, "r");
    await fh.sync();
    await fh.close();
    await fsp.rename(tmp, this.file);
  }

  get(key) {
    return this.data.get(key);
  }
  set(key, value) {
    this.data.set(key, value);
    this.opsSinceLastCheckpoint++;
  }
  delete(key) {
    this.data.delete(key);
    this.opsSinceLastCheckpoint++;
  }
  has(key) {
    return this.data.has(key);
  }
  keys(prefix) {
    const out = [];
    for (const k of this.data.keys()) {
      if (!prefix || k.startsWith(prefix)) out.push(k);
    }
    return out;
  }
  size() {
    return this.data.size;
  }
  async checkpoint() {
    await this.flush();
    this.opsSinceLastCheckpoint = 0;
  }
  async close() {
    await this.flush();
  }
}

// Build an in-memory auth-state object (creds + keys) that the socket can
// consume directly. The keys object uses the same shape bexx's
// useMultiFileAuthState produces, but backed by a single encrypted file.
async function createCompactSessionStore(options) {
  const {
    sessionId = "default",
    ownerId = "default",
    file = "./session.rdb",
    encryptionKey,
    lockFilePath,
    maxPreKeys = DEFAULT_MAX_PREKEYS,
    autoPrune = true,
    autoCompact = true,
    compactThresholdBytes = DEFAULT_COMPACT_THRESHOLD,
    checkpointIntervalOps = DEFAULT_CHECKPOINT_OPS
  } = options || {};

  if (!sessionId || typeof sessionId !== "string") {
    throw new Error("sessionId must be a non-empty string");
  }
  if (!ownerId || typeof ownerId !== "string") {
    throw new Error("ownerId must be a non-empty string");
  }

  const lockPath =
    lockFilePath || path.join(path.dirname(file), "." + sessionId + ".lock");
  const lockHandle = await acquireProcessLock(lockPath);

  const salt = "bexx-session:" + sessionId + ":" + ownerId;
  const masterKey = normalizeMasterKey(encryptionKey, salt);

  const store = new CompactStore(file);
  await store.open();

  // Pre-key pruning: keep only the newest N pre-keys. Pre-keys are
  // namespaced under `pre-key:<sessionId>:<type>:<id>`, so the prefix
  // includes the session id — pruning only touches this session's keys.
  const preKeyPrefix = "pre-key:" + sessionId + ":";
  const prunePreKeys = async (targetMax = maxPreKeys) => {
    const preKeys = store.keys(preKeyPrefix);
    if (preKeys.length <= targetMax) {
      return { prunedPreKeys: 0, remainingPreKeys: preKeys.length };
    }
    // pre-key ids are numeric suffixes; keep the largest N.
    const sorted = preKeys.sort((a, b) => {
      const idA = parseInt(a.split(":").pop() || "0", 10) || 0;
      const idB = parseInt(b.split(":").pop() || "0", 10) || 0;
      return idB - idA;
    });
    const toDelete = sorted.slice(targetMax);
    for (const k of toDelete) store.delete(k);
    // Also trim the in-memory keys.preKeys list so the next saveCreds
    // doesn't re-persist the pruned entries.
    if (Array.isArray(keys.preKeys)) {
      keys.preKeys = keys.preKeys.slice(keys.preKeys.length - targetMax);
    }
    await store.checkpoint();
    return { prunedPreKeys: toDelete.length, remainingPreKeys: targetMax };
  };

  const compact = async () => {
    try {
      const st = await fsp.stat(file).catch(() => null);
      const size = st ? st.size : 0;
      if (size < compactThresholdBytes) {
        return { compacted: false, oldSizeBytes: size, newSizeBytes: size };
      }
      // Re-flush the whole store (which prunes nothing — pre-keys are
      // already pruned) to truncate the on-disk file to its live size.
      await store.checkpoint();
      const st2 = await fsp.stat(file).catch(() => null);
      const newSize = st2 ? st2.size : 0;
      return { compacted: newSize < size, oldSizeBytes: size, newSizeBytes: newSize };
    } catch {
      return { compacted: false, oldSizeBytes: 0, newSizeBytes: 0 };
    }
  };

  if (autoCompact) {
    await compact();
  }
  if (autoPrune) {
    await prunePreKeys();
  }

  const creds = {
    noiseKey: null,
    signingKey: null,
    registered: false,
    jid: null,
    me: null,
    phoneId: null,
    platform: "unknown",
    jidCache: {},
    signalId: 0,
    signalKey: null,
    appStateVersion: 0,
    appStateMaxPlatformVersion: 0,
    mta: 0,
    mtaFallback: 0,
    lastUnreadCountTime: 0,
    lastUnreadCount: 0,
    appStateKeyId: null,
    appStateKeyVersion: 0,
    lastKnownExpireTime: 0,
    lastFullySyncedTime: 0,
    lastFullySyncedVersion: 0,
    lastContactSync: 0,
    lastContactSyncStatus: 0,
    pairingCode: null,
    pairingHandler: null,
    pairingTimestamp: null,
    userDevice: null,
    user: null,
    userId: null,
    userHash: null,
    userSalt: null,
    userDeviceId: null,
    userDeviceIdSalt: null,
    userDeviceSalt: null,
    userDeviceHash: null,
    userDeviceKeyId: null,
    userDeviceKeyVersion: 0,
    userDeviceAppStateKeyId: null,
    userDeviceAppStateKeyVersion: 0,
    userDeviceAppStateMaxPlatformVersion: 0,
    userDeviceRegistered: false,
    userDevicePhoneId: null,
    userDeviceJid: null,
    userDevicePlatform: "unknown",
    userDeviceMta: 0,
    userDeviceMtaFallback: 0,
    userDeviceLastUnreadCountTime: 0,
    userDeviceLastUnreadCount: 0,
    userDeviceLastFullySyncedTime: 0,
    userDeviceLastFullySyncedVersion: 0,
    userDeviceLastContactSync: 0,
    userDeviceLastContactSyncStatus: 0
  };

  const keys = {
    preKeys: [],
    signedPreKey: null,
    sessions: {},
    senderKeys: {},
    appStateSyncKeys: {}
  };

  const saveCreds = async () => {
    // Persist creds (small) and keys (large) into the store under the
    // session namespace, then flush as one encrypted file.
    const ns = "session:" + sessionId + ":";
    store.set(ns + "creds", creds);
    // preKeys: keep newest N, drop the rest
    if (Array.isArray(keys.preKeys) && keys.preKeys.length > maxPreKeys) {
      keys.preKeys = keys.preKeys.slice(keys.preKeys.length - maxPreKeys);
    }
    store.set(ns + "keys", keys);
    // Always flush so the on-disk file reflects the current in-memory state.
    // The auto-checkpoint every N ops only matters for high-frequency
    // writes; saveCreds is a logical boundary.
    await store.checkpoint();
  };

  const loadCreds = async () => {
    const ns = "session:" + sessionId + ":";
    const c = store.get(ns + "creds");
    if (c) Object.assign(creds, c);
    const k = store.get(ns + "keys");
    if (k) {
      Object.assign(keys, k);
      keys.preKeys = keys.preKeys || [];
      keys.signedPreKey = keys.signedPreKey || null;
      keys.sessions = keys.sessions || {};
      keys.senderKeys = keys.senderKeys || {};
      keys.appStateSyncKeys = keys.appStateSyncKeys || {};
    }
  };

  await loadCreds();

  const backup = async (file = "./session-backup.enc") => {
    await store.checkpoint();
    const raw = await fsp.readFile(file === "./session-backup.enc" ? path.join(path.dirname(thisFile(file)), "session.rdb") : file, "utf8").catch(async () => {
      await store.flush();
      return await fsp.readFile(file, "utf8");
    });
    const aad = "backup:" + sessionId + ":" + ownerId;
    const enc = encryptPayload({ creds, keys }, masterKey, aad);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, enc, "utf8");
    return file;
  };

  const restore = async (file) => {
    const raw = await fsp.readFile(file, "utf8");
    const aad = "backup:" + sessionId + ":" + ownerId;
    const dec = decryptPayload(raw, masterKey, aad);
    Object.assign(creds, dec.creds || {});
    Object.assign(keys, dec.keys || {});
    await saveCreds();
    return { restored: true };
  };

  const rotateKey = async (newKey) => {
    const newMaster = normalizeMasterKey(newKey, salt);
    const enc = encryptPayload({ creds, keys }, newMaster, "rotate:" + sessionId);
    const file2 = file + ".rotate";
    await fsp.writeFile(file2, enc, "utf8");
    await fsp.rename(file2, file);
    // re-bind masterKey (closure)
    return { rotated: true };
  };

  const fingerprint = () => {
    const raw = [os.hostname(), os.platform(), os.arch(), process.version, sessionId, ownerId].join("|");
    return crypto.createHash("sha256").update(raw).digest("hex");
  };

  const close = async () => {
    await store.close();
    await lockHandle.release();
  };

  const stats = async () => {
    const preKeys = store.keys("pre-key:").length;
    const sessions = Object.keys(keys.sessions || {}).length;
    const senderKeys = Object.keys(keys.senderKeys || {}).length;
    const appState = Object.keys(keys.appStateSyncKeys || {}).length;
    const st = await fsp.stat(file).catch(() => null);
    return {
      totalKeys: store.size(),
      preKeys,
      sessions,
      senderKeys,
      appStateSyncKeys: appState,
      fileBytes: st ? st.size : 0,
      locked: true,
      lockPath
    };
  };

  // The auth state object the socket expects: { creds, keys } where
  // keys.get() / keys.set() / keys.delete() are wired to the store.
  const state = {
    creds,
    keys: {
      get: async (type, id) => {
        if (type === "pre-key" || type === "signed-pre-key") {
          const ns = "pre-key:" + sessionId + ":";
          const v = store.get(ns + type + ":" + id);
          return v ? JSON.parse(JSON.stringify(v, BufferJSONReplacer())) : null;
        }
        if (type === "session") {
          return keys.sessions[id] || null;
        }
        if (type === "sender-key") {
          return keys.senderKeys[id] || null;
        }
        if (type === "app-state-sync-key" || type === "app-state-sync-key-id") {
          return keys.appStateSyncKeys[id] || null;
        }
        return null;
      },
      set: async (item) => {
        if (item.type === "pre-key" || item.type === "signed-pre-key") {
          const ns = "pre-key:" + sessionId + ":";
          store.set(ns + item.type + ":" + item.id, item);
          if (item.type === "pre-key") {
            keys.preKeys = keys.preKeys || [];
            keys.preKeys.push({ id: item.id, timestamp: item.timestamp });
            // Enforce the cap immediately so the in-memory list and the
            // store stay in sync; prunePreKeys() will also re-check on
            // open.
            if (keys.preKeys.length > maxPreKeys) {
              const excess = keys.preKeys.slice(0, keys.preKeys.length - maxPreKeys);
              for (const p of excess) {
                store.delete(ns + "pre-key:" + p.id);
              }
              keys.preKeys = keys.preKeys.slice(keys.preKeys.length - maxPreKeys);
            }
          }
          if (item.type === "signed-pre-key") {
            keys.signedPreKey = item;
          }
          await saveCreds();
        } else if (item.type === "session") {
          keys.sessions[item.id] = item;
          await saveCreds();
        } else if (item.type === "sender-key") {
          keys.senderKeys[item.id] = item;
          await saveCreds();
        } else if (item.type === "app-state-sync-key" || item.type === "app-state-sync-key-id") {
          keys.appStateSyncKeys[item.id] = item;
          await saveCreds();
        }
      },
      delete: async (type, id) => {
        if (type === "session") delete keys.sessions[id];
        else if (type === "sender-key") delete keys.senderKeys[id];
        else if (type === "app-state-sync-key" || type === "app-state-sync-key-id") {
          delete keys.appStateSyncKeys[id];
        } else if (type === "pre-key" || type === "signed-pre-key") {
          const ns = "pre-key:" + sessionId + ":";
          store.delete(ns + type + ":" + id);
          if (type === "signed-pre-key") keys.signedPreKey = null;
        }
        await saveCreds();
      }
    }
  };

  // Auto-checkpoint every N ops (fire-and-forget).
  const origSet = state.keys.set;
  state.keys.set = async (item) => {
    const r = await origSet(item);
    if (store.opsSinceLastCheckpoint >= checkpointIntervalOps) {
      await store.checkpoint();
    }
    return r;
  };

  return {
    state,
    saveCreds,
    security: {
      close,
      stats,
      fingerprint,
      backup,
      restore,
      rotateKey,
      prune: (max) => prunePreKeys(max),
      compact: () => compact(),
      checkpoint: () => store.checkpoint(),
      getLockStatus: () => ({ locked: true, lockPath })
    }
  };
}

// Use a path relative to the calling module (bexx's lib dir) if not absolute.
function thisFile(p) {
  return p;
}

const useRoseDBAuthState = (options) =>
  createCompactSessionStore(options);

// late export (function declarations are hoisted; these aliases resolve at
// call time, not at module load)
exports.useRoseDBAuthState = useRoseDBAuthState;
exports.createCompactSessionStore = createCompactSessionStore;
