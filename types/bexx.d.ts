// bexx public API — type surface for the bexx extension layer.
//
// bexx is a WhatsApp Web API: every native API (sendMessage, ev, ws, ...)
// is inherited and re-exported unchanged, so we do NOT retype the whole native
// surface here. We type the bexx-specific engines that bexx attaches to the
// socket plus the top-level factory, and fall back to `any` for the rest.
//
// Install consumers: `import * as bexx from "@fidzzcodex/bexx"` or `require("@fidzzcodex/bexx")`.
// Add this file via `types` in bexx's package.json.

declare module "bexx" {
 import type { EventEmitter } from "node:events";

 export type DisconnectReason = number;

 export interface WAMessage {
 key?: { id?: string; remoteJid?: string; fromMe?: boolean };
 [k: string]: unknown;
}
 export interface WAMessageContent {
 [k: string]: unknown;
}

// ---- engines attached to the socket (bexx-native, additive) ----

 export interface BexxQueue {
 send(jid: string, content: WAMessageContent | string, options?: {
 priority?: "high" | "normal" | "low";
 retries?: number;
 timeout?: number;
 msgId?: string;
 }): Promise<{ key: { id: string; remoteJid: string }; [k: string]: unknown }>;
 pause(): void;
 resume(): void;
 cancel(id?: string): void;
 metrics(): { pending: number; running: number; completed: number; failed: number; retried: number };
}

 export interface BexxMessageCache {
 get(id: string): WAMessage | undefined;
 has(id: string): boolean;
 isDuplicate(id: string): boolean;
 set(id: string, message: WAMessage): void;
 delete(id: string): void;
 clear(): void;
 metrics(): { size: number; limit: number; ttlMs: number; duplicates: number };
}

 export interface BexxMediaEngine {
 send(
 jid: string,
 source: Buffer | Uint8Array | NodeJS.ReadableStream | string,
 options?: { caption?: string; mimeType?: string; filename?: string; sticker?: boolean }
 ): Promise<{ key: { id: string }; [k: string]: unknown }>;
}

 export interface BexxScheduler {
 send(jid: string, content: WAMessageContent | string, options?: { at?: number | Date }): Promise<string>;
 list(): Array<{ id: string; jid: string; at: number; status: "pending" | "running" | "completed" | "failed" | "cancelled" }>;
 get(id: string): { id: string; jid: string; at: number; status: string } | undefined;
 cancel(id: string): boolean;
}

 export interface BexxStabilityEngine {
 health(): { up: boolean; lastError?: string; attempts?: number };
 stop(): void;
}

 export interface BexxInspectorOptions {
 direction?: "in" | "out" | "both";
 namespaces?: string[];
 tags?: string[];
 maxEvents?: number;
}
 export interface InspectorEventRecord {
 seq: number;
 id: string;
 direction: "in" | "out";
 timestamp: number;
 tag: string;
 namespace: string;
 attrs: Record<string, unknown>;
 size: number;
 duration: number;
 correlationId: string | null;
}
 export interface BexxProtocolInspector {
 enable(options?: BexxInspectorOptions): BexxProtocolInspector;
 disable(): BexxProtocolInspector;
 isEnabled(): boolean;
 clear(): BexxProtocolInspector;
 export(): InspectorEventRecord[];
 diff(prev?: unknown): Array<{ field: string; previous?: unknown; current?: unknown; status: "INFO" | "WARNING" | "BREAKING" }>;
 events(): InspectorEventRecord[];
 stop(): void;
 metrics(): { events: number; dropped: number; enabled: boolean; size: number };
}

 export type DoctorStatus = "HEALTHY" | "WARNING" | "RECOVERABLE" | "REAUTH_REQUIRED" | "CORRUPTED";
 export interface DoctorDiagnostic {
 status: DoctorStatus;
 code: string;
 checks: Array<{ label: string; ok: boolean; detail: string; missing?: string[] }>;
 summary: string;
}
 export interface DoctorRepairResult {
 repaired: boolean;
 status: DoctorStatus;
 code?: string;
 note?: string;
 actions?: string[];
}
 export interface BexxSessionDoctor {
 readonly status: Record<string, DoctorStatus>;
 check(): Promise<DoctorDiagnostic>;
 diagnose(): DoctorDiagnostic;
 repair(confirm?: boolean): Promise<DoctorRepairResult>;
 metrics(): { status: DoctorStatus; code: string };
}

