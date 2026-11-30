# bexx

WhatsApp Web API for Node.js. CommonJS + ESM dual package. Fork of `WhiskeySockets/Baileys` v7.0.0-rc14 with 529 top-level exports: socket, 17 engine modules, OOP message builders, spam-report / username / registration sockets, compact encrypted session store, VoIP relay, and full WA proto access.

```bash
npm install @fidzzcodex/bexx
```

---

## Install

```bash
npm install @fidzzcodex/bexx
```

### Import

```js
// CommonJS
const { makeWASocket, useMultiFileAuthState, proto } = require('@fidzzcodex/bexx')

// ESM
import bexx from '@fidzzcodex/bexx'
const { makeWASocket } = bexx

// WAProto only
const { proto } = require('@fidzzcodex/bexx/WAProto')
```

### Package structure

| Path | Contents |
|---|---|
| `bexx` | All 529 exports: socket, engines, builders, spam-report, username, registration, VoIP, session store, crypto, proto |
| `bexx/WAProto` | Complete WA proto bundle (CJS + ESM) |
| `bexx/esm` | ESM entry point (re-exports from CJS) |

---

## Quick start

### QR code pairing

```js
const { makeWASocket, useMultiFileAuthState } = require('@fidzzcodex/bexx')

const { state, saveCreds } = await useMultiFileAuthState('./auth')

const sock = makeWASocket({
 auth: state,
 printQRInTerminal: true,
 logger: { level: 'silent' },
})

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
 if (connection === 'open') console.log('connected')
 if (connection === 'close') {
 const banned = lastDisconnect?.error?.output?.statusCode === 408
 console.log('disconnected:', banned ? 'banned' : 'auto-reconnect')
 }
})

sock.ev.on('messages.upsert', ({ messages }) => {
 for (const m of messages) {
 console.log('received:', m.key.remoteJid, m.message?.conversation)
 }
})

sock.ev.on('creds.update', saveCreds)
```

### Pairing code

```js
const sock = makeWASocket({ auth: state, printQRInTerminal: false })

if (!sock.authState.creds.registered) {
 const code = await sock.requestPairingCode('6281234567890')
 console.log('pairing code:', code)
}
```

### First message

```js
await sock.sendMessage('6281234567890@s.whatsapp.net', { text: 'hello' })
```

---

## Sessions

### Multi-file (default)

```js
const { state, saveCreds } = await useMultiFileAuthState('./auth')
const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
```

### Compact encrypted store

```js
const { state, saveCreds, security } = await bexx.useRoseDBAuthState({
 sessionId: 'bot1',
 ownerId: 'me',
 file: './sessions/bot1.rdb',
 encryptionKey: 'my-passphrase',
 maxPreKeys: 100,
 autoCompact: true,
})
sock.ev.on('creds.update', saveCreds)
await security.stats()
await security.backup('./backup.enc')
await security.rotateKey('new-passphrase')
```

Single-file, AES-256-GCM, auto-prune, process lock, zero external deps.

### Multi-session manager

```js
const { SessionManager, makeWASocket } = require('@fidzzcodex/bexx')

const manager = new SessionManager(
 (config) => makeWASocket({ ...config, printQRInTerminal: false }),
 { sessionDir: './sessions' }
)

const a = await manager.spawn('bot-a')
const b = await manager.spawn('bot-b')
await a.sendMessage(jid, { text: 'from a' })
await b.sendMessage(jid, { text: 'from b' })
await manager.closeAll()
```

---

## Events

All events fire on `sock.ev` (`EventEmitter`).

| Event | Payload |
|---|---|
| `connection.update` | `{ connection, lastDisconnect?, isNewLogin?, qr? }` |
| `pairing.success` | `{ method, me, registered }` |
| `creds.update` | `{ myAppStateKeyId, noiseKey, ... }` |
| `messages.upsert` | `{ messages, type }` |
| `messages.update` | `{ updates, type }` |
| `messages.delete` | `{ deletes, type }` |
| `messages.reaction` | `{ reactions }` |
| `messages.retry` | retry info |
| `chats.upsert` / `chats.update` / `chats.delete` | chat changes |
| `groups.upsert` / `groups.update` | group changes |
| `contacts.upsert` / `contacts.update` | contact changes |
| `presence.update` | `{ presences }` |
| `call` | call data |
| `newsletter` / `newsletter.reaction` / `newsletter.view` | channel |
| `app.state` / `app-state-v1` | app-state sync |
| `keys` | media keys |
| `protocol.message` / `protocol.action` | protocol frames |

---

## Sending messages

`sendMessage(jid, content, options?)`

### Text

```js
await sock.sendMessage(jid, { text: 'hello' })
```

### Quote / reply

```js
await sock.sendMessage(jid, { text: 'reply' }, { quoted: message })
```

### Mention

```js
await sock.sendMessage(jid, {
 text: '@12345678901 check',
 mentions: ['12345678901@s.whatsapp.net'],
})
```

