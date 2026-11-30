"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const index_js_1 = require("../../WAProto/index.cjs");
const WABinary_1 = require("../WABinary");
const Defaults_1 = require("../Defaults");
const metaai_1 = require("../Utils/bot-capabilities");
const native_flow_1 = require("../Utils/native-flow");
const bot_signature_1 = require("../Utils/bot-signature");
const WAProto = index_js_1.proto;
class AIRichError extends Error {
 constructor(message, code) {
 super(message);
 this.code = code;
 this.name = 'AIRichError';
 }
}
class ItemNotFoundError extends AIRichError {
 constructor(id) {
 super(`No item with id "${id}" found`, 'ITEM_NOT_FOUND');
 this.name = 'ItemNotFoundError';
 }
}
class DuplicateIdError extends AIRichError {
 constructor(id) {
 super(`Duplicate id "${id}"`, 'DUPLICATE_ID');
 this.name = 'DuplicateIdError';
 }
}
class ContentValidationError extends AIRichError {
 constructor(message) {
 super(message, 'CONTENT_VALIDATION');
 this.name = 'ContentValidationError';
 }
}
class Toolkit {
 static resolveMedia(client, media, type = 'image', opts = {}) {
 if (Buffer.isBuffer(media))
 return media;
 if (typeof media === 'string') {
 if (media.startsWith('data:'))
 return Buffer.from(media.split(',')[1], 'base64');
 if (opts.resolveUrl && /^https?:/.test(media))
 return media;
 return media;
 }
 if (media?.url)
 return media.url;
 return undefined;
 }
 static fetchBuffer(url) {
 return fetch(url).then((r) => r.arrayBuffer()).then((ab) => Buffer.from(ab));
 }
}
class BaseBuilder {
 constructor(client) {
 if (!client)
 throw new Error('Socket client is required');
 this.client = client;
 this.utils = client;
 this._nodes = [];
 this._ids = new Set();
 this._context = {};
 }
 _resolveNodeIndex(target) {
 if (typeof target === 'number') {
 if (target < 0 || target >= this._nodes.length)
 throw new ItemNotFoundError(String(target));
 return target;
 }
 if (typeof target === 'string') {
 const idx = this._nodes.findIndex((n) => n.id === target);
 if (idx === -1)
 throw new ItemNotFoundError(target);
 return idx;
 }
 return this._nodes.length - 1;
 }
 _unregisterId(id) {
 this._ids.delete(id);
 }
 _registerId(id) {
 if (!id)
 return;
 if (this._ids.has(id))
 throw new DuplicateIdError(id);
 this._ids.add(id);
 }
 _addContent(section, submessages, options = {}) {
 if (options.id)
 this._registerId(options.id);
 if (Array.isArray(submessages)) {
 this._nodes.push({ section, submessage: null, id: options.id });
 this._nodes.push({ section: null, submessage: submessages, id: options.id });
 }
 else {
 this._nodes.push({ section, submessage: submessages, id: options.id });
 }
 if (options.insertAt != null) {
 const node = this._nodes.pop();
 this._nodes.splice(options.insertAt, 0, node);
 }
 return this;
 }
 newLayout = (layoutType, primitive) => {
 const section = {
 id: this._context.id,
 layout_type: layoutType,
 view_model: { primitive },
 ...(primitive.__typename ? { __typename: 'GenAISingleLayoutViewModel' } : {})
 };
 return section;
 };
 addText = (text, opts = {}) => {
 if (typeof text !== 'string' && !Array.isArray(text))
 throw new ContentValidationError('text must be a string or array of strings');
 const items = Array.isArray(text) ? text : [text];
 const submessages = items.map((t) => ({
 messageType: 0,
 messageText: t
 }));
 const section = this.newLayout('Single', {
 text: items[0] || '',
 inline_entities: [],
 __typename: 'GenAIMarkdownTextUXPrimitive'
 });
 return this._addContent(section, submessages, opts);
 };
 addTable = (title, headers, rows, opts = {}) => {
 const section = this.newLayout('Single', {
 title,
 rows: [{ items: headers, isHeading: true }, ...rows.map((r) => ({ items: Array.isArray(r) ? r.map(String) : [String(r)] }))],
 __typename: 'GenAITablePrimitive'
 });
 const submessages = [{
 messageType: 3,
 tableMetadata: {
 title,
 rows: [{ items: headers, isHeading: true }, ...rows.map((r) => ({ items: Array.isArray(r) ? r.map(String) : [String(r)] }))]
 }
 }];
 return this._addContent(section, submessages, opts);
 };
 addCode = (code, language = 'javascript', opts = {}) => {
 const { tokenizeCode } = require('../Utils/rich-message-utils');
 const codeBlocks = tokenizeCode(code, language);
 const section = this.newLayout('Single', {
 language,
 code_blocks: codeBlocks.map((b) => ({
 content: b.codeContent,
 type: ['DEFAULT', 'COMMENT', 'STRING', 'KEYWORD', 'METHOD', 'DEFAULT', 'NUMBER'][b.highlightType] || 'DEFAULT'
 })),
 __typename: 'GenAICodeUXPrimitive'
 });
 const submessages = [{
 messageType: 1,
 codeMetadata: { codeLanguage: language, codeBlocks }
 }];
 return this._addContent(section, submessages, opts);
 };
 addImage = (imageUrl, opts = {}) => {
 const { width, height, status = 'READY', update_text } = opts;
 const url = Toolkit.resolveMedia(this.client, imageUrl, 'image');
 const section = this.newLayout('Single', {
 media: { url, mime_type: 'image/png', width, height },
 imagine_type: 'IMAGINE',
 status: { status, update_text },
 __typename: 'GenAIImaginePrimitive'
 });
 const submessages = [{
 messageType: 5,
 gridImageMetadata: {
 gridImageUrl: { imagePreviewUrl: url },
 imageUrls: [{ imagePreviewUrl: url }]
 }
 }];
 return this._addContent(section, submessages, opts);
 };
 addVideo = (videoUrl, opts = {}) => {
 const { status = 'READY', estimatedTime } = opts;
 const url = Toolkit.resolveMedia(this.client, videoUrl, 'video');
 const section = this.newLayout('Single', {
 media: { url, mime_type: 'video/mp4' },
 imagine_type: 'ANIMATE',
 status: { status, update_text: estimatedTime ? `~${Math.round(estimatedTime / 1000)}s` : undefined },
 __typename: 'GenAIImaginePrimitive'
 });
 const submessages = [{ messageType: 1 }];
 return this._addContent(section, submessages, opts);
 };
 addMap = (points, opts = {}) => {
 const { staticMapUrl, motivation } = opts;
 const section = this.newLayout('Single', {
 map_query_status: 'FETCHED',
 ...(staticMapUrl ? {
 static_map: {
 default_url: staticMapUrl,
 dark_theme_url: staticMapUrl,
 __typename: 'GenAIMapItemStaticMap'
 }
 } : {}),
 ...(motivation ? { motivation } : {}),
 items: points.map((point) => ({
 id: String(point.id ?? point.annotationNumber),
 name: point.title ?? point.name ?? '',
 description: point.body ?? point.description ?? '',
 image_url: point.imageUrl ?? '',
 item_type: point.itemType ?? 'PLACE',
 address: {
 latitude: point.latitude,
 longitude: point.longitude,
 ...(point.address ? { street_address: point.address } : {})
 },
 __typename: 'GenAIPlaceDetailsItem'
 })),
 __typename: 'GenAIMapPrimitive'
 });
 const submessages = [{ messageType: 9 }];
 return this._addContent(section, submessages, opts);
 };
 addSource = (sources = [], opts = {}) => {
 if (!Array.isArray(sources))
 throw new TypeError('Sources must be an array');
 const normalizedSources = sources.map((source) => {
 if (Array.isArray(source)) {
 const [icon, url, title, subtitle] = source;
 return { icon, url, title, subtitle };
 }
 return {
 icon: source.favicon ?? source.icon ?? '',
 url: source.url ?? '',
 title: source.title ?? '',
 subtitle: source.subtitle ?? ''
 };
 });
 const sourceItems = normalizedSources.map(({ icon, url, title, subtitle }) => ({
 source_type: 'THIRD_PARTY',
 source_display_name: title,
 source_subtitle: subtitle,
 source_url: url,
 favicon: {
 url: Toolkit.resolveMedia(this.client, icon, 'image'),
 mime_type: 'image/jpeg',
 width: 16,
 height: 16
 }
 }));
 const section = this.newLayout('Single', {
 sources: sourceItems,
 __typename: 'GenAISearchResultPrimitive'
 });
 const submessages = [{ messageType: 9, contentItemsMetadata: { contentType: 1 } }];
 return this._addContent(section, submessages, opts);
 };
 addLatex = (expressions, opts = {}) => {
 const section = this.newLayout('Single', {
 latex_expressions: expressions,
 __typename: 'GenAILatexPrimitive'
 });
 const submessages = [{ messageType: 4, latexMetadata: { expressions } }];
 return this._addContent(section, submessages, opts);
 };
 addThinking = (title, opts = {}) => {
 const section = this.newLayout('Single', {
 thinking_title: title,
 __typename: 'GenAICoreThinkingUXPrimitive'
 });
 const submessages = [{ messageType: 1 }];
 return this._addContent(section, submessages, opts);
 };
 addProgress = (steps, opts = {}) => {
 const section = this.newLayout('Single', {
 steps: steps.map((s) => ({
 statusTitle: s.title,
 status: s.status ?? 0
 })),
 __typename: 'GenAIProgressIndicatorPrimitive'
 });
 const submessages = [{ messageType: 1 }];
 return this._addContent(section, submessages, opts);
 };
 get sections() {
 return this._nodes.filter((n) => n.section !== null).map((n) => n.section);
 }
 get items() {
 return this._nodes.flatMap((n) => {
 const vm = n.section?.view_model;
 if (Array.isArray(vm?.primitives))
 return vm.primitives;
 if (vm?.primitive)
 return [vm.primitive];
 return [];
 });
 }
 get submessages() {
 return this._nodes.filter((n) => n.submessage !== null && Array.isArray(n.submessage)).flatMap((n) => n.submessage);
 }
 async send(jid, options = {}) {
 const { bypassDownload = true, forwarded = true, notification = false, messageId, additionalNodes = [] } = options;
 const sections = this.sections;
 if (!sections.length)
 throw new ContentValidationError('At least one section is required');
 const unifiedData = new TextEncoder().encode(JSON.stringify({
 response_id: (0, crypto_1.randomUUID)(),
 sections: sections.map((s) => ({
 view_model: s.view_model,
 __typename: s.__typename || 'GenAISingleLayoutViewModel'
 }))
 }));
 const capabilities = [bot_capabilities_type_1.PROGRESS_INDICATOR];
 const msg = await this.utils.generateWAMessageFromContent(jid, {
 messageContextInfo: {
 botMetadata: {
 capabilityMetadata: { capabilities },
 botRenderingConfigMetadata: Defaults_1.BOT_RENDERING_CONFIG_METADATA
 }
 },
 botForwardedMessage: {
 message: {
 richResponseMessage: {
 messageType: WAProto.AIRichResponseMessageType?.AI_RICH_RESPONSE_TYPE_STANDARD ?? 0,
 unifiedResponse: { data: unifiedData },
 submessages: this.submessages,
 contextInfo: {
 isForwarded: forwarded,
 forwardingScore: 1,
 forwardedAiBotMessageInfo: { botJid: '867051314767696@bot' },
 forwardOrigin: 4
 }
 }
 }
 }
 },
 { userJid: this.client.authState?.creds?.me?.id, quoted: options.quoted });
 await this.client.relayMessage(jid, msg.message, {
 messageId: messageId || msg.key.id,
 additionalNodes
 });
 return msg;
 }
}
const bot_capabilities_type_1 = metaai_1.BotCapabilityType;
class Button extends BaseBuilder {
 addButton(label, opts = {}) {
 const { url, id, nativeFlow } = opts;
 const section = this.newLayout('Single', {
 __typename: 'GenAIButtonUXPrimitive'
 });
 const submessages = [{
 messageType: 1,
 buttonMetadata: {
 label,
 ...(url ? { url } : {}),
 ...(id ? { id } : {}),
 ...(nativeFlow ? { nativeFlowName: nativeFlow } : {})
 }
 }];
 return this._addContent(section, submessages, opts);
 }
}
class ButtonV2 extends BaseBuilder {
 addRow(labels, opts = {}) {
 const section = this.newLayout('HScroll', {
 buttons: labels.map((label) => ({
 text: label,
 __typename: 'GenAIButtonUXPrimitive'
 })),
 __typename: 'GenAIButtonsGridPrimitive'
 });
 const submessages = [{ messageType: 1 }];
 return this._addContent(section, submessages, opts);
 }
}
class Carousel extends BaseBuilder {
 addCard(opts = {}) {
 const { imageUrl, bodyText, footerText, buttons, title, subtitle } = opts;
 const section = {
 id: opts.id,
 layout_type: 'CarouselCard',
 view_model: {
 primitive: {
 title,
 subtitle,
 media: imageUrl ? { url: Toolkit.resolveMedia(this.client, imageUrl, 'image'), mime_type: 'image/png' } : undefined,
 buttons: (buttons || []).map((b) => ({ text: b.text || b.label, url: b.url, id: b.id })),
 __typename: 'GenAICarouselCardPrimitive'
 },
 __typename: 'GenAISingleLayoutViewModel'
 },
 footer_text: footerText,
 body_text: bodyText
 };
 this._registerId(opts.id);
 this._nodes.push({ section, submessage: null, id: opts.id });
 return this;
 }
}
class AIRich extends BaseBuilder {
 constructor(client) {
 super(client);
 this.utils = client;
 }
 async sendEdit(jid, id, options = {}) {
 const { msg, messageId, additionalNodes = [] } = options;
 const editMsg = await this.utils.generateWAMessageFromContent(jid, {
 edit: {
 key: { remoteJid: jid, fromMe: true, id },
 message: msg
 }
 }, { userJid: this.client.authState?.creds?.me?.id });
 await this.client.relayMessage(jid, editMsg.message, {
 messageId: messageId || editMsg.key.id,
 additionalNodes
 });
 return editMsg;
 }
}
class ORich extends AIRich {
}
const VERSION = '1.0.0';
const MessageBuilder = {
 VERSION,
 Button,
 ButtonV2,
 Carousel,
 AIRich,
 ORich,
 Toolkit,
 AIRichError,
 ItemNotFoundError,
 DuplicateIdError,
 InvalidTargetError: class extends AIRichError {
 constructor(id) {
 super(`Invalid target "${id}"`, 'INVALID_TARGET');
 this.name = 'InvalidTargetError';
 }
 },
 ContentValidationError
};
exports.VERSION = VERSION;
exports.Button = Button;
exports.ButtonV2 = ButtonV2;
exports.Carousel = Carousel;
exports.AIRich = AIRich;
exports.ORich = ORich;
exports.Toolkit = Toolkit;
exports.AIRichError = AIRichError;
exports.ItemNotFoundError = ItemNotFoundError;
exports.DuplicateIdError = DuplicateIdError;
exports.ContentValidationError = ContentValidationError;
exports.MessageBuilder = MessageBuilder;
exports.MB = MessageBuilder;
