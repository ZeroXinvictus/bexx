"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LT_HASH_ANTI_TAMPERING = void 0;
const crypto_1 = require("./crypto");
const SALT = 'WhatsApp Patch Integrity';
const pointwise = (base, delta, op) => {
    const src = Buffer.from(base);
    const out = Buffer.alloc(src.length);
    for (let i = 0; i < src.length; i += 2) {
        out.writeUInt16LE(op(src.readUInt16LE(i), delta.readUInt16LE(i)) & 0xffff, i);
    }
    return out;
};
class LTHashAntiTampering {
    _expand(item) {
        return crypto_1.hkdf(Buffer.from(item), 128, { info: SALT });
    }
    add(hash, items) {
        let acc = Buffer.from(hash);
        for (const item of items) {
            acc = pointwise(acc, this._expand(item), (a, b) => a + b);
        }
        return acc;
    }
    subtract(hash, items) {
        let acc = Buffer.from(hash);
        for (const item of items) {
            acc = pointwise(acc, this._expand(item), (a, b) => a - b);
        }
        return acc;
    }
    subtractThenAdd(hash, subItems, addItems) {
        return this.add(this.subtract(hash, subItems), addItems);
    }
}
exports.LT_HASH_ANTI_TAMPERING = new LTHashAntiTampering();