### Forward

```js
await sock.sendMessage(jid, { forward: message })
```

### Location

```js
await sock.sendMessage(jid, {
 location: { degreesLatitude: 24.12, degreesLongitude: 55.11 },
 name: 'My Location',
})
```

### Contact

```js
const vcard = 'BEGIN:VCARD\nVERSION:3.0\nFN:Jeff\n'
 + 'TEL;type=CELL;waid=911234567890:+91 12345 67890\nEND:VCARD'

await sock.sendMessage(jid, {
 contacts: { displayName: 'Jeff', contacts: [{ vcard }] },
})
```

### Reaction

```js
await sock.sendMessage(jid, {
 react: { text: '\u{1F49A}', key: message.key },
})
```

### Poll

```js
await sock.sendMessage(jid, {
 poll: { name: 'Survey', values: ['A', 'B'], selectableCount: 1 },
})
```

### Media

Pass `Buffer`, `{ url }`, or `{ stream }`. Buffers are encrypted as streams.

```js
await sock.sendMessage(jid, { image: { url: 'https://...' }, caption: 'hi' })
await sock.sendMessage(jid, { video: { url: './vid.mp4' }, gifPlayback: true })
await sock.sendMessage(jid, { audio: { url: './audio.mp3' }, mimetype: 'audio/mp4', ptt: false })
await sock.sendMessage(jid, { document: { url: './doc.pdf', filename: 'Doc.pdf' } })
await sock.sendMessage(jid, { sticker: { url: './sticker.webp' } })
await sock.sendMessage(jid, { image: { url: './secret.png' }, viewOnce: true })
```

### Scheduled send

```js
await sendScheduledMessage(sock, jid, { text: 'reminder' }, { at: '2026-12-01T09:00:00Z' })
```

### Status / broadcast

```js
await sock.sendMessage('status@broadcast', { text: 'my status' }, { statusJidList: [jid] })
```

---

## OOP message builders

```js
const { AIRich, Carousel, Button, ORich, Toolkit } = require('@fidzzcodex/bexx')

const rich = new AIRich(sock)
rich.addText('Report:')
 .addTable('Q4', ['Region', 'Rev'], [['APAC', '$2.1M']])
 .addCode('const x = 42', 'javascript')
await rich.send(jid)

const carousel = new Carousel(sock)
carousel.addCard({ imageUrl: 'https://...', bodyText: 'Card 1' })
 .addCard({ imageUrl: 'https://...', bodyText: 'Card 2' })
await carousel.send(jid)

const btn = new Button(sock)
btn.setText('Choose')
 .addButton('A', 'https://a.example')
 .addButton('B', 'https://b.example')
await btn.send(jid)
```

| Builder | Key methods |
|---|---|
| `AIRich` | `addText`, `addImage`, `addVideo`, `addTable`, `addCode`, `addMap`, `addSource`, `addLatex`, `addThinking`, `addProgress`, `send`, `sendEdit` |
| `Carousel` | `addCard`, `send` |
| `Button` | `setText`, `addButton`, `send` |
| `ButtonV2` | `setText`, `addButton`, `send` |
| `ORich` | `addText`, `addImage`, `addVideo`, `send` |
| `Toolkit` | `quickReplies`, `progress`, `toast`, `steps`, `timeline`, `quote`, `accordion` |

### Message composer helpers

```js
const { generateTableContent, generateCodeBlockContent, generateLatexContent, generateListContent, generateUnifiedResponseContent } = require('@fidzzcodex/bexx')

await sock.sendMessage(jid, generateTableContent('Q4', ['Region', 'Rev'], [['APAC', '$2.1M']]))
await sock.sendMessage(jid, generateCodeBlockContent('print(1)', undefined, { language: 'python' }))
await sock.sendMessage(jid, generateLatexContent('E = mc^2'))
await sock.sendMessage(jid, generateListContent('Pick one', ['A', 'B']))
```

---

## Rich / GenAI messages

```js
const { buildBotRichResponse, normalizeBotCapabilities, replayPlanning } = require('@fidzzcodex/bexx')

await sock.sendMessage(jid, buildBotRichResponse({
 text: 'Processing...',
 capabilities: ['PROGRESS_INDICATOR', 'AGENTIC_PLANNING'],
}))

await replayPlanning(sock, jid, [
 { title: 'Searching', status: 0 },
 { title: 'Analyzing', status: 0 },
], { text: 'Done.' })
```

### Code highlighting

```js
const { tokenizeCode, toUnified } = require('@fidzzcodex/bexx')
const tokens = tokenizeCode('const x = 42', 'javascript')
const unified = toUnified(tokens)
```

---

## Spam report

