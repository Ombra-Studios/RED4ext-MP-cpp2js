'use strict';
// printf-style formatting for the 1:1 translation of RED4ext.SDK (the SDK formats script errors with vsnprintf).
//
// Supported: flags `- + space # 0`, width and precision (numbers or `*`), the length modifiers hh h l ll z j t L I64
// I32 (they only select the integer width) and the conversions d i u o x X c s p f F e E g G and %%.
// A `va_list` is a JS array of arguments. A `const char*` argument is a JS string, a char buffer or an object
// with c_str(); nullptr prints "(null)". %p prints the 64-bit identity that memory.addressOf gives a JS object.
const {utf8, fromUtf8} = require('./ints.js');
const {addressOf} = require('./memory.js');

const SPEC = /%([-+ #0]*)(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|j|t|L|I64|I32)?([diuoxXcspfFeEgG%])/g;

const toText = v => {
  if (v === null || v === undefined) return '(null)';
  if (typeof v === 'string') return v;
  if (typeof v.c_str === 'function') return toText(v.c_str());
  if (v instanceof Int8Array || v instanceof Uint8Array) {
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.length);
    const nul = bytes.indexOf(0);
    return fromUtf8(bytes, 0, nul < 0 ? bytes.length : nul);
  }
  return String(v);
};

function integerBits(length) {
  return length === 'hh' ? 8 : length === 'h' ? 16 : length === 'll' || length === 'z' || length === 'j' || length === 't' || length === 'I64' ? 64 : 32;
}

function formatInteger(value, conv, length, flags, precision) {
  const bits = integerBits(length);
  let big;
  try { big = typeof value === 'bigint' ? value : typeof value === 'boolean' ? (value ? 1n : 0n) : BigInt(Math.trunc(Number(value))); }
  catch (_) { big = 0n; }
  const signed = conv === 'd' || conv === 'i';
  big = signed ? BigInt.asIntN(bits, big) : BigInt.asUintN(bits, big);
  const negative = big < 0n;
  const mag = negative ? -big : big;
  let digits = conv === 'o' ? mag.toString(8) : conv === 'x' ? mag.toString(16) : conv === 'X' ? mag.toString(16).toUpperCase() : mag.toString(10);
  if (precision !== null) {
    if (precision === 0 && mag === 0n) digits = '';
    digits = digits.padStart(precision, '0');
  }
  let prefix = '';
  if (signed) prefix = negative ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
  else if (flags.includes('#') && mag !== 0n) prefix = conv === 'x' ? '0x' : conv === 'X' ? '0X' : conv === 'o' && digits[0] !== '0' ? '0' : '';
  return {prefix, body: digits, zeroPad: precision === null};
}

// A finite, non-negative double is an integer times a power of two, so its decimal expansion is exact and finite:
// {int, scale} with value = int / 10^scale. printf rounds that exact value, ties to even (the C runtime of the game
// and glibc agree); Number.prototype.toFixed breaks ties upwards, so it is not used.
function decimalOf(a) {
  if (a === 0) return {int: 0n, scale: 0};
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, a);
  const bits = view.getBigUint64(0);
  const e = Number((bits >> 52n) & 0x7FFn);
  let m = bits & 0xFFFFFFFFFFFFFn;
  let exp = -1074;
  if (e !== 0) { m |= 1n << 52n; exp = e - 1075; }
  return exp >= 0 ? {int: m << BigInt(exp), scale: 0} : {int: m * 5n ** BigInt(-exp), scale: -exp}; // m / 2^k = m * 5^k / 10^k
}
// int / div rounded to an integer, ties to even
function divideRound(int, div) {
  let q = int / div;
  const twice = 2n * (int % div);
  if (twice > div || (twice === div && (q & 1n))) q += 1n;
  return q;
}
// like a.toFixed(d): "123.450"
function fixedExact(a, d) {
  const {int, scale} = decimalOf(a);
  const q = scale <= d ? int * 10n ** BigInt(d - scale) : divideRound(int, 10n ** BigInt(scale - d));
  let text = q.toString();
  if (d > 0) { text = text.padStart(d + 1, '0'); text = text.slice(0, text.length - d) + '.' + text.slice(text.length - d); }
  return text;
}
// like a.toExponential(d): "1.235e+4"
function exponentialExact(a, d) {
  const {int, scale} = decimalOf(a);
  if (int === 0n) return (d > 0 ? '0.' + '0'.repeat(d) : '0') + 'e+0';
  const length = int.toString().length;
  let exponent = length - 1 - scale;
  let q = length > d + 1 ? divideRound(int, 10n ** BigInt(length - (d + 1))) : int * 10n ** BigInt(d + 1 - length);
  if (q.toString().length > d + 1) { q /= 10n; exponent += 1; } // 9.99.. rounded up to 10.0..
  const digits = q.toString();
  return digits[0] + (d > 0 ? '.' + digits.slice(1) : '') + 'e' + (exponent < 0 ? '-' : '+') + Math.abs(exponent);
}

