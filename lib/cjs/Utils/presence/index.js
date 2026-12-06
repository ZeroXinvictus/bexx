"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makePresenceEngine = makePresenceEngine;

function makePresenceEngine(sock, config = {}) {
    const { logger } = config;
    const presenceSubscriptions = new Map();
    const presenceState = new Map();
    
    const engine = {
        async subscribePresence(jid) {
            if (presenceSubscriptions.has(jid)) return;
            
            const node = {
                tag: "presence",
                attrs: {
                    to: jid,
                    type: "subscribe"
                }
            };
            
            await sock.sendNode(node);
            presenceSubscriptions.set(jid, { subscribed: true, timestamp: Date.now() });
            logger?.debug(`Subscribed to presence for ${jid}`);
        },
        
        async unsubscribePresence(jid) {
            if (!presenceSubscriptions.has(jid)) return;
            
            const node = {
                tag: "presence",
                attrs: {
                    to: jid,
                    type: "unsubscribe"
                }
            };
            
            await sock.sendNode(node);
            presenceSubscriptions.delete(jid);
            presenceState.delete(jid);
            logger?.debug(`Unsubscribed from presence for ${jid}`);
        },
        
        async setPresence(jid, presence) {
            const validTypes = ["available", "unavailable", "composing", "recording", "paused"];
            if (!validTypes.includes(presence)) {
                throw new Error(`Invalid presence type: ${presence}`);
            }
            
            const node = {
                tag: "presence",
                attrs: {
                    to: jid,
                    type: presence
                }
            };
            
            await sock.sendNode(node);
            presenceState.set(jid, { presence, timestamp: Date.now() });
        },
        
        async sendPresence(jid, presence) {
            return this.setPresence(jid, presence);
        },
        
        getPresence(jid) {
            return presenceState.get(jid);
        },
        
        getAllPresences() {
            return Object.fromEntries(presenceState);
        },
        
        isSubscribed(jid) {
            return presenceSubscriptions.has(jid);
        }
    };
    
    sock.ev.on("presence.update", ({ id, presences }) => {
        for (const [jid, presence] of Object.entries(presences)) {
            presenceState.set(jid, { ...presence, timestamp: Date.now() });
        }
        sock.ev.emit("presence.changed", { id, presences });
    });
    
    return engine;
}
