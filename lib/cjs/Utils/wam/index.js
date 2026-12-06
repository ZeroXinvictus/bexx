"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeWAMEngine = makeWAMEngine;
const crypto = require("crypto");

function makeWAMEngine(sock, config = {}) {
    const { logger } = config;
    const metrics = [];
    const maxMetrics = 1000;
    
    const engine = {
        record(metric) {
            const entry = {
                id: crypto.randomBytes(8).toString("hex"),
                timestamp: Date.now(),
                ...metric
            };
            
            metrics.push(entry);
            if (metrics.length > maxMetrics) {
                metrics.shift();
            }
            
            return entry;
        },
        
        recordMessageSent(jid, messageType, size, duration) {
            return this.record({
                type: "message_sent",
                jid,
                messageType,
                size,
                duration
            });
        },
        
        recordMessageReceived(jid, messageType, size) {
            return this.record({
                type: "message_received",
                jid,
                messageType,
                size
            });
        },
        
        recordConnectionEvent(event, duration, success, error) {
            return this.record({
                type: "connection_event",
                event,
                duration,
                success,
                error: error?.message
            });
        },
        
        recordMediaUpload(mediaType, size, duration, success) {
            return this.record({
                type: "media_upload",
                mediaType,
                size,
                duration,
                success
            });
        },
        
        recordMediaDownload(mediaType, size, duration, success) {
            return this.record({
                type: "media_download",
                mediaType,
                size,
                duration,
                success
            });
        },
        
        recordCallEvent(callType, event, duration) {
            return this.record({
                type: "call_event",
                callType,
                event,
                duration
            });
        },
        
        getMetrics(filter = {}) {
            let result = [...metrics];
            
            if (filter.type) {
                result = result.filter(m => m.type === filter.type);
            }
            if (filter.since) {
                result = result.filter(m => m.timestamp >= filter.since);
            }
            if (filter.limit) {
                result = result.slice(-filter.limit);
            }
            
            return result;
        },
        
        getStats() {
            const byType = {};
            for (const m of metrics) {
                byType[m.type] = (byType[m.type] || 0) + 1;
            }
            return {
                total: metrics.length,
                byType,
                oldest: metrics[0]?.timestamp,
                newest: metrics[metrics.length - 1]?.timestamp
            };
        },
        
        clear() {
            metrics.length = 0;
        },
        
        async flush() {
            if (metrics.length === 0) return;
            
            const node = {
                tag: "iq",
                attrs: {
                    to: "wam@s.whatsapp.net",
                    type: "set",
                    id: sock.generateMessageTag()
                },
                content: [
                    {
                        tag: "metrics",
                        attrs: {},
                        content: metrics.map(m => ({
                            tag: "metric",
                            attrs: {
                                name: m.type,
                                value: JSON.stringify(m),
                                timestamp: m.timestamp.toString()
                            }
                        }))
                    }
                ]
            };
            
            try {
                await sock.sendNode(node);
                logger?.debug(`Flushed ${metrics.length} WAM metrics`);
                this.clear();
            } catch (error) {
                logger?.error("Failed to flush WAM metrics:", error);
            }
        }
    };
    
    const flushTimer = setInterval(() => { engine.flush().catch(() => {}); }, 60000);
    flushTimer.unref?.();
    engine.stop = () => clearInterval(flushTimer);
    
    return engine;
}
