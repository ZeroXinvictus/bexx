"use strict";
const bexx = require("bexx");
const pino = require("pino");
const fs = require("fs");
const path = require("path");
const readline = require("readline");

const logger = pino({ level: "silent" });
const log = (msg, extra) => {
  const line = extra ? `${msg} ${JSON.stringify(extra)}` : msg;
  process.stderr.write(line + "\n");
};

const {
  makeWASocket,
  makeBexxVoIP,
  useMultiFileAuthState,
  jidEncode,
  makeCacheableSignalKeyStore,
  Browsers,
  DisconnectReason,
  SessionManager,
  createTestHarness,
  makeInMemoryStore,
  makeSpamReportSocket,
  makeUsernameSocket,
  makeRegistrationSocket,
  getBanDetails,
  hydra,
  createReportingInfoStore,
  SPAM_FLOWS,
  REPORT_REASON_CODES,
  LRUMap,
  makeHumanizer,
  makeJidResolver,
  makeStickerPack,
  captureEventStream,
  readAndEmitEventStream,
  tokenizeCode,
  toUnified,
  generateTableContent,
  generateCodeBlockContent,
  generateLatexContent,
  generateListContent,
  generateUnifiedResponseContent,
  normalizeBotCapabilities,
  buildBotRichResponse,
  replayPlanning,
  buildCompositingPlaceholder,
  buildProgressIndicator,
  buildReasoningSteps,
  buildSearchSteps,
  buildSteps,
  mixedSteps,
  buildSimpleReportNode,
  buildSpamReportIq,
  parseSpamReportResponse,
  resolveReportContext,
  displayUsername,
  validateUsername,
  stripUsernamePrefix,
  isUsernamePin,
  generateRegistrationId,
  generateRegistrationNode,
  MOBILE_TOKEN,
  MOBILE_REGISTRATION_ENDPOINT,
  MOBILE_USERAGENT,
  GRAPHQL_ENDPOINT,
  GRAPHQL_ACCESS_TOKEN,
  GRAPHQL_BAN_STATUS_DOC_ID,
  REGISTRATION_PUBLIC_KEY,
  WA_VERSION,
  PRIVACY_MEX_IDS,
  USERNAME_QUERY_IDS,
  USERNAME_CHECK_RESULT,
  USERNAME_SOURCE,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  USERNAME_PIN_LENGTH,
  NATIVE_FLOW_NAMES,
  WEB_SUPPORTED_INTERACTIVE_FLOWS,
  NATIVE_FLOW_BUTTON_LIMIT,
  SplitPaymentStatus,
  ReminderFrequency,
  ReminderStatus,
  money,
  parsePayment,
  parsePaymentStatus,
  shouldSendCsToken,
  generateCsToken,
  decodeConsumerApplication,
  consumerApplicationToMessage,
  sendScheduledMessage,
  replyStatus,
  useRoseDBAuthState,
  createCompactSessionStore,
  makeAudioStickerEngine,
  makeMessageBuilderEngine,
  makeViewOnceEngine,
  makeStealthGuard,
  makeProtocolEngine,
  makeTraceEngine,
  makeDiagnosticsEngine,
  makeRichEngine,
  makeMediaEngine,
  makeScheduler,
  makeSessionDoctor,
  makeProtocolInspector,
  makeMessageQueue,
  makeMessageCache,
  generateRichMessage,
  buildMusicMessage,
  MODE_OFF,
  MODE_ON,
  MODE_WARN,
} = bexx;

const AUTH_DIR = path.join(__dirname, "auth");
const SCHED_FILE = path.join(__dirname, ".bexx-scheduler.json");
const MAX_ATTEMPTS = 8;

const config = {
  logger,
  printQRInTerminal: false,
  pairCodeTimeoutMs: 600000,
  markOnlineOnConnect: false,
  syncFullHistory: false,
  generateHighQualityLinkPreview: true,
  queue: { concurrency: 4, ratePerSecond: 5, maxRetries: 5 },
  messages: { max: 5000, dedup: true },
  media: {},
  schedule: { file: SCHED_FILE },
  stability: { heartbeatIntervalMs: 30000, maxRetries: 8 },
};

const formatCode = (code) => code.match(/.{1,4}/g)?.join("-") ?? code;

const sockRef = { current: null };

