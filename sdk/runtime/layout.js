'use strict';
// Type registry and C++ struct layout model for the 1:1 translation of RED4ext.SDK (sdk/RED4ext).
//
// C++ gives every SDK struct a memory layout that the compiler computes and RED4EXT_ASSERT_SIZE /
// RED4EXT_ASSERT_OFFSET check. JS objects have no memory layout, so the translation keeps the layout as data:
// every translated struct declares its fields in C++ order with their C++ types (and the offset written in the
// upstream comment, when there is one). This module computes sizes and offsets with the MSVC x64 rules and
// compares them with the declared offsets and the translated asserts. Nothing here reads or writes game memory.
//
// Names are registered without the leading `RED4ext::` (the root namespace of the SDK).

class LayoutError extends Error {
  constructor(message) { super(message); this.name = 'LayoutError'; }
}

const registry = new Map();     // qualified name -> entry
const providers = [];           // lazy sources of entries: name => entry | undefined
const byClass = new WeakMap();  // class -> entry
const pendingAsserts = [];      // translated RED4EXT_ASSERT_SIZE / RED4EXT_ASSERT_OFFSET
const layoutCache = new Map();  // canonical type key -> layout
let epoch = 0;                  // grows with every hand-written declaration: provisional layouts are computed again
let cacheGeneration = 0;        // grows when the cache is dropped (a generated fallback got its hand-written declaration)

const P = (size, align, zero) => Object.freeze({kind: 'prim', size, align, zero});
const O = (size, align) => Object.freeze({kind: 'opaque', size, align});
const PRIMS = {
  'bool': P(1, 1, 'bool'),
  'char': P(1, 1, 'i8'), 'signed char': P(1, 1, 'i8'), 'unsigned char': P(1, 1, 'u8'), 'char8_t': P(1, 1, 'u8'),
  'int8_t': P(1, 1, 'i8'), 'uint8_t': P(1, 1, 'u8'), 'std::byte': P(1, 1, 'u8'), 'BYTE': P(1, 1, 'u8'),
  'short': P(2, 2, 'i16'), 'unsigned short': P(2, 2, 'u16'), 'int16_t': P(2, 2, 'i16'), 'uint16_t': P(2, 2, 'u16'),
  'wchar_t': P(2, 2, 'u16'), 'char16_t': P(2, 2, 'u16'), 'WORD': P(2, 2, 'u16'),
  'int': P(4, 4, 'i32'), 'unsigned int': P(4, 4, 'u32'), 'unsigned': P(4, 4, 'u32'), 'signed': P(4, 4, 'i32'), 'signed int': P(4, 4, 'i32'),
  'long': P(4, 4, 'i32'), 'unsigned long': P(4, 4, 'u32'), 'int32_t': P(4, 4, 'i32'), 'uint32_t': P(4, 4, 'u32'), 'char32_t': P(4, 4, 'u32'),
  'DWORD': P(4, 4, 'u32'), 'BOOL': P(4, 4, 'i32'), 'LONG': P(4, 4, 'i32'), 'ULONG': P(4, 4, 'u32'), 'UINT': P(4, 4, 'u32'), 'HRESULT': P(4, 4, 'i32'),
  'long long': P(8, 8, 'i64'), 'unsigned long long': P(8, 8, 'u64'), 'int64_t': P(8, 8, 'i64'), 'uint64_t': P(8, 8, 'u64'),
  '__int64': P(8, 8, 'i64'), 'unsigned __int64': P(8, 8, 'u64'), 'size_t': P(8, 8, 'u64'), 'uintptr_t': P(8, 8, 'u64'), 'intptr_t': P(8, 8, 'i64'),
  'ptrdiff_t': P(8, 8, 'i64'), 'DWORD64': P(8, 8, 'u64'), 'ULONG_PTR': P(8, 8, 'u64'), 'SIZE_T': P(8, 8, 'u64'), 'UINT64': P(8, 8, 'u64'),
  'float': P(4, 4, 'f32'), 'double': P(8, 8, 'f64'), 'long double': P(8, 8, 'f64'),
  'HANDLE': P(8, 8, 'ptr'), 'HMODULE': P(8, 8, 'ptr'), 'HWND': P(8, 8, 'ptr'), 'HINSTANCE': P(8, 8, 'ptr'), 'LPVOID': P(8, 8, 'ptr'),
  'std::nullptr_t': P(8, 8, 'ptr'),
  // Opaque Windows / MSVC STL types (x64 release layout).
  'CRITICAL_SECTION': O(0x28, 8), 'SRWLOCK': O(8, 8), 'CONDITION_VARIABLE': O(8, 8), 'GUID': O(16, 4), 'LARGE_INTEGER': O(8, 8),
  'std::mutex': O(0x50, 8), 'std::recursive_mutex': O(0x50, 8), 'std::shared_mutex': O(8, 8), 'std::condition_variable': O(0x48, 8),
  'std::string': O(0x20, 8), 'std::wstring': O(0x20, 8), 'std::string_view': O(0x10, 8), 'std::wstring_view': O(0x10, 8),
  'std::filesystem::path': O(0x20, 8), 'std::atomic_flag': O(4, 4), 'std::thread': O(0x10, 8), 'std::thread::id': O(4, 4),
  'std::atomic_int32_t': P(4, 4, 'i32'), 'std::atomic_uint32_t': P(4, 4, 'u32'), 'std::atomic_int64_t': P(8, 8, 'i64'), 'std::atomic_bool': P(1, 1, 'bool'),
  // Direct3D 12 / WRL types that the GpuApi headers embed (third-party: only their size is modelled).
  'D3D12_CPU_DESCRIPTOR_HANDLE': O(8, 8), 'D3D12_GPU_DESCRIPTOR_HANDLE': O(8, 8), 'D3D12_RESOURCE_BARRIER': O(0x20, 8),
  'Microsoft::WRL::Wrappers::Event': O(0x10, 8), // HandleT: a vtable pointer and the handle
};
const STD_INTS = /^std::(u?int(?:8|16|32|64)_t|size_t|uintptr_t|intptr_t|ptrdiff_t)$/;
const BUILTIN_WORDS = new Set(['unsigned', 'signed', 'long', 'short', 'int', 'char', 'float', 'double', 'bool', 'void', 'wchar_t', '__int64',
  'char8_t', 'char16_t', 'char32_t']);
const SKIP_WORDS = new Set(['const', 'volatile', 'struct', 'class', 'enum', 'union', 'typename', 'mutable', 'constexpr', 'static', 'inline',
  '__ptr64', '__fastcall', '__cdecl', '__stdcall', 'noexcept']);

