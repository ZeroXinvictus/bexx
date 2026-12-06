# Changelog

## 1.0.0 — @fidzzcodex/bexx

- Package renamed `bexx` → `@fidzzcodex/bexx`; repository moved to `fidzzcodex/bexx`. Update imports: `require('@fidzzcodex/bexx')`.
- Fix: `hkdf` / `md5` were async getters used synchronously, which broke the Noise handshake (`hkdf is not a function`) and media key derivation. Now synchronous via `node:crypto`.
- Fix: `LT_HASH_ANTI_TAMPERING` was an async getter used synchronously in app-state sync. Reimplemented in JS (verified against the rust bridge).
- Fix: `initAuthCreds` generated Node `KeyObject` pairs (`publicKey`/`privateKey`) instead of bexx key pairs, set `me` prematurely (forcing login instead of registration) and stored `advSecretKey` as a Buffer instead of base64.
- Fix: WAM metrics flush timer kept the process alive forever; now `unref`'d and stoppable via `sock.wam.stop()`.
- Test: new mock WA server handshake test (`test/handshake.test.js`); `npm test` now exits cleanly.
- Repo hygiene: lock files untracked.

## Unreleased — audit against the official Baileys v7 reference

Removed (verified non-functional against the bundled WAProto):

- `decodeConsumerApplication` / `consumerApplicationToMessage` — `proto.ConsumerApplication`
  does not exist in WAProto, so every call threw a `TypeError`.
- `sendScheduledMessage` / `makeScheduledSend` — built a `scheduledCallCreationMessage` with
  fields that do not exist on the proto (`scheduledTime`, `scheduledDurationSeconds`, `message`,
  `revealKeyId`), so the wrapped message was silently dropped. Use `sock.schedule` instead.
- `BOT_RENDERING_CONFIG_METADATA` references (3 places) — the constant was never defined.

Fixed:

- `replyStatus` / `makeStatusReply` — used non-existent `statusQuotedMessage` fields; now sends a
  normal text reply with `quoted: statusMsg` to the status author. Signature changed to
  `replyStatus(sock, statusMsg, text, opts)`.
- `MessageBuilder` — `BotCapabilityType` was imported from the wrong module, so
  `AIRich#send` would throw on `PROGRESS_INDICATOR`.

## 0.7.0 — competitor feature ports + ESM dual package + OOP builders

- **ESM dual package** — `esm/index.js` + `esm/package.json` (`"type": "module"`).
  `package.json` `exports` map with `import` / `require` conditions + `module` field.
  `bexx/WAProto` now also ships an ESM entry.
- **Spam report system** — `makeSpamReportSocket` (`reportSpam`, `reportContact`,
  `reportGroup`, `reportUser`, `reportMessage`, `reportAndBlockUser`),
  `createReportingInfoStore` (in-memory reporting_tag store),
  `SPAM_FLOWS` + `REPORT_REASON_CODES` constants.
- **Username socket** — `makeUsernameSocket` (`checkUsername`, `setUsername`,
  `checkAndSetUsername`, `deleteUsername`, `getMyUsername`,
  `getUsernameRecommendations`, `setUsernamePin`, `findUserByUsername`,
  `fetchContactUsernames`, `checkUsernameMulti`).
- **Registration socket** — `makeRegistrationSocket` (`register`,
  `requestRegistrationCode`) + `getBanDetails` (GraphQL BAN appeal status).
- **Hydra dispatcher** — `hydra` class with `detectType` + auto-dispatch for
  carousel, sticker-pack, payment, product, and status-mention messages.
- **OOP message builders** — `AIRich`, `Carousel`, `Button`, `ButtonV2`,
  `ORich`, `Toolkit` classes. `AIRich` supports `addText`, `addTable`,
  `addCode`, `addImage`, `addVideo`, `addMap`, `addSource`, `addLatex`,
  `addThinking`, `addProgress` + `send` / `sendEdit`.
- **CS token** — `shouldSendCsToken` + `generateCsToken` (HMAC-SHA256
  per-recipient conditional send token).
- **Consumer application** — `decodeConsumerApplication` +
  `consumerApplicationToMessage` for newsletter / channel content.
