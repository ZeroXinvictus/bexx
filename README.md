# bexx

WhatsApp Web API for Node.js. Fork of `WhiskeySockets/Baileys` v7.0.0-rc14 with:

- **CommonJS + ESM dual package**
- Direct **WAProto** access (256 top-level messages, 40+ `Bot*`, 30+ `AI*`)
- **VoIP two-way** call relay (`BexxVoIPClient`)
- **17 engine modules** (queue, cache, media, scheduler, inspector, doctor, harness, rich, audio-sticker, view-once, stealth, stability, protocol, trace, diagnostics, message-builder)
- **Spam report**, **username**, **registration**, **hydra** message dispatch
- **OOP message builders** (AIRich, Carousel, Button, Toolkit)
- **Compact encrypted session store** (`useRoseDBAuthState`)

> Not affiliated with WhatsApp. Use in compliance with WhatsApp ToS.

```bash
npm install bexx
```

## Package structure

| Path | Contents |
|---|---|
| `bexx` | `makeWASocket` + all Utils / Types / Defaults / WABinary / WAM / WAUSync + VoIP + engines + builders |
| `bexx/WAProto` | Complete WA proto bundle (CJS + ESM) |
| `bexx/esm` | ESM entry point (re-exports from CJS) |

## Import

```js
// CommonJS
const {
  makeWASocket, proto,
  makeBexxVoIP, sendScheduledMessage, replyStatus
} = require('bexx')

// ESM
import bexx, { makeWASocket, proto } from 'bexx'

// WAProto only
const { proto } = require('bexx/WAProto')
```

---

## 1. Socket basics

```js
const { state } = await bexx.useMultiFileAuthState('auth')

const sock = makeWASocket({
  logger: pino({ level: 'silent' }),
  printQRInTerminal: false,
  auth: state
})

sock.ev.on('connection.update', ({ connection, lastDisconnect, isNewLogin }) => {
  if (isNewLogin) console.log('new pairing, socket restarted')
  if (connection === 'open') console.log('connected')
  if (connection === 'close') {
    const banned = (lastDisconnect?.error?.output?.statusCode ?? 0) === 408
    if (!banned) console.log('bexx.stability auto-reconnects')
  }
})

sock.ev.on('messages.upsert', ({ messages, type }) => {
  for (const m of messages) console.log('in:', m.key.remoteJid, m.message?.conversation)
})

await sock.sendMessage('628xxx@s.whatsapp.net', { text: 'hi' })
```

### Core socket methods

| Method | Description |
|---|---|
| `sock.ev` | `EventEmitter` — all WA events |
| `sock.ws` | Raw WebSocket (`sendRawMessage`, etc.) |
| `sock.authState` | `{ creds, keys }` — credentials and signal |
| `sock.signalRepository` | Signal repo (LID mapping, etc.) |
| `sock.user` | getter — bot JID |
| `sock.generateMessageTag()` | Unique message tag |
| `sock.query(node, timeoutMs?)` | Raw XMPP/USync query |
| `sock.waitForMessage(id, timeoutMs?)` | Wait for ack |
| `sock.sendNode(node)` / `sendRawMessage(buf)` / `sendWAMBuffer(buf)` | Send stanza |
| `sock.executeUSyncQuery(query)` | USync query |
| `sock.onWhatsApp(...pn)` / `onWhatsAppUsername(...un)` | Presence / username check |
| `sock.getUsernames(...jids)` | JID to username |
| `sock.requestPairingCode(pn, code?)` | Pairing code |
| `sock.logout(msg?)` / `sock.end(error?)` | Logout / close |
| `sock.uploadPreKeys(n?)` | Upload pre-keys |
| `sock.digestKeyBundle()` / `rotateSignedPreKey()` | Signal keys |
| `sock.waitForSocketOpen()` / `waitForConnectionUpdate(cb)` | Wait for connection |
| `sock.fetchAccountReachoutTimelock()` / `fetchNewChatMessageCap()` | Account limits |
| `sock.registerSocketEndHandler(cb)` / `onUnexpectedError(err, msg)` | Hooks |

---

## 2. Method groups