// std templates with a fixed x64 MSVC size.
const STD_TEMPLATES = {
  'Microsoft::WRL::ComPtr': () => [8, 8], // one interface pointer
  'std::function': () => [0x40, 8], 'std::unique_ptr': () => [8, 8], 'std::shared_ptr': () => [0x10, 8], 'std::weak_ptr': () => [0x10, 8],
  'std::vector': () => [0x18, 8], 'std::span': () => [0x10, 8], 'std::basic_string_view': () => [0x10, 8], 'std::initializer_list': () => [0x10, 8],
  'std::atomic': (args, ctx) => measure(args[0], ctx).slice(0, 2),
  'std::array': (args, ctx) => { const [s, a] = measure(args[0], ctx); return [s * constArg(args[1], ctx), a]; },
  'std::pair': (args, ctx) => {
    const [s1, a1] = measure(args[0], ctx), [s2, a2] = measure(args[1], ctx);
    const align = Math.max(a1, a2);
    return [alignUp(alignUp(s1, a2) + s2, align), align];
  },
  'std::optional': (args, ctx) => { const [s, a] = measure(args[0], ctx); return [alignUp(s + 1, a), a]; },
};

const alignUp = (value, align) => align > 1 ? Math.ceil(value / align) * align : value;

// ---------------------------------------------------------------------------------------------------------------
// Type strings
// ---------------------------------------------------------------------------------------------------------------
const TYPE_TOKEN = /\s*(::|\.\.\.|&&|[A-Za-z_]\w*|0[xX][0-9A-Fa-f]+[uUlL]*|\d+[uUlL]*|[<>,*&()\[\]:+\-\/~])/y;
const typeCache = new Map();

function lexType(str) {
  const out = [];
  TYPE_TOKEN.lastIndex = 0;
  let m, last = 0;
  while (TYPE_TOKEN.lastIndex < str.length && (m = TYPE_TOKEN.exec(str))) { out.push(m[1]); last = TYPE_TOKEN.lastIndex; }
  if (str.slice(last).trim()) throw new LayoutError('Cannot read type "' + str + '"');
  return out;
}

const isNumberText = s => /^(?:0[xX][0-9A-Fa-f]+|\d+)[uUlL]*$/.test(s);
const numberOf = s => { const v = s.replace(/[uUlL]+$/, ''); return /^0[xX]/.test(v) ? parseInt(v, 16) : parseInt(v, 10); };

// Parses a C++ type spelling into {name, args, ptr, ref, fn, fnptr, count, bits}. Template arguments are type nodes or
// {value: number} / {expr: string} for non-type arguments.
function parseType(str) {
  if (typeof str !== 'string') throw new LayoutError('Type must be a string, got ' + typeof str);
  const hit = typeCache.get(str);
  if (hit) return hit;
  const toks = lexType(str);
  let i = 0;
  const rawUntil = inBrackets => {
    // raw token text up to a `,` or closer at depth 0; inside [ ] the angle brackets are operators (`>> 3`)
    let depth = 0;
    const start = i;
    for (; i < toks.length; i++) {
      const t = toks[i];
      if (inBrackets && (t === '<' || t === '>')) continue;
      if (t === '<' || t === '(' || t === '[') depth++;
      else if (t === '>' || t === ')' || t === ']') { if (!depth) break; depth--; }
      else if (t === ',' && !depth) break;
    }
    return toks.slice(start, i);
  };
  const node = (function one() {
    const n = {name: '', args: null, ptr: 0, ref: false, fn: false, fnptr: false, count: null, bits: null};
    const words = [];
    while (i < toks.length) {
      const t = toks[i];
      if (SKIP_WORDS.has(t)) { i++; continue; }
      if (BUILTIN_WORDS.has(t) && !n.name) { words.push(t); i++; continue; }
      if (t === '::') { if (n.name) n.name += '::'; i++; continue; }
      if (/^[A-Za-z_]/.test(t)) {
        if (n.name && !n.name.endsWith('::')) break; // a second identifier: declarator name, not part of the type
        n.name += t;
        i++;
        if (toks[i] === '<') {
          i++;
          const args = [];
          while (i < toks.length && toks[i] !== '>') {
            const raw = rawUntil();
            const text = raw.join(' ');
            if (raw.length && raw.every(x => isNumberText(x) || '+-*/()'.includes(x))) args.push({value: evalConst(text, null)});
            else args.push(parseType(text));
            if (toks[i] === ',') i++;
          }
          i++; // '>'
          if (toks[i] === '::') { n.name += '<' + args.map(typeText).join(', ') + '>'; continue; } // nested name of a template
          n.args = args;
        }
        continue;
      }
      if (t === '*') { n.ptr++; i++; continue; }
      if (t === '&' || t === '&&') { n.ref = true; i++; continue; }
      if (t === '...') { i++; continue; }
      if (t === '(') {
        // (*name)(args) / (Class::*)(args) : pointer to function ; (args) : function type
        i++;
        const inner = [];
        let depth = 1;
        for (; i < toks.length; i++) { if (toks[i] === '(') depth++; else if (toks[i] === ')' && --depth === 0) break; inner.push(toks[i]); }
        i++;
        if (inner.includes('*') && toks[i] === '(') {
          n.fnptr = true;
          depth = 0;
          for (; i < toks.length; i++) { if (toks[i] === '(') depth++; else if (toks[i] === ')' && --depth === 0) { i++; break; } }
        } else n.fn = true;
        continue;
      }
      if (t === '[') {
        i++;
        const raw = rawUntil(true);
        i++; // ']'
        const text = raw.join(' ');
        const c = raw.length && raw.every(x => isNumberText(x) || '+-*/()'.includes(x)) ? evalConst(text, null) : {expr: text};
        n.count = n.count === null ? c : (typeof c === 'number' && typeof n.count === 'number' ? n.count * c : {expr: '(' + countText(n.count) + ')*(' + countText(c) + ')'});
        continue;
      }
      if (t === ':' && isNumberText(toks[i + 1] || '')) { n.bits = numberOf(toks[i + 1]); i += 2; continue; }
      break;
    }
    if (words.length) n.name = normalizeBuiltin(words);
    return n;
  })();
  if (i < toks.length) throw new LayoutError('Cannot read type "' + str + '" (stopped at "' + toks[i] + '")');
  if (!node.name && !node.fn && !node.fnptr) throw new LayoutError('Cannot read type "' + str + '"');
  typeCache.set(str, node);
  return node;
}

const countText = c => typeof c === 'number' ? String(c) : c.expr;

function normalizeBuiltin(words) {
  const has = w => words.includes(w);
  const longs = words.filter(w => w === 'long').length;
  if (has('void')) return 'void';
  if (has('bool')) return 'bool';
  if (has('float')) return 'float';
  if (has('double')) return longs ? 'long double' : 'double';
  if (has('wchar_t')) return 'wchar_t';
  for (const w of ['char8_t', 'char16_t', 'char32_t']) if (has(w)) return w;
  if (has('char')) return has('unsigned') ? 'unsigned char' : has('signed') ? 'signed char' : 'char';
  if (has('short')) return has('unsigned') ? 'unsigned short' : 'short';
  if (has('__int64') || longs >= 2) return has('unsigned') ? 'unsigned long long' : 'long long';
  if (longs === 1) return has('unsigned') ? 'unsigned long' : 'long';
  return has('unsigned') ? 'unsigned int' : 'int';
}

