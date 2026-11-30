"use strict";
// bexx Trace Engine — distributed-style tracing for WA message lifecycle,
// filterable timeline, message correlation, performance profiler, and metrics.
//
// One engine because all of these read from the same event stream and share
// the same bounded ring-buffer storage.
//
// Usage:
//   const trace = sock.trace;
//   trace.start("sendMessage", { jid, msgId });
//   trace.span("encrypt");
//   trace.end();
//   trace.timeline({ filter: "messages.upsert" });
//   trace.correlate(msgId);
//   trace.metrics();
//   trace.profile("message-processing");

Object.defineProperty(exports, "__esModule", { value: true });
const RING_SIZE = 10000;

const makeTraceEngine = (sock, options = {}) => {
	const ring = [];
	let head = 0;
	const traces = new Map();
	const spans = [];
	const metrics = {
		messagesReceived: 0,
		messagesSent: 0,
		protocolNodes: 0,
		queryCount: 0,
		reconnectCount: 0,
		decryptFailures: 0,
		sendFailures: 0,
		retryCount: 0
	};
	let activeTrace = null;
	let activeSpans = [];
	const startedAt = Date.now();

	const push = (entry) => {
		entry.ts = entry.ts ?? Date.now();
		if (ring.length < RING_SIZE)
			ring.push(entry);
		else {
			ring[head] = entry;
			head = (head + 1) % RING_SIZE;
		}
	};

	const traceId = () => "bexx_" + Math.random().toString(36).slice(2, 12);

	const start = (operation, data = {}) => {
		const id = traceId();
		const entry = {
			id,
			operation,
			data,
			startedAt: Date.now(),
			spans: [],
			status: "ok",
			error: null
		};
		traces.set(id, entry);
		activeTrace = entry;
		activeSpans = entry.spans;
		push({ kind: "trace-start", traceId: id, operation, data });
		return id;
	};

	const span = (name, data = {}) => {
		if (!activeTrace)
			return null;
		const s = { name, data, startedAt: Date.now(), endedAt: null, status: "ok" };
		activeSpans.push(s);
		push({ kind: "span", traceId: activeTrace.id, span: name, data });
		return s;
	};

	const endSpan = (spanRef) => {
		if (spanRef)
			spanRef.endedAt = Date.now();
	};

	const end = (status = "ok", error = null) => {
		if (activeTrace) {
			activeTrace.status = status;
			activeTrace.error = error;
			activeTrace.endedAt = Date.now();
			push({ kind: "trace-end", traceId: activeTrace.id, status, error: error?.message ?? null });
			activeTrace = null;
			activeSpans = [];
		}
	};

	const fail = (err) => {
		if (activeTrace)
			activeTrace.error = err?.message ?? String(err);
		end("error", err?.message ?? String(err));
		if (err?.message?.includes("decrypt") || err?.code === "DECRYPT_FAIL")
			metrics.decryptFailures++;
		if (err?.message?.includes("send") || err?.code === "SEND_FAIL")
			metrics.sendFailures++;
	};

	const correlate = (msgId) => {
		const out = { msgId, events: [] };
		for (const entry of ring) {
			const match =
				entry.data?.msgId === msgId ||
				entry.data?.key?.id === msgId ||
				entry.data?.id === msgId ||
				entry.data?.operation === msgId;
			if (match)
				out.events.push(entry);
		}
		return out;
	};

	const timeline = (filter = {}) => {
		let out = ring;
		if (filter.event)
			out = out.filter(e => e.kind === filter.event || e.operation === filter.event || e.tag === filter.event);
		if (filter.jid)
			out = out.filter(e => e.data?.jid === filter.jid || e.data?.remoteJid === filter.jid);
		if (filter.msgId)
			out = out.filter(e => e.data?.msgId === filter.msgId || e.data?.id === filter.msgId);
		if (filter.traceId)
			out = out.filter(e => e.traceId === filter.traceId);
		if (filter.error)
			out = out.filter(e => e.kind === "trace-end" && e.status === "error");
		if (filter.from)
			out = out.filter(e => e.ts >= filter.from);
		if (filter.to)
			out = out.filter(e => e.ts <= filter.to);
		if (filter.limit)
			out = out.slice(-filter.limit);
		return out;
	};

	const profile = (operationName) => {
		const entry = traces.get(operationName) ?? { spans: [] };
		const out = { operation: operationName, totalMs: 0, spans: [] };
		for (const s of entry.spans ?? []) {
			const dur = s.endedAt ? s.endedAt - s.startedAt : null;
			out.spans.push({ name: s.name, ms: dur, status: s.status });
			if (dur != null)
				out.totalMs += dur;
		}
		return out;
	};

	// auto-increment metrics on socket events
	if (sock?.ev) {
		sock.ev.on("messages.upsert", () => { metrics.messagesReceived++; });
		sock.ev.on("connection.update", ({ connection }) => {
			if (connection === "close")
				metrics.reconnectCount++;
		});
	}

	return {
		start,
		span,
		endSpan,
		end,
		fail,
		correlate,
		timeline,
		profile,
		metrics: () => ({ ...metrics, uptimeMs: Date.now() - startedAt }),
		get ring() {
			return ring;
		},
		get traces() {
			return traces;
		}
	};
};

exports.makeTraceEngine = makeTraceEngine;