All methods below are **merged onto the socket object** (from `Socket/*` modules).

### 2.1 Chat, profile, privacy (`Socket/chats.js`)

| Method | Description |
|---|---|
| `sendMessage(jid, content, opts)` | Send any message |
| `relayMessage(jid, protoMsg, opts)` | Relay a pre-built `proto.Message` |
| `upsertMessage(jid, msg, fromMe)` | Force upsert to store |
| `fetchPrivacySettings()` / granular `update*Privacy(v)` | Privacy settings |
| `fetchBlocklist()` / `updateBlockStatus(jid, block)` | Blocklist |
| `fetchStatus(jid)` / `updateProfileStatus(status)` | Status |
| `updateProfileName(name)` / `updateProfilePicture(url)` / `removeProfilePicture()` | Profile |
| `profilePictureUrl(jid)` | PFP URL |
| `getUsername()` / `setUsername(u)` / `removeUsername()` / `checkUsernameAvailability(u)` | Username |
| `setUsernamePin(pin)` / `removeUsernamePin()` | Username PIN |
| `fetchDisappearingDuration(jid)` | Disappearing mode |
| `sendPresenceUpdate(presence, jid, to)` / `presenceSubscribe(jid)` | Presence |
| `createCallLink(jid, opts)` | Call link |
| `reportFlow(jid, opts)` | Spam / overflow report |
| `chatModify(jid, action)` | Archive / pin / mute |
| `addOrEditContact(c)` / `removeContact(jid)` | Contacts |
| `addLabel(...)` / `addChatLabel` / `addMessageLabel` / `removeChatLabel` / `removeMessageLabel` | Labels |
| `star(jid, msgId, star)` | Star message |
| `addOrEditQuickReply(text)` / `removeQuickReply(text)` | Quick replies |
| `cleanDirtyBits(type, ts?)` / `resyncAppState(collections, isInitial?)` | App-state sync |
| `getBotListV2()` | Bot list |

### 2.2 Groups (`Socket/groups.js`)

| Method | Description |
|---|---|
| `groupMetadata(jid)` | Group metadata |
| `groupCreate(subject, participants)` | Create group |
| `groupLeave(jid)` / `groupInviteCode(jid)` / `groupRevokeInvite(jid)` | Manage |
| `groupUpdateSubject(jid, s)` / `groupUpdateDescription(jid, d)` | Edit |
| `groupParticipantsUpdate(jid, participants, action)` | Add / remove / promote / demote |
| `groupRequestParticipantsList(jid)` / `groupRequestParticipantsUpdate(jid, parts, action)` | Approval |
| `groupAcceptInvite(code)` / `groupAcceptInviteV4(jid, code, hash)` / `groupGetInviteInfo(jid)` / `groupRevokeInviteV4(jid, hash)` | Invite v4 |
| `groupJoinApprovalMode(jid, mode)` / `groupMemberAddMode(jid, mode)` | Approval modes |
| `groupToggleEphemeral(jid, ms)` / `groupSettingUpdate(jid, key, value)` | Ephemeral & settings |
| `groupFetchAllParticipating()` | All bot groups |
| `groupInviteMessage(jid, code, opts)` | Invite content |

### 2.3 Communities (`Socket/communities.js`)

| Method | Description |
|---|---|
| `communityMetadata(jid)` / `communityCreate(subject, body)` / `communityLeave(jid)` | Basics |
| `communityCreateGroup(subject, participants, parentJid)` | Child group |
| `communityLinkGroup(groupJid, communityJid)` / `communityUnlinkGroup(groupJid)` | Link |
| `communityFetchLinkedGroups(communityJid)` | Linked groups |
| `communityParticipantsUpdate(jid, participants, action)` | Members |
| `communityRequestParticipantsList/Update` / `communityAcceptInvite(V4)` / `communityGetInviteInfo(jid)` | Approval & invite |
| `communityRevokeInvite(V4)` / `communityJoinApprovalMode` / `communityMemberAddMode` | Approval |
| `communityToggleEphemeral(jid, ms)` / `communitySettingUpdate(jid, key, v)` | Settings |
| `communityFetchAllParticipating()` | All bot communities |

