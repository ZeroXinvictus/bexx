"use strict";
// bexx Diagnostics Engine — session health, snapshot, runtime diagnostics,
// and capability detection.
//
// Usage:
//   const diag = sock.diagnostics;
//   const health = diag.health();       // READY | DEGRADED | RECOVERING | ERROR
//   const snap = diag.snapshot();       // metadata dump (no private keys)
//   const caps = diag.capabilities();   // feature detection
//   const report = diag.report();       // full diagnostic report

Object.defineProperty(exports, "__esModule", { value: true });
const HEALTH_STATES = Object.freeze({
	READY: "READY",
	DEGRADED: "DEGRADED",
	RECOVERING: "RECOVERING",
	ERROR: "ERROR"
});

const makeDiagnosticsEngine = (sock, options = {}) => {
	const startedAt = Date.now();
	let reconnectCount = 0;
	let lastEventTs = 0;
	let lastEventName = null;
	let pendingQueries = 0;
	let pendingAcks = 0;
	let decryptFailures = 0;
	let sendFailures = 0;

	// track socket events
	if (sock?.ev) {
		const onEvent = (event, data) => {
			lastEventTs = Date.now();
			lastEventName = event;
			if (event === "connection.update") {
				if (data?.connection === "close")
					reconnectCount++;
			}
			if (event === "messages.upsert") {
				// count
			}
		};
		sock.ev.on("connection.update", onEvent);
		for (const e of ["messages.upsert", "messages.update"]) {
			sock.ev.on(e, onEvent);
		}
	}

	const connectionState = () => {
		if (!sock?.ws)
			return "unknown";
		if (sock.ws.isOpen)
			return "open";
		if (sock.ws.readyState === 2)
			return "closing";
		return "closed";
	};

	const authState = () => {
		if (!sock?.authState?.creds)
			return "none";
		const creds = sock.authState.creds;
		if (creds.me?.id)
			return "paired";
		if (creds.registered)
			return "registered";
		return "unpaired";
	};

	const signalState = () => {
		if (!sock?.authState?.keys)
			return "none";
		const keys = sock.authState.keys;
		const sessionCount = Object.keys(keys.sessions ?? {}).length;
		if (sessionCount > 0)
			return `active (${sessionCount} sessions)`;
		return "idle";
	};

	const health = () => {
		const state = connectionState();
		const uptime = Date.now() - startedAt;
		const staleMs = lastEventTs ? Date.now() - lastEventTs : uptime;

		if (state === "closed" && sock?.stability?.health()?.reconnecting)
			return { state: HEALTH_STATES.RECOVERING, detail: "reconnecting", uptimeMs: uptime, staleMs };
		if (state === "closed")
			return { state: HEALTH_STATES.ERROR, detail: "socket closed", uptimeMs: uptime, staleMs };
		if (staleMs > 120_000)
			return { state: HEALTH_STATES.DEGRADED, detail: `no events for ${Math.round(staleMs / 1000)}s`, uptimeMs: uptime, staleMs };
		if (sendFailures > 10 && sendFailures > (pendingAcks ?? 0) * 2)
			return { state: HEALTH_STATES.DEGRADED, detail: "high send failure rate", uptimeMs: uptime, staleMs };
		return { state: HEALTH_STATES.READY, detail: "operational", uptimeMs: uptime, staleMs };
	};

	// #16: snapshot — no private keys, no credentials
	const snapshot = () => ({
		timestamp: new Date().toISOString(),
		connection: connectionState(),
		uptimeMs: Date.now() - startedAt,
		pendingQueries,
		pendingAcks,
		reconnectCount,
		lastEvent: lastEventName,
		lastEventTs: lastEventTs ? new Date(lastEventTs).toISOString() : null,
		authState: authState(),
		signalState: signalState(),
		decryptFailures,
		sendFailures,
		stability: sock?.stability?.health?.() ?? null
	});

	// #28: capability detection
	const capabilities = () => {
		const caps = {
			waProto: !!sock?.authState,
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
			harness: false,
			protocol: !!sock?.protocol,
			trace: !!sock?.trace,
			hooks: !!sock?.hooks,
			diagnostics: true
		};
		return caps;
	};

	// #34: full diagnostic report
	const report = () => ({
		health: health(),
		snapshot: snapshot(),
		capabilities: capabilities(),
		engines: {
			queue: sock?.queue?.metrics?.() ?? null,
			health: sock?.stability?.health?.() ?? null,
			stealth: sock?.stealth?.status?.() ?? null,
			metrics: sock?.trace?.metrics?.() ?? null
		}
	});

	return {
		health,
		snapshot,
		capabilities,
		report,
		// internal counters (for trace engine to update)
		setCounters(counters) {
			if (counters.pendingQueries != null)
				pendingQueries = counters.pendingQueries;
			if (counters.pendingAcks != null)
				pendingAcks = counters.pendingAcks;
			if (counters.decryptFailures != null)
				decryptFailures = counters.decryptFailures;
			if (counters.sendFailures != null)
				sendFailures = counters.sendFailures;
		}
	};
};

exports.makeDiagnosticsEngine = makeDiagnosticsEngine;
