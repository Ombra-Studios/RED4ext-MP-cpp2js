'use strict';
// Source of the __cpp2js helpers embedded in every generated module. Helpers reference the module-level
// `__sdk` / `__handle` bindings lexically and call only APIs that exist in this RED4ext-MP version.
const fs = require('node:fs');
const path = require('node:path');

const H = {};
const def = (name, deps, code) => { H[name] = {name, deps, code: code.trim()}; };

def('untranslated', [], `
function untranslated(where, reason, code, suggestion) {
  const e = new Error("cpp2js: untranslated " + reason + " at " + where + (code ? ": " + code : "") +
    (suggestion ? " (suggested RED4ext-MP API: " + suggestion + ")" : ""));
  e.cpp2js = Object.freeze({where, reason, code, suggestion: suggestion || null});
  throw e;
}`);
def('poison', ['untranslated'], `
// A value that throws the untranslated error as soon as it is used (global initialisers that cannot run).
function poison(where, reason, code, suggestion) {
  const fail = () => untranslated(where, reason, code, suggestion);
  return new Proxy(function () {}, {get: (_, k) => (typeof k === "symbol" && k !== Symbol.toPrimitive && k !== Symbol.iterator) ? undefined : fail(),
    set: fail, has: fail, apply: fail, construct: fail, deleteProperty: fail, defineProperty: fail, ownKeys: fail});
}`);
def('assert', [], `
function assert(cond, where, text) { if (!cond) throw new Error("cpp2js: assertion failed at " + where + ": " + text); }`);
def('stdError', [], `
// std exception hierarchy: a thrown std type carries cppType; a typed catch clause tests it with isA. Translator bugs
// (TypeError / ReferenceError / SyntaxError) and cpp2js errors match no C++ handler.
const STD_BASES = Object.freeze({logic_error: "exception", runtime_error: "exception", bad_alloc: "exception", bad_cast: "exception",
  bad_optional_access: "exception", bad_function_call: "exception", invalid_argument: "logic_error", domain_error: "logic_error",
  length_error: "logic_error", out_of_range: "logic_error", future_error: "logic_error", range_error: "runtime_error",
  overflow_error: "runtime_error", underflow_error: "runtime_error", system_error: "runtime_error", filesystem_error: "system_error"});
function stdError(type, msg) { const e = new Error(String(msg)); e.cppType = type; e.name = "std::" + type; return e; }
function isBug(e) { return !!e && typeof e === "object" && (!!e.cpp2js || e instanceof TypeError || e instanceof ReferenceError || e instanceof SyntaxError || ["TypeError", "ReferenceError", "SyntaxError"].includes(e.name)); }
// catch (const std::exception&) matches every std type and other Error objects; a derived type matches its subtree.
function isA(e, type) {
  if (!e || typeof e !== "object" || isBug(e)) return false;
  if (type === "exception") return e instanceof Error || typeof e.message === "string";
  for (let t = e.cppType, k = 0; t && k < 8; t = STD_BASES[t], k++) if (t === type) return true;
  return false;
}`);
def('ref', [], `
// Reference to a variable for C++ T& / T* out parameters: callee reads and writes .value.
function ref(get, set) { return {get value() { return get(); }, set value(v) { set(v); }}; }`);
def('box', [], `
function box(value) { return {value}; }`);
def('clone', [], `
// C++ copies structs and containers by value; JS shares objects. Arrays, Maps, Sets, plain objects and plugin structs
// are copied deeply; fields a plugin class lists in __cpp2jsRefs (pointers, references, handles) keep their identity, and
// any other object (sdk facades, frozen values, engine objects) is shared, like a pointer would be.
function clone(o) {
  if (o === null || typeof o !== "object") return o;
  if (Array.isArray(o)) return o.map(clone);
  if (o instanceof Map) { const m = new Map(); for (const [k, v] of o) m.set(k, clone(v)); return m; }
  if (o instanceof Set) return new Set(o);
  if (Object.isFrozen(o)) return o;
  const proto = Object.getPrototypeOf(o);
  const ctor = proto && proto.constructor;
  if (proto !== Object.prototype && proto !== null && !(ctor && ctor.__cpp2jsStruct === true)) return o;
  const refs = ctor && ctor.__cpp2jsRefs ? ctor.__cpp2jsRefs : null;
  const c = Object.create(proto);
  for (const k of Object.keys(o)) c[k] = refs && refs.includes(k) ? o[k] : clone(o[k]);
  return c;
}`);
def('vecInit', ['clone'], `
// std::vector<T> v(x): x is either a size (value-initialised elements) or another vector (copy).
function vecInit(x, make) {
  if (typeof x === "number") return Array.from({length: x}, make);
  if (Array.isArray(x)) return clone(x);
  throw new Error("cpp2js: vector constructor argument is neither a size nor a vector: " + String(x));
}
function fillClone(n, v) { return Array.from({length: n}, () => clone(v)); }`);
def('codeUnits', [], `
// Range-for over a string: char values are numbers (UTF-16 code units).
function codeUnits(s) { const a = []; s = String(s); for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i)); return a; }`);
def('sortedEntries', [], `
// std::map / std::set iterate in ascending operator< order of the key; JS Map / Set keep insertion order.
// kind: "num" (numbers, bools, BigInt), "str" (strings by UTF-16 code unit), "u64" (CName hashes as unsigned 64-bit).
function keyCompare(kind) {
  if (kind === "u64") return (a, b) => { const x = BigInt(a), y = BigInt(b); return x < y ? -1 : x > y ? 1 : 0; };
  if (kind === "str") return (a, b) => { a = String(a); b = String(b); return a < b ? -1 : a > b ? 1 : 0; };
  return (a, b) => (a < b ? -1 : a > b ? 1 : 0);
}
function sortedEntries(m, kind) { const cmp = keyCompare(kind); return [...m].sort((a, b) => cmp(a[0], b[0])); }
function sortedValues(s, kind) { return [...s].sort(keyCompare(kind)); }`);
def('chr', [], `
// A value of unknown kind appended to a std::string as one character: a number is a char code, anything else text.
function chr(v) { return typeof v === "number" ? String.fromCharCode(v) : String(v); }`);
def('npos', [], `
// std::string::npos as a length / position argument: "up to the end" (the JS value of npos is -1).
function npos(n) { return n < 0 ? Infinity : n; }`);
def('u64', [], `
// Unsigned 64-bit result (size_t, uint64_t): C++ wraps modulo 2^64; JS numbers are exact only in [0, 2^53).
function u64(v, where) {
  // BigInt operands (literals beyond 2^53): wrapped modulo 2^64 exactly, like C++.
  if (typeof v === "bigint") return BigInt.asUintN(64, v);
  if (typeof v === "number" && !(v >= 0 && v <= Number.MAX_SAFE_INTEGER)) {
    const e = new RangeError("cpp2js: unsigned 64-bit result " + v + " is outside [0, 2^53) at " + where + " (C++ wraps around modulo 2^64; port this arithmetic with BigInt.asUintN(64, ...))");
    e.cpp2js = Object.freeze({where, reason: "unsigned 64-bit wraparound", code: "", suggestion: "BigInt.asUintN(64, ...)"});
    throw e;
  }
  return v;
}
// Usual arithmetic conversion of a signed operand compared with an unsigned 64-bit one (-1 becomes 2^64 - 1).
function toU64(v) { return typeof v === "number" && v < 0 ? v + 18446744073709551616 : v; }`);
def('cnameName', ['untranslated'], `
// GetType / GetClass take type names in RED4ext-MP: a CName hash is resolved through the local name pool.
function cnameName(hash, where) {
  const pool = __sdk && __sdk.hashing ? __sdk.hashing.namePool : null;
  const name = pool ? pool.Get(hash) : null;
  if (typeof name !== "string" || name === "None") untranslated(where, "CName " + String(hash) + " is not in the local name pool (GetType / GetClass need the type name)", "", "pass the name string, or call sdk.hashing.namePool.Add(name) where the CName is created");
  return name;
}`);
def('memberwiseEq', [], `
// Defaulted operator==: compares every field (and container element) by value.
function memberwiseEq(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => memberwiseEq(x, b[i]));
  if (a instanceof Map) return b instanceof Map && a.size === b.size && [...a].every(([k, v]) => b.has(k) && memberwiseEq(v, b.get(k)));
  if (a instanceof Set) return b instanceof Set && a.size === b.size && [...a].every(x => b.has(x));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && memberwiseEq(a[k], b[k]));
}`);
def('poisonBase', ['untranslated'], `
// Base class that is not part of the plugin sources: own fields and the derived class's methods work, any member
// that would come from the external base throws the untranslated error.
function poisonBase(where, reason, code, suggestion) {
  function ExternalBase() {}
  ExternalBase.prototype = new Proxy(Object.create(null), {
    get: (t, k, recv) => typeof k === "symbol" ? undefined : untranslated(where, reason + " (member \\"" + String(k) + "\\")", code, suggestion),
    set: (t, k, v, recv) => { Object.defineProperty(recv, k, {value: v, writable: true, enumerable: true, configurable: true}); return true; },
    has: () => false
  });
  return ExternalBase;
}`);
def('value', ['stdError'], `
function value(o) { if (o === undefined) throw stdError("bad_optional_access", "bad optional access"); return o; }`);
def('mapIndex', [], `
// std::map operator[]: inserts a default value when the key is missing.
function mapIndex(m, k, init) { if (!m.has(k)) m.set(k, init()); return m.get(k); }`);
def('at', ['stdError'], `
// .at(): std::out_of_range for a missing key or an index outside the container.
function at(c, k) {
  if (c instanceof Map) { if (!c.has(k)) throw stdError("out_of_range", "at(): missing key " + String(k)); return c.get(k); }
  if (!Number.isInteger(k) || k < 0 || k >= c.length) throw stdError("out_of_range", "at(): index out of range " + String(k));
  return c[k];
}
// std::string::substr: std::out_of_range when pos > size().
function substr(s, pos, n) {
  s = String(s);
  if (pos > s.length) throw stdError("out_of_range", "substr: pos " + String(pos) + " > size " + s.length);
  return n === undefined ? s.substr(pos) : s.substr(pos, n);
}`);
def('resize', [], `
function resize(a, n, make) { if (a.length > n) a.length = n; while (a.length < n) a.push(make()); }`);
def('erase', [], `
function erase(a, i, n) { a.splice(i, n === undefined ? 1 : n); return i; }`);
def('eraseIf', [], `
// std::erase_if / std::erase: removes matching elements in place and returns how many were removed.
function eraseIf(c, pred) {
  let n = 0;
  if (c instanceof Map) { for (const e of [...c]) if (pred(e)) { c.delete(e[0]); n++; } return n; }
  if (c instanceof Set) { for (const e of [...c]) if (pred(e)) { c.delete(e); n++; } return n; }
  let w = 0;
  for (let i = 0; i < c.length; i++) { if (pred(c[i])) n++; else c[w++] = c[i]; }
  c.length = w;
  return n;
}`);
def('shl64', [], `
// 64-bit shifts (JS << is 32-bit), wrapped to the operand's signedness (int64_t: -1 << 1 is -2). The result is a Number
// while it is exact (within +-2^53); beyond, a descriptive RangeError is thrown (never a rounded value).
function shift64Fit(r, where) {
  if (r <= 9007199254740991n && r >= -9007199254740991n) return Number(r);
  const e = new RangeError("cpp2js: 64-bit shift result " + r + " is outside the exact Number range (+-2^53) at " + where + " (port this arithmetic with BigInt)");
  e.cpp2js = Object.freeze({where, reason: "64-bit integer beyond Number precision", code: "", suggestion: "BigInt.asUintN(64, ...) / BigInt.asIntN(64, ...)"});
  throw e;
}
function shl64(a, b, signed, where) { const x = BigInt(a) << BigInt(b); return shift64Fit(signed ? BigInt.asIntN(64, x) : BigInt.asUintN(64, x), where); }
function shr64(a, b, signed, where) { const x = signed ? BigInt.asIntN(64, BigInt(a)) : BigInt.asUintN(64, BigInt(a)); return shift64Fit(x >> BigInt(b), where); }`);
def('bits64', [], `
// Bitwise operators on 64-bit integers (JS | & ^ ~ are 32-bit): exact through BigInt; a result beyond 2^53 has no exact
// Number and throws instead of being rounded.
function fit64(r, where) {
  if (r <= 9007199254740991n && r >= -9007199254740991n) return Number(r);
  const e = new RangeError("cpp2js: 64-bit result " + r + " is outside the exact Number range (+-2^53) at " + where + " (port this arithmetic with BigInt)");
  e.cpp2js = Object.freeze({where, reason: "64-bit integer beyond Number precision", code: "", suggestion: "BigInt.asUintN(64, ...)"});
  throw e;
}
function bit64(op, a, b, signed, where) {
  const x = BigInt(a), y = op === "~" ? 0n : BigInt(b);
  const r = op === "|" ? x | y : op === "&" ? x & y : op === "^" ? x ^ y : ~x;
  return fit64(signed ? BigInt.asIntN(64, r) : BigInt.asUintN(64, r), where);
}
// Signed 64-bit + - * result: C++ wraps modulo 2^64 (signed overflow is UB); JS numbers are exact only within +-2^53.
function i64(v, where) {
  if (typeof v === "bigint") return BigInt.asIntN(64, v);
  if (typeof v === "number" && !Number.isSafeInteger(v) && Number.isFinite(v) && Math.abs(v) > 9007199254740991) {
    const e = new RangeError("cpp2js: signed 64-bit result " + v + " is outside the exact Number range (+-2^53) at " + where + " (port this arithmetic with BigInt.asIntN(64, ...))");
    e.cpp2js = Object.freeze({where, reason: "signed 64-bit overflow", code: "", suggestion: "BigInt.asIntN(64, ...)"});
    throw e;
  }
  return v;
}`);
def('moveFrom', [], `
// std::move of a container / struct into a new object: the new object takes the contents, the source is left empty
// (vector, map, set, string members) as the C++ move constructors leave it. Pointers and numbers are copied.
function moveFrom(o) {
  if (Array.isArray(o)) { const c = o.slice(); o.length = 0; return c; }
  if (o instanceof Map) { const c = new Map(o); o.clear(); return c; }
  if (o instanceof Set) { const c = new Set(o); o.clear(); return c; }
  if (o === null || typeof o !== "object" || Object.isFrozen(o)) return o;
  const proto = Object.getPrototypeOf(o), ctor = proto && proto.constructor;
  if (proto !== Object.prototype && !(ctor && ctor.__cpp2jsStruct === true)) return o;
  const refs = ctor && ctor.__cpp2jsRefs ? ctor.__cpp2jsRefs : [];
  const c = Object.create(proto);
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (refs.includes(k)) c[k] = v;
    else if (typeof v === "string") { c[k] = v; o[k] = ""; }
    else c[k] = moveFrom(v);
  }
  return c;
}
// std::move of a string / smart pointer / handle / optional: take(x, x = <empty>) returns the old value.
function take(v) { return v; }`);
def('namedHook', ['nativeImpl'], `
// Narrow hook pattern: Attach on rtti->GetClass("C")->GetFunction("M") becomes a named override hook. The C++ detour
// keeps its native signature (aContext, aFrame, aOut, a4); the stored trampoline calls original.call(...).
function namedHook(handle, className, methodName, detour, setOriginal) {
  const holder = {call: null};
  const cb = (self, ...rest) => { const frame = {args: rest.slice(0, -1), i: 0}; const out = {value: undefined}; detour(self, frame, out, 0); return out.value; };
  const token = __sdk.hooking.Attach(handle, {className, methodName, mode: "override"}, cb, holder);
  if (setOriginal) setOriginal((ctx, frame, out) => { const v = holder.call(...(frame && Array.isArray(frame.args) ? frame.args : [])); if (out) out.value = v; return v; });
  return !!token;
}`);
def('strcmp', [], `
function strcmp(a, b) { a = String(a); b = String(b); return a < b ? -1 : a > b ? 1 : 0; }`);
def('stoi', ['stdError'], `
// std::stoi / stol (32-bit long on Windows) / stoll / stoul / stoull: invalid_argument without digits, out_of_range
// outside the result type. 64-bit values beyond 2^53 have no exact Number: a cpp2js RangeError, never a rounded value.
function stoi(s, base, kind) {
  const t = String(s).trim(), b = base || 10;
  const m = (b === 16 ? /^[+-]?(0[xX])?[0-9a-fA-F]+/ : b === 8 ? /^[+-]?[0-7]+/ : b === 2 ? /^[+-]?[01]+/ : b === 10 ? /^[+-]?\\d+/ : /^[+-]?[0-9a-zA-Z]+/).exec(t);
  const v = m ? parseInt(m[0], b) : NaN;
  if (!Number.isFinite(v)) throw stdError("invalid_argument", "stoi: invalid argument " + JSON.stringify(String(s)));
  const k = kind || "i32";
  const range = {i32: [-2147483648, 2147483647], u32: [-4294967295, 4294967295], i64: [-9223372036854775808, 9223372036854775807], u64: [-18446744073709551615, 18446744073709551615]}[k];
  if (v < range[0] || v > range[1]) throw stdError("out_of_range", "stoi: out of range " + JSON.stringify(String(s)));
  if (!Number.isSafeInteger(v)) {
    const e = new RangeError("cpp2js: 64-bit value " + JSON.stringify(String(s)) + " is beyond 2^53 (no exact Number; port with BigInt)");
    e.cpp2js = Object.freeze({where: "stoi", reason: "64-bit value beyond Number precision", code: "", suggestion: "BigInt(s)"});
    throw e;
  }
  return k === "u32" && v < 0 ? v + 4294967296 : v;
}`);
def('stof', ['stdError'], `
function stof(s) { const v = parseFloat(String(s)); if (Number.isNaN(v)) throw stdError("invalid_argument", "stof: invalid argument " + JSON.stringify(String(s))); return v; }`);
def('ctype', [], `
const ctype = (() => {
  const code = c => typeof c === "string" ? c.charCodeAt(0) : c;
  const back = (c, v) => typeof c === "string" ? String.fromCharCode(v) : v;
  return Object.freeze({
    tolower: c => { const v = code(c); return back(c, v >= 65 && v <= 90 ? v + 32 : v); },
    toupper: c => { const v = code(c); return back(c, v >= 97 && v <= 122 ? v - 32 : v); },
    towlower: c => back(c, String.fromCharCode(code(c)).toLowerCase().charCodeAt(0)),
    towupper: c => back(c, String.fromCharCode(code(c)).toUpperCase().charCodeAt(0)),
    isdigit: c => { const v = code(c); return v >= 48 && v <= 57; },
    isspace: c => [9, 10, 11, 12, 13, 32].includes(code(c)),
    isalpha: c => { const v = code(c); return (v >= 65 && v <= 90) || (v >= 97 && v <= 122); }
  });
})();`);
def('xchg', [], `
function xchg(get, set, v) { const old = get(); set(v); return old; }`);
def('utf8Length', [], `
function utf8Length(s) { let n = 0; for (const ch of String(s)) { const c = ch.codePointAt(0); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; }`);
def('numFmt', [], String.raw`
// C++ number formatting. The translator tags float / double / char arguments of {fmt} and iostream calls
// (fmtF32 / fmtF64 / fmtChar), because a JS number does not know its C++ type.
const NUM_TAG = Symbol("cpp2js.num");
function fmtF32(v) { return {[NUM_TAG]: "f32", v: Math.fround(Number(v))}; }
function fmtF64(v) { return {[NUM_TAG]: "f64", v: Number(v)}; }
function fmtChar(v) { return {[NUM_TAG]: "char", v}; }
function numUntag(x) { return x !== null && typeof x === "object" && x[NUM_TAG] ? {kind: x[NUM_TAG], v: x.v} : {kind: null, v: x}; }
// Decimal digits and exponent of the shortest representation that reads back as the same value (float: as the same
// single-precision value).
function shortestParts(v, f32) {
  let e = v.toExponential();
  if (f32) for (let p = 0; p < 9; p++) { const t = v.toExponential(p); if (Math.fround(Number(t)) === v) { e = t; break; } }
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(e);
  return {neg: m[1] === "-", digits: m[2] + (m[3] || ""), exp: Number(m[4])};
}
function expText(exp) { const a = Math.abs(exp); return "e" + (exp < 0 ? "-" : "+") + (a < 10 ? "0" : "") + a; }
function nonFinite(v) { return Number.isNaN(v) ? "nan" : v < 0 ? "-inf" : "inf"; }
// Fixed notation of a digit string with the decimal point after digit (exp + 1).
function placePoint(digits, exp) {
  if (exp < 0) return "0." + "0".repeat(-exp - 1) + digits;
  if (digits.length <= exp + 1) return digits + "0".repeat(exp + 1 - digits.length);
  return digits.slice(0, exp + 1) + "." + digits.slice(exp + 1);
}
// {fmt} "{}" of a floating-point value: shortest round-trip digits, exponent notation when the decimal exponent is
// below -4 or at least 16 (1e+20, 1e-07, 0.1 for 0.1f).
function fmtShortest(v, f32) {
  if (!Number.isFinite(v)) return nonFinite(v);
  if (v === 0) return Object.is(v, -0) ? "-0" : "0";
  const p = shortestParts(v, f32);
  const sign = p.neg ? "-" : "";
  if (p.exp < -4 || p.exp >= 16) return sign + p.digits[0] + (p.digits.length > 1 ? "." + p.digits.slice(1) : "") + expText(p.exp);
  return sign + placePoint(p.digits, p.exp);
}
// %e with precision: two-digit exponent at least (1.000000e+00).
function fmtExp(v, precision) {
  if (!Number.isFinite(v)) return nonFinite(v);
  const t = v.toExponential(precision);
  const m = /^(-?[\d.]+)e([+-]\d+)$/.exec(t);
  return m[1] + expText(Number(m[2]));
}
// %g / {:g} / {:.N}: general format with N significant digits (default 6), trailing zeros removed unless alt.
function fmtGeneral(v, precision, alt) {
  if (!Number.isFinite(v)) return nonFinite(v);
  const P = precision === undefined ? 6 : Math.max(1, precision);
  if (v === 0) return (Object.is(v, -0) ? "-0" : "0") + (alt ? "." + "0".repeat(P - 1) : "");
  const t = v.toExponential(P - 1);
  const X = Number(/e([+-]\d+)$/.exec(t)[1]);
  let out;
  if (P > X && X >= -4) out = v.toFixed(P - 1 - X);
  else out = fmtExp(v, P - 1);
  if (!alt) out = out.replace(/(\.\d*?)0+(?=$|e)/, "$1").replace(/\.(?=$|e)/, "");
  return out;
}`);
def('fmt', ['numFmt'], String.raw`
// {fmt} / std::format subset: {}, {n}, fill/align/width, .precision with f/e/g, x X o b c d s. Floating-point values
// follow the C++ rules (shortest round-trip for {}, general format for g and a bare precision, two-digit exponents).
// Unknown specs and nested replacement fields ({:>{}}, dynamic width / precision) throw.
function fmt(format, ...args) {
  format = String(format);
  let next = 0, out = "";
  for (let i = 0; i < format.length; i++) {
    const ch = format[i];
    if (ch === "}") { if (format[i + 1] === "}") i++; out += "}"; continue; }
    if (ch !== "{") { out += ch; continue; }
    if (format[i + 1] === "{") { out += "{"; i++; continue; }
    const close = format.indexOf("}", i + 1);
    const inner = close < 0 ? "" : format.slice(i + 1, close);
    if (close < 0 || inner.includes("{")) throw new Error("cpp2js: untranslated format string " + JSON.stringify(format) + ": nested replacement field (dynamic width or precision) or unclosed {");
    const m = /^(\d*)(?::([\s\S]*))?$/.exec(inner);
    if (!m) throw new Error("cpp2js: unsupported format field {" + inner + "}");
    const raw = args[m[1] === "" ? next++ : Number(m[1])];
    out += fmtField(raw, m[2] || "");
    i = close;
  }
  return out;
}
function fmtField(raw, spec) {
  const s = /^(?:([^{}])?([<>^]))?([+\- ])?(#)?(0)?(\d+)?(?:\.(\d+))?([xXobcdfFeEgGs])?$/.exec(spec);
  if (!s) throw new Error("cpp2js: unsupported format spec {:" + spec + "}");
  const [, fill = " ", align, sign, alt, zero, width, prec, type] = s;
  const precision = prec === undefined ? undefined : Number(prec);
  const {kind, v} = numUntag(raw);
  const isFloat = kind === "f32" || kind === "f64" || (typeof v === "number" && kind === null && !Number.isInteger(v));
  let out;
  const num = typeof v === "bigint" ? v : Number(v);
  switch (type) {
    case "x": case "X": case "o": case "b": {
      const radix = {x: 16, X: 16, o: 8, b: 2}[type];
      let t = (typeof v === "bigint" ? v : Math.trunc(num)).toString(radix);
      if (type === "X") t = t.toUpperCase();
      const neg = t.startsWith("-");
      out = (neg ? "-" : "") + (alt ? {x: "0x", X: "0X", o: "0", b: "0b"}[type] : "") + (neg ? t.slice(1) : t); break;
    }
    case "d": out = String(typeof v === "bigint" ? v : Math.trunc(num)); break;
    case "c": out = String.fromCharCode(Number(v)); break;
    case "f": case "F": out = Number.isFinite(num) ? num.toFixed(precision === undefined ? 6 : precision) : nonFinite(num); if (type === "F") out = out.toUpperCase(); break;
    case "e": case "E": out = fmtExp(num, precision === undefined ? 6 : precision); if (type === "E") out = out.toUpperCase(); break;
    case "g": case "G": out = fmtGeneral(num, precision, !!alt); if (type === "G") out = out.toUpperCase(); break;
    default:
      if (typeof v === "boolean") out = v ? "true" : "false";
      else if (kind === "char") out = String.fromCharCode(Number(v));
      else if (typeof v === "number" && (isFloat || precision !== undefined)) out = precision !== undefined ? fmtGeneral(v, precision, !!alt) : fmtShortest(v, kind === "f32");
      else out = String(v);
      if (type === "s" && precision !== undefined) out = out.slice(0, precision);
  }
  if ((sign === "+" || sign === " ") && typeof num === "number" && num >= 0 && type !== "s" && type !== "c" && typeof v !== "string") out = sign + out;
  const w = Number(width || 0);
  if (out.length >= w) return out;
  if (zero && !align) return out.replace(/^([+ -]?(?:0[xXbB])?)/, p => p + "0".repeat(w - out.length));
  const pad = fill.repeat(w - out.length);
  if (align === "<" || (!align && (typeof v === "string" || typeof v === "boolean" || kind === "char"))) return out + pad;
  if (align === "^") { const h = Math.floor(pad.length / 2); return pad.slice(0, h) + out + pad.slice(h); }
  return pad + out;
}`);
def('printfFormat', [], `__FORMAT_SOURCE__`);
def('sprintf', ['printfFormat'], `
// printf subset of src/log-format.js (same formatter as sdk.logger.*F); %p prints "[ptr]".
function sprintf(format, ...args) { return __cpp2js_format(String(format).replace(/%p/g, "[ptr]"), args); }`);
def('stream', ['numFmt'], `
// std::cout << a << b: parts are values or manipulator markers; the line goes to sdk.logger. float / double parts
// (tagged by the translator) print like the default ostream format, %g with precision 6.
function stream(level, parts) {
  let text = "", hex = false, bools = false, upper = false;
  for (const p of parts) {
    if (p && p.__manip) {
      if (p.__manip === "hex") hex = true; else if (p.__manip === "dec" || p.__manip === "oct") hex = false;
      else if (p.__manip === "boolalpha") bools = true; else if (p.__manip === "noboolalpha") bools = false;
      else if (p.__manip === "uppercase") upper = true; else if (p.__manip === "nouppercase") upper = false;
      continue;
    }
    const t = numUntag(p);
    if (t.kind === "char") { text += String.fromCharCode(Number(t.v)); continue; }
    if (t.kind === "f32" || t.kind === "f64" || (typeof p === "number" && !Number.isInteger(p))) { const g = fmtGeneral(Number(t.v), 6, false); text += upper ? g.toUpperCase() : g; continue; }
    if (typeof p === "boolean") text += bools ? String(p) : (p ? "1" : "0");
    else if (hex && (typeof p === "number" || typeof p === "bigint")) { const t = (typeof p === "bigint" ? p : Math.trunc(p)).toString(16); text += upper ? t.toUpperCase() : t; }
    else text += String(p);
  }
  text = text.replace(/\\n$/, "");
  __sdk.logger[level](__handle, text);
}`);
def('manip', [], `
const manip = Object.freeze(Object.fromEntries(["hex", "dec", "oct", "boolalpha", "noboolalpha", "uppercase", "nouppercase"].map(k => [k, Object.freeze({__manip: k})])));`);
def('rttiName', [], `
const RTTI_BUILTINS = new Set(["Bool", "Int8", "Uint8", "Int16", "Uint16", "Int32", "Uint32", "Int64", "Uint64", "Float", "Double", "String", "CName", "TweakDBID"]);`);
def('nativeImpl', [], `
// Adapts a C++ native function (aContext, aFrame, aOut, a4) to the impl conventions of RED4ext-MP:
// member impls receive (self, ...args), global/static impls (...args). GetParameter reads args in order.
function nativeImpl(fn, member) {
  const run = (self, args) => { const frame = {args, i: 0}; const out = {value: undefined}; fn(self, frame, out, 0); return out.value; };
  return member ? (self, ...args) => run(self, args) : (...args) => run(null, args);
}
function param(frame) {
  if (!frame || !Array.isArray(frame.args)) throw new Error("cpp2js: GetParameter needs the frame of a registered native function");
  if (frame.i >= frame.args.length) throw new Error("cpp2js: GetParameter read past the " + frame.args.length + " supplied argument(s)");
  return frame.args[frame.i++];
}`);
def('createFunction', ['nativeImpl', 'untranslated'], `
// CGlobalFunction / CClassFunction / CClassStaticFunction builder with the C++ member names.
function createFunction(kind, owner, fullName, shortName, impl, where) {
  if (typeof impl !== "function") untranslated(where, "native function without a translated body", fullName, null);
  const b = {kind, owner, fullName, shortName, impl, params: [], returnType: null, flags: {isNative: true}, where};
  b.AddParam = (type, name, isOut, isOptional) => { b.params.push({name: String(name), type: String(type), out: !!isOut, optional: !!isOptional}); return true; };
  b.SetReturnType = type => { b.returnType = String(type); return true; };
  b.GetName = () => fullName;
  b.toDescriptor = member => {
    const flags = {...b.flags};
    if (kind === "static") flags.isStatic = true;
    const d = {name: shortName, params: b.params.map(p => ({...p})), returnType: b.returnType, flags, impl: nativeImpl(impl, member && !flags.isStatic)};
    if (fullName !== shortName) d.fullName = fullName;
    return d;
  };
  return b;
}
function registerGlobalFunction(b) {
  if (!b || typeof b.toDescriptor !== "function") throw new Error("cpp2js: RegisterFunction expects a CGlobalFunction builder");
  return !!__sdk.rttiSystem.RegisterFunction(b.toDescriptor(false));
}`);
def('localClass', ['createFunction', 'untranslated', 'rttiName'], `
const classRegistry = new Map();
// Name of a class facade (engine facades are checked first: unknown members of them throw).
const classNameOf = v => !v ? null : typeof v.__engineClass === "string" ? v.__engineClass : (v.__localClass || null);
const isLocalClass = v => !!v && typeof v.__engineClass !== "string" && typeof v.__localClass === "string";
// TTypedClass<T> facade over sdk.rttiSystem (local registry only).
function localClass(name, properties) {
  let parent = null, mp = null;
  const pending = [];
  const facade = {name, flags: {isNative: true}, properties: properties || []};
  Object.defineProperty(facade, "parent", {enumerable: true, get: () => parent, set: v => {
    const pname = classNameOf(v);
    if (mp && pname && pname !== "IScriptable") untranslated(name, "class parent set after RegisterType", String(pname), "set the parent before sdk.rttiSystem.RegisterType");
    parent = v;
  }});
  Object.defineProperty(facade, "mp", {get: () => mp});
  facade.__localClass = name;
  facade.GetName = () => name;
  facade.__register = asyncId => {
    if (mp) throw new Error("cpp2js: class registered twice: " + name);
    const pname = classNameOf(parent);
    if (pname && pname !== "IScriptable" && !isLocalClass(parent)) untranslated(name, "engine parent class " + pname, name, "a local parent class registered by this plugin");
    mp = __sdk.rttiSystem.RegisterType({kind: "class", name, parent: isLocalClass(parent) ? parent.__localClass : undefined,
      flags: facade.flags, properties: facade.properties, functions: pending.splice(0)}, asyncId);
    return mp;
  };
  facade.RegisterFunction = b => {
    if (!b || typeof b.toDescriptor !== "function") throw new Error("cpp2js: RegisterFunction expects a function builder");
    const d = b.toDescriptor(true);
    if (!mp) { pending.push(d); return true; }
    mp.RegisterFunction(d);
    return true;
  };
  facade.GetFunction = n => mp ? mp.GetFunction(n) : null;
  facade.GetProperty = n => mp ? mp.GetProperty(n) : null;
  facade.CreateInstance = init => { if (!mp) throw new Error("cpp2js: class not registered yet: " + name); return mp.CreateInstance(init); };
  classRegistry.set(name, facade);
  return facade;
}
function registerType(cls, asyncId) {
  if (!cls || typeof cls.__register !== "function") throw new Error("cpp2js: RegisterType expects a TTypedClass facade");
  cls.__register(asyncId);
  return true;
}
// CClass facade for an engine class: only RegisterFunction (sdk.natives) and GetFunction (ExecuteFunction) exist.
function engineClass(name, where) {
  const facade = {__engineClass: name, name, GetName: () => name,
    GetFunction: fn => Object.freeze({className: name, name: fn, GetName: () => fn, shortName: fn, fullName: fn}),
    RegisterFunction: b => {
      if (!b || typeof b.toDescriptor !== "function") throw new Error("cpp2js: RegisterFunction expects a function builder");
      const isStatic = b.kind === "static" || !!b.flags.isStatic;
      const spec = {className: name, methodName: b.shortName, static: isStatic, impl: nativeImpl(b.impl, !isStatic)};
      if (b.params.length) { spec.params = b.params.filter(p => !p.out).map(p => p.type); spec.outParams = b.params.filter(p => p.out).length; }
      if (b.returnType && RTTI_BUILTINS.has(b.returnType)) spec.returnType = b.returnType;
      __sdk.natives.RegisterClassFunction(spec);
      return true;
    }};
  return new Proxy(facade, {get: (t, k) => {
    if (typeof k === "symbol") return undefined;
    if (Object.prototype.hasOwnProperty.call(t, k)) return t[k];
    return untranslated(where, "engine RTTI class member \\"" + String(k) + "\\" of " + name, name, "sdk.natives.ExecuteFunction(obj, name, ...args); sdk.natives.GetClass(name) of RED4ext-MP 0.3.0 gives the class wrapper (statics, New) when the MpClasses catalog is packaged");
  }, set: (_, k) => untranslated(where, "engine RTTI class write \\"" + String(k) + "\\"", name, null)});
}
function getClass(name, where) { return classRegistry.get(name) || engineClass(name, where); }`);
def('fnName', [], `
function fnName(f) {
  if (typeof f === "string") return f;
  if (f && typeof f.GetName === "function") return f.GetName();
  throw new Error("cpp2js: ExecuteFunction expects a function name or a GetFunction() result");
}`);
def('gameState', [], `
// RED4ext::v1::GameState {OnEnter, OnUpdate, OnExit}; nullptr members are omitted.
function gameState(onEnter, onUpdate, onExit) {
  const src = onEnter && typeof onEnter === "object" ? onEnter : {OnEnter: onEnter, OnUpdate: onUpdate, OnExit: onExit};
  const out = {};
  for (const k of ["OnEnter", "OnUpdate", "OnExit"]) if (src[k] !== null && src[k] !== undefined) {
    if (typeof src[k] !== "function") throw new Error("cpp2js: GameState." + k + " must be a function");
    out[k] = src[k];
  }
  return out;
}`);
def('gameInstance', ['poison'], `
const GAME_INSTANCE = poison("ScriptGameInstance", "ScriptGameInstance value used outside a native call argument", "RED4ext::ScriptGameInstance", "sdk.natives.ScriptGameInstance.Get()");`);
def('legacyInterface', ['poison'], `
function legacyInterface(where) {
  return poison(where, "RED4ext 0.x IRED4ext interface", "const RED4ext::IRED4ext* aInterface", "the v1 sdk table (sdk.hooking / sdk.gameStates / sdk.scripts)");
}`);

