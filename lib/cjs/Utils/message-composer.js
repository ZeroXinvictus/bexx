"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("../../WAProto/index.cjs");
const generics_1 = require("./generics");
const rich_message_utils_1 = require("./rich-message-utils");
const RichSubMessageType = {
 AI_RICH_RESPONSE_TEXT: 0,
 AI_RICH_RESPONSE_CODE: 1,
 AI_RICH_RESPONSE_IMAGE: 2,
 AI_RICH_RESPONSE_TABLE: 3,
 AI_RICH_RESPONSE_LATEX: 4,
 AI_RICH_RESPONSE_GRID_IMAGE: 5
};
const buildRichContextInfo = (quoted, options = {}) => {
 const ctx = {
 forwardingScore: 1,
 isForwarded: true,
 forwardedAiBotMessageInfo: { botJid: options.botJid || '867051314767696@bot' },
 forwardOrigin: 4
 };
 if (options.mentions)
 ctx.mentionedJid = options.mentions;
 if (quoted?.key) {
 ctx.stanzaId = quoted.key.id;
 ctx.participant = quoted.key.participant || quoted.sender || quoted.key.remoteJid;
 ctx.quotedMessage = quoted.message;
 }
 return ctx;
};
const buildBotForwardedMessage = (submessages, contextInfo, unifiedResponse) => {
 const rich = {
 messageType: index_js_1.proto.AIRichResponseMessageType.AI_RICH_RESPONSE_TYPE_STANDARD,
 submessages,
 contextInfo
 };
 if (unifiedResponse)
 rich.unifiedResponse = unifiedResponse;
 return { botForwardedMessage: { message: { richResponseMessage: rich } } };
};
const wrap = (sub, quoted, options, unified) => ({
 message: buildBotForwardedMessage(sub, buildRichContextInfo(quoted, options), unified),
 messageId: (0, generics_1.generateMessageIDV2)()
});
const text = (msg) => ({ messageType: RichSubMessageType.AI_RICH_RESPONSE_TEXT, messageText: msg });
const table = (title, rows) => ({
 messageType: RichSubMessageType.AI_RICH_RESPONSE_TABLE,
 tableMetadata: { title, rows }
});
const generateTableContent = (title, headers, rows, quoted, options = {}) => {
 const { footer, headerText } = options;
 const sub = [
 ...(headerText ? [text(headerText)] : []),
 table(title, [{ items: headers, isHeading: true }, ...rows.map((row) => ({ items: row }))]),
 ...(footer ? [text(footer)] : [])
 ];
 const unified = (0, rich_message_utils_1.toUnified)(sub);
 return wrap(sub, quoted, options, unified);
};
exports.generateTableContent = generateTableContent;
const generateListContent = (title, items, quoted, options = {}) => {
 const { footer, headerText } = options;
 const sub = [
 ...(headerText ? [text(headerText)] : []),
 table(title, items.map((item) => ({ items: Array.isArray(item) ? item.map(String) : [String(item)] }))),
 ...(footer ? [text(footer)] : [])
 ];
 const unified = (0, rich_message_utils_1.toUnified)(sub);
 return wrap(sub, quoted, options, unified);
};
exports.generateListContent = generateListContent;
const generateCodeBlockContent = (code, quoted, options = {}) => {
 const { title, footer, language = 'javascript' } = options;
 const { codeBlocks } = {
 codeLanguage: language,
 codeBlocks: (0, rich_message_utils_1.tokenizeCode)(code, language)
 };
 const sub = [
 ...(title ? [text(title)] : []),
 { messageType: RichSubMessageType.AI_RICH_RESPONSE_CODE, codeMetadata: { codeLanguage: language, codeBlocks } },
 ...(footer ? [text(footer)] : [])
 ];
 const unified = (0, rich_message_utils_1.toUnified)(sub);
 return wrap(sub, quoted, options, unified);
};
exports.generateCodeBlockContent = generateCodeBlockContent;
const generateLatexContent = (quoted, options = {}) => {
 const { text: txt, expressions = [], headerText, footer } = options;
 const latexExpressions = expressions.map(({ latexExpression, url, width, height }) => ({
 latexExpression,
 url,
 width,
 height
 }));
 const sub = [
 ...(headerText ? [text(headerText)] : []),
 { messageType: RichSubMessageType.AI_RICH_RESPONSE_LATEX, latexMetadata: { expressions: latexExpressions } },
 ...(footer ? [text(footer)] : [])
 ];
 return wrap(sub, quoted, options);
};
exports.generateLatexContent = generateLatexContent;
const generateUnifiedResponseContent = (sections, quoted, options = {}) => {
 const sub = sections.map((s) => ({
 messageType: RichSubMessageType.AI_RICH_RESPONSE_TEXT,
 messageText: s.text || ''
 }));
 const unified = (0, rich_message_utils_1.toUnified)(sub);
 return wrap(sub, quoted, options, unified);
};
exports.generateUnifiedResponseContent = generateUnifiedResponseContent;
const RichSubMessageTypeExport = RichSubMessageType;
exports.RichSubMessageType = RichSubMessageTypeExport;
