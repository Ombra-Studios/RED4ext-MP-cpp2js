'use strict';
// `char` buffers for the 1:1 translation of RED4ext.SDK.
//
// A C++ `const char*` argument is a JS string here (or an Int8Array / Uint8Array of chars); its bytes are the
// UTF-8 encoding of the string. `char` is signed with MSVC, so buffers are Int8Array and reading an element gives
// the value C++ gets for a `char` (-128..127).
const {utf8, fromUtf8} = require('./ints.js');

/** All chars of a JS string / byte array as an Int8Array (no terminator added). null stays null. */
function chars(text) {
  if (text === null || text === undefined) return null;
  if (text instanceof Int8Array) return text;
  if (text instanceof Uint8Array) return new Int8Array(text.buffer, text.byteOffset, text.length);
  if (Array.isArray(text)) return Int8Array.from(text);
  if (typeof text === 'string') { const u = utf8(text); return new Int8Array(u.buffer, u.byteOffset, u.length); }
  if (typeof text.c_str === 'function') return chars(text.c_str());
  throw TypeError('Expected a string or a char buffer');
}

/** strlen: number of chars before the first NUL (or the whole buffer when it has none). */
function strlen(buffer, start = 0) {
  let i = start;
  while (i < buffer.length && buffer[i] !== 0) i++;
  return i - start;
}

/** The chars of a C string: everything before the first NUL. */
function cstr(text) {
  const c = chars(text);
  if (c === null) return null;
  const n = strlen(c);
  return n === c.length ? c : c.subarray(0, n);
}

/** JS string of `count` chars starting at `start` (UTF-8 decoded; invalid sequences become U+FFFD). */
function text(buffer, start = 0, count = buffer.length - start) {
  return fromUtf8(new Uint8Array(buffer.buffer, buffer.byteOffset + start, count));
}

/** JS string of a NUL-terminated buffer. */
const textZ = (buffer, start = 0) => text(buffer, start, strlen(buffer, start));

/** strcmp over two char buffers that end at their first NUL or at their length. Compares as unsigned char. */
function strcmp(a, b) {
  const la = strlen(a), lb = strlen(b);
  const n = Math.min(la, lb);
  for (let i = 0; i < n; i++) { const d = (a[i] & 0xFF) - (b[i] & 0xFF); if (d) return d; }
  return la - lb;
}

/** std::char_traits<char>::compare(a, b, count) */
function compare(a, b, count) {
  for (let i = 0; i < count; i++) { const d = (a[i] & 0xFF) - (b[i] & 0xFF); if (d) return d < 0 ? -1 : 1; }
  return 0;
}

module.exports = {chars, cstr, strlen, text, textZ, strcmp, compare};
