"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeCallingEngine = makeCallingEngine;
const crypto = require("crypto");
const WABinary = require("../../WABinary");
const WAProto = require("../../../WAProto/index.cjs").proto;

function makeCallingEngine(sock, config = {}) {
    const { logger } = config;
    const activeCalls = new Map();
    const callCallbacks = new Map();
    
    const engine = {
        async makeCall(jid, callType = "audio") {
            const callId = crypto.randomBytes(16).toString("hex");
            const offer = await generateOffer(callType);
            
            const callNode = {
                tag: "call",
                attrs: {
                    to: jid,
                    id: callId,
                    type: "offer",
                    call_type: callType === "video" ? "video" : "audio"
                },
                content: [
                    {
                        tag: "offer",
                        attrs: {},
                        content: offer
                    }
                ]
            };
            
            const promise = new Promise((resolve, reject) => {
                callCallbacks.set(callId, { resolve, reject, startTime: Date.now() });
            });
            
            await sock.sendNode(callNode);
            return { callId, promise };
        },
        
        async acceptCall(callId, callType = "audio") {
            const call = activeCalls.get(callId);
            if (!call) throw new Error("Call not found");
            
            const answer = await generateAnswer(call.offer, callType);
            
            const callNode = {
                tag: "call",
                attrs: {
                    to: call.from,
                    id: callId,
                    type: "accept",
                    call_type: callType === "video" ? "video" : "audio"
                },
                content: [
                    {
                        tag: "answer",
                        attrs: {},
                        content: answer
                    }
                ]
            };
            
            await sock.sendNode(callNode);
            call.status = "accepted";
        },
        
        async rejectCall(callId) {
            const call = activeCalls.get(callId);
            if (!call) throw new Error("Call not found");
            
            const callNode = {
                tag: "call",
                attrs: {
                    to: call.from,
                    id: callId,
                    type: "reject"
                }
            };
            
            await sock.sendNode(callNode);
            activeCalls.delete(callId);
        },
        
        async endCall(callId) {
            const call = activeCalls.get(callId);
            if (!call) throw new Error("Call not found");
            
            const callNode = {
                tag: "call",
                attrs: {
                    to: call.from,
                    id: callId,
                    type: "terminate"
                }
            };
            
            await sock.sendNode(callNode);
            activeCalls.delete(callId);
        },
        
        onCallEvent(handler) {
            sock.ev.on("call", handler);
        },
        
        getActiveCalls() {
            return Array.from(activeCalls.values());
        }
    };
    
    sock.ev.on("call", async (callEvent) => {
        const { callId, from, type, offer, answer } = callEvent;
        
        if (type === "offer") {
            activeCalls.set(callId, { callId, from, offer, status: "ringing", startTime: Date.now() });
            sock.ev.emit("call.incoming", { callId, from, offer, callType: callEvent.call_type });
        } else if (type === "accept") {
            const call = activeCalls.get(callId);
            if (call) {
                call.answer = answer;
                call.status = "connected";
                const cb = callCallbacks.get(callId);
                if (cb) { cb.resolve(call); callCallbacks.delete(callId); }
            }
        } else if (type === "reject" || type === "terminate") {
            const call = activeCalls.get(callId);
            if (call) {
                call.status = "ended";
                const cb = callCallbacks.get(callId);
                if (cb) { cb.reject(new Error("Call rejected/ended")); callCallbacks.delete(callId); }
            }
            activeCalls.delete(callId);
        }
    });
    
    return engine;
}

async function generateOffer(callType) {
    return Buffer.from("mock-offer-" + callType);
}

async function generateAnswer(offer, callType) {
    return Buffer.from("mock-answer-" + callType);
}