```js
const { makeSpamReportSocket, createReportingInfoStore } = require('@fidzzcodex/bexx')

const store = createReportingInfoStore()
const sock = makeSpamReportSocket(baseSock, { reportingInfoStore: store })

await sock.reportSpam(jid, { reason: 'SPAM' })
await sock.reportContact(jid, messageKeys)
await sock.reportGroup(jid, messageKeys)
await sock.reportUser(jid, 'SCAM')
await sock.reportMessage(jid, messageId, 'ABUSE')
await sock.reportAndBlockUser(jid, 'SPAM')

const stored = sock.getStoredReportingInfo(jid, 5)
sock.clearStoredReportingInfo(jid)
```

| Export | Description |
|---|---|
| `makeSpamReportSocket` | Wraps a socket with spam-report methods |
| `createReportingInfoStore` | In-memory reporting_tag store (per JID, bounded) |
| `buildSpamReportIq` | Build the IQ stanza for a spam report |
| `buildSimpleReportNode` | Build a simple report node |
| `parseSpamReportResponse` | Parse the report response |
| `resolveReportContext` | Resolve report context from a message key |
| `SPAM_FLOWS` | Mapping of spam flow name to flow ID |
| `REPORT_REASON_CODES` | Mapping of reason name to code |
| `ReportType` | Report type enum |

---

## Username

```js
const { makeUsernameSocket } = require('@fidzzcodex/bexx')

const sock = makeUsernameSocket({ /* config */ })

const available = await sock.checkUsername('john.doe')
await sock.setUsername('john.doe')
await sock.checkAndSetUsername('john.doe')
await sock.deleteUsername()
const mine = await sock.getMyUsername()
const recs = await sock.getUsernameRecommendations()
await sock.setUsernamePin('1234')
const user = await sock.findUserByUsername('john.doe')
const usernames = await sock.fetchContactUsernames('123@s.whatsapp.net')
const multi = await sock.checkUsernameMulti(['a', 'b', 'c'])
```

| Export | Description |
|---|---|
| `makeUsernameSocket` | Socket with username methods |
| `validateUsername` | Validate a username string |
| `displayUsername` | Format a username for display |
| `stripUsernamePrefix` | Remove `@` prefix |
| `isUsernamePin` | Check if a string is a valid PIN |
| `USyncUsernameProtocol` | USync username protocol class |
| `USERNAME_QUERY_IDS` | Mex query ID constants |
| `USERNAME_CHECK_RESULT` | Check result enum |
| `USERNAME_SOURCE` | Source enum |
| `USERNAME_MAX_LENGTH` / `USERNAME_MIN_LENGTH` / `USERNAME_PIN_LENGTH` | Limits |

---

## Registration & BAN

```js
const { makeRegistrationSocket, getBanDetails } = require('@fidzzcodex/bexx')

const regSock = makeRegistrationSocket({ /* config */ })
const code = await regSock.requestRegistrationCode()
await regSock.register(code)

const banInfo = await getBanDetails('appeal-token-abc')
```

| Export | Description |
|---|---|
| `makeRegistrationSocket` | Socket with `register` + `requestRegistrationCode` |
| `getBanDetails` | Query BAN appeal status via GraphQL |
| `generateRegistrationId` | Generate a registration ID |
| `generateRegistrationNode` | Build the registration node |
| `MOBILE_TOKEN` | Mobile token buffer |
| `MOBILE_REGISTRATION_ENDPOINT` | Registration endpoint URL |
| `MOBILE_USERAGENT` | Mobile user-agent string |
| `GRAPHQL_ENDPOINT` | GraphQL endpoint URL |
| `GRAPHQL_ACCESS_TOKEN` | GraphQL access token |
| `GRAPHQL_BAN_STATUS_DOC_ID` | BAN status document ID |
| `REGISTRATION_PUBLIC_KEY` | Registration public key buffer |
| `WA_VERSION` | Derived WA version string |

---

## Hydra dispatcher

```js
const { hydra } = require('@fidzzcodex/bexx')

const h = new hydra(utils, waUpload, relayMsg, config, sock)
const type = h.detectType(content)
await h.handle(content, jid, quotedMsg)
// auto-routes: carousel / sticker-pack / payment / product / status-mention
```

| Method | Description |
|---|---|
| `detectType(content)` | Detect message type from content object |
| `handle(content, jid, quoted?)` | Auto-dispatch to appropriate handler |
| `handleCarousel(content, jid, quoted?)` | Build & send carousel |
| `handleStickerPack(pack, jid, quoted?)` | Build & send sticker pack |
| `handlePayment(content, quoted?)` | Build payment request proto |
| `handleProduct(content, jid, quoted?)` | Build product card proto |
| `handleStatusWhatsApp(content, jids?)` | Send status with mentions |

---

## VoIP

```js
const { makeBexxVoIP, makeVoipClient, makeLevviVoIP } = require('@fidzzcodex/bexx')

const voip = await makeBexxVoIP(sock)
await voip.acceptCall(callKey)
await voip.sendAudio(callKey, pcmBuffer)
await voip.hangup(callKey)
```

