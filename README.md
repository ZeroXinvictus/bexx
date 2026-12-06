# @fidzzcodex/bexx

WhatsApp Web API for Node.js. A CommonJS-first fork of `WhiskeySockets/Baileys` v7.0.0-rc14 that adds engine modules, OOP message builders, spam-report / username / registration sockets, and a compact encrypted session store.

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
const {
 makeWASocket,
 useMultiFileAuthState,
 proto,
} = require('@fidzzcodex/bexx')

// ESM (dual package)
import bexx from '@fidzzcodex/bexx'
const { makeWASocket } = bexx

// WAProto only
const { proto } = require('@fidzzcodex/bexx/WAProto')
```

### Package structure

| Path | Contents |
|---|---|
| `@fidzzcodex/bexx` | `makeWASocket` + all Utils, Defaults, WABinary, WAM, WAUSync, engines, builders, VoIP |
| `@fidzzcodex/bexx/WAProto` | Complete WA proto bundle (CJS + ESM) |
| `@fidzzcodex/bexx/esm` | ESM entry point (re-exports from CJS) |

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
 if (connection === 'open') {
 console.log('connected')
 }
 if (connection === 'close') {
 const banned = lastDisconnect?.error?.output?.statusCode === 408
 console.log('disconnected:', banned ? 'banned' : 'will auto-reconnect')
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
const sock = makeWASocket({
 auth: state,
 printQRInTerminal: false,
})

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

## Saving & restoring sessions

### Multi-file (default)

```js
const { state, saveCreds } = await useMultiFileAuthState('./auth')
const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
```

`useMultiFileAuthState` writes `pre-key`, `app-state`, `creds` and key-store files to disk. In production, consider a database-backed key store.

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

const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)

await security.stats()
await security.backup('./backup.enc')
await security.rotateKey('new-passphrase')
await security.close()
```

Single-file, AES-256-GCM encrypted at rest, auto-prune pre-keys, process lock, atomic writes, zero external dependencies.

### Multi-session in one process

```js
const { SessionManager } = require('@fidzzcodex/bexx')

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

## Handling events

All events are on `sock.ev` (an `EventEmitter`).

| Event | Payload |
|---|---|
| `connection.update` | `{ connection: 'open'\|'close'\|'connecting', lastDisconnect?, isNewLogin?, qr? }` |
| `pairing.success` | `{ method: 'code'\|'qr', me, registered }` |
| `creds.update` | `{ myAppStateKeyId, noiseKey, ... }` |
| `messages.upsert` | `{ messages, type: 'notify'\|'append'\|'history'\|'unknown' }` |
| `messages.update` | `{ updates, type }` |
| `messages.delete` | `{ deletes, type }` |
| `messages.reaction` | `{ reactions }` |
| `messages.retry` | retry info |
| `chats.upsert` / `chats.update` / `chats.delete` | chat changes |
| `groups.upsert` / `groups.update` | group changes |
| `contacts.upsert` / `contacts.update` | contact changes |
| `presence.update` | `{ presences }` |
| `call` | call data |
| `newsletter` / `newsletter.reaction` / `newsletter.view` | channel events |
| `app.state` / `app-state-v1` | app-state sync |
| `keys` | media keys |
| `protocol.message` / `protocol.action` | protocol frames |

### Auto-reconnect

The `sock.stability` engine auto-reconnects on non-ban disconnects. If the connection drops with a `408` status code (ban), it will not reconnect.

```js
sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
 if (connection === 'close') {
 const banned = lastDisconnect?.error?.output?.statusCode === 408
 if (!banned) {
 // sock.stability handles reconnection automatically
 }
 }
})
```

---

## Sending messages

`sendMessage(jid, content, options?)` accepts a `proto.Message` object or shorthand content.

### Text

```js
await sock.sendMessage(jid, { text: 'hello' })
```

### With quote / reply

```js
await sock.sendMessage(jid, { text: 'reply' }, { quoted: message })
```

### Mention

```js
await sock.sendMessage(jid, {
 text: '@12345678901 check this',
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
 poll: { name: 'Survey', values: ['A', 'B', 'C'], selectableCount: 1 },
})
```

### Media

Pass a `Buffer`, a `{ url }` object, or a `{ stream }` object. Buffers are encrypted as readable streams; full buffers are never loaded into memory.

```js
// Image with caption
await sock.sendMessage(jid, {
 image: { url: 'https://example.com/img.png' },
 caption: 'hello',
})

