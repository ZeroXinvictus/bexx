"use strict";
// bexx Protocol Engine — middleware, diff, binary-node utilities, guard, and
// event filtering. One module because they all operate on the same BinaryNode
// structure and share validation primitives.
//
// BinaryNode shape (from WABinary):
//   { tag: string, attrs?: Record<string,string>, content?: (BinaryNode|string|Buffer)[] }
//
// Usage:
//   const proto = sock.protocol;
//   proto.use(async (node, ctx) => { /* inspect/transform/reject */ return node; });
//   proto.guard({ minTag: true, maxDepth: 4, maxSize: 65536 });
//   const diff = proto.diff(oldNode, newNode);
//   const child = proto.find(node, "message", "conversation");
//   const filtered = proto.filterEvents(["messages.upsert", "connection.update"]);

Object.defineProperty(exports, "__esModule", { value: true });
// --- BinaryNode utilities (#13) ---

const findChild = (node, tag, depth = 100) => {
	if (!node || depth <= 0)
		return undefined;
	if (node.tag === tag)
		return node;
	for (const child of node.content ?? []) {
		if (typeof child === "object" && child !== null && child.tag) {
			const found = findChild(child, tag, depth - 1);
			if (found)
				return found;
		}
	}
	return undefined;
};

const findChildren = (node, tag, depth = 100) => {
	const out = [];
	const walk = (n, d) => {
		if (!n || d <= 0)
			return;
		if (n.tag === tag)
			out.push(n);
		for (const c of n.content ?? []) {
			if (typeof c === "object" && c !== null && c.tag)
				walk(c, d - 1);
		}
	};
	walk(node, depth);
	return out;
};

const getAttr = (node, path) => {
	const parts = path.split(".");
	let cur = node;
	for (let i = 0; i < parts.length; i++) {
		if (i === 0) {
			cur = node;
			continue;
		}
		if (i === 1) {
			cur = node.attrs ?? {};
			continue;
		}
		// deeper paths don't apply to attrs
		return undefined;
	}
	return cur?.attrs?.[parts[0]] ?? cur?.[parts[0]];
};

const setAttr = (node, key, value) => {
	if (!node.attrs)
		node.attrs = {};
	node.attrs[key] = String(value);
	return node;
};

const removeChild = (node, tag) => {
	if (!node.content)
		return 0;
	const before = node.content.length;
	node.content = node.content.filter(c => !(typeof c === "object" && c !== null && c.tag === tag));
	return before - node.content.length;
};

const cloneNode = (node) => {
	if (!node)
		return node;
	const out = { tag: node.tag };
	if (node.attrs)
		out.attrs = { ...node.attrs };
	if (node.content) {
		if (Array.isArray(node.content))
			out.content = node.content.map(c => typeof c === "object" && c !== null && c.tag ? cloneNode(c) : c);
		else
			out.content = node.content;
	}
	return out;
};

const mergeNode = (base, overlay) => {
	if (!overlay)
		return base;
	if (!base.attrs && overlay.attrs)
		base.attrs = {};
	if (overlay.attrs) {
		for (const [k, v] of Object.entries(overlay.attrs))
			base.attrs[k] = v;
	}
	if (overlay.content) {
		if (!base.content)
			base.content = [];
		for (const c of overlay.content) {
			if (typeof c === "object" && c !== null && c.tag) {
				const existing = findChild(base, c.tag);
				if (existing)
					mergeNode(existing, c);
				else
					base.content.push(cloneNode(c));
			}
			else {
				base.content.push(c);
			}
		}
	}
	return base;
};

const normalizeNode = (node) => {
	if (!node)
		return node;
	if (!node.attrs)
		node.attrs = {};
	if (!node.content)
		node.content = [];
	// coerce attr values to string (WABinary expects string attrs)
	for (const [k, v] of Object.entries(node.attrs)) {
		if (typeof v !== "string")
			node.attrs[k] = String(v);
	}
	for (const child of node.content) {
		if (typeof child === "object" && child !== null && child.tag)
			normalizeNode(child);
	}
	return node;
};

const nodeDepth = (node) => {
	if (!node?.content || node.content.length === 0)
		return 1;
	let max = 1;
	for (const c of node.content) {
		if (typeof c === "object" && c !== null && c.tag) {
			max = Math.max(max, 1 + nodeDepth(c));
		}
	}
	return max;
};

const nodeSize = (node) => {
	// rough byte estimate: tag + attrs + content length
	let size = (node?.tag?.length ?? 0) + 8;
	if (node?.attrs)
		size += Object.entries(node.attrs).reduce((s, [k, v]) => s + k.length + String(v).length + 4, 0);
	if (node?.content)
		for (const c of node.content) {
			if (typeof c === "object" && c !== null && c.tag)
				size += nodeSize(c);
			else if (Buffer.isBuffer(c))
				size += c.length;
			else if (typeof c === "string")
				size += c.length;
		}
	return size;
};

// --- Protocol Diff (#3) ---

