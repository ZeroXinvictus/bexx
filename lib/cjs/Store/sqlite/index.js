"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeSqliteStore = makeSqliteStore;
const sqlite3 = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

function makeSqliteStore(opts = {}) {
    const { filename = "./wa-session.sqlite", logger } = opts;
    const dir = path.dirname(filename);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    const db = new sqlite3(filename);
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = NORMAL");
    db.pragma("foreign_keys = ON");
    initSchema(db);
    return {
        type: "sqlite",
        db,
        async get(key, ids) {
            const placeholders = ids.map(() => "?").join(",");
            const rows = db.prepare(`SELECT key, value FROM kv WHERE key IN (${placeholders})`).all(...ids);
            const result = {};
            for (const row of rows) {
                try {
                    result[row.key] = JSON.parse(row.value);
                } catch {
                    result[row.key] = row.value;
                }
            }
            return result;
        },
        async set(data) {
            const stmt = db.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES (?, ?, ?)");
            const tx = db.transaction((entries) => {
                for (const [key, value] of Object.entries(entries)) {
                    stmt.run(key, JSON.stringify(value), Date.now());
                }
            });
            tx(Object.entries(data));
        },
        async del(keys) {
            const placeholders = keys.map(() => "?").join(",");
            db.prepare(`DELETE FROM kv WHERE key IN (${placeholders})`).run(...keys);
        },
        async clear() {
            db.prepare("DELETE FROM kv").run();
        },
        async close() {
            db.close();
        },
        backup(destPath) {
            db.backup(destPath).step(-1);
        }
    };
}

function initSchema(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS kv (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_kv_updated ON kv(updated_at);
    `);
}
