"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const WABinary_1 = require("../WABinary");
const crypto_1 = require("./crypto");
const shouldSendCsToken = (jid) => {
 const n = (0, WABinary_1.jidNormalizedUser)(jid);
 return !!n
 && (0, WABinary_1.isPnUser)(n) || (0, WABinary_1.isLidUser)(n)
 && n !== (0, WABinary_1.jidNormalizedUser)(WABinary_1.PSA_WID)
 && !(0, WABinary_1.isJidBot)(jid)
 && !(0, WABinary_1.isJidMetaAI)(jid);
};
exports.shouldSendCsToken = shouldSendCsToken;
const generateCsToken = async ({ jid, nctSalt, getLIDForPN }) => {
 if (!nctSalt?.length || !shouldSendCsToken(jid))
 return undefined;
 const n = (0, WABinary_1.jidNormalizedUser)(jid);
 const lid = (0, WABinary_1.isLidUser)(n) ? n : (0, WABinary_1.jidNormalizedUser)(await getLIDForPN(n));
 if (!lid || !(0, WABinary_1.isLidUser)(lid))
 return undefined;
 return (0, crypto_1.hmacSign)(Buffer.from(lid), nctSalt, 'sha256');
};
exports.generateCsToken = generateCsToken;
