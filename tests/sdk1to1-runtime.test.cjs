'use strict';
// Layout engine of the 1:1 SDK translation (sdk/runtime/layout.js): MSVC x64 struct layout rules checked on
// synthetic structs whose C++ layout is known, plus type-string parsing and the integer helpers.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const L = require('../sdk/runtime/layout.js');
const I = require('../sdk/runtime/ints.js');

let seq = 0;
const def = (spec, name) => { const n = name || 'T1to1::S' + (++seq); L.struct(null, n, spec); return n; };
const offs = n => Object.fromEntries(L.layoutOf(n).fields.map(f => [f.name, f.offset]));

test('natural alignment and tail padding', () => {
  const a = def({fields: {c: 'char', i: 'int'}});
  assert.equal(L.sizeOf(a), 8); assert.deepEqual(offs(a), {c: 0, i: 4}); assert.equal(L.alignOf(a), 4);
  const b = def({fields: {c: 'char', d: 'double', e: 'char'}});
  assert.equal(L.sizeOf(b), 24); assert.deepEqual(offs(b), {c: 0, d: 8, e: 16});
  const p = def({fields: {a: 'uint8_t', p: 'void*', q: 'const char*', r: 'int&', f: 'void (*)(int, char)'}});
  assert.deepEqual(offs(p), {a: 0, p: 8, q: 16, r: 24, f: 32}); assert.equal(L.sizeOf(p), 40);
  assert.equal(L.sizeOf(def({fields: {}})), 1, 'an empty struct has size 1');
});

test('arrays, 64-bit integers and multi-word builtins', () => {
  const a = def({fields: {pad: 'uint8_t[0x30 - 0x28]', n: 'unsigned long long', m: 'unsigned int', l: 'long', s: 'unsigned short', w: 'wchar_t[3]'}});
  assert.deepEqual(offs(a), {pad: 0, n: 8, m: 16, l: 20, s: 24, w: 26}); assert.equal(L.sizeOf(a), 32);
  assert.equal(L.sizeOf('std::uint32_t'), 4); assert.equal(L.sizeOf('size_t'), 8); assert.equal(L.sizeOf('long double'), 8);
});

test('vtable pointer, bases and empty base optimisation', () => {
  const v = def({virtual: true, fields: {x: 'int'}});
  assert.deepEqual(offs(v), {x: 8}); assert.equal(L.sizeOf(v), 16); assert.equal(L.layoutOf(v).hasVptr, true);
  const d = def({base: v, fields: {y: 'char'}});
  assert.deepEqual(offs(d), {y: 16}); assert.equal(L.sizeOf(d), 24); assert.equal(L.offsetOf(d, 'x'), 8);
  const base = def({fields: {c: 'char', i: 'int'}});
  const der = def({base, fields: {z: 'char'}});
  assert.deepEqual(offs(der), {z: 8}); assert.equal(L.sizeOf(der), 12, 'MSVC does not reuse the tail padding of a base');
  const empty = def({fields: {}});
  const e2 = def({base: empty, fields: {q: 'uint64_t'}});
  assert.deepEqual(offs(e2), {q: 0}); assert.equal(L.sizeOf(e2), 8);
});

test('bit-fields share a unit only for the same underlying size', () => {
  const a = def({fields: {a: 'uint8_t:3', b: 'uint8_t:5', c: 'uint8_t:1'}});
  assert.equal(L.sizeOf(a), 2);
  assert.deepEqual(L.layoutOf(a).fields.map(f => [f.offset, f.bitOffset, f.bits]), [[0, 0, 3], [0, 3, 5], [1, 0, 1]]);
  const b = def({fields: {a: 'uint32_t:1', b: 'uint8_t:1', c: 'uint32_t:31'}});
  assert.deepEqual(offs(b), {a: 0, b: 4, c: 8}); assert.equal(L.sizeOf(b), 12);
});

