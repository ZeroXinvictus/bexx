"use strict";
// bexx MetaAI enum constants — ported from Elaina Baileys.
// Pure data (frozen objects), no logic. Used for building
// GenAI / MetaAI rich message payloads with correct type names.

exports.MapQueryStatus = Object.freeze({ FETCHING: 'FETCHING', FETCHED: 'FETCHED', FAILED: 'FAILED' });

exports.MapItemMarkerType = Object.freeze({ PIN: 'PIN', RADIUS: 'RADIUS' });

exports.PlaceDetailsItemType = Object.freeze({ PLACE: 'PLACE', MARKETPLACE_LISTING: 'MARKETPLACE_LISTING' });

exports.PlaceOpeningStatus = Object.freeze({ OPEN: 'OPEN', CLOSED: 'CLOSED' });

exports.PlacePriceLevel = Object.freeze({ CHEAP: 'CHEAP', MODERATE: 'MODERATE', EXPENSIVE: 'EXPENSIVE', SPLURGE: 'SPLURGE' });

exports.ClippyArtifactType = Object.freeze({ MINI_APP: 'MINI_APP', STATIC_HTML: 'STATIC_HTML' });

exports.SportsLeague = Object.freeze({ NFL: 'NFL', EURO: 'EURO', WORLD_CUP: 'WORLD_CUP' });

exports.SportsGameStatus = Object.freeze({ SCHEDULED: 'SCHEDULED', LIVE: 'LIVE', FINAL: 'FINAL' });

exports.SportsSeasonType = Object.freeze({ PRESEASON: 'PRESEASON', REGULAR: 'REGULAR', POSTSEASON: 'POSTSEASON' });

exports.CompactEntityType = Object.freeze({
    PERSON: 'PERSON',
    PAGE: 'PAGE',
    GROUP: 'GROUP',
    INSTAGRAM_ACCOUNT: 'INSTAGRAM_ACCOUNT',
    CALENDAR_EVENT: 'CALENDAR_EVENT'
});

exports.CompactEntityActionType = Object.freeze({
    FOLLOW: 'FOLLOW',
    UNFOLLOW: 'UNFOLLOW',
    JOIN: 'JOIN',
    LEAVE: 'LEAVE',
    MESSAGE: 'MESSAGE',
    VIEW_DETAILS: 'VIEW_DETAILS'
});

exports.ActionListRowType = Object.freeze({ ACTION: 'ACTION', NAVIGATION: 'NAVIGATION' });

exports.SocialEntityItemType = Object.freeze({
    FB_PROFILE: 'FB_PROFILE',
    FB_PAGE: 'FB_PAGE',
    FB_GROUP: 'FB_GROUP',
    IG_PROFILE: 'IG_PROFILE',
    THREADS_PROFILE: 'THREADS_PROFILE'
});

exports.SourceApp = Object.freeze({ FACEBOOK: 'FACEBOOK', INSTAGRAM: 'INSTAGRAM', THREADS: 'THREADS' });

exports.PostType = Object.freeze({ PAGE_POST: 'PAGE_POST', GROUP_POST: 'GROUP_POST' });

exports.PostOrientation = Object.freeze({ PORTRAIT: 'PORTRAIT', LANDSCAPE: 'LANDSCAPE' });

exports.ProductSourceType = Object.freeze({ CATALOG: 'CATALOG', MARKETPLACE: 'MARKETPLACE' });

exports.SearchPlannerStepStatus = Object.freeze({
    PLANNED: 'PLANNED',
    IN_PROGRESS: 'IN_PROGRESS',
    COMPLETED: 'COMPLETED',
    STOPPED: 'STOPPED'
});

exports.OrchestratorSearchEngine = Object.freeze({
    BING: 'BING',
    BRAVE: 'BRAVE',
    GOOGLE: 'GOOGLE',
    HELP_CENTER: 'HELP_CENTER',
    IN_HOUSE: 'IN_HOUSE',
    KSS: 'KSS',
    MASE: 'MASE'
});

exports.ProfessionalConsentStatus = Object.freeze({ ALLOWED: 'ALLOWED', NEEDS_CONSENT: 'NEEDS_CONSENT' });