const startBot = (sock, saveCreds, rawNumber) => {
  sockRef.current = sock;
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("pairing.success", ({ method, me, registered }) => {
    log("PAIRING OK", { method, me: me?.id, registered });
  });
  sock.ev.on("connection.update", ({ connection: status, qr, isNewLogin, lastDisconnect }) => {
    if (isNewLogin) {
      log("paired (new login) - restarting socket, will be ready shortly");
    }
    if (status === "open") {
      log("OPEN", { me: sock.user?.id ?? "(unknown)" });
      runBootSelfChecks(sock);
    }
    if (status === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        log("LOGGED OUT", "sesi logout dari perangkat, data dihapus");
      } else if (code === DisconnectReason.connectionReplaced) {
        log("REPLACED", "koneksi digantikan oleh koneksi lain");
      } else {
        log("CLOSED", { code: code ?? "none", banned: code === 408 });
      }
      if (qr) {
        log("QR available", "scan as fallback, or use the generated pairing code");
      }
    }
  });
  sock.registerSocketEndHandler((error) => {
    const banned = error?.output?.statusCode === 408;
    if (banned) log("BAN DETECTED (408)", { reason: error?.message });
  });
  sock.ev.on("messages.upsert", ({ messages }) => {
    for (const m of messages) {
      if (m._bexxDuplicate) continue;
      const text = m.message?.conversation;
      if (text && m.key.remoteJid !== sock.user?.id) {
        replyWithEngine(sock, m.key.remoteJid, text);
      }
      sock.messages?.set(m.key?.id, { message: m.message, key: m.key });
    }
  });
  sock.waitForSocketOpen()
    .then(() => sock.requestPairingCode(rawNumber ?? null))
    .then((code) => {
      log("PAIRING CODE", {
        code: formatCode(code),
        raw: code,
        hint: "enter this in WhatsApp -> Linked Devices -> Link a Device -> pairing code",
      });
    })
    .catch((err) => log("PAIRING CODE FAILED", { err: err.message }));
};

