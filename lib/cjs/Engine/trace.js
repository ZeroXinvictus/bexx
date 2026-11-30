"use strict";
// bexx Trace Engine — auto-instrumented message lifecycle tracing, filterable
// timeline, correlation, and metrics. Unlike a manual trace API, this hooks
// into the socket's send/recv pipeline so every message is automatically
// traced without user code.
//
// The engine attaches to:
//   - sock.sendMessage (outbound) → auto trace.start("send") on entry,
//     trace.end on resolve/reject
//   - sock.ev "messages.upsert" (inbound) → auto trace.start("recv")
//   - sock.ev "connection.update" → reconnect counter
//
// Usage:
//   const trace = sock.trace;
//   // No manual calls needed — every send/receive is auto-traced.
//   trace.timeline({ limit: 50 });              // last 50 events
//   trace.timeline({ jid: "user@s.whatsapp.net" }); // per-JID filter
//   trace.correlate("msgId");                   // full lifecycle of one msg
//   trace.metrics();                             // counters
//   trace.profile();                             // per-operation timing

Object.defineProperty(exports, "__esModule", { value: true });

const RING_SIZE = 10000;

const makeTraceEngine = (sock, options = {}) => {
	const ring = [];
	const metrics = {
		messagesReceived: 0,
		messagesSent: 0,
		protocolNodes: 0,
		reconnectCount: 0,
		decryptFailures: 0,
		sendFailures: 0,
		retryCount: 0
	};
	const startedAt = Date.now();
	const traces = new Map();

	const push = (entry) => {
		entry.ts = entry.ts ?? Date.now();
		if (ring.length < RING_SIZE)
			ring.push(entry);
		else
			ring.shift();
	};

	const traceIdGen = () => "bexx_" + Math.random().toString(36).slice(2, 12);

	const start = (operation, data = {}) => {
		const id = traceIdGen();
		const entry = {
			id,
			operation,
			data: { ...data },
			startedAt: Date.now(),
			endedAt: null,
			status: "ok",
			error: null
		};
		traces.set(id, entry);
		push({ kind: "start", traceId: id, operation, data: entry.data });
		return id;
	};

	const end = (id, status = "ok", error = null) => {
		const entry = traces.get(id);
		if (!entry)
			return;
		entry.endedAt = Date.now();
		entry.status = status;
		entry.error = error ? (error.message ?? String(error)) : null;
		push({ kind: "end", traceId: id, status, error: entry.error });
		const dur = entry.endedAt - entry.startedAt;
		if (status === "error") {
			if (entry.operation === "send")
				metrics.sendFailures++;
			if (entry.operation === "recv")
				metrics.decryptFailures++;
		}
		else if (entry.operation === "send") {
			metrics.messagesSent++;
		}
		else if (entry.operation === "recv") {
			metrics.messagesReceived++;
		}
	};

	// --- Auto-instrument: wrap sock.sendMessage ---
	const origSend = sock.sendMessage?.bind(sock);
	if (origSend) {
		sock.sendMessage = async (jid, content, opts = {}) => {
			const msgId = opts?.messageId ?? traceIdGen();
			const tid = start("send", { jid, msgId, tag: content?.tag });
			push({ kind: "protocol-node", traceId: tid, tag: content?.tag ?? "unknown" });
			metrics.protocolNodes++;
			try {
				const result = await origSend(jid, content, opts);
				end(tid, "ok");
				return result;
			}
			catch (err) {
				end(tid, "error", err);
				throw err;
			}
		};
	}

	// --- Auto-instrument: inbound events ---
	if (sock?.ev) {
		sock.ev.on("messages.upsert", (payload) => {
			const msgs = payload?.messages ?? [];
			for (const m of msgs) {
				const tid = start("recv", { jid: m?.key?.remoteJid, msgId: m?.key?.id, type: m?.msgType });
				// Auto-end: inbound messages are processed synchronously
				end(tid, "ok");
			}
		});
		sock.ev.on("connection.update", ({ connection }) => {
			if (connection === "close")
				metrics.reconnectCount++;
		});
	}

	const correlate = (msgId) => {
		const out = { msgId, events: [] };
		for (const entry of ring) {
			const match =
				entry.data?.msgId === msgId ||
				entry.data?.key?.id === msgId ||
				entry.data?.id === msgId;
			if (match)
				out.events.push(entry);
		}
		return out;
	};

	const timeline = (filter = {}) => {
		let out = ring;
		if (filter.event)
			out = out.filter(e => e.kind === filter.event || e.operation === filter.event);
		if (filter.jid)
			out = out.filter(e => e.data?.jid === filter.jid);
		if (filter.msgId)
			out = out.filter(e => e.data?.msgId === filter.msgId);
		if (filter.traceId)
			out = out.filter(e => e.traceId === filter.traceId);
		if (filter.error)
			out = out.filter(e => e.kind === "end" && e.status === "error");
		if (filter.from)
			out = out.filter(e => e.ts >= filter.from);
		if (filter.to)
			out = out.filter(e => e.ts <= filter.to);
		if (filter.limit)
			out = out.slice(-filter.limit);
		return out;
	};

	const profile = () => {
		const out = { total: 0, byOperation: {} };
		for (const [id, entry] of traces) {
			if (entry.endedAt) {
				const dur = entry.endedAt - entry.startedAt;
				out.total += dur;
				const op = entry.operation;
				if (!out.byOperation[op])
					out.byOperation[op] = { count: 0, totalMs: 0, errors: 0 };
				out.byOperation[op].count++;
				out.byOperation[op].totalMs += dur;
				if (entry.status === "error")
					out.byOperation[op].errors++;
			}
		}
		return out;
	};

	return {
		start,
		end,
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