| Export | Description |
|---|---|
| `makeBexxVoIP` | Create a BexxVoIPClient (two-way relay) |
| `makeVoipClient` | Create a generic VoipClient |
| `makeLevviVoIP` / `createLevviVoIP` | Create a LevviVoIPClient |
| `BexxVoIPClient` | Two-way VoIP relay class |
| `LevviVoIPClient` | Legacy VoIP client class |
| `VoipClient` | Base VoIP client class |
| `SignalingBridge` | Signaling bridge between socket and WASM |
| `WasmEngine` | WASM-based audio codec engine |
| `AudioFeeder` / `VideoFeeder` | Audio / video frame feeder |
| `RelayRtcTransport` | RTC relay transport |
| `ActiveCall` | Active call state class |
| `CallState` | Call state enum |
| `CALL_AUDIO_PREFIX` / `CALL_VIDEO_PREFIX` | Call media type prefixes |

---

## Engines

Engines are attached to the socket object.

| Engine | Access | Factory | Description |
|---|---|---|---|
| Queue | `sock.queue` | `makeMessageQueue` | Prioritized send queue with retries, dedup, backoff |
| Cache | `sock.cache` | `makeMessageCache` | LRU message dedup cache |
| Media | `sock.media` | `makeMediaEngine` | Source + MIME detection, upload pipeline |
| Scheduler | `sock.schedule` | `makeScheduler` | Scheduled sends, disk-persisted |
| Stability | `sock.stability` | `makeStabilityEngine` | Auto-reconnect + heartbeat + graceful degradation |
| Inspector | `sock.inspector` | `makeProtocolInspector` | Protocol capture with redaction |
| Doctor | `sock.doctor` | `makeSessionDoctor` | Session diagnostics (safe-refusal) |
| Harness | `createTestHarness()` | `createTestHarness` | Record / replay + network simulation |
| Rich | `sock.rich` | `makeRichEngine` | Builder + preset card rich messages |
| Audio sticker | `sock.audioSticker` | `makeAudioStickerEngine` | WebP + audio sound sticker |
| View-once | `sock.viewOnce` | `makeViewOnceEngine` | Read & re-send view-once media |
| Stealth guard | `sock.stealth` | `makeStealthGuard` | Per-sender failure tracking, circuit breaker |
| Protocol | `sock.protocol` | `makeProtocolEngine` | Protocol node find / depth / clone / diff / guard |
| Trace | `sock.trace` | `makeTraceEngine` | Auto-send / auto-receive / timeline / metrics |
| Diagnostics | `sock.diagnostics` | `makeDiagnosticsEngine` | Snapshot / capabilities / report |
| Message builder | `sock.msg` | `makeMessageBuilderEngine` | Friendly message wrappers |
| Humanizer | `sock.humanize` | `makeHumanizer` | Anti-detection typing delay |
| JID resolver | `sock.getRealJid` | `makeJidResolver` | LID-to-PN resolver with LRU cache |

---

## Full export reference

All 529 top-level exports, grouped by category.

### Core (5)

| Export | Type |
|---|---|
| `makeWASocket` | function |
| `proto` | object |
| `DisconnectReason` | object |
| `Browsers` | object |
| `DEFAULT_CONNECTION_CONFIG` | object |

### Auth & Session (11)

| Export | Type |
|---|---|
| `SessionManager` | class |
| `useMultiFileAuthState` | function |
| `useRoseDBAuthState` | function |
| `createCompactSessionStore` | function |
| `makeCacheableSignalKeyStore` | function |
| `createSignalIdentity` | function |
| `signedKeyPair` | function |
| `xmppPreKey` | function |
| `xmppSignedPreKey` | function |
| `makeNoiseHandler` | function |
| `createTestHarness` | function |

### Message Builders (OOP) (12)

| Export | Type |
|---|---|
| `AIRich` | class |
| `AIRichError` | class |
| `Button` | class |
| `ButtonV2` | class |
| `Carousel` | class |
| `ORich` | class |
| `Toolkit` | class |
| `MessageBuilder` | object |
| `ContentValidationError` | class |
| `DuplicateIdError` | class |
| `ItemNotFoundError` | class |
| `UsernameValidationError` | object |

### Rich / GenAI (12)

| Export | Type |
|---|---|
| `generateRichMessage` | function |
| `generateTableContent` | function |
| `generateCodeBlockContent` | function |
| `generateLatexContent` | function |
| `generateListContent` | function |
| `generateUnifiedResponseContent` | function |
| `normalizeBotCapabilities` | function |
| `buildBotRichResponse` | function |
| `buildBotCapabilityMetadata` | function |
| `buildCompositingPlaceholder` | function |
| `replayPlanning` | function |
| `replayPlanningOnly` | function |
| `tokenizeCode` | function |
| `toUnified` | function |
| `buildProgressIndicator` | function |
| `buildReasoningSteps` | function |
| `buildSearchSteps` | function |
| `buildSteps` | function |
| `mixedSteps` | function |
| `generateMusicMessage` | function |
| `buildMusicMessage` | function |