const ORDER = Object.keys(H);

function formatSource() {
  const file = path.join(__dirname, '..', '..', 'src', 'log-format.js');
  const text = fs.readFileSync(file, 'utf8');
  if (!/const formatLogMessage = /.test(text)) throw Error('src/log-format.js changed: formatLogMessage not found');
  return '// Copied from src/log-format.js at conversion time (sdk.logger formatter).\n' + text.replace('const formatLogMessage = ', 'const __cpp2js_format = ').trim();
}

// Returns the helper block for the given helper names (dependencies included, stable order).
function helperBlock(used) {
  const need = new Set(['untranslated']);
  const add = n => { if (need.has(n) && n !== 'untranslated') return; need.add(n); for (const d of H[n].deps) add(d); };
  for (const n of used) {
    const owner = ORDER.find(k => k === n) || EXPORTS_OF[n];
    if (!owner || !H[owner]) throw Error('Unknown cpp2js helper: ' + n);
    add(owner);
  }
  const blocks = [];
  const names = [];
  for (const k of ORDER) {
    if (!need.has(k)) continue;
    blocks.push(k === 'printfFormat' ? formatSource() : H[k].code);
    for (const e of EXPORTS[k] || [k]) names.push(e);
  }
  return 'const __cpp2js = (() => {\n' + indent(blocks.join('\n'), 2) + '\n  return Object.freeze({' + names.join(', ') + '});\n})();';
}
const EXPORTS = {printfFormat: [], rttiName: [], stdError: ['stdError', 'isA', 'isBug'], at: ['at', 'substr'], bits64: ['bit64', 'i64'], numFmt: ['fmtF32', 'fmtF64', 'fmtChar'], fmt: ['fmt'], moveFrom: ['moveFrom', 'take'], shl64: ['shl64', 'shr64'], sortedEntries: ['sortedEntries', 'sortedValues'], u64: ['u64', 'toU64'], vecInit: ['vecInit', 'fillClone'], nativeImpl: ['nativeImpl', 'param'], createFunction: ['createFunction', 'registerGlobalFunction'],
  localClass: ['localClass', 'registerType', 'engineClass', 'getClass'], gameInstance: ['GAME_INSTANCE']};
const EXPORTS_OF = {};
for (const [k, list] of Object.entries(EXPORTS)) for (const e of list) EXPORTS_OF[e] = k;
const indent = (s, n) => s.split('\n').map(l => (l ? ' '.repeat(n) + l : l)).join('\n');

module.exports = {helperBlock, HELPERS: H};