// Canonical spelling of a parsed type (used as a cache key and in messages).
function typeText(n) {
  if (n.value !== undefined) return String(n.value);
  if (n.expr !== undefined) return n.expr;
  let s = n.name || 'void';
  if (n.args) s += '<' + n.args.map(typeText).join(', ') + '>';
  if (n.fn) s += '()';
  if (n.fnptr) s += '(*)()';
  s += '*'.repeat(n.ptr);
  if (n.ref) s += '&';
  if (n.count !== null) s += '[' + countText(n.count) + ']';
  if (n.bits !== null) s += ':' + n.bits;
  return s;
}

// Integer constant expression: numbers, + - * / << >> ( ), sizeof(T), and names bound in ctx.params.
function evalConst(text, ctx) {
  const toks = lexType(String(text));
  let i = 0;
  const primary = () => {
    const t = toks[i++];
    if (t === undefined) throw new LayoutError('Bad constant expression "' + text + '"');
    if (t === '(') { const v = shift(); if (toks[i++] !== ')') throw new LayoutError('Bad constant expression "' + text + '"'); return v; }
    if (t === '-') return -primary();
    if (t === '+') return primary();
    if (isNumberText(t)) return numberOf(t);
    if (t === 'sizeof' && toks[i] === '(') {
      i++;
      let depth = 1;
      const inner = [];
      for (; i < toks.length; i++) { if (toks[i] === '(') depth++; else if (toks[i] === ')' && --depth === 0) break; inner.push(toks[i]); }
      i++;
      return measure(parseType(inner.join(' ')), ctx || ROOT)[0];
    }
    if (/^[A-Za-z_]/.test(t)) {
      let name = t;
      while (toks[i] === '::' && toks[i + 1]) { name += '::' + toks[i + 1]; i += 2; }
      const bound = ctx && ctx.params && ctx.params.get(name);
      if (bound && bound.value !== undefined) return bound.value;
      const k = ctx && ctx.constants && ctx.constants[name];
      if (typeof k === 'number') return k;
      throw new LayoutError('Unknown constant "' + name + '" in "' + text + '"');
    }
    throw new LayoutError('Bad constant expression "' + text + '"');
  };
  const product = () => { let v = primary(); while (toks[i] === '*' || toks[i] === '/') { const op = toks[i++]; const r = primary(); v = op === '*' ? v * r : Math.trunc(v / r); } return v; };
  const sum = () => { let v = product(); while (toks[i] === '+' || toks[i] === '-') { const op = toks[i++]; const r = product(); v = op === '+' ? v + r : v - r; } return v; };
  // `>>` and `<<` arrive as two tokens (the lexer keeps `>` single for template argument lists)
  const shift = () => {
    let v = sum();
    while ((toks[i] === '>' && toks[i + 1] === '>') || (toks[i] === '<' && toks[i + 1] === '<')) {
      const op = toks[i]; i += 2;
      const r = sum();
      v = op === '>' ? Math.floor(v / 2 ** r) : v * 2 ** r;
    }
    return v;
  };
  const v = shift();
  if (i !== toks.length) throw new LayoutError('Bad constant expression "' + text + '"');
  return v;
}

// A static constant of the struct whose members are being laid out (`static constexpr uint32_t MaxEntries = 2048;`),
// named where a template argument is expected: StaticArray<Box, MaxEntries>.
const namedConstant = (arg, ctx) => {
  const k = ctx && ctx.constants && !arg.args && !arg.ptr && !arg.ref && arg.count === null ? ctx.constants[arg.name] : undefined;
  return typeof k === 'number' ? k : undefined;
};

const constArg = (arg, ctx) => {
  if (arg.value !== undefined) return arg.value;
  if (arg.expr !== undefined) return evalConst(arg.expr, ctx);
  // a name bound to a non-type template parameter
  const bound = ctx && ctx.params && ctx.params.get(arg.name);
  if (bound && bound.value !== undefined) return bound.value;
  const named = namedConstant(arg, ctx);
  if (named !== undefined) return named;
  throw new LayoutError('Expected a constant template argument, got ' + typeText(arg));
};

// ---------------------------------------------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------------------------------------------
const ROOT = Object.freeze({scope: '', params: null, constants: null, outer: null});
const clean = name => String(name).replace(/^::/, '').replace(/^RED4ext::/, '');
const scopeOf = qualified => { const k = qualified.lastIndexOf('::'); return k < 0 ? '' : qualified.slice(0, k); };

function find(name) {
  let e = registry.get(name);
  if (e) return e;
  for (const p of providers) {
    e = p(name);
    if (e) { if (!registry.has(name)) registry.set(name, e); return registry.get(name); }
  }
  return null;
}

// C++-like unqualified lookup: innermost scope outwards.
function lookup(name, scope) {
  name = clean(name);
  if (PRIMS[name]) return PRIMS[name];
  const std = STD_INTS.exec(name);
  if (std) return PRIMS[std[1]];
  let s = scope || '';
  for (;;) {
    const e = find(s ? s + '::' + name : name);
    if (e) return e;
    if (!s) return null;
    s = scopeOf(s);
  }
}

function register(name, entry) {
  name = clean(name);
  const prev = registry.get(name);
  if (prev && prev !== entry && !(prev.generated && !entry.generated)) {
    if (prev.kind === entry.kind && prev.cls && prev.cls === entry.cls) return prev;
    throw new LayoutError('Type registered twice: ' + name);
  }
  entry.name = name;
  entry.scope = entry.scope === undefined ? scopeOf(name) : entry.scope;
  // the reflection struct stood in for this declaration while its module was loading: layouts built on it are stale
  if (prev && prev !== entry) { layoutCache.clear(); cacheGeneration++; }
  registry.set(name, entry);
  if (!entry.generated) epoch++;
  return entry;
}

/**
 * Registers a translated struct / class / union.
 *   struct(cls, 'ent::Entity', {base: 'IScriptable', align: 0x10, fields: {...}, vtable: {...}})
 * Field specs: 'uint32_t' | 'uint8_t[0x30]' | 'uint8_t:3' | ['Type', offset] | {type, offset, count, bits, align}
 *            | {union: {...}} | {struct: {...}}  (unnamed aggregate types; optional offset / pack). With
 *              `anonymous: true` the aggregate has no member name either (`union { ... };`): its members are
 *              members of the enclosing struct and the key is only a label.
 * `template: ['T', 'N']` makes the layout depend on the template arguments of the type string that names it.
 * `vtable` lists virtual functions as {name: vtableOffset | null}; names that the class does not implement get a
 * method that throws (there is no engine object behind a JS instance).
 */
function struct(cls, name, spec = {}) {
  if (cls !== null && typeof cls !== 'function') throw new LayoutError('struct() expects a class or null');
  const entry = register(name, {kind: 'struct', cls, spec, params: spec.template || null, generated: !!spec.generated});
  if (cls) {
    byClass.set(cls, entry);
    if (spec.vtable) installVirtuals(cls, entry.name, spec.vtable);
  }
  for (const a of spec.aliases || []) alias(a, entry.name, '');
  return cls;
}