### Engines & Factories (48)

| Export | Type |
|---|---|
| `makeMessageQueue` | function |
| `makeMessageCache` | function |
| `makeMediaEngine` | function |
| `makeScheduler` | function |
| `makeProtocolInspector` | function |
| `makeSessionDoctor` | function |
| `createTestHarness` | function |
| `makeRichEngine` | function |
| `makeAudioStickerEngine` | function |
| `makeMessageBuilderEngine` | function |
| `makeViewOnceEngine` | function |
| `makeStealthGuard` | function |
| `makeProtocolEngine` | function |
| `makeTraceEngine` | function |
| `makeDiagnosticsEngine` | function |
| `makeHumanizer` | function |
| `makeJidResolver` | function |
| `makeInMemoryStore` | function |
| `makeLtHashGenerator` | function |
| `makeCommentMessage` | function |
| `makeEventInviteMessage` | function |
| `makeGroupStatusAttribution` | function |
| `makeGroupStatusReactionMessage` | function |
| `makePollAddOptionMessage` | function |
| `makeQuestionMessage` | function |
| `makeQuestionReplyMessage` | function |
| `makeQuestionResponseMessage` | function |
| `makeScheduledCallCreationMessage` | function |
| `makeScheduledCallEditMessage` | function |
| `makeScheduledSend` | function |
| `makeSpamReportSocket` | function |
| `makeUsernameSocket` | function |
| `makeRegistrationSocket` | function |
| `makeStatusAddYoursAssociation` | function |
| `makeStatusAudienceMetadata` | function |
| `makeStatusMentionMessage` | function |
| `makeStatusNotificationMessage` | function |
| `makeStatusQuestionAnswerMessage` | function |
| `makeStatusQuotedMessage` | function |
| `makeStatusReply` | function |
| `makeStatusStickerInteractionMessage` | function |
| `makeStickerPack` | function |
| `makeEventBuffer` | function |
| `makeNewsletterAdminInviteMessage` | function |
| `makeNewsletterFollowerInviteMessage` | function |
| `makeNewsletterStatusAttribution` | function |
| `makeNewsletterStatusFetcher` | function |
| `makeNewsletterStatusReactionSender` | function |
| `makeNewsletterStatusRevokeSender` | function |
| `makeNewsletterStatusSender` | function |
| `makeNewsletterStatusUpdatesFetcher` | function |

### Spam Report (9)

| Export | Type |
|---|---|
| `makeSpamReportSocket` | function |
| `createReportingInfoStore` | function |
| `buildSpamReportIq` | function |
| `buildSimpleReportNode` | function |
| `parseSpamReportResponse` | function |
| `resolveReportContext` | function |
| `SPAM_FLOWS` | object |
| `REPORT_REASON_CODES` | object |
| `ReportType` | object |

### Username (12)

| Export | Type |
|---|---|
| `makeUsernameSocket` | function |
| `validateUsername` | function |
| `displayUsername` | function |
| `stripUsernamePrefix` | function |
| `isUsernamePin` | function |
| `USyncUsernameProtocol` | class |
| `USERNAME_QUERY_IDS` | object |
| `USERNAME_CHECK_RESULT` | object |
| `USERNAME_SOURCE` | object |
| `USERNAME_MAX_LENGTH` | number |
| `USERNAME_MIN_LENGTH` | number |
| `USERNAME_PIN_LENGTH` | number |

### Registration & BAN (12)

| Export | Type |
|---|---|
| `makeRegistrationSocket` | function |
| `getBanDetails` | function |
| `generateRegistrationId` | function |
| `generateRegistrationNode` | function |
| `MOBILE_TOKEN` | buffer |
| `MOBILE_REGISTRATION_ENDPOINT` | string |
| `MOBILE_USERAGENT` | string |
| `GRAPHQL_ENDPOINT` | string |
| `GRAPHQL_ACCESS_TOKEN` | string |
| `GRAPHQL_BAN_STATUS_DOC_ID` | string |
| `REGISTRATION_PUBLIC_KEY` | buffer |
| `WA_VERSION` | string |

### Hydra Dispatcher (1)

| Export | Type |
|---|---|
| `hydra` | class |

### VoIP (14)

| Export | Type |
|---|---|
| `makeBexxVoIP` | function |
| `makeVoipClient` | function |
| `createLevviVoIP` | function |
| `BexxVoIPClient` | class |
| `LevviVoIPClient` | class |
| `VoipClient` | class |
| `SignalingBridge` | class |
| `WasmEngine` | class |
| `AudioFeeder` | class |
| `VideoFeeder` | class |
| `RelayRtcTransport` | class |
| `ActiveCall` | class |
| `CallState` | object |
| `CALL_AUDIO_PREFIX` | string |
| `CALL_VIDEO_PREFIX` | string |

### Event Stream (3)

