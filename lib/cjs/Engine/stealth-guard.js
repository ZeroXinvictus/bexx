"use strict";
// bexx Stealth Guard — anti-detect group. When a group member's message
// arrives as a CIPHERTEXT stub (WA "hide" flag on decrypt failure), the
// guard tracks failures per author and auto-revokes / re-invites the
// member after a threshold. Owners / admins / protected numbers are
// exempt. All logs are throttled so a spammer can't flood the console.
//
// Public surface:
//   sock.stealth = makeStealthGuard(sock, opts)
//   sock.stealth.setMode(chatJid, MODE_ON | MODE_OFF | MODE_WARN)
//   sock.stealth.getMode(chatJid)
//   sock.stealth.inspect(msg, upsertType)  // manual (called from upsert)
//   sock.stealth.stats()
//
// Modes:
//   MODE_OFF (0)  — do nothing (default per chat)
//   MODE_ON  (1)  — auto-revoke failing authors after threshold
//   MODE_WARN(2)  — log only, no action
//
// The guard is additive: it only hooks messages.upsert + CB:message,
// never modifies the existing engine. It is wired by makeWASocket when
// config.stealth.enabled !== false.
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeStealthGuard = makeStealthGuard;
exports.MODE_OFF = 0;
exports.MODE_ON = 1;
exports.MODE_WARN = 2;
Object.defineProperty(exports, "makeStealthGuard", { enumerable: true, get: function () { return makeStealthGuard; } });
Object.defineProperty(exports, "MODE_OFF", { enumerable: true, get: function () { return MODE_OFF; } });
Object.defineProperty(exports, "MODE_ON", { enumerable: true, get: function () { return MODE_ON; } });
Object.defineProperty(exports, "MODE_WARN", { enumerable: true, get: function () { return MODE_WARN; } });

const MODE_OFF = 0;
const MODE_ON = 1;
const MODE_WARN = 2;
const CIPHERTEXT_STUB = 2;

const DEFAULTS = {
  threshold: 3,
  windowMs: 30_000,
  graceMs: 6_000,
  warmupMs: 180_000,
  maxAgeMs: 30_000,
  cooldownMs: 60_000,
  breakerAuthors: 3,
  breakerPauseMs: 600_000,
  noticeEveryMs: 300_000,
  revokeBudgetMs: 5_000,
  reasonPattern: /SenderKeyRecord|No session found to decrypt message|No session record|No sender key|sender ?key/i
};

function normJid(jid) {
  return String(jid || "").replace(/:\d+@/, "@");
}

function digitsOf(entry) {
  let raw = "";
  if (Array.isArray(entry)) {
    raw = String(entry[0] || "");
  } else if (entry && typeof entry === "object") {
    raw = String(entry.jid || entry.id || entry.number || "");
  } else {
    raw = String(entry || "");
  }
  return raw.split("@")[0].split(":")[0].replace(/[^0-9]/g, "");
}

function extractRawJid(entry) {
  if (Array.isArray(entry)) {
    if (entry.length >= 3 && entry[2] === false) return "";
    return String(entry[0] || "");
  }
  if (entry && typeof entry === "object") {
    return String(entry.jid || entry.id || entry.number || "");
  }
  return String(entry || "");
}

// throttled warn — same message within 60s is suppressed, only a count
// is emitted at the end of the window.
function makeThrottledWarn() {
  const state = new Map();
  return (key, message, ...rest) => {
    const now = Date.now();
    const item = state.get(key);
    if (item && now - item.at < 60_000) {
      item.count++;
      return;
    }
    const suppressed = item?.count || 0;
    state.set(key, { at: now, count: 0 });
    if (state.size > 300) {
      for (const [k, v] of state.entries()) {
        if (now - v.at > 300_000) state.delete(k);
      }
    }
    console.warn(
      suppressed ? `${message} (+${suppressed} kejadian sama ditahan)` : message,
      ...rest
    );
  };
}

