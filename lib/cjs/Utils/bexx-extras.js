"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeStatusReply = exports.replyStatus = void 0;

const replyStatus = async (sock, statusMsg, text, opts = {}) => {
 if (!statusMsg || typeof statusMsg !== 'object' || !statusMsg.key)
  throw new TypeError('replyStatus: statusMsg must be the full status WAMessage (with .key)');
 if (typeof text !== 'string' || !text)
  throw new TypeError('replyStatus: text must be a non-empty string');
 const { jid, mentions, ...sendOpts } = opts;
 const target = jid || statusMsg.key.participant || statusMsg.participant;
 if (!target)
  throw new TypeError('replyStatus: cannot resolve the status author (missing key.participant); pass opts.jid');
 const content = mentions && mentions.length ? { text, mentions } : { text };
 return sock.sendMessage(target, content, { ...sendOpts, quoted: statusMsg });
};
exports.replyStatus = replyStatus;
const makeStatusReply = sock => (statusMsg, text, opts) => replyStatus(sock, statusMsg, text, opts);
exports.makeStatusReply = makeStatusReply;