function installVirtuals(cls, name, vtable) {
  for (const [fn, offset] of Object.entries(vtable)) {
    // keep a real implementation, own or inherited; an inherited engine stub is replaced so the message names this class
    if (Object.prototype.hasOwnProperty.call(cls.prototype, fn) || ((fn in cls.prototype) && cls.prototype[fn].engineVirtual !== true)) continue;
    const stub = function () {
      throw new LayoutError(name + '::' + fn + ' is an engine virtual function' + (offset === null || offset === undefined ? '' : ' (vtable +0x' + offset.toString(16).toUpperCase() + ')') +
        ': a JS object has no engine vtable; override it in a subclass or call the engine through a documented CyberMP API');
    };
    stub.engineVirtual = true;
    Object.defineProperty(cls.prototype, fn, {value: stub, writable: true, configurable: true, enumerable: false});
  }
}

/** `using Name = Target;` / `typedef Target Name;`. `params` makes it an alias template (`defaults`: {T: 'CResource'}). */
function alias(name, target, scope, params, defaults) {
  name = clean(name);
  if (registry.has(name)) { const p = registry.get(name); if (p.kind === 'alias' && p.target === target) return; if (p.generated) { registry.delete(name); } else throw new LayoutError('Type registered twice: ' + name); }
  register(name, {kind: 'alias', target, scope: scope === undefined ? scopeOf(name) : scope, params: params || null, defaults: defaults || null});
}

/** `enum class Name : underlying { A = 0, ... }`. Returns a frozen {A: 0, ...} (BigInt values for 64-bit enums). */
function defineEnum(name, underlying, members) {
  const u = lookup(underlying || 'int', '');
  if (!u || u.kind !== 'prim') throw new LayoutError('Enum ' + name + ' has an unknown underlying type ' + underlying);
  const obj = Object.freeze(Object.assign(Object.create(null), members));
  register(name, {kind: 'enum', size: u.size, align: u.align, zero: u.zero, underlying, members: obj});
  return obj;
}

/** A type with a known size and no translated fields (third-party or engine-internal). */
function opaque(name, size, align) { register(name, {kind: 'opaque', size, align}); }

/** A template whose size is given by a function of its arguments: (args, ctx) => [size, align]. */
function template(name, fn) { register(name, {kind: 'template', measure: fn}); }

function provider(fn) { providers.push(fn); }

// A class made by a template's of() (DynArray.of('CName')) is an instantiation: it carries the template arguments
// in a static TemplateArgs and has the layout of the template with those arguments.
const isInstantiation = cls => Object.prototype.hasOwnProperty.call(cls, 'TemplateArgs');
function templateArgsOf(cls) {
  if (!isInstantiation(cls) || !Array.isArray(cls.TemplateArgs)) return null;
  return cls.TemplateArgs.map(a => {
    if (typeof a === 'number') return {value: a};
    if (typeof a === 'function') {
      const n = nameOfClass(a);
      if (n === null) throw new LayoutError('Template argument ' + a.name + ' has no registered layout');
      return parseType(n);
    }
    return parseType(String(a));
  });
}
function nameOfClass(cls) {
  const e = byClass.get(cls);
  if (e) return e.name;
  if (!isInstantiation(cls)) return null;
  const base = byClass.get(Object.getPrototypeOf(cls));
  return base ? base.name + '<' + templateArgsOf(cls).map(typeText).join(', ') + '>' : null;
}
const entryOf = clsOrName => {
  if (typeof clsOrName === 'function') {
    let e = byClass.get(clsOrName);
    if (!e && isInstantiation(clsOrName)) e = byClass.get(Object.getPrototypeOf(clsOrName));
    if (!e) throw new LayoutError('Class ' + clsOrName.name + ' has no registered layout');
    return e;
  }
  const e = lookup(String(clsOrName), '');
  if (!e) throw new LayoutError('Unknown type ' + clsOrName);
  return e;
};

// ---------------------------------------------------------------------------------------------------------------
// Measuring
// ---------------------------------------------------------------------------------------------------------------
// Returns [size, align, entry, layout?] of a parsed type in a context {scope, params, constants, outer}.
function measure(node, ctx) {
  let size, align, entry = null, lay = null;
  if (node.ptr || node.ref || node.fnptr) { size = 8; align = 8; entry = PRIMS.HANDLE; }
  else if (node.fn) throw new LayoutError('A function type has no size: ' + typeText(node));
  else {
    const bound = ctx.params && !node.args && ctx.params.get(node.name);
    if (bound) {
      if (bound.value !== undefined) throw new LayoutError('Template argument ' + node.name + ' is a constant, not a type');
      [size, align, entry, lay] = measure(bound, ctx.outer || ROOT);
    } else {
      const std = node.args && STD_TEMPLATES[clean(node.name)];
      if (std) { [size, align] = std(node.args, ctx); entry = {kind: 'opaque', size, align}; }
      else {
        entry = lookup(node.name, ctx.scope);
        if (!entry) throw new LayoutError('Unknown type ' + typeText(node) + (ctx.scope ? ' (looked up from ' + ctx.scope + ')' : ''));
        if (entry.kind === 'alias') {
          let target = parseType(entry.target);
          let actx = {scope: entry.scope, params: null, constants: null, outer: ctx};
          if (entry.params) {
            const params = new Map();
            entry.params.forEach((p, k) => {
              if (node.args && node.args[k]) params.set(p, bindArg(node.args[k], ctx));
              else if (entry.defaults && entry.defaults[p] !== undefined) params.set(p, typeof entry.defaults[p] === 'number' ? {value: entry.defaults[p]} : parseType(entry.defaults[p]));
            });
            actx = {scope: entry.scope, params, constants: null, outer: ROOT};
          }
          [size, align, entry, lay] = measure(target, actx);
        } else if (entry.kind === 'prim' || entry.kind === 'enum' || entry.kind === 'opaque') { size = entry.size; align = entry.align; }
        else if (entry.kind === 'template') { [size, align] = entry.measure(node.args || [], ctx); }
        else if (entry.kind === 'struct') { lay = layoutEntry(entry, node.args, ctx); size = lay.size; align = lay.align; }
        else throw new LayoutError('Cannot measure ' + typeText(node));
      }
    }
  }
  if (node.count !== null) size *= typeof node.count === 'number' ? node.count : evalConst(node.count.expr, ctx);
  return [size, align, entry, lay];
}

// Resolves a template argument in the caller's context so it can travel into the instantiation.
function bindArg(arg, ctx) {
  if (arg.value !== undefined) return arg;
  if (arg.expr !== undefined) return {value: evalConst(arg.expr, ctx)};
  if (ctx.params && !arg.args && !arg.ptr && !arg.ref && ctx.params.has(arg.name)) return ctx.params.get(arg.name);
  const named = namedConstant(arg, ctx);
  if (named !== undefined) return {value: named};
  if (!ctx.params && !ctx.scope) return arg;
  // keep the lookup scope of the caller by rewriting names to their resolved, qualified form
  return qualify(arg, ctx);
}

