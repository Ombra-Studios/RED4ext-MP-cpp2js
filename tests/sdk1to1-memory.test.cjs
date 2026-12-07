'use strict';
// 1:1 translation of RED4ext.SDK (sdk/RED4ext): CString, CName, CNamePool, StringView, Memory/Allocators,
// Memory/Utils (New / Delete), Memory/SharedPtr, Memory/UniquePtr, Callback, Mutex, SpinLock, SharedSpinLock,
// Buffer (RawBuffer), ResourcePath and NodeRef. The engine functions these call have JS implementations registered
// by the modules themselves (sdk/runtime/engine.js lists them); the expected behaviour is the C++ one.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const engine = require('../sdk/runtime/engine.js');
const {MemoryBlock} = require('../sdk/runtime/memory.js');

const {CString} = S('CString.js');
const {CName} = S('CName.js');
const {CNamePool} = S('CNamePool.js');
const {StringView} = S('StringView.js');
const {FNV1a64} = S('Hashing/FNV1a.js');
const {Memory} = S('Memory/Allocators.js');
const {Memory: {New, Delete, GetAllocator, IsNewCompatible, IsDeleteCompatible}} = S('Memory/Utils.js');
const {SharedPtr, WeakPtr, MakeShared, RefCnt} = S('Memory/SharedPtr.js');
const {UniquePtr, MakeUnique} = S('Memory/UniquePtr.js');
const {Callback, FlexCallback} = S('Callback.js');
const {Mutex} = S('Mutex.js');
const {SpinLock} = S('SpinLock.js');
const {SharedSpinLock} = S('SharedSpinLock.js');
const {RawBuffer} = S('Buffer.js');
const {ResourcePath} = S('ResourcePath.js');
const {NodeRef} = S('NodeRef.js');
const {RelocationError} = S('Relocation.js');

// a type that can be allocated: it names its allocator, as `using AllocatorType = Memory::DefaultAllocator;` does
class Thing {
  constructor(a = 0, b = 0) { this.a = a; this.b = b; this.destroyed = false; }
  destroy() { this.destroyed = true; }
}
Thing.AllocatorType = Memory.DefaultAllocator;
L.struct(Thing, 'test::memory::Thing', {fields: {a: 'uint32_t', b: 'uint32_t', destroyed: 'bool'}});

test('CString: the inline buffer holds 0x13 chars and the terminator', () => {
  const s = new CString('hello');
  assert.equal(s.Length(), 5); assert.equal(s.c_str(), 'hello'); assert.ok(s.IsInline()); assert.equal(s.get(0), 104);
  assert.ok(new CString('x'.repeat(19)).IsInline()); assert.ok(!new CString('x'.repeat(20)).IsInline());
  const long = new CString('y'.repeat(40));
  assert.equal(long.Length(), 40, 'the flag bit is not part of the length'); assert.equal(long.c_str(), 'y'.repeat(40));
  assert.ok(s.eq('hello') && s.eq(new CString('hello')) && s.ne('Hello') && s.ne(new CString('hell')));
  const empty = new CString(); assert.equal(empty.Length(), 0); assert.equal(empty.c_str(), ''); assert.ok(empty.eq(''));
  // chars are UTF-8 bytes; `char` is signed
  const t = new CString('ț'); assert.equal(t.Length(), 2); assert.equal(t.c_str(), 'ț'); assert.equal(t.get(0), -56);
  assert.equal(new CString('abcdef', 3).c_str(), 'abc', 'CString(const char*, uint32_t)');
  const view = CString.fromView('ab\0cd'); assert.equal(view.Length(), 5, 'a string_view keeps embedded NULs'); assert.equal(view.c_str(), 'ab');
  // copy, move, assignment, destruction
  const copy = long.clone(); assert.ok(copy.eq(long)); assert.notEqual(copy.text.str.ptr, long.text.str.ptr, 'a copy owns its buffer');
  const moved = CString.movedFrom(long); assert.equal(moved.Length(), 40); assert.equal(long.Length(), 0); assert.equal(long.c_str(), '');
  s.assign(moved); assert.equal(s.c_str(), 'y'.repeat(40)); s.moveAssign(copy); assert.equal(copy.Length(), 0);
  moved.destroy(); assert.equal(moved.Length(), 0); assert.ok(moved.IsInline());
  assert.equal(L.sizeOf(CString), 0x20); assert.equal(L.offsetOf(CString, 'length'), 0x14); assert.equal(L.offsetOf(CString, 'allocator'), 0x18);
});

