"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("../../WAProto/index.cjs");
const Defaults_1 = require("../Defaults");
const BotCapabilityType = index_js_1.proto.BotCapabilityMetadata?.BotCapabilityType || {};
const RichSubMessageType = index_js_1.proto.AIRichResponseSubMessageType || {};
const capabilityNames = new Set(Object.keys(BotCapabilityType).filter((n) => Number.isNaN(Number(n))));
const normalizeBotCapabilities = (capabilities = []) => {
 if (!Array.isArray(capabilities))
 throw new TypeError('capabilities must be an array');
 const values = capabilities.map((c) => {
 if (typeof c === 'string') {
 if (!capabilityNames.has(c))
 throw new TypeError(`Unknown bot capability: ${c}`);
 return BotCapabilityType[c];
 }
 if (Number.isInteger(c) && BotCapabilityType[c] !== undefined)
 return c;
 throw new TypeError(`Invalid bot capability: ${String(c)}`);
 });
 return [...new Set(values)];
};
exports.normalizeBotCapabilities = normalizeBotCapabilities;
const buildBotCapabilityMetadata = (capabilities = []) => ({
 capabilities: normalizeBotCapabilities(capabilities)
});
exports.buildBotCapabilityMetadata = buildBotCapabilityMetadata;
const buildBotRichResponse = ({ text, submessages, capabilities = [], botMetadata = {}, botJid = '867051314767696@bot', richResponse = {} } = {}) => {
 const resolved = submessages || (text == null ? [] : [{
 messageType: index_js_1.proto.AIRichResponseSubMessageType?.AI_RICH_RESPONSE_TEXT ?? 0,
 messageText: String(text)
 }]);
 return {
 messageContextInfo: {
 botMetadata: {
 ...botMetadata,
 capabilityMetadata: buildBotCapabilityMetadata(capabilities),
 botRenderingConfigMetadata: Defaults_1.BOT_RENDERING_CONFIG_METADATA
 }
 },
 botForwardedMessage: {
 message: {
 richResponseMessage: {
 messageType: index_js_1.proto.AIRichResponseMessageType?.AI_RICH_RESPONSE_TYPE_STANDARD ?? 0,
 submessages: resolved,
 ...richResponse,
 contextInfo: {
 isForwarded: true,
 forwardingScore: 1,
 forwardedAiBotMessageInfo: { botJid },
 forwardOrigin: 4,
 ...(richResponse.contextInfo || {})
 }
 }
 }
 }
 };
};
exports.buildBotRichResponse = buildBotRichResponse;
exports.BotCapabilityType = BotCapabilityType;
exports.RichSubMessageType = RichSubMessageType;
