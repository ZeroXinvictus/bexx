"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const mex_js_1 = require("./mex");
const WAUSync_1 = require("../WAUSync");
const Defaults_1 = require("../Defaults");
const spam_report_1 = require("./spam-report");
const makeUsernameSocket = (config) => {
 const sock = require("./communities").makeCommunitiesSocket(config);
 const { query, generateMessageTag, executeUSyncQuery } = sock;
 const mexQuery = (variables, queryId, dataPath) => (0, mex_js_1.executeWMexQuery)(variables, queryId, dataPath, query, generateMessageTag);
 const checkUsername = async (username, includeSuggestions = true, sessionId) => {
 const session_id = sessionId || (0, crypto_1.randomUUID)();
 const data = await mexQuery({
 username,
 include_suggestions: includeSuggestions,
 session_id,
 source: Defaults_1.USERNAME_SOURCE.USER_INPUT
 }, Defaults_1.USERNAME_QUERY_IDS.CHECK, 'xwa2_username_check');
 if (data?.result === Defaults_1.USERNAME_CHECK_RESULT.SUCCESS)
 return { available: true, username, session_id };
 return {
 available: false,
 username,
 session_id,
 suggestions: data?.suggestions ?? [],
 rejectionReasons: data?.rejection_reasons ?? [],
 suggestionsEligible: data?.suggestions_eligible ?? true
 };
 };
 const setUsername = async (username, options = {}) => {
 const { source = Defaults_1.USERNAME_SOURCE.USER_INPUT, sessionId, pin } = options;
 const session_id = sessionId || (0, crypto_1.randomUUID)();
 return mexQuery({
 username,
 reserved: true,
 source,
 session_id,
 ...(pin ? { pin } : {})
 }, Defaults_1.USERNAME_QUERY_IDS.SET, 'xwa2_username_set');
 };
 const checkAndSetUsername = async (username) => {
 const r = await checkUsername(username);
 if (r.available)
 return setUsername(username);
 return r;
 };
 const deleteUsername = async () => mexQuery({ username: null }, Defaults_1.USERNAME_QUERY_IDS.SET, 'xwa2_username_delete');
 const getMyUsername = async () => {
 const data = await mexQuery({}, Defaults_1.USERNAME_QUERY_IDS.GET, 'xwa2_username_get');
 return data?.username ?? null;
 };
 const setUsernamePin = async (pin) => mexQuery(pin != null ? { pin } : {}, Defaults_1.USERNAME_QUERY_IDS.PIN_SET, 'xwa2_username_pin_set');
 const findUserByUsername = async (username, pin) => {
 const usyncQuery = new WAUSync_1.USyncQuery().withContactProtocol();
 const user = new WAUSync_1.USyncUser().withUsername(username);
 if (pin)
 user.withUsernameKey(pin);
 usyncQuery.withUser(user);
 const result = await executeUSyncQuery(usyncQuery);
 if (!result?.list?.length)
 return null;
 const entry = result.list[0];
 return { jid: entry.id, contact: entry.contact ?? false };
 };
 const fetchContactUsernames = async (...jids) => {
 const usyncQuery = new WAUSync_1.USyncQuery().withUsernameProtocol();
 for (const jid of jids)
 usyncQuery.withUser(new WAUSync_1.USyncUser().withId(jid));
 const result = await executeUSyncQuery(usyncQuery);
 return result?.list ?? [];
 };
 const checkUsernameMulti = async (usernames) => mexQuery({ usernames }, Defaults_1.USERNAME_QUERY_IDS.CHECK_MULTI, 'xwa2_username_check_multi');
 const getUsernameRecommendations = async (source) => mexQuery(source ? { source } : {}, Defaults_1.USERNAME_QUERY_IDS.GET_RECOMMENDATIONS, 'xwa2_username_get_recommendations');
 const base = {
 ...sock,
 checkUsername,
 checkUsernameMulti,
 setUsername,
 checkAndSetUsername,
 deleteUsername,
 getMyUsername,
 getUsernameRecommendations,
 setUsernamePin,
 findUserByUsername,
 fetchContactUsernames,
 USERNAME_QUERY_IDS: Defaults_1.USERNAME_QUERY_IDS,
 USERNAME_CHECK_RESULT: Defaults_1.USERNAME_CHECK_RESULT,
 USERNAME_SOURCE: Defaults_1.USERNAME_SOURCE
 };
 return (0, spam_report_1.makeSpamReportSocket)(base, config);
};
exports.makeUsernameSocket = makeUsernameSocket;
