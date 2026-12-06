"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeCoordinator = makeCoordinator;
exports.makeMultiSessionCoordinator = makeMultiSessionCoordinator;

function makeCoordinator(config = {}) {
    const { logger, maxConcurrent = 10 } = config;
    const sessions = new Map();
    const sessionQueue = [];
    let activeCount = 0;
    
    const coordinator = {
        async createSession(sessionId, sessionConfig) {
            if (sessions.has(sessionId)) {
                throw new Error(`Session ${sessionId} already exists`);
            }
            
            const session = {
                id: sessionId,
                config: sessionConfig,
                status: "created",
                createdAt: Date.now(),
                sock: null,
                ev: new (require("events").EventEmitter)()
            };
            
            sessions.set(sessionId, session);
            return session;
        },
        
        async startSession(sessionId) {
            const session = sessions.get(sessionId);
            if (!session) throw new Error(`Session ${sessionId} not found`);
            if (session.status === "connected") return session;
            
            if (activeCount >= maxConcurrent) {
                await new Promise(resolve => sessionQueue.push({ sessionId, resolve }));
            }
            
            activeCount++;
            session.status = "connecting";
            
            try {
                const { default: makeWASocket } = require("../Socket/index.js");
                const { makeSqliteStore } = require("../Store/sqlite/index.js");
                
                const store = makeSqliteStore({ filename: `./sessions/${sessionId}.sqlite` });
                session.sock = makeWASocket({ 
                    ...session.config, 
                    auth: { creds: session.config.creds || {}, keys: store },
                    logger: logger?.child({ session: sessionId })
                });
                
                session.sock.ev.on("connection.update", (update) => {
                    if (update.connection === "open") {
                        session.status = "connected";
                    } else if (update.connection === "close") {
                        session.status = "disconnected";
                        activeCount--;
                        this.processQueue();
                    }
                    session.ev.emit("connection.update", update);
                });
                
                session.sock.ev.on("creds.update", async (creds) => {
                    await store.set({ creds: JSON.stringify(creds) });
                });
                
                session.ev.emit("started", session);
                return session;
            } catch (error) {
                activeCount--;
                session.status = "error";
                this.processQueue();
                throw error;
            }
        },
        
        async stopSession(sessionId) {
            const session = sessions.get(sessionId);
            if (!session) return;
            
            if (session.sock) {
                await session.sock.end();
            }
            session.status = "stopped";
            activeCount--;
            this.processQueue();
        },
        
        async deleteSession(sessionId) {
            await this.stopSession(sessionId);
            sessions.delete(sessionId);
        },
        
        getSession(sessionId) {
            return sessions.get(sessionId);
        },
        
        getAllSessions() {
            return Array.from(sessions.values());
        },
        
        getActiveSessions() {
            return Array.from(sessions.values()).filter(s => s.status === "connected");
        },
        
        processQueue() {
            while (sessionQueue.length > 0 && activeCount < maxConcurrent) {
                const { sessionId, resolve } = sessionQueue.shift();
                this.startSession(sessionId).then(resolve).catch(resolve);
            }
        },
        
        async broadcast(message, filter) {
            const targets = filter 
                ? this.getAllSessions().filter(filter)
                : this.getActiveSessions();
            
            const results = await Promise.allSettled(
                targets.map(s => s.sock?.sendMessage(message.to, message.content, message.options))
            );
            return results;
        }
    };
    
    return coordinator;
}

function makeMultiSessionCoordinator(config = {}) {
    const coordinator = makeCoordinator(config);
    const sessionGroups = new Map();
    
    return {
        ...coordinator,
        createGroup(groupId, sessionIds) {
            sessionGroups.set(groupId, new Set(sessionIds));
        },
        getGroup(groupId) {
            return sessionGroups.get(groupId);
        },
        async broadcastToGroup(groupId, message) {
            const sessionIds = sessionGroups.get(groupId);
            if (!sessionIds) throw new Error(`Group ${groupId} not found`);
            
            const sessions = Array.from(sessionIds)
                .map(id => coordinator.getSession(id))
                .filter(s => s?.status === "connected");
            
            return Promise.allSettled(
                sessions.map(s => s.sock.sendMessage(message.to, message.content, message.options))
            );
        }
    };
}
