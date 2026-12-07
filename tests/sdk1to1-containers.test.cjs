'use strict';
// 1:1 translation of RED4ext.SDK (sdk/RED4ext): Containers/DynArray, Containers/StaticArray, Containers/SortedArray,
// Containers/Span, HashMap, Map and Detail/Containers/ArrayIterator. The expected behaviour is the one the C++
// templates define (growth policy, what insert and erase return, range checks, copy and move).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const {Ptr} = require('../sdk/runtime/ref.js');
const B = require('../sdk/runtime/bytes.js');

const {DynArray} = S('Containers/DynArray.js');
const {StaticArray} = S('Containers/StaticArray.js');
const {SortedArray, SortedUniqueArray} = S('Containers/SortedArray.js');
const {Span} = S('Containers/Span.js');
const {HashMap, HashMapHash} = S('HashMap.js');
const {Map: RedMap} = S('Map.js');
const {Detail: {ArrayIterator}} = S('Detail/Containers/ArrayIterator.js');
const {CName} = S('CName.js');
const {Memory: {DefaultAllocator}} = S('Memory/Allocators.js');
const {Vector4} = S('Scripting/Natives/Vector4.js');

test('DynArray: growth, element access and the range checks of At()', () => {
  const a = new (DynArray.of('uint32_t'))();
  assert.equal(a.Size(), 0); assert.equal(a.Capacity(), 0); assert.ok(a.IsEmpty()); assert.deepEqual(a.toArray(), []);
  a.Reserve(5); assert.equal(a.Capacity(), 5, 'Reserve on an empty array takes exactly what is asked');
  for (let i = 1; i <= 5; i++) a.PushBack(i * 10);
  a.PushBack(60); assert.equal(a.Capacity(), 7, 'growth is geometric: capacity + capacity / 2');
  a.Reserve(3); assert.equal(a.Capacity(), 7, 'Reserve never shrinks');
  assert.deepEqual(a.toArray(), [10, 20, 30, 40, 50, 60]);
  assert.equal(a.Front(), 10); assert.equal(a.Back(), 60); assert.equal(a.get(2), 30); assert.equal(a.At(5), 60);
  assert.throws(() => a.At(6), RangeError); assert.throws(() => a.At(-1), RangeError);
  a.set(0, 11); assert.equal(a.At(0), 11);
  a.ShrinkToFit(); assert.equal(a.Capacity(), 6);
  a.Resize(8); assert.deepEqual(a.toArray(), [11, 20, 30, 40, 50, 60, 0, 0], 'new elements are value-initialised');
  a.Resize(2); assert.deepEqual(a.toArray(), [11, 20]);
  a.Clear(); assert.equal(a.Size(), 0); assert.equal(a.Capacity(), 9, 'Resize(8) from capacity 6 grew to max(8, 6 + 3); Clear keeps the storage');
  assert.throws(() => a.Reserve(a.MaxSize() + 1), RangeError);
  assert.equal(L.sizeOf('DynArray<uint32_t>'), 0x10); assert.equal(L.offsetOf('DynArray<void*>', 'm_size'), 0xC);
});

test('DynArray: insert, erase, find, iterators', () => {
  const a = DynArray.of('int32_t').from([1, 2, 3, 4, 5]);
  assert.deepEqual(a.toArray(), [1, 2, 3, 4, 5]);
  let it = a.Insert(a.Begin().add(1), 9);
  assert.equal(it.value, 9); assert.equal(it.sub(a.Begin()), 1); assert.deepEqual(a.toArray(), [1, 9, 2, 3, 4, 5]);
  a.InsertCount(a.End(), 2, 7); assert.deepEqual(a.toArray(), [1, 9, 2, 3, 4, 5, 7, 7]);
  a.InsertRange(a.Begin(), [100, 200]); assert.deepEqual(a.toArray(), [100, 200, 1, 9, 2, 3, 4, 5, 7, 7]);
  a.Emplace(a.Begin().add(2), 150); assert.equal(a.At(2), 150);
  it = a.Erase(a.Begin()); assert.equal(it.value, 200, 'Erase returns the element that follows');
  it = a.Erase(a.Begin().add(1), a.Begin().add(4)); assert.deepEqual(a.toArray(), [200, 2, 3, 4, 5, 7, 7]); assert.equal(it.value, 2);
  assert.ok(a.Erase(a.End().sub(1)).eq(a.End()), 'erasing the last element returns End()');
  assert.ok(a.Remove(7)); assert.ok(!a.Remove(7)); assert.ok(a.RemoveAt(0)); assert.ok(!a.RemoveAt(99));
  assert.deepEqual(a.toArray(), [2, 3, 4, 5]);
  assert.ok(a.Contains(4) && !a.Contains(40)); assert.ok(a.Find(40).eq(a.End())); assert.equal(a.Find(4).sub(a.Begin()), 2);
  // iterators
  const seen = [];
  for (let i = a.Begin(); i.ne(a.End()); i.inc()) seen.push(i.value);
  assert.deepEqual(seen, [2, 3, 4, 5]); assert.deepEqual([...a], [2, 3, 4, 5]);
  const back = [];
  for (let r = a.RBegin(); r.ne(a.REnd()); r.inc()) back.push(r.value);
  assert.deepEqual(back, [5, 4, 3, 2]);
  const i = a.Begin(); const j = i.clone(); j.iadd(3);
  assert.equal(j.sub(i), 3); assert.ok(i.lt(j) && j.gt(i) && i.le(i) && i.ne(j)); assert.equal(j.cmp(i), 1); assert.equal(i.get(1), 3);
  assert.equal(j.postDec().value, 5); assert.equal(j.value, 4); i.assign(j); assert.ok(i.eq(j)); i.inc(); assert.ok(i.ne(j), 'assign copies the pointer');
  assert.ok(i instanceof ArrayIterator && i.Base() instanceof Ptr);
  a.Assign([8, 9]); assert.deepEqual(a.toArray(), [8, 9]); a.AssignCount(3, 1); assert.deepEqual(a.toArray(), [1, 1, 1]);
});

