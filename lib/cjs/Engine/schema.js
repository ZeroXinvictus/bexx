"use strict";
// bexx Schema Engine — auto-build protocol schemas from observed nodes,
// export to JSON/TypeScript, and generate documentation.
//
// Usage:
//   const schema = sock.schema;
//   schema.observe(node);
//   const ts = schema.exportTypeScript("message");
//   const json = schema.exportJSON();
//   const docs = schema.generateDocs();

Object.defineProperty(exports, "__esModule", { value: true });
const makeSchemaEngine = (sock, options = {}) => {
	const schemas = new Map(); // tag → { attrs: {}, content: [] }
	const MAX_SAMPLES = 50;

	// #13: observe a node, build/merge schema
	const observe = (node) => {
		if (!node?.tag)
			return;
		const sample = {
			attrs: {},
			content: [],
			samples: 0
		};
		for (const [k, v] of Object.entries(node.attrs ?? {})) {
			sample.attrs[k] = inferType(v);
		}
		for (const c of node.content ?? []) {
			if (typeof c === "object" && c !== null && c.tag) {
				sample.content.push({ tag: c.tag, type: "node" });
			}
			else if (typeof c === "string") {
				sample.content.push({ tag: null, type: "string" });
			}
			else if (Buffer.isBuffer(c)) {
				sample.content.push({ tag: null, type: "buffer" });
			}
		}
		sample.samples = 1;

		const existing = schemas.get(node.tag);
		if (existing) {
			// merge: add new attr keys, add new content types
			for (const [k, v] of Object.entries(sample.attrs)) {
				if (!existing.attrs[k])
					existing.attrs[k] = v;
			}
			for (const c of sample.content) {
				if (!existing.content.some(ec => ec.tag === c.tag && ec.type === c.type))
					existing.content.push(c);
			}
			existing.samples += sample.samples;
			if (existing.samples > MAX_SAMPLES)
				existing.samples = MAX_SAMPLES;
		}
		else {
			schemas.set(node.tag, sample);
		}
	};

	// observe multiple nodes (e.g. from a fixture set)
	const observeBatch = (nodes) => {
		for (const n of nodes)
			observe(n);
	};

	const inferType = (v) => {
		if (typeof v === "string")
			return v.match(/^\d+$/) ? "number" : "string";
		if (typeof v === "number")
			return "number";
		if (typeof v === "boolean")
			return "boolean";
		return "string";
	};

	// #13: export schema for a tag
	const getSchema = (tag) => schemas.get(tag) ?? null;

	const allSchemas = () => ({ ...schemas });

	// #13/35: export to JSON
	const exportJSON = (tag) => {
		if (tag) {
			const s = schemas.get(tag);
			return s ? JSON.parse(JSON.stringify(s)) : null;
		}
		const out = {};
		for (const [t, s] of schemas)
			out[t] = JSON.parse(JSON.stringify(s));
		return out;
	};

	// #13: export to TypeScript
	const exportTypeScript = (tag) => {
		const lines = [];
		const entries = tag ? [[tag, schemas.get(tag)]] : [...schemas.entries()];
		for (const [t, s] of entries) {
			if (!s)
				continue;
			lines.push(`export interface ${camelToPascal(t)}_Node {`);
			lines.push(`\ttag: string;`);
			if (Object.keys(s.attrs).length > 0) {
				lines.push(`\tattrs: {`);
				for (const [k, v] of Object.entries(s.attrs)) {
					lines.push(`\t\t${k}: ${v === "number" ? "number" : v === "boolean" ? "boolean" : "string"};`);
				}
				lines.push(`\t};`);
			}
			if (s.content.length > 0) {
				lines.push(`\tcontent: (`);
				for (const c of s.content) {
					if (c.tag)
						lines.push(`\t\t${camelToPascal(c.tag)}_Node,`);
					else
						lines.push(`\t\t${c.type === "buffer" ? "Buffer" : c.type === "string" ? "string" : "unknown"},`);
				}
				lines.push(`\t)[];`);
			}
			lines.push(`}`);
			lines.push("");
		}
		return lines.join("\n");
	};

	// #35: generate markdown documentation
	const generateDocs = (tag) => {
		const lines = [];
		const entries = tag ? [[tag, schemas.get(tag)]] : [...schemas.entries()];
		for (const [t, s] of entries) {
			if (!s)
				continue;
			lines.push(`## ${t}`);
			lines.push("");
			if (Object.keys(s.attrs).length > 0) {
				lines.push(`### Attributes`);
				lines.push("");
				lines.push(`| Name | Type |`);
				lines.push(`|------|------|`);
				for (const [k, v] of Object.entries(s.attrs)) {
					lines.push(`| \`${k}\` | ${v} |`);
				}
				lines.push("");
			}
			if (s.content.length > 0) {
				lines.push(`### Children`);
				lines.push("");
				for (const c of s.content) {
					lines.push(`- \`${c.tag ?? c.type}\``);
				}
				lines.push("");
			}
			lines.push(`Samples: ${s.samples}`);
			lines.push("");
		}
		return lines.join("\n");
	};

	const camelToPascal = (s) => s.replace(/(^|[-_])(\w)/g, (_, __, c) => c.toUpperCase());

	// clear all observed schemas
	const clear = () => schemas.clear();

	return {
		observe,
		observeBatch,
		getSchema,
		allSchemas,
		exportJSON,
		exportTypeScript,
		generateDocs,
		clear
	};
};

exports.makeSchemaEngine = makeSchemaEngine;
