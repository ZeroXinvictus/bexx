"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const meta_compositing_1 = require("./meta-compositing");
const generics_1 = require("./generics");
const replayPlanning = async (sock, jid, steps, finalContent, { description = 'Thinking...', placeholderText = '', stepDelayMs = 900, finalPauseMs = 600, abortOnDisconnect = true, sendOptions = {} } = {}) => {
 if (!steps?.length)
 throw new Error('replayPlanning: steps must have at least one entry');
 let aborted = false;
 if (abortOnDisconnect)
 sock.ev?.once?.('connection.update', ({ connection }) => {
 if (connection === 'close')
 aborted = true;
 });
 await sock.sendPresenceUpdate('composing', jid);
 const initial = steps.map((s) => ({ ...s, status: meta_compositing_1.PlanningStepStatus.IN_PROGRESS }));
 const placeholder = await sock.sendMessage(jid, (0, meta_compositing_1.buildCompositingPlaceholder)({
 description,
 steps: initial,
 placeholderText
 }));
 const key = placeholder?.key;
 try {
 const current = [...initial];
 for (let i = 0; i < current.length; i++) {
 if (aborted)
 break;
 await (0, generics_1.delay)(stepDelayMs);
 if (aborted)
 break;
 current[i] = { ...current[i], status: meta_compositing_1.PlanningStepStatus.DONE };
 if (key)
 await sock.sendMessage(jid, {
 edit: key,
 ...(0, meta_compositing_1.buildCompositingPlaceholder)({ description, steps: current, placeholderText })
 });
 }
 if (!aborted && finalPauseMs > 0)
 await (0, generics_1.delay)(finalPauseMs);
 if (key && !aborted)
 await sock.sendMessage(jid, { delete: key });
 }
 catch (_) {
 try {
 if (key)
 await sock.sendMessage(jid, { delete: key });
 }
 catch (__) { }
 }
 await sock.sendPresenceUpdate('paused', jid);
 if (sendOptions._skipFinalSend)
 return placeholder;
 return sock.sendMessage(jid, finalContent, sendOptions);
};
exports.replayPlanning = replayPlanning;
const replayPlanningOnly = (sock, jid, steps, options = {}) => replayPlanning(sock, jid, steps, null, {
 ...options,
 sendOptions: { ...options.sendOptions, _skipFinalSend: true }
});
exports.replayPlanningOnly = replayPlanningOnly;
