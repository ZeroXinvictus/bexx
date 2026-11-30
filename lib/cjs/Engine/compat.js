"use strict";
// bexx Compatibility Layer — stable API facade over internal Baileys/bexx
// changes. Plus a fluent query builder and controlled plugin access.
//
// Usage:
//   const compat = sock.compat;
//   await compat.send(jid, "hello");                    // stable send
//   await compat.message(jid, { text: "hi" });          // stable message
//   await compat.protocol.query({ tag: "iq", attrs: {} }).execute();  // fluent
//   const api = compat.pluginApi();                      // controlled access

Object.defineProperty(exports, "__esModule", { value: true });
const makeCompatEngine = (sock, options = {}) => {
	// #12: fluent query builder
	const queryBuilder = (node) => {
		const state = {
			node,
			timeout: null,
			build() {
				return state.node;
			},
			tag(t) {
				state.node.tag = t;
				return state;
			},
			attrs(a) {
				if (!state.node.attrs)
					state.node.attrs = {};
				Object.assign(state.node.attrs, a);
				return state;
			},
			child(c) {
				if (!state.node.content)
					state.node.content = [];
				state.node.content.push(typeof c === "string" ? c : c.tag ? c : { tag: c.tag, attrs: c.attrs ?? {}, content: c.content ?? [] });
				return state;
			},
			Timeout(ms) {
				state.timeout = ms;
				return state;
			},
			async execute() {
				return sock.query(state.node, state.timeout);
			}
		};
		return state;
	};

	// #11: stable API facade
	const stable = {
		send: (jid, content, opts = {}) => {
			// normalize: string → conversation, object → pass through
			const c = typeof content === "string" ? { conversation: content } : content;
			return sock.sendMessage(jid, c, opts);
		},
		message: (jid, content, opts = {}) => {
			return sock.sendMessage(jid, content, opts);
		},
		protocol: {
			query: (node) => queryBuilder(node),
			raw: (node, timeoutMs) => sock.query(node, timeoutMs),
			sendNode: (node) => sock.sendNode(node),
			recvNode: (node) => sock.recvNode?.(node)
		},
		// passthroughs that plugins commonly need
		getGroupMetadata: (jid) => sock.groupMetadata(jid),
		getProfilePicture: (jid) => sock.profilePictureUrl?.(jid, "image"),
		on: (event, fn) => sock.ev.on(event, fn),
		off: (event, fn) => sock.ev.off(event, fn)
	};

	// #29: controlled plugin access
	const pluginApi = () => {
		return {
			// read-only access
			socket: {
				ev: sock.ev,
				user: sock.user,
				userId: sock.user?.id,
				connectionState: () => sock.ws?.isOpen ? "open" : "closed",
				authState: {
					get creds() {
						// expose only safe fields
						const c = sock.authState?.creds ?? {};
						return {
							me: c.me,
							registered: c.registered,
							pairingCode: c.pairingCode
						};
					}
				}
			},
			// engines
			protocol: sock.protocol,
			trace: sock.trace,
			hooks: sock.hooks,
			diagnostics: sock.diagnostics,
			metrics: () => sock.trace?.metrics?.() ?? {},
			queue: sock.queue,
			// controlled send (goes through stable facade)
			send: stable.send,
			// lifecycle hooks
			hooks: sock.hooks,
			version: "1.0"
		};
	};

	return {
		...stable,
		pluginApi,
		queryBuilder
	};
};

exports.makeCompatEngine = makeCompatEngine;
