"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.preparePairingPhoneNumber = preparePairingPhoneNumber;
exports.validateCustomPairingCode = validateCustomPairingCode;
exports.toPairingCodeError = toPairingCodeError;

function preparePairingPhoneNumber(value) {
    if (typeof value !== "string" || !value.trim()) {
        throw new TypeError("Pairing requires an international phone number, e.g. 14155552671 (country code included, no +).");
    }
    const input = value.trim();
    if (input.includes("@")) {
        if (!/^\d{7,15}@s\.whatsapp\.net$/.test(input)) {
            throw new TypeError("Pairing phone JID must be a user@s.whatsapp.net JID with 7–15 digits.");
        }
        return input;
    }
    const digits = input.replace(/[\s()+.-]/g, "");
    if (!/^\d{7,15}$/.test(digits)) {
        throw new TypeError("Pairing phone must contain 7–15 digits including country code; do not assume a country code or include a local trunk prefix.");
    }
    return `${digits}@s.whatsapp.net`;
}

function validateCustomPairingCode(value) {
    if (value == null) return undefined;
    if (typeof value !== "string" || !/^[0-9A-HJKMNP-TV-Z]{8}$/i.test(value)) {
        throw new TypeError("Custom pairing code must be exactly 8 Crockford Base32 characters (I, L, O and U are not allowed).");
    }
    return value.toUpperCase();
}

function toPairingCodeError(error) {
    if (Number(error?.output?.statusCode ?? error?.statusCode) !== 428) return error;
    const wrapped = new Error("Pairing request failed: WhatsApp closed the socket (428). Wait until connection.update reports connection: 'open', then retry once. Do not issue parallel requests or reuse a stale auth session.");
    wrapped.name = "PairingCodeConnectionError";
    wrapped.statusCode = 428;
    wrapped.cause = error;
    return wrapped;
}