 export interface BexxTestHarness {
 sock: any;
 fake: EventEmitter;
 emit(event: string, data: unknown): void;
 receive(event: string, data: unknown): void;
 record(): void;
 saveFixture(file: string): string;
 loadFixture(file: string): unknown[];
 replay(source: string | unknown[]): Promise<number>;
 expect(event: string, predicate?: (data: unknown) => boolean): Promise<boolean>;
 network: {
 disconnect(): void;
 reconnect(): void;
 latency(ms: number): void;
 };
 reset(): void;
}

 export interface BexxStealthGuard {
 MODE_OFF: 0;
 MODE_ON: 1;
 MODE_WARN: 2;
 attach(sock?: BexxSocket): BexxSocket;
 isAttached(sock: BexxSocket): boolean;
 setMode(chatJid: string, mode: 0 | 1 | 2): void;
 getMode(chatJid: string): number;
 getConfig(): Record<string, unknown>;
 inspect(msg: any, upsertType?: string): Promise<string>;
 stats(): {
   seen: number;
   handled: number;
   groupAuthors: number;
   pauses: number;
   notices: number;
   modes: number;
   cfg: Record<string, unknown>;
 };
 __reset(): void;
}

// ---- NEW engines from zapo-js / baileys ----

 export interface BexxCallingEngine {
 makeCall(jid: string, callType?: "audio" | "video"): Promise<{ callId: string; promise: Promise<any> }>;
 acceptCall(callId: string, callType?: "audio" | "video"): Promise<void>;
 rejectCall(callId: string): Promise<void>;
 endCall(callId: string): Promise<void>;
 getActiveCalls(): Array<{ callId: string; from: string; status: string }>;
}

 export interface BexxPresenceEngine {
 subscribePresence(jid: string): Promise<void>;
 unsubscribePresence(jid: string): Promise<void>;
 setPresence(jid: string, presence: "available" | "unavailable" | "composing" | "recording" | "paused"): Promise<void>;
 sendPresence(jid: string, presence: "available" | "unavailable" | "composing" | "recording" | "paused"): Promise<void>;
 getPresence(jid: string): { presence: string; timestamp: number } | undefined;
 getAllPresences(): Record<string, { presence: string; timestamp: number }>;
 isSubscribed(jid: string): boolean;
}

 export interface BexxChatModificationEngine {
 archiveChat(jid: string, archive?: boolean): Promise<void>;
 pinChat(jid: string, pin?: boolean): Promise<void>;
 muteChat(jid: string, mute?: boolean, duration?: number): Promise<void>;
 markChatRead(jid: string, read?: boolean): Promise<void>;
 deleteChat(jid): Promise<void>;
 clearChat(jid): Promise<void>;
 starMessage(key: { id: string; remoteJid?: string; fromMe?: boolean }, star?: boolean): Promise<void>;
 getChatModification(jid: string): Promise<any>;
}

 export interface BexxStickerPackEngine {
 createPack(name: string, author: string, stickers?: Array<{ media: Buffer; fileName?: string }>): Promise<{ id: string; name: string; author: string; stickers: Array<any> }>;
 addSticker(packId: string, sticker: { media: Buffer; fileName?: string }): Promise<any>;
 removeSticker(packId: string, stickerId: string): Promise<void>;
 publishPack(packId: string): Promise<{ success: boolean; packId: string }>;
 getPack(packId: string): any | undefined;
 getAllPacks(): Array<{ id: string; name: string; author: string; stickers: Array<any> }>;
 deletePack(packId: string): Promise<void>;
}

 export interface BexxPaymentEngine {
 sendPaymentRequest(jid: string, amount: number, currency?: string, note?: string, merchantId?: string): Promise<any>;
 sendPaymentResponse(jid: string, requestId: string, status: number, transactionId?: string): Promise<any>;
 getPaymentRequest(requestId: string): any | undefined;
 getAllPaymentRequests(): Array<any>;
 handlePaymentEvent(event: { requestId: string; status: number; transactionId?: string }): void;
}