test('DynArray: copies own their elements, moves take the storage; typed storage for scalars', () => {
  const a = new (DynArray.of('Vector4'))();
  const v = new Vector4(1, 2, 3, 4);
  a.PushBack(v); a.EmplaceBack(5, 6, 7, 8);
  assert.notEqual(a.At(0), v, 'PushBack(const T&) stores a copy'); assert.ok(a.At(0).eq(v)); assert.equal(a.At(1).W, 8);
  const c = a.clone();
  assert.notEqual(c.At(0), a.At(0)); c.At(0).X = 99; assert.equal(a.At(0).X, 1);
  const m = DynArray.of('Vector4').movedFrom(a);
  assert.equal(a.Size(), 0); assert.equal(a.Capacity(), 0); assert.equal(m.Size(), 2);
  const t = new (DynArray.of('Vector4'))(); t.moveAssign(m); assert.equal(t.Size(), 2); assert.equal(m.Size(), 0);
  t.assign(c); assert.equal(t.At(0).X, 99); assert.notEqual(t.At(0), c.At(0));
  const sized = DynArray.of('Vector4').withSize(2);
  assert.ok(sized.At(1) instanceof Vector4 && sized.At(0) !== sized.At(1));
  // pointers are stored as they are
  const p = new (DynArray.of('Vector4*'))(); p.PushBack(v); assert.equal(p.clone().At(0), v);
  // scalars: a typed array behind the DynArray, values converted to T
  const bytes = new (DynArray.of('uint8_t'))(); bytes.PushBack(300); bytes.PushBack(-1);
  assert.ok(bytes.Data() instanceof Uint8Array); assert.deepEqual(bytes.toArray(), [44, 255]);
  const wide = new (DynArray.of('uint64_t'))(); wide.PushBack(5); assert.equal(wide.At(0), 5n);
  const f = new (DynArray.of('float'))(); f.PushBack(0.1); assert.equal(f.At(0), Math.fround(0.1));
  // untyped: stored as given
  const u = new DynArray(); u.PushBack(v); assert.ok(u.At(0) !== v && u.At(0).eq(v), 'a value with clone() is copied'); const o = {}; u.PushBack(o); assert.equal(u.At(1), o);
  assert.equal(DynArray.of('Vector4'), DynArray.of(' Vector4 '), 'the spelling of T is canonical');
});

test('StaticArray: a fixed capacity', () => {
  const A = StaticArray.of('uint32_t', 4);
  const a = new A();
  assert.equal(a.MaxSize(), 4); assert.equal(a.Capacity(), 4); assert.equal(a.Size(), 0);
  a.Assign([1, 2, 3]); assert.deepEqual(a.toArray(), [1, 2, 3]); assert.equal(a.At(2), 3); assert.throws(() => a.At(3), RangeError);
  a.Resize(4); assert.equal(a.Back(), 0); assert.throws(() => a.Resize(5), RangeError); assert.throws(() => a.Assign([1, 2, 3, 4, 5]), RangeError);
  a.AssignCount(2, 9); assert.deepEqual(a.toArray(), [9, 9]); assert.ok(a.IsInRange(9) && !a.IsInRange(1)); assert.ok(a.Find(1).eq(a.End()));
  a.Clear(); assert.ok(a.IsEmpty());
  assert.equal(L.sizeOf('StaticArray<uint32_t, 4>'), 0x14); assert.equal(L.sizeOf('StaticArray<void*, 2048>'), 0x4008);
  assert.equal(L.sizeOf(A), 0x14);
});