test('#pragma pack, __declspec(align) and alignas', () => {
  const p = def({pack: 1, fields: {c: 'char', i: 'int', d: 'double'}});
  assert.deepEqual(offs(p), {c: 0, i: 1, d: 5}); assert.equal(L.sizeOf(p), 13); assert.equal(L.alignOf(p), 1);
  const v4 = def({align: 0x10, fields: {X: 'float', Y: 'float', Z: 'float', W: 'float'}});
  assert.equal(L.sizeOf(v4), 16); assert.equal(L.alignOf(v4), 16);
  const h = def({fields: {c: 'char', v: v4, t: 'char'}});
  assert.deepEqual(offs(h), {c: 0, v: 16, t: 32}); assert.equal(L.sizeOf(h), 48);
  const al = def({fields: {c: 'char', q: {type: 'uint32_t', align: 8}}});
  assert.deepEqual(offs(al), {c: 0, q: 8}); assert.equal(L.sizeOf(al), 16);
});

test('anonymous union / struct (the CString text union under pack 4)', () => {
  const s = def({pack: 4, fields: {
    text: {union: {inline_str: 'char[0x14]', str: {struct: {ptr: 'char*', unk: 'int8_t[8]', capacity: 'int32_t'}}}},
    length: 'uint32_t', allocator: 'void*'}});
  assert.equal(L.sizeOf(s), 0x20);
  assert.equal(L.offsetOf(s, 'text'), 0); assert.equal(L.offsetOf(s, 'length'), 0x14); assert.equal(L.offsetOf(s, 'allocator'), 0x18);
  assert.equal(L.offsetOf(s, 'text.str.capacity'), 0x10); assert.equal(L.offsetOf(s, 'text.inline_str'), 0);
});

test('templates are measured per instantiation, in the scope of the user', () => {
  L.struct(null, 'T1to1::Arr', {template: ['T'], fields: {entries: 'T*', capacity: 'uint32_t', size: 'uint32_t'}});
  L.struct(null, 'T1to1::Fixed', {template: ['T', 'N'], fields: {entries: 'T[N]', size: 'uint32_t'}});
  L.struct(null, 'T1to1::inner::V3', {fields: {x: 'float', y: 'float', z: 'float'}});
  assert.equal(L.sizeOf('T1to1::Arr<void*>'), 0x10);
  assert.equal(L.sizeOf('T1to1::Fixed<T1to1::inner::V3, 4>'), 52);
  assert.equal(L.sizeOf('T1to1::Fixed<uint64_t, 3>'), 32);
  const user = def({fields: {a: 'Arr<V3>', f: 'Fixed<V3, 2>', g: 'Fixed<Fixed<uint8_t, 3>, 2>'}}, 'T1to1::inner::User');
  assert.deepEqual(offs(user), {a: 0, f: 16, g: 44}); assert.equal(L.sizeOf(user), 64);
  L.alias('T1to1::V3Arr', 'Arr<inner::V3>', 'T1to1');
  assert.equal(L.sizeOf('T1to1::V3Arr'), 0x10);
  L.alias('T1to1::Pair', 'Fixed<T, 2>', 'T1to1', ['T']);
  assert.equal(L.sizeOf('T1to1::Pair<uint16_t>'), 8);
  assert.equal(L.sizeOf('std::array<T1to1::inner::V3, 3>'), 36); assert.equal(L.sizeOf('std::atomic<uint32_t>'), 4);
  assert.equal(L.sizeOf('std::function<void(int)>'), 0x40); assert.equal(L.sizeOf('std::pair<uint8_t, uint64_t>'), 16);
});