 export interface BexxWAMEngine {
 record(metric: { type: string; [k: string]: unknown }): { id: string; timestamp: number; [k: string]: unknown };
 recordMessageSent(jid: string, messageType: string, size?: number, duration?: number): { id: string; timestamp: number; [k: string]: unknown };
 recordMessageReceived(jid: string, messageType: string, size?: number): { id: string; timestamp: number; [k: string]: unknown };
 recordConnectionEvent(event: string, duration?: number, success?: boolean, error?: Error): { id: string; timestamp: number; [k: string]: unknown };
 recordMediaUpload(mediaType: string, size?: number, duration?: number, success?: boolean): { id: string; timestamp: number; [k: string]: unknown };
 recordMediaDownload(mediaType: string, size?: number, duration?: number, success?: boolean): { id: string; timestamp: number; [k: string]: unknown };
 recordCallEvent(callType: string, event: string, duration?: number): { id: string; timestamp: number; [k: string]: unknown };
 getStats(): { total: number; byType: Record<string, number>; oldest?: number; newest?: number };
 getMetrics(filter?: { type?: string; since?: number; limit?: number }): Array<{ id: string; timestamp: number; [k: string]: unknown }>;
 clear(): void;
 flush(): Promise<void>;
}

 export interface BexxMediaPipelineEngine {
 downloadMedia(message: any, options?: any): Promise<Buffer>;
 uploadMedia(buffer: Buffer, mediaType: string, options?: any): Promise<{ mediaKey: Buffer; fileEncSha256: Buffer; fileSha256: Buffer; directPath: string; url: string; fileLength: number; mimetype: string }>;
 clearCache(): void;
 getCacheStats(): { entries: number; size: number; maxSize: number };
}

 export interface BexxFlatMethods {
 // Media
 mediaSend(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, options?: any): Promise<any>;
 mediaSendImage(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, caption?: string, options?: any): Promise<any>;
 mediaSendVideo(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, caption?: string, options?: any): Promise<any>;
 mediaSendAudio(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, options?: any): Promise<any>;
 mediaSendDocument(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, filename?: string, options?: any): Promise<any>;
 mediaSendSticker(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, options?: any): Promise<any>;

 // Audio Sticker
 audioStickerSend(jid: string, stickerBuffer: Buffer, audioBuffer: Buffer, options?: any): Promise<any>;

 // Rich Media
 richMediaSendSticker(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, options?: any): Promise<any>;
 richMediaSendVoice(jid: string, source: Buffer | Uint8Array | NodeJS.ReadableStream | string, options?: any): Promise<any>;
 richMediaSendContact(jid: string, contacts: Array<{ name: string; phone: string }>, options?: any): Promise<any>;
 richMediaSendLocation(jid: string, location: { lat: number; lon: number; label?: string; description?: string }, options?: any): Promise<any>;
 richMediaSendReaction(jid: string, key: { remoteJid: string; id: string; fromMe?: boolean }, reaction: string, options?: any): Promise<any>;
 richMediaSendPoll(jid: string, poll: any, options?: any): Promise<any>;
 richMediaSendAlbum(jid: string, items: Array<{ key: { id: string }; [k: string]: unknown }>, options?: any): Promise<any>;

 // Scheduler
 scheduleSend(jid: string, content: any, options?: { at?: number | Date }): Promise<string>;
 scheduleSendAt(jid: string, content: any, runAt: number, options?: any): Promise<string>;
 scheduleSendRecurring(jid: string, content: any, intervalMs: number, options?: any): Promise<void>;
 scheduleCancel(id: string): void;
 scheduleList(): Array<{ id: string; jid: string; at: number; status: string }>;

 // Conversation Flow
 flowStart(jid: string, flowName: string, initialData?: any): Promise<any>;
 flowNext(jid: string, answer?: any): Promise<any>;
 flowCancel(jid: string): Promise<void>;
 flowGetState(jid: string): Promise<any>;

 // Auto Reply
 autoReplyAddRule(rule: any): void;
 autoReplyRemoveRule(id: string): void;
 autoReplyListRules(): Array<any>;
 autoReplyClear(): void;

 // Calling (VoIP)
 callMake(jid: string, type?: "audio" | "video"): Promise<{ callId: string; promise: Promise<any> }>;
 callAccept(callId: string, type?: "audio" | "video"): Promise<void>;
 callReject(callId: string): Promise<void>;
 callEnd(callId: string): Promise<void>;
 callGetActive(): Array<{ callId: string; from: string; status: string }>;

