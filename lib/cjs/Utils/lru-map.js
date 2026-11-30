"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
class LRUMap {
 constructor({ max = 1000, ttl = 0 } = {}) {
 this.max = max;
 this.ttl = ttl;
 this.map = new Map();
 }
 get size() {
 return this.map.size;
 }
 get(key) {
 const entry = this.map.get(key);
 if (!entry)
 return undefined;
 if (this.ttl > 0 && Date.now() - entry.timestamp > this.ttl) {
 this.map.delete(key);
 return undefined;
 }
 this.map.delete(key);
 this.map.set(key, entry);
 return entry.value;
 }
 set(key, value, ttlMs) {
 const entry = { value, timestamp: Date.now(), ttlMs: ttlMs ?? this.ttl };
 if (this.map.has(key))
 this.map.delete(key);
 this.map.set(key, entry);
 if (this.map.size > this.max) {
 const firstKey = this.map.keys().next().value;
 if (firstKey !== undefined)
 this.map.delete(firstKey);
 }
 return this;
 }
 has(key) {
 return this.get(key) !== undefined;
 }
 delete(key) {
 return this.map.delete(key);
 }
 clear() {
 this.map.clear();
 }
 keys() {
 return this.map.keys();
 }
 values() {
 return this.map.values();
 }
 entries() {
 return this.map.entries();
 }
 [Symbol.iterator]() {
 return this.map.entries();
 }
}
exports.LRUMap = LRUMap;