function formatFloat(value, conv, flags, precision) {
  const x = Number(value);
  const upper = conv === conv.toUpperCase();
  const negative = x < 0 || Object.is(x, -0);
  const prefix = negative ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
  const a = Math.abs(x);
  if (!Number.isFinite(a)) return {prefix, body: Number.isNaN(a) ? (upper ? 'NAN' : 'nan') : (upper ? 'INF' : 'inf'), zeroPad: false};
  const p = precision === null ? 6 : precision;
  const exp = digits => {
    let s = exponentialExact(a, digits);            // d.ddde+N
    const [m, e] = s.split('e');
    const n = Number(e);
    s = m + 'e' + (n < 0 ? '-' : '+') + String(Math.abs(n)).padStart(2, '0');
    return s;
  };
  let body;
  const lower = conv.toLowerCase();
  if (lower === 'f') body = fixedExact(a, p);
  else if (lower === 'e') body = exp(p);
  else { // g
    const P = p === 0 ? 1 : p;
    const e10 = a === 0 ? 0 : Number(exponentialExact(a, P - 1).split('e')[1]);
    if (e10 < -4 || e10 >= P) body = exp(P - 1);
    else body = fixedExact(a, Math.max(0, P - 1 - e10));
    if (!flags.includes('#')) {
      // remove trailing zeros of the fraction
      if (body.includes('e')) { const [m, e] = body.split('e'); body = (m.includes('.') ? m.replace(/0+$/, '').replace(/\.$/, '') : m) + 'e' + e; }
      else if (body.includes('.')) body = body.replace(/0+$/, '').replace(/\.$/, '');
    }
  }
  if (flags.includes('#') && !body.includes('.') && lower !== 'g') body = body.includes('e') ? body.replace('e', '.e') : body + '.';
  return {prefix, body: upper ? body.toUpperCase() : body, zeroPad: true};
}

/** The formatted text of `format` with the arguments of the va_list `args` (a JS array). */
function vformat(format, args) {
  let next = 0;
  const take = () => args[next++];
  return toText(format).replace(SPEC, (all, flags, width, precision, length, conv) => {
    if (conv === '%') return '%';
    let w = width === '*' ? Number(take()) : width === undefined ? 0 : Number(width);
    let p = precision === '*' ? Number(take()) : precision === undefined ? null : Number(precision);
    if (w < 0) { flags += '-'; w = -w; }
    if (p !== null && p < 0) p = null;
    let prefix = '', body, zeroPad = false;
    if (conv === 'c') {
      const v = take();
      body = typeof v === 'string' ? v.slice(0, 1) : String.fromCharCode(Number(v) & 0xFF);
    } else if (conv === 's') {
      body = toText(take());
      if (p !== null) body = fromUtf8(utf8(body), 0, Math.min(p, utf8(body).length));
    } else if (conv === 'p') {
      const v = take();
      const address = v === null || v === undefined ? 0n : typeof v === 'bigint' ? v : typeof v === 'number' ? BigInt(Math.trunc(v)) : addressOf(v);
      body = BigInt.asUintN(64, address).toString(16).toUpperCase().padStart(16, '0');
    } else if ('diuoxX'.includes(conv)) {
      ({prefix, body, zeroPad} = formatInteger(take(), conv, length, flags, p));
    } else {
      ({prefix, body, zeroPad} = formatFloat(take(), conv, flags, p));
    }
    const len = prefix.length + body.length;
    if (len >= w) return prefix + body;
    if (flags.includes('-')) return prefix + body + ' '.repeat(w - len);
    if (flags.includes('0') && zeroPad) return prefix + '0'.repeat(w - len) + body;
    return ' '.repeat(w - len) + prefix + body;
  });
}

/**
 * int vsnprintf(char* buffer, size_t size, const char* format, va_list args): writes at most size - 1 bytes of the
 * UTF-8 text and a terminating 0 into `buffer` (an Int8Array / Uint8Array); returns the length the full text has.
 */
function vsnprintf(buffer, size, format, args) {
  const bytes = utf8(vformat(format, args));
  const n = Math.min(bytes.length, Math.max(0, Number(size) - 1));
  if (buffer && Number(size) > 0) {
    for (let i = 0; i < n; i++) buffer[i] = bytes[i];
    buffer[n] = 0;
  }
  return bytes.length;
}

module.exports = {vformat, vsnprintf, sprintf: (format, ...args) => vformat(format, args)};