test('enums, declared offsets and verify()', () => {
  const E = L.defineEnum('T1to1::Color', 'uint8_t', {Red: 0, Green: 1});
  assert.equal(E.Green, 1); assert.ok(Object.isFrozen(E)); assert.equal(L.sizeOf('T1to1::Color'), 1);
  const big = L.defineEnum('T1to1::Big', 'uint64_t', {A: 1n << 40n});
  assert.equal(big.A, 1099511627776n);
  class Ok {}
  L.struct(Ok, 'T1to1::Ok', {fields: {a: ['uint32_t', 0], c: ['T1to1::Color', 4], p: ['void*', 8]}});
  L.RED4EXT_ASSERT_SIZE(Ok, 0x10); L.RED4EXT_ASSERT_OFFSET(Ok, 'p', 8);
  class Bad {}
  L.struct(Bad, 'T1to1::Bad', {fields: {a: ['uint32_t', 0], p: ['void*', 4]}});
  L.RED4EXT_ASSERT_SIZE(Bad, 0x10); L.RED4EXT_ASSERT_OFFSET(Bad, 'a', 8);
  const r = L.verify({names: ['T1to1::Ok', 'T1to1::Bad']});
  // p is declared at 4 but an 8-byte pointer lands on 8: reported, and the compiler position is the one used (size 16)
  assert.deepEqual(r.layouts.issues.map(i => [i.type, i.kind, i.field || null, i.declared, i.computed]), [['T1to1::Bad', 'offset', 'p', 4, 8]]);
  const mine = r.asserts.failed.filter(x => x.type.startsWith('T1to1::'));
  assert.deepEqual(mine.map(x => [x.type, x.kind, x.expected, x.actual]), [['T1to1::Bad', 'offset', 8, 0]]);
  class Short {}
  L.struct(Short, 'T1to1::Short', {fields: {a: 'uint32_t', b: 'uint16_t'}});
  L.RED4EXT_ASSERT_SIZE(Short, 0x10);
  const r2 = L.verify({names: ['T1to1::Short']});
  assert.deepEqual(r2.layouts.issues.map(i => [i.kind, i.declared, i.computed]), [['size', 16, 8]]);
  assert.deepEqual(r2.asserts.failed.filter(x => x.type === 'T1to1::Short').map(x => [x.kind, x.expected, x.actual]), [['size', 16, 8]]);
  assert.throws(() => L.sizeOf('T1to1::Nope'), /Unknown type/);
  assert.throws(() => L.struct(class X {}, 'T1to1::Ok', {}), /registered twice/);
});

test('zeroInit value-initialises own fields; engine virtuals throw', () => {
  class V3 { constructor() { L.zeroInit(this, V3); } }
  L.struct(V3, 'T1to1::Z3', {fields: {x: 'float', y: 'float', z: 'float'}});
  class Obj { constructor() { L.zeroInit(this, Obj); } Real() { return 7; } }
  L.struct(Obj, 'T1to1::Obj', {vtable: {Real: 0x0, sub_8: 0x8}, fields: {
    hash: 'uint64_t', flag: 'bool', pos: 'T1to1::Z3', next: 'T1to1::Obj*', pad: 'uint8_t[4]', big: 'uint64_t[2]', many: 'T1to1::Z3[2]', kind: 'T1to1::Color',
    u: {union: {a: 'uint32_t', b: 'float'}}}});
  const o = new Obj();
  assert.equal(o.hash, 0n); assert.equal(o.flag, false); assert.ok(o.pos instanceof V3); assert.equal(o.pos.y, 0); assert.equal(o.next, null);
  assert.ok(o.pad instanceof Uint8Array && o.pad.length === 4); assert.ok(o.big instanceof BigUint64Array);
  assert.equal(o.many.length, 2); assert.ok(o.many[1] instanceof V3); assert.equal(o.kind, 0); assert.deepEqual(o.u, {a: 0, b: 0});
  assert.equal(o.Real(), 7);
  assert.throws(() => o.sub_8(), /T1to1::Obj::sub_8 is an engine virtual function \(vtable \+0x8\)/);
  assert.equal(L.describe(Obj).fields[0].name, 'hash'); assert.equal(L.nameOf(Obj), 'T1to1::Obj'); assert.equal(L.classOf('T1to1::Obj'), Obj);
});

