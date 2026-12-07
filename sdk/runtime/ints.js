'use strict';
// Fixed-width integer and UTF-8 helpers used by the 1:1 translation of RED4ext.SDK (sdk/RED4ext).
// C++ integer types map to JS as follows: 8/16/32-bit integers and float/double are numbers,
// 64-bit integers (uint64_t, int64_t, size_t, uintptr_t) are BigInt.

const MASK64 = (1n << 64n) - 1n;

const u8 = x => Number(x) & 0xFF;
const i8 = x => (Number(x) << 24) >> 24;
const u16 = x => Number(x) & 0xFFFF;
const i16 = x => (Number(x) << 16) >> 16;
const u32 = x => (typeof x === 'bigint' ? Number(x & 0xFFFFFFFFn) : Number(x)) >>> 0;
const i32 = x => (typeof x === 'bigint' ? Number(x & 0xFFFFFFFFn) : Number(x)) | 0;
// Accepts number (safe integer), bigint, or a decimal/hex string.
function u64(x) {
  if (typeof x === 'bigint') return x & MASK64;
  if (typeof x === 'number') {
    if (!Number.isInteger(x)) throw TypeError('uint64 expects an integer, got ' + x);
    if (!Number.isSafeInteger(x)) throw RangeError('uint64 from an unsafe number loses precision: pass a BigInt');
    return BigInt(x) & MASK64;
  }
  if (typeof x === 'string' && /^(?:0[xX][0-9A-Fa-f]+|[0-9]+)$/.test(x)) return BigInt(x) & MASK64;
  if (x && typeof x.toUint64 === 'function') return x.toUint64();
  throw TypeError('uint64 expects a bigint, an integer or a numeric string');
}
const i64 = x => BigInt.asIntN(64, u64(x));
const f32 = Math.fround;
const mul32 = (a, b) => Math.imul(a, b) >>> 0;

// UTF-8 bytes of a JS string (C++ `const char*` contents). Lone surrogates become U+FFFD, as TextEncoder does.
function utf8(str) {
  if (str instanceof Uint8Array) return str;
  if (typeof str !== 'string') throw TypeError('Expected a string');
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF) {
      const d = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
      if (d >= 0xDC00 && d <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00); i++; } else c = 0xFFFD;
    } else if (c >= 0xDC00 && c <= 0xDFFF) c = 0xFFFD;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

// JS string from UTF-8 bytes; invalid sequences become U+FFFD.
function fromUtf8(bytes, start = 0, end = bytes.length) {
  let out = '';
  for (let i = start; i < end;) {
    const b = bytes[i++];
    let cp = 0xFFFD, need = 0, min = 0;
    if (b < 0x80) { out += String.fromCharCode(b); continue; }
    if (b >= 0xC2 && b <= 0xDF) { cp = b & 0x1F; need = 1; min = 0x80; }
    else if (b >= 0xE0 && b <= 0xEF) { cp = b & 0x0F; need = 2; min = 0x800; }
    else if (b >= 0xF0 && b <= 0xF4) { cp = b & 0x07; need = 3; min = 0x10000; }
    let ok = need > 0;
    let j = i;
    for (let k = 0; ok && k < need; k++, j++) {
      if (j >= end || (bytes[j] & 0xC0) !== 0x80) ok = false; else cp = (cp << 6) | (bytes[j] & 0x3F);
    }
    if (ok && (cp < min || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF))) ok = false;
    if (!ok) { out += '�'; continue; }
    i = j;
    out += String.fromCodePoint(cp);
  }
  return out;
}
const utf8Length = str => utf8(str).length;

// The bytes of a C++ `const char*` argument: a JS string (UTF-8) or a char buffer (Int8Array / Uint8Array).
const charBytes = text => text instanceof Int8Array ? new Uint8Array(text.buffer, text.byteOffset, text.length) : utf8(text);

module.exports = {MASK64, u8, i8, u16, i16, u32, i32, u64, i64, f32, mul32, utf8, fromUtf8, utf8Length, charBytes};