test('CName, CNamePool and StringView', () => {
  const n = new CName('Player');
  assert.equal(n.hash, FNV1a64('Player')); assert.equal(n.toUint64(), n.hash); assert.equal(n.call(n), n.hash);
  assert.ok(n.eq('Player') && n.eq(n.hash) && n.eq(new CName(n.hash)) && n.ne('player'));
  assert.ok(new CName().IsNone() && new CName('').IsNone() && new CName('None').IsNone(), '"" and "None" are the name 0');
  assert.equal(CName.EmptyStrHash, FNV1a64('')); assert.equal(CName.NoneStrHash, FNV1a64('None'));
  assert.ok(new CName('abcdef', 3).eq('abc'));
  const c = n.clone(); c.assign('Other'); assert.ok(n.eq('Player') && c.eq('Other')); c.assign(5n); assert.equal(c.hash, 5n);
  // the pool maps hashes back to text; a name that was never added has no text
  assert.equal(new CName(0n).ToString(), 'None'); assert.equal(new CName('sdk1to1_never_added').ToString(), '');
  const added = CNamePool.Add('sdk1to1_added');
  assert.ok(added.eq('sdk1to1_added')); assert.equal(added.ToString(), 'sdk1to1_added'); assert.equal(new CName('sdk1to1_added').ToString(), 'sdk1to1_added');
  assert.equal(CNamePool.Add('').hash, 0n); assert.equal(CNamePool.Get(added), 'sdk1to1_added');
  assert.equal(L.sizeOf(CName), 8);

  const v = new StringView('abc');
  assert.equal(v.Length(), 3); assert.equal(v.Data(), 'abc'); assert.ok(!v.IsEmpty() && v.toBool()); assert.equal(v.toString(), 'abc');
  assert.ok(v.eq(new StringView('abc')) && v.ne(new StringView('abd'))); assert.ok(new StringView().IsEmpty());
  assert.equal(L.sizeOf(StringView), 0xC, 'a pointer and a uint32_t under #pragma pack(4)');
});

test('Memory: allocators hand out accounted blocks; New and Delete need an allocator', () => {
  const a = Memory.DefaultAllocator.Get();
  assert.equal(a, Memory.DefaultAllocator.Get(), 'Allocator<T>::Get() is one static object'); assert.notEqual(a, Memory.EngineAllocator.Get());
  const r = a.Alloc(0x20);
  assert.ok(r instanceof Memory.AllocationResult && r.memory instanceof MemoryBlock); assert.equal(r.memory.size, 0x20); assert.equal(r.size, 0x20n);
  assert.equal(a.AllocAligned(0x18, 0x10).memory.alignment, 0x10);
  const first = r.memory;
  const bigger = a.Realloc(r, 64); assert.equal(bigger.memory.size, 64); assert.equal(bigger.size, 64n); assert.ok(first.freed, 'the old block is released');
  a.Free(bigger); assert.ok(bigger.memory.freed);
  assert.equal(typeof a.GetHandle(), 'number'); assert.equal(a.GetHandle(), Memory.DefaultAllocator.Get().GetHandle());
  assert.equal(L.sizeOf('Memory::AllocationResult'), 0x10); assert.equal(L.sizeOf('Memory::IAllocator'), 0x8);

  assert.ok(IsNewCompatible(Thing) && IsDeleteCompatible(Thing));
  const t = New(Thing, 1, 2);
  assert.ok(t instanceof Thing); assert.equal(t.a, 1); assert.equal(t.b, 2); assert.equal(GetAllocator(t), a);
  Delete(t); assert.ok(t.destroyed, 'Delete runs the destructor');
  const viaEngine = New(Memory.EngineAllocator, Thing, 3, 4); assert.equal(viaEngine.b, 4); Delete(Memory.EngineAllocator, viaEngine); assert.ok(viaEngine.destroyed);
  const viaInstance = New(Thing, Memory.EngineAllocator.Get(), 5, 6); assert.equal(viaInstance.a, 5); Delete(Memory.EngineAllocator.Get(), viaInstance);
  class Bare {}
  assert.ok(!IsNewCompatible(Bare)); assert.throws(() => New(Bare), /not new-compatible/); assert.throws(() => Delete(new Bare()), /not delete-compatible/);
  // every allocator the modules use is a JS-local stand-in, and says so
  const standIns = engine.list().map(e => e.name);
  for (const name of ['Memory_Vault', 'Memory_Vault_Alloc', 'CString_ctor_str', 'CNamePool_Get', 'Handle_DecWeakRef']) assert.ok(standIns.some(n => n && n.includes(name)), name + ' in ' + standIns.join(','));
});

