// bexx public API — type surface for the bexx extension layer.
//
// bexx is a Baileys fork: every native Baileys API (sendMessage, ev, ws, ...)
// is inherited and re-exported unchanged, so we do NOT retype the whole Baileys
// surface here. We type the bexx-specific engines that bexx attaches to the
// socket plus the top-level factory, and fall back to `any` for the rest.
//
// Install consumers: `import * as bexx from "bexx"` or `require("bexx")`.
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

 // ---- Rich / GenAI message builders (sock.rich) ----
export type RichMediaSource = Buffer | Uint8Array | NodeJS.ReadableStream | string;
export interface RichAction {
label?: string;
url?: string;
type?: string;
cta_text?: string;
cta_type?: string;
cta_url?: string;
}
export interface RichProduct {
title: string;
brand?: string;
price?: string;
sale_price?: string;
product_url?: string;
image?: string;
}
export interface RichCardSpec {
text?: string;
title?: string;
response_id?: string;
tip?: string;
inline_entities?: unknown[];
code?: string | { language?: string; code: string };
table?: { title?: string; rows: unknown[][] };
html?: string;
image?: string;
images?: string[];
imageV2?: string | { url: string; mime?: string; preview?: string; full?: string };
hscroll?: unknown[];
video?: string;
product?: RichProduct;
products?: RichProduct[];
post?: unknown[];
reels?: unknown[];
sources?: unknown[];
suggestions?: string[];
buttons?: RichAction[];
footer?: string | RichAction[] | Record<string, unknown>;
footerActionV2?: RichAction[];
// NEW primitives (bexx 0.6.1+)
quickReplies?: Array<{ label: string; value: string; __typename?: string }>;
progress?: { label?: string; value: number; indeterminate?: boolean; __typename?: string };
toast?: { message: string; type?: "info" | "success" | "warning" | "error"; durationMs?: number; __typename?: string };
steps?: { steps: Array<{ label: string; status?: string }>; currentIndex: number; __typename?: string };
timeline?: { events: Array<{ time?: string; label?: string; description?: string; icon?: string }>; __typename?: string };
quote?: { text: string; author?: string; source?: string; url?: string; __typename?: string };
accordion?: { sections: Array<{ title?: string; body?: string; open?: boolean }>; __typename?: string };
}
export interface BexxRichEngine {
text(value: string, opts?: { title?: string; tip?: string; inline_entities?: unknown[] }): RichCardSpec;
code(body: string, opts?: { language?: string; title?: string; tip?: string }): RichCardSpec;
image(url: string, opts?: { title?: string; tip?: string }): RichCardSpec;
gallery(urls: string[], opts?: { title?: string; tip?: string }): RichCardSpec;
table(headers: unknown[], rows: unknown[][], opts?: { title?: string; tip?: string }): RichCardSpec;
product(p: RichProduct, opts?: { title?: string; tip?: string }): RichCardSpec;
products(items: RichProduct[], opts?: { title?: string; tip?: string }): RichCardSpec;
buttons(items: RichAction[], opts?: { title?: string; tip?: string }): RichCardSpec;
latex(items: Array<{ expression: string; url?: string; width?: number; height?: number; font_height?: number; image_top_padding?: number }>, opts?: { title?: string; tip?: string }): RichCardSpec;
map(spec: { center?: { lat: number; lon: number } | string; annotations?: Array<{ latitude: number; longitude: number; title?: string; body?: string; annotationNumber?: number }>; latDelta?: number; lonDelta?: number; showInfoList?: boolean; centerZoomLevel?: number }, opts?: { title?: string; tip?: string }): RichCardSpec;
dynamic(spec: { url: string; type?: "IMAGE" | "GIF"; loopCount?: number }, opts?: { title?: string; tip?: string }): RichCardSpec;
inlineImage(spec: { url: string; text?: string; mime_type?: string }, opts?: { title?: string; tip?: string }): RichCardSpec;
search(items: Array<{ title: string; url: string; favicon?: string; image?: string; mime_type?: string }>, opts?: { title?: string; tip?: string }): RichCardSpec;
suggestions(items: string[], opts?: { title?: string; tip?: string }): RichCardSpec;
sources(items: unknown[], opts?: { title?: string; tip?: string }): RichCardSpec;
video(url: string, opts?: { title?: string; tip?: string }): RichCardSpec;
post(items: unknown[], opts?: { title?: string; tip?: string }): RichCardSpec;
reels(items: unknown[], opts?: { title?: string; tip?: string }): RichCardSpec;
html(payload: string, opts?: { title?: string; tip?: string }): RichCardSpec;
imageV2(url: string | { url: string; mime?: string; preview?: string; full?: string }, opts?: { title?: string; tip?: string }): RichCardSpec;
tip(value: string): RichCardSpec;
carousel(cards: Array<{ title?: string; header?: string; sections?: unknown[]; buttons?: Array<{ label?: string; state?: string; kind?: string }>; body_typename?: string }>, opts?: { title?: string }): RichCardSpec;
// NEW primitives (bexx 0.6.1+)
quickReplies(items: Array<string | { label?: string; value?: string; text?: string; id?: string }>, opts?: { title?: string; tip?: string }): RichCardSpec;
progress(spec: number | { value: number; label?: string; indeterminate?: boolean }, opts?: { title?: string; tip?: string }): RichCardSpec;
toast(spec: string | { message: string; type?: "info" | "success" | "warning" | "error"; durationMs?: number }, opts?: { title?: string }): RichCardSpec;
steps(spec: Array<string | { label?: string; name?: string; status?: string }> | { steps: Array<string | { label?: string; status?: string }>; currentIndex?: number }, opts?: { title?: string; tip?: string }): RichCardSpec;
timeline(spec: Array<{ time?: string; label?: string; title?: string; description?: string; icon?: string }> | { events: Array<{ time?: string; label?: string; description?: string; icon?: string }> }, opts?: { title?: string; tip?: string }): RichCardSpec;
quote(spec: string | { text: string; author?: string; source?: string; url?: string }, opts?: { title?: string; tip?: string }): RichCardSpec;
accordion(spec: Array<{ title?: string; header?: string; body?: string; text?: string; open?: boolean }> | { sections: Array<{ title?: string; body?: string; open?: boolean }> }, opts?: { title?: string; tip?: string }): RichCardSpec;
card(spec: RichCardSpec): RichCardSpec;
build(richMsg: RichCardSpec): Promise<{ messageContextInfo: Record<string, unknown>; botForwardedMessage: { message: Record<string, unknown> } }>;
send(sock: BexxSocket, jid: string, richMsg: RichCardSpec): Promise<{ key: { id: string } }>;
presets: {
hello(): RichCardSpec;
code(body: string, lang?: string): RichCardSpec;
product(p: RichProduct): RichCardSpec;
gallery(urls: string[], title?: string): RichCardSpec;
shop(items: RichProduct[], title?: string): RichCardSpec;
features(cards: Array<{ title?: string; sections?: unknown[]; buttons?: Array<{ label?: string }> }>, title?: string): RichCardSpec;
map(lat: number, lon: number, annotations?: Array<number | string | { latitude: number; longitude: number; title?: string; body?: string }>, title?: string): RichCardSpec;
latex(exprs: Array<string | { expression: string; url?: string }>, title?: string): RichCardSpec;
search(results: Array<{ title: string; url: string; favicon?: string; image?: string }>, title?: string): RichCardSpec;
// NEW presets (bexx 0.6.1+)
quickReplies(items: Array<string | { label?: string; value?: string }>, title?: string): RichCardSpec;
progress(value: number, label?: string): RichCardSpec;
steps(labels: Array<string | { label?: string; status?: string }>, current?: number, title?: string): RichCardSpec;
timeline(events: Array<{ time?: string; label?: string; description?: string; icon?: string }>, title?: string): RichCardSpec;
};
}

