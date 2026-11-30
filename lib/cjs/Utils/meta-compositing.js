"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("../../WAProto/index.cjs");
const crypto_1 = require("crypto");
const Defaults_1 = require("../Defaults");
const bot_capabilities_1 = require("./bot-capabilities");
const generics_1 = require("./generics");
exports.PlanningStepStatus = { IN_PROGRESS: 0, DONE: 1, FAILED: 2 };
const buildProgressIndicator = (description, steps = [], estimatedMs) => {
 const stepsMetadata = steps.map((s) => {
 const m = { statusTitle: s.title, status: s.status ?? exports.PlanningStepStatus.IN_PROGRESS };
 if (s.body) m.statusBody = s.body;
 if (s.isReasoning) m.isReasoning = true;
 if (s.isEnhancedSearch) m.isEnhancedSearch = true;
 return m;
 });
 const indicator = { stepsMetadata };
 if (description) indicator.progressDescription = description;
 if (estimatedMs != null) indicator.estimatedCompletionTime = estimatedMs;
 return indicator;
};
exports.buildProgressIndicator = buildProgressIndicator;
const buildCompositingPlaceholder = ({ description = 'Thinking...', steps = [], estimatedMs, placeholderText = '', verificationMetadata } = {}) => {
 const progressIndicatorMetadata = buildProgressIndicator(description, steps, estimatedMs);
 const sections = placeholderText
 ? [{
 view_model: {
 primitive: {
 text: placeholderText,
 inline_entities: [],
 __typename: 'GenAIMarkdownTextUXPrimitive'
 },
 __typename: 'GenAISingleLayoutViewModel'
 }
 }]
 : [];
 const unifiedData = Buffer.from(JSON.stringify({
 response_id: crypto_1.randomUUID(),
 sections: sections
 }));
 const capProgress = bot_capabilities_1.BotCapabilityType?.PROGRESS_INDICATOR ?? 1;
 const capPlanning = bot_capabilities_1.BotCapabilityType?.AGENTIC_PLANNING ?? 2;
 const capabilities = [capProgress, ...(steps.length ? [capPlanning] : [])];
 return {
 messageContextInfo: {
 botMetadata: {
 capabilityMetadata: (0, bot_capabilities_1.buildBotCapabilityMetadata)(capabilities),
 pluginMetadata: {},
 progressIndicatorMetadata,
 botRenderingConfigMetadata: Defaults_1.BOT_RENDERING_CONFIG_METADATA,
 ...(verificationMetadata ? { verificationMetadata } : {})
 }
 },
 botForwardedMessage: {
 message: {
 richResponseMessage: {
 messageType: index_js_1.proto.AIRichResponseMessageType?.AI_RICH_RESPONSE_TYPE_STANDARD ?? 0,
 unifiedResponse: { data: unifiedData },
 submessages: []
 }
 }
 }
 };
};
exports.buildCompositingPlaceholder = buildCompositingPlaceholder;
const buildSteps = (steps, status) => steps.map((s) => ({
 ...s,
 status: status ?? exports.PlanningStepStatus.IN_PROGRESS
 }));
exports.buildSteps = buildSteps;
const buildReasoningSteps = (steps, status) => steps.map((s) => ({
 ...s,
 isReasoning: true,
 status: status ?? exports.PlanningStepStatus.IN_PROGRESS
 }));
exports.buildReasoningSteps = buildReasoningSteps;
const buildSearchSteps = (steps, status) => steps.map((s) => ({
 ...s,
 isEnhancedSearch: true,
 status: status ?? exports.PlanningStepStatus.IN_PROGRESS
 }));
exports.buildSearchSteps = buildSearchSteps;
const mixedSteps = (steps) => steps.map((s) => ({
 ...s,
 isReasoning: s.isReasoning,
 isEnhancedSearch: s.isEnhancedSearch
 }));
exports.mixedSteps = mixedSteps;