### 2.4 Business / catalog (`Socket/business.js`)

| Method | Description |
|---|---|
| `getBusinessProfile(jid)` / `updateBussinesProfile(data)` | Business profile |
| `getCatalog(jid)` / `getCollections(jid)` | Catalog & collections |
| `productCreate(node)` / `productUpdate(jid, node)` / `productDelete(jid)` | Products |
| `getOrderDetails(jid, orderId)` | Order details |
| `updateCoverPhoto(photo)` / `removeCoverPhoto(id)` | Cover photo |

### 2.5 Newsletter / channel (`Socket/newsletter.js`)

| Method | Description |
|---|---|
| `newsletterCreate(name, desc?)` | Create channel |
| `newsletterUpdate(jid, updates)` | Update metadata |
| `newsletterUpdateName/Description/Picture/RemovePicture(jid, ...)` | Specific fields |
| `newsletterMetadata('jid'\|'invite', key)` | Fetch metadata |
| `newsletterFollow/Unfollow/Mute/Unmute(jid)` | Follow & notifications |
| `newsletterSubscribers(jid)` | Subscriber list |
| `newsletterFetchMessages(jid, opts)` / `newsletterReactMessage(jid, msgId, emoji)` | Messages & reactions |
| `newsletterDelete(jid)` / `newsletterChangeOwner(jid, newOwner)` / `newsletterDemote(jid)` / `newsletterAdminCount(jid)` | Ownership |

### 2.6 Receive (`Socket/messages-recv.js`)

| Method | Description |
|---|---|
| `downloadMediaMessage(msg)` | Download media |
| `getFullMessage(msg)` | Resolve all refs (reply, quoted, etc.) |
| `getMessage(msgId, opts)` | Fetch from store |

### 2.7 Spam report (`Socket/spam-report.js`)

| Method | Description |
|---|---|
| `reportSpam(jid, opts)` | Report user / group with message context |
| `reportContact(jid, messageKeys)` | Report contact |
| `reportGroup(jid, messageKeys)` | Report group + auto-leave |
| `reportUser(jid, reason)` | Report user with reason code |
| `reportMessage(jid, messageId, reason, participantJid?)` | Report specific message |
| `reportAndBlockUser(jid, reason, opts)` | Multi-attempt report |
| `getStoredReportingInfo(jid, max?)` | Stored reporting tags |
| `clearStoredReportingInfo(jid)` | Clear stored tags |

### 2.8 Username (`Socket/username.js`)

| Method | Description |
|---|---|
| `checkUsername(username, includeSuggestions?, sessionId?)` | Check availability |
| `setUsername(username, opts?)` | Set username |
| `checkAndSetUsername(username)` | Check then set |
| `deleteUsername()` | Delete username |
| `getMyUsername()` | Get current username |
| `getUsernameRecommendations(source?)` | Get suggestions |
| `setUsernamePin(pin)` | Set / remove PIN |
| `findUserByUsername(username, pin?)` | Find user by username |
| `fetchContactUsernames(...jids)` | Fetch contact usernames |
| `checkUsernameMulti(usernames)` | Batch check |

### 2.9 Registration (`Socket/registration.js`)

| Method | Description |
|---|---|
| `register(code)` | Complete mobile registration |
| `requestRegistrationCode(opts?)` | Request SMS / voice code |
| `getBanDetails(appealToken)` | Query BAN appeal status (GraphQL) |

### 2.10 Hydra dispatcher (`Socket/hydra.js`)

| Method | Description |
|---|---|
| `sock.hydra.detectType(content)` | Detect message type from content object |
| `sock.hydra.handle(content, jid, quoted?)` | Auto-dispatch to carousel / sticker-pack / payment / product handler |
| `sock.hydra.handleCarousel(content, jid, quoted?)` | Build & send carousel |
| `sock.hydra.handleStickerPack(stickerPack, jid, quoted?)` | Build & send sticker pack |
| `sock.hydra.handlePayment(content, quoted?)` | Build payment request proto |
| `sock.hydra.handleProduct(content, jid, quoted?)` | Build product card proto |
| `sock.hydra.handleStatusWhatsApp(content, jids?)` | Send status with mentions |

