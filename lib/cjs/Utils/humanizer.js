"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const WABinary_1 = require("../WABinary");
const generics_1 = require("./generics");
const DEFAULTS = {
 enabled: true,
 minDelay: 800,
 maxDelay: 2300,
 typing: true,
 perCharMs: 0,
 maxTotal: 8000
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rand = (min, max) => min + Math.random() * (max - min);
const normalizeHumanizeConfig = (config) => {
 if (!config)
 return null;
 const cfg = { ...DEFAULTS, ...(config === true ? {} : config) };
 if (cfg.maxDelay < cfg.minDelay) {
 const tmp = cfg.maxDelay;
 cfg.maxDelay = cfg.minDelay;
 cfg.minDelay = tmp;
 }
 return cfg;
};
exports.normalizeHumanizeConfig = normalizeHumanizeConfig;
const shouldSkip = (jid, content) => {
 if (!jid || typeof jid !== 'string')
 return true;
 if (jid.endsWith('@broadcast') || jid.endsWith('@newsletter'))
 return true;
 if (content && (content.delete || content.react || content.disappearingMessagesInMessage))
 return true;
 return false;
};
const computeDelay = (cfg, content) => {
 const textLen = typeof content?.text === 'string' ? content.text.length
 : typeof content?.caption === 'string' ? content.caption.length
 : 0;
 return Math.min(rand(cfg.minDelay, cfg.maxDelay) + textLen * (cfg.perCharMs || 0), cfg.maxTotal);
};
const makeHumanizer = (sock, config) => {
 const state = normalizeHumanizeConfig(config);
 if (!state)
 return sock;
 sock.humanize = {
 enabled: state.enabled,
 minDelay: state.minDelay,
 maxDelay: state.maxDelay,
 typing: state.typing,
 perCharMs: state.perCharMs,
 maxTotal: state.maxTotal
 };
 const originalSend = sock.sendMessage.bind(sock);
 sock.sendMessage = async (jid, content, options = {}) => {
 if (options.humanize === false || !sock.humanize?.enabled) {
 return originalSend(jid, content, options);
 }
 if (shouldSkip(jid, content)) {
 return originalSend(jid, content, options);
 }
 const delayMs = computeDelay(state, content);
 if (state.typing) {
 sock.sendPresenceUpdate('composing', jid).catch(() => { });
 }
 await sleep(delayMs);
 if (state.typing) {
 sock.sendPresenceUpdate('paused', jid).catch(() => { });
 }
 return originalSend(jid, content, options);
 };
 return sock;
};
exports.makeHumanizer = makeHumanizer;