const replyWithEngine = async (sock, jid, incoming) => {
  const cmd = incoming.trim();

  if (cmd.startsWith("ping")) {
    await sock.queue.send(jid, { text: "pong (via sock.queue)" }, { msgId: `ping-${Date.now()}` });
    await sock.sendMessage(jid, { text: `sent via sock.queue. metrics: ${JSON.stringify(sock.queue.metrics())}` });
    return;
  }
  if (cmd.startsWith("cache")) {
    sock.messages.set("cache-test", { v: "stored" });
    const cached = sock.messages.get("cache-test");
    const firstDup = sock.messages.isDuplicate("cache-test");
    sock.messages.set("cache-test", { v: "stored" });
    const secondDup = sock.messages.isDuplicate("cache-test");
    await sock.sendMessage(jid, { text: `bexx.messages: stored=${JSON.stringify(cached)} dedup=${firstDup}->${secondDup} size=${sock.messages.size()}` });
    return;
  }
  if (cmd.startsWith("schedule")) {
    const job = sock.schedule.add(jid, { text: "reminder from bexx scheduler (persistent)" }, { dueAt: Date.now() + 5000 });
    await sock.sendMessage(jid, { text: `bexx.schedule: job ${job.id} fires in ~5s, persistent to ${path.basename(SCHED_FILE)} (total ${sock.schedule.size})` });
    return;
  }
  if (cmd.startsWith("media")) {
    try {
      const tmpImg = path.join(__dirname, "test.png");
      fs.writeFileSync(
        tmpImg,
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
          "base64"
        )
      );
      await sock.media.send(jid, tmpImg, { caption: "bexx media engine (mime-types auto)" });
      await sock.sendMessage(jid, { text: "bexx.media: sent test.png (mime auto-detected, type routed)" });
    } catch (err) {
      await sock.sendMessage(jid, { text: `bexx.media failed: ${err.message}` });
    }
    return;
  }
  if (cmd.startsWith("stability")) {
    const h = sock.stability.health();
    await sock.sendMessage(jid, { text: `bexx.stability: up=${h.up} retries=${h.retries}/${h.maxRetries} lastError=${h.lastError} uptimeMs=${h.uptimeMs}` });
    return;
  }
  if (cmd.startsWith("metrics")) {
    const summary = {
      queue: sock.queue.metrics(),
      messages: sock.messages.metrics(),
      scheduleSize: sock.schedule.size,
      stability: sock.stability.health(),
    };
    await sock.sendMessage(jid, { text: "all bexx engine metrics:\n" + JSON.stringify(summary, null, 2) });
    return;
  }
  if (cmd.startsWith("broadcast")) {
    await Promise.all([
      sock.queue.send(jid, { text: "broadcast via queue" }, { msgId: `bc-${Date.now()}-${jid}` }),
    ]);
    await sock.sendMessage(jid, { text: "bexx.queue: broadcast delivered" });
    return;
  }
  if (cmd.startsWith("voip")) {
    const number = cmd.replace(/^voip\s*/i, "").trim();
    try {
      const voip = await makeBexxVoIP(sock, { debug: false });
      voip.on("callstate", ({ state, name }) => log("voip.callstate", { state, name }));
      if (number) {
        await voip.call(jidEncode(number, "s.whatsapp.net"));
        await sock.sendMessage(jid, { text: `bexx.voip: dialing ${number} (two-way: rejectCall/toggleMic/toggleCamera ready)` });
      } else {
        await sock.sendMessage(jid, { text: "bexx.voip: client ready. Send 'voip <number>' to dial." });
      }
    } catch (err) {
      await sock.sendMessage(jid, { text: `bexx.voip failed: ${err.message}` });
    }
    return;
  }
  if (cmd.startsWith("pair")) {
    try {
      const code = await sock.requestPairingCode();
      await sock.sendMessage(jid, { text: `bexx pairing: new code ${code}` });
    } catch (err) {
      await sock.sendMessage(jid, { text: `bexx pairing failed: ${err.message}` });
    }
    return;
  }

  if (cmd.startsWith("rich")) {
    const content = buildBotRichResponse({
      text: "Here is your report:",
      capabilities: normalizeBotCapabilities(["PROGRESS_INDICATOR", "AGENTIC_PLANNING"]),
    });
    await sock.sendMessage(jid, content);
    return;
  }
  if (cmd.startsWith("table")) {
    const content = generateTableContent("Q4 Results", ["Region", "Revenue"], [["APAC", "$2.1M"], ["EMEA", "$1.8M"]]);
    await sock.sendMessage(jid, content);
    return;
  }
  if (cmd.startsWith("code")) {
    const content = generateCodeBlockContent("console.log('hello')", undefined, { language: "javascript" });
    await sock.sendMessage(jid, content);
    return;
  }
  if (cmd.startsWith("latex")) {
    const content = generateLatexContent("E = mc^2");
    await sock.sendMessage(jid, content);
    return;
  }
  if (cmd.startsWith("list")) {
    const content = generateListContent("Pick one", ["Option A", "Option B", "Option C"]);
    await sock.sendMessage(jid, content);
    return;
  }
  if (cmd.startsWith("tokenize")) {
    const tokens = tokenizeCode("const x = 42", "javascript");
    const unified = toUnified(tokens);
    await sock.sendMessage(jid, { text: `tokenized ${tokens.length} tokens, unified response keys: ${Object.keys(unified).join(", ")}` });
    return;
  }
  if (cmd.startsWith("planning")) {
    await replayPlanning(
      sock,
      jid,
      [{ title: "Searching", status: 0 }, { title: "Analyzing", status: 0 }],
      { text: "Done. Here is the result." }
    );
    return;
  }
  if (cmd.startsWith("spam")) {
    const sockSpam = makeSpamReportSocket(sock, { reportingInfoStore: createReportingInfoStore() });
    await sockSpam.reportUser(jid, "SPAM");
    await sock.sendMessage(jid, { text: `bexx.spam: reported. flows: ${Object.keys(SPAM_FLOWS).join(", ")}` });
    return;
  }
  if (cmd.startsWith("username")) {
    const available = await sock.checkUsernameAvailability("testuser123");
    await sock.sendMessage(jid, { text: `bexx.username: "testuser123" available=${available}` });
    return;
  }
  if (cmd.startsWith("reg")) {
    const regId = generateRegistrationId();
    await sock.sendMessage(jid, { text: `bexx.registration: id=${regId}, endpoint=${MOBILE_REGISTRATION_ENDPOINT.slice(0, 40)}...` });
    return;
  }
  if (cmd.startsWith("ban")) {
    const banInfo = await getBanDetails("test-appeal-token");
    await sock.sendMessage(jid, { text: `bexx.ban: ${banInfo ? JSON.stringify(banInfo) : "no data"}` });
    return;
  }
  if (cmd.startsWith("lru")) {
    const lru = new LRUMap({ max: 10, ttl: 5000 });
    lru.set("a", 1).set("b", 2).set("c", 3);
    await sock.sendMessage(jid, { text: `bexx.lru: size=${lru.size}, a=${lru.get("a")}, b=${lru.get("b")}, c=${lru.get("c")}` });
    return;
  }
  if (cmd.startsWith("sticker")) {
    const pack = makeStickerPack([
      { url: "https://example.com/s1.webp" },
      { url: "https://example.com/s2.webp" },
    ]);
    await sock.sendMessage(jid, pack);
    return;
  }
  if (cmd.startsWith("event")) {
    const stream = captureEventStream(sock.ev, path.join(__dirname, "events.ndjson"));
    await sock.sendMessage(jid, { text: "bexx.event-stream: capturing to events.ndjson. send 'event stop' to halt." });
    sock._eventStream = stream;
    return;
  }
  if (cmd.startsWith("event stop")) {
    sock._eventStream?.stop();
    sock._eventStream = null;
    await sock.sendMessage(jid, { text: "bexx.event-stream: stopped." });
    return;
  }
  if (cmd.startsWith("humanize")) {
    makeHumanizer(sock, { minDelayMs: 500, maxDelayMs: 1500, jitter: true });
    await sock.sendMessage(jid, { text: "bexx.humanize: enabled. subsequent sends will have typing delay." });
    return;
  }
  if (cmd.startsWith("resolve")) {
    const resolver = makeJidResolver(sock, { cache: true });
    sock.getRealJid = resolver.getRealJid.bind(resolver);
    await sock.sendMessage(jid, { text: "bexx.jid-resolver: enabled." });
    return;
  }
  if (cmd.startsWith("payment")) {
    const paid = money(1500, "IDR");
    await sock.sendMessage(jid, { text: `bexx.payment: ${paid.value1000} ${paid.currencyCode}, status=${SplitPaymentStatus.PENDING}` });
    return;
  }
  if (cmd.startsWith("cstoken")) {
    const should = shouldSendCsToken(jid);
    await sock.sendMessage(jid, { text: `bexx.cs-token: shouldSend=${should}` });
    return;
  }
  if (cmd.startsWith("stealth")) {
    const mode = sock.stealth.mode(jid);
    await sock.sendMessage(jid, { text: `bexx.stealth: mode=${mode} (OFF=${MODE_OFF} ON=${MODE_ON} WARN=${MODE_WARN})` });
    return;
  }
  if (cmd.startsWith("diagnostics")) {
    const snap = sock.diagnostics.snapshot();
    await sock.sendMessage(jid, { text: `bexx.diagnostics: ${JSON.stringify(snap).slice(0, 200)}...` });
    return;
  }
  if (cmd.startsWith("trace")) {
    const timeline = sock.trace.timeline();
    await sock.sendMessage(jid, { text: `bexx.trace: ${timeline.length} events in timeline` });
    return;
  }
  if (cmd.startsWith("protocol")) {
    const depth = sock.protocol.depth();
    await sock.sendMessage(jid, { text: `bexx.protocol: tree depth=${depth}` });
    return;
  }
  if (cmd.startsWith("viewonce")) {
    await sock.sendMessage(jid, { text: `bexx.viewOnce: metrics=${JSON.stringify(sock.viewOnce.metrics())}` });
    return;
  }
  if (cmd.startsWith("sessionmgr")) {
    const mgr = new SessionManager((cfg) => makeWASocket({ ...cfg, printQRInTerminal: false }), { sessionDir: path.join(__dirname, "sessions") });
    await sock.sendMessage(jid, { text: "bexx.session-manager: created (not started to avoid extra sockets)" });
    return;
  }
  if (cmd.startsWith("harness")) {
    const harness = createTestHarness({ expectTimeoutMs: 100 });
    await sock.sendMessage(jid, { text: "bexx.test-harness: created." });
    return;
  }
  if (cmd.startsWith("store")) {
    const store = makeInMemoryStore({});
    store.bind(sock.ev);
    await sock.sendMessage(jid, { text: `bexx.in-memory-store: bound. chats=${store.chats?.all?.().length ?? 0}` });
    return;
  }

  await sock.sendMessage(jid, {
    text: [
      "bexx bot ready. commands:",
      "ping | cache | schedule | media | stability | metrics | broadcast | voip <number> | pair",
      "rich | table | code | latex | list | tokenize | planning",
      "spam | username | reg | ban | lru | sticker | event | event stop",
      "humanize | resolve | payment | cstoken | stealth | diagnostics",
      "trace | protocol | viewonce | sessionmgr | harness | store",
    ].join("\n"),
  });
};