function makeStealthGuard(sock, options = {}) {
  const cfg = { ...DEFAULTS, ...(options.config ?? {}) };
  const warn = makeThrottledWarn();
  const attachedSockets = new WeakSet();

  const seen = new Map();
  const handled = new Map();
  const byAuthor = new Map();
  const groupAuthors = new Map();
  const pauses = new Map();
  const notices = new Map();
  const memoryModes = new Map();
  const runtimes = new WeakMap();

  const getMode = (chat) => {
    const key = normJid(chat);
    if (memoryModes.has(key)) return memoryModes.get(key) || 0;
    // allow the host bot to store per-chat mode on globalThis.db (the common
    // shape used by bexx-based frameworks)
    const dbChat =
      globalThis.db?.data?.chats?.[key] ??
      globalThis.db?.data?.groups?.[key];
    if (dbChat && typeof dbChat.antistealth !== "undefined") {
      return Number(dbChat.antistealth) || 0;
    }
    return 0;
  };

  const setMode = (chat, mode) => {
    memoryModes.set(normJid(chat), Number(mode) || 0);
  };

  const ensureRuntime = (s) => {
    let rt = runtimes.get(s);
    if (!rt) {
      rt = { readyAt: Date.now(), hidden: new Map() };
      runtimes.set(s, rt);
    }
    return rt;
  };

  const prune = (map, now) => {
    if (map.size < 400) return;
    for (const [key, value] of map.entries()) {
      const expiresAt =
        typeof value === "number" ? value : value?.expiresAt;
      if (typeof expiresAt === "number" && expiresAt <= now) map.delete(key);
    }
  };

  const getSelfIds = (s) => {
    const raw = [
      s?.user?.id,
      s?.user?.lid,
      s?.authState?.creds?.me?.id,
      s?.authState?.creds?.me?.lid
    ].filter(Boolean);
    return {
      jids: new Set(raw.map(normJid).filter(Boolean)),
      digits: new Set(raw.map(digitsOf).filter(Boolean))
    };
  };

  const authorIdsOf = (msg) =>
    [...new Set(
      [msg.key?.participant, msg.key?.participantAlt, msg.participant]
        .filter(Boolean)
        .map(normJid)
    )];

  const isExemptAuthor = async (s, ids, meta) => {
    const self = getSelfIds(s);
    const digits = new Set(ids.map(digitsOf).filter(Boolean));
    for (const id of ids) {
      if (self.jids.has(id)) return { exempt: true, reason: "owner/bot" };
    }
    // protected numbers: owner list + globalThis.owner (host-bot convention)
    const protectedNumbers = Array.isArray(globalThis.owner)
      ? globalThis.owner
      : [];
    const protectedDigits = new Set(
      [...protectedNumbers, ...self.digits].map(digitsOf).filter(Boolean)
    );
    for (const d of digits) {
      if (protectedDigits.has(d)) return { exempt: true, reason: "owner/bot" };
    }
    // group admins
    for (const p of meta?.participants || []) {
      const forms = [p.id, p.jid, p.lid, p.phoneNumber]
        .filter(Boolean)
        .map(normJid);
      const same =
        forms.some((f) => ids.includes(f)) ||
        forms.some((f) => digits.has(digitsOf(f)));
      if (same && (p.admin === "admin" || p.admin === "superadmin")) {
        return { exempt: true, reason: "admin" };
      }
    }
    return { exempt: false };
  };

  const isBotAdminIn = (s, meta) => {
    const self = getSelfIds(s);
    return (meta?.participants || []).some((p) => {
      const forms = [p.id, p.jid, p.lid, p.phoneNumber]
        .filter(Boolean)
        .map(normJid);
      const isAdmin = p.admin === "admin" || p.admin === "superadmin";
      return isAdmin && forms.some((f) => self.jids.has(f) || digitsOf(f) && self.digits.has(digitsOf(f)));
    });
  };

  const fetchMeta = async (s, chat) => {
    try {
      return await s.groupMetadata(chat);
    } catch {
      return null;
    }
  };

  const waitForReadable = (dedupKey, authorIds, graceMs) => {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(check);
        resolve(val);
      };
      const timer = setTimeout(() => finish(false), graceMs);
      // poll the upsert queue for a readable version of the same message
      const check = setInterval(() => {
        const readable =
          byAuthor.get(dedupKey)?.readable;
        if (readable) finish(true);
      }, 250);
      check.unref?.();
      timer.unref?.();
    });
  };

  const registerFailure = ({ chat, author, id, cfg: c, now }) => {
    const reg = groupAuthors.get(chat) || { ids: new Set(), count: 0, distinctAuthors: new Set(), at: now };
    reg.ids.add(id);
    reg.count++;
    reg.distinctAuthors.add(author);
    groupAuthors.set(chat, reg);
    return reg;
  };

  const revokeOne = async (s, chat, id, author) => {
    const until = (handled.get(`${chat}:${author}`) || 0) + c.cooldownMs;
    handled.set(`${chat}:${author}`, until);
    try {
      await s.groupParticipantsUpdate(chat, [author], "demote");
      await s.groupParticipantsUpdate(chat, [author], "remove");
      warn(`stealth-revoke:${chat}`, `[STEALTH] revoke+remove ${author} di ${chat}`);
    } catch (err) {
      warn(`stealth-revoke-err:${chat}`, `[STEALTH] gagal revoke ${author} di ${chat}:`, err.message);
    }
  };

  const act = async ({ sock: s, chat, author, authorIds, ids, count, distinctAuthors, mode, cfg: c, now }) => {
    if (mode === MODE_WARN) {
      warn(`stealth-warn:${chat}`, `[STEALTH] ${count} kegagalan di ${chat} dari ${distinctAuthors.size} author (mode=WARN, no action)`);
      return "warn";
    }
    // circuit breaker: if too many distinct authors are failing in the
    // same window, the group is broken (not a single spammer). Pause
    // for breakerPauseMs instead of revoking everyone.
    if (distinctAuthors.size >= c.breakerAuthors) {
      const pauseUntil = now + c.breakerPauseMs;
      pauses.set(chat, pauseUntil);
      warn(`stealth-breaker:${chat}`, `[STEALTH] circuit breaker: ${distinctAuthors.size} author gagal di ${chat}, pause ${Math.round(c.breakerPauseMs / 1000)}s`);
      return "breaker";
    }
    if ((pauses.get(chat) || 0) > now) {
      return "paused";
    }
    const meta = await fetchMeta(s, chat);
    if (!meta) return "no-meta";
    const exempt = await isExemptAuthor(s, authorIds, meta);
    if (exempt.exempt) return "exempt-" + exempt.reason;
    const handledUntil = handled.get(`${chat}:${author}`) || 0;
    if (handledUntil > now) return "handled";
    if (isBotAdminIn(s, meta)) {
      for (const id of ids) {
        await revokeOne(s, chat, id, author);
      }
      return "revoked";
    }
    // bot is not admin: notify the owner (via globalThis.notify if set)
    const notice = globalThis.notify?.[chat];
    if (notice && now - (notices.get(chat) || 0) > c.noticeEveryMs) {
      notices.set(chat, now);
      warn(`stealth-notice:${chat}`, `[STEALTH] ${count} pesan tak terbaca di ${chat} dari ${author}, bot bukan admin — revoke tidak mungkin`);
      if (typeof notice === "function") {
        try {
          notice({
            chat,
            author,
            count,
            reason: `${count} pesan tak terbaca dalam ${Math.round(c.windowMs / 1000)} detik`
          });
        } catch {}
      }
    }
    return "notified";
  };

  const inspect = async (s, msg, upsertType) => {
    try {
      if (!msg?.key) return "off";
      const chat = normJid(msg.key.remoteJid);
      if (!chat.endsWith("@g.us")) return "not-group";
      if (msg.message) {
        return "readable";
      }
      if (msg.messageStubType !== CIPHERTEXT_STUB && msg.messageStubType !== "CIPHERTEXT") {
        return "not-stub";
      }
      if (msg.key.fromMe) return "from-me";
      const now = Date.now();
      const rt = ensureRuntime(s);
      const ts = msg.messageTimestamp;
      const tsSec =
        typeof ts === "number" ? ts : Number(ts?.toNumber?.() ?? ts ?? 0);
      if (tsSec > 0 && now - tsSec * 1000 > cfg.maxAgeMs) return "old";
      if (now < rt.readyAt + cfg.warmupMs) return "warmup";
      const id = msg.key.id;
      const authorIds = authorIdsOf(msg);
      const author = authorIds[0];
      if (!id || !author) return "no-id";
      const hiddenKey = `${chat}:${id}`;
      if ((rt.hidden.get(hiddenKey) || 0) > now) return "hidden-class";
      const reason = String(msg.messageStubParameters?.[0] ?? "");
      if (!cfg.reasonPattern.test(reason)) {
        warn(`stealth-reason:${reason}`, `[STEALTH] gagal-dekripsi tidak dihitung (alasan: ${reason || "kosong"})`);
        return "reason-ignored";
      }
      const dedupKey = `${chat}:${author}:${id}`;
      const seenUntil = seen.get(dedupKey) || 0;
      if (seenUntil > now) return "duplicate";
      seen.set(dedupKey, now + 60_000);
      prune(seen, now);
      prune(handled, now);
      prune(notices, now);
      prune(pauses, now);

      const mode = getMode(chat);
      if (mode === MODE_OFF) return "group-off";

      const arrivedReadable = await waitForReadable(dedupKey, authorIds, cfg.graceMs);
      if (arrivedReadable) return "retry-ok";

      const after = Date.now();
      const reg = registerFailure({ chat, author, id, cfg, now: after });
      if (reg.count < cfg.threshold) {
        warn(
          `stealth-isolated:${chat}:${author}`,
          `[STEALTH] kegagalan terisolasi di ${chat} (${author}, ${reg.count}/${cfg.threshold}, upsert=${upsertType || "?"}, alasan=${reason})`
        );
        return "below-threshold";
      }

      return await act({
        sock: s,
        chat,
        author,
        authorIds,
        ids: reg.ids,
        count: reg.count,
        distinctAuthors: reg.distinctAuthors,
        mode,
        cfg,
        now: after
      });
    } catch (err) {
      warn("stealth-error", "[STEALTH] error:", err.message);
      return "error";
    }
  };

  // Wire into the socket.
  const attach = (s) => {
    if (!s || attachedSockets.has(s)) return s;
    attachedSockets.add(s);
    ensureRuntime(s);
    try {
      s.ev?.on?.("connection.update", ({ connection }) => {
        if (connection === "open") {
          ensureRuntime(s).readyAt = Date.now();
        }
      });
    } catch {}
    try {
      s.ev?.on?.("messages.upsert", ({ messages, type }) => {
        for (const msg of messages || []) {
          inspect(s, msg, type).catch(() => {});
        }
      });
    } catch {}
    try {
      s.ws?.on?.("CB:message", (node) => {
        try {
          const children = Array.isArray(node?.content) ? node.content : [];
          const enc = children.find(
            (c) => c?.tag === "enc" && c?.attrs?.type === "skmsg"
          );
          if (!enc || enc.attrs["decrypt-fail"] !== "hide") return;
          const key = `${normJid(node.attrs?.from)}:${node.attrs?.id}`;
          const now = Date.now();
          ensureRuntime(s).hidden.set(key, now + 60_000);
          prune(ensureRuntime(s).hidden, now);
        } catch {}
      });
    } catch {}
    return s;
  };

  const stats = () => ({
    seen: seen.size,
    handled: handled.size,
    groupAuthors: groupAuthors.size,
    pauses: pauses.size,
    notices: notices.size,
    modes: memoryModes.size,
    cfg
  });

  const engine = {
    MODE_OFF,
    MODE_ON,
    MODE_WARN,
    attach,
    isAttached: (s) => attachedSockets.has(s),
    setMode,
    getMode,
    getConfig: () => ({ ...cfg }),
    inspect: (msg, upsertType) => inspect(sock, msg, upsertType),
    stats,
    // reset all in-memory state (tests / hot-reload)
    __reset: () => {
      seen.clear();
      handled.clear();
      byAuthor.clear();
      groupAuthors.clear();
      pauses.clear();
      notices.clear();
      memoryModes.clear();
    }
  };

  if (options.enabled !== false) {
    attach(sock);
  }

  return engine;
}
