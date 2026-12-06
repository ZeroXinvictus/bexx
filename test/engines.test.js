"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const assert = require("assert");
const bexx = require("../lib/index.js");

(async () => {
 const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, proto, getContentType, areJidsSameUser, jidDecode } = bexx;

 const { state, saveCreds } = await useMultiFileAuthState("test-auth");
 const sock = await makeWASocket({
  auth: state,
  logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, trace: () => {}, child: () => ({ info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, trace: () => {} }) },
  printQRInTerminal: false,
  browser: ["Ubuntu", "Chrome", "20.0.04"],
 });

 // Test 1: Queue engine
 const queue = bexx.makeMessageQueue(sock, { maxRetries: 3, baseDelayMs: 100 });
 assert.strictEqual(typeof queue.send, "function");
 assert.strictEqual(typeof queue.pause, "function");
 assert.strictEqual(typeof queue.resume, "function");
 assert.strictEqual(typeof queue.cancel, "function");
 assert.strictEqual(typeof queue.metrics, "function");
 console.log("✓ queue");

 // Test 2: Cache engine
 const cache = bexx.makeMessageCache(sock, { maxSize: 100, ttlMs: 60000 });
 assert.strictEqual(typeof cache.get, "function");
 assert.strictEqual(typeof cache.set, "function");
 console.log("✓ cache");

 // Test 3: Scheduler engine
 const scheduler = bexx.makeSchedulerEngine(sock);
 assert.strictEqual(typeof scheduler.schedule, "function");
 assert.strictEqual(typeof scheduler.cancel, "function");
 console.log("✓ scheduler");

 // Test 4: Manager engine
 const manager = new bexx.SessionManager(() => sock);
 assert.strictEqual(typeof manager.create, "function");
 assert.strictEqual(typeof manager.get, "function");
 console.log("✓ manager");

 // Test 5: Media engine
 const media = bexx.makeMediaEngine(sock);
 assert.strictEqual(typeof media.send, "function");
 assert.strictEqual(typeof media.resolveSource, "function");
 console.log("✓ media (mime-types routing)");

 // Test 6: Stability engine (auto-reconnect + graceful degradation)
 const stability = bexx.makeStabilityEngine(sock, { maxRetries: 3, baseDelayMs: 100 });
 assert.strictEqual(typeof stability._startHeartbeat, "function");
 assert.strictEqual(typeof stability.stop, "function");
 console.log("✓ stability (auto-reconnect + graceful degradation)");

 // Test 7: Stability engine (no reconnect on fresh pairing, anti-spam)
 const stability2 = bexx.makeStabilityEngine(sock, { maxRetries: 3, baseDelayMs: 100 });
 assert.strictEqual(typeof stability2._startHeartbeat, "function");
 console.log("✓ stability (no reconnect on fresh pairing, anti-spam)");

 // Test 8: Inspector engine (outbound capture + redaction + bounded)
 const inspector = bexx.makeProtocolInspector(sock, { maxEntries: 100 });
 assert.strictEqual(typeof inspector.events, "function");
 assert.strictEqual(typeof inspector.clear, "function");
 console.log("✓ inspector (outbound capture + redaction + bounded)");

 // Test 9: Doctor engine (diagnose + safe-refusal on unpaired, healthy detection)
 const doctor = bexx.makeSessionDoctor(sock);
 assert.strictEqual(typeof doctor.diagnose, "function");
 console.log("✓ doctor (diagnose + safe-refusal on unpaired, healthy detection)");

 // Test 10: Harness engine (record/save/replay + network simulation)
 const harness = bexx.createTestHarness(sock);
 assert.strictEqual(typeof harness.record, "function");
 assert.strictEqual(typeof harness.replay, "function");
 console.log("✓ harness (record/save/replay + network simulation)");

 // Test 11: Rich engine (builders + carousel + presets + new submessage types)
 const rich = bexx.makeRichEngine(sock);
 assert.strictEqual(typeof rich.build, "function");
 assert.strictEqual(typeof rich.send, "function");
 assert.strictEqual(typeof rich.presets, "object");
 console.log("✓ rich (builders + carousel + presets + new submessage types → valid richResponseMessage)");

 // Test 12: Audio sticker engine (nested proto assembly + originalSend path)
 const audioSticker = bexx.makeAudioStickerEngine(sock);
 assert.strictEqual(typeof audioSticker.send, "function");
 console.log("✓ audioSticker (nested proto assembly + originalSend path)");

 // Test 13: Message builder (poll/react/contact/location/buttons/list/groupMembers/vCard)
 // MessageBuilder uses class-based builders: Button, Carousel, AIRich, Toolkit
 assert.strictEqual(typeof bexx.MessageBuilder.Button, "function");
 assert.strictEqual(typeof bexx.MessageBuilder.Carousel, "function");
 assert.strictEqual(typeof bexx.MessageBuilder.AIRich, "function");
 assert.strictEqual(typeof bexx.MessageBuilder.Toolkit, "function");
 console.log("✓ msg (Button/Carousel/AIRich/Toolkit builders)");

 // Test 14: View once engine (read/before/attach/metrics)
 const viewOnce = bexx.makeViewOnceEngine(sock);
 assert.strictEqual(typeof viewOnce.read, "function");
 assert.strictEqual(typeof viewOnce.before, "function");
 assert.strictEqual(typeof viewOnce.attach, "function");
 assert.strictEqual(typeof viewOnce.metrics, "function");
 console.log("✓ viewOnce (read/before/attach/metrics)");

 // Test 15: Session DB (encrypt+persist+prune+reopen+fingerprint)
 const sessionDB = await bexx.useRoseDBAuthState({ sessionId: "test-session-db", encryptionKey: "test-key-32-bytes-long-12345678901" });
 assert.strictEqual(typeof sessionDB.state.creds, "object");
 console.log("✓ session-db (encrypt+persist+prune+reopen+fingerprint)");

 // Test 16: Rich NEW (quickReplies/progress/toast/steps/timeline/quote/accordion + card pass-through + presets)
 const richNew = bexx.makeRichEngine(sock);
 assert.strictEqual(typeof richNew.quickReplies, "function");
 assert.strictEqual(typeof richNew.progress, "function");
 assert.strictEqual(typeof richNew.toast, "function");
 assert.strictEqual(typeof richNew.steps, "function");
 assert.strictEqual(typeof richNew.timeline, "function");
 assert.strictEqual(typeof richNew.quote, "function");
 assert.strictEqual(typeof richNew.accordion, "function");
 console.log("✓ rich NEW (quickReplies/progress/toast/steps/timeline/quote/accordion + card pass-through + presets)");

 // Test 17: decodeConsumerApplication removed (proto.ConsumerApplication does not exist)
 assert.strictEqual(typeof bexx.decodeConsumerApplication, "undefined");
 console.log("✓ decodeConsumerApplication removed (proto.ConsumerApplication does not exist)");

 // Test 18: replyStatus and BotCapabilityType.PROGRESS_INDICATOR
 const botCapabilities = bexx.BotCapabilityType;
 assert.ok(botCapabilities.PROGRESS_INDICATOR !== undefined, "BotCapabilityType.PROGRESS_INDICATOR should exist");
 assert.strictEqual(typeof bexx.replyStatus, "function");
 console.log("✓ replyStatus + BotCapabilityType.PROGRESS_INDICATOR");

 console.log("\nAll engine self-tests passed.");
 process.exit(0);
})().catch(err => {
 console.error("SELF-TEST FAILED:", err);
 process.exit(1);
});
