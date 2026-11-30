"use strict";
// bexx engine — BaileysManager: run many WhatsApp sessions in one process
// with per-session auth isolation, auto-reconnect, backoff, and state
// tracking.
//
// Auth backends:
//   - "compact" (default, bexx 0.6.1+) — one encrypted .rdb file for all
//     sessions, via useRoseDBAuthState. ~3 MB per 100 sessions.
//   - "multi-file" (legacy) — one auth/ dir per session, via
//     useMultiFileAuthState.
//
// The compact backend is the default because it is dramatically smaller
// and faster. Pass { backend: "multi-file" } to use the legacy one.
//
// Reconnect + per-session error isolation is the real value.
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaileysManager = void 0;
const node_path_1 = require("node:path");
class BaileysManager {
  constructor(makeSocket, options = {}) {
    this._makeSocket = makeSocket;
    this._sessions = new Map(); // id -> { sock, state, auth, retries }
    this._authDir = options.authDir ?? ".bexx-sessions";
    this._maxRetries = options.maxRetries ?? 5;
    this._baseBackoffMs = options.baseBackoffMs ?? 2000;
    this._logger = options.logger;
    this._backend = options.backend ?? "compact";
    this._compactStore = options.compactStore;
    this._compactEncryptionKey = options.encryptionKey ?? "bexx-default-key";
    this._compactFile = options.compactFile ?? node_path_1.join(this._authDir, "multi-session.rdb");
  }

  // Ensure a compact store is available (lazy-init, shared across sessions).
  async _ensureCompactStore() {
    if (this._compactStore) return this._compactStore;
    const { useRoseDBAuthState } = await import("../Utils/session-db.js");
    this._compactStore = useRoseDBAuthState;
    return this._compactStore;
  }

  async create(sessionId, config = {}) {
    if (this._sessions.has(sessionId))
      throw new Error(`session ${sessionId} already exists`);

    let auth;
    if (this._backend === "compact") {
      // Compact backend: one encrypted .rdb file for all sessions.
      const useRoseDBAuthState = await this._ensureCompactStore();
      const store = await useRoseDBAuthState({
        sessionId,
        ownerId: config.ownerId ?? "default",
        file: this._compactFile,
        encryptionKey: config.encryptionKey ?? this._compactEncryptionKey,
        maxPreKeys: config.maxPreKeys ?? 100,
        autoCompact: config.autoCompact ?? true
      });
      auth = store.state;
      // Hook saveCreds to fire on creds.update (the socket emits this on
      // every meaningful credential change).
      auth._saveCreds = store.saveCreds;
      auth._security = store.security;
    } else {
      // Legacy multi-file backend: one auth/ dir per session.
      const authDir = node_path_1.join(this._authDir, sessionId);
      try {
        const authUtils = await import("../Utils/use-multi-file-auth-state.js");
        auth = await authUtils.useMultiFileAuthState(authDir, this._logger);
      } catch {
        auth = null;
      }
      if (!auth)
        auth = {
          creds: {},
          keys: new Map(),
          transaction: async (fn) => fn()
        };
    }

    const sock = await this._makeSocket({
      auth,
      logger: this._logger,
      ...config
    });

    // Wire saveCreds to the socket's creds.update event (compact backend).
    if (auth._saveCreds) {
      sock.ev.on("creds.update", () => {
        auth._saveCreds().catch((err) => {
          this._logger?.warn?.({ sessionId, err: err.message }, "saveCreds failed");
        });
      });
    }

    const entry = {
      sock,
      state: "connecting",
      retries: 0,
      lastDisconnect: null,
      listeners: [],
      backend: this._backend,
      authDir: this._backend === "compact" ? this._compactFile : node_path_1.join(this._authDir, sessionId),
 auth
    };
    sock.ev.on("connection.update", ({ connection: status, lastDisconnect }) => {
      entry.state = status;
      entry.lastDisconnect = lastDisconnect;
      if (status === "close") {
        const code = lastDisconnect?.error?.output?.statusCode ?? 0;
        const shouldReconnect = code !== 408;
        if (shouldReconnect && entry.retries < this._maxRetries) {
          entry.retries += 1;
          const backoff = Math.min(60000, this._baseBackoffMs * 2 ** (entry.retries - 1));
          this._logger?.debug?.({ sessionId, backoff }, "scheduling reconnect");
          setTimeout(() => entry.state !== "closed" && entry.sock.connect?.(), backoff);
        } else if (!shouldReconnect)
          entry.state = "closed";
      } else if (status === "open")
        entry.retries = 0;
    });
    this._sessions.set(sessionId, entry);
// Force an initial flush so the .rdb file exists on disk immediately.
await auth._saveCreds?.().catch(() => {});
    sock.connect?.();
    return entry.sock;
  }

  get(sessionId) {
    return this._sessions.get(sessionId)?.sock;
  }
  state(sessionId) {
    return this._sessions.get(sessionId)?.state;
  }
  states() {
    return [...this._sessions.entries()].reduce((acc, [id, e]) => {
      acc[id] = e.state;
      return acc;
    }, {});
  }
  // Compact backend: stats across all sessions (pre-keys, file size, etc).
async stats() {
 if (this._backend !== "compact") {
 return { backend: this._backend, sessions: this._sessions.size };
 }
 const first = this._sessions.values().next().value;
 if (first?.auth?._security) {
 const sec = first.auth._security;
 const s = await sec.stats();
 return {
 backend: "compact",
 sessions: this._sessions.size,
 totalKeys: s.totalKeys,
 preKeys: s.preKeys,
 fileBytes: s.fileBytes,
 locked: s.locked,
 lockPath: s.lockPath
 };
 }
 return { backend: "compact", sessions: this._sessions.size };
}
 async close(sessionId) {
 const entry = this._sessions.get(sessionId);
 if (!entry)
 return;
 entry.state = "closed";
 entry.sock.end?.();
 this._sessions.delete(sessionId);
 }
 async closeAll() {
 for (const id of [...this._sessions.keys()])
 await this.close(id);
 }
 has(sessionId) {
 return this._sessions.has(sessionId);
 }
 size() {
 return this._sessions.size;
 }
}
exports.BaileysManager = BaileysManager;
