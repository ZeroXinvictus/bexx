"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const events_1 = require("events");
const fs_1 = require("fs");
const fs_11 = require("fs/promises");
const readline_1 = require("readline");
const generics_1 = require("./generics");
const make_mutex_1 = require("./make-mutex");
const captureEventStream = (ev, filename) => {
 const oldEmit = ev.emit.bind(ev);
 const writeMutex = (0, make_mutex_1.makeMutex)();
 ev.emit = (...args) => {
 const content = JSON.stringify({ timestamp: Date.now(), event: args[0], data: args[1] }) + '\n';
 const result = oldEmit(...args);
 writeMutex.mutex(() => (0, fs_11.writeFile)(filename, content, { flag: 'a' }));
 return result;
 };
 const stop = () => {
 ev.emit = oldEmit;
 };
 return { stop };
};
exports.captureEventStream = captureEventStream;
const readAndEmitEventStream = async (filename, delayIntervalMs = 0) => {
 const ev = new events_1.EventEmitter();
 const fireEvents = async () => {
 const fileStream = (0, fs_1.createReadStream)(filename);
 const rl = (0, readline_1.createInterface)({ input: fileStream, crlfDelay: Infinity });
 for await (const line of rl) {
 if (!line)
 continue;
 const { event, data } = JSON.parse(line);
 ev.emit(event, data);
 if (delayIntervalMs)
 await (0, generics_1.delay)(delayIntervalMs);
 }
 fileStream.destroy();
 };
 return { ev, fireEvents };
};
exports.readAndEmitEventStream = readAndEmitEventStream;
