"use strict";
// bexx Hooks Engine — lifecycle hooks, retry policy, structured error context,
// and crash context.
//
// Usage:
//   const hooks = sock.hooks;
//   hooks.on("beforeSend", (ctx) => { ctx.msgId = "x"; });
//   hooks.on("afterReceive", (ctx) => { /* log */ });
//   const err = hooks.wrapError(new Error("closed"), { operation: "sendNode" });
//   const last = hooks.lastCrash();

Object.defineProperty(exports, "__esModule", { value: true });

const HOOK_EVENTS = [
	"beforeConnect", "afterConnect",
	"beforeSend", "afterSend",
	"beforeReceive", "afterReceive",
	"beforeDecrypt", "afterDecrypt",
	"beforeDisconnect", "afterDisconnect"
];

const RETRYABLE_CODES = new Set([
	"connection.closed", "socket.error", "ECONNRESET", "ECONNREFUSED",
	"ETIMEDOUT", "EPIPE", "ENETUNREACH", "EHOSTUNREACH",
	"query.timeout", "ack.timeout", "408", "429", "503", "504"
]);

const makeHooksEngine = (sock, options = {}) => {
	const listeners = new Map();
	const lastCrash = { context: null, ts: 0 };
	let crashCount = 0;

	const on = (event, fn) => {
		if (!HOOK_EVENTS.includes(event))
			throw new Error(`unknown hook event: ${event}. Valid: ${HOOK_EVENTS.join(", ")}`);
		if (!listeners.has(event))
			listeners.set(event, []);
		listeners.get(event).push(fn);
		return () => {
			const arr = listeners.get(event);
			const i = arr.indexOf(fn);
			if (i >= 0)
				arr.splice(i, 1);
		};
	};

	const emit = async (event, ctx = {}) => {
		const fns = listeners.get(event) ?? [];
		for (const fn of fns) {
			try {
				const result = await fn(ctx);
				if (result === false)
					return { aborted: true, ctx };
			}
			catch (err) {
				sock?.logger?.warn?.(`hooks: ${event} handler error: ${err?.message}`);
			}
		}
		return { aborted: false, ctx };
	};

	const wrapError = (err, extra = {}) => {
		const code = String(err?.code ?? err?.name ?? err?.statusCode ?? "UNKNOWN")
			.toUpperCase()
			.replace(/[^A-Z0-9]/g, "_");
		return {
			...err,
			name: `BexxError(${err?.name ?? err?.constructor?.name ?? "Error"})`,
			code: `BEXX_${code}`,
			operation: extra.operation,
			nodeTag: extra.nodeTag,
			jid: extra.jid,
			retryable: RETRYABLE_CODES.has(code) || RETRYABLE_CODES.has(String(err?.statusCode ?? "")),
			traceId: extra.traceId ?? `bexx_${Math.random().toString(36).slice(2, 10)}`,
			cause: err?.cause,
			...extra
		};
	};

	const retryPolicy = (operation, fn, opts = {}) => {
		const maxAttempts = opts.maxAttempts ?? 3;
		const baseMs = opts.baseMs ?? 200;
		const maxMs = opts.maxMs ?? 5000;
		const defaultRetryable = (err) => {
			const code = String(err?.code ?? err?.statusCode ?? "");
			return RETRYABLE_CODES.has(code);
		};
		const retryable = opts.retryable ?? defaultRetryable;

		return (async () => {
			let attempt = 0;
			for (;;) {
				try {
					return await fn();
				}
				catch (err) {
					attempt++;
					if (attempt >= maxAttempts || !retryable(err))
						throw wrapError(err, { operation, attempt, retryable: false });
					const delay = Math.min(maxMs, baseMs * 2 ** (attempt - 1));
					const jitter = Math.random() * 100;
					await new Promise(r => setTimeout(r, delay + jitter));
				}
			}
		})();
	};

	const recordCrash = (err, context) => {
		crashCount++;
		lastCrash.context = {
			error: err?.message ?? String(err),
			code: err?.code,
			stack: err?.stack,
			operation: context?.operation,
			traceId: context?.traceId,
			nodeTag: context?.nodeTag,
			jid: context?.jid,
			...context
		};
		lastCrash.ts = Date.now();
	};

	const getLastCrash = () => ({ ...lastCrash, crashCount });

	return {
		on,
		emit,
		wrapError,
		retryPolicy,
		recordCrash,
		getLastCrash,
		get crashCount() {
			return crashCount;
		}
	};
};

exports.makeHooksEngine = makeHooksEngine;