// ---- Audio (sound) sticker engine (sock.audioSticker) ----
export interface AudioStickerSources {
sticker: RichMediaSource;
audio: RichMediaSource;
}
export interface AudioStickerResult {
ok: boolean;
size: number;
seconds: number | null;
key?: { id: string };
}
export interface BexxAudioStickerEngine {
send(
jid: string,
sources: AudioStickerSources,
options?: { seconds?: number; isAnimated?: boolean }
): Promise<AudioStickerResult>;
}

// ---- Message builder engine (sock.msg) ----
export interface BexxMessageBuilderEngine {
sendPoll(jid: string, name: string, options: Array<string | { text?: string; label?: string; locality?: string }>, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
react(key: { remoteJid?: string; id: string; fromMe?: boolean }, reaction?: string): Promise<{ key: { id: string } }>;
edit(key: { remoteJid?: string; id: string; fromMe?: boolean }, text: string): Promise<{ key: { id: string } }>;
sendContact(jid: string, name: string, number: string, opts?: { org?: string; note?: string }): Promise<{ key: { id: string } }>;
sendLocation(jid: string, lat: number, lon: number, label?: string, description?: string, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
sendOrder(jid: string, items: Array<{ productId?: string; price?: number; quantity?: number; img?: unknown; productName?: string }>, currency?: string, note?: string, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
sendPayment(jid: string, amount: number, currency?: string, note?: string, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
sendButtons(jid: string, text: string, buttons: Array<string | { text?: string; label?: string; id?: string; type?: number }>, opts?: { footer?: string }): Promise<{ key: { id: string } }>;
sendList(jid: string, title: string, sections: Array<{ title?: string; rows: Array<string | { rowId?: string; id?: string; title?: string; description?: string }> }>, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
sendMessageWithQuote(jid: string, content: Record<string, unknown>, quotedKey: { id: string; remoteJid?: string; fromMe?: boolean }, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
getGroupMembers(jid: string): Promise<Array<{ id: string; jid?: string; lid?: string; promotedTimestamp?: number }>>;
pinMessage(key: { id: string; remoteJid?: string; fromMe?: boolean }): Promise<{ key: { id: string } }>;
unpinMessage(key: { id: string; remoteJid?: string; fromMe?: boolean }): Promise<{ key: { id: string } }>;
readReceipt(jid: string, key: { id: string }, type?: string): Promise<void>;
generateVCard(name: string, number: string, opts?: { org?: string; note?: string }): string;

	// NEW builders (bexx 0.6.2+)
	/** Send a live location (WA LiveLocationMessage). */
	sendLiveLocation(jid: string, lat: number, lon: number, caption?: string, opts?: { accuracy?: number; duration?: number; jpegThumbnail?: unknown }): Promise<{ key: { id: string } }>;
	/** Send a group invite (WA GroupInviteMessage). */
	sendGroupInvite(jid: string, invite: { groupJid?: string; inviteCode: string; groupName?: string; expiration?: number; caption?: string; jpegThumbnail?: unknown }, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
	/** Comment on a message (WA CommentMessage). */
	sendComment(key: { id: string; remoteJid?: string; jid?: string; fromMe?: boolean }, content: string | { text: string; opts?: Record<string, unknown> }): Promise<{ key: { id: string } }>;
	/** Invite a newsletter admin (WA NewsletterAdminInviteMessage). */
	sendNewsletterAdminInvite(jid: string, invite: { newsletterJid: string; newsletterName?: string; caption?: string; expiration?: number }, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
	/** Invite a newsletter follower (WA NewsletterFollowerInviteMessage). */
	sendNewsletterFollowerInvite(jid: string, invite: { newsletterJid: string; newsletterName?: string; caption?: string }, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
	/** Send a question (WA QuestionMessage via FutureProofMessage wrapper). */
	sendQuestion(jid: string, text: string, opts?: { contextInfo?: Record<string, unknown> }): Promise<{ key: { id: string } }>;
}

// ---- View-Once engine (sock.viewOnce) ----
export interface BexxViewOnceReadResult {
ok: boolean;
mode?: "media" | "text" | "relay" | "thumbnail-fallback";
type?: string;
source?: string;
result?: { key: { id: string } };
error?: string;
hint?: string;
note?: string;
}
export interface BexxViewOnceEngine {
read(
quotedMessage: any,
options?: { mode?: "auto" | "media" | "text"; sock?: BexxSocket }
): Promise<BexxViewOnceReadResult>;
before(msg: any, extra?: { sock?: BexxSocket }): Promise<boolean>;
attach(): void;
metrics(): {
messageStore: number;
hashStore: number;
thumbStore: number;
recentList: number;
boundSockets: number;
};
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
 redact?: boolean;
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

 // ---- Stealth Guard (sock.stealth) ----
export declare const MODE_OFF: 0;
export declare const MODE_ON: 1;
export declare const MODE_WARN: 2;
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

// ---- the socket returned by makeWASocket: native Baileys surface + bexx engines ----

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
	protocol: BexxProtocolEngine;
	trace: BexxTraceEngine;
	hooks: BexxHooksEngine;
	diagnostics: BexxDiagnosticsEngine;
	regression: BexxRegressionEngine;
	compat: BexxCompatEngine;
	schema: BexxSchemaEngine;
	eventGraph: BexxEventGraph;
/** Native Baileys spam-flow report (also sock.reportBlockList, sock.updateBlockStatus exist). */
reportFlow(jid: string, options?: { type?: string; source?: string; subject?: string; isKnownChat?: boolean }): Promise<{ jid: string; type: string; reported: boolean; node: unknown }>
 // native Baileys surface (inherited; typed loosely on purpose)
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
 requestPairingCode(): Promise<string>;
 [k: string]: any;
}

 export interface BexxMakeWASocketOptions {
 auth?: any;
 logger?: any;
 printQRInTerminal?: boolean;
 media?: Record<string, unknown>;
 queue?: Record<string, unknown>;
 messages?: Record<string, unknown>;
 schedule?: Record<string, unknown>;
 stability?: Record<string, unknown>;
 inspector?: BexxInspectorOptions;
 doctor?: Record<string, unknown>;
viewOnce?: Record<string, unknown>;
stealth?: Record<string, unknown>;
 browser?: any;
 version?: any;
 [k: string]: unknown;
}

 // ---- Protocol Engine (sock.protocol) — #1 middleware, #3 diff, #13 utils, #14 guard, #31 filter, #17 error context ----
export interface BexxProtocolEngine {
	use(fn: (node: any, ctx: { traceId: string; direction: string; tag?: string; ts: number; rejected?: boolean; error?: string }) => any): BexxProtocolEngine;
	guard(rules: { requireTag?: boolean; maxTagLength?: number; maxDepth?: number; maxSize?: number; allowedTags?: string[]; forbiddenTags?: string[] }): BexxProtocolEngine;
	diff(oldNode: any, newNode: any): { added: string[]; removed: string[]; changed: Array<{ field: string; from?: unknown; to?: unknown }>; attrs: { added: Record<string, string>; removed: Record<string, string>; changed: Record<string, { from: string; to: string }> } };
	find(node: any, tag: string, depth?: number): any;
	findAll(node: any, tag: string, depth?: number): any[];
	getAttr(node: any, path: string): string | undefined;
	setAttr(node: any, key: string, value: string | number): any;
	removeChild(node: any, tag: string): number;
	clone(node: any): any;
	merge(base: any, overlay: any): any;
	normalize(node: any): any;
	depth(node: any): number;
	size(node: any): number;
	validate(node: any, rules?: Record<string, unknown>): { ok: boolean; issues: string[]; node: any };
	filterEvents(options: { allow?: string[]; deny?: string[]; jids?: string[]; tags?: string[] }): (event: string, data: any) => boolean;
	makeErrorContext(err: unknown, extra?: Record<string, unknown>): { code: string; message: string; traceId: string; retryable: boolean };
}

// ---- Trace Engine (sock.trace) — #4 trace, #7 timeline, #32 correlation, #22 profiler, #21 metrics ----
export interface BexxTraceEngine {
	start(operation: string, data?: Record<string, unknown>): string;
	span(name: string, data?: Record<string, unknown>): { name: string; startedAt: number; endedAt: number | null; status: string } | null;
	endSpan(span: any): void;
	end(status?: string, error?: unknown): void;
	fail(err: unknown): void;
	correlate(msgId: string): { msgId: string; events: any[] };
	timeline(filter?: { event?: string; jid?: string; msgId?: string; traceId?: string; error?: boolean; from?: number; to?: number; limit?: number }): any[];
	profile(operationName: string): { operation: string; totalMs: number; spans: Array<{ name: string; ms: number | null; status: string }> };
	metrics(): Record<string, number>;
}

// ---- Hooks Engine (sock.hooks) — #30 lifecycle, #18 retry, #17 error context, #33 crash ----
export interface BexxHooksEngine {
	on(event: string, fn: (ctx: Record<string, unknown>) => any | Promise<any>): () => void;
	emit(event: string, ctx?: Record<string, unknown>): Promise<{ aborted: boolean; ctx: Record<string, unknown> }>;
	wrapError(err: unknown, extra?: Record<string, unknown>): { code: string; name: string; message: string; retryable: boolean; traceId: string };
	retryPolicy<T>(operation: string, fn: () => Promise<T>, opts?: { maxAttempts?: number; baseMs?: number; maxMs?: number; retryable?: (err: unknown) => boolean }): Promise<T>;
	recordCrash(err: unknown, context?: Record<string, unknown>): void;
	getLastCrash(): { context: Record<string, unknown> | null; ts: number; crashCount: number };
}

// ---- Diagnostics Engine (sock.diagnostics) — #15 health, #16 snapshot, #28 capabilities, #34 report ----
export interface BexxDiagnosticsEngine {
	health(): { state: "READY" | "DEGRADED" | "RECOVERING" | "ERROR"; detail: string; uptimeMs: number; staleMs: number };
	snapshot(): Record<string, unknown>;
	capabilities(): Record<string, boolean>;
	report(): Record<string, unknown>;
}

// ---- Regression Engine (sock.regression) — #8/9/10/25/26 ----
export interface BexxRegressionEngine {
	record(name: string, data: unknown): string;
	replay(fixturePath: string): unknown;
	run(dir?: string): Promise<{ total: number; pass: number; changed: number; failed: number }>;
	mockSocket(overrides?: Record<string, unknown>): any;
	link(fromEvent: string, toEvent: string, data?: Record<string, unknown>): void;
	getGraph(): Array<{ from: string; to: string; ts: number; data: Record<string, unknown> }>;
	fixtureDir: string;
}

// ---- Compat Engine (sock.compat) — #11/12/29 ----
export interface BexxCompatEngine {
	send(jid: string, content: string | Record<string, unknown>, opts?: Record<string, unknown>): Promise<{ key: { id: string } }>;
	protocol: { query(node: Record<string, unknown>): any; raw(node: Record<string, unknown>, timeoutMs?: number): Promise<unknown>; sendNode(node: Record<string, unknown>): Promise<void> };
	pluginApi(): { socket: unknown; send: unknown; metrics: () => Record<string, unknown>; version: string };
}

// ---- Schema Engine (sock.schema) — #13/35 ----
export interface BexxSchemaEngine {
	observe(node: Record<string, unknown>): void;
	observeBatch(nodes: Array<Record<string, unknown>>): void;
	getSchema(tag: string): Record<string, unknown> | null;
	exportJSON(tag?: string): unknown;
	exportTypeScript(tag?: string): string;
	generateDocs(tag?: string): string;
	clear(): void;
}

// ---- EventGraph (sock.eventGraph) — #6 ----
export interface BexxEventGraph {
	link(fromEvent: string, toEvent: string, data?: Record<string, unknown>): void;
	chain(event: string, depth?: number): Array<{ from: string; to: string; ts: number; data: Record<string, unknown> }>;
	triggers(event: string, depth?: number): Array<{ from: string; to: string; ts: number; data: Record<string, unknown> }>;
	autoLink(events?: string[]): () => void;
	export(): { nodes: Array<{ id: string; label: string; count: number; lastTs: number }>; edges: Array<{ id: number; source: string; target: string; ts: number }> };
	clear(): void;
	nodeCount: number;
	edgeCount: number;
}

// ---- factories ----
 export function makeWASocket(options?: BexxMakeWASocketOptions): BexxSocket;
 export function makeSessionDoctor(sock: BexxSocket, options?: Record<string, unknown>): BexxSessionDoctor;
 export function makeProtocolInspector(sock: BexxSocket, options?: BexxInspectorOptions): BexxProtocolInspector;
 export function createBaileysTestHarness(options?: { latencyMs?: number; expectTimeoutMs?: number }): BexxTestHarness;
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
export function makeProtocolEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxProtocolEngine;
export function makeTraceEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxTraceEngine;
export function makeHooksEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxHooksEngine;
export function makeDiagnosticsEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxDiagnosticsEngine;
export function makeRegressionEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxRegressionEngine;
export function makeCompatEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxCompatEngine;
export function makeSchemaEngine(sock: BexxSocket, options?: Record<string, unknown>): BexxSchemaEngine;
export function makeEventGraph(sock: BexxSocket, options?: Record<string, unknown>): BexxEventGraph;

export class BaileysManager {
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
  lockFilePath?: string;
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

 // The default export of bexx is the module namespace itself (CJS).
 export default { makeWASocket, useMultiFileAuthState, makeVoipClient, makeBexxVoIP };
}