test('SharedPtr / WeakPtr count references; UniquePtr owns one object', () => {
  const s = MakeShared(Thing, 3, 4);
  assert.ok(s instanceof SharedPtr && s.refCount instanceof RefCnt); assert.equal(s.GetUseCount(), 1); assert.equal(s.ptr().a, 3); assert.equal(s.deref(), s.GetPtr());
  const c = s.clone(); assert.equal(s.GetUseCount(), 2); assert.ok(c.eq(s) && c.toBool());
  const w = new WeakPtr(s); assert.equal(s.refCount.weakRefs, 2); assert.ok(!w.Expired());
  const locked = w.Lock(); assert.equal(s.GetUseCount(), 3); locked.destroy(); assert.equal(s.GetUseCount(), 2);
  const instance = s.GetPtr();
  c.destroy(); assert.equal(s.GetUseCount(), 1); assert.ok(!instance.destroyed);
  s.destroy(); assert.ok(instance.destroyed, 'the last strong reference destroys the object'); assert.ok(!s.toBool());
  assert.ok(w.Expired()); assert.ok(!w.Lock().toBool(), 'an expired weak pointer locks to null'); w.destroy();
  const m = SharedPtr.movedFrom(MakeShared(Thing)); assert.equal(m.GetUseCount(), 1);
  const other = new SharedPtr(); other.assign(m); assert.equal(m.GetUseCount(), 2); other.Reset(); assert.equal(m.GetUseCount(), 1); m.destroy();
  assert.equal(L.sizeOf('SharedPtr<void>'), 0x10); assert.equal(L.sizeOf(RefCnt), 8);

  const u = MakeUnique(Thing, 5, 6);
  const p = u.GetPtr(); assert.ok(u.toBool()); assert.equal(u.ptr().b, 6); assert.equal(u.deref(), p); assert.ok(u.eq(p));
  const moved = UniquePtr.movedFrom(u); assert.ok(!u.toBool()); assert.equal(moved.GetPtr(), p);
  assert.equal(moved.Release(), p); assert.ok(!moved.toBool()); assert.ok(!p.destroyed, 'Release gives the object up without destroying it');
  moved.Reset(p); moved.Reset(); assert.ok(p.destroyed); assert.ok(!moved.toBool());
  const d = MakeUnique(Thing); const q = d.GetPtr(); d.destroy(); assert.ok(q.destroyed);
  assert.equal(L.sizeOf('UniquePtr<void>'), 0x8);
});

test('Callback and FlexCallback: functions, member functions, closures; copy and move', () => {
  const twice = new Callback(x => x * 2);
  assert.equal(twice.call(21), 42);
  const counter = {n: 10, add(k) { this.n += k; return this.n; }};
  const method = new Callback(counter, counter.add); assert.equal(method.call(5), 15); assert.equal(counter.n, 15);
  const named = new Callback(counter, 'add'); assert.equal(named.call(1), 16);
  let captured = 0;
  const closure = Callback.fromClosure(v => { captured += v; return captured; }); assert.equal(closure.call(3), 3); assert.equal(closure.call(4), 7);
  const copy = twice.clone(); assert.equal(copy.call(4), 8); assert.notEqual(copy.buffer, twice.buffer);
  const moved = Callback.movedFrom(twice); assert.equal(moved.call(5), 10); assert.equal(twice.handler, null, 'a moved-from callback has no handler');
  assert.throws(() => twice.call(1), TypeError, 'calling an empty callback dereferences a null handler upstream');
  const target = new Callback(() => 0); target.assign(copy); assert.equal(target.call(6), 12); target.moveAssign(moved); assert.equal(target.call(7), 14); assert.equal(moved.handler, null);
  target.destroy(); assert.equal(target.handler, null);
  assert.equal(Callback.InlineSize, 64); assert.equal(Callback.of(128).InlineSize, 128); assert.throws(() => Callback.of(4), /less than pointer size/);
  assert.equal(L.sizeOf('Callback<void (*)()>'), 64 + 8); assert.equal(L.sizeOf('Callback<void (*)(), 128>'), 136);

  const flex = new FlexCallback((a, b) => a + b);
  assert.equal(flex.call(2, 3), 5); assert.equal(FlexCallback.InlineSize, 24);
  const flexMoved = FlexCallback.movedFrom(flex); assert.equal(flexMoved.call(1, 1), 2); assert.equal(flex.handler, null);
  const flexCopy = flexMoved.clone(); flexMoved.destroy(); assert.equal(flexCopy.call(4, 4), 8);
  assert.equal(FlexCallback.AllocatorType, Memory.DefaultAllocator);
  assert.equal(L.sizeOf('FlexCallback<void (*)()>'), 0x30);
});

