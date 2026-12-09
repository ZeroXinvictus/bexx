"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MessageRetryManager = exports.RetryReason = void 0;

const { LRUCache } = require("lru-cache");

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
        this.recentMessagesMap = new LRUCache({
            max: RECENT_MESSAGES_SIZE,
            ttl: 5 * 60 * 1000
        });
        this.messageKeyIndex = new Map();
        this.sessionRecreateHistory = new LRUCache({
            max: 1000,
            ttl: RECREATE_SESSION_TIMEOUT * 2
        });
        this.retryCounters = new LRUCache({
            max: 1000,
            ttl: 15 * 60 * 1000,
            updateAgeOnGet: true
        });
        this.baseKeys = new LRUCache({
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

    removeRecentMessage(messageId) {
        const keyStr = this.messageKeyIndex.get(messageId);
        if (!keyStr) {
            return;
        }
        this.recentMessagesMap.delete(keyStr);
        this.messageKeyIndex.delete(messageId);
    }

    shouldRecreateSession(jid, retryCount, hasSession) {
        const now = Date.now();
        const previous = this.sessionRecreateHistory.get(jid);
        let reason = '';
        if (!hasSession) {
            reason = "we don't have a Signal session with them";
        }
        else if (retryCount >= 2 && (!previous || now - previous > RECREATE_SESSION_TIMEOUT)) {
            reason = 'retry count > 1 and over an hour since last recreation';
        }
        if (!reason) {
            return { reason, recreate: false };
        }
        this.sessionRecreateHistory.set(jid, now);
        this.statistics.sessionRecreations++;
        return { reason, recreate: true };
    }

    incrementRetryCount(messageId) {
        const count = this.getRetryCount(messageId) + 1;
        this.retryCounters.set(messageId, count);
        this.statistics.totalRetries++;
        return count;
    }

    getRetryCount(messageId) {
        return this.retryCounters.get(messageId) || 0;
    }

    hasExceededMaxRetries(messageId) {
        return this.getRetryCount(messageId) >= this.maxMsgRetryCount;
    }

    markRetrySuccess(messageId) {
        this.statistics.successfulRetries++;
        this.forget(messageId);
    }

    markRetryFailed(messageId) {
        this.statistics.failedRetries++;
        this.forget(messageId);
    }

    forget(messageId) {
        this.retryCounters.delete(messageId);
        this.cancelPendingPhoneRequest(messageId);
        this.removeRecentMessage(messageId);
    }

    schedulePhoneRequest(messageId, callback, delay = 3000) {
        this.cancelPendingPhoneRequest(messageId);
        this.pendingPhoneRequests[messageId] = setTimeout(() => {
            delete this.pendingPhoneRequests[messageId];
            this.statistics.phoneRequests++;
            callback();
        }, delay);
    }

    cancelPendingPhoneRequest(messageId) {
        clearTimeout(this.pendingPhoneRequests[messageId]);
        delete this.pendingPhoneRequests[messageId];
    }

    saveBaseKey(sessionId, messageId, baseKey) {
        this.baseKeys.set(`${sessionId}:${messageId}`, Buffer.from(baseKey));
    }

    hasSameBaseKey(sessionId, messageId, baseKey) {
        const saved = this.baseKeys.get(`${sessionId}:${messageId}`);
        return !!saved && saved.equals(Buffer.from(baseKey));
    }

    deleteBaseKey(sessionId, messageId) {
        this.baseKeys.delete(`${sessionId}:${messageId}`);
    }

    clear() {
        Object.keys(this.pendingPhoneRequests).forEach((id) => this.cancelPendingPhoneRequest(id));
        this.recentMessagesMap.clear();
        this.messageKeyIndex.clear();
        this.sessionRecreateHistory.clear();
        this.retryCounters.clear();
        this.baseKeys.clear();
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
