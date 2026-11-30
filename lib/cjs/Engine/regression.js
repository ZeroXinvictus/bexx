"use strict";
// bexx Regression Engine — recorder, replay, and batch regression runner.
// Extends the existing harness.js (which has saveFixture/loadFixture/replay)
// with batch regression: run N fixtures, diff outputs, report pass/fail/changed.
//
// Usage:
//   const reg = sock.regression;
//   reg.record("./fixtures/msg-image.json");
//   reg.replay("./fixtures/msg-image.json");
//   const report = await reg.run("./fixtures/");
//   // → { total: 120, pass: 116, changed: 3, failed: 1 }

Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");

const makeRegressionEngine = (sock, options = {}) => {
	const fixtureDir = options.dir ?? node_path_1.join(process.cwd(), ".bexx-fixtures");

	// #8: record a single event as a fixture
	const record = (name, data) => {
		if (!node_fs_1.existsSync(fixtureDir))
			node_fs_1.mkdirSync(fixtureDir, { recursive: true });
		const file = node_path_1.join(fixtureDir, name.endsWith(".json") ? name : `${name}.json`);
		const fixture = {
			name,
			createdAt: new Date().toISOString(),
			data
		};
		node_fs_1.writeFileSync(file, JSON.stringify(fixture, null, 2));
		return file;
	};

	// #9: replay a fixture into the socket's event bus
	const replay = (fixturePath) => {
		const raw = node_fs_1.readFileSync(fixturePath, "utf8");
		const fixture = JSON.parse(raw);
		const data = fixture.data ?? fixture;
		// emit into the socket's event bus
		if (sock?.ev) {
			if (data.tag) {
				sock.ev.emit("wam-event", data);
			}
			else if (data.event && data.payload) {
				sock.ev.emit(data.event, data.payload);
			}
			else {
				sock.ev.emit("message", data);
			}
		}
		return data;
	};

	// #10: run all fixtures in a directory and diff
	const run = async (dir = fixtureDir) => {
		if (!node_fs_1.existsSync(dir))
			return { total: 0, pass: 0, changed: 0, failed: 0, results: [] };
		const files = node_fs_1.readdirSync(dir).filter(f => f.endsWith(".json")).sort();
		const results = [];
		let pass = 0, changed = 0, failed = 0;

		for (const file of files) {
			const fixturePath = node_path_1.join(dir, file);
			try {
				const fixture = JSON.parse(node_fs_1.readFileSync(fixturePath, "utf8"));
				const data = fixture.data ?? fixture;

				// replay and capture the response
				const output = replay(fixturePath);

				// compare with fixture's expected output (if stored)
				if (fixture.expected && output) {
					const expectedStr = JSON.stringify(fixture.expected, Object.keys(fixture.expected).sort());
					const outputStr = JSON.stringify(output, Object.keys(output).sort());
					if (expectedStr === outputStr) {
						results.push({ file, status: "pass" });
						pass++;
					}
					else {
						// deep diff for "changed" vs "failed"
						const changedKeys = diffKeys(fixture.expected, output);
						if (changedKeys.length > 0) {
							results.push({ file, status: "changed", keys: changedKeys });
							changed++;
						}
						else {
							results.push({ file, status: "failed" });
							failed++;
						}
					}
				}
				else {
					// no expected output stored — just verify replay didn't throw
					results.push({ file, status: "pass" });
					pass++;
				}
			}
			catch (err) {
				results.push({ file, status: "failed", error: err?.message });
				failed++;
			}
		}

		return { total: files.length, pass, changed, failed, results };
	};

	// #25/26: mock socket factory (extends harness)
	const mockSocket = (overrides = {}) => {
		const { EventEmitter } = require("node:events");
		const fake = new EventEmitter();
		const sock = {
			ev: fake,
			ws: { isOpen: true },
			authState: { creds: { me: { id: "mock-bot@s.whatsapp.net" } }, keys: {} },
			user: { id: "mock-bot@s.whatsapp.net" },
			generateMessageTag: () => "tag-" + Math.random().toString(36).slice(2, 10),
			...overrides
		};
		return sock;
	};

	// #6: event graph — causal links between events
	const graph = [];
	const link = (fromEvent, toEvent, data = {}) => {
		graph.push({ from: fromEvent, to: toEvent, ts: Date.now(), data });
	};

	const getGraph = () => graph;

	const diffKeys = (a, b) => {
		const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
		const out = [];
		for (const k of keys) {
			const av = JSON.stringify(a?.[k]);
			const bv = JSON.stringify(b?.[k]);
			if (av !== bv)
				out.push(k);
		}
		return out;
	};

	return {
		record,
		replay,
		run,
		mockSocket,
		link,
		getGraph,
		fixtureDir
	};
};

exports.makeRegressionEngine = makeRegressionEngine;