- **Event stream** — `captureEventStream` + `readAndEmitEventStream`
  for recording and replaying WA events.
- **Rich message utils** — `tokenizeCode` (JS / Python / Go keywords),
  `toUnified` (unified response builder), `LANGUAGE_KEYWORDS`.
- **Message composer** — `generateTableContent`, `generateCodeBlockContent`,
  `generateLatexContent`, `generateListContent`, `generateUnifiedResponseContent`.
- **Bot capabilities** — `normalizeBotCapabilities`, `buildBotRichResponse`,
  `buildBotCapabilityMetadata`.
- **Meta compositing** — `buildCompositingPlaceholder`, `buildProgressIndicator`,
  `buildSteps`, `buildReasoningSteps`, `buildSearchSteps`, `mixedSteps`,
  `PlanningStepStatus`.
- **Bot planning replay** — `replayPlanning` + `replayPlanningOnly`
  (AI step animation via edit + delete placeholder).
- **Humanizer** — `makeHumanizer(sock, config)` anti-detection typing delay
  with jitter + presence update.
- **JID resolver** — `makeJidResolver(sock, opts)` LID-to-PN resolver
  with LRU cache, inflight dedup, group-metadata fallback.
- **LRU map** — `LRUMap` class with optional per-entry TTL.
- **Sticker pack** — `makeStickerPack(stickers, opts)` helper.
- **Payment helpers** — `SplitPaymentStatus`, `ReminderFrequency`,
  `ReminderStatus`, `money()`, `parsePayment()`, `parsePaymentStatus()`.
- **Defaults** — `PRIVACY_MEX_IDS` (26 entries), `USERNAME_QUERY_IDS`,
  `USERNAME_CHECK_RESULT`, `USERNAME_SOURCE`, `MOBILE_TOKEN`,
  `MOBILE_REGISTRATION_ENDPOINT`, `MOBILE_USERAGENT`, `GRAPHQL_ENDPOINT`,
  `GRAPHQL_ACCESS_TOKEN`, `GRAPHQL_BAN_STATUS_DOC_ID`,
  `REGISTRATION_PUBLIC_KEY`, `WA_VERSION`.
- **TypeScript types** — `types/bexx.d.ts` updated with all new exports.
- **Tests** — 25/25 engine self-tests passing (including ESM smoke test
  + competitor ports test).

## 0.6.1 — view-once engine + audio-sticker proto fix + compact session store + new rich primitives + stealth guard — view-once engine + audio-sticker proto fix + compact session store + new rich primitives + stealth guard

- New **`sock.viewOnce`** engine: captures raw proto snapshot of
 "view-once" (sekali lihat) payloads at `proto.Message.decode` time
 (before Baileys strips decryption keys), then lets the bot read &
 re-send them as a normal message.
- `sock.viewOnce.read(quotedMessage, { mode: "auto" | "media" | "text" })`
 auto-routes: keyed media → decrypt → send; text → re-send; otherwise
 fallback to `jpegThumbnail`.
- Bounded global stores (`__rvoMessageStore` LRU 3000,
 `__rvoHashStore` by `fileSha256`, `__rvoThumbStore` by jpeg-thumb hash,
 `__rvoRecentList` ring 400) — safe across socket rebuilds via the
 stability engine.
- `sock.viewOnce.before(msg)` for bots that process messages outside
 `messages.upsert`.
- `sock.viewOnce.metrics()` reports store sizes.
- Self-test #14 in `test/engines.test.js` (error paths + metrics).
- **Audio-sticker engine (`sock.audioSticker`) fixed** — three real bugs:
  1. `mediaDomainInfo.mediaKeyDomain` was set to the numeric `1` but the
     proto encoder expects the enum string `"MEDIA_KEY_DOMAIN_E2EE"`
     (or a number that `fromObject` will coerce). Now passes the
     string, which the assembler coerces to `1`.
  2. `e2EeMediaKey` was a raw `Buffer` — the WAProto assembler expects
     a `Uint8Array`. Added `toU8()` helper that normalizes Buffer /
     plain object / Uint8Array.
  3. **Critical:** `JSON.parse(JSON.stringify(protoMsg))` before sending
     destroyed every `Uint8Array` / `Buffer` field (mediaKey,
     fileSha256, fileEncSha256, messageSecret) into the
     `{type:'Buffer', data:[...]}` shape that the WAProto encoder
     rejects. Removed the round-trip — the assembled proto now goes
     straight to `_originalSendMessage`.
  4. `fileLength` / `mediaKeyTimestamp` are now normalized to numbers
     (`toNum()` helper) — the upload pipeline may return them as
     strings.
  Self-test #11 now asserts the nested proto round-trips through
  `proto.Message.encode` + `decode` without dropping the
  `audioMessage` field.