 // Presence
 presenceSubscribe(jid: string): Promise<void>;
 presenceUnsubscribe(jid: string): Promise<void>;
 presenceSet(jid: string, presence: "available" | "unavailable" | "composing" | "recording" | "paused"): Promise<void>;
 presenceGet(jid: string): { presence: string; timestamp: number } | undefined;

 // Chat Modification
 chatArchive(jid: string, archive?: boolean): Promise<void>;
 chatPin(jid: string, pin?: boolean): Promise<void>;
 chatMute(jid: string, mute?: boolean, duration?: number): Promise<void>;
 chatMarkRead(jid: string, read?: boolean): Promise<void>;
 chatDelete(jid): Promise<void>;
 chatClear(jid): Promise<void>;
 chatStar(key: { id: string; remoteJid?: string; fromMe?: boolean }, star?: boolean): Promise<void>;

 // Sticker Pack
 stickerPackCreate(name: string, author: string, stickers?: Array<{ media: Buffer; fileName?: string }>): Promise<{ id: string; name: string; author: string; stickers: Array<any> }>;
 stickerPackAdd(packId: string, sticker: { media: Buffer; fileName?: string }): Promise<any>;
 stickerPackRemove(packId: string, stickerId: string): Promise<void>;
 stickerPackPublish(packId: string): Promise<{ success: boolean; packId: string }>;
 stickerPackGet(packId: string): any | undefined;
 stickerPackList(): Array<{ id: string; name: string; author: string; stickers: Array<any> }>;

 // Payment
 paymentRequest(jid: string, amount: number, currency?: string, note?: string, merchantId?: string): Promise<any>;
 paymentResponse(jid: string, requestId: string, status: number, transactionId?: string): Promise<any>;
 paymentGet(requestId: string): any | undefined;
 paymentList(): Array<any>;

 // WAM
 wamRecord(metric: any): { id: string; timestamp: number; [k: string]: unknown };
 wamGetStats(): { total: number; byType: Record<string, number>; oldest?: number; newest?: number };
 wamGetMetrics(filter?: { type?: string; since?: number; limit?: number }): Array<{ id: string; timestamp: number; [k: string]: unknown }>;
 wamFlush(): Promise<void>;

 // Media Pipeline
 mediaDownload(message: any, options?: any): Promise<Buffer>;
 mediaUpload(buffer: Buffer, mediaType: string, options?: any): Promise<any>;
 mediaCacheStats(): { entries: number; size: number; maxSize: number };
 mediaCacheClear(): void;
}

// ---- the socket returned by makeWASocket: native surface + bexx engines ----

 export interface BexxSocket extends EventEmitter {
 // bexx extension engines
 queue: BexxQueue;
 messages: BexxMessageCache;
 media: BexxMediaEngine;
 schedule: BexxScheduler;
 stability: BexxStabilityEngine;
 inspector: BexxProtocolInspector;
 doctor: BexxSessionDoctor;
rich: BexxRichEngine;
 audioSticker: BexxAudioStickerEngine;
 msg: BexxMessageBuilderEngine;
 viewOnce: BexxViewOnceEngine;
 stealth: BexxStealthGuard;
 diagnostics: BexxDiagnosticsEngine;
 trace: BexxTraceEngine;
 protocol: BexxProtocolEngine;
/** Native spam-flow report (also sock.reportBlockList, sock.updateBlockStatus exist). */
reportFlow(jid: string, options?: { type?: string; source?: string; subject?: string; isKnownChat?: boolean }): Promise<{ jid: string; type: string; reported: boolean; node: unknown }>
// native surface (inherited; typed loosely on purpose)
 ev: EventEmitter;
 ws: any;
 authState: any;
 user: any;
 sendMessage(jid: string, content: WAMessageContent, options?: Record<string, unknown>): Promise<{ key: { id: string; remoteJid?: string }; [k: string]: unknown }>;
 sendNode(node: any, ...rest: unknown[]): Promise<any>;
 query(node: any, timeoutMs?: number): Promise<any>;
 generateMessageTag(): string;
 logout(): Promise<void>;
 end(error?: Error): Promise<void>;
 requestPairingCode(phoneNumber: string, customPairingCode?: string): Promise<string>;
 pairingCodeRequest(phoneNumber: string, customPairingCode?: string): Promise<string>;
// NEW engines
 calling: BexxCallingEngine;
 presence: BexxPresenceEngine;
 chatModification: BexxChatModificationEngine;
 stickerPack: BexxStickerPackEngine;
 payment: BexxPaymentEngine;
 wam: BexxWAMEngine;
 mediaPipeline: BexxMediaPipelineEngine;
// FLAT convenience methods
 [k: string]: any;
 // flat methods: mediaSend, mediaSendImage, mediaSendVideo, etc.
 // flat methods: scheduleSend, scheduleSendAt, etc.
 // flat methods: flowStart, flowNext, etc.
 // flat methods: autoReplyAddRule, autoReplyRemoveRule, etc.
 // flat methods: callMake, callAccept, etc.
 // flat methods: presenceSubscribe, presenceUnsubscribe, etc.
 // flat methods: chatArchive, chatPin, etc.
 // flat methods: stickerPackCreate, stickerPackAdd, etc.
 // flat methods: paymentRequest, paymentResponse, etc.
 // flat methods: wamRecord, wamGetStats, etc.
 // flat methods: mediaDownload, mediaUpload, etc.
}

// ---- factories ----