---

## 3. Events (`sock.ev.on`)

| Event | Payload |
|---|---|
| `connection.update` | `{ connection: 'open'\|'close'\|'connecting', lastDisconnect?, isNewLogin?, qr? }` |
| `pairing.success` | `{ method: 'code'\|'qr', me, registered }` |
| `creds.update` | `{ myAppStateKeyId, noiseKey, ... }` |
| `messages.upsert` | `{ messages, type: 'notify'\|'append'\|'history'\|'unknown' }` |
| `messages.update` | `{ updates, type }` |
| `messages.delete` | `{ deletes, type }` |
| `messages.reaction` | `{ reactions }` |
| `messages.retry` | Retry info |
| `chats.upsert` / `chats.update` / `chats.delete` | Chat changes |
| `groups.upsert` / `groups.update` | Groups |
| `contacts.upsert` / `contacts.update` | Contacts |
| `presence.update` | `{ presences }` |
| `call` | Call data |
| `newsletter` / `newsletter.reaction` / `newsletter.view` | Channel |
| `app.state` / `app-state-v1` | App-state sync |
| `keys` | Media keys |
| `protocol.message` / `protocol.action` | Protocol messages |

---

## 4. Sending messages

`sendMessage(jid, content)` accepts a `proto.Message` object or shorthand.

### 4.1 Shorthand `content` fields

| Field | Example |
|---|---|
| `text` | `{ text: 'hello' }` |
| `image` / `imageMessage` | `{ url, caption?, mentions?, jpegThumbnail? }` |
| `video` / `videoMessage` | `{ url, caption?, gifPlayback?, mentions? }` |
| `audio` / `audioMessage` | `{ url, ptt?, seconds? }` |
| `document` / `documentMessage` | `{ url, filename, caption?, mimetype? }` |
| `sticker` / `stickerMessage` | `{ url, exif? }` |
| `location` / `liveLocation` | `{ lat, lng, name? }` |
| `contact` / `contacts` | `{ contacts: [...] }` |
| `reaction` | `{ text, message }` |
| `poll` | `{ name, values, selectableCount? }` |
| `order` | `{ orders, currency, source: 'native_flow' }` |
| `product` | `{ product: {...} }` |
| `invite` | `{ code, groupJid? }` |
| `forward` | `{ message, ... }` |
| `template` / `buttons` / `list` / `carousel` | Object per schema |
| `status` | `sock.sendMessage('status@broadcast', {...})` |

### 4.2 OOP message builders

```js
const { AIRich, Carousel, Button } = require('bexx')

const rich = new AIRich(sock)
rich.addText('Here is your report:')
   .addTable('Results', ['Name', 'Score'], [['Alice', 95], ['Bob', 87]])
   .addCode('const x = 42', 'javascript')
await rich.send(jid)

const carousel = new Carousel(sock)
carousel.addCard({ imageUrl: 'https://...', bodyText: 'Card 1' })
       .addCard({ imageUrl: 'https://...', bodyText: 'Card 2' })
await carousel.send(jid)
```

### 4.3 Message composer helpers

```js
const { generateTableContent, generateCodeBlockContent, generateLatexContent } = require('bexx')

await sock.sendMessage(jid, generateTableContent('Q4 Results', ['Region', 'Revenue'], [['APAC', '$2.1M'], ['EMEA', '$1.8M']]))
await sock.sendMessage(jid, generateCodeBlockContent('console.log(1)', undefined, { language: 'python', title: 'Example' }))
```

---

## 5. Rich / GenAI messages

```js
const { buildBotRichResponse, normalizeBotCapabilities, replayPlanning } = require('bexx')

await sock.sendMessage(jid, buildBotRichResponse({
  text: 'Processing your request...',
  capabilities: ['PROGRESS_INDICATOR', 'AGENTIC_PLANNING']
}))

await replayPlanning(sock, jid, [
  { title: 'Searching', status: 0 },
  { title: 'Analyzing', status: 0 }
], { text: 'Done! Here is the result.' })
```

---

## 6. Engines