// Video with GIF playback
await sock.sendMessage(jid, {
 video: { url: './media/ma_gif.mp4' },
 gifPlayback: true,
})

// Audio
await sock.sendMessage(jid, {
 audio: { url: './media/audio.mp3' },
 mimetype: 'audio/mp4',
 ptt: false,
})

// Document
await sock.sendMessage(jid, {
 document: { url: './report.pdf', filename: 'Report.pdf' },
})

// Sticker
await sock.sendMessage(jid, {
 sticker: { url: './sticker.webp' },
})

// View-once
await sock.sendMessage(jid, {
 image: { url: './secret.png' },
 viewOnce: true,
 caption: 'secret',
})
```

### View-once read & resend

The `sock.viewOnce` engine captures raw proto snapshots of view-once media at decode time, before decryption keys are stripped.

```js
const result = await sock.viewOnce.read(quotedMessage, { mode: 'auto' })
// result.key, result.mediaType, result.buffer
```

---

## OOP message builders

```js
const { AIRich, Carousel, Button } = require('@fidzzcodex/bexx')

const rich = new AIRich(sock)
rich.addText('Here is your report:')
 .addTable('Q4 Results', ['Region', 'Revenue'], [['APAC', '$2.1M'], ['EMEA', '$1.8M']])
 .addCode('const x = 42', 'javascript')
await rich.send(jid)

const carousel = new Carousel(sock)
carousel.addCard({ imageUrl: 'https://...', bodyText: 'Card 1' })
 .addCard({ imageUrl: 'https://...', bodyText: 'Card 2' })
await carousel.send(jid)

const btn = new Button(sock)
btn.setText('Choose an option')
 .addButton('A', 'https://a.example')
 .addButton('B', 'https://b.example')
await btn.send(jid)
```

| Builder | Methods |
|---|---|
| `AIRich` | `addText`, `addImage`, `addVideo`, `addTable`, `addCode`, `addMap`, `addSource`, `addLatex`, `addThinking`, `addProgress`, `send`, `sendEdit` |
| `Carousel` | `addCard`, `send` |
| `Button` | `setText`, `addButton`, `send` |
| `ButtonV2` | `setText`, `addButton`, `send` |
| `ORich` | `addText`, `addImage`, `addVideo`, `send` |
| `Toolkit` | `quickReplies`, `progress`, `toast`, `steps`, `timeline`, `quote`, `accordion` |

### Message composer helpers

```js
const {
 generateTableContent,
 generateCodeBlockContent,
 generateLatexContent,
} = require('@fidzzcodex/bexx')

await sock.sendMessage(jid,
 generateTableContent('Q4', ['Region', 'Revenue'], [['APAC', '$2.1M']])
)

await sock.sendMessage(jid,
 generateCodeBlockContent('print(1)', undefined, { language: 'python' })
)
```

---

## Rich / GenAI messages

```js
const { buildBotRichResponse, normalizeBotCapabilities, replayPlanning } = require('@fidzzcodex/bexx')

await sock.sendMessage(jid, buildBotRichResponse({
 text: 'Processing your request...',
 capabilities: ['PROGRESS_INDICATOR', 'AGENTIC_PLANNING'],
}))

await replayPlanning(sock, jid, [
 { title: 'Searching', status: 0 },
 { title: 'Analyzing', status: 0 },
], { text: 'Done. Here is the result.' })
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

---

## Username

```js
const { makeUsernameSocket } = require('@fidzzcodex/bexx')

const sock = makeUsernameSocket({
 // config: auth, logger, ...
})

const available = await sock.checkUsername('john.doe')
await sock.setUsername('john.doe')
await sock.checkAndSetUsername('john.doe')
await sock.deleteUsername()
const mine = await sock.getMyUsername()
const recs = await sock.getUsernameRecommendations()
await sock.setUsernamePin('1234')
const user = await sock.findUserByUsername('john.doe')
const usernames = await sock.fetchContactUsernames('123@s.whatsapp.net', '456@s.whatsapp.net')
const multi = await sock.checkUsernameMulti(['a', 'b', 'c'])
```

