"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makePaymentEngine = makePaymentEngine;
const crypto = require("crypto");
const WAProto = require("../../../WAProto/index.cjs").proto;

function makePaymentEngine(sock, config = {}) {
    const { logger } = config;
    const paymentRequests = new Map();
    
    const engine = {
        async sendPaymentRequest(jid, amount, currency = "IDR", note = "", merchantId = "") {
            const requestId = crypto.randomBytes(16).toString("hex");
            const request = {
                id: requestId,
                to: jid,
                amount,
                currency,
                note,
                merchantId,
                status: "pending",
                createdAt: Date.now()
            };
            
            paymentRequests.set(requestId, request);
            
            const content = {
                paymentRequestMessage: {
                    requestId,
                    amount: { value: amount, currency },
                    note,
                    merchantId,
                    expiry: Math.floor(Date.now() / 1000) + 3600
                }
            };
            
            await sock.sendMessage(jid, content);
            logger?.debug(`Sent payment request ${requestId} to ${jid}`);
            return request;
        },
        
        async sendPaymentResponse(jid, requestId, status, transactionId = "") {
            const request = paymentRequests.get(requestId);
            if (!request) throw new Error("Payment request not found");
            
            const content = {
                paymentResponseMessage: {
                    requestId,
                    status,
                    transactionId,
                    timestamp: Math.floor(Date.now() / 1000)
                }
            };
            
            await sock.sendMessage(jid, content);
            request.status = status;
            request.transactionId = transactionId;
            request.respondedAt = Date.now();
            
            logger?.debug(`Sent payment response for ${requestId}: ${status}`);
            return request;
        },
        
        async getPaymentRequest(requestId) {
            return paymentRequests.get(requestId);
        },
        
        getAllPaymentRequests() {
            return Array.from(paymentRequests.values());
        },
        
        async handlePaymentEvent(event) {
            const { requestId, status, transactionId } = event;
            const request = paymentRequests.get(requestId);
            if (request) {
                request.status = status;
                request.transactionId = transactionId;
                request.respondedAt = Date.now();
                sock.ev.emit("payment.update", request);
            }
        }
    };
    
    sock.ev.on("payment.update", (event) => {
        engine.handlePaymentEvent(event);
    });
    
    return engine;
}