test('SortedArray keeps its order; SortedUniqueArray rejects duplicates', () => {
  const a = new (SortedArray.of('uint32_t'))();
  for (const v of [5, 1, 3]) assert.equal(a.Insert(v).second, true);
  assert.deepEqual(a.toArray(), [1, 3, 5]);
  const again = a.Insert(3); assert.equal(again.second, true, 'a plain SortedArray accepts equal elements'); assert.deepEqual(a.toArray(), [1, 3, 3, 5]);
  assert.equal(a.Find(5).value, 5); assert.ok(a.Find(4).eq(a.end())); assert.equal(a.LowerBound(4).value, 5);
  assert.ok(a.Remove(3)); assert.ok(!a.Remove(42)); assert.ok(a.RemoveAt(0)); assert.deepEqual(a.toArray(), [3, 5]);

  const u = new (SortedUniqueArray.of('uint32_t'))();
  assert.equal(u.constructor, SortedArray.of('uint32_t', undefined, true));
  for (const v of [5, 1, 3]) u.Insert(v);
  const dup = u.Insert(3); assert.equal(dup.second, false); assert.equal(dup.first.value, 3); assert.deepEqual(u.toArray(), [1, 3, 5]);
  const other = new (SortedUniqueArray.of('uint32_t'))(); for (const v of [0, 3, 9]) other.Insert(v);
  assert.equal(u.Insert(other), 2, 'merging returns the number of new elements'); assert.deepEqual(u.toArray(), [0, 1, 3, 5, 9]);
  // upstream quirk kept as it is: CopyFrom calls a PushBack that SortedArray does not have, so copying a non-empty
  // SortedArray does not compile in C++; here it throws and says so
  assert.throws(() => u.clone(), /does not compile upstream/);
  assert.equal(new (SortedUniqueArray.of('uint32_t'))().clone().size, 0);
  const moved = SortedUniqueArray.of('uint32_t').movedFrom(u); assert.equal(moved.size, 5); assert.equal(u.size, 0);
  // a comparator and class elements
  const names = new (SortedUniqueArray.of('CName'))();
  for (const n of ['b', 'a', 'b']) names.Insert(new CName(n));
  assert.equal(names.size, 2); assert.ok(names.Find(new CName('a')).ne(names.end()));
});

test('Span views part of an array, or bytes', () => {
  const data = [10, 20, 30, 40, 50];
  const s = new Span(new Ptr(data, 1), 3);
  assert.equal(s.Size(), 3); assert.deepEqual([...s], [20, 30, 40]); assert.equal(s.Front(), 20); assert.equal(s.Back(), 40);
  s.set(0, 21); assert.equal(data[1], 21, 'a span does not own: writes go to the array');
  assert.equal(s.At(2), 40); assert.throws(() => s.At(3), RangeError); assert.equal(s.Find(30).sub(s.Begin()), 1); assert.ok(s.Find(99).eq(s.End()));
  assert.ok(new Span().IsEmpty()); assert.equal(new Span(data, 2).Size(), 2);
  const whole = new Span(new Ptr(data, 0), new Ptr(data, 5)); assert.equal(whole.Size(), 5);
  const raw = new Uint8Array(12); new DataView(raw.buffer).setFloat32(4, 2.5, true);
  const floats = new Span(B.ptr(raw, 'float'), 3);
  assert.deepEqual([...floats], [0, 2.5, 0]); floats.set(2, 1); assert.equal(new DataView(raw.buffer).getFloat32(8, true), 1);
  assert.equal(L.sizeOf('Span<int32_t>'), 0x10);
});