 export function makeWASocket(options?: any): BexxSocket;
 export function makeSessionDoctor(sock: BexxSocket, options?: Record<string, unknown>): BexxSessionDoctor;
 export function makeProtocolInspector(sock: BexxSocket, options?: BexxInspectorOptions): BexxProtocolInspector;
 export function createTestHarness(options?: { latencyMs?: number; expectTimeoutMs?: number }): BexxTestHarness;
export function makeRichEngine(sock?: BexxSocket, options?: Record<string, unknown>): BexxRichEngine;
export function makeAudioStickerEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxAudioStickerEngine;
export function makeMessageBuilderEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxMessageBuilderEngine;
export function makeViewOnceEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxViewOnceEngine;
export function makeStealthGuard(sock: BexxSocket, options?: Record<string, unknown>): BexxStealthGuard;
export function makeMessageQueue(sock: BexxSocket, options?: Record<string, unknown>): BexxQueue;
export function makeMessageCache(options?: Record<string, unknown>): BexxMessageCache;
export function makeMediaEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxMediaEngine;
export function makeScheduler(sock: BexxSocket, options?: Record<string, unknown>): BexxScheduler;
export function makeStabilityEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxStabilityEngine;
export class SessionManager {
 constructor(makeSocket: Function, options?: Record<string, unknown>);
 create(sessionId: string, config?: Record<string, unknown>): Promise<BexxSocket>;
 get(sessionId: string): BexxSocket | undefined;
 state(sessionId: string): string | undefined;
 states(): Record<string, string>;
 stats(): Promise<Record<string, unknown>>;
 close(sessionId: string): Promise<void>;
 closeAll(): Promise<void>;
 has(sessionId: string): boolean;
 size(): number;
}
 export function makeVoipClient(sock: BexxSocket, config?: Record<string, unknown>): Promise<any>;
 export function makeBexxVoIP(sock: BexxSocket, config?: Record<string, unknown>): Promise<any>;
 export function useRoseDBAuthState(options?: {
 sessionId?: string;
 ownerId?: string;
 file?: string;
 encryptionKey?: string | Buffer;
 maxPreKeys?: number;
 autoPrune?: boolean;
 autoCompact?: boolean;
 compactThresholdBytes?: number;
 checkpointIntervalOps?: number;
 }): Promise<{
 state: {
   creds: Record<string, unknown>;
   keys: {
     get(type: string, id: string): Promise<unknown | null>;
     set(item: Record<string, unknown>): Promise<void>;
     delete(type: string, id: string): Promise<void>;
   };
 };
 saveCreds: () => Promise<void>;
 security: {
   close(): Promise<void>;
   stats(): Promise<{
     totalKeys: number;
     preKeys: number;
     sessions: number;
     senderKeys: number;
     appStateSyncKeys: number;
     fileBytes: number;
     locked: boolean;
     lockPath: string;
   }>;
   fingerprint(): string;
   backup(file?: string): Promise<string>;
   restore(file: string): Promise<{ restored: boolean }>;
   rotateKey(newKey: string | Buffer): Promise<{ rotated: boolean }>;
   prune(maxPreKeys?: number): Promise<{ prunedPreKeys: number; remainingPreKeys: number }>;
   compact(): Promise<{ compacted: boolean; oldSizeBytes: number; newSizeBytes: number }>;
   checkpoint(): Promise<void>;
   getLockStatus(): { locked: boolean; lockPath: string };
 };
}>;
 export function createCompactSessionStore(options?: Parameters<typeof useRoseDBAuthState>[0]): ReturnType<typeof useRoseDBAuthState>;
export function useMultiFileAuthState(folder: string): Promise<{ state: any; saveCreds: () => void }>;

// Competitor port exports
 export function createReportingInfoStore(): Record<string, unknown>;
 export function makeSpamReportSocket(sock: BexxSocket, config?: Record<string, unknown>): BexxSocket;
 export function makeUsernameSocket(config: Record<string, unknown>): BexxSocket;
 export function makeRegistrationSocket(config: Record<string, unknown>): BexxSocket;
 export function getBanDetails(appealToken: string): Promise<Record<string, unknown> | null>;
 export class hydra {
 constructor(utils: Record<string, unknown>, waUploadToServer: (...args: unknown[]) => Promise<unknown>, relayMessageFn: (...args: unknown[]) => Promise<unknown>, config: Record<string, unknown>, sock: BexxSocket);
 detectType(content: Record<string, unknown>): string | null;
 handle(content: Record<string, unknown>, jid: string, quoted?: WAMessage): Promise<WAMessage | null>;
 }
 export function shouldSendCsToken(jid: string): boolean;
 export function generateCsToken(args: { jid: string; nctSalt?: string; getLIDForPN: (jid: string) => Promise<string> }): Promise<string | undefined>;
 export function captureEventStream(ev: import("node:events").EventEmitter, filename: string): { stop(): void };
 export function tokenizeCode(code: string, language?: string): Array<{ highlightType: number; codeContent: string }>;
 export function toUnified(submessages: Array<Record<string, unknown>>, uuid?: string): Record<string, unknown>;
 export function generateTableContent(title: string, headers: string[], rows: Array<string[]>, quoted?: WAMessage, options?: Record<string, unknown>): WAMessageContent;
 export function generateCodeBlockContent(code: string, quoted?: WAMessage, options?: Record<string, unknown>): WAMessageContent;
 export function normalizeBotCapabilities(capabilities?: Array<string | number>): number[];
 export function buildBotRichResponse(args?: Record<string, unknown>): WAMessageContent;
 export function replayPlanning(sock: BexxSocket, jid: string, steps: Array<Record<string, unknown>>, finalContent: WAMessageContent, options?: Record<string, unknown>): Promise<WAMessage>;
 export function buildCompositingPlaceholder(args?: Record<string, unknown>): WAMessageContent;
 export function makeHumanizer(sock: BexxSocket, config?: Record<string, unknown> | boolean): BexxSocket;
 export function makeJidResolver(sock: BexxSocket, opts?: Record<string, unknown>): Record<string, unknown>;
 export class LRUMap {
 constructor(options?: { max?: number; ttl?: number });
 get(key: string): unknown;
 set(key: string, value: unknown, ttlMs?: number): LRUMap;
 has(key: string): boolean;
 delete(key: string): boolean;
 clear(): void;
 }
 export function makeStickerPack(stickers: Array<Record<string, unknown> | Buffer>, options?: Record<string, unknown>): WAMessageContent;
 export const SplitPaymentStatus: Readonly<Record<string, number>>;
 export const SPAM_FLOWS: Readonly<Record<string, string>>;
 export const REPORT_REASON_CODES: Readonly<Record<string, number>>;
 export const MessageBuilder: Record<string, unknown>;
 export const AIRich: new (client: unknown) => Record<string, unknown>;
 export const Button: new (client: unknown) => Record<string, unknown>;
 export const Carousel: new (client: unknown) => Record<string, unknown>;
 export const Toolkit: Record<string, unknown>;
 export const PRIVACY_MEX_IDS: Readonly<Record<string, string>>;
 export const USERNAME_QUERY_IDS: Readonly<Record<string, string>>;
 export const MOBILE_TOKEN: Buffer;
 export const MOBILE_REGISTRATION_ENDPOINT: string;
 export const MOBILE_USERAGENT: string;
 export const GRAPHQL_ENDPOINT: string;

// The default export of bexx is the module namespace itself (CJS).
 export default { makeWASocket, useMultiFileAuthState, makeVoipClient, makeBexxVoIP };
}
