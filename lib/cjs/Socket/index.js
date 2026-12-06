"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Defaults_1 = require("../Defaults");
const communities_1 = require("./communities");
const newsletter_status_1 = require("../Utils/newsletter-status");
const modern_messages_1 = require("../Utils/modern-messages");
const makeWASocket = (config) => {
    const newConfig = {
        ...Defaults_1.DEFAULT_CONNECTION_CONFIG,
        ...config
    };
    const sock = (0, communities_1.makeCommunitiesSocket)(newConfig);
    const originalSendMessage = sock.sendMessage.bind(sock);
    sock._originalSendMessage = originalSendMessage;
    sock.sendMessage = (jid, content, options = {}) => {
        if (content && typeof content === "object" && !Array.isArray(content) && Object.keys(content).some(k => k.endsWith("Message") && content[k])) {
            return originalSendMessage(jid, content, options);
        }
        return originalSendMessage(jid, (0, modern_messages_1.prepareModernMessageContent)(content), options);
    };
    const Engine_1 = require("../Engine");
    sock.queue = (0, Engine_1.makeMessageQueue)(sock, newConfig.queue ?? {});
    sock.messages = (0, Engine_1.makeMessageCache)(newConfig.messages ?? {});
    sock.media = (0, Engine_1.makeMediaEngine)(sock, newConfig.media ?? {});
    sock.schedule = (0, Engine_1.makeSchedulerEngine)(sock, newConfig.schedule ?? {});
    sock.inspector = (0, Engine_1.makeProtocolInspector)(sock, newConfig.inspector ?? {});
    sock.doctor = require("../Engine/doctor.js").makeSessionDoctor(sock, newConfig.doctor ?? {});
    sock.rich = require("../Engine/rich.js").makeRichEngine(sock, newConfig.rich ?? {});
    sock.audioSticker = require("../Engine/audio-sticker.js").makeAudioStickerEngine(sock, newConfig.audioSticker ?? {});
    sock.msg = require("../Engine/message-builder.js").makeMessageBuilderEngine(sock, newConfig.msg ?? {});
    sock.viewOnce = require("../Engine/view-once.js").makeViewOnceEngine(sock, newConfig.viewOnce ?? {});
    sock.stealth = require("../Engine/stealth-guard.js").makeStealthGuard(sock, newConfig.stealth ?? {});
    sock.hydra = new (require("../Socket/hydra.js").default)(sock, sock.waUploadToServer, sock.relayMessage.bind(sock), newConfig, sock);
    if (newConfig.humanize) {
        const humanizer = require("../Utils/humanizer.js").makeHumanizer;
        humanizer(sock, newConfig.humanize);
    }
    if (newConfig.jidResolver) {
        const jidResolver = require("../Utils/jid-resolver.js").makeJidResolver(sock, newConfig.jidResolver);
        sock.getRealJid = jidResolver.getRealJid.bind(jidResolver);
    }
    sock.protocol = require("../Engine/protocol.js").makeProtocolEngine(sock, newConfig.protocol ?? {});
    sock.trace = require("../Engine/trace.js").makeTraceEngine(sock, newConfig.trace ?? {});
    sock.diagnostics = require("../Engine/diagnostics.js").makeDiagnosticsEngine(sock, newConfig.diagnostics ?? {});
    sock.stability = require("../Engine/stability").makeStabilityEngine(sock, {
        ...newConfig.stability,
        reconnect: () => makeWASocket({ ...newConfig, auth: newConfig.auth })
    });
    sock.flow = (0, Engine_1.makeConversationFlowEngine)(sock, newConfig.flow ?? {});
    sock.richMedia = (0, Engine_1.makeRichMediaEngine)(sock, newConfig.richMedia ?? {});
    sock.autoReply = (0, Engine_1.makeAutoReplyEngine)(sock, newConfig.autoReply ?? {});
    
    // ===== NEW ENGINES FROM ZAPO-JS / BAILEYS =====
    sock.calling = (0, Engine_1.makeCallingEngine)(sock, newConfig.calling ?? {});
    sock.presence = (0, Engine_1.makePresenceEngine)(sock, newConfig.presence ?? {});
    sock.chatModification = (0, Engine_1.makeChatModificationEngine)(sock, newConfig.chatModification ?? {});
    sock.stickerPack = (0, Engine_1.makeStickerPackEngine)(sock, newConfig.stickerPack ?? {});
    sock.payment = (0, Engine_1.makePaymentEngine)(sock, newConfig.payment ?? {});
    sock.wam = (0, Engine_1.makeWAMEngine)(sock, newConfig.wam ?? {});
    sock.mediaPipeline = (0, Engine_1.makeMediaPipeline)(sock, newConfig.mediaPipeline ?? {});
    
    const pairingCodeUtils = require("../Utils/pairing-code.js");
    sock.pairingCodeRequest = async (phoneNumber, customCode) => {
        const jid = pairingCodeUtils.preparePairingPhoneNumber(phoneNumber);
        const validatedCode = pairingCodeUtils.validateCustomPairingCode(customCode);
        try {
            await sock.waitForSocketOpen();
            return await sock.requestPairingCode(jid, validatedCode);
        } catch (error) {
            throw pairingCodeUtils.toPairingCodeError(error);
        }
    };

    // ===== FLAT CONVENIENCE METHODS (simple, direct) =====
    // Media
    sock.mediaSend = (jid, source, options) => sock.media.send(jid, source, options);
    sock.mediaSendImage = (jid, source, caption, options) => sock.media.send(jid, source, { ...options, caption });
    sock.mediaSendVideo = (jid, source, caption, options) => sock.media.send(jid, source, { ...options, caption });
    sock.mediaSendAudio = (jid, source, options) => sock.media.send(jid, source, { ...options, ptt: options?.ptt });
    sock.mediaSendDocument = (jid, source, filename, options) => sock.media.send(jid, source, { ...options, fileName: filename });
    sock.mediaSendSticker = (jid, source, options) => sock.media.send(jid, source, { ...options, forceSticker: true });

    // Audio Sticker (sound sticker)
    sock.audioStickerSend = (jid, stickerBuffer, audioBuffer, options) => sock.audioSticker.send(jid, { sticker: stickerBuffer, audio: audioBuffer }, options);

    // Rich Media
    sock.richMediaSendSticker = (jid, source, options) => sock.richMedia.sendSticker(jid, source, options);
    sock.richMediaSendVoice = (jid, source, options) => sock.richMedia.sendVoice(jid, source, options);
    sock.richMediaSendContact = (jid, contacts, options) => sock.richMedia.sendContact(jid, contacts, options);
    sock.richMediaSendLocation = (jid, location, options) => sock.richMedia.sendLocation(jid, location, options);
    sock.richMediaSendReaction = (jid, key, reaction, options) => sock.richMedia.sendReaction(jid, key, reaction, options);
    sock.richMediaSendPoll = (jid, poll, options) => sock.richMedia.sendPoll(jid, poll, options);
    sock.richMediaSendAlbum = (jid, items, options) => sock.richMedia.sendAlbum(jid, items, options);

    // Scheduler
    sock.scheduleSend = (jid, content, options) => sock.schedule.schedule(jid, content, options);
    sock.scheduleSendAt = (jid, content, runAt, options) => sock.schedule.schedule(jid, content, { ...options, runAt });
    sock.scheduleSendRecurring = (jid, content, intervalMs, options) => sock.schedule.scheduleRecurring(jid, content, { ...options, intervalMs });
    sock.scheduleCancel = (id) => sock.schedule.cancel(id);
    sock.scheduleList = () => sock.schedule.list();

    // Conversation Flow
    sock.flowStart = (jid, flowName, initialData) => sock.flow.startFlow(jid, flowName, initialData);
    sock.flowNext = (jid, answer) => sock.flow.next(jid, answer);
    sock.flowCancel = (jid) => sock.flow.cancel(jid);
    sock.flowGetState = (jid) => sock.flow.getState(jid);

    // Auto Reply
    sock.autoReplyAddRule = (rule) => sock.autoReply.addRule(rule);
    sock.autoReplyRemoveRule = (id) => sock.autoReply.removeRule(id);
    sock.autoReplyListRules = () => sock.autoReply.listRules();
    sock.autoReplyClear = () => sock.autoReply.clear();

    // Calling (VoIP)
    sock.callMake = (jid, type) => sock.calling.makeCall(jid, type);
    sock.callAccept = (callId, type) => sock.calling.acceptCall(callId, type);
    sock.callReject = (callId) => sock.calling.rejectCall(callId);
    sock.callEnd = (callId) => sock.calling.endCall(callId);
    sock.callGetActive = () => sock.calling.getActiveCalls();

    // Presence
    sock.presenceSubscribe = (jid) => sock.presence.subscribePresence(jid);
    sock.presenceUnsubscribe = (jid) => sock.presence.unsubscribePresence(jid);
    sock.presenceSet = (jid, presence) => sock.presence.setPresence(jid, presence);
    sock.presenceGet = (jid) => sock.presence.getPresence(jid);

    // Chat Modification
    sock.chatArchive = (jid, archive) => sock.chatModification.archiveChat(jid, archive);
    sock.chatPin = (jid, pin) => sock.chatModification.pinChat(jid, pin);
    sock.chatMute = (jid, mute, duration) => sock.chatModification.muteChat(jid, mute, duration);
    sock.chatMarkRead = (jid, read) => sock.chatModification.markChatRead(jid, read);
    sock.chatDelete = (jid) => sock.chatModification.deleteChat(jid);
    sock.chatClear = (jid) => sock.chatModification.clearChat(jid);
    sock.chatStar = (key, star) => sock.chatModification.starMessage(key, star);

    // Sticker Pack
    sock.stickerPackCreate = (name, author, stickers) => sock.stickerPack.createPack(name, author, stickers);
    sock.stickerPackAdd = (packId, sticker) => sock.stickerPack.addSticker(packId, sticker);
    sock.stickerPackRemove = (packId, stickerId) => sock.stickerPack.removeSticker(packId, stickerId);
    sock.stickerPackPublish = (packId) => sock.stickerPack.publishPack(packId);
    sock.stickerPackGet = (packId) => sock.stickerPack.getPack(packId);
    sock.stickerPackList = () => sock.stickerPack.getAllPacks();

    // Payment
    sock.paymentRequest = (jid, amount, currency, note, merchantId) => sock.payment.sendPaymentRequest(jid, amount, currency, note, merchantId);
    sock.paymentResponse = (jid, requestId, status, transactionId) => sock.payment.sendPaymentResponse(jid, requestId, status, transactionId);
    sock.paymentGet = (requestId) => sock.payment.getPaymentRequest(requestId);
    sock.paymentList = () => sock.payment.getAllPaymentRequests();

    // WAM
    sock.wamRecord = (metric) => sock.wam.record(metric);
    sock.wamGetStats = () => sock.wam.getStats();
    sock.wamGetMetrics = (filter) => sock.wam.getMetrics(filter);
    sock.wamFlush = () => sock.wam.flush();

    // Media Pipeline
    sock.mediaDownload = (message, options) => sock.mediaPipeline.downloadMedia(message, options);
    sock.mediaUpload = (buffer, mediaType, options) => sock.mediaPipeline.uploadMedia(buffer, mediaType, options);
    sock.mediaCacheStats = () => sock.mediaPipeline.getCacheStats();
    sock.mediaCacheClear = () => sock.mediaPipeline.clearCache();

    // Newsletter
    sock.sendNewsletterStatus = (0, newsletter_status_1.makeNewsletterStatusSender)(sock, newConfig);
    sock.sendNewsletterStatusReaction = (0, newsletter_status_1.makeNewsletterStatusReactionSender)(sock);
    sock.revokeNewsletterStatus = (0, newsletter_status_1.makeNewsletterStatusRevokeSender)(sock);
    sock.getNewsletterStatuses = (0, newsletter_status_1.makeNewsletterStatusFetcher)(sock);
    sock.getNewsletterStatusUpdates = (0, newsletter_status_1.makeNewsletterStatusUpdatesFetcher)(sock);

    sock.ev.on("messages.upsert", (payload) => {
        const msgs = payload?.messages ?? [];
        for (const m of msgs) {
            if (m?.key?.id && sock.messages.isDuplicate(m.key.id))
                m._waDuplicate = true;
        }
    });
    return sock;
};
exports.default = makeWASocket;
