"use strict";
// bexx Protocol Engine — middleware chain on sendNode, BinaryNode utilities,
// and protocol guard. The middleware wraps the ACTUAL sendNode in socket.js
// (not a post-hoc wrapper), so it intercepts every protocol write.
//
// BinaryNode shape:
//   { tag: string, attrs?: Record<string,string>, content?: (BinaryNode|string|Buffer)[] }

Object.defineProperty(exports, "__esModule", { value: true });

// --- BinaryNode utilities ---

const findChild = (node, tag, depth = 50) => {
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

const nodeDepth = (node) => {
	if (!node?.content || node.content.length === 0)
		return 1;
	let max = 1;
	for (const c of node.content) {
		if (typeof c === "object" && c !== null && c.tag)
			max = Math.max(max, 1 + nodeDepth(c));
	}
	return max;
};

const nodeSize = (node) => {
	let size = (node?.tag?.length ?? 0) + 8;
	if (node?.attrs)
		size += Object.entries(node.attrs).reduce((s, [k, v]) => s + k.length + String(v).length + 4, 0);
	if (node?.content) {
		for (const c of node.content) {
			if (typeof c === "object" && c !== null && c.tag)
				size += nodeSize(c);
			else if (Buffer.isBuffer(c))
				size += c.length;
			else if (typeof c === "string")
				size += c.length;
		}
	}
	return size;
};

const diffNodes = (oldNode, newNode) => {
	const changes = {
		added: [],
		removed: [],
		changed: [],
		attrs: { added: {}, removed: {}, changed: {} }
	};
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
	if (oldNode?.tag !== newNode?.tag)
		changes.changed.push({ field: "tag", from: oldNode?.tag, to: newNode?.tag });
	const oldTags = (oldNode?.content ?? []).map(c => typeof c === "object" && c !== null ? c.tag : "text");
	const newTags = (newNode?.content ?? []).map(c => typeof c === "object" && c !== null ? c.tag : "text");
	for (const t of new Set([...newTags]))
		if (!oldTags.includes(t))
			changes.added.push(t);
	for (const t of new Set([...oldTags]))
		if (!newTags.includes(t))
			changes.removed.push(t);
	return changes;
};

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

const makeProtocolEngine = (sock, options = {}) => {
	const middleware = [];
	let guardRules = null;

	// Wrap sendNode at the socket.js level — this is the single choke point
	// for ALL protocol writes (query, relay, ack, presence, etc.)
	const origSendNode = sock.sendNode?.bind(sock);
	if (origSendNode) {
		sock.sendNode = async (node, ...rest) => {
			const ctx = {
				traceId: "bexx_" + Math.random().toString(36).slice(2, 10),
				direction: "out",
				tag: node?.tag,
				ts: Date.now()
			};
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
					sock?.logger?.warn?.(`protocol middleware error: ${ctx.error}`);
				}
			}
			if (ctx.rejected)
				return;
			if (guardRules) {
				const check = guardNode(node, guardRules);
				if (!check.ok) {
					sock?.logger?.warn?.(`protocol guard rejected [${node?.tag}]: ${check.issues.join(", ")}`);
					return;
				}
			}
			return origSendNode(node, ...rest);
		};
	}

	return {
		use(fn) {
			middleware.push(fn);
			return this;
		},
		guard(rules) {
			guardRules = rules;
			return this;
		},
		diff: diffNodes,
		find: findChild,
		clone: cloneNode,
		depth: nodeDepth,
		size: nodeSize,
		validate: (node, rules = guardRules ?? {}) => guardNode(node, rules),
		middleware,
		get guardRules() {
			return guardRules;
		}
	};
};

exports.makeProtocolEngine = makeProtocolEngine;