test('HashMap: insert, lookup, removal, growth; the hash of each key type', () => {
  assert.throws(() => new (HashMap.of('uint32_t', 'uint32_t'))().Insert(1, 2), /no allocator/);
  const m = new (HashMap.of('uint32_t', 'uint32_t'))(DefaultAllocator.Get());
  assert.equal(m.size, 0); assert.equal(m.capacity, 0); assert.equal(m.Get(1), null);
  const first = m.Insert(1, 100);
  assert.equal(first.second, true); assert.equal(first.first.value, 100); assert.equal(m.capacity, 4, 'the first insert reserves 4');
  const second = m.Insert(1, 999);
  assert.equal(second.second, false); assert.equal(m.Get(1).value, 100, 'Insert keeps the value that is there');
  m.InsertOrAssign(1, 101); assert.equal(m.Get(1).value, 101);
  for (let k = 2; k <= 5; k++) m.Insert(k, k * 100);
  assert.equal(m.size, 5); assert.equal(m.capacity, 6, 'growth: size + size / 2');
  m.Get(3).value = 7; assert.equal(m.Get(3).value, 7, 'Get returns a pointer to the stored value');
  const seen = new Map(); m.ForEach((k, v) => seen.set(k, v)); m.for_each((k, v) => assert.equal(seen.get(k), v));
  assert.deepEqual([...seen].sort((a, b) => a[0] - b[0]), [[1, 101], [2, 200], [3, 7], [4, 400], [5, 500]]);
  assert.ok(m.Contains(4)); assert.ok(m.Remove(4)); assert.ok(!m.Remove(4)); assert.ok(!m.Contains(4)); assert.equal(m.size, 4);
  const c = m.clone(); c.Insert(77, 1); assert.ok(!m.Contains(77)); assert.equal(c.size, 5);
  m.Clear(); assert.equal(m.size, 0); assert.equal(m.Get(1), null);

  // the hashers of the header: uint32_t is itself, uint64_t is FNV1a32 of its 8 bytes
  assert.equal(HashMapHash('uint32_t')(0xDEADBEEF), 0xDEADBEEF);
  const {FNV1a32} = S('Hashing/FNV1a.js');
  const eight = new Uint8Array(8); new DataView(eight.buffer).setBigUint64(0, 0x1122334455667788n, true);
  assert.equal(HashMapHash('uint64_t')(0x1122334455667788n), FNV1a32(eight, 8));
  assert.throws(() => HashMapHash('SomethingElse'), /HashMapHash<T> specialization/);
  // CName keys (the specialisation of CName.hpp folds the 64-bit hash)
  const names = new (HashMap.of('CName', 'CName'))(DefaultAllocator.Get());
  names.Insert(new CName('key'), new CName('value'));
  assert.ok(names.Get(new CName('key')).value.eq(new CName('value'))); assert.equal(names.Get(new CName('other')), null);
  const h = new CName('key').hash;
  assert.equal(HashMapHash(CName)(new CName('key')), Number((h & 0xFFFFFFFFn) ^ (h >> 32n)));
  assert.equal(L.sizeOf('HashMap<CName, uint32_t>'), 0x30);
});

test('Map: a sorted flat map over two DynArrays', () => {
  const m = new (RedMap.of('uint32_t', 'CName'))(DefaultAllocator.Get(), DefaultAllocator.Get());
  for (const [k, v] of [[3, 'three'], [1, 'one'], [2, 'two']]) assert.equal(m.Insert(k, new CName(v)).second, true);
  assert.equal(m.GetSize(), 3); assert.deepEqual(m.keys.toArray(), [1, 2, 3], 'keys stay sorted');
  assert.ok(m.Get(2).value.eq(new CName('two'))); assert.equal(m.Get(9), null);
  assert.equal(m.Insert(2, new CName('again')).second, false); assert.ok(m.Get(2).value.eq(new CName('two')));
  m.InsertOrAssign(2, new CName('TWO')); assert.ok(m.Get(2).value.eq(new CName('TWO')));
  const order = []; m.ForEach(k => order.push(k)); assert.deepEqual(order, [1, 2, 3]);
  assert.ok(m.Remove(1)); assert.ok(!m.Remove(1)); assert.ok(m.RemoveAt(0)); assert.ok(!m.RemoveAt(5)); assert.deepEqual(m.keys.toArray(), [3]);
  m.Clear(); assert.equal(m.GetSize(), 0);
  assert.equal(L.sizeOf('Map<CName, void*>'), 0x28);
  // CName has no operator<: std::less compares through its conversion to uint64_t, so keys order by hash and a
  // lookup with another CName object of the same name finds the entry
  const byName = new (RedMap.of('CName', 'uint32_t'))(DefaultAllocator.Get(), DefaultAllocator.Get());
  const namesIn = ['zeta', 'alpha', 'mid', 'beta'];
  namesIn.forEach((n, i) => byName.Insert(new CName(n), i));
  const hashes = byName.keys.toArray().map(k => k.hash);
  assert.deepEqual(hashes, [...hashes].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
  namesIn.forEach((n, i) => assert.equal(byName.Get(new CName(n)).value, i));
  assert.equal(byName.Get(new CName('missing')), null);
});
