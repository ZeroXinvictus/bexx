"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeChatModificationEngine = makeChatModificationEngine;
const WABinary = require("../../WABinary");

function makeChatModificationEngine(sock, config = {}) {
    const { logger } = config;
    
    const engine = {
        async archiveChat(jid, archive = true) {
            const node = {
                tag: "chat",
                attrs: {
                    jid,
                    archive: archive ? "true" : "false"
                }
            };
            await sock.sendNode(node);
            logger?.debug(`${archive ? "Archived" : "Unarchived"} chat ${jid}`);
        },
        
        async pinChat(jid, pin = true) {
            const node = {
                tag: "chat",
                attrs: {
                    jid,
                    pin: pin ? "true" : "false"
                }
            };
            await sock.sendNode(node);
            logger?.debug(`${pin ? "Pinned" : "Unpinned"} chat ${jid}`);
        },
        
        async muteChat(jid, mute = true, duration = 86400) {
            const node = {
                tag: "chat",
                attrs: {
                    jid,
                    mute: mute ? "true" : "false",
                    mute_duration: mute ? duration.toString() : "0"
                }
            };
            await sock.sendNode(node);
            logger?.debug(`${mute ? "Muted" : "Unmuted"} chat ${jid} for ${duration}s`);
        },
        
        async markChatRead(jid, read = true) {
            const node = {
                tag: "chat",
                attrs: {
                    jid,
                    read: read ? "true" : "false"
                }
            };
            await sock.sendNode(node);
        },
        
        async deleteChat(jid) {
            const node = {
                tag: "chat",
                attrs: {
                    jid,
                    delete: "true"
                }
            };
            await sock.sendNode(node);
            logger?.debug(`Deleted chat ${jid}`);
        },
        
        async clearChat(jid) {
            const node = {
                tag: "clear_chat",
                attrs: {
                    jid,
                    type: "all"
                }
            };
            await sock.sendNode(node);
            logger?.debug(`Cleared chat ${jid}`);
        },
        
        async starMessage(messageKey, star = true) {
            const node = {
                tag: "star",
                attrs: {
                    jid: messageKey.remoteJid,
                    id: messageKey.id,
                    star: star ? "true" : "false"
                }
            };
            await sock.sendNode(node);
        },
        
        async getChatModification(jid) {
            const node = {
                tag: "chat",
                attrs: {
                    jid,
                    query: "modification"
                }
            };
            return sock.query(node);
        }
    };
    
    return engine;
}