function qualify(node, ctx) {
  if (node.value !== undefined || node.expr !== undefined) return bindArg(node, ctx);
  const bound = ctx.params && !node.args && ctx.params.get(node.name);
  if (bound) {
    if (!node.ptr && !node.ref && node.count === null) return bound;
    return Object.assign({}, bound, {ptr: (bound.ptr || 0) + node.ptr, ref: node.ref || bound.ref, count: node.count});
  }
  const named = namedConstant(node, ctx);
  if (named !== undefined) return {value: named};
  const e = node.name && !PRIMS[clean(node.name)] ? lookup(node.name, ctx.scope) : null;
  return Object.assign({}, node, {name: e && e.name ? e.name : node.name, args: node.args ? node.args.map(a => qualify(a, ctx)) : null});
}

function layoutEntry(entry, args, ctx) {
  let params = null, key = entry.name;
  if (entry.params) {
    params = new Map();
    const bound = (args || []).map(a => bindArg(a, ctx));
    // default template arguments: spec.templateDefaults = {InlineSize: 64, Hasher: 'HashMapHash<K>'}
    const defaults = entry.spec.templateDefaults || {};
    entry.params.forEach((p, k) => {
      if (bound[k]) params.set(p, bound[k]);
      else if (defaults[p] !== undefined) { const d = typeof defaults[p] === 'number' ? {value: defaults[p]} : parseType(defaults[p]); params.set(p, d); bound[k] = d; }
    });
    key += '<' + bound.map(typeText).join(', ') + '>';
  }
  const hit = layoutCache.get(key);
  if (hit) {
    if (hit === BUSY) throw new LayoutError('Recursive layout: ' + key);
    // a provisional layout has a member whose type was not declared yet: it is computed again once more is declared
    if (!hit.provisional || hit.epoch === epoch) return hit;
  }
  layoutCache.set(key, BUSY);
  const generation = cacheGeneration;
  try {
    const lay = computeLayout(entry, {scope: entry.name, params, constants: entry.spec.constants || null, outer: ROOT}, key);
    if (generation === cacheGeneration) layoutCache.set(key, lay); else layoutCache.delete(key);
    return lay;
  } catch (e) { if (layoutCache.get(key) === BUSY) layoutCache.delete(key); throw e; }
}
const BUSY = Object.freeze({});

function normalizeField(name, spec) {
  let f;
  if (typeof spec === 'string') f = {name, type: spec};
  else if (Array.isArray(spec)) f = {name, type: spec[0], offset: spec[1], ...(spec[2] || {})};
  else if (spec && typeof spec === 'object') f = {name, ...spec};
  else throw new LayoutError('Bad field spec for ' + name);
  // {type: 'uint8_t', count: 6}, the form of the generated records, is the array type 'uint8_t[6]'
  if (typeof f.type === 'string' && f.count !== undefined && f.count !== null) { f.type += '[' + f.count + ']'; delete f.count; }
  return f;
}

function computeLayout(entry, ctx, key) {
  const spec = entry.spec;
  const issues = [];
  const pack = spec.pack || Infinity;
  let cur = 0, align = 1, hasVptr = false, baseLayout = null;
  const bases = spec.base ? (Array.isArray(spec.base) ? spec.base : [spec.base]) : [];
  const baseLayouts = [], baseOffsets = [];
  for (const b of bases) {
    let bl = null;
    try { bl = measure(parseType(b), {scope: entry.scope, params: ctx.params, constants: null, outer: ROOT})[3]; }
    catch (e) { issues.push({kind: 'unresolved', what: 'base ' + b, message: e.message}); }
    baseLayouts.push(bl);
  }
  const virtual = !!spec.virtual || !!(spec.vtable && Object.keys(spec.vtable).length);
  if (virtual && !baseLayouts.some(b => b && b.hasVptr)) { cur = 8; align = 8; hasVptr = true; }
  baseLayouts.forEach((bl, k) => {
    if (!bl) return;
    if (!k) baseLayout = bl;
    if (bl.hasVptr) hasVptr = true;
    baseOffsets[k] = bl.empty ? 0 : alignUp(cur, bl.align);
    if (bl.empty) return; // empty base optimisation
    cur = alignUp(cur, bl.align) + bl.size;
    align = Math.max(align, bl.align);
  });
  const fields = [];
  // Positions are what the compiler produces. A declared offset (an upstream comment) is a claim that verify()
  // checks; it places a member only where the position cannot be computed: from a member (or base) of unknown size on.
  let uncertain = baseLayouts.some(b => !b || b.sizeKnown === false);
  const place = (specs, start, isUnion, packing, prefix) => {
    // returns [end, maxAlign]
    let pos = start, maxAlign = 1, end = start, bf = null;
    for (const [fname, raw] of Object.entries(specs || {})) {
      const f = normalizeField(fname, raw);
      const at = isUnion ? start : pos;
      let size = 0, falign = 1, off, computed, sub = null, entryOfField = null, bitOffset = null, typeName = null, unresolved = false, nested = null;
      if (f.union || f.struct) {
        const inner = [];
        const save = fields.length;
        const p2 = Math.min(packing, f.pack || Infinity);
        // measure the aggregate at a provisional offset 0, then shift
        const [iend, ialign] = place(f.union || f.struct, 0, !!f.union, p2, null);
        sub = fields.splice(save);
        falign = Math.min(ialign, p2);
        size = alignUp(iend, falign);
        if (f.count) size *= f.count;
        typeName = f.union ? '(anonymous union)' : '(anonymous struct)';
        bf = null;
      } else {
        typeName = f.type;
        let bits = f.bits !== undefined ? f.bits : null;
        const count = f.count !== undefined ? f.count : null;
        try {
          const node = parseType(f.type); // a spelling that is not a C++ type (two generated headers have one) is an unknown type
          if (f.bits === undefined) bits = node.bits;
          const m = measure(bits !== null && bits !== undefined ? Object.assign({}, node, {bits: null}) : node, ctx);
          size = m[0]; falign = m[1]; entryOfField = m[2]; nested = m[3] || null;
          if (count !== null) size *= typeof count === 'number' ? count : evalConst(count, ctx);
        } catch (e) {
          if (!(e instanceof LayoutError)) throw e;
          unresolved = true;
          issues.push({kind: 'unresolved', what: 'field ' + fname + ': ' + f.type, message: e.message});
        }
        if (unresolved || (nested && nested.sizeKnown === false)) uncertain = true;
        falign = Math.min(falign, packing);
        if (f.align) falign = Math.max(falign, f.align);
        if (bits !== null && bits !== undefined && !unresolved) {
          if (bf && !isUnion && bf.unit === size && bf.used + bits <= size * 8) {
            bitOffset = bf.used; bf.used += bits;
            fields.push({name: fname, path: prefix ? prefix + '.' + fname : fname, type: typeName, offset: bf.offset, declared: f.offset === undefined ? null : f.offset, computed: bf.offset, size, align: falign, bits, bitOffset, entry: entryOfField, layout: null});
            if (f.offset !== undefined && f.offset !== null && f.offset !== bf.offset && !uncertain) issues.push({kind: 'offset', field: fname, declared: f.offset, computed: bf.offset});
            continue;
          }
          computed = alignUp(at, falign);
          bf = {unit: size, used: bits, offset: computed};
          bitOffset = 0;
        } else bf = null;
      }
      computed = alignUp(at, falign);
      const declared = f.offset !== undefined && f.offset !== null ? f.offset : null;
      off = declared !== null && uncertain ? declared : computed;
      if (declared !== null && declared !== computed && !uncertain && prefix !== null) issues.push({kind: 'offset', field: fname, declared, computed});
      if (bf && bitOffset === 0) bf.offset = off;
      const rec = {name: fname, path: prefix ? prefix + '.' + fname : fname, type: typeName, offset: off, declared: f.offset === undefined ? null : f.offset, computed, size, align: falign,
        bits: bitOffset === null ? null : (f.bits !== undefined ? f.bits : parseType(f.type).bits), bitOffset, entry: entryOfField, unresolved, layout: nested};
      if (sub) rec.fields = sub.map(function shift(s) { return Object.assign(s, {offset: s.offset + off, path: fname + '.' + s.path}, s.fields ? {fields: s.fields.map(shift)} : null); });
      if (sub && f.anonymous) {
        // `union { ... };` / `struct { ... };` without a name: the members belong to the enclosing struct
        const cut = fname.length + 1;
        for (const s of rec.fields) fields.push((function unlabel(x) { x.path = x.path.slice(cut); if (x.fields) x.fields.forEach(unlabel); return x; })(s));
      } else fields.push(rec);
      maxAlign = Math.max(maxAlign, falign);
      if (isUnion) end = Math.max(end, off + size); else { pos = off + size; end = pos; }
    }
    return [end, maxAlign];
  };
  const [end, fieldAlign] = place(spec.union || spec.fields, cur, !!spec.union, pack, '');
  cur = Math.max(cur, end);
  align = Math.max(align, fieldAlign);
  if (spec.align) align = Math.max(align, spec.align);
  const empty = cur === 0 && !hasVptr;
  let computedSize = empty ? 1 : alignUp(cur, align);
  const declaredSize = spec.size !== undefined ? spec.size : (entry.assertedSize !== undefined && !entry.params ? entry.assertedSize : null);
  const anyUnresolved = issues.some(x => x.kind === 'unresolved');
  if (declaredSize !== null && declaredSize !== computedSize && !uncertain) issues.push({kind: 'size', declared: declaredSize, computed: computedSize});
  const provisional = anyUnresolved || baseLayouts.some(b => b && b.provisional) ||
    (function some(list) { return list.some(f => (f.layout && f.layout.provisional) || (f.fields && some(f.fields))); })(fields);
  // sizeof is what the compiler produces; the declared size (an assert) stands in when a member has an unknown size
  const sizeKnown = !uncertain || declaredSize !== null;
  return Object.freeze({name: key, entry, size: uncertain && declaredSize !== null ? declaredSize : computedSize, computedSize, declaredSize, sizeKnown, align, hasVptr, empty,
    base: baseLayout, bases: baseLayouts, baseOffsets, fields: Object.freeze(fields), issues: Object.freeze(issues), provisional, epoch});
}