test('Mutex, SpinLock, SharedSpinLock: the lock words behave as their compare-exchange loops define', () => {
  const m = new Mutex(); m.Lock(); m.Unlock(); m.lock(); m.unlock(); assert.equal(L.sizeOf(Mutex), 0x28);
  const s = new SpinLock();
  assert.equal(s.TryLock(), true); assert.equal(s.TryLock(), false, 'held'); s.Unlock(); assert.equal(s.try_lock(), true); s.unlock();
  s.Lock(); assert.equal(s.TryLock(), false); s.Unlock(); assert.equal(L.sizeOf(SpinLock), 1);
  const rw = new SharedSpinLock();
  assert.ok(rw.TryLockShared() && rw.TryLockShared(), 'readers share'); assert.equal(rw.TryLock(), false, 'a writer waits for the readers');
  rw.UnlockShared(); rw.UnlockShared(); assert.equal(rw.TryLock(), true); assert.equal(rw.TryLockShared(), false, 'readers wait for the writer');
  rw.Unlock(); assert.equal(rw.try_lock_shared(), true); rw.unlock_shared(); assert.equal(L.sizeOf(SharedSpinLock), 1);
});

test('RawBuffer, ResourcePath and NodeRef', () => {
  const b = new RawBuffer();
  assert.ok(!b.toBool()); assert.equal(b.data, null);
  b.Initialize(Memory.EngineAllocator.Get(), 16, 8);
  assert.ok(b.toBool() && b.data instanceof MemoryBlock); assert.equal(b.size, 16); assert.equal(b.alignment, 8);
  b.data.bytes[3] = 0xAB; b.Resize(32); assert.equal(b.size, 32); assert.equal(b.data.bytes[3], 0xAB, 'Resize keeps the contents');
  const other = new RawBuffer(); other.Swap(b); assert.equal(other.size, 32); assert.equal(b.size, 0);
  other.Clear(); assert.equal(other.size, 0); assert.equal(other.data, null);
  assert.equal(L.sizeOf(RawBuffer), 0x20);

  // a resource path is sanitised before it is hashed: lower case, backslashes, no doubled or leading separators
  const p = new ResourcePath('Base\\Gameplay/GUI//x.inkwidget');
  assert.equal(p.hash, FNV1a64('base\\gameplay\\gui\\x.inkwidget')); assert.ok(p.eq(new ResourcePath('base\\gameplay\\gui\\x.inkwidget')));
  assert.equal(ResourcePath.HashSanitized('a/b'), FNV1a64('a\\b')); assert.ok(new ResourcePath().IsEmpty() && !p.IsEmpty());
  assert.equal(new ResourcePath(5n).hash, 5n); assert.equal(p.toUint64(), p.hash); assert.equal(L.sizeOf(ResourcePath), 8);

  const node = new NodeRef('$/a/#b');
  assert.equal(node.hash, NodeRef.Hash('$/a/#b')); assert.ok(node.eq(new NodeRef('$/a/#b')) && node.ne(new NodeRef('$/a/#c')));
  assert.ok(new NodeRef().IsEmpty()); assert.equal(L.sizeOf(NodeRef), 8);
});

test('without the JS stand-ins the engine calls of these modules fail as engine calls do', () => {
  engine.setEnabled(false);
  try {
    assert.throws(() => new CString('text'), RelocationError);
    assert.throws(() => Memory.DefaultAllocator.Get().Alloc(8), RelocationError);
    assert.throws(() => CNamePool.Add('x'), RelocationError);
  } finally { engine.setEnabled(true); }
  assert.equal(new CString('text').c_str(), 'text');
});
