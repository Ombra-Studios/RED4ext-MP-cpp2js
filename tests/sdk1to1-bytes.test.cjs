'use strict';
// The byte-backed memory model of the 1:1 translation (sdk/runtime/bytes.js, memory.js) and the copy semantics of
// typed containers (sdk/runtime/value.js typeInfo): pointers keep identity, class values are copied.
const {test} = require('node:test');
const path = require('node:path');

test("struct views and typed pointers over real bytes", () => {
  const assert = require('node:assert');
  const root = path.join(__dirname, '..');
  const L = require(root + '/sdk/runtime/layout.js');
  const B = require(root + '/sdk/runtime/bytes.js');
  const {MemoryBlock} = require(root + '/sdk/runtime/memory.js');
  class Inner { constructor() { L.zeroInit(this, Inner); } }
  L.struct(Inner, 't::Inner', {fields: {a: 'uint16_t', b: 'float'}});
  class Outer { constructor() { L.zeroInit(this, Outer); } sum() { return this.x + this.inner.a; } }
  L.struct(Outer, 't::Outer', {fields: {x: 'uint8_t', flag: 'uint8_t:1', mode: 'uint8_t:3', inner: 'Inner', big: 'uint64_t', arr: 'uint32_t[3]', p: 'void*', pts: 'Inner[2]'}});
  const lay = L.layoutOf(Outer);
  const block = new MemoryBlock(lay.size * 2, 8, null);
  const v = B.view(Outer, block);
  v.x = 7; v.flag = 1; v.mode = 5; v.inner.a = 513; v.inner.b = 1.5; v.big = 0x1122334455667788n; v.arr[1] = 0xDEADBEEF; v.p = block;
  assert.strictEqual(v.x, 7); assert.strictEqual(v.flag, 1); assert.strictEqual(v.mode, 5);
  assert.strictEqual(v.inner.a, 513); assert.strictEqual(v.inner.b, 1.5); assert.strictEqual(v.big, 0x1122334455667788n);
  assert.strictEqual(v.arr[1], 0xDEADBEEF); assert.strictEqual(v.p, block); assert.strictEqual(v.sum(), 520);
  assert.strictEqual(block.bytes[0], 7); assert.strictEqual(block.bytes[1], 1 | (5 << 1));
  assert.strictEqual(block.bytes[4], 1); assert.strictEqual(block.bytes[5], 2);
  v.pts.set(1, Object.assign(new Inner(), {a: 9, b: 2.25}));
  assert.strictEqual(v.pts.at(1).a, 9);
  const second = B.view(Outer, block, lay.size);
  B.assignFields(second, v);
  assert.strictEqual(second.big, v.big); assert.strictEqual(second.pts.at(1).b, 2.25); assert.strictEqual(second.p, block);
  const plain = L.cloneOf(v);
  assert.ok(!plain[B.BYTES]); assert.strictEqual(plain.inner.a, 513); assert.ok(plain instanceof Outer);
  plain.inner.a = 1; assert.strictEqual(v.inner.a, 513);
  const fp = B.ptr(block, 'float', 8);
  assert.strictEqual(fp.value, 1.5);
  const up = B.ptr(block, 'uint32_t', L.offsetOf(Outer, 'arr'));
  assert.strictEqual(up.at(1), 0xDEADBEEF); up.set(2, 5); assert.strictEqual(v.arr[2], 5);
  assert.strictEqual(up.add(2).sub(up), 2);
  B.copy(up, 3, up.add(0).addBytes(0)); 
  assert.throws(() => B.ptr(block, 'uint64_t', lay.size * 2 - 4).value, RangeError);
  assert.throws(() => B.bytesOf({}), TypeError);
});

test("typed containers copy by the element type", () => {
  const assert = require('node:assert');
  const R = p => require('../sdk/' + p);
  const L = R('runtime/layout.js');
  const {typeInfo} = R('runtime/value.js');
  const {DynArray} = R('RED4ext/Containers/DynArray.js');
  const {StaticArray} = R('RED4ext/Containers/StaticArray.js');
  const {HashMap} = R('RED4ext/HashMap.js');
  const G = R('RED4ext/Scripting/Natives/Generated/index.js');
  const {Vector4} = R('RED4ext/Scripting/Natives/Vector4.js');
  const WT = G.get('WorldTransform');
  const wt = new WT(); wt.Position.x.Bits = 9;
  const c = wt.clone(); assert.ok(c instanceof WT && c !== wt && c.Position !== wt.Position && c.Position.x.Bits === 9 && c.unk0C !== wt.unk0C);
  // typed by value: copies
  const a = new (DynArray.of('WorldTransform'))();
  a.AssignCount(2, wt);
  assert.ok(a.At(0) !== wt && a.At(0) !== a.At(1) && a.At(1).Position.x.Bits === 9);
  a.PushBack(wt); assert.ok(a.At(2) !== wt);
  // typed pointer: the same object, even though Vector4 has clone()
  const v = new Vector4(1, 2, 3, 4);
  const pa = new (DynArray.of('Vector4*'))();
  pa.AssignCount(2, v); pa.PushBack(v);
  assert.ok(pa.At(0) === v && pa.At(1) === v && pa.At(2) === v);
  // typed value with clone
  const va = new (DynArray.of('Vector4'))(); va.AssignCount(2, v); assert.ok(va.At(0) !== v && va.At(0).eq(v));
  // scalars convert
  const ba = new (DynArray.of('uint8_t'))(); ba.AssignCount(3, 300); assert.strictEqual(ba.At(2), 44);
  // a scaffolded struct without clone(): copied member by member
  const {game: {SaveLock}} = R('RED4ext/Scripting/Natives/gameSaveLock.js');
  const lock = new SaveLock(); lock.reason = 3;
  const la = new (DynArray.of('game::SaveLock'))(); la.PushBack(lock);
  assert.ok(la.At(0) !== lock && la.At(0).reason === 3 && la.At(0).description !== lock.description);
  // static array
  const sa = new (StaticArray.of('Vector4*', 4))(); sa.AssignCount(2, v); assert.ok(sa.At(0) === v);
  // hash map: key by value, pointer values
  const {Memory: {DefaultAllocator}} = R('RED4ext/Memory/Allocators.js');
  const hm = new (HashMap.of('CName', 'Vector4*'))(DefaultAllocator.Get());
  const {CName} = R('RED4ext/CName.js');
  const key = new CName('k');
  const ins = hm.Insert(key, v); assert.strictEqual(ins.first.value, v); hm.InsertOrAssign(key, v); assert.strictEqual(hm.Get(key).value, v);
  // late declaration: typeInfo of a name that is declared afterwards
  const before = typeInfo('LateDeclared');
  assert.strictEqual(before.known, false);
  class LateDeclared { constructor() { this.a = 0; } }
  L.struct(LateDeclared, 'LateDeclared', {fields: {a: 'uint32_t'}});
  const after = typeInfo('LateDeclared');
  assert.strictEqual(after.known, true); assert.strictEqual(after.size, 4);
});