| Export | Type |
|---|---|
| `captureEventStream` | function |
| `readAndEmitEventStream` | function |
| `makeEventBuffer` | function |

### Classes (10)

| Export | Type |
|---|---|
| `LRUMap` | class |
| `BinaryInfo` | class |
| `MessageRetryManager` | class |
| `USyncContactProtocol` | class |
| `USyncDeviceProtocol` | class |
| `USyncDisappearingModeProtocol` | class |
| `USyncQuery` | class |
| `USyncStatusProtocol` | class |
| `USyncUser` | class |
| `VoipClient` | class |

### Build / Compose (17)

| Export | Type |
|---|---|
| `buildAckStanza` | function |
| `buildBotRichResponse` | function |
| `buildCompositingPlaceholder` | function |
| `buildConditionalRevealMessage` | function |
| `buildMusicMessage` | function |
| `buildNewsletterAdminProfileStatusMessage` | function |
| `buildNewsletterStatusNode` | function |
| `buildNewsletterStatusReactionNode` | function |
| `buildNewsletterStatusRevokeNode` | function |
| `buildPairingQRData` | function |
| `buildProgressIndicator` | function |
| `buildReasoningSteps` | function |
| `buildScheduledMsgMetaNode` | function |
| `buildSearchSteps` | function |
| `buildSimpleReportNode` | function |
| `buildSpamReportIq` | function |
| `buildSteps` | function |
| `buildUnscheduleProtocolMessage` | function |

### Message Generation (17)

| Export | Type |
|---|---|
| `generateWAMessage` | function |
| `generateWAMessageContent` | function |
| `generateWAMessageFromContent` | function |
| `generateMessageID` | function |
| `generateMessageIDV2` | function |
| `generateForwardMessageContent` | function |
| `generateLinkPreviewIfRequired` | function |
| `generateLoginNode` | function |
| `generateMdTagPrefix` | function |
| `generateOrGetPreKeys` | function |
| `generateParticipantHashV2` | function |
| `generateProfilePicture` | function |
| `generateRevealKey` | function |
| `generateRevealKeyId` | function |
| `generateSignalPubKey` | function |
| `generateThumbnail` | function |
| `generateCsToken` | function |

### Get / Query (38)

| Export | Type |
|---|---|
| `getContentType` | function |
| `getDevice` | function |
| `getHistoryMsg` | function |
| `getMediaKeys` | function |
| `getPreKeys` | function |
| `getNextPreKeys` | function |
| `getNextPreKeysNode` | function |
| `getRawMediaUploadData` | function |
| `getStatusCodeForMediaRetry` | function |
| `getStatusFromReceiptType` | function |
| `getStream` | function |
| `getHttpStream` | function |
| `getBinaryNodeChild` | function |
| `getBinaryNodeChildBuffer` | function |
| `getBinaryNodeChildString` | function |
| `getBinaryNodeChildUInt` | function |
| `getBinaryNodeChildren` | function |
| `getBinaryNodeMessages` | function |
| `getAllBinaryNodeChildren` | function |
| `getChatId` | function |
| `getCodeFromWSError` | function |
| `getCompanionPlatformId` | function |
| `getCompanionWebClientType` | function |
| `getDecryptionJid` | function |
| `getErrorCodeFromStreamError` | function |
| `getKeyAuthor` | function |
| `getNativeFlowNameByButtonName` | function |
| `getNewsletterStatusMediaType` | function |
| `getPlatformId` | function |
| `getServerFromDomainType` | function |
| `getUrlFromDirectPath` | function |
| `getUrlInfo` | function |
| `getWAUploadToServer` | function |
| `getAudioDuration` | function |
| `getAudioWaveform` | function |
| `getAggregateResponsesInEventMessage` | function |
| `getAggregateVotesInPollMessage` | function |
| `getCallStatusFromNode` | function |

### Is / Check (19)

| Export | Type |
|---|---|
| `isJidBot` | function |
| `isJidBroadcast` | function |
| `isJidGroup` | function |
| `isJidMetaAI` | function |
| `isJidNewsletter` | function |
| `isJidStatusBroadcast` | function |
| `isLidUser` | function |
| `isPnUser` | function |
| `isHostedLidUser` | function |
| `isHostedPnUser` | function |
| `isRealMessage` | function |
| `isMissingKeyError` | function |
| `isScheduledTimeValid` | function |
| `isMusicHostAllowed` | function |
| `isWABusinessPlatform` | function |
| `isWebSupportedButtonName` | function |
| `isParsableCertificateChain` | function |
| `isAppStateSyncIrrecoverable` | function |
| `isStringNullOrEmpty` | function |

### To / Convert (4)

| Export | Type |
|---|---|
| `toBuffer` | function |
| `toNumber` | function |
| `toReadable` | function |
| `toNewsletterServerId` | function |

### Crypto / Encode (43)

