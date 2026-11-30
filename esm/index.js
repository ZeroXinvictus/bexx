// bexx ESM entry point — re-exports from the CJS build.
// Node ESM can import CJS via default interop; named exports are
// available when the CJS module uses static exports (which bexx does).
//
// This file is the "import" target in the package.json exports map.

import bexx from '../lib/index.js';

// Re-export everything as named exports
export const {
	makeWASocket,
	useMultiFileAuthState,
	DEFAULT_CONNECTION_CONFIG,
	DisconnectReason,
	proto,
	// Utils
	generateMessageID,
	generateMessageIDV2,
	areJidsSameUser,
	jidDecode,
	jidEncode,
	normalizeMessageContent,
	extractMessageContent,
	generateWAMessageFromContent,
	prepareWAMessageMedia,
	// WABinary
	encodeBinaryNode,
	decodeBinaryNode,
	binaryNodeToString,
	// Bot signature (Elaina port)
	verifyBotSignature,
	constructSignaturePayload,
	isParsableCertificateChain,
	loadBotSignatureRoot,
	BOT_SIGNATURE_VERSION,
	BOT_SIGNATURE_USE_CASE_WA_BOT_MSG,
	// Native flow (Elaina port)
	NATIVE_FLOW_NAMES,
	WEB_SUPPORTED_INTERACTIVE_FLOWS,
	NATIVE_FLOW_BUTTON_LIMIT,
	getNativeFlowNameByButtonName,
	isWebSupportedButtonName,
	checkNativeFlowButtons,
	// MetaAI enums (Elaina port)
	MapQueryStatus,
	MapItemMarkerType,
	PlaceDetailsItemType,
	PlaceOpeningStatus,
	PlacePriceLevel,
	ClippyArtifactType,
	SportsLeague,
	SportsGameStatus,
	SportsSeasonType,
	CompactEntityType,
	CompactEntityActionType,
	ActionListRowType,
	SocialEntityItemType,
	SourceApp,
	PostType,
	PostOrientation,
	ProductSourceType,
	SearchPlannerStepStatus,
	OrchestratorSearchEngine,
	ProfessionalConsentStatus,
	AccountLinkingIntegration,
	AccountLinkingStatus,
	CalendarEventOperation,
	CalendarEventState,
	WidgetCtaKind,
	WidgetCtaState,
	MultipleResponseLayoutType,
	ThreadSurfingEntityType,
	ThreadSurfingActionType,
	MediaShape,
	MediaHorizontalAlignment,
	MediaVerticalAlignment,
	AddonActionAlignment,
	ImageAssetQueryStatus,
	CodeBlockType,
	FollowUpSuggestionCategory,
	InformTreatmentRenderingType,
	UnifiedResponseSectionType,
	UnifiedResponseMessageGroupKind,
	// bexx engines
	makeProtocolEngine,
	makeTraceEngine,
	makeDiagnosticsEngine,
	makeMessageQueue,
	makeMessageCache,
	makeMediaEngine,
	makeScheduler,
	makeProtocolInspector,
	makeSessionDoctor,
	createBaileysTestHarness,
	makeRichEngine,
	generateRichMessage,
	makeAudioStickerEngine,
	makeMessageBuilderEngine,
	makeViewOnceEngine,
	makeStealthGuard,
	makeStabilityEngine,
	// Session store
	useRoseDBAuthState,
	createCompactSessionStore,
	// Multi-session
	BaileysManager
} = bexx;

export default bexx;
