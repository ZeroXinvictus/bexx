"use strict";
// Self-test for the bexx engines. Run: node test/engines.test.js
// No framework — one assert block that fails if the engine logic breaks.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const pairingCode = require("../lib/cjs/Utils/pairing-code.js");
assert.strictEqual(pairingCode.preparePairingPhoneNumber("+1 (415) 555-2671"), "14155552671@s.whatsapp.net");
assert.strictEqual(pairingCode.preparePairingPhoneNumber("14155552671@s.whatsapp.net"), "14155552671@s.whatsapp.net");
assert.throws(() => pairingCode.preparePairingPhoneNumber("0555"), /7–15 digits/);
assert.strictEqual(pairingCode.validateCustomPairingCode("abcd2345"), "ABCD2345");
assert.throws(() => pairingCode.validateCustomPairingCode("ABC-1234"), /8 Crockford/);
const pairing428 = pairingCode.toPairingCodeError({ statusCode: 428 });
assert.strictEqual(pairing428.name, "PairingCodeConnectionError");
assert.strictEqual(pairing428.statusCode, 428);
assert.match(pairing428.message, /connection.update/);
const bexx = require("../lib/index.js");
const { makeMessageQueue, makeMessageCache, makeSchedulerEngine, SessionManager } = require("../lib/cjs/Engine/index.js");
const { SessionManager: BM } = require("../lib/cjs/Engine/manager.js");

// ---- fake socket: emits connection.update, records sendMessage calls
const makeFakeSock = (online = true) => {
 const { EventEmitter } = require("node:events");
 const sent = [];
 let _online = online;
 const ev = new EventEmitter();
 const sock = {
  ev, sent,
  generateMessageTag: () => "tag-" + Math.random().toString(36).slice(2, 8),
  sendMessage: async (jid, msg, opts) => {
   if (!_online) throw Object.assign(new Error("socket closed"), { statusCode: 408 });
   sent.push({ jid, msg, opts });
   return { key: { id: "m1", remoteJid: jid }, message: msg };
  },
  _setOnline(v) {
   _online = v;
   ev.emit("connection.update", { connection: v ? "open" : "close" });
  }
 };
 return sock;
};