| Export | Type |
|---|---|
| `aesEncrypt` | function |
| `aesDecrypt` | function |
| `aesEncryptCTR` | function |
| `aesDecryptCTR` | function |
| `aesEncryptGCM` | function |
| `aesDecryptGCM` | function |
| `aesEncrypWithIV` | function |
| `aesDecryptWithIV` | function |
| `encryptWithRevealKey` | function |
| `decryptWithRevealKey` | function |
| `encryptedStream` | function |
| `hkdf` | function |
| `hkdfInfoKey` | function |
| `hmacSign` | function |
| `md5` | function |
| `sha256` | function |
| `encodeBinaryNode` | function |
| `decodeBinaryNode` | function |
| `encodeWAM` | function |
| `encodeWAMessage` | function |
| `decodeMessageNode` | function |
| `decodeScheduledMessage` | function |
| `encodeScheduledMessage` | function |
| `decodeSyncdPatch` | function |
| `encodeSyncdPatch` | function |
| `decodeSyncdMutations` | function |
| `decodeSyncdSnapshot` | function |
| `decodeDecompressedBinaryNode` | function |
| `decodeConsumerApplication` | function |
| `decodeMediaRetryNode` | function |
| `encryptMediaRetryRequest` | function |
| `decryptMediaRetryData` | function |
| `decryptEventResponse` | function |
| `decryptPollVote` | function |
| `encodeNewsletterMessage` | function |
| `encodeBigEndian` | function |
| `encodeBase64EncodedStringForUpload` | function |
| `encodeSignedDeviceIdentity` | function |
| `derivePairingCodeKey` | function |
| `unpadRandomMax16` | function |
| `writeRandomPadMax16` | function |

### Media / IO (23)

| Export | Type |
|---|---|
| `downloadMediaMessage` | function |
| `downloadContentFromMessage` | function |
| `downloadEncryptedContent` | function |
| `downloadExternalBlob` | function |
| `downloadExternalPatch` | function |
| `downloadHistory` | function |
| `downloadAndProcessHistorySyncNotification` | function |
| `uploadWithNodeHttp` | function |
| `extractImageThumb` | function |
| `extractMessageContent` | function |
| `extractDeviceJids` | function |
| `extractAddressingContext` | function |
| `extractE2ESessionFromRetryReceipt` | function |
| `extractSyncdPatches` | function |
| `extractUrlFromText` | function |
| `readMusicMessage` | function |
| `readStickers` | function |
| `KEY_BUNDLE_TYPE` | buffer |
| `NOISE_WA_HEADER` | buffer |
| `WA_ADV_ACCOUNT_SIG_PREFIX` | buffer |
| `WA_ADV_DEVICE_SIG_PREFIX` | buffer |
| `WA_ADV_HOSTED_ACCOUNT_SIG_PREFIX` | buffer |
| `WA_ADV_HOSTED_DEVICE_SIG_PREFIX` | buffer |

### Validate / Assert (6)

| Export | Type |
|---|---|
| `assertMeId` | function |
| `assertMediaContent` | function |
| `assertNodeErrorFree` | function |
| `checkNativeFlowButtons` | function |
| `shouldIncrementChatUnread` | function |
| `shouldSendCsToken` | function |

### Process / Control (12)

| Export | Type |
|---|---|
| `processHistoryMessage` | function |
| `processSyncAction` | function |
| `handleIdentityChange` | function |
| `configureSuccessfulPairing` | function |
| `initAuthCreds` | function |
| `bindWaitForConnectionUpdate` | function |
| `bindWaitForEvent` | function |
| `waitForNewsletterStatusServerId` | function |
| `delay` | function |
| `delayCancellable` | function |
| `debouncedTimeout` | function |
| `promiseTimeout` | function |

### Normalize / Clean (9)

| Export | Type |
|---|---|
| `normalizeMessageContent` | function |
| `normalizeStickers` | function |
| `normalizeHumanizeConfig` | function |
| `cleanMessage` | function |
| `reduceBinaryNodeToDictionary` | function |
| `aggregateMessageKeysNotFromMe` | function |
| `prepareWAMessageMedia` | function |
| `prepareModernMessageContent` | function |
| `prepareDisappearingMessageSettingContent` | function |

### Update / Transfer (5)

| Export | Type |
|---|---|
| `updateMessageWithEventResponse` | function |
| `updateMessageWithPollUpdate` | function |
| `updateMessageWithReaction` | function |
| `updateMessageWithReceipt` | function |
| `transferDevice` | function |

### Ensure / Add (3)

| Export | Type |
|---|---|
| `addTransactionCapability` | function |
| `ensureLTHashStateVersion` | function |
| `withNewsletterStatusAttribution` | function |

### Fetch / Query (2)

| Export | Type |
|---|---|
| `fetchLatestBaileysVersion` | function |
| `fetchLatestWaWebVersion` | function |

### Parse / Read (6)