---

## Registration

```js
const { makeRegistrationSocket, getBanDetails } = require('@fidzzcodex/bexx')

const regSock = makeRegistrationSocket({
 // config
})

const code = await regSock.requestRegistrationCode()
await regSock.register(code)

const banInfo = await getBanDetails('appeal-token-abc')
```

---

## Hydra dispatcher

The `hydra` class auto-detects content type and routes to the appropriate handler.

```js
const { hydra } = require('@fidzzcodex/bexx')

const h = new hydra(utils, waUpload, relayMsg, config, sock)
const type = h.detectType(content)
await h.handle(content, jid, quotedMsg)
// auto-routes to: handleCarousel / handleStickerPack / handlePayment / handleProduct / handleStatusWhatsApp
```

---

## VoIP

```js
const { makeBexxVoIP } = require('@fidzzcodex/bexx')

const voip = await makeBexxVoIP(sock)
await voip.acceptCall(callKey)
await voip.sendAudio(callKey, pcmBuffer)
await voip.hangup(callKey)
```

---

## Engines

Engines are attached to the socket object and manage cross-cutting concerns.

| Engine | Access | Description |
|---|---|---|
| Queue | `sock.queue` | Prioritized send queue with retries, dedup, exponential backoff |
| Cache | `sock.cache` | LRU message dedup cache |
| Media | `sock.media` | Source + MIME detection, upload pipeline |
| Scheduler | `sock.schedule` | Scheduled sends, disk-persisted |
| Stability | `sock.stability` | Auto-reconnect + heartbeat + graceful degradation |
| Inspector | `sock.inspector` | Protocol capture with redaction |
| Doctor | `sock.doctor` | Session diagnostics (safe-refusal on unpaired) |
| Harness | `createTestHarness()` | Record / replay + network simulation |
| Rich | `sock.rich` | Builder + preset card rich messages |
| Audio sticker | `sock.audioSticker` | WebP + audio sound sticker |
| View-once | `sock.viewOnce` | Read & re-send view-once media |
| Stealth guard | `sock.stealth` | Per-sender failure tracking, circuit breaker, admin exemption |
| Protocol | `sock.protocol` | Protocol node find / depth / clone / diff / guard |
| Trace | `sock.trace` | Auto-send / auto-receive / timeline / metrics |
| Diagnostics | `sock.diagnostics` | Snapshot / capabilities / report |

---

## Utility functions

| Export | Description |
|---|---|
| `shouldSendCsToken(jid)` / `generateCsToken(args)` | Conditional per-recipient HMAC-SHA256 send token |
| `captureEventStream(ev, filename)` / `readAndEmitEventStream(filename)` | Record & replay WA event stream |
| `tokenizeCode(code, lang)` / `toUnified(tokens)` | Code highlight tokenizer + unified response builder |
| `makeHumanizer(sock, config)` | Anti-detection typing delay with jitter + presence update |
| `makeJidResolver(sock, opts)` | LID-to-PN resolver with LRU cache + inflight dedup |
| `LRUMap` | LRU map with optional per-entry TTL |
| `makeStickerPack(stickers, opts)` | Build sticker pack message |
| `SplitPaymentStatus` / `money()` / `parsePayment()` | Payment helpers |
| `SPAM_FLOWS` / `REPORT_REASON_CODES` | Report flow + reason code constants |
| `PRIVACY_MEX_IDS` / `USERNAME_QUERY_IDS` | Mex query ID constants |
| `MOBILE_TOKEN` / `GRAPHQL_ENDPOINT` / `REGISTRATION_PUBLIC_KEY` | Registration / BAN constants |

---

## WhatsApp ID format

| Type | Format | Example |
|---|---|---|
| Person | `[country code][phone number]@s.whatsapp.net` | `6281234567890@s.whatsapp.net` |
| Group | `[digits]-[digits]@g.us` | `1234567890-123456@g.us` |
| Broadcast | `[timestamp]@broadcast` | `1234567@broadcast` |
| Status / story | `status@broadcast` | `status@broadcast` |
| Newsletter | `[jid]@newsletter` | `1234567890-123456-7890@newsletter` |