const diffNodes = (oldNode, newNode) => {
	const changes = {
		added: [],
		removed: [],
		changed: [],
		attrs: { added: {}, removed: {}, changed: {} }
	};
	// attr diff
	const oldAttrs = oldNode?.attrs ?? {};
	const newAttrs = newNode?.attrs ?? {};
	for (const k of new Set([...Object.keys(oldAttrs), ...Object.keys(newAttrs)])) {
		if (k in oldAttrs && k in newAttrs && oldAttrs[k] !== newAttrs[k])
			changes.attrs.changed[k] = { from: oldAttrs[k], to: newAttrs[k] };
		else if (!(k in oldAttrs) && k in newAttrs)
			changes.attrs.added[k] = newAttrs[k];
		else if (k in oldAttrs && !(k in newAttrs))
			changes.attrs.removed[k] = oldAttrs[k];
	}
	// tag diff
	if (oldNode?.tag !== newNode?.tag)
		changes.changed.push({ field: "tag", from: oldNode?.tag, to: newNode?.tag });
	// content diff
	const oldTags = (oldNode?.content ?? []).map(c => typeof c === "object" && c !== null ? c.tag : "text");
	const newTags = (newNode?.content ?? []).map(c => typeof c === "object" && c !== null ? c.tag : "text");
	for (const t of new Set([...newTags])) {
		if (!oldTags.includes(t))
			changes.added.push(t);
	}
	for (const t of new Set([...oldTags])) {
		if (!newTags.includes(t))
			changes.removed.push(t);
	}
	return changes;
};

// --- Protocol Guard (#14) ---

const guardNode = (node, rules) => {
	const issues = [];
	if (rules.requireTag && !node?.tag)
		issues.push("missing tag");
	if (rules.maxTagLength && node?.tag?.length > rules.maxTagLength)
		issues.push(`tag exceeds ${rules.maxTagLength} chars`);
	if (rules.maxDepth) {
		const d = nodeDepth(node);
		if (d > rules.maxDepth)
			issues.push(`depth ${d} exceeds max ${rules.maxDepth}`);
	}
	if (rules.maxSize) {
		const s = nodeSize(node);
		if (s > rules.maxSize)
			issues.push(`size ~${s} bytes exceeds max ${rules.maxSize}`);
	}
	if (rules.allowedTags && node?.tag && !rules.allowedTags.includes(node.tag))
		issues.push(`tag "${node.tag}" not in allow-list`);
	if (rules.forbiddenTags?.includes(node?.tag))
		issues.push(`tag "${node?.tag}" is forbidden`);
	return { ok: issues.length === 0, issues, node };
};

// --- Event Filter (#31) ---

const makeEventFilter = (options = {}) => {
	const { allow = null, deny = null, jids = null, tags = null } = options;
	const allowSet = allow ? new Set(allow) : null;
	const denySet = deny ? new Set(deny) : null;
	const jidSet = jids ? new Set(jids) : null;
	const tagSet = tags ? new Set(tags) : null;

	return (event, data) => {
		if (denySet?.has(event))
			return false;
		if (allowSet && !allowSet.has(event))
			return false;
		if (jidSet) {
			const jid = data?.key?.remoteJid ?? data?.jid ?? data?.attrs?.jid;
			if (jid && !jidSet.has(jid))
				return false;
		}
		if (tagSet && data?.tag && !tagSet.has(data.tag))
			return false;
		return true;
	};
};

// --- Middleware (#1) ---

const makeProtocolMiddleware = (sock, options = {}) => {
	const middleware = [];
	let guardRules = null;
	const traceId = () => "bexx_" + Math.random().toString(36).slice(2, 10);

	// wrap sendNode
	const origSendNode = sock.sendNode?.bind(sock);
	if (origSendNode) {
		sock.sendNode = async (node, ...rest) => {
			const ctx = { traceId: traceId(), direction: "out", tag: node?.tag, ts: Date.now() };
			for (const mw of middleware) {
				try {
					const result = await mw(node, ctx);
					if (result === false) {
						ctx.rejected = true;
						return;
					}
					if (result && typeof result === "object" && result.tag)
						node = result;
				}
				catch (err) {
					ctx.error = err?.message ?? String(err);
				}
			}
			if (ctx.rejected)
				return;
			if (guardRules) {
				const check = guardNode(node, guardRules);
				if (!check.ok) {
					sock.logger?.warn?.(`protocol guard: ${check.issues.join(", ")} [${node?.tag}]`);
					return;
				}
			}
			return origSendNode(node, ...rest);
		};
	}

	return {
		// #1: register a middleware
		use(fn) {
			middleware.push(fn);
			return this;
		},
		// #14: set guard rules
		guard(rules) {
			guardRules = rules;
			return this;
		},
		// #3: diff two nodes
		diff: diffNodes,
		// #13: binary-node utilities
		find: findChild,
		findAll: findChildren,
		getAttr,
		setAttr,
		removeChild,
		clone: cloneNode,
		merge: mergeNode,
		normalize: normalizeNode,
		depth: nodeDepth,
		size: nodeSize,
		// #14: validate a node
		validate: (node, rules = guardRules ?? {}) => guardNode(node, rules),
		// #31: event filter factory
		filterEvents: makeEventFilter,
		// #17: error context factory
		makeErrorContext(err, extra = {}) {
			return {
				code: "BEXX_ERR_" + String(err?.code ?? err?.name ?? "UNKNOWN").toUpperCase().replace(/[^A-Z0-9]/g, "_"),
				message: err?.message ?? String(err),
				traceId: traceId(),
				operation: extra.operation,
				nodeTag: extra.nodeTag,
				jid: extra.jid,
				retryable: extra.retryable ?? false,
				cause: err?.cause,
				...extra
			};
		},
		middleware,
		get guardRules() {
			return guardRules;
		}
	};
};

const makeProtocolEngine = makeProtocolMiddleware;
exports.makeProtocolEngine = makeProtocolEngine;

exports.makeProtocolEngine = makeProtocolEngine;