| Engine | Access | Description |
|---|---|---|
| Queue | `sock.queue` | Prioritized send queue with retries, dedup, backoff |
| Cache | `sock.cache` | LRU message dedup cache |
| Media | `sock.media` | Source + MIME detection, upload pipeline |
| Scheduler | `sock.schedule` | Scheduled sends, disk-persisted |
| Stability | `sock.stability` | Auto-reconnect + heartbeat + graceful degradation |
| Inspector | `sock.inspector` | Protocol capture with redaction |
| Doctor | `sock.doctor` | Session diagnostics (safe-refusal) |
| Harness | `createBaileysTestHarness()` | Record/replay + network simulation |
| Rich / GenAI | `sock.rich` | Builder + preset card rich messages |
| Audio Sticker | `sock.audioSticker` | WebP + audio "sound sticker" |
| View-Once | `sock.viewOnce` | Read & re-send view-once media |
| Stealth Guard | `sock.stealth` | Anti-detection: per-sender failure tracking, circuit breaker |
| Protocol | `sock.protocol` | Protocol node find / depth / clone / diff / guard |
| Trace | `sock.trace` | Auto-send / auto-receive / timeline / metrics |
| Diagnostics | `sock.diagnostics` | Snapshot / capabilities / report |

---

## 7. VoIP

```js
const { makeBexxVoIP } = require('bexx')

const voip = await makeBexxVoIP(sock)
await voip.acceptCall(callKey)
await voip.sendAudio(callKey, pcmBuffer)
await voip.hangup(callKey)
```

---

## 8. Session store

### Multi-file (default)

```js
const { state, saveCreds } = await bexx.useMultiFileAuthState('./auth')
const sock = bexx.makeWASocket({ auth: state, printQRInTerminal: false })
```

### Compact encrypted (`useRoseDBAuthState`)

```js
const { state, saveCreds, security } = await bexx.useRoseDBAuthState({
  sessionId: 'bot1',
  ownerId: 'me',
  file: './sessions/bot1.rdb',
  encryptionKey: 'my-passphrase',
  maxPreKeys: 100,
  autoCompact: true
})

const stats = await security.stats()
await security.backup('./backup.enc')
await security.rotateKey('new-passphrase')
await security.close()
```

Properties: single file, AES-256-GCM encrypted at rest, auto-prune pre-keys, auto-compact, process lock, atomic writes, zero external dependencies.

---

## 9. Utils

| Export | Description |
|---|---|
| `shouldSendCsToken(jid)` / `generateCsToken(args)` | Conditional send token per recipient |
| `decodeConsumerApplication(buffer)` | Decode newsletter / channel content proto |
| `captureEventStream(ev, filename)` / `readAndEmitEventStream(filename)` | Record & replay event stream |
| `tokenizeCode(code, lang)` / `toUnified(submessages)` | Code highlight + unified response builder |
| `makeHumanizer(sock, config)` | Anti-detection typing delay before `sendMessage` |
| `makeJidResolver(sock, opts)` | LID to PN resolver with LRU cache + inflight dedup |
| `LRUMap` | LRU map with optional TTL |
| `makeStickerPack(stickers, opts)` | Build sticker pack message |
| `makeStickerPack`, `SplitPaymentStatus`, `money()`, `parsePayment()` | Payment & sticker helpers |
| `SPAM_FLOWS`, `REPORT_REASON_CODES` | Report constants |
| `PRIVACY_MEX_IDS`, `USERNAME_QUERY_IDS` | Mex query ID constants |
| `MOBILE_TOKEN`, `MOBILE_REGISTRATION_ENDPOINT`, `GRAPHQL_ENDPOINT` | Registration / BAN constants |

---

## 10. Error handling

```js
sock.ev.on('connection.update', ({ lastDisconnect }) => {
  const reason = bexx.DisconnectReason[lastDisconnect?.error?.output?.statusCode]
  if (reason === 'loggedOut') {
    // handle re-auth
  }
})
```

---

## 11. License

- GitHub: https://github.com/ZeroXinvictus/bexx
- License: MIT
- Based on: `WhiskeySockets/Baileys` 7.0.0-rc14