const runBootSelfChecks = (sock) => {
  log("ENGINES", {
    queue: sock.queue.metrics().sent >= 0,
    cache: sock.messages.size() >= 0,
    schedule: sock.schedule.size >= 0,
    stability: sock.stability.health().up,
    media: true,
  });
  log("READY", "bexx bot live in WhatsApp - send commands to test each feature");
};

const readStdinLines = () =>
  new Promise((res) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => res(data.split("\n").map((l) => l.trim()).filter(Boolean)));
  });

const main = async () => {
  let number;
  if (!process.stdin.isTTY) {
    const lines2 = await readStdinLines();
    number = lines2[0] || process.env.WA_NUMBER || "";
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    number = await new Promise((r) =>
      rl.question("WhatsApp number (digits only, no +, e.g. 628123456789): ", (a) => r(a.trim()))
    );
    rl.close();
  }
  log("NUMBER", { number: number || "(saved session)" });
  const authState = await useMultiFileAuthState(AUTH_DIR);
  const state = authState.state;
  const sock = makeWASocket({
    ...config,
    browser: Browsers.ubuntu("Chrome"),
    getMessage: async (key) => {
      const c = sockRef.current?.messages?.get(key.id);
      return c ?? undefined;
    },
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
  });
  await startBot(sock, () => authState.saveCreds(), number);
};

main().catch((err) => {
  log("FAILED", { err: err.message ?? String(err) });
  process.exit(1);
});
