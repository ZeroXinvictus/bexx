"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const makeDiagnosticsEngine = (sock, options = {}) => {
	const startedAt = Date.now();
	let lastEventTs = 0;
	let lastEventName = null;
	if (sock?.ev) {
		const onEvent = (event, data) => {
			lastEventTs = Date.now();
			lastEventName = event;
		};
		sock.ev.on("messages.upsert", onEvent);
		sock.ev.on("messages.update", onEvent);
		sock.ev.on("connection.update", onEvent);
	}
	const connectionState = () => {
		if (!sock?.ws)
			return "unknown";
		if (sock.ws.isOpen)
			return "open";
		return "closed";
	};
	const authState = () => {
		const creds = sock?.authState?.creds;
		if (!creds)
			return "none";
		if (creds.me?.id)
			return "paired";
		if (creds.registered)
			return "registered";
		return "unpaired";
	};
	const snapshot = () => ({
		timestamp: new Date().toISOString(),
		connection: connectionState(),
		uptimeMs: Date.now() - startedAt,
		reconnects: sock?.stability?.health?.()?.retries ?? 0,
		lastEvent: lastEventName,
		lastEventTs: lastEventTs ? new Date(lastEventTs).toISOString() : null,
		authState: authState(),
		signalSessions: Object.keys(sock?.authState?.keys?.sessions ?? {}).length
	});
	const capabilities = () => ({
		proto: !!sock?.authState,
		rawNode: !!sock?.sendNode,
		query: !!sock?.query,
		ev: !!sock?.ev,
		stealth: !!sock?.stealth,
		viewOnce: !!sock?.viewOnce,
		rich: !!sock?.rich,
		media: !!sock?.media,
		queue: !!sock?.queue,
		schedule: !!sock?.schedule,
		inspector: !!sock?.inspector,
		doctor: !!sock?.doctor,
		protocol: !!sock?.protocol,
		trace: !!sock?.trace,
		diagnostics: true
	});
	const report = () => ({
		snapshot: snapshot(),
		capabilities: capabilities(),
		stability: sock?.stability?.health?.() ?? null,
		queue: sock?.queue?.metrics?.() ?? null,
		traceMetrics: sock?.trace?.metrics?.() ?? null,
		stealth: sock?.stealth?.status?.() ?? null
	});
	return {
		snapshot,
		capabilities,
		report
	};
};
exports.makeDiagnosticsEngine = makeDiagnosticsEngine;
