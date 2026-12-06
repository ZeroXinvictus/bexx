"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MessageRetryManager = exports.RetryReason = void 0;

class SimpleLRUCache {
    constructor(options = {}) {
        this.max = options.max || 1000;
        this.ttl = options.ttl || 0;
        this.cache = new Map();
        this.accessOrder = new Map();
        this.timer = null;
        if (this.ttl > 0) {
            this.timer = setInterval(() => this._cleanup(), Math.min(this.ttl, 60000));
            this.timer.unref?.();
        }
    }
    _cleanup() {
        const now = Date.now();
        for (const [key, entry] of this.cache.entries()) {
            if (this.ttl > 0 && now - entry.timestamp > this.ttl) {
                this.cache.delete(key);
                this.accessOrder.delete(key);
            }
        }
    }
    get(key) {
        const entry = this.cache.get(key);
        if (!entry) return undefined;
        if (this.ttl > 0 && Date.now() - entry.timestamp > this.ttl) {
            this.cache.delete(key);
            this.accessOrder.delete(key);
            return undefined;
        }
        this.accessOrder.set(key, Date.now());
        return entry.value;
    }
    set(key, value) {
        if (this.cache.size >= this.max && !this.cache.has(key)) {
            const oldestKey = this.accessOrder.keys().next().value;
            if (oldestKey) {
                this.cache.delete(oldestKey);
                this.accessOrder.delete(oldestKey);
            }
        }
        this.cache.set(key, { value, timestamp: Date.now() });
        this.accessOrder.set(key, Date.now());
    }
    has(key) {
        return this.get(key) !== undefined;
    }
    delete(key) {
        this.cache.delete(key);
        this.accessOrder.delete(key);
    }
    clear() {
        this.cache.clear();
        this.accessOrder.clear();
    }
}

const RECENT_MESSAGES_SIZE = 512;
const MESSAGE_KEY_SEPARATOR = '\u0000';
const RECREATE_SESSION_TIMEOUT = 60 * 60 * 1000;
const PHONE_REQUEST_DELAY = 3000;

var RetryReason;
(function (RetryReason) {
    RetryReason[RetryReason["UnknownError"] = 0] = "UnknownError";
    RetryReason[RetryReason["SignalErrorNoSession"] = 1] = "SignalErrorNoSession";
    RetryReason[RetryReason["SignalErrorInvalidKey"] = 2] = "SignalErrorInvalidKey";
    RetryReason[RetryReason["SignalErrorInvalidKeyId"] = 3] = "SignalErrorInvalidKeyId";
    RetryReason[RetryReason["SignalErrorInvalidMessage"] = 4] = "SignalErrorInvalidMessage";
    RetryReason[RetryReason["SignalErrorInvalidSignature"] = 5] = "SignalErrorInvalidSignature";
    RetryReason[RetryReason["SignalErrorBadMac"] = 7] = "SignalErrorBadMac";
    RetryReason[RetryReason["SignalErrorInvalidSession"] = 8] = "SignalErrorInvalidSession";
    RetryReason[RetryReason["SignalErrorInvalidMsgKey"] = 9] = "SignalErrorInvalidMsgKey";
    RetryReason[RetryReason["BadBroadcastEphemeralSetting"] = 10] = "BadBroadcastEphemeralSetting";
    RetryReason[RetryReason["UnknownCompanionNoPrekey"] = 11] = "UnknownCompanionNoPrekey";
    RetryReason[RetryReason["AdvFailure"] = 12] = "AdvFailure";
    RetryReason[RetryReason["StatusRevokeDelay"] = 13] = "StatusRevokeDelay";
})(RetryReason || (exports.RetryReason = RetryReason = {}));

const MAC_ERROR_CODES = new Set([RetryReason.SignalErrorInvalidMessage, RetryReason.SignalErrorBadMac]);

class MessageRetryManager {
    constructor(logger, maxMsgRetryCount) {
        this.logger = logger;
        this.recentMessagesMap = new SimpleLRUCache({
            max: RECENT_MESSAGES_SIZE,
            ttl: 5 * 60 * 1000
        });
        this.messageKeyIndex = new Map();
        this.sessionRecreateHistory = new SimpleLRUCache({
            ttl: RECREATE_SESSION_TIMEOUT * 2
        });
        this.retryCounters = new SimpleLRUCache({
            ttl: 15 * 60 * 1000,
            updateAgeOnGet: true
        });
        this.baseKeys = new SimpleLRUCache({
            max: 1024,
            ttl: 15 * 60 * 1000
        });
        this.pendingPhoneRequests = {};
        this.maxMsgRetryCount = 5;
        this.statistics = {
            totalRetries: 0,
            successfulRetries: 0,
            failedRetries: 0,
            mediaRetries: 0,
            sessionRecreations: 0,
            phoneRequests: 0
        };
        this.maxMsgRetryCount = maxMsgRetryCount;
    }

    addRecentMessage(to, id, message) {
        const key = { to, id };
        const keyStr = this.keyToString(key);
        this.recentMessagesMap.set(keyStr, {
            message,
            timestamp: Date.now()
        });
        this.messageKeyIndex.set(id, keyStr);
        this.logger.debug(`Added message to retry cache: ${to}/${id}`);
    }

    getRecentMessage(to, id) {
        const key = { to, id };
        const keyStr = this.keyToString(key);
        return this.recentMessagesMap.get(keyStr);
    }

    hasRecentMessage(to, id) {
        const key = { to, id };
        const keyStr = this.keyToString(key);
        return this.recentMessagesMap.has(keyStr);
    }

    removeRecentMessage(to, id) {
        const key = { to, id };
        const keyStr = this.keyToString(key);
        this.recentMessagesMap.delete(keyStr);
    }

    clearRecentMessages() {
        this.recentMessagesMap.clear();
    }

    keyToString(key) {
        return key.to + MESSAGE_KEY_SEPARATOR + key.id;
    }

    getStatistics() {
        return { ...this.statistics };
    }
}
exports.MessageRetryManager = MessageRetryManager;