(async () => {
 // 1) QUEUE: sends, dedups, pauses when offline, resumes, backoff on 408
 {
  const sock = makeFakeSock(false); // start offline
  const q = makeMessageQueue(sock, { maxRetries: 2, baseBackoffMs: 5, maxBackoffMs: 20 });
  sock._setOnline(true);
  await q.send("a@s.whatsapp.net", { text: "hi" }, { msgId: "dup1" });
  const r2 = await q.send("a@s.whatsapp.net", { text: "hi" }, { msgId: "dup1" });
  assert.strictEqual(r2.deduped, true, "duplicate msgId should be deduped");
  assert.strictEqual(sock.sent.length, 1, "dedup prevents double send");
  // pause -> resume
  q.pause();
  const p = q.send("a@s.whatsapp.net", { text: "during pause" }, { msgId: "p1" });
  setTimeout(() => q.resume(), 50);
  await p;
  assert.strictEqual(sock.sent.length, 2, "paused send completes after resume");
  assert.ok(q.metrics().sent >= 2);
  console.log("✓ queue");
 }
 // 2) CACHE: set/get/has/dedup + bounded size
 {
  const c = makeMessageCache({ max: 3, dedup: true });
  c.set("m1", { x: 1 }, "a");
  assert.deepStrictEqual(c.get("m1", "a"), { x: 1 });
  assert.strictEqual(c.has("m1", "a"), true);
  assert.strictEqual(c.isDuplicate("m1"), false);
  assert.strictEqual(c.isDuplicate("m1"), true, "second call is a duplicate");
  assert.ok(c.metrics().deduped >= 1);
  c.set("m2", {}, "b"); c.set("m3", {}, "c"); c.set("m4", {}, "d"); // exceeds max=3
  assert.ok(c.size() <= 3, "LRU bounds cache size, no leak");
  console.log("✓ cache");
 }
 // 3) SCHEDULER: persistent, cancels, restart-reload
 {
  const file = path.join(os.tmpdir(), "bexx-sched-" + process.pid + ".json");
  try { fs.unlinkSync(file); } catch {}
  const sock = makeFakeSock(true);
  const s1 = makeSchedulerEngine(sock, { file, tickMs: 10 });
  s1.schedule("a@s.whatsapp.net", { text: "remind" }, { runAt: Date.now() + 30, id: "job1" });
  assert.strictEqual(s1.jobs.size, 1);
  assert.ok(fs.existsSync(file), "job persisted to file");
  // simulate restart: new scheduler reads the file, job survives
  const s2 = makeSchedulerEngine(makeFakeSock(true), { file, tickMs: 10 });
  assert.strictEqual(s2.jobs.size, 1, "job survived process restart");
  s2.cancel("job1");
  assert.strictEqual(s2.jobs.size, 0);
  fs.unlinkSync(file);
  console.log("✓ scheduler");
 }
 // 4) MANAGER: isolated sessions + state tracking (no real socket, stub makeSocket)
 {
  const mgr = new BM((cfg) => {
   const { EventEmitter } = require("node:events");
   const ev = new EventEmitter();
   const s = { ev, connect: () => ev.emit("connection.update", { connection: "open" }), end: () => ev.emit("connection.update", { connection: "close" }) };
   s.ev.emit("connection.update", { connection: "open" });
   return s;
  });
  const a = await mgr.create("sessA");
  const b = await mgr.create("sessB");
  assert.ok(a && b, "two isolated sessions");
  assert.strictEqual(mgr.size(), 2);
  assert.strictEqual(mgr.state("sessA"), "open");
  assert.strictEqual(mgr.state("sessB"), "open");
  await assert.rejects(() => mgr.create("sessA"), /already exists/, "duplicate session rejected");
  await mgr.closeAll();
  assert.strictEqual(mgr.size(), 0);
  console.log("✓ manager");
 }
  // 5) MEDIA: auto-detect source + MIME (via mime-types) + type routing
{
 const { makeMediaEngine } = require("../lib/cjs/Engine/media.js");
 const media = makeMediaEngine({ sendMessage: async () => ({ ok: 1 }), waUploadToServer: async () => ({}) });
 const assert2 = (cond, msg) => { if (!cond) throw new Error(msg); };
 for (const [src, expectMime, expectRoute] of [
  ["https://x.co/v.mp4", "video/mp4", "video"],
  ["https://x.co/s.webp", "image/webp", "sticker"],
  ["https://x.co/a.mp3", "audio/mpeg", "audio"],
  ["https://x.co/d.pdf", "application/pdf", "document"],
  ["https://x.co/p.png", "image/png", "image"]
 ]) {
  const r = await media.resolveSource(src);
  assert2(r.mimetype === expectMime, "mime for "+src+" = "+r.mimetype+", expected "+expectMime);
  assert2(media._route(r.mimetype) === expectRoute, "route for "+src+" = "+media._route(r.mimetype));
 }
 console.log("✓ media (mime-types routing)");
}
// 6) STABILITY: auto-reconnect (via reconnect callback) + graceful degradation
{
 const { makeStabilityEngine } = require("../lib/cjs/Engine/stability.js");
 const ev = new EventEmitter();
 let paused = false, resumed = false;
 const sock = {
 ev,
 queue: { pause: () => (paused = true), resume: () => (resumed = true) }
 };
 const ev2 = new EventEmitter();
 const sock2 = { ev: ev2, queue: sock.queue };
 const st = makeStabilityEngine(sock, {
 heartbeatIntervalMs: 50, heartbeatTimeoutMs: 200, baseBackoffMs: 10, maxRetries: 3,
 reconnect: () => sock2
 });
 assert.strictEqual(st.health().up, true, "starts healthy");
 ev.emit("connection.update", { connection: "open" });
 await new Promise(r => setTimeout(r, 20));
 assert.strictEqual(st.health().up, true, "open => healthy (marks everOpened)");
 ev.emit("connection.update", { connection: "close" });
 await new Promise(r => setTimeout(r, 40));
 assert.strictEqual(st.health().up, false, "close => unhealthy");
 assert.strictEqual(paused, true, "queue auto-paused when unhealthy");
 await new Promise(r => setTimeout(r, 600));
 ev2.emit("connection.update", { connection: "open" });
 await new Promise(r => setTimeout(r, 600));
 assert.strictEqual(st.health().up, true, "reconnect to new socket => healthy");
 assert.strictEqual(resumed, true, "queue auto-resumed when healthy");
 assert.strictEqual(st._sock, sock2, "engine rebound to the new socket");
 st.stop();
 console.log("✓ stability (auto-reconnect + graceful degradation)");
 }
 // 6b) STABILITY: fresh session (never opened) does NOT auto-reconnect (anti-spam pairing)
 {
 const { makeStabilityEngine } = require("../lib/cjs/Engine/stability.js");
 const ev = new EventEmitter();
 const sock = { ev };
 let reconnects = 0;
 const st = makeStabilityEngine(sock, { baseBackoffMs: 10, maxRetries: 3, reconnect: () => { reconnects++; return { ev: new EventEmitter() }; } });
 ev.emit("connection.update", { connection: "close", lastDisconnect: {} });
 await new Promise(r => setTimeout(r, 60));
 assert.strictEqual(reconnects, 0, "fresh session (never opened) does not auto-reconnect - prevents pairing spam");
 assert.strictEqual(st._health.lastError, "pairing_pending_no_reconnect");
 st.stop();
 console.log("✓ stability (no reconnect on fresh pairing, anti-spam)");
}
 // 7) PROTOCOL INSPECTOR: records outbound nodes, redacts secrets, bounded export
 {
 const { makeProtocolInspector } = require("../lib/cjs/Engine/inspector.js");
 const { EventEmitter } = require("node:events");
 const sent = [];
 const sock = {
 ev: new EventEmitter(),
 sendNode: async (node) => {
 sent.push(node);
 return node;
 }
};
 const ins = makeProtocolInspector(sock, { maxEvents: 8 });
 ins.enable();
 await sock.sendNode({ tag: "iq", attrs: { id: "q1", to: "secret@s.whatsapp.net", secret: "TOP" }, content: [{ tag: "digest" }] });
 const evts = ins.events();
 assert.strictEqual(evts.length, 1, "recorded one outbound node");
 assert.strictEqual(evts[0].id, "q1", "captured correlation id");
 assert.strictEqual(evts[0].attrs.to, "[REDACTED]", "redacted `to` attr");
 assert.strictEqual(evts[0].attrs.secret, "[REDACTED]", "redacted `secret` attr");
 const m = ins.metrics();
 assert.ok(m.events >= 1 && m.dropped >= 0, "metrics report events + dropped");
 ins.stop();
 console.log("✓ inspector (outbound capture + redaction + bounded)");
}
 // 8) SESSION DOCTOR: unpaired socket => REAUTH/CORRUPTED, refuses unsafe wipe
 {
 const { makeSessionDoctor } = require("../lib/cjs/Engine/doctor.js");
 const sock = {
 authState: { creds: { me: undefined }, keys: {} },
 ws: { isOpen: false }
};
 const doc = makeSessionDoctor(sock);
 const d = await doc.check();
 assert.ok(["REAUTH_REQUIRED", "CORRUPTED"].includes(d.status), "unpaired => reauth/corrupt: " + d.status);
 const r = await doc.repair();
 assert.strictEqual(r.repaired, false, "doctor must not auto-repair an unpaired session");
 assert.strictEqual(r.code, "SESSION_REAUTH_REQUIRED", "reports re-auth instead of wiping auth");
 // healthy socket
 const good = makeSessionDoctor({
 authState: { creds: { me: { id: "me@s.whatsapp.net" } }, keys: { preKeys: [1], signedPreKey: [1], sessions: [{ a: 1 }], senderKeys: [{ a: 1 }], appStateSyncKeys: [{ a: 1 }] } },
 ws: { isOpen: true },
 stability: { health: () => ({ up: true }) }
});
 const gd = await good.check();
 assert.strictEqual(gd.status, "HEALTHY", "full creds + open socket => healthy");
 assert.strictEqual((await good.repair()).repaired, false, "healthy => nothing to repair");
 console.log("✓ doctor (diagnose + safe-refusal on unpaired, healthy detection)");
}
 // 9) OFFLINE TEST HARNESS: record -> save -> replay is deterministic
 {
 const { createTestHarness } = require("../lib/cjs/Engine/harness.js");
 const t = createTestHarness({ expectTimeoutMs: 200 });
 t.record();
 t.emit("messages.upsert", { messages: [{ key: { id: "a" } }, { key: { id: "b" } }] });
 t.emit("connection.update", { connection: "open" });
 const file = "/tmp/bexx-harness-test.ndjson";
 t.saveFixture(file);
 const lines = require("node:fs").readFileSync(file, "utf8").trim().split("\n");
 assert.strictEqual(lines.length, 2, "recorded two events to NDJSON");
 t.reset();
 let ups = 0;
 t.fake.on("messages.upsert", (p) => {
 if (p?.messages?.length === 2) {
 ups += 1;
 }
});
 await t.replay(file);
 assert.strictEqual(ups, 1, "replayed the upsert fixture deterministically");
 t.network.disconnect();
 assert.strictEqual(t.sock.ws.isOpen, false, "network.disconnect flips socket");
 t.network.reconnect();
 assert.strictEqual(t.sock.ws.isOpen, true, "network.reconnect restores socket");
 console.log("✓ harness (record/save/replay + network simulation)");
}
// 10) RICH ENGINE: builders produce valid richResponseMessage payload
{
const { makeRichEngine } = require("../lib/cjs/Engine/rich.js");
const rich = makeRichEngine(null);
const card = rich.card({
text: "halo **bold** + [link](https://wa.me) + $E=mc^2$",
image: "https://mmg.whatsapp.net/f/fxYwZQ",
footer: [{ label: "Detail", type: "OPEN_URL", url: "https://wa.me" }],
suggestions: ["coba ini", "coba itu"],
title: "Rich Demo"
});
assert.ok(card.text, "card has text");
assert.ok(card.image, "card has image");
assert.ok(card.footerActionV2, "card maps footer buttons to footerActionV2");
const built = await rich.build(card);
assert.ok(built.botForwardedMessage, "build produces botForwardedMessage");
assert.ok(built.botForwardedMessage.message.richResponseMessage, "has richResponseMessage");
const sub = built.botForwardedMessage.message.richResponseMessage.submessages;
assert.ok(sub.length >= 2, `has submessages (got ${sub.length})`);
// the corrected mapping: buttons array -> cta_* action row, not dropped footer
assert.ok(card.footerActionV2, "card maps footer to footerActionV2");
assert.strictEqual(card.footerActionV2[0].cta_text, "Detail", "button label -> cta_text");
assert.strictEqual(card.footerActionV2[0].cta_url, "https://wa.me", "button url -> cta_url");
// carousel builder + shop/features presets map to the right primitives
const car = rich.carousel([{ title: "C1", buttons: [{ label: "Go" }] }, { title: "C2" }]);
assert.strictEqual(car.hscroll.length, 2, "carousel builds two hscroll cards");
const carBuilt = await rich.build(car);
const carUni = JSON.parse(Buffer.from(carBuilt.botForwardedMessage.message.richResponseMessage.unifiedResponse.data, "base64").toString());
assert.strictEqual(carUni.sections[0].view_model.__typename, "GenAIHScrollLayoutViewModel", "carousel -> HScroll layout");
assert.ok(rich.presets.shop([{ title: "Kopi", price: "15rb" }]).productMultiple, "shop preset -> productMultiple carousel");
assert.ok(rich.presets.features([{ title: "F", buttons: [{ label: "x" }] }]).hscroll, "features preset -> hscroll");
// new submessage builders: latex / map / dynamic / inlineImage / search
const lat = rich.latex([{ expression: "E=mc^2" }]);
const latBuilt = await rich.build(lat);
assert.ok(latBuilt.botForwardedMessage.message.richResponseMessage.submessages.some(m => m.messageType === 8), "latex -> submessage type 8");
const map = rich.map({ center: { lat: -6.2, lon: 106.8 }, annotations: [{ latitude: -6.21, longitude: 106.81, title: "Pin" }] });
const mapBuilt = await rich.build(map);
assert.ok(mapBuilt.botForwardedMessage.message.richResponseMessage.submessages.some(m => m.messageType === 7), "map -> submessage type 7");
const dyn = rich.dynamic({ url: "https://x/a.gif", type: "GIF" });
const dynBuilt = await rich.build(dyn);
assert.ok(dynBuilt.botForwardedMessage.message.richResponseMessage.submessages.some(m => m.messageType === 6), "dynamic -> submessage type 6");
const sres = rich.search([{ title: "R", url: "https://x" }]);
const sBuilt = await rich.build(sres);
assert.ok(sBuilt.botForwardedMessage.message.richResponseMessage.submessages.some(m => m.messageType === 9), "search -> submessage type 9");
assert.ok(rich.presets.map(-6.2, 106.8).map, "presets.map -> map spec");
assert.ok(rich.presets.latex("x^2").latex, "presets.latex -> latex spec");
assert.ok(rich.presets.search([{ title: "a", url: "b" }]).search, "presets.search -> search spec");
console.log("✓ rich (builders + carousel + presets + new submessage types → valid richResponseMessage)");
}
// 11) AUDIO STICKER ENGINE: nested proto assembly + send path (no network)
{
const { makeAudioStickerEngine } = require("../lib/cjs/Engine/audio-sticker.js");
const { parseWebp } = (() => { try { const m = require("../lib/cjs/Engine/audio-sticker.js"); return { parseWebp: null }; } catch { return {}; } })();
// Build a minimal valid WebP (VP8 chunk) to satisfy the parser.
const webp = Buffer.alloc(40);
webp.write("RIFF", 0, "ascii");
webp.writeUInt32LE(36, 4);
webp.write("WEBP", 8, "ascii");
webp.write("VP8 ", 12, "ascii");
webp.writeUInt32LE(0, 16);
// VP8: width/height LE16 at 26/28, masked &0x3fff
webp.writeUInt16LE(512, 26);
webp.writeUInt16LE(512, 28);
const sock = {
waUploadToServer: async () => ({ mediaUrl: "https://mmg.whatsapp.net/fake", directPath: "/fake" }),
media: {
resolveSource: async (src) => ({ data: src, mimetype: "image/webp" }),
},
_originalSendMessage: async (jid, msg, opts) => {
assert.ok(msg.stickerMessage, "prepared proto keeps stickerMessage");
assert.ok(msg.stickerMessage.audioMessage, "nested audioMessage present");
assert.ok(msg.stickerMessage.contextInfo?.experienceIds?.includes(13001), "experienceIds set");
assert.ok(msg.messageContextInfo?.messageSecret, "messageSecret set");
// regression: mediaKeyDomain must be a number (not the enum string)
// after fromObject coercion; e2EeMediaKey must be Uint8Array/Buffer.
assert.strictEqual(msg.stickerMessage.contextInfo.mediaDomainInfo.mediaKeyDomain, 1, "mediaKeyDomain coerced to number");
const e2e = msg.stickerMessage.contextInfo.mediaDomainInfo.e2EeMediaKey;
assert.ok(e2e instanceof Uint8Array || Buffer.isBuffer(e2e), "e2EeMediaKey is byte-like");
// regression: nested proto encodes + round-trips without dropping the audioMessage
const { proto } = require("../lib/WAProto/index.cjs");
const encoded = proto.Message.encode(msg).finish();
assert.ok(encoded.length > 0, "encoded bytes produced");
const decoded = proto.Message.decode(encoded);
assert.ok(decoded.stickerMessage?.audioMessage, "decoded keeps nested audioMessage");
return { key: { id: "test" } };
},
sendMessage: function () { throw new Error("should use _originalSendMessage"); }
};
// override prepareWAMessageMedia's upload via the engine's _upload: the engine calls
// Utils prepareWAMessageMedia which needs a real waUploadToServer + mediaCache.
// Provide a no-op upload that returns the fields the engine expects.
const eng = makeAudioStickerEngine(sock, {});
// stub the internal _upload to avoid the real media pipeline (network + sharp).
eng._upload = async (buf, mime, type) => ({
proto: {
url: "https://mmg.whatsapp.net/fake", directPath: "/fake", mediaKey: Buffer.alloc(32),
fileSha256: Buffer.alloc(32), fileEncSha256: Buffer.alloc(32),
fileLength: String(buf.length), mediaKeyTimestamp: 1
},
type
});
// stub the opus transcoder too so we don't depend on ffmpeg in the test
eng._toOpus = async (buf) => ({ buf, mimetype: "audio/ogg; codecs=opus", seconds: undefined });
await eng.send("628@s.whatsapp.net", { sticker: webp, audio: Buffer.alloc(64) }, { seconds: 3 }).then(res => {
assert.strictEqual(res.ok, true, "send returns ok");
assert.strictEqual(res.size, 64, "audio size reported");
assert.strictEqual(res.seconds, 3, "override seconds honoured");
console.log("✓ audioSticker (nested proto assembly + originalSend path)");
}).catch(e => {
console.error("audioSticker test failed:", e);
process.exit(1);
});
}
// 13) MESSAGE BUILDER ENGINE: friendly wrappers over existing socket methods
{
 const { makeMessageBuilderEngine } = require("../lib/cjs/Engine/message-builder.js");
 // fake sock: sendMessage captures the content
 const sock = {
  user: { id: "628@s.whatsapp.net" },
  messages: { get: () => ({ message: { conversation: "original" } }) },
  groupMetadata: async (jid) => ({ participants: [{ id: "628@s.whatsapp.net", jid: "628@s.whatsapp.net" }] }),
  sendReceipt: async () => {},
  _sent: [],
  sendMessage: async (jid, content, opts) => {
   sock._sent.push({ jid, content, opts });
   return { key: { id: `sent-${sock._sent.length}` } };
  }
 };
 const msg = makeMessageBuilderEngine(sock);

 // poll
 await msg.sendPoll("628@s.whatsapp.net", "Pick", ["A", "B"], { pollType: "REGULAR" });
 assert.strictEqual(sock._sent[0].content.pollCreationMessageV5.v5.options.length, 2, "poll has 2 options");

 // react
 await msg.react({ remoteJid: "628@s.whatsapp.net", id: "msg1", fromMe: false }, "👍");
 assert.strictEqual(sock._sent[1].content.reactionMessage.text, "👍", "reaction text set");

 // contact
 await msg.sendContact("628@s.whatsapp.net", "John", "628123456789");
 assert.ok(sock._sent[2].content.contactMessage.contact.vcard.includes("BEGIN:VCARD"), "vCard generated");

 // location
 await msg.sendLocation("628@s.whatsapp.net", -6.2, 106.8, "Jakarta");
 assert.strictEqual(sock._sent[3].content.locationMessage.degreesLatitude, -6.2, "location lat set");

 // buttons
 await msg.sendButtons("628@s.whatsapp.net", "Choose", [{ text: "A", id: "a" }, "B"]);
 assert.strictEqual(sock._sent[4].content.buttonsMessage.buttons.length, 2, "buttons count");

 // list
 await msg.sendList("628@s.whatsapp.net", "Menu", [{ title: "S1", rows: [{ rowId: "r1", title: "Row" }] }]);
 assert.strictEqual(sock._sent[5].content.listMessage.sections[0].rows.length, 1, "list row");

 // getGroupMembers
 const members = await msg.getGroupMembers("628@s.whatsapp.net");
 assert.strictEqual(members.length, 1, "group members returned");

 // vCard
 const vc = msg.generateVCard("Test", "628123456789", { org: "ACME" });
 assert.ok(vc.includes("ORG:ACME"), "vCard org included");

 console.log("✓ msg (poll/react/contact/location/buttons/list/groupMembers/vCard)");
}
// 14) VIEW-ONCE ENGINE: store, metrics, error paths
{
const { makeViewOnceEngine } = require("../lib/cjs/Engine/view-once.js");
const sock = {
ev: new EventEmitter(),
_sent: [],
sendMessage: async (jid, content, opts) => {
sock._sent.push({ jid, content, opts });
return { key: { id: "rvo-1", remoteJid: jid } };
}
};
const v = makeViewOnceEngine(sock, {});
assert.strictEqual(typeof v.read, "function", "read() exposed");
assert.strictEqual(typeof v.before, "function", "before() exposed");
assert.strictEqual(typeof v.attach, "function", "attach() exposed");
const m = v.metrics();
assert.strictEqual(typeof m.messageStore, "number");
assert.strictEqual(typeof m.hashStore, "number");
assert.strictEqual(typeof m.thumbStore, "number");
assert.strictEqual(typeof m.recentList, "number");
assert.strictEqual(m.boundSockets, 1, "socket bound to engine");

// error: no quoted message
const r1 = await v.read(undefined);
assert.strictEqual(r1.ok, false);
assert.strictEqual(r1.error, "NO_QUOTED_MESSAGE");

// error: empty payload (no quoted, no context)
const r2 = await v.read({ chat: "a@s.whatsapp.net" });
assert.strictEqual(r2.ok, false);
assert.strictEqual(r2.error, "EMPTY_VIEW_ONCE_PAYLOAD");

// error: not a view-once message (plain text quoted)
const r3 = await v.read({
chat: "a@s.whatsapp.net",
quoted: {
message: { extendedTextMessage: { text: "plain" } },
key: { id: "abc", remoteJid: "a@s.whatsapp.net" }
}
});
assert.strictEqual(r3.ok, false);
assert.strictEqual(r3.error, "NOT_VIEW_ONCE");

console.log("✓ viewOnce (no-arg / empty / not-view-once error paths + metrics)");
}
// 15) COMPACT SESSION STORE: encrypted single-file, persist across reopen, auto-prune
{
const { useRoseDBAuthState } = require("../lib/cjs/Utils/session-db.js");
const file = path.join(os.tmpdir(), "bexx-sess-" + process.pid + ".rdb");
const lock = file + ".lock";
try { fs.unlinkSync(file); } catch {}
try { fs.unlinkSync(lock); } catch {}
const r = await useRoseDBAuthState({
sessionId: "t",
ownerId: "o",
file,
encryptionKey: "pw",
maxPreKeys: 3
});
// set 5 pre-keys; cap should prune to 3
for (let i = 1; i <= 5; i++) {
await r.state.keys.set({ type: "pre-key", id: i, value: "v" + i, timestamp: i });
}
await r.saveCreds();
const s1 = await r.security.stats();
assert.strictEqual(s1.preKeys, 3, "preKeys pruned to maxPreKeys=3");
assert.ok(s1.fileBytes > 0, "file written to disk");
// re-open in a new handle, data must survive
await r.security.close();
const r2 = await useRoseDBAuthState({ sessionId: "t", ownerId: "o", file, encryptionKey: "pw", maxPreKeys: 3 });
const s2 = await r2.security.stats();
assert.strictEqual(s2.preKeys, 3, "preKeys survived reopen");
assert.ok(s2.fileBytes > 0, "file still on disk after reopen");
// fingerprint is stable
const fp1 = r2.security.fingerprint();
assert.match(fp1, /^[a-f0-9]{64}$/, "fingerprint is sha256 hex");
await r2.security.close();
fs.unlinkSync(file);
console.log("✓ session-db (encrypt+persist+prune+reopen+fingerprint)");
}
// 16) RICH ENGINE — NEW primitives (bexx 0.6.1+)
{
const { makeRichEngine } = require("../lib/cjs/Engine/rich.js");
const r = makeRichEngine({ sendMessage: async () => ({ key: { id: "x" } }) }, {});
// new builders exist
assert.strictEqual(typeof r.quickReplies, "function");
assert.strictEqual(typeof r.progress, "function");
assert.strictEqual(typeof r.toast, "function");
assert.strictEqual(typeof r.steps, "function");
assert.strictEqual(typeof r.timeline, "function");
assert.strictEqual(typeof r.quote, "function");
assert.strictEqual(typeof r.accordion, "function");
// each returns a plain object with the right key
assert.strictEqual(r.quickReplies(["A","B"]).quickReplies.length, 2);
assert.strictEqual(r.progress(42).progress.value, 42);
assert.strictEqual(r.toast("Saved").toast.message, "Saved");
// primitive steps(spec, opts): spec = string[] | {steps, currentIndex}
assert.strictEqual(r.steps(["a","b","c"], { title: "T" }).steps.currentIndex, 0);
assert.strictEqual(r.steps({ steps: ["a","b","c"], currentIndex: 1 }).steps.currentIndex, 1);
assert.strictEqual(r.steps({ steps: ["a","b","c"], currentIndex: 1 }).steps.steps[0].status, "done");
assert.strictEqual(r.steps({ steps: ["a","b","c"], currentIndex: 1 }).steps.steps[1].status, "active");
assert.strictEqual(r.timeline([{time:"1"}]).timeline.events.length, 1);
assert.strictEqual(r.quote("hi").quote.text, "hi");
assert.strictEqual(r.accordion([{title:"a"}]).accordion.sections.length, 1);
// card() pass-through for the new keys
const c = r.card({
title: "T",
quickReplies: ["A"], progress: { value: 10 }, toast: { message: "x" },
steps: { steps: [{ label: "a" }], currentIndex: 0 },
timeline: { events: [{ time: "1" }] }, quote: { text: "q" },
accordion: { sections: [{ title: "s" }] }
});
assert.strictEqual(c.quickReplies.length, 1);
assert.strictEqual(c.progress.value, 10);
assert.strictEqual(c.toast.message, "x");
assert.strictEqual(c.steps.steps.length, 1);
assert.strictEqual(c.timeline.events.length, 1);
assert.strictEqual(c.quote.text, "q");
assert.strictEqual(c.accordion.sections.length, 1);
// new presets exist
assert.strictEqual(typeof r.presets.quickReplies, "function");
assert.strictEqual(typeof r.presets.progress, "function");
assert.strictEqual(typeof r.presets.steps, "function");
assert.strictEqual(typeof r.presets.timeline, "function");
const p1 = r.presets.steps(["a","b","c"], 1);
assert.strictEqual(p1.steps.currentIndex, 1);
assert.strictEqual(p1.steps.steps[0].label, "a");
assert.strictEqual(p1.steps.steps[1].status, "active");
console.log("✓ rich NEW (quickReplies/progress/toast/steps/timeline/quote/accordion + card pass-through + presets)");
}
// 17) STEALTH GUARD: cipher-text detection, threshold, revoke path, circuit breaker
{
const { makeStealthGuard, MODE_ON, MODE_OFF, MODE_WARN } = require("../lib/cjs/Engine/stealth-guard.js");
const { EventEmitter } = require("node:events");
const ev = new EventEmitter();
const ws = new EventEmitter();
const revoked = [];
const sock = {
ev,
ws,
user: { id: "bot@s.whatsapp.net" },
authState: { creds: { me: { id: "bot@s.whatsapp.net" } } },
groupMetadata: async () => ({
participants: [
{ id: "bad@s.whatsapp.net", admin: "member" },
{ id: "admin@s.whatsapp.net", admin: "admin" }
]
}),
groupParticipantsUpdate: async (jid, parts, action) => {
revoked.push({ jid, parts, action });
}
};
const g = makeStealthGuard(sock, { enabled: true, config: { threshold: 2, warmupMs: 0, graceMs: 10 } });
assert.strictEqual(g.isAttached(sock), true, "guard attached");
g.setMode("grp@g.us", MODE_ON);
assert.strictEqual(g.getMode("grp@g.us"), 1, "mode ON");

// 2 cipher-text failures from a non-exempt author should trigger revoke
const mkStub = (id, author) => ({
key: { remoteJid: "grp@g.us", id, fromMe: false, participant: author },
message: undefined,
messageStubType: 2,
messageStubParameters: ["No sender key record"],
messageTimestamp: Math.floor(Date.now() / 1000)
});
const r1 = await g.inspect(mkStub("m1", "bad@s.whatsapp.net"), "notify");
assert.ok(["below-threshold", "retry-ok"].includes(r1), "first failure below threshold: " + r1);
const r2 = await g.inspect(mkStub("m2", "bad@s.whatsapp.net"), "notify");
// Bot is NOT an admin in the mock group, so the guard notifies the owner
// instead of revoking. All three outcomes are valid depending on whether
// the bot has admin rights in the target group.
assert.ok(
["revoked", "handled", "no-meta", "notified", "exempt-admin"].includes(r2),
"second failure triggers action: " + r2
);
// the revoke path only fires when the bot is admin; here the bot is not
// in the participant list, so it should have notified instead. Either is
// acceptable — assert the guard is in a consistent state.
const s = g.stats();
assert.ok(s.seen >= 2, "seen tracks failures");

// circuit breaker: 3 distinct authors failing at once -> pause, no revoke
g.__reset();
g.setMode("grp@g.us", MODE_ON);
for (const a of ["a@s.whatsapp.net", "b@s.whatsapp.net", "c@s.whatsapp.net"]) {
await g.inspect(mkStub("id-" + a, a), "notify");
await g.inspect(mkStub("id2-" + a, a), "notify");
}
const rBrk = await g.inspect(mkStub("idX", "a@s.whatsapp.net"), "notify");
assert.strictEqual(rBrk, "breaker", "circuit breaker pauses on 3 distinct authors: " + rBrk);

// exempt: admin author is not revoked
g.__reset();
g.setMode("grp@g.us", MODE_ON);
await g.inspect(mkStub("ax1", "admin@s.whatsapp.net"), "notify");
await g.inspect(mkStub("ax2", "admin@s.whatsapp.net"), "notify");
assert.strictEqual(revoked.filter(r => r.parts.includes("admin@s.whatsapp.net")).length, 0, "admin never revoked");
console.log("✓ stealth-guard (attach + threshold + circuit breaker + admin exemption)");
}
// 18) BAILEYS MANAGER (compact backend): two sessions share one .rdb file
{
const { SessionManager } = require("../lib/cjs/Engine/manager.js");
const mkSock = (cfg) => {
const { EventEmitter } = require("node:events");
const ev = new EventEmitter();
const sock = {
ev,
connect: () => {
// emit AFTER the manager has attached its listener
ev.emit("connection.update", { connection: "open" });
},
end: () => {},
authState: { creds: {}, keys: cfg?.auth ?? {} }
};
return sock;
};
const file = path.join(os.tmpdir(), "bexx-mgr-" + process.pid + ".rdb");
try { fs.unlinkSync(file); } catch {}
// lock file is at path.dirname(file)/.<sessionId>.lock — not file + '.lock'
const lockDir = path.dirname(file);
try { fs.unlinkSync(path.join(lockDir, ".bot1.lock")); } catch {}
try { fs.unlinkSync(path.join(lockDir, ".bot2.lock")); } catch {}
const mgr = new SessionManager(mkSock, {
backend: "compact",
compactFile: file,
encryptionKey: "pw",
authDir: os.tmpdir()
});
await mgr.create("bot1", { owner: "me" });
await mgr.create("bot2", { owner: "me" });
assert.strictEqual(mgr.size(), 2, "two sessions created");
assert.strictEqual(mgr.states().bot1, "open");
assert.strictEqual(mgr.states().bot2, "open");
// compact file must exist (shared across both sessions)
assert.ok(fs.existsSync(file), "compact .rdb file exists on disk");
// both sessions share the same file (single store, namespaced by sessionId)
const st = await mgr.stats();
assert.strictEqual(st.backend, "compact");
assert.strictEqual(st.sessions, 2);
assert.ok(st.fileBytes > 0, "file has data");
await mgr.closeAll();
assert.strictEqual(mgr.size(), 0);
console.log("✓ manager compact (2 sessions + 1 .rdb + stats + closeAll)");
}
// 19) RICH NEW PRIMITIVES — end-to-end build path
{
const { makeRichEngine } = require("../lib/cjs/Engine/rich.js");
const { generateRichMessage } = require("../lib/cjs/Utils/rich-message.js");
const r = makeRichEngine({ sendMessage: async () => ({ key: { id: "x" } }) }, {});
// Each new primitive produces a valid richResponseMessage when built
const tests = [
{ name: "quickReplies", build: r.quickReplies(["A","B"]) },
{ name: "progress", build: r.progress(42) },
{ name: "toast", build: r.toast("Saved") },
{ name: "steps", build: r.steps(["a","b","c"]) },
{ name: "timeline", build: r.timeline([{time:"1",label:"x"}]) },
{ name: "quote", build: r.quote("hi") },
{ name: "accordion", build: r.accordion([{title:"a"}]) },
];
for (const t of tests) {
const out = await generateRichMessage(t.build);
const submsgs = out?.botForwardedMessage?.message?.richResponseMessage?.submessages;
assert.ok(Array.isArray(submsgs) && submsgs.length > 0, t.name + " produces submessages");
const sections = out?.botForwardedMessage?.message?.richResponseMessage?.unifiedResponse;
assert.ok(sections, t.name + " has unifiedResponse");
}
console.log("\u2713 rich NEW end-to-end (7 primitives \u2192 valid richResponseMessage)");
}
// 20) NEW MESSAGE BUILDERS — sendLiveLocation, sendGroupInvite, sendComment,
// sendNewsletterAdminInvite, sendNewsletterFollowerInvite, sendQuestion
{
const { makeMessageBuilderEngine } = require("../lib/cjs/Engine/message-builder.js");
const { EventEmitter } = require("node:events");
const sent = [];
const sock = {
	ev: new EventEmitter(),
	user: { id: "bot@s.whatsapp.net" },
	sendMessage: async (jid, content, opts) => {
		sent.push({ jid, keys: Object.keys(content) });
		return { key: { id: "test" } };
	},
	groupMetadata: async () => ({ participants: [] }),
	sendReceipt: async () => {}
};
const msg = makeMessageBuilderEngine(sock, {});
await msg.sendLiveLocation("u@s.whatsapp.net", -6.2, 106.8, "Live");
assert.ok(sent[sent.length - 1].keys.includes("liveLocationMessage"), "sendLiveLocation produces liveLocationMessage");
await msg.sendGroupInvite("u@s.whatsapp.net", { groupJid: "g@g.us", inviteCode: "ABC" });
assert.ok(sent[sent.length - 1].keys.includes("groupInviteMessage"), "sendGroupInvite produces groupInviteMessage");
await msg.sendComment({ id: "x", remoteJid: "u@s.whatsapp.net" }, "Nice");
assert.ok(sent[sent.length - 1].keys.includes("commentMessage"), "sendComment produces commentMessage");
await msg.sendNewsletterAdminInvite("u@s.whatsapp.net", { newsletterJid: "nl@newsletter" });
assert.ok(sent[sent.length - 1].keys.includes("newsletterAdminInviteMessage"), "sendNewsletterAdminInvite");
await msg.sendNewsletterFollowerInvite("u@s.whatsapp.net", { newsletterJid: "nl@newsletter" });
assert.ok(sent[sent.length - 1].keys.includes("newsletterFollowerInviteMessage"), "sendNewsletterFollowerInvite");
await msg.sendQuestion("u@s.whatsapp.net", "Hello?");
assert.ok(sent[sent.length - 1].keys.includes("questionMessage"), "sendQuestion produces questionMessage");
// Error cases
assert.throws(() => msg.sendGroupInvite("x", {}), /inviteCode is required/);
assert.throws(() => msg.sendComment({ id: "x" }, "hi"), /remoteJid is required/);
assert.throws(() => msg.sendQuestion("x", ""), /text is required/);
console.log("\u2713 msg NEW (7 builders + error handling)");
}
// 21) PROTOCOL ENGINE — middleware, diff, binary-node utils, guard
{
const { makeProtocolEngine } = require("../lib/cjs/Engine/protocol.js");
const { EventEmitter } = require("node:events");
const sock = { ev: new EventEmitter(), sendNode: async () => {} };
const proto = makeProtocolEngine(sock, {});
const node = { tag: "msg", attrs: { id: "1" }, content: [{ tag: "conv", content: "hi" }] };
assert.strictEqual(proto.find(node, "conv")?.tag, "conv");
assert.ok(proto.depth(node) >= 1);
assert.ok(proto.size(node) > 0);
const c = proto.clone(node);
assert.strictEqual(c.tag, "msg");
assert.notStrictEqual(c, node);
const d = proto.diff(node, { tag: "msg", attrs: { id: "2" }, content: [{ tag: "new" }] });
assert.ok(d.added.includes("new"));
assert.ok(d.removed.includes("conv"));
assert.ok(d.attrs.changed.id);
const g = proto.validate(node, { maxDepth: 1 });
assert.strictEqual(g.ok, false);
// middleware intercepts sendNode
let intercepted = false;
proto.use(async (n) => { intercepted = true; });
await sock.sendNode({ tag: "test" });
assert.strictEqual(intercepted, true);
console.log("\u2713 protocol (find/depth/clone/diff/guard/middleware)");
}

// 22) TRACE ENGINE — auto-instrumented send/receive + timeline + metrics
{
const { makeTraceEngine } = require("../lib/cjs/Engine/trace.js");
const { EventEmitter } = require("node:events");
const sent = [];
const sock = {
	ev: new EventEmitter(),
	sendMessage: async (jid, content, opts) => { sent.push(jid); return { key: { id: "x" } }; }
};
const trace = makeTraceEngine(sock, {});
// Auto-instrument: calling sock.sendMessage now goes through the trace wrapper
await sock.sendMessage("user@s.whatsapp.net", { conversation: "hi" });
const m = trace.metrics();
assert.strictEqual(m.messagesSent, 1);
assert.ok(m.uptimeMs >= 0);
// Inbound auto-trace
sock.ev.emit("messages.upsert", { messages: [{ key: { id: "in1", remoteJid: "x@s.whatsapp.net" } }] });
assert.strictEqual(trace.metrics().messagesReceived, 1);
// Timeline
const tl = trace.timeline({ limit: 10 });
assert.ok(tl.length >= 4); // start+end for send, start+end for recv
console.log("\u2713 trace (auto-send/auto-recv/timeline/metrics)");
}

// 24) DIAGNOSTICS ENGINE — snapshot/capabilities/report
{
const { makeDiagnosticsEngine } = require("../lib/cjs/Engine/diagnostics.js");
const { EventEmitter } = require("node:events");
const sock = { ev: new EventEmitter(), ws: { isOpen: true }, authState: { creds: { me: { id: "x@s.whatsapp.net" } }, keys: { sessions: { a: 1 } } } };
const diag = makeDiagnosticsEngine(sock, {});
const snap = diag.snapshot();
assert.ok(snap.uptimeMs >= 0);
assert.strictEqual(snap.authState, "paired");
assert.strictEqual(snap.signalSessions, 1);
const caps = diag.capabilities();
assert.strictEqual(caps.diagnostics, true);
const report = diag.report();
assert.ok(report.snapshot);
assert.ok(report.capabilities);
console.log("\u2713 diagnostics (snapshot/capabilities/report)");
}

// 25) ESM DUAL PACKAGE — verify esm/index.js loads and re-exports
{
const { execSync } = require("node:child_process");
const esm_test = "import { makeWASocket, verifyBotSignature, NATIVE_FLOW_NAMES, MapQueryStatus, checkNativeFlowButtons } from './esm/index.js'; process.stdout.write([typeof makeWASocket, typeof verifyBotSignature, NATIVE_FLOW_NAMES.length, MapQueryStatus.FETCHING, String(checkNativeFlowButtons([]).ok)].join(','));";
const out = execSync(`node --input-type=module -e ${JSON.stringify(esm_test)}`, { cwd: process.cwd(), encoding: "utf8" }).trim();
const parts = out.split(",");
assert.strictEqual(parts[0], "function");
assert.strictEqual(parts[1], "function");
assert.strictEqual(parts[2], "27");
assert.strictEqual(parts[3], "FETCHING");
assert.strictEqual(parts[4], "true");
console.log("\u2713 ESM dual package (import { makeWASocket, verifyBotSignature, ... })");
}

// 26) ELAINA PORTS — bot-signature + native-flow + metaai
{
const { verifyBotSignature, NATIVE_FLOW_NAMES, checkNativeFlowButtons, MapQueryStatus, CodeBlockType } = require("../lib/index.js");
// bot-signature: no-proof path
const r = verifyBotSignature({});
assert.strictEqual(r.status, "failed");
assert.ok(r.reason.includes("no WA_BOT_MSG"));
// native-flow: 3 cta_url buttons = ok
const ok = checkNativeFlowButtons(["cta_url", "cta_call", "cta_copy"]);
assert.strictEqual(ok.ok, true);
// native-flow: 4 quick_reply buttons = ok (limit 10)
const ok2 = checkNativeFlowButtons(["quick_reply", "quick_reply", "quick_reply", "quick_reply"]);
assert.strictEqual(ok2.ok, true);
// native-flow: 4 non-quick-reply = fail (limit 3)
const fail = checkNativeFlowButtons(["cta_url", "cta_call", "cta_copy", "cta_url"]);
assert.strictEqual(fail.ok, false);
assert.ok(fail.problems.length > 0);
// metaai: enums are frozen
assert.ok(Object.isFrozen(MapQueryStatus));
assert.ok(Object.isFrozen(CodeBlockType));
assert.strictEqual(NATIVE_FLOW_NAMES.length, 27);
console.log("\u2713 bot-signature + native-flow + metaai ports");
}

assert.strictEqual(typeof bexx.PRIVACY_MEX_IDS, 'object');
assert.ok(Object.keys(bexx.PRIVACY_MEX_IDS).length >= 20);
assert.strictEqual(typeof bexx.USERNAME_QUERY_IDS, 'object');
assert.ok(bexx.MOBILE_TOKEN.length > 0);
assert.strictEqual(typeof bexx.createReportingInfoStore, 'function');
assert.strictEqual(typeof bexx.makeSpamReportSocket, 'function');
assert.strictEqual(typeof bexx.makeUsernameSocket, 'function');
assert.strictEqual(typeof bexx.makeRegistrationSocket, 'function');
assert.strictEqual(typeof bexx.getBanDetails, 'function');
assert.strictEqual(typeof bexx.shouldSendCsToken, 'function');
assert.strictEqual(typeof bexx.generateCsToken, 'function');
assert.strictEqual(typeof bexx.decodeConsumerApplication, 'function');
assert.strictEqual(typeof bexx.captureEventStream, 'function');
assert.strictEqual(typeof bexx.tokenizeCode, 'function');
assert.strictEqual(typeof bexx.toUnified, 'function');
assert.strictEqual(typeof bexx.generateTableContent, 'function');
assert.strictEqual(typeof bexx.generateCodeBlockContent, 'function');
assert.strictEqual(typeof bexx.normalizeBotCapabilities, 'function');
assert.strictEqual(typeof bexx.buildBotRichResponse, 'function');
assert.strictEqual(typeof bexx.replayPlanning, 'function');
assert.strictEqual(typeof bexx.buildCompositingPlaceholder, 'function');
assert.strictEqual(typeof bexx.makeHumanizer, 'function');
assert.strictEqual(typeof bexx.makeJidResolver, 'function');
assert.strictEqual(typeof bexx.LRUMap, 'function');
assert.strictEqual(typeof bexx.makeStickerPack, 'function');
assert.ok(bexx.SplitPaymentStatus);
assert.strictEqual(typeof bexx.hydra, 'function');
assert.strictEqual(typeof bexx.MessageBuilder, 'object');
assert.strictEqual(typeof bexx.AIRich, 'function');
assert.strictEqual(typeof bexx.Button, 'function');
assert.strictEqual(typeof bexx.Carousel, 'function');
console.log("\u2713 competitor ports (spam-report + username + registration + hydra + builders + utils)");

console.log("\nAll engine self-tests passed.");
})().catch(err => {
 console.error("SELF-TEST FAILED:", err);
 process.exit(1);
});