---

## Groups

```js
const meta = await sock.groupMetadata(jid)
await sock.groupCreate('My Group', ['123@s.whatsapp.net', '456@s.whatsapp.net'])
await sock.groupUpdateSubject(jid, 'New Name')
await sock.groupUpdateDescription(jid, 'New Description')
await sock.groupParticipantsUpdate(jid, ['123@s.whatsapp.net'], 'promote')
await sock.groupInviteCode(jid)
await sock.groupRevokeInvite(jid)
await sock.groupAcceptInvite('INVITE_CODE')
await sock.groupToggleEphemeral(jid, 604800)
await sock.groupJoinApprovalMode(jid, true)
await sock.groupFetchAllParticipating()
```

## Communities

```js
const meta = await sock.communityMetadata(jid)
await sock.communityCreate('My Community', 'Description')
await sock.communityCreateGroup('Child Group', ['123@s.whatsapp.net'], jid)
await sock.communityLinkGroup(groupJid, jid)
await sock.communityFetchLinkedGroups(jid)
await sock.communityFetchAllParticipating()
```

## Newsletter / channels

```js
await sock.newsletterCreate('My Channel', 'Description')
await sock.newsletterUpdate(jid, { name: 'New Name' })
await sock.newsletterFollow(jid)
await sock.newsletterUnfollow(jid)
await sock.newsletterFetchMessages(jid, { limit: 10 })
await sock.newsletterReactMessage(jid, messageId, '\u{1F44D}')
```

## Business

```js
const profile = await sock.getBusinessProfile(jid)
const catalog = await sock.getCatalog(jid)
await sock.productCreate(productNode)
await sock.getOrderDetails(jid, orderId)
```

## Privacy

```js
const settings = await sock.fetchPrivacySettings()
await sock.updateLastSeenPrivacy('all')
await sock.updateOnlinePrivacy('contacts')
await sock.updateProfilePicturePrivacy('all')
await sock.updateStatusPrivacy('contacts')
await sock.updateReadReceiptsPrivacy(true)
await sock.updateGroupsAddPrivacy('all')
await sock.updateDefaultDisappearingMode(604800)

const blocklist = await sock.fetchBlocklist()
await sock.updateBlockStatus(jid, true)
```

## Chats

```js
await sock.chatModify({ archive: true, lastMessages: [lastMsg] }, jid)
await sock.chatModify({ mute: 8 * 60 * 60 * 1000 }, jid)
await sock.chatModify({ markRead: false, lastMessages: [lastMsg] }, jid)
await sock.chatModify({ delete: true, lastMessages: [{ key: lastMsg.key, messageTimestamp: lastMsg.messageTimestamp }] }, jid)
await sock.chatModify({ star: { messages: [{ id: 'MSG_ID', fromMe: true }], star: true } }, jid)
await sock.star(jid, messageId, true)
await sock.addOrEditContact({ name: 'New', phone: '123@s.whatsapp.net' })
```

## User queries

```js
const [result] = await sock.onWhatsApp('1234567890')
if (result.exists) console.log('found:', result.jid)

const history = await sock.fetchMessageHistory(50, oldestMsg.key, oldestMsg.messageTimestamp)
const status = await sock.fetchStatus(jid)
const ppUrl = await sock.profilePictureUrl(jid)
const presence = await sock.fetchPresence(jid)
```

---

## Error handling

```js
const { DisconnectReason } = require('@fidzzcodex/bexx')

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
 if (connection === 'close') {
 const reason = lastDisconnect?.error?.output?.statusCode
 if (reason === DisconnectReason.loggedOut) {
 console.log('logged out, re-auth required')
 }
 }
})
```

---

## Disclaimer

This project is not affiliated, associated, authorized, or endorsed by WhatsApp or any of its subsidiaries. "WhatsApp" and related marks are registered trademarks of their respective owners.

Use in compliance with WhatsApp Terms of Service. Do not spam. The maintainers do not condone bulk or automated messaging usage.

---

## License

MIT