- **`useRoseDBAuthState` — compact encrypted session store** (new).
 A single-file, AES-256-GCM encrypted, auto-pruned session database
 that drops in where `useMultiFileAuthState` was used. ~3 MB vs
 ~15 MB multi-file. Features:
 - `file` — one encrypted `.rdb` file (no auth/ dir)
 - `encryptionKey` — passphrase (scrypt) or 32-byte Buffer
 - `maxPreKeys` — auto-prunes to newest N (default 100)
 - `autoCompact` — truncates on open if file exceeds
   `compactThresholdBytes` (default 3 MB)
 - process lock (`.<sessionId>.lock`, 0o600, stale auto-reclaim)
 - atomic writes (tmp + fsync + rename)
 - `security.backup(file)` / `security.restore(file)` — encrypted
   snapshot / restore
 - `security.rotateKey(newKey)` — rotate the AES master key
 - `security.stats()` — `{ totalKeys, preKeys, sessions,
   senderKeys, appStateSyncKeys, fileBytes, locked, lockPath }`
 - `security.close()` — release the process lock
 - `security.fingerprint()` — sha256 of host+platform+arch+node+session
 Pure `node:crypto` + `node:fs`, no external deps — bexx stays
 portable on Termux / VPS / Pterodactyl.

- **7 new rich primitives** (`sock.rich`, bexx 0.6.1+):
 - `quickReplies(items)` — tappable chip row above the footer CTA
 (`GenAIQuickReplyChip`)
 - `progress(value | { value, label, indeterminate })` — loading bar
 (`GenAIProgressPrimitive`)
 - `toast(msg | { message, type, durationMs })` — notification banner
 (`GenAIToastPrimitive`)
 - `steps(labels | { steps, currentIndex })` — wizard / step indicator
 (`GenAIStepIndicatorPrimitive`)
 - `timeline(events)` — event list (`GenAITimelinePrimitive`)
 - `quote(text | { text, author, source, url })` — callout block
 (`GenAIQuoteBlockPrimitive`)
 - `accordion(sections)` — collapsible sections
 (`GenAIAccordionPrimitive`)
 All 7 are wired into `rich.card(...)` pass-through and have presets
 (`presets.quickReplies`, `presets.progress`, `presets.steps`,
 `presets.timeline`).
- **`makeStealthGuard` — anti-detect group guard** (new, `sock.stealth`).
 When a group member's message arrives as a ciphertext stub (WA "hide"
 flag on decrypt failure), the guard tracks failures per author and
 auto-revokes / re-invites the member after a threshold. Owners /
 admins / protected numbers are exempt. All logs are throttled so a
 spammer can't flood the console.
 - `MODE_OFF` (0) — do nothing (default per chat)
 - `MODE_ON` (1) — auto-revoke failing authors after threshold
 - `MODE_WARN` (2) — log only, no action
 - circuit breaker: if 3+ distinct authors fail in the same window,
 the group is paused (not revoked) for `breakerPauseMs`
 - `sock.stealth.setMode(chatJid, MODE_ON)` — per-chat mode
 - `sock.stealth.stats()` — `{ seen, handled, groupAuthors, pauses,
 notices, modes, cfg }`
 - ported from `@blckrose/baileys` stealth-guard, adapted CJS

- **`SessionManager` compact backend** (new, bexx 0.6.1+).
 `SessionManager` now defaults to the compact session store
 (`backend: "compact"`). All sessions share one encrypted `.rdb`
 file instead of one `auth/` dir per session.
 - `backend: "compact"` (default) — one `.rdb` file for all sessions
 - `backend: "multi-file"` (legacy) — one `auth/` dir per session
 - `mgr.stats()` — `{ backend, sessions, totalKeys, preKeys,
 fileBytes, locked, lockPath }`
 - per-session saveCreds wired to `creds.update` event
 - initial flush on `create()` so the `.rdb` file exists immediately


