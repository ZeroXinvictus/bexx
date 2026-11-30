"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SplitPaymentStatus = Object.freeze({ PENDING: 0, PAID: 1 });
exports.ReminderFrequency = Object.freeze({
 REMINDER_FREQUENCY_UNKNOWN: 0,
 WEEKLY: 1,
 BI_WEEKLY: 2,
 MONTHLY: 3,
 QUARTERLY: 4
});
exports.ReminderStatus = Object.freeze({
 REMINDER_STATUS_UNKNOWN: 0,
 ACTIVE: 1,
 CANCELLED_BY_CREATOR: 2,
 STOPPED_BY_RECEIVER: 3,
 EXPIRED: 4,
 PAID: 5
});
const MONEY_OFFSET = 1000;
const drop = (object) => {
 for (const key of Object.keys(object)) {
 if (object[key] === undefined || object[key] === null) {
 delete object[key];
 }
 }
 return object;
};
exports.MONEY_OFFSET = MONEY_OFFSET;
const money = (amount, currencyCode, offset = MONEY_OFFSET) => {
 const value = Number(amount);
 if (!Number.isFinite(value))
 throw new TypeError('amount must be a finite number');
 return {
 value1000: String(Math.round(value * offset)),
 currencyCode
 };
};
exports.money = money;
const parsePaymentStatus = (status) => {
 switch (status) {
 case 1:
 return 'PAID';
 case 0:
 case 2:
 return 'PENDING';
 default:
 return 'UNKNOWN';
 }
};
exports.parsePaymentStatus = parsePaymentStatus;
const parsePayment = (msg) => {
 if (!msg?.requestPaymentMessage)
 return null;
 const p = msg.requestPaymentMessage;
 return drop({
 amount1000: p.amount1000 ? Number(p.amount1000) / MONEY_OFFSET : undefined,
 currency: p.currencyCodeIso4217,
 expiry: p.expiryTimestamp,
 note: p.noteMessage?.extendedTextMessage?.text || p.noteMessage?.conversation,
 status: p.paymentStatus ? parsePaymentStatus(p.paymentStatus) : 'PENDING',
 requestFrom: p.requestFrom
 });
};
exports.parsePayment = parsePayment;
