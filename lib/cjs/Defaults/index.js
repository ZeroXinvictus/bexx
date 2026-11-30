"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WA_VERSION = exports.REGISTRATION_PUBLIC_KEY = exports.MOBILE_USERAGENT = exports.MOBILE_REGISTRATION_ENDPOINT = exports.MOBILE_TOKEN = exports.GRAPHQL_BAN_STATUS_DOC_ID = exports.GRAPHQL_ACCESS_TOKEN = exports.GRAPHQL_ENDPOINT = exports.USERNAME_SOURCE = exports.USERNAME_CHECK_RESULT = exports.USERNAME_QUERY_IDS = exports.PRIVACY_MEX_IDS = exports.TimeMs = exports.UPLOAD_TIMEOUT = exports.INITIAL_PREKEY_COUNT = exports.MIN_PREKEY_COUNT = exports.HISTORY_SYNC_PAUSED_TIMEOUT_MS = exports.MEDIA_KEYS = exports.MEDIA_HKDF_KEY_MAPPING = exports.MEDIA_PATH_MAP = exports.DEFAULT_CONNECTION_CONFIG = exports.DEFAULT_CACHE_TTLS = exports.PROCESSABLE_HISTORY_TYPES = exports.WA_CERT_DETAILS = exports.URL_REGEX = exports.NOISE_WA_HEADER = exports.KEY_BUNDLE_TYPE = exports.DICT_VERSION = exports.NOISE_MODE = exports.PLACEHOLDER_MAX_AGE_SECONDS = exports.STATUS_EXPIRY_SECONDS = exports.WA_DEFAULT_EPHEMERAL = exports.WA_ADV_HOSTED_DEVICE_SIG_PREFIX = exports.WA_ADV_HOSTED_ACCOUNT_SIG_PREFIX = exports.WA_ADV_DEVICE_SIG_PREFIX = exports.WA_ADV_ACCOUNT_SIG_PREFIX = exports.PHONE_CONNECTION_CB = exports.DEF_TAG_PREFIX = exports.DEF_CALLBACK_PREFIX = exports.CALL_AUDIO_PREFIX = exports.CALL_VIDEO_PREFIX = exports.DEFAULT_ORIGIN = exports.UNAUTHORIZED_CODES = void 0;
const index_js_1 = require("../../WAProto/index.cjs");
const libsignal_1 = require("../Signal/libsignal");
const browser_utils_1 = require("../Utils/browser-utils");
const logger_1 = __importDefault(require("../Utils/logger"));
const version = [2, 3000, 1043857760];
const crypto_2 = require("crypto");
exports.WA_VERSION = version.join('.');
const WA_VERSION_HASH = (0, crypto_2.createHash)('md5').update(exports.WA_VERSION).digest('hex');
exports.MOBILE_TOKEN = Buffer.from('0a1mLfGUIBVrMKF1RdvLI5lkRBvof6vn0fD2QRSM' + WA_VERSION_HASH);
exports.MOBILE_REGISTRATION_ENDPOINT = 'https://v.whatsapp.net/v2';
exports.MOBILE_USERAGENT = `WhatsApp/${exports.WA_VERSION} iOS/17.5.1 Device/Apple-iPhone_13`;
exports.GRAPHQL_ENDPOINT = 'https://graph.whatsapp.com/graphql';
exports.GRAPHQL_ACCESS_TOKEN = 'WA|1015890928915437|3201f239340c1c8ec6262a6dad04200e';
exports.GRAPHQL_BAN_STATUS_DOC_ID = '25573756098908502';
exports.REGISTRATION_PUBLIC_KEY = Buffer.from([
 5, 142, 140, 15, 116, 195, 235, 197, 215, 166, 134, 92, 108, 60, 132, 56, 86, 176, 97, 33, 204, 232, 234, 119, 77,
 34, 251, 111, 18, 37, 18, 48, 45,
]);
exports.PRIVACY_MEX_IDS = {
 GET_SETTINGS: '32774292262215380',
 SET_SETTING: '26887749497493184',
 UPDATE_CONTACT_LIST: '26375158178762800',
 GET_CONTACT_LIST: '25700444246275824',
 UPDATE_TEXT_STATUS: '25863197129975892',
 GET_TEXT_STATUS_LIST: '25741205615468936',
 UPDATE_USER_STATUS: '7452341274886724',
 FETCH_USER_PICTURE: '24983561624604410',
 PROFILE_PICTURE_MUT: '24714239711610700',
 ACCOUNT_LOGIN: '27298465499757130',
 ACCOUNT_LOGOUT: '26863447609979190',
 MULTI_ACCOUNT_REVOKE: '25846242091639660',
 ADD_MULTI_ACCOUNT: '25502812266025190',
 ADD_TRUSTED_DEVICE: '24522952587403290',
 GET_TRUSTED_DEVICES: '25123358920671964',
 UNTRUST_DEVICE: '26574930682133620',
 DELETE_TRUSTED_DEVICE: '33867503889559536',
 MOBILE_CONFIG_FETCH: '25676911271914596',
 NOTIFY_PUSH_NAME: '25900490552974544',
 CONTACT_INTEGRITY: '25924358997169496',
 BIZ_INTEGRITY: '25975613018777536',
 LINKED_PROFILES_SET: '25013968611531010',
 LINKED_PROFILES_REMOVE: '24537675509265524',
 LINKED_PROFILES_UPDATE: '24876967165297616',
 MIGRATE_BLOCKLIST_LID: '25028600226770430',
 QR_CODE_SCAN: '26287165600869744'
};
exports.USERNAME_QUERY_IDS = {
 CHECK: '26124072630599518',
 CHECK_MULTI: '27134626522840286',
 SET: '27108705368767936',
 GET: '32618050064506055',
 GET_RECOMMENDATIONS: '26077456248616957',
 PIN_SET: '25529696019976770'
};
exports.USERNAME_CHECK_RESULT = {
 SUCCESS: 'SUCCESS',
 INVALID: 'INVALID'
};
exports.USERNAME_SOURCE = {
 FB: 'FB',
 IG: 'IG',
 USER_INPUT: 'USER_INPUT',
 SUGGESTION: 'SUGGESTION'
};
exports.UNAUTHORIZED_CODES = [401, 403, 419];
exports.DEFAULT_ORIGIN = 'https://web.whatsapp.com';
exports.CALL_VIDEO_PREFIX = 'https://call.whatsapp.com/video/';
exports.CALL_AUDIO_PREFIX = 'https://call.whatsapp.com/voice/';
exports.DEF_CALLBACK_PREFIX = 'CB:';
exports.DEF_TAG_PREFIX = 'TAG:';
exports.PHONE_CONNECTION_CB = 'CB:Pong';
exports.WA_ADV_ACCOUNT_SIG_PREFIX = Buffer.from([6, 0]);
exports.WA_ADV_DEVICE_SIG_PREFIX = Buffer.from([6, 1]);
exports.WA_ADV_HOSTED_ACCOUNT_SIG_PREFIX = Buffer.from([6, 5]);
exports.WA_ADV_HOSTED_DEVICE_SIG_PREFIX = Buffer.from([6, 6]);
exports.WA_DEFAULT_EPHEMERAL = 7 * 24 * 60 * 60;
/** Status messages older than 24 hours are considered expired */
exports.STATUS_EXPIRY_SECONDS = 24 * 60 * 60;
/** WA Web enforces a 14-day maximum age for placeholder resend requests */
exports.PLACEHOLDER_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
exports.NOISE_MODE = 'Noise_XX_25519_AESGCM_SHA256\0\0\0\0';
exports.DICT_VERSION = 3;
exports.KEY_BUNDLE_TYPE = Buffer.from([5]);
exports.NOISE_WA_HEADER = Buffer.from([87, 65, 6, exports.DICT_VERSION]); // last is "DICT_VERSION"
/** from: https://stackoverflow.com/questions/3809401/what-is-a-good-regular-expression-to-match-a-url */
exports.URL_REGEX = /https:\/\/(?![^:@\/\s]+:[^:@\/\s]+@)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(:\d+)?(\/[^\s]*)?/g;
exports.WA_CERT_DETAILS = {
    SERIAL: 0,
    ISSUER: 'WhatsAppLongTerm1',
    PUBLIC_KEY: Buffer.from('142375574d0a587166aae71ebe516437c4a28b73e3695c6ce1f7f9545da8ee6b', 'hex')
};
exports.PROCESSABLE_HISTORY_TYPES = [
    index_js_1.proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP,
    index_js_1.proto.HistorySync.HistorySyncType.PUSH_NAME,
    index_js_1.proto.HistorySync.HistorySyncType.RECENT,
    index_js_1.proto.HistorySync.HistorySyncType.FULL,
    index_js_1.proto.HistorySync.HistorySyncType.ON_DEMAND,
    index_js_1.proto.HistorySync.HistorySyncType.NON_BLOCKING_DATA,
    index_js_1.proto.HistorySync.HistorySyncType.INITIAL_STATUS_V3
];
exports.DEFAULT_CACHE_TTLS = {
    SIGNAL_STORE: 5 * 60, // 5 minutes
    MSG_RETRY: 60 * 60, // 1 hour
    CALL_OFFER: 5 * 60, // 5 minutes
    USER_DEVICES: 5 * 60 // 5 minutes
};
exports.DEFAULT_CONNECTION_CONFIG = {
    version: version,
    browser: browser_utils_1.Browsers.macOS('Chrome'),
    waWebSocketUrl: 'wss://web.whatsapp.com/ws/chat',
    connectTimeoutMs: 20000,
    keepAliveIntervalMs: 30000,
    logger: logger_1.default.child({ class: 'whatsapp' }),
    emitOwnEvents: true,
    defaultQueryTimeoutMs: 60000,
    customUploadHosts: [],
    retryRequestDelayMs: 250,
    maxMsgRetryCount: 5,
    fireInitQueries: true,
    auth: undefined,
    markOnlineOnConnect: true,
    syncFullHistory: true,
    patchMessageBeforeSending: msg => msg,
    shouldSyncHistoryMessage: ({ syncType }) => {
        return syncType !== index_js_1.proto.HistorySync.HistorySyncType.FULL;
    },
    shouldIgnoreJid: () => false,
    linkPreviewImageThumbnailWidth: 192,
    transactionOpts: { maxCommitRetries: 10, delayBetweenTriesMs: 3000 },
    generateHighQualityLinkPreview: false,
    enableAutoSessionRecreation: true,
    enableRecentMessageCache: true,
    options: {},
    appStateMacVerification: {
        patch: false,
        snapshot: false
    },
    countryCode: 'US',
    getMessage: async () => undefined,
    cachedGroupMetadata: async () => undefined,
    makeSignalRepository: libsignal_1.makeLibSignalRepository
};
exports.MEDIA_PATH_MAP = {
    image: '/mms/image',
    video: '/mms/video',
    document: '/mms/document',
    audio: '/mms/audio',
    sticker: '/mms/image',
    'thumbnail-link': '/mms/image',
    'product-catalog-image': '/product/image',
    'md-app-state': '',
    'md-msg-hist': '/mms/md-app-state',
    'biz-cover-photo': '/pps/biz-cover-photo'
};
exports.MEDIA_HKDF_KEY_MAPPING = {
    audio: 'Audio',
    document: 'Document',
    gif: 'Video',
    image: 'Image',
    ppic: '',
    product: 'Image',
    ptt: 'Audio',
    sticker: 'Image',
    video: 'Video',
    'thumbnail-document': 'Document Thumbnail',
    'thumbnail-image': 'Image Thumbnail',
    'thumbnail-video': 'Video Thumbnail',
    'thumbnail-link': 'Link Thumbnail',
    'md-msg-hist': 'History',
    'md-app-state': 'App State',
    'product-catalog-image': '',
    'payment-bg-image': 'Payment Background',
    ptv: 'Video',
    'biz-cover-photo': 'Image'
};
exports.MEDIA_KEYS = Object.keys(exports.MEDIA_PATH_MAP);
/** 120s timeout for history sync stall detection, same as WA Web's handleChunkProgress / restartPausedTimer (g = 120) */
exports.HISTORY_SYNC_PAUSED_TIMEOUT_MS = 120000;
exports.MIN_PREKEY_COUNT = 5;
exports.INITIAL_PREKEY_COUNT = 812;
exports.UPLOAD_TIMEOUT = 30000; // 30 seconds
exports.TimeMs = {
    Minute: 60 * 1000,
    Hour: 60 * 60 * 1000,
    Day: 24 * 60 * 60 * 1000,
    Week: 7 * 24 * 60 * 60 * 1000
};