| Export | Type |
|---|---|
| `parseAndInjectE2ESessions` | function |
| `parseNewsletterStatusAck` | function |
| `parseNewsletterStatusUpdatesResponse` | function |
| `parseNewsletterStatusesResponse` | function |
| `parsePayment` | function |
| `parsePaymentStatus` | function |

### Other Functions (28)

| Export | Type |
|---|---|
| `areJidsSameUser` | function |
| `binaryNodeToString` | function |
| `bytesToCrockford` | function |
| `channelSticker` | function |
| `chatModificationToAppPatch` | function |
| `constructSignaturePayload` | function |
| `consumerApplicationToMessage` | function |
| `decompressingIfRequired` | function |
| `default` | function |
| `extensionForMediaMessage` | function |
| `hasNonNullishProperty` | function |
| `jidDecode` | function |
| `jidEncode` | function |
| `jidNormalizedUser` | function |
| `linkSticker` | function |
| `loadBotSignatureRoot` | function |
| `locationSticker` | function |
| `mediaMessageSHA256B64` | function |
| `messageSticker` | function |
| `money` | function |
| `musicSticker` | function |
| `newLTHashState` | function |
| `replyStatus` | function |
| `sendScheduledMessage` | function |
| `stickerArea` | function |
| `trimUndefined` | function |
| `unixTimestampSeconds` | function |
| `verifyBotSignature` | function |

### Constants / Enums (145)

All remaining exports are constants, enums, or frozen objects. Key ones:

| Export | Description |
|---|---|
| `PRIVACY_MEX_IDS` | 26 privacy mex query IDs |
| `STATUS_NOTIFICATION_TYPES` | Status notification type enum |
| `STATUS_EXPIRY_SECONDS` | Status expiry (59s) |
| `STORIES_JID` | `status@broadcast` |
| `WEB_EVENTS` | Web event name array |
| `WEB_GLOBALS` | Web global name array |
| `WEB_SUPPORTED_INTERACTIVE_FLOWS` | Supported flow button names |
| `NATIVE_FLOW_NAMES` | All 27 native flow names |
| `NATIVE_FLOW_BUTTON_LIMIT` | Button limits per flow |
| `BOT_SIGNATURE_ROOT_CERTIFICATE` | Meta WA Bot CA cert |
| `BOT_SIGNATURE_VERSION` | Bot signature version |
| `BOT_SIGNATURE_USE_CASE_WA_BOT_MSG` | Bot signature use case |
| `SplitPaymentStatus` | Payment status enum |
| `ReminderFrequency` / `ReminderStatus` | Payment reminder enums |
| `PlanningStepStatus` | AI planning step status enum |
| `SearchPlannerStepStatus` | Search planner step status enum |
| `RichSubMessageType` | Rich sub-message type enum |
| `BotCapabilityType` | Bot capability type enum |
| `CodeBlockType` | Code block type enum |
| `MapQueryStatus` / `MapItemMarkerType` | Map query status enums |
| `UnifiedResponseMessageGroupKind` / `UnifiedResponseSectionType` | Unified response enums |
| `SINGLE_BYTE_TOKENS` / `DOUBLE_BYTE_TOKENS` / `TAGS` / `TOKEN_MAP` | Binary protocol token maps |
| `WAMessageStubType` / `WAMessageStatus` / `WAMessageAddressingMode` | WA message type enums |
| `NEWSLETTER_STATUS_CONTENT_TYPES` / `NEWSLETTER_STATUS_MEDIA_TYPES` / `NEWSLETTER_STATUS_WEB_MEDIA_TYPES` | Newsletter status type enums |
| `SCHEDULED_MSG_*` | Scheduled message constants |
| `WA_DEFAULT_EPHEMERAL` | Default ephemeral duration (7d) |
| `MEDIA_KEYS` / `MEDIA_HKDF_KEY_MAPPING` / `MEDIA_PATH_MAP` | Media key constants |
| `DEFAULT_CACHE_TTLS` | Default cache TTLs |
| `DECRYPTION_RETRY_CONFIG` | Decryption retry config |
| `BufferJSON` | Buffer JSON serializer |
| `Curve` | Elliptic curve constants |
| `QueryIds` | Mex query ID constants |
| `SourceApp` | Source app enum |
| `RetryReason` | Retry reason enum |
| `SERVER_ERROR_CODES` / `UNAUTHORIZED_CODES` | Server error code maps |
| `SYNC_STATE` / `SyncState` | Sync state enum |
| `XWAPaths` | XWA path constants |
| `FLAG_BYTE` / `FLAG_EVENT` / `FLAG_EXTENDED` / `FLAG_FIELD` / `FLAG_GLOBAL` | Binary flag constants |
| `WA_CERT_DETAILS` | WA certificate details |
| `ACCOUNT_RESTRICTED_TEXT` | Account restricted message text |
| `MISSING_KEYS_ERROR_TEXT` / `NO_MESSAGE_FOUND_ERROR_TEXT` | Error text constants |
| `DICT_VERSION` | Dictionary version |
| `VERSION` | bexx version string |
