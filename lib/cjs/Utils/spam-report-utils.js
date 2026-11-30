"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const WABinary_1 = require("../WABinary");
exports.SPAM_FLOWS = {
 ACCOUNT_INFO_REPORT: 'account_info_report',
 ACCOUNT_INFO_BLOCK: 'account_info_block',
 GROUP_INFO_REPORT: 'group_info_report',
 CONTACT_INFO_REPORT: 'contact_info_report',
 ONE_TO_ONE_SPAM_BANNER_REPORT: '1_1_spam_banner_report',
 MESSAGE_MENU: 'message_menu',
 OVERFLOW_MENU_REPORT: 'overflow_menu_report'
};
exports.REPORT_REASON_CODES = {
 spam: 1,
 harassment: 2,
 impersonation: 3,
 scam: 4,
 other: 5
};
const toBuffer = (data) => {
 if (!data)
 return null;
 if (Buffer.isBuffer(data))
 return data;
 if (data instanceof Uint8Array)
 return Buffer.from(data);
 if (typeof data === 'string')
 return Buffer.from(data, 'base64');
 return null;
};
exports.toBuffer = toBuffer;
const resolveReportContext = async (jid, lidMapping) => {
 if ((0, WABinary_1.isJidGroup)(jid)) {
 return { reportJid: jid, spamFlow: exports.SPAM_FLOWS.GROUP_INFO_REPORT, isGroup: true };
 }
 let reportJid = jid;
 if ((0, WABinary_1.isLidUser)(jid) && lidMapping) {
 try {
 const pn = await lidMapping.getPNForLID(jid);
 if (pn)
 reportJid = (0, WABinary_1.jidNormalizedUser)(pn);
 }
 catch { }
 }
 return {
 reportJid,
 spamFlow: exports.SPAM_FLOWS.ACCOUNT_INFO_REPORT,
 isGroup: false
 };
};
exports.resolveReportContext = resolveReportContext;
const buildSpamReportIq = (reportJid, messages, spamFlow, logger) => {
 return {
 tag: 'iq',
 attrs: { type: 'set', xmlns: 'w:report', to: WABinary_1.S_WHATSAPP_NET },
 content: [
 {
 tag: 'contact',
 attrs: { jid: reportJid, spam_flow: spamFlow },
 content: messages.map((m) => ({
 tag: 'message',
 attrs: {
 stanza_id: m.stanzaId,
 timestamp: String(m.timestamp),
 reporting_tag: m.reportingTag,
 text: m.text,
 push_name: m.pushName,
 message_type: m.messageType,
 from_jid: m.fromJid
 }
 }))
 }
 ]
 };
};
exports.buildSpamReportIq = buildSpamReportIq;
const buildSimpleReportNode = (jid, messageKeys) => {
 return {
 tag: 'iq',
 attrs: { type: 'set', xmlns: 'w:report', to: WABinary_1.S_WHATSAPP_NET },
 content: [
 {
 tag: 'contact',
 attrs: { jid },
 content: messageKeys.map((key) => ({
 tag: 'message',
 attrs: { stanza_id: key.id, timestamp: String(key.timestamp || Math.floor(Date.now() / 1000)) }
 }))
 }
 ]
 };
};
exports.buildSimpleReportNode = buildSimpleReportNode;
const parseSpamReportResponse = (result) => {
 if (!result)
 return { success: false };
 const child = result.content?.[0];
 if (child?.tag === 'contact' || child?.tag === 'message' || child?.tag === 'group') {
 const error = child.attrs?.error;
 return { success: !error, error: error || undefined, jid: result.attrs?.to };
 }
 return { success: true, raw: result };
};
exports.parseSpamReportResponse = parseSpamReportResponse;
