"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const WABinary_1 = require("../WABinary");
const makeJidResolver = (sock, opts = {}) => {
 const { cacheSize = 5000, ttl = 6 * 60 * 60 * 1000, negativeTtl = 60 * 1000, useGroupMetadata = true, fallbackToLid = false, logger = sock.logger } = opts;
 const { LRUMap } = require("./lru-map");
 const cache = new LRUMap({ max: cacheSize, ttl });
 const inflight = new Map();
 const lidMapping = () => sock.signalRepository?.lidMapping;
 const norm = (jid) => jid ? WABinary_1.jidNormalizedUser(jid) : '';
 const remember = (lid, pn) => {
 cache.set(lid, pn);
 cache.set('pn:' + pn, lid);
 };
 const persist = async (lid, pn) => {
 try {
 await lidMapping()?.storeLIDPNMappings([{ lid, pn }]);
 } catch (err) {
 logger?.debug?.({ err }, 'jid-resolver: failed to persist mapping');
 }
 };
 const hintFromMessage = (lid, message) => {
 const key = message?.key;
 if (!key) return null;
 if (norm(key.participant) === lid && WABinary_1.isPnUser(key.participantAlt))
 return norm(key.participantAlt);
 if (norm(key.remoteJid) === lid && WABinary_1.isPnUser(key.remoteJidAlt))
 return norm(key.remoteJidAlt);
 return null;
 };
 const resolve = async (lid, ctx) => {
 const cached = cache.get(lid);
 if (cached) return cached;
 const hint = ctx?.message ? hintFromMessage(lid, ctx.message) : null;
 if (hint) {
 remember(lid, hint);
 return hint;
 }
 let pn = null;
 try {
 pn = await lidMapping()?.getPNForLID(lid);
 } catch (err) {
 logger?.debug?.({ err, lid }, 'jid-resolver: lidMapping lookup failed');
 }
 if (pn) {
 pn = norm(pn);
 remember(lid, pn);
 persist(lid, pn).catch(() => { });
 return pn;
 }
 if (useGroupMetadata && ctx?.groupJid) {
 try {
 const meta = await sock.groupMetadata(ctx.groupJid);
 const participant = meta?.participants?.find((p) => norm(p.id) === lid || p.pushname === lid);
 if (participant?.id && WABinary_1.isPnUser(participant.id)) {
 pn = norm(participant.id);
 remember(lid, pn);
 persist(lid, pn).catch(() => { });
 return pn;
 }
 } catch (err) {
 logger?.debug?.({ err, lid }, 'jid-resolver: group metadata lookup failed');
 }
 }
 if (fallbackToLid) return lid;
 cache.set(lid, null, negativeTtl);
 return null;
 };
 const getRealJid = async (lidOrJid, ctx = {}) => {
 if (!WABinary_1.isLidUser(lidOrJid)) return norm(lidOrJid) || null;
 const key = 'inflight:' + lidOrJid;
 if (inflight.has(key)) return inflight.get(key);
 const promise = (async () => {
 try {
 return await resolve(lidOrJid, ctx);
 } finally {
 inflight.delete(key);
 }
 })();
 inflight.set(key, promise);
 return promise;
 };
 return {
 getRealJid,
 cache,
 clear: () => {
 cache.clear();
 inflight.clear();
 }
 };
};
exports.makeJidResolver = makeJidResolver;
