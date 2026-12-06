"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeFakeServer = makeFakeServer;
const EventEmitter = require("events");
const crypto = require("crypto");
const WABinary = require("../WABinary");
const WAProto = require("../../WAProto/index.cjs").proto;

function makeFakeServer(config = {}) {
    const { logger } = config;
    const server = new EventEmitter();
    const connectedClients = new Map();
    const messageQueue = [];
    const contacts = new Map();
    const groups = new Map();
    
    server.start = () => {
        logger?.info("Fake WhatsApp server started");
        return server;
    };
    
    server.stop = () => {
        for (const [id, client] of connectedClients) {
            client.emit("close");
        }
        connectedClients.clear();
        logger?.info("Fake WhatsApp server stopped");
    };
    
    server.createClient = (clientId = crypto.randomBytes(8).toString("hex")) => {
        const client = new EventEmitter();
        client.id = clientId;
        client.authState = { creds: {}, keys: {} };
        client.connected = false;
        
        client.connect = async () => {
            client.connected = true;
            connectedClients.set(clientId, client);
            client.emit("open");
            server.emit("client.connect", client);
            return client;
        };
        
        client.disconnect = () => {
            client.connected = false;
            connectedClients.delete(clientId);
            client.emit("close");
        };
        
        client.sendMessage = async (jid, content, options = {}) => {
            const msgId = crypto.randomBytes(16).toString("hex");
            const message = {
                key: { remoteJid: jid, id: msgId, fromMe: true },
                message: content,
                messageTimestamp: Math.floor(Date.now() / 1000),
                status: "SERVER_ACK"
            };
            messageQueue.push(message);
            client.emit("message.sent", message);
            return message;
        };
        
        client.receiveMessage = (fromJid, content) => {
            const msgId = crypto.randomBytes(16).toString("hex");
            const message = {
                key: { remoteJid: fromJid, id: msgId, fromMe: false },
                message: content,
                messageTimestamp: Math.floor(Date.now() / 1000),
                status: "DELIVERED"
            };
            client.emit("messages.upsert", { messages: [message], type: "notify" });
            return message;
        };
        
        return client;
    };
    
    server.getClient = (clientId) => connectedClients.get(clientId);
    server.getAllClients = () => Array.from(connectedClients.values());
    server.getMessageQueue = () => [...messageQueue];
    server.clearMessageQueue = () => { messageQueue.length = 0; };
    
    server.addContact = (jid, name, notify) => {
        contacts.set(jid, { jid, name, notify, verified: true });
    };
    
    server.getContact = (jid) => contacts.get(jid);
    
    server.createGroup = (subject, participants) => {
        const gid = `${crypto.randomBytes(16).toString("hex")}@g.us`;
        groups.set(gid, { id: gid, subject, participants, created: Date.now() });
        return gid;
    };
    
    server.getGroup = (gid) => groups.get(gid);
    
    return server;
}
