"use strict";
// bexx EventGraph Engine — causal links between socket events.
//
// Instead of a flat log, this builds a directed graph where each event
// node points to the event that caused it. Useful for understanding
// "what triggered this message.upsert?" without reading 500 lines of log.
//
// Usage:
//   const graph = sock.eventGraph;
//   graph.link("connection.update", "app-state.sync", { reason: "reconnect" });
//   graph.link("app-state.sync", "messages.upsert", { msgId: "x" });
//   const chain = graph.chain("messages.upsert");  // reverse-lookup cause
//   const out = graph.export();                      // for visualization

Object.defineProperty(exports, "__esModule", { value: true });
const makeEventGraph = (sock, options = {}) => {
	const nodes = new Map(); // event name → node
	const edges = [];
	const MAX_NODES = 5000;
	let nodeCount = 0;

	const node = (event, data) => {
		if (!nodes.has(event)) {
			nodes.set(event, { event, count: 0, lastTs: 0, samples: [] });
			nodeCount++;
			if (nodeCount > MAX_NODES) {
				// evict oldest (simple: just cap the samples array)
				for (const n of nodes.values()) {
					if (n.samples.length > 10)
						n.samples.length = 10;
				}
			}
		}
		const n = nodes.get(event);
		n.count++;
		n.lastTs = Date.now();
		if (n.samples.length < 5 && data)
			n.samples.push({ ts: Date.now(), ...data });
		return n;
	};

	// #6: link two events (causal)
	const link = (fromEvent, toEvent, data = {}) => {
		node(fromEvent);
		node(toEvent);
		edges.push({ from: fromEvent, to: toEvent, ts: Date.now(), data });
	};

	// reverse-lookup: what caused event X?
	const chain = (event, depth = 10) => {
		const out = [];
		const walk = (ev, d) => {
			if (d <= 0)
				return;
			const incoming = edges.filter(e => e.to === ev).slice(-3);
			for (const e of incoming) {
				out.push({ from: e.from, to: e.to, ts: e.ts, data: e.data });
				walk(e.from, d - 1);
			}
		};
		walk(event, depth);
		return out;
	};

	// forward: what does event X trigger?
	const triggers = (event, depth = 10) => {
		const out = [];
		const walk = (ev, d) => {
			if (d <= 0)
				return;
			const outgoing = edges.filter(e => e.from === ev).slice(-3);
			for (const e of outgoing) {
				out.push({ from: e.from, to: e.to, ts: e.ts, data: e.data });
				walk(e.to, d - 1);
			}
		};
		walk(event, depth);
		return out;
	};

	// auto-link: watch sock.ev and link consecutive events
	const autoLink = (events = []) => {
		if (!sock?.ev)
			return;
		const unsubs = [];
		const last = new Map(); // event → timestamp
		for (const ev of events) {
			const handler = (data) => {
				// link from the most recent other event
				for (const [other, ts] of last) {
					if (other !== ev && Date.now() - ts < 5000) {
						link(other, ev, { data: safeData(data) });
					}
				}
				last.set(ev, Date.now());
				// keep bounded
				if (last.size > 20) {
					const keys = [...last.keys()];
					last.delete(keys[0]);
				}
			};
			sock.ev.on(ev, handler);
			unsubs.push(() => sock.ev.off(ev, handler));
		}
		return () => unsubs.forEach(u => u());
	};

	const safeData = (d) => {
		if (!d || typeof d !== "object")
			return d;
		// redact sensitive fields
		const out = {};
		for (const [k, v] of Object.entries(d)) {
			if (k === "creds" || k === "keys" || k === "secret" || k === "token")
				out[k] = "[REDACTED]";
			else
				out[k] = typeof v === "string" && v.length > 100 ? v.slice(0, 100) + "…" : v;
		}
		return out;
	};

	// export for visualization (e.g. cytoscape.js, d3)
	const exportGraph = () => ({
		nodes: [...nodes.entries()].map(([name, n]) => ({
			id: name,
			label: name,
			count: n.count,
			lastTs: n.lastTs
		})),
		edges: edges.map((e, i) => ({
			id: i,
			source: e.from,
			target: e.to,
			ts: e.ts
		}))
	});

	const clear = () => {
		nodes.clear();
		edges.length = 0;
		nodeCount = 0;
	};

	return {
		link,
		chain,
		triggers,
		autoLink,
		node,
		export: exportGraph,
		clear,
		get nodeCount() {
			return nodeCount;
		},
		get edgeCount() {
			return edges.length;
		}
	};
};

exports.makeEventGraph = makeEventGraph;