test('integer and UTF-8 helpers', () => {
  assert.equal(I.u32(-1), 0xFFFFFFFF); assert.equal(I.i32(0xFFFFFFFF), -1); assert.equal(I.u8(0x1FF), 0xFF); assert.equal(I.i8(0x80), -128);
  assert.equal(I.u16(-1), 0xFFFF); assert.equal(I.i16(0x8000), -32768); assert.equal(I.mul32(0x01000193, 0x811C9DC5), Number((0x01000193n * 0x811C9DC5n) & 0xFFFFFFFFn));
  assert.equal(I.u64(-1n), 0xFFFFFFFFFFFFFFFFn); assert.equal(I.u64('0x10'), 16n); assert.equal(I.i64(0xFFFFFFFFFFFFFFFFn), -1n);
  assert.throws(() => I.u64(2 ** 60), /unsafe/); assert.throws(() => I.u64(1.5), /integer/);
  assert.deepEqual([...I.utf8('aé€😀')], [0x61, 0xC3, 0xA9, 0xE2, 0x82, 0xAC, 0xF0, 0x9F, 0x98, 0x80]);
  assert.equal(I.fromUtf8(I.utf8('aé€😀')), 'aé€😀'); assert.equal(I.fromUtf8(Uint8Array.from([0xC0, 0x80, 0x41])), '\uFFFD\uFFFDA');
  assert.equal(I.utf8Length('€'), 3);
});

test('positions are the compiler\'s; a declared offset only places a member after one of unknown size', () => {
  // the comment says 0x10, the compiler says 0x8: sizeof and offsetof follow the compiler, verify() reports the claim
  class Commented {}
  L.struct(Commented, 'T1to1::Commented', {size: 0x18, fields: {a: ['uint64_t', 0x0], b: ['uint32_t', 0x10], c: ['uint32_t', 0x14]}});
  assert.equal(L.offsetOf(Commented, 'b'), 0x8); assert.equal(L.offsetOf(Commented, 'c'), 0xC); assert.equal(L.sizeOf(Commented), 0x10);
  const lay = L.layoutOf(Commented);
  assert.deepEqual(lay.fields.map(f => [f.name, f.offset, f.declared, f.computed]), [['a', 0, 0, 0], ['b', 8, 0x10, 8], ['c', 0xC, 0x14, 0xC]]);
  assert.deepEqual(lay.issues.map(i => [i.kind, i.field || null, i.declared, i.computed]), [['offset', 'b', 0x10, 8], ['offset', 'c', 0x14, 0xC], ['size', null, 0x18, 0x10]]);
  assert.equal(lay.declaredSize, 0x18); assert.equal(lay.computedSize, 0x10);

  // a member whose type is not declared has no known size: from there on the declared offsets and size stand in
  class Partial { constructor() { L.zeroInit(this, Partial); } }
  L.struct(Partial, 'T1to1::Partial', {size: 0x20, fields: {a: ['uint32_t', 0x0], unknown: ['T1to1::DeclaredLater', 0x8], tail: ['uint32_t', 0x18]}});
  let p = L.layoutOf(Partial);
  assert.ok(p.provisional); assert.equal(p.size, 0x20); assert.equal(L.offsetOf(Partial, 'tail'), 0x18);
  assert.deepEqual(p.issues.map(i => i.kind), ['unresolved']); assert.equal(new Partial().unknown, null);
  assert.equal(require('../sdk/runtime/value.js').typeInfo('T1to1::DeclaredLater').known, false);
  // ... until the type is declared: the layout is computed again
  class DeclaredLater { constructor() { this.x = 0n; this.y = 0n; } }
  L.struct(DeclaredLater, 'T1to1::DeclaredLater', {fields: {x: 'uint64_t', y: 'uint64_t'}});
  p = L.layoutOf(Partial);
  assert.ok(!p.provisional); assert.deepEqual(p.issues, []); assert.equal(p.size, 0x20); assert.equal(L.offsetOf(Partial, 'tail'), 0x18);
  assert.ok(new Partial().unknown instanceof DeclaredLater);
  assert.equal(require('../sdk/runtime/value.js').typeInfo('T1to1::DeclaredLater').size, 0x10);
  // a spelling that is not a C++ type is an unknown type, not an exception
  class Odd {}
  L.struct(Odd, 'T1to1::Odd', {size: 0x10, fields: {weird: ['Some:Thing', 0x0], n: ['uint32_t', 0x8]}});
  assert.equal(L.offsetOf(Odd, 'n'), 0x8); assert.equal(L.sizeOf(Odd), 0x10); assert.match(L.layoutOf(Odd).issues[0].message, /Cannot read type "Some:Thing"/);
});