exports.AccountLinkingIntegration = Object.freeze({
    APPLE_HEALTH: 'APPLE_HEALTH',
    GMAIL: 'GMAIL',
    GOOGLE_CALENDAR: 'GOOGLE_CALENDAR',
    GOOGLE_CONTACTS: 'GOOGLE_CONTACTS',
    GOOGLE_DRIVE: 'GOOGLE_DRIVE',
    GOOGLE_HEALTH_CONNECT: 'GOOGLE_HEALTH_CONNECT',
    OUTLOOK_CALENDAR: 'OUTLOOK_CALENDAR',
    OUTLOOK_CONTACTS: 'OUTLOOK_CONTACTS',
    OUTLOOK_MAIL: 'OUTLOOK_MAIL'
});

exports.AccountLinkingStatus = Object.freeze({ INITIATED: 'INITIATED', LINKED: 'LINKED', UNLINKED: 'UNLINKED' });

exports.CalendarEventOperation = Object.freeze({ CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' });

exports.CalendarEventState = Object.freeze({ PENDING: 'PENDING', CONFIRMED: 'CONFIRMED', CANCELLED: 'CANCELLED' });

exports.WidgetCtaKind = Object.freeze({ CONFIRM: 'CONFIRM', CANCEL: 'CANCEL', OTHER: 'OTHER' });

exports.WidgetCtaState = Object.freeze({ PENDING: 'PENDING', CONFIRMED: 'CONFIRMED', CANCELLED: 'CANCELLED' });

exports.MultipleResponseLayoutType = Object.freeze({ IN_THREAD: 'IN_THREAD', BOTTOM_SHEET: 'BOTTOM_SHEET' });

exports.ThreadSurfingEntityType = Object.freeze({
    CELEBRITY: 'CELEBRITY',
    INFO_TERM: 'INFO_TERM',
    MOVIE: 'MOVIE',
    RESTAURANT: 'RESTAURANT',
    SPORTS_TEAM: 'SPORTS_TEAM',
    TV_SHOWS: 'TV_SHOWS'
});

exports.ThreadSurfingActionType = Object.freeze({ AI_LOOKUP: 'AI_LOOKUP', CONTEXTUAL_MENU: 'CONTEXTUAL_MENU' });

exports.MediaShape = Object.freeze({ CIRCLE: 'CIRCLE', SQUARE: 'SQUARE', VERTICAL: 'VERTICAL' });

exports.MediaHorizontalAlignment = Object.freeze({ START: 'START', END: 'END' });

exports.MediaVerticalAlignment = Object.freeze({ TOP: 'TOP', CENTER: 'CENTER' });

exports.AddonActionAlignment = Object.freeze({ START: 'START', END: 'END' });

exports.ImageAssetQueryStatus = Object.freeze({ FETCHING: 'FETCHING', FETCHED: 'FETCHED', FAILED: 'FAILED' });

exports.CodeBlockType = Object.freeze({
    DEFAULT: 'DEFAULT',
    COMMENT: 'COMMENT',
    KEYWORD: 'KEYWORD',
    METHOD: 'METHOD',
    NUMBER: 'NUMBER',
    STR: 'STR'
});

exports.FollowUpSuggestionCategory = Object.freeze({
    ADD: 'ADD',
    ANIMATE: 'ANIMATE',
    FRAME: 'FRAME',
    LIGHT: 'LIGHT',
    OTHER: 'OTHER',
    RETOUCH: 'RETOUCH',
    SCENE: 'SCENE',
    STYLE: 'STYLE'
});

exports.InformTreatmentRenderingType = Object.freeze({
    GEOBLOCK: 'GEOBLOCK',
    MEDIA_LABEL: 'MEDIA_LABEL',
    POST_COVER: 'POST_COVER',
    POST_LABEL: 'POST_LABEL',
    WARNING_SCREENS: 'WARNING_SCREENS'
});

exports.UnifiedResponseSectionType = Object.freeze({ REASONING: 'REASONING', RESPONDING: 'RESPONDING' });

exports.UnifiedResponseMessageGroupKind = Object.freeze({ COMMENTARY: 'COMMENTARY', PRIMARY_RESPONSE: 'PRIMARY_RESPONSE' });

exports.QuotaUpsellMeterUsageType = Object.freeze({ META_AI_THINK_HARD: 'META_AI_THINK_HARD' });
