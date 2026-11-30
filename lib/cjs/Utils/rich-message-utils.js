"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const LEXER_REGEX = /("(?:[^"\\]|\\.)*")|('(?:[^'\\]|\\.)*')|([A-Za-z_$][\w$]*)|([A-Za-z_$][\w$]*(?=\())|(\d+\.?\d*)|([^\s\d"'']+)|(\n)/g;
const JS_KEYWORDS = new Set([
 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default',
 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally', 'for',
 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null',
 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof',
 'undefined', 'var', 'void', 'while', 'with', 'yield', 'async', 'await'
]);
const PY_KEYWORDS = new Set([
 'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally',
 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal',
 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield'
]);
const GO_KEYWORDS = new Set([
 'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
 'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface',
 'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type',
 'var'
]);
const LANGUAGE_KEYWORDS = {
 javascript: JS_KEYWORDS,
 python: PY_KEYWORDS,
 go: GO_KEYWORDS
};
const tokenizeCode = (code, language = 'javascript') => {
 const keywords = LANGUAGE_KEYWORDS[language] || new Set();
 const blocks = [];
 LEXER_REGEX.lastIndex = 0;
 let match;
 while ((match = LEXER_REGEX.exec(code)) !== null) {
 if (match[0] === '') break;
 if (match[1]) blocks.push({ highlightType: 1, codeContent: match[1] });
 else if (match[2]) blocks.push({ highlightType: 2, codeContent: match[2] });
 else if (match[3]) blocks.push({ highlightType: keywords.has(match[3]) ? 3 : 4, codeContent: match[3] });
 else if (match[4]) blocks.push({ highlightType: keywords.has(match[4]) ? 3 : 5, codeContent: match[4] });
 else if (match[5]) blocks.push({ highlightType: 6, codeContent: match[5] });
 else if (match[6]) blocks.push({ highlightType: 5, codeContent: match[6] });
 else if (match[7]) blocks.push({ highlightType: 5, codeContent: match[7] });
 }
 return blocks;
};
exports.tokenizeCode = tokenizeCode;
const HIGHLIGHT_TYPE_NAMES = ['DEFAULT', 'COMMENT', 'STRING', 'KEYWORD', 'METHOD', 'DEFAULT', 'NUMBER'];
const buildUnifiedSection = (submessage) => {
 if (submessage.messageType === 1) {
 const cm = submessage.codeMetadata || { codeLanguage: 'javascript', codeBlocks: [] };
 return {
 view_model: {
 primitive: {
 language: cm.codeLanguage,
 code_blocks: cm.codeBlocks.map((block) => ({
 content: block.codeContent,
 type: HIGHLIGHT_TYPE_NAMES[block.highlightType] || 'DEFAULT'
 })),
 __typename: 'GenAICodeUXPrimitive'
 },
 __typename: 'GenAISingleLayoutViewModel'
  },
 };
 }
 if (submessage.messageType === 3) {
 const tm = submessage.tableMetadata || { title: '', rows: [] };
 return {
 view_model: {
 primitive: {
 title: tm.title,
 rows: (tm.rows || []).map((row) => ({
 items: row.items ? row.items.map(String) : [],
 isHeading: !!row.isHeading
 })),
 __typename: 'GenAITablePrimitive'
 },
 __typename: 'GenAISingleLayoutViewModel'
  },
 };
 }
 const text = submessage.messageText || '';
 return {
 view_model: {
 primitive: {
 text,
 inline_entities: [],
 __typename: 'GenAIMarkdownTextUXPrimitive'
 },
 __typename: 'GenAISingleLayoutViewModel'
  },
 };
};
const toUnified = (submessages, uuid) => ({
 response_id: uuid || crypto_1.randomUUID(),
 sections: submessages.map(buildUnifiedSection)
});
exports.toUnified = toUnified;
exports.LANGUAGE_KEYWORDS = LANGUAGE_KEYWORDS;