test('record-style fields, class constants as template arguments, constant array sizes', () => {
  // {type, count} is the array type (the form of the generated records)
  class Rec { constructor() { L.zeroInit(this, Rec); } }
  L.struct(Rec, 'T1to1::Rec', {fields: {pad: {type: 'uint8_t', offset: 0, count: 6}, pairs: {type: 'uint16_t', count: 3}}});
  const r = new Rec();
  assert.ok(r.pad instanceof Uint8Array && r.pad.length === 6); assert.ok(r.pairs instanceof Uint16Array && r.pairs.length === 3); assert.equal(L.sizeOf(Rec), 12);
  // `static constexpr uint32_t Max = 3;` used as a template argument and as an array size
  class Slot { constructor() { this.v = 0; } }
  L.struct(Slot, 'T1to1::Slot', {fields: {v: 'uint32_t'}});
  class Holder { constructor() { L.zeroInit(this, Holder); } }
  Holder.Max = 3;
  L.struct(Holder, 'T1to1::Holder', {constants: {Max: Holder.Max}, fields: {items: 'StaticArray<T1to1::Slot, Max>', raw: 'T1to1::Slot[Max]', n: 'uint8_t[Max * 2]'}});
  require('../sdk/RED4ext/Containers/StaticArray.js');
  assert.equal(L.sizeOf(Holder), (3 * 4 + 4) + 3 * 4 + 6 + 2);
  const h = new Holder();
  assert.equal(h.items.constructor.name, 'StaticArray<T1to1::Slot, 3>'); assert.equal(h.items.MaxSize(), 3);
  assert.ok(Array.isArray(h.raw) && h.raw.length === 3 && h.raw[2] instanceof Slot && h.raw[0] !== h.raw[1]); assert.equal(h.n.length, 6);
  // the implicit copy: member by member, embedded structs copied, arrays copied
  const c = L.cloneOf(h);
  assert.ok(c instanceof Holder && c.raw !== h.raw && c.raw[0] !== h.raw[0] && c.n !== h.n);
});

test('printf: the conversions of the C runtime, exact rounding with ties to even', () => {
  const {sprintf, vformat, vsnprintf} = require('../sdk/runtime/printf.js');
  assert.equal(sprintf('%d|%5d|%-5d|%05d|%+d|% d', 42, 42, 42, 42, 42, 42), '42|   42|42   |00042|+42| 42');
  assert.equal(sprintf('%x|%X|%#x|%08X|%o', 255, 255, 255, 255, 8), 'ff|FF|0xff|000000FF|10');
  assert.equal(sprintf('%s|%10s|%-10s|%.2s|%c|%%', 'abc', 'abc', 'abc', 'abc', 65), 'abc|       abc|abc       |ab|A|%');
  assert.equal(sprintf('%s', null), '(null)'); assert.equal(sprintf('%*d|%.*f', 5, 42, 2, 3.14159), '   42|3.14');
  // the length modifier selects the integer width
  assert.equal(sprintf('%lld|%llu|%hhd|%u|%hu', -5n, 18446744073709551615n, 300, -1, 65537), '-5|18446744073709551615|44|4294967295|1');
  // a double is rounded from its exact value; an exact tie goes to the even digit
  assert.equal(sprintf('%.0f|%.0f|%.0f|%.0f', 0.5, 1.5, 2.5, 3.5), '0|2|2|4');
  assert.equal(sprintf('%.2f|%.2f|%.1f|%.1f', 0.125, 0.375, 0.25, 0.35), '0.12|0.38|0.2|0.3');
  assert.equal(sprintf('%.0e|%.0e|%.3e|%e', 2.5, 3.5, 12345.678, 0), '2e+00|4e+00|1.235e+04|0.000000e+00');
  assert.equal(sprintf('%g|%g|%g|%g|%.1g|%g|%g', 0.0001, 1e20, 100000, 1000000, 2.5, 0, 123456789), '0.0001|1e+20|100000|1e+06|2|0|1.23457e+08');
  assert.equal(sprintf('%.60f', 0.1), '0.100000000000000005551115123125782702118158340454101562500000');
  assert.equal(sprintf('%.0f|%f', 1e22, 1 / 3), '10000000000000000000000|0.333333');
  assert.equal(sprintf('%5.2f|%-8.1f|%08.3f|%+.1f|%#.0f|%E', 3.14159, 2.25, -3.14159, 9.95, 7, 1500), ' 3.14|2.2     |-003.142|+9.9|7.|1.500000E+03');
  assert.equal(sprintf('%f|%F|%f', Infinity, -Infinity, NaN), 'inf|-INF|nan');
  assert.equal(vformat('%s has %d', ['x', 3]), 'x has 3');
  // vsnprintf writes at most size - 1 chars and the terminator, and returns the full length
  const buffer = new Int8Array(8);
  assert.equal(vsnprintf(buffer, 8, 'value=%d', [12345]), 11); assert.equal(String.fromCharCode(...buffer.subarray(0, 7)), 'value=1'); assert.equal(buffer[7], 0);
  assert.equal(vsnprintf(null, 0, '%s', ['abc']), 3);
});

