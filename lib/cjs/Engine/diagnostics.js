"use strict";
// bexx Diagnostics Engine — session snapshot, capability detection, and
// unified diagnostic report. Does NOT duplicate stability.health() — it
// calls into it. The value here is the unified report that combines
// stability + trace + queue metrics into one object.
//
// Usage:
//   const diag = sock.diagnostics;
//   const snap = diag.snapshot();     // metadata dump (no private keys)
//   const caps = diag.capabilities(); // feature detection
//   const report = diag.report();     // full diagnostic report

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

	// #16: snapshot — safe metadata, no private keys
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

	// #28: capability detection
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

	// #34: unified report — combines stability + trace + queue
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