## 0.4.1 — stability anti-spam (no reconnect on fresh pairing)

- Stability engine now skips auto-reconnect on a **fresh pairing session**
 (socket that has never been `open`), unless `reconnectOnClose` is set.
 This stops the engine from spamming WA with repeated pairing attempts —
 WA closes unpaired sockets, and repeated reconnects read as spam (428).
- Adds `reconnectOnClose` option to opt back in to aggressive reconnect.

## 0.4.0 — pairing notification + real stability auto-reconnect

- **`pairing.success` event** — emitted when a device pairs (code or QR), so
 users can notify on "HP baru pair, bot ready" instead of guessing via
 `isNewLogin`. Payload `{ method: 'code'|'qr', me, registered }`.
- **Stability engine real auto-reconnect** — the old `_scheduleReconnect`
 called the non-existent `sock.connect()`. Now takes a `reconnect` callback
 (wired by `makeWASocket`) that builds a fresh socket and the engine rebinds
 its own event listeners onto the new socket (the old event buffer is
 destroyed on `end()`).
- Engines + examples use the `connection` field of `connection.update`
 (not `status`).

## 0.3.0 — stability-first refactor + mime-types

- **`sock.stability`** — connection watchdog: auto-reconnect (exp backoff + jitter),
  heartbeat/keepalive, graceful degradation (auto-pause/resume `sock.queue`),
  banned (408) detection, `health()` monitor. This is the **top-priority** layer.
- **Media engine uses `mime-types` module** instead of a hand-rolled MIME table —
  all extensions auto-recognized, no manual mapping.
- Config now: `makeWASocket({ queue, messages, media, schedule, stability })`.
- Self-tests cover all 6 engines (queue, cache, scheduler, manager, media, stability).

## 0.2.0 — bexx Engines

- **`sock.queue`** — priority message queue (p-queue): concurrency, rate control,
  connection-aware pause/resume, exponential backoff retry, duplicate prevention,
  abort, metrics.
- **`sock.messages`** — LRU message cache + dedup (`set/get/has/isDuplicate`),
  bounded memory, auto-flags duplicate inbound upserts.
- **`sock.media`** — smart media send: auto-detect source (Buffer/stream/file/URL)
  + MIME + type routing (image/video/audio/document/sticker).
- **`sock.schedule`** — persistent, restart-safe scheduled jobs (JSON file),
  retry on reconnect, cancel/list.
- **`SessionManager`** — multi-session in one process: per-session auth isolation,
  auto-reconnect w/ backoff, state tracking.
- Engine self-tests: `test/engines.test.js` (`npm test`).
- Deliberately **skipped**: Message Transaction Engine (rollback/idempotency) —
  WA messages already sent cannot be rolled back; YAGNI.

## 0.1.0 — first public release as `bexx`

- Rename dari `@levvsync/baileys` → `bexx`.
- **VoIP two-way:** tambahkan `rejectCall()`, `hangUp()`, `toggleMic()`,
  `toggleCamera()`, dan event `callstate` di `BexxVoIPClient`
  (sebelumnya cuma outbound + `acceptCall`).
- **Helper baru** di `lib/cjs/Utils/bexx-extras.js`:
  - `sendScheduledMessage(sock, jid, msg, { delaySeconds })`
  - `makeScheduledSend(sock)` → closure
  - `replyStatus(sock, statusJid, text)`
  - `makeStatusReply(sock)` → closure
- Alias lama `LevviVoIPClient` / `createLevviVoIP` dipertahankan (backward compat).
- `package.json`: nama `bexx`, author `ZarOffc11`, repo `ZarOffc11/bexx`.
- `libsignal` di-upgrade ke `^6.0.0` (track upstream).

## 0.0.5 — fork dari @levvsync/baileys

- WAProto bundle (15 MB) dengan WASM + binary.
- Wrapper VoIP `LevviVoIPClient` (outbound).
- CJS output untuk seluruh `lib/`.