/** Layout of a class or of a type spelling such as 'DynArray<CName>'. */
function layoutOf(clsOrType) {
  if (typeof clsOrType === 'function') return layoutEntry(entryOf(clsOrType), templateArgsOf(clsOrType), ROOT);
  const m = measure(parseType(String(clsOrType)), ROOT);
  if (!m[3]) throw new LayoutError(clsOrType + ' is not a struct');
  return m[3];
}
const sizeOf = clsOrType => typeof clsOrType === 'function' ? layoutOf(clsOrType).size : measure(parseType(String(clsOrType)), ROOT)[0];
const alignOf = clsOrType => typeof clsOrType === 'function' ? layoutOf(clsOrType).align : measure(parseType(String(clsOrType)), ROOT)[1];

/** offsetof(cls, 'member') ; nested members of anonymous aggregates as 'a.b'. Base class members are found too. */
function offsetOf(clsOrType, member) {
  let lay = layoutOf(clsOrType);
  const want = String(member);
  for (let l = lay; l; l = l.base) {
    const walk = list => {
      for (const f of list) {
        if (f.path === want || f.name === want) return f.offset;
        if (f.fields) { const r = walk(f.fields); if (r !== undefined) return r; }
      }
      return undefined;
    };
    const r = walk(l.fields);
    if (r !== undefined) return r;
  }
  throw new LayoutError(lay.name + ' has no member ' + member);
}