test('the implicit copy of a struct: values are copied, pointers still point to the same thing', () => {
  const M = require('../sdk/runtime/memory.js');
  class Inner { constructor() { L.zeroInit(this, Inner); } }
  L.struct(Inner, 'T1to1::CopyInner', {fields: {n: 'uint32_t'}});
  class Outer { constructor() { L.zeroInit(this, Outer); } }
  L.struct(Outer, 'T1to1::CopyOuter', {fields: {
    value: 'T1to1::CopyInner', pointer: 'T1to1::CopyInner*', raw: 'uint8_t[4]', buffer: 'void*', bytes: 'uint8_t*', many: 'T1to1::CopyInner[2]', callback: 'void (*)(int)', count: 'uint64_t',
  }});
  const a = new Outer();
  const target = new Inner(), memory = new Uint8Array(8), handler = () => {};
  a.value.n = 7; a.pointer = target; a.raw[1] = 9; a.buffer = memory; a.bytes = memory; a.many[1].n = 3; a.callback = handler; a.count = 5n;
  const b = L.cloneOf(a);
  assert.ok(b instanceof Outer);
  // members held by value are new objects with the same contents
  assert.notEqual(b.value, a.value); assert.equal(b.value.n, 7);
  assert.notEqual(b.raw, a.raw); assert.deepEqual([...b.raw], [0, 9, 0, 0]);
  assert.notEqual(b.many, a.many); assert.notEqual(b.many[1], a.many[1]); assert.equal(b.many[1].n, 3);
  assert.equal(b.count, 5n);
  // pointer members keep their target, whatever it is: an object, bytes, a function
  assert.equal(b.pointer, target); assert.equal(b.buffer, memory); assert.equal(b.bytes, memory); assert.equal(b.callback, handler);
  b.raw[1] = 1; b.value.n = 8; b.buffer[0] = 0xFF;
  assert.equal(a.raw[1], 9); assert.equal(a.value.n, 7); assert.equal(a.buffer[0], 0xFF, 'both point to the same bytes');
  // copyFields is the assignment: it overwrites an existing object member by member
  const c = new Outer(); c.raw[0] = 5;
  assert.equal(L.copyFields(c, a), c); assert.equal(c.buffer, memory); assert.deepEqual([...c.raw], [0, 9, 0, 0]); assert.notEqual(c.raw, a.raw);

  // a block of memory can be bound to a function: a closure object lives in the memory allocated for it
  const closure = () => {}, block = new M.MemoryBlock(8, 8, null);
  assert.equal(M.bind(closure, block), closure); assert.equal(M.blockOf(closure), block); assert.equal(M.blockOf(() => {}), null); assert.equal(M.blockOf(5), null);
});
