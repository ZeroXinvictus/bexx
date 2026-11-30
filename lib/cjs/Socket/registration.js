"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Defaults_1 = require("../Defaults");
const WABinary_1 = require("../WABinary");
const makeRegistrationSocket = (config) => {
 const sock = require("./communities").makeCommunitiesSocket(config);
 const validRegistrationOptions = (reg) => reg?.phoneNumberCountryCode && reg.phoneNumberNationalNumber;
 const register = async (code) => {
 if (!validRegistrationOptions(config.auth.creds.registration)) {
 throw new Error('please specify the registration options in config.auth.creds.registration');
 }
 const result = await mobileRegister({ ...sock.authState.creds, ...sock.authState.creds.registration, code });
 sock.authState.creds.me = { id: (0, WABinary_1.jidEncode)(result.login, 's.whatsapp.net'), name: '~' };
 sock.authState.creds.registered = true;
 return result;
 };
 const requestRegistrationCode = async (registrationOptions) => {
 registrationOptions = registrationOptions || config.auth.creds.registration;
 if (!validRegistrationOptions(registrationOptions)) {
 throw new Error('Invalid registration options: phoneNumberCountryCode and phoneNumberNationalNumber are required');
 }
 sock.authState.creds.registration = registrationOptions;
 const code = await mobileRegisterCode({ ...config.auth.creds, ...registrationOptions }, config.options);
 return code;
 };
 return {
 ...sock,
 register,
 requestRegistrationCode
 };
};
exports.makeRegistrationSocket = makeRegistrationSocket;
const getBanDetails = async (appealToken) => {
 const https = require('https');
 const { URL } = require('url');
 const url = new URL(Defaults_1.GRAPHQL_ENDPOINT);
 const payload = JSON.stringify({
 variables: JSON.stringify({ app_id: 'dev.app.id', request_token: appealToken }),
 access_token: Defaults_1.GRAPHQL_ACCESS_TOKEN,
 doc_id: Defaults_1.GRAPHQL_BAN_STATUS_DOC_ID,
 lang: 'en_GB',
 'Content-Type': 'application/json'
 });
 return new Promise((resolve, reject) => {
 const req = https.request({
 hostname: url.hostname,
 path: url.pathname,
 method: 'POST',
 headers: {
 'Content-Type': 'application/json',
 'User-Agent': Defaults_1.MOBILE_USERAGENT,
 'Content-Length': Buffer.byteLength(payload)
 }
 }, (res) => {
 let data = '';
 res.on('data', (chunk) => {
 data += chunk;
 });
 res.on('end', () => {
 try {
 const parsed = JSON.parse(data);
 resolve(parsed?.data?.whatsapp_support_ban_appeal_status || null);
 }
 catch {
 resolve(null);
 }
 });
 });
 req.on('error', reject);
 req.write(payload);
 req.end();
 });
};
exports.getBanDetails = getBanDetails;
function registrationParams(params) {
 const e_regid = Buffer.alloc(4);
 e_regid.writeInt32BE(params.registrationId);
 const e_skey_id = Buffer.alloc(3);
 e_skey_id.writeInt32BE(params.skeyId, 0);
 const backup_token = Buffer.from(params.backupToken)
 .map((b) => `%${b.toString(16).padStart(2, '0')}`)
 .join('');
 return [
 `token=${Defaults_1.MOBILE_TOKEN.toString()}`,
 `country_code=${params.phoneNumberCountryCode}`,
 `national_number=${params.phoneNumberNationalNumber}`,
 `skey_id=${params.skeyId}`,
 `registration_id=${e_regid.toString('base64')}`,
 `sig=${crypto_1.createHmac('sha256', Defaults_1.REGISTRATION_PUBLIC_KEY).update(params.phoneNumberCountryCode + params.phoneNumberNationalNumber).digest('base64')}`,
 `backup_token=${encodeURIComponent(backup_token)}`,
 `platform=${params.platform || 'ios'}`
 ];
}
const urlencode = (str) => str.replace(/-/g, '%2d').replace(/_/g, '%5f').replace(/~/g, '%7e');
const crypto_1 = require('crypto');
async function mobileRegister(params) {
 const https = require('https');
 const { URL } = require('url');
 const body = registrationParams(params).join('&');
 const url = new URL(Defaults_1.MOBILE_REGISTRATION_ENDPOINT);
 const payload = Buffer.from(body, 'utf8');
 return new Promise((resolve, reject) => {
 const req = https.request({
 hostname: url.hostname,
 path: url.pathname,
 method: 'POST',
 headers: {
 'Content-Type': 'application/x-www-form-urlencoded',
 'User-Agent': Defaults_1.MOBILE_USERAGENT,
 'Content-Length': payload.length
 }
 }, (res) => {
 let data = '';
 res.on('data', (chunk) => {
 data += chunk;
 });
 res.on('end', () => {
 try {
 const parsed = JSON.parse(data);
 if (parsed.login)
 resolve(parsed);
 else
 reject(new Error(`registration failed: ${parsed.status || data}`));
 }
 catch (err) {
 reject(new Error(`failed to parse registration response: ${data}`));
 }
 });
 });
 req.on('error', reject);
 req.write(payload);
 req.end();
 });
}
async function mobileRegisterCode(params, options) {
 const https = require('https');
 const { URL } = require('url');
 const body = registrationParams({ ...params, code: '' }).join('&');
 const url = new URL(`${Defaults_1.MOBILE_REGISTRATION_ENDPOINT}/code`);
 const payload = Buffer.from(body, 'utf8');
 return new Promise((resolve, reject) => {
 const req = https.request({
 hostname: url.hostname,
 path: url.pathname,
 method: 'POST',
 headers: {
 'Content-Type': 'application/x-www-form-urlencoded',
 'User-Agent': Defaults_1.MOBILE_USERAGENT,
 'Content-Length': payload.length
 }
 }, (res) => {
 let data = '';
 res.on('data', (chunk) => {
 data += chunk;
 });
 res.on('end', () => {
 try {
 const parsed = JSON.parse(data);
 if (parsed.code)
 resolve(parsed.code);
 else
 reject(new Error(`failed to get registration code: ${data}`));
 }
 catch (err) {
 reject(new Error(`failed to parse code response: ${data}`));
 }
 });
 });
 req.on('error', reject);
 req.write(payload);
 req.end();
 });
}