// ---------------------------------------------------------------------------------------------------------------
// Translated asserts
// ---------------------------------------------------------------------------------------------------------------
/** RED4EXT_ASSERT_SIZE(cls, size): recorded now, evaluated by verify() (static_assert has no JS load-time equal). */
function RED4EXT_ASSERT_SIZE(clsOrType, size) {
  if (typeof clsOrType === 'function') { const e = entryOf(clsOrType); if (!e.params) e.assertedSize = size; }
  else { const e = lookup(String(clsOrType), ''); if (e && e.kind === 'struct' && !e.params && !/[<*&\[]/.test(String(clsOrType))) e.assertedSize = size; }
  pendingAsserts.push({kind: 'size', target: clsOrType, expected: size});
}
/** RED4EXT_ASSERT_OFFSET(cls, member, offset). */
function RED4EXT_ASSERT_OFFSET(clsOrType, member, offset) {
  pendingAsserts.push({kind: 'offset', target: clsOrType, member, expected: offset});
}

const targetName = t => typeof t === 'function' ? (byClass.get(t) ? byClass.get(t).name : t.name) : String(t);

/**
 * Evaluates every translated assert and every registered layout. Returns
 * {asserts: {total, failed: [...]}, layouts: {total, issues: [...]}}; nothing throws.
 */
function verify(options = {}) {
  const failed = [];
  for (const a of pendingAsserts) {
    try {
      const actual = a.kind === 'size' ? sizeOfComputed(a.target) : offsetOf(a.target, a.member);
      if (actual !== a.expected) failed.push({kind: a.kind, type: targetName(a.target), member: a.member || null, expected: a.expected, actual});
    } catch (e) {
      if (!(e instanceof LayoutError)) throw e;
      failed.push({kind: a.kind, type: targetName(a.target), member: a.member || null, expected: a.expected, error: e.message});
    }
  }
  const issues = [];
  let total = 0;
  const names = options.names || [...registry.keys()];
  for (const name of names) {
    const e = find(name);
    if (!e || e.kind !== 'struct' || e.params) continue;
    total++;
    try {
      const lay = layoutEntry(e, null, ROOT);
      for (const i of lay.issues) issues.push(Object.assign({type: name}, i));
    } catch (err) {
      if (!(err instanceof LayoutError)) throw err;
      issues.push({type: name, kind: 'error', message: err.message});
    }
  }
  return {asserts: {total: pendingAsserts.length, failed}, layouts: {total, issues}};
}
// Size as the layout rules compute it (not the declared one), so an assert really checks the field list.
function sizeOfComputed(target) {
  if (typeof target === 'function') return layoutOf(target).computedSize;
  const m = measure(parseType(String(target)), ROOT);
  return m[3] && m[0] === m[3].size ? m[3].computedSize : m[0];
}

// ---------------------------------------------------------------------------------------------------------------
// Instances
// ---------------------------------------------------------------------------------------------------------------
const TYPED = {u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array, f64: Float64Array,
  u64: typeof BigUint64Array === 'function' ? BigUint64Array : null, i64: typeof BigInt64Array === 'function' ? BigInt64Array : null};
const zeroPrim = z => z === 'bool' ? false : z === 'ptr' ? null : z === 'u64' || z === 'i64' ? 0n : 0;

// The JS class of a template instantiation: StaticArray<T, 8> -> StaticArray.of('T', 8). A class template says how
// with a static of(...args), or with fromTypeArgs(args) when its of() does not take the C++ template arguments.
function instantiate(cls, node) {
  if (!cls || !node || !node.args) return cls;
  const args = node.args.map(a => a.value !== undefined ? a.value : typeText(a));
  try {
    if (typeof cls.fromTypeArgs === 'function') return cls.fromTypeArgs(args) || cls;
    if (typeof cls.of === 'function') return cls.of(...args) || cls;
  } catch (_) { /* not instantiable from these arguments: the plain class */ }
  return cls;
}

/** Canonical spelling of a C++ type string ('CProperty  *' -> 'CProperty*'); other values are returned as given. */
function canon(T) {
  if (typeof T !== 'string') return T;
  try { return typeText(parseType(T)); } catch (_) { return T; }
}

function zeroValue(f, ctx) {
  if (f.fields) {
    // anonymous aggregate: a plain object with every member (union members do not alias in JS)
    const o = {};
    for (const s of f.fields) if (s.name) o[s.name] = zeroValue(s, ctx);
    return o;
  }
  if (f.unresolved) return null;
  let node;
  try { node = parseType(f.type); if (ctx && node.args) node = qualify(node, ctx); } catch (_) { return null; }
  let count = null;
  if (node.count !== null) {
    if (typeof node.count === 'number') count = node.count;
    else { try { count = evalConst(node.count.expr, ctx || ROOT); } catch (e) { if (!(e instanceof LayoutError)) throw e; } } // uint8_t[InlineSize]
  }
  const one = () => {
    if (node.ptr || node.ref || node.fnptr) return null;
    const e = f.entry;
    if (!e) return null;
    // a bit-field is a number up to 32 bits wide, whatever its unit type
    if (f.bits !== null && f.bits !== undefined && f.bits <= 32 && (e.kind === 'prim' || e.kind === 'enum')) return e.zero === 'bool' ? false : 0;
    if (e.kind === 'prim') return zeroPrim(e.zero);
    if (e.kind === 'enum') return e.zero === 'u64' || e.zero === 'i64' ? 0n : 0;
    if (e.kind === 'struct' && e.cls) {
      const C = instantiate(e.cls, node);
      try { return new C(); } catch (_) { return null; }
    }
    return null;
  };
  if (count === null) return one();
  const e = f.entry;
  if (e && e.kind === 'prim' && !node.ptr && TYPED[e.zero]) return new TYPED[e.zero](count);
  return Array.from({length: count}, one);
}

/**
 * Value-initialises the fields that `cls` itself declares (`T{}` in C++). Base class fields belong to the base
 * constructor. Fields whose type cannot be resolved become null.
 */
function zeroInit(obj, cls) {
  let lay;
  try { lay = layoutOf(cls); } catch (e) { if (e instanceof LayoutError) return obj; throw e; }
  const ctx = {scope: lay.entry.name, params: null, constants: (lay.entry.spec && lay.entry.spec.constants) || null, outer: ROOT};
  for (const f of lay.fields) if (f.name) obj[f.name] = zeroValue(f, ctx);
  return obj;
}

// Value of a member given in an aggregate initialiser, converted the way C++ converts it to the member's type.
function coerce(f, v) {
  const e = f.entry;
  if (!e || f.fields || f.unresolved) return v;
  let node;
  try { node = parseType(f.type); } catch (_) { return v; }
  if (node.ptr || node.ref || node.fnptr || node.count !== null) return v;
  if (e.kind !== 'prim' && e.kind !== 'enum') return v;
  const z = e.zero;
  if (z === 'bool') return !!v;
  if (z === 'ptr') return v;
  if (z === 'f32') return Math.fround(Number(v));
  if (z === 'f64') return Number(v);
  if ((z === 'u64' || z === 'i64') && !(f.bits !== null && f.bits !== undefined && f.bits <= 32)) {
    const big = typeof v === 'boolean' ? (v ? 1n : 0n) : BigInt(v);
    if (f.bits !== null && f.bits !== undefined) return BigInt.asUintN(f.bits, big);
    return z === 'u64' ? BigInt.asUintN(64, big) : BigInt.asIntN(64, big);
  }
  const bits = f.bits !== null && f.bits !== undefined ? f.bits : e.size * 8;
  const n = typeof v === 'boolean' ? (v ? 1 : 0) : Number(v);
  if (!Number.isFinite(n)) throw new LayoutError('Member ' + f.name + ' expects an integer, got ' + v);
  const unsigned = z[0] === 'u';
  if (bits >= 32) return unsigned ? n >>> 0 : n | 0;
  const m = Math.trunc(n) & ((1 << bits) - 1);
  return unsigned || !(m & (1 << (bits - 1))) ? m : m - (1 << bits);
}

/**
 * Aggregate initialisation of the fields that `cls` declares: `T{}` (no initialiser), `T{.a = 1, .b = x}` (an
 * object with member names; the other members are value-initialised) or a copy `T(other)` (an instance of cls).
 * A member name that the struct does not have is an error.
 */
function init(obj, cls, aInit) {
  zeroInit(obj, cls);
  if (aInit === undefined || aInit === null) return obj;
  if (typeof aInit !== 'object') throw new LayoutError('An aggregate initialiser must be an object with member names');
  let lay;
  try { lay = layoutOf(cls); } catch (e) { if (e instanceof LayoutError) return Object.assign(obj, aInit); throw e; }
  if (aInit instanceof cls) { for (const f of lay.fields) if (f.name) obj[f.name] = copyMember(f, aInit[f.name]); return obj; }
  const byName = new Map(lay.fields.map(f => [f.name, f]));
  for (const k of Object.keys(aInit)) {
    const f = byName.get(k);
    if (!f) throw new LayoutError(lay.name + ' has no member ' + k);
    obj[k] = coerce(f, aInit[k]);
  }
  return obj;
}

// Copy of one member value as the implicit copy constructor makes it: pointers and scalars as they are, embedded
// structs through clone() (or member by member when the class has a layout), arrays element by element.
function copyMember(f, v) {
  if (v === null || v === undefined || typeof v !== 'object') return v;
  if (f.fields) { const o = {}; for (const s of f.fields) if (s.name) o[s.name] = copyMember(s, v[s.name]); return o; }
  let node = null;
  try { node = parseType(f.type); } catch (_) { /* unresolved spelling: keep the reference */ }
  const pointer = !node || node.ptr || node.ref || node.fnptr;
  const one = x => {
    if (x === null || x === undefined || typeof x !== 'object') return x;
    if (pointer) return x; // a pointer: the same object
    if (typeof x.clone === 'function') return x.clone();
    return byClass.has(x.constructor) ? cloneOf(x) : x;
  };
  // bytes: an array member (`uint8_t unk[8]`) is copied, a pointer to bytes (`void* buffer`) still points to them
  if (ArrayBuffer.isView(v)) return pointer ? v : v.slice();
  if (Array.isArray(v) && node && node.count !== null) return v.map(one);
  return one(v);
}

/** The implicit copy assignment `dst = src` of a struct: member by member along the layout, base classes first. */
function copyFields(dst, src, cls) {
  const lay = layoutOf(cls || src.constructor);
  (function walk(l) {
    for (const b of l.bases) if (b) walk(b);
    for (const f of l.fields) if (f.name) dst[f.name] = copyMember(f, src[f.name]);
  })(lay);
  return dst;
}

/** The implicit copy constructor of a struct with a registered layout: a new object of the same class. */
function cloneOf(src) {
  // the prototype of the class, not of the object: a byte-backed view (bytes.js) copies into a plain object
  return copyFields(Object.create(src.constructor.prototype), src, src.constructor);
}

/**
 * The member that lives `offset` bytes into `obj` (`reinterpret_cast<T*>(uintptr_t(obj) + offset)`), as
 * {object, key}: the object that owns it and its property name (or array index). Members of base classes, of
 * embedded structs and of arrays are found too; among members that start at the same offset the outermost,
 * first declared one is returned. null when nothing starts there.
 */
function memberAt(obj, offset, cls) {
  offset = Number(offset);
  let lay;
  try { lay = layoutOf(cls || obj.constructor); } catch (e) { if (e instanceof LayoutError) return null; throw e; }
  const inFields = (fields, base, target) => {
    let inside = null;
    for (const f of fields) {
      if (!f.name || f.unresolved) continue;
      const at = base + f.offset;
      if (offset === at) return {object: target, key: f.name};
      if (!inside && offset > at && offset < at + f.size) inside = f;
    }
    if (!inside || target === null || target === undefined) return null;
    const value = target[inside.name], rel = offset - (base + inside.offset);
    if (value === null || value === undefined) return null;
    if (inside.fields) return inFields(inside.fields, base, value); // anonymous aggregate: offsets are already absolute
    let node;
    try { node = parseType(inside.type); } catch (_) { return null; }
    if (node.ptr || node.ref || node.fnptr) return null;
    if (node.count !== null) {
      const count = typeof value.length === 'number' && value.length ? value.length : 1;
      const elemSize = inside.size / count;
      const index = Math.floor(rel / elemSize), rem = rel - index * elemSize;
      if (rem === 0) return {object: value, key: index};
      const elem = value[index];
      return elem !== null && typeof elem === 'object' ? memberAt(elem, rem) : null;
    }
    return typeof value === 'object' ? memberAt(value, rel) : null;
  };
  const find = (l, base) => {
    for (let k = 0; k < l.bases.length; k++) {
      const b = l.bases[k];
      if (!b || b.empty) continue;
      const start = base + (l.baseOffsets[k] || 0);
      if (offset >= start && offset < start + b.size) { const r = find(b, start); if (r) return r; }
    }
    return inFields(l.fields, base, obj);
  };
  return find(lay, 0);
}

/**
 * `*reinterpret_cast<uintptr_t**>(obj) = vtbl`: gives an object another table of virtual functions. A vtable is an
 * object of functions in JS; each one becomes the method of that name on this instance.
 */
function setVtable(obj, vtbl) {
  if (vtbl === null || typeof vtbl !== 'object') throw new LayoutError('A vtable must be an object of functions');
  for (const k of Object.keys(vtbl)) if (typeof vtbl[k] === 'function') Object.defineProperty(obj, k, {value: vtbl[k], writable: true, configurable: true, enumerable: false});
  return obj;
}

/** Plain description of a layout (for tools and documentation). */
function describe(clsOrType) {
  const lay = layoutOf(clsOrType);
  const fld = f => ({name: f.name, type: f.type, offset: f.offset, size: f.size, ...(f.bits !== null && f.bits !== undefined ? {bits: f.bits, bitOffset: f.bitOffset} : {}), ...(f.fields ? {fields: f.fields.map(fld)} : {})});
  return {name: lay.name, size: lay.size, align: lay.align, base: lay.base ? lay.base.name : null, hasVptr: lay.hasVptr, fields: lay.fields.map(fld)};
}

/** Registry entry of a name looked up from `scope`, with plain aliases followed. null when unknown. */
function resolve(name, scope) {
  let e = lookup(String(name), scope || '');
  for (let guard = 0; e && e.kind === 'alias' && !e.params && guard < 16; guard++) e = lookup(parseType(e.target).name, e.scope);
  return e || null;
}
/** Associates a class built outside struct() (generated tables) with its registry entry. */
function bindClass(cls, entry) { byClass.set(cls, entry); }

const has = name => !!lookup(String(name), '');
const classOf = (name, scope) => { const e = resolve(name, scope); return e && e.kind === 'struct' && e.cls || null; };
const nameOf = cls => typeof cls === 'function' ? nameOfClass(cls) : null;
/**
 * The JS class of a C++ base class, for `class X extends L.baseClass('ent::IComponent', 'ent')`. The name is looked
 * up from `scope` like C++ does; template arguments are ignored (a class template is one JS class).
 */
function baseClass(name, scope) {
  const e = resolve(parseType(String(name)).name, scope);
  if (!e || e.kind !== 'struct' || !e.cls) throw new LayoutError('Base class ' + name + ' is not available' + (scope ? ' (looked up from ' + scope + ')' : '') + ': require the module that defines it');
  return e.cls;
}

/** How many hand-written declarations were registered so far: what was unknown at one count may be known at the next. */
const declarations = () => epoch;

module.exports = {LayoutError, struct, alias, defineEnum, opaque, template, provider, layoutOf, sizeOf, alignOf, offsetOf, describe, zeroInit, init, copyFields, cloneOf, memberAt, setVtable, verify, declarations,
  RED4EXT_ASSERT_SIZE, RED4EXT_ASSERT_OFFSET, parseType, typeText, canon, instantiate, has, classOf, nameOf, alignUp, registry, resolve, bindClass, baseClass};
