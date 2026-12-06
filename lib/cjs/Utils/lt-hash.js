"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LT_HASH_ANTI_TAMPERING = void 0;
let whatsappRustBridge;
async function loadWhatsAppRustBridge() {
    if (!whatsappRustBridge) {
        whatsappRustBridge = await import("whatsapp-rust-bridge");
    }
    return whatsappRustBridge;
}
let ltHashInstance;
async function getLTHash() {
    if (!ltHashInstance) {
        const mod = await loadWhatsAppRustBridge();
        ltHashInstance = new mod.LTHashAntiTampering();
    }
    return ltHashInstance;
}
Object.defineProperty(exports, "LT_HASH_ANTI_TAMPERING", {
    enumerable: true,
    get: async function () {
        return getLTHash();
    }
});
