'use strict';
// Helpers for input-derived text written into the generated module or into generated redscript.

// Text placed in a // or /* */ comment: line terminators (including U+2028 / U+2029, which JS treats as line
// breaks) become spaces and */ cannot close a block comment, so the text can never leave the comment.
function commentSafe(s) {
  return String(s == null ? '' : s).replace(/[\r\n\u2028\u2029]/g, ' ').replace(/\*\//g, '* /');
}
// Defence in depth on the final module: a raw U+2028 / U+2029 is escaped. Inside a string literal the value is
// unchanged; anywhere else (a comment, code) the escape cannot end a line, and stray code fails the syntax check.
function escapeLineSeparators(code) {
  return String(code).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
// Names and types allowed in a suggested redscript stub (anything else would be redscript source injection).
const STUB_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const STUB_TYPE = /^[A-Za-z_][A-Za-z0-9_]{0,127}(?:<[A-Za-z0-9_<>, ]{1,256}>)?$/;
const stubName = s => typeof s === 'string' && STUB_NAME.test(s);
const stubType = s => typeof s === 'string' && STUB_TYPE.test(s);

module.exports = {commentSafe, escapeLineSeparators, stubName, stubType};
