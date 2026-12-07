'use strict';
// What the other sdk1to1 test files leave out. The list came from V8 function coverage of sdk/**: every member here
// was translated but never called by a test. Each one is checked against what its C++ definition does; where the
// definition calls the game, a recorder is registered behind the address hash and must receive the C++ arguments
// in the C++ order.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const S = p => require('../sdk/RED4ext/' + p);
const R = p => require('../sdk/runtime/' + p);
const L = R('layout.js');
const B = R('bytes.js');
const V = R('value.js');
const engine = R('engine.js');
const {Ref, Ptr, range} = R('ref.js');
const {MemoryBlock, BlockAddress, blockOf} = R('memory.js');
const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
const {RelocationError} = S('Relocation.js');
const {CName} = S('CName.js');
const {CString} = S('CString.js');
const {DynArray} = S('Containers/DynArray.js');
const {Memory: {DefaultAllocator, EngineAllocator}} = S('Memory/Allocators.js');

const NOTE = 'tests/sdk1to1-rest.test.cjs';
const log = [];
// registers a recorder behind a hash; `body` may add what the game function would do
const fake = (name, body) => {
  assert.notEqual(AddressHashes[name], undefined, 'Detail::AddressHashes::' + name + ' exists');
  engine.implement(AddressHashes[name], (...args) => { log.push([name, ...args]); return body ? body(...args) : undefined; }, name, NOTE);
};
const needsEngine = (call, name) => assert.throws(call, e => e instanceof RelocationError && e.message.includes('Detail::AddressHashes::' + name), name);
// What CRTTISystem::Get() and CGameEngine::Get() give in this file, once a test has registered them.
const rttiOfTheTest = {GetType: () => null, GetClass: () => null};
const theEngine = {framework: {gameInstance: {name: 'the game instance'}}};
// one recorded call, with identical (===) arguments
const called = (name, args) => {
  assert.equal(log.length, 1, name + ': one call into the game');
  const [got, ...gotArgs] = log.pop();
  assert.equal(got, name);
  assert.equal(gotArgs.length, args.length, name + ': argument count');
  args.forEach((a, i) => assert.strictEqual(gotArgs[i], a, name + ': argument ' + i));
};

test('Api/v1/SemVer: the six comparison operators of SemVer and of PrereleaseInfo', () => {
  const SV = S('Api/v1/SemVer.js');
  const {RED4EXT_V1_SEMVER: V3, RED4EXT_V1_SEMVER_EX: V5, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_ALPHA: ALPHA, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_BETA: BETA,
    RED4EXT_V1_SEMVER_PRERELEASE_TYPE_RC: RC} = SV;
  const ops = (a, b) => [a.lt(b), a.le(b), a.gt(b), a.ge(b), a.eq(b), a.ne(b)];
  const LESS = [true, true, false, false, false, true], MORE = [false, false, true, true, false, true], SAME = [false, true, false, true, true, false];

  assert.deepEqual(ops(V3(1, 2, 3), V3(1, 2, 4)), LESS);
  assert.deepEqual(ops(V3(1, 2, 4), V3(1, 2, 3)), MORE);
  assert.deepEqual(ops(V3(1, 2, 3), V3(1, 2, 3)), SAME);
  // major decides before minor, minor before patch
  assert.deepEqual(ops(V3(2, 0, 0), V3(1, 900, 900)), MORE);
  assert.deepEqual(ops(V3(1, 3, 0), V3(1, 2, 900)), MORE);
  // the prerelease only when the three numbers are equal: its type first, then its number
  assert.deepEqual(ops(V5(1, 0, 0, ALPHA, 9), V5(1, 0, 0, BETA, 0)), LESS);
  assert.deepEqual(ops(V5(1, 0, 0, RC, 1), V5(1, 0, 0, RC, 2)), LESS);
  assert.deepEqual(ops(V5(1, 0, 1, ALPHA, 0), V5(1, 0, 0, RC, 5)), MORE);
  assert.deepEqual(ops(V5(1, 0, 0, BETA, 2), V5(1, 0, 0, BETA, 2)), SAME);
  // upstream compares the type numerically and NONE is 0: a release sorts below its own pre-releases
  assert.deepEqual(ops(V3(1, 0, 0), V5(1, 0, 0, ALPHA, 1)), LESS);

  // struct SemVer::PrereleaseInfo has the same six operators over CompareSemVerPrerelease
  const info = (type, number) => V5(0, 0, 0, type, number).prerelease;
  assert.ok(info(ALPHA, 1) instanceof SV.v1.SemVer.PrereleaseInfo);
  assert.deepEqual(ops(info(ALPHA, 5), info(BETA, 1)), LESS);
  assert.deepEqual(ops(info(BETA, 2), info(BETA, 1)), MORE);
  assert.deepEqual(ops(info(RC, 3), info(RC, 3)), SAME);
  // uint32_t differences are returned as int32_t: a number more than 2^31 above the other reads as lower
  assert.deepEqual(ops(info(RC, 0), info(RC, 0x80000001)), MORE);
});

test('Callback / FlexCallback: targets move and are destroyed; a large target lives in an allocated buffer', () => {
  const {Callback, FlexCallback, CallbackHandler, DefaultFixedCallbackBufferSize, DefaultFlexCallbackBufferSize} = S('Callback.js');
  const {Detail: {CallbackHandlerFactory, CallbackHandlerImpl}} = S('Detail/Callback.js');
  const {CClass} = S('RTTITypes.js');

  // InlineSize is a template argument
  assert.deepEqual([DefaultFixedCallbackBufferSize, DefaultFlexCallbackBufferSize, Callback.InlineSize, FlexCallback.InlineSize], [64, 24, 64, 24]);
  assert.equal(Callback.of(16), Callback.of(16)); assert.equal(Callback.of(16).InlineSize, 16); assert.equal(Callback.of(16).name, 'Callback<16>');
  assert.equal(FlexCallback.of(32), FlexCallback.of(32)); assert.equal(FlexCallback.of(32).InlineSize, 32); assert.ok(FlexCallback.of(32).prototype instanceof FlexCallback);
  assert.throws(() => FlexCallback.of(4), /Buffer size can't be less than pointer size/); // static_assert(InlineSize >= sizeof(void*))
  // a C++ type string names the class through its second template argument
  assert.equal(Callback.fromTypeArgs(['void (*)()']), Callback); assert.equal(Callback.fromTypeArgs(['void (*)()', 16]), Callback.of(16));
  assert.equal(FlexCallback.fromTypeArgs(['void (*)()']), FlexCallback); assert.equal(FlexCallback.fromTypeArgs(['void (*)()', 32]), FlexCallback.of(32));
  // which is how a member declared `Callback<void (*)(IScriptable&, Handle<IScriptable>&), 16> callback;` is built
  const listener = new CClass.Listener();
  assert.ok(listener.callback instanceof Callback.of(16)); assert.equal(listener.callback.handler, null);
  assert.ok(listener.callbackName instanceof CName); assert.deepEqual([listener.eventTypeId, listener.isScripted], [0, false]);
  assert.equal(L.sizeOf(CClass.Listener), 0x28);

  // one handler object per target kind (the `static HandlerType s_handler` of the factory)
  const memberHandler = CallbackHandlerFactory.Get(CallbackHandlerImpl.MemberFunctionTarget);
  assert.ok(memberHandler instanceof CallbackHandler); assert.equal(CallbackHandlerFactory.Get(CallbackHandlerImpl.MemberFunctionTarget), memberHandler);

  // Callback(C* aContext, R (C::*aFunc)(Args...)): the move leaves the source without handler and target
  const context = {factor: 10, mul(x) { return this.factor * x; }};
  const member = new Callback(context, 'mul');
  assert.equal(member.handler, memberHandler); assert.equal(member.call(3), 30);
  const movedMember = Callback.movedFrom(member);
  assert.equal(movedMember.call(4), 40);
  assert.deepEqual([member.handler, member.buffer.context, member.buffer.func], [null, null, null]);
  assert.throws(() => member.call(1), /no target/);
  movedMember.destroy(); // handler->destruct(buffer), then the handler is reset
  assert.deepEqual([movedMember.handler, movedMember.buffer.context, movedMember.buffer.func], [null, null, null]);

  // Callback(L&& aClosure)
  const closure = Callback.fromClosure(x => x + 1);
  const movedClosure = Callback.movedFrom(closure);
  assert.equal(movedClosure.call(1), 2); assert.deepEqual([closure.handler, closure.buffer.closure], [null, null]);
  movedClosure.destroy(); assert.deepEqual([movedClosure.handler, movedClosure.buffer.closure], [null, null]);
  assert.throws(() => Callback.fromClosure(5), TypeError); assert.throws(() => FlexCallback.fromClosure(null), TypeError);

  // FlexCallback: a target that fits stays in the inline buffer and no allocator is involved
  const small = new FlexCallback(x => x * 2);
  assert.deepEqual([small.IsInlineMode(), small.IsExtendedMode(), small.GetSize(), small.extendedSize, small.GetAllocator(), small.call(4)], [true, false, 24, 0, null, 8]);
  assert.equal(small.GetBuffer(), small.buffer);

  // sizeof(ClosureTarget<L>) > InlineSize: Alloc(aSize) from AllocatorType (DefaultAllocator), size | ExtendedFlag
  const add = (a, b) => a + b;
  add.closureSize = 40; // sizeof of the captures, which JS cannot measure
  const flex = FlexCallback.fromClosure(add);
  assert.deepEqual([flex.IsInlineMode(), flex.IsExtendedMode(), flex.GetSize(), flex.extendedSize], [false, true, 40, 0x80000028]);
  assert.equal(flex.GetAllocator(), DefaultAllocator.Get());
  const flexBlock = blockOf(flex.GetBuffer());
  assert.ok(flexBlock instanceof MemoryBlock); assert.deepEqual([flexBlock.size, flexBlock.freed], [40, false]);
  assert.equal(flex.call(2, 3), 5);

  // copy constructor: InitializeBuffer(aOther.GetSize(), aOther.allocator), same handler, a copy of the target
  const copy = flex.clone();
  const copyBlock = blockOf(copy.GetBuffer());
  assert.notEqual(copyBlock, flexBlock); assert.deepEqual([copyBlock.size, copy.GetSize(), copy.handler === flex.handler, copy.call(4, 5)], [40, 40, true, 9]);

  // operator=(const FlexCallback&): the target is destroyed, the buffer reset, then rebuilt like the other's
  assert.equal(small.assign(flex), small);
  assert.deepEqual([small.IsExtendedMode(), small.GetSize(), small.call(4, 1)], [true, 40, 5]);
  assert.equal(small.assign(small), small, 'self-assignment does nothing'); assert.equal(small.call(1, 1), 2);
  const negate = new FlexCallback(x => -x);
  assert.equal(copy.assign(negate), copy);
  assert.equal(copyBlock.freed, true, 'ResetBuffer() frees the extended buffer');
  assert.deepEqual([copy.IsInlineMode(), copy.GetSize(), copy.call(3), copy.GetAllocator()], [true, 24, -3, null]);

  // operator=(FlexCallback&&): the handler leaves the source; the source keeps its own (now empty) buffer
  const target = new FlexCallback();
  assert.equal(target.moveAssign(flex), target);
  assert.deepEqual([target.call(1, 2), target.GetSize(), flex.handler], [3, 40, null]);
  assert.notEqual(blockOf(target.GetBuffer()), flexBlock); assert.equal(flexBlock.freed, false);
  assert.throws(() => flex.call(1, 2), /no target/);
  assert.equal(target.moveAssign(target), target); assert.equal(target.call(2, 2), 4);
  // ~FlexCallback(): nothing to destruct without a handler, but the buffer is released
  flex.destroy();
  assert.deepEqual([flexBlock.freed, flex.extendedSize, flex.IsInlineMode()], [true, 0, true]);

  // FlexCallback(FlexCallback&&)
  const moved = FlexCallback.movedFrom(target);
  assert.deepEqual([moved.call(5, 6), target.handler, moved.GetSize()], [11, null, 40]);
  const movedBlock = blockOf(moved.GetBuffer());
  moved.destroy(); assert.equal(movedBlock.freed, true); assert.equal(moved.handler, null);
  target.destroy(); small.destroy(); copy.destroy(); negate.destroy();
});

test('iterators: ArrayIterator, std::reverse_iterator and BufferIterator', () => {
  const {Detail: {ArrayIterator}, $js: {ReverseIterator}} = S('Detail/Containers/ArrayIterator.js');
  const {Detail: {BufferIterator}} = S('Detail/Views/BufferIterator.js');

  // ---- ArrayIterator
  const array = [1, 2, 3, 4];
  const first = new ArrayIterator(array, 1);
  const it = new ArrayIterator();
  assert.equal(it.Base(), null);
  assert.equal(it.moveAssign(first), it);          // operator=(ArrayIterator&&) = default: the pointer is copied
  assert.notEqual(it.Base(), first.Base()); assert.ok(it.eq(first));
  it.value = 20;                                    // *it = 20
  assert.deepEqual(array, [1, 20, 3, 4]);
  assert.equal(it.ptr(), it.Base());                // operator->
  const before = it.postInc();                      // it++
  assert.deepEqual([before.value, it.value, before.ptr().index, it.ptr().index], [20, 3, 1, 2]);
  it.set(1, 40);                                    // it[1] = 40
  assert.deepEqual(array, [1, 20, 3, 40]);
  assert.deepEqual([it.ge(before), before.ge(it), it.ge(it), before.lt(it), it.le(it), it.gt(before)], [true, false, true, true, true, true]);
  assert.equal(it.clone().iadd(1).sub(before), 2); assert.equal(it.sub(1).value, 20); assert.equal(it.clone().isub(2).value, 1);
  assert.ok(new ArrayIterator().eq(new ArrayIterator())); assert.ok(new ArrayIterator().ne(it));
  assert.equal(new ArrayIterator(new ArrayIterator()).Base(), null, 'the converting constructor copies a null pointer');

  // ---- std::reverse_iterator<Iterator>: *r is *(base - 1)
  const values = [1, 2, 3, 4];
  const rbegin = new ReverseIterator(new ArrayIterator(values, 4));
  assert.equal(rbegin.base().Base().index, 4); assert.equal(rbegin.value, 4);
  const r = rbegin.clone();
  r.value = 44;                                     // *r = 44
  assert.deepEqual(values, [1, 2, 3, 44]);
  const rBefore = r.postInc();                      // r++
  assert.deepEqual([rBefore.value, r.value], [44, 3]);
  assert.equal(r.clone().dec().value, 44);          // --r
  const rAfter = r.postDec();                       // r--
  assert.deepEqual([rAfter.value, r.value], [3, 44]);
  assert.equal(rbegin.get(1), 3);                   // r[1] is *(r + 1)
  assert.equal(rbegin.add(2).value, 2);             // r + 2
  assert.equal(rbegin.add(2).sub(1).value, 3);      // (r + 2) - 1
  assert.equal(rbegin.add(3).sub(rbegin), 3);       // the distance between two reverse iterators
  assert.ok(rbegin.eq(r)); assert.ok(rbegin.ne(rbegin.add(1)));
  const reversed = [];
  for (let i = rbegin.clone(), end = new ReverseIterator(new ArrayIterator(values, 0)); i.ne(end); i.inc()) reversed.push(i.value);
  assert.deepEqual(reversed, [44, 3, 2, 1]);

  // ---- BufferIterator<uint32_t> over elements 8 bytes apart
  const bytes = new Uint8Array(32);
  const begin = new BufferIterator(B.ptr(bytes, 'uint32_t'), 8);
  begin.value = 11; begin.set(1, 22); begin.set(2, 33); // *it, it[1], it[2]
  assert.deepEqual([...new Uint32Array(bytes.buffer)], [11, 0, 22, 0, 33, 0, 0, 0]);
  const copy = begin.clone();                          // the copy constructor
  const a = new BufferIterator();
  assert.equal(a.Base(), null); assert.equal(a.m_step, 0);
  assert.equal(a.assign(copy), a);                     // operator=
  assert.notEqual(a.Base(), copy.Base()); assert.equal(a.m_step, 8);
  const old = a.postInc();                             // it++
  assert.deepEqual([old.value, a.value, a.get(1), a.ptr().address(), a.Base() === a.ptr()], [11, 22, 33, 8, true]);
  const b = a.clone().iadd(2);                         // it += 2
  assert.equal(b.ptr().address(), 24);
  const bOld = b.postDec();                            // it--
  assert.deepEqual([bOld.ptr().address(), b.ptr().address(), b.value], [24, 16, 33]);
  assert.equal(b.clone().dec().value, 22);             // --it
  assert.equal(b.clone().isub(2).value, 11);           // it -= 2
  assert.deepEqual([begin.ne(a), begin.ne(copy), begin.eq(copy)], [true, false, true]);
  assert.deepEqual([begin.cmp(a), a.cmp(begin), begin.cmp(copy)], [-1, 1, 0]); // operator<=>
  assert.deepEqual([begin.lt(a), begin.le(copy), a.gt(begin), a.ge(a), a.lt(begin), begin.gt(copy)], [true, true, true, true, false, false]);
  assert.equal(a.sub(begin), 8, 'upstream subtracts the two addresses: bytes, not elements');
  assert.throws(() => a.add(1), /does not compile upstream/); assert.throws(() => a.sub(1), /does not compile upstream/);
  assert.ok(new BufferIterator().eq(new BufferIterator())); assert.ok(new BufferIterator().ne(begin));
  assert.throws(() => new BufferIterator([1, 2], 4), TypeError);
});

test('containers: Span, StaticArray, SortedArray, BufferView and the STL-named members of DynArray', () => {
  const {Span} = S('Containers/Span.js');
  const {StaticArray} = S('Containers/StaticArray.js');
  const {SortedArray, SortedUniqueArray} = S('Containers/SortedArray.js');
  const {BufferView} = S('Views/BufferView.js');
  const {Detail: {ArrayIterator}} = S('Detail/Containers/ArrayIterator.js');
  const allocator = EngineAllocator.Get();

  // ---- Span<T>{beginPtr, endPtr}
  const array = [10, 20, 30, 40];
  const span = new Span(new Ptr(array, 1), 2); // Span(Pointer aBegin, SizeType aCount)
  assert.deepEqual([span.Data().index, span.Size(), span.size(), span.begin().value, span.end().sub(span.begin())], [1, 2, 2, 20, 2]);
  const backwards = [];
  for (let r = span.RBegin(); r.ne(span.REnd()); r.inc()) backwards.push(r.value);
  assert.deepEqual(backwards, [30, 20]); assert.deepEqual([...span], [20, 30]);
  assert.deepEqual([new Span().Size(), new Span().IsEmpty(), new Span().Data()], [0, true, null]);
  const byPointers = new Span(new Ptr(array, 0), new Ptr(array, 4)); // Span(Pointer aBegin, Pointer aEnd)
  assert.deepEqual([byPointers.Size(), byPointers.Front(), byPointers.Back(), byPointers.Find(30).sub(byPointers.Begin())], [4, 10, 40, 2]);
  assert.ok(byPointers.Find(99).eq(byPointers.End())); assert.throws(() => byPointers.At(4), /Span::At: Position out of range/);

  // ---- StaticArray<int32_t, 4>
  const Four = StaticArray.of('int32_t', 4);
  const fixed = new Four([1, 2, 3]);
  fixed.set(0, 9);                                     // operator[]
  assert.deepEqual([fixed.get(0), fixed.Front(), fixed.Back(), fixed.Data() === fixed.m_entries, fixed.size(), fixed.begin().value, fixed.end().sub(fixed.begin())],
    [9, 9, 3, true, 3, 9, 3]);
  const reverse = [];
  for (let r = fixed.RBegin(); r.ne(fixed.REnd()); r.inc()) reverse.push(r.value);
  assert.deepEqual(reverse, [3, 2, 9]); assert.deepEqual([...fixed], [9, 2, 3]);
  // bool IsInRange(ConstReference aValue) const { return Find(aValue) != End(); }
  assert.deepEqual([fixed.IsInRange(2), fixed.IsInRange(7)], [true, false]);
  // private: IsInRange(ConstIterator aPos) is Begin() <= aPos <= End(); IsInRange(aFirst, aLast) takes min and max
  assert.deepEqual([fixed.IsInRange(fixed.Begin()), fixed.IsInRange(fixed.Begin().add(3)), fixed.IsInRange(fixed.Begin().add(4))], [true, true, false]);
  assert.deepEqual([fixed.IsInRange(fixed.Begin(), fixed.End()), fixed.IsInRange(fixed.End(), fixed.Begin()), fixed.IsInRange(fixed.Begin().add(1), fixed.Begin().add(4))],
    [true, true, false]);
  // StaticArray(InputIt aFirst, InputIt aLast)
  const source = [5, 6, 7, 8, 9];
  assert.deepEqual(new Four(new Ptr(source, 1), new Ptr(source, 3)).toArray(), [6, 7]);
  assert.deepEqual(new Four(new ArrayIterator(source, 0), new ArrayIterator(source, 4)).toArray(), [5, 6, 7, 8]);
  assert.throws(() => new Four(new Ptr(source, 0), new Ptr(source, 5)), /Iterator range cannot exceed MaxSize/);
  assert.throws(() => new Four(new Ptr(source, 0), new Ptr([1], 0)), TypeError);
  assert.throws(() => new Four([1, 2, 3, 4, 5]), /Initializer list size cannot exceed MaxSize/);
  // Assign of an empty range clears; ~StaticArray() clears
  fixed.Assign([]); assert.deepEqual([fixed.Size(), fixed.IsEmpty(), fixed.Capacity(), fixed.MaxSize()], [0, true, 4, 4]);
  const toDestroy = new Four([1, 2]); toDestroy.destroy(); assert.equal(toDestroy.Size(), 0);

  // ---- SortedArray<int32_t>
  const Sorted = SortedArray.of('int32_t'), Unique = SortedUniqueArray.of('int32_t');
  const sorted = new Sorted(allocator);
  for (const v of [3, 1, 2]) sorted.Insert(v);
  assert.deepEqual([sorted.get(0), sorted.get(1), sorted.get(2)], [1, 2, 3]); // operator[]
  sorted.set(0, 9);                                    // writing through operator[] can break the order ...
  sorted.flags |= SortedArray.Flags.NotSorted;         // ... which the flag announces: the next search sorts first
  const found = sorted.Find(2);
  assert.deepEqual([sorted.toArray(), sorted.flags, found.index, found.value], [[2, 3, 9], 0, 0, 2]);
  sorted.set(2, 0); sorted.Sort();                     // std::sort(&entries[0], &entries[size], Compare{})
  assert.deepEqual(sorted.toArray(), [0, 2, 3]);
  // an empty array has nothing to sort, with or without a buffer
  const empty = new Sorted();
  empty.flags = SortedArray.Flags.NotSorted;
  empty.Sort(); assert.deepEqual([empty.flags, empty.size, empty.capacity], [0, 0, 0]);
  empty.flags = SortedArray.Flags.NotSorted;
  assert.ok(empty.Find(1).eq(empty.end()), 'LowerBound sorts first'); assert.equal(empty.flags, 0);
  // InsertOrAssign(const T&): in a unique array an equal element is assigned, not added
  const unique = new Unique(allocator);
  const one = unique.InsertOrAssign(5), again = unique.InsertOrAssign(5), other = unique.InsertOrAssign(2);
  assert.deepEqual([one.second, again.second, other.second, other.first.index, unique.toArray()], [true, false, true, 0, [2, 5]]);
  // InsertOrAssign(const SortedArray&) is Merge(true, aOther): the number of inserted elements
  const more = new Unique(allocator);
  for (const v of [2, 3, 4, 7]) more.Insert(v);
  assert.equal(unique.InsertOrAssign(more), 3); assert.deepEqual(unique.toArray(), [2, 3, 4, 5, 7]);
  assert.equal(unique.InsertOrAssign(more), 0, 'nothing new the second time');
  // operator=(const SortedArray&): Clear() then CopyFrom(), which only works for an empty source upstream
  assert.equal(sorted.assign(empty), sorted); assert.deepEqual([sorted.size, sorted.capacity > 0], [0, true]);
  assert.equal(sorted.assign(sorted), sorted);
  assert.throws(() => sorted.assign(unique), /CopyFrom calls PushBack, which SortedArray does not declare/);
  // operator=(SortedArray&&): Clear() then MoveFrom(); the buffer the target had is not freed upstream
  const target = new Sorted(allocator);
  target.Insert(7);
  const oldBuffer = target.entries;
  const from = new Sorted(allocator);
  from.Insert(1); from.Insert(2);
  const movedBuffer = from.entries;
  assert.equal(target.moveAssign(from), target);
  assert.deepEqual([target.toArray(), target.entries === movedBuffer, from.size, from.capacity, from.entries === allocator], [[1, 2], true, 0, 0, true]);
  assert.equal(blockOf(oldBuffer).freed, false, 'upstream leaks the old buffer here');
  assert.equal(target.moveAssign(target), target); assert.deepEqual(target.toArray(), [1, 2]);

  // ---- BufferView<uint32_t> over elements 8 bytes apart
  const bytes = new Uint8Array(32);
  const view = new (BufferView.of('uint32_t'))(bytes, 32, 8);
  view.set(0, 5); view.set(3, 9);                      // view[i] = v
  assert.deepEqual([...new Uint32Array(bytes.buffer)], [5, 0, 0, 0, 0, 0, 9, 0]);
  assert.deepEqual([view.deref(), view.ptr(), view.Front(), view.Back(), view.get(3), view.Size(), view.IsEmpty()], [5, 5, 5, 9, 9, 4, false]);
  assert.ok(view.begin().eq(view.end()), 'upstream: End() is {m_data, m_elementSize}, the same as Begin()');
  assert.equal(view.begin().value, 5);
  assert.throws(() => new BufferView(bytes, 32), /class template/);

  // ---- DynArray: #pragma region STL, and the private range checks
  const dyn = new (DynArray.of('int32_t'))(allocator);
  dyn.push_back(1); dyn.push_back(2);
  assert.deepEqual([dyn.size(), dyn.toArray()], [2, [1, 2]]);
  assert.deepEqual([dyn.IsInRange(dyn.Begin()), dyn.IsInRange(dyn.End()), dyn.IsInRange(dyn.End().add(1)), dyn.IsInRange(dyn.Begin().sub(1))], [true, true, false, false]);
  assert.deepEqual([dyn.Includes(dyn.Begin(), dyn.End()), dyn.Includes(dyn.End(), dyn.Begin()), dyn.Includes(dyn.Begin(), dyn.End().add(1))], [true, true, false]);
  // Assign(InputIt, InputIt) for a single-pass iterator is std::copy(..., std::back_inserter(*this)): it appends
  dyn.Assign([7, 8][Symbol.iterator]());
  assert.deepEqual(dyn.toArray(), [1, 2, 7, 8]);
  for (const c of [sorted, target, from, unique, more, dyn]) c.destroy();
});

test('HashMap and Map: the hasher chosen from a key, move construction, copy assignment, Sort and Reserve', () => {
  const {HashMap, HashMapHash} = S('HashMap.js');
  const {Map: RedMap} = S('Map.js');
  const {FNV1a32} = S('Hashing/FNV1a.js');
  const allocator = EngineAllocator.Get();

  // a HashMap without K picks the hasher from each key: uint32_t, uint64_t, a class with a specialisation, a pointer
  const pointer = {};
  assert.equal(HashMapHash.forValue(5), HashMapHash('uint32_t')); assert.equal(HashMapHash.forValue(5)(5), 5);
  assert.equal(HashMapHash.forValue(5n), HashMapHash('uint64_t'));
  assert.equal(HashMapHash.forValue(5n)(5n), FNV1a32(Uint8Array.from([5, 0, 0, 0, 0, 0, 0, 0]), 8)); // FNV1a32(&aKey, sizeof(uint64_t))
  assert.equal(HashMapHash.forValue(new CName('a')), HashMapHash(CName));
  assert.equal(HashMapHash.forValue(pointer), HashMapHash('void*'));
  assert.throws(() => HashMapHash.forValue('text'), /Please define a HashMapHash<T> specialization/);
  assert.throws(() => HashMapHash('rest::NoHash'), /Please define a HashMapHash<T> specialization/);
  const untyped = new HashMap(allocator);
  untyped.Insert(1, 'number'); untyped.Insert(5n, 'bigint'); untyped.Insert(pointer, 'pointer'); untyped.Insert(new CName('name'), 'cname');
  assert.deepEqual([untyped.Get(1).value, untyped.Get(5n).value, untyped.Get(pointer).value, untyped.Get(new CName('name')).value, untyped.size],
    ['number', 'bigint', 'pointer', 'cname', 4]);
  assert.deepEqual([...untyped].map(e => e[1]).sort(), ['bigint', 'cname', 'number', 'pointer']); // JS only: iteration in table order
  assert.equal(untyped.Get({}), null, 'another pointer');

  // HashMap(HashMap&&): the source keeps nothing
  const Ints = HashMap.of('uint32_t', 'int32_t');
  const source = new Ints(allocator);
  for (let i = 0; i < 6; i++) source.Insert(i, i * 10);
  assert.deepEqual([source.size, source.capacity], [6, 6], 'grown 0 -> 4 -> 6');
  const nodes = source.nodeList.nodes;
  const moved = Ints.movedFrom(source);
  assert.deepEqual([source.size, source.capacity, source.indexTable, source.nodeList.nodes, source.nodeList.nextIdx], [0, 0, null, null, HashMap.INVALID_INDEX]);
  assert.deepEqual([moved.size, moved.capacity, moved.nodeList.nodes === nodes, moved.allocator === allocator, moved.Get(4).value], [6, 6, true, true, 40]);
  assert.equal(source.Get(4), null);

  // operator=(const HashMap&): Clear(), then Reserve(aOther.capacity) and one Insert per node
  const target = new Ints(allocator);
  target.Insert(99, 1);
  assert.equal(target.assign(moved), target);
  assert.deepEqual([target.size, target.capacity, target.Get(99), target.Get(3).value], [6, 6, null, 30]);
  assert.deepEqual([...target].map(e => e[0]).sort(), [0, 1, 2, 3, 4, 5]);
  target.Get(3).value = -1; assert.equal(moved.Get(3).value, 30, 'the copy has its own nodes');
  assert.equal(target.assign(target), target); assert.equal(target.size, 6);
  // removing reuses the node through the free list (GetNextAvailNode's other branch)
  assert.equal(target.Remove(2), true); assert.equal(target.Remove(2), false);
  const freed = target.nodeList.nextIdx;
  assert.equal(target.Insert(77, 7).second, true); assert.equal(target.nodeList.nodes[freed].key, 77); assert.equal(target.size, 6);
  for (const m of [untyped, moved, target]) m.destroy();

  // ---- Map<int32_t, int32_t>
  const IntMap = RedMap.of('int32_t', 'int32_t');
  const map = new IntMap(allocator);
  map.Reserve(4);                                      // keys.Reserve(aCount); values.Reserve(aCount);
  assert.deepEqual([map.GetCapactiy(), map.keys.Capacity(), map.values.Capacity(), map.GetSize()], [4, 4, 4, 0]); // (sic) upstream spelling
  for (const [k, v] of [[3, 30], [1, 10], [2, 20]]) map.Insert(k, v);
  assert.deepEqual([...map], [[1, 10], [2, 20], [3, 30]]);
  map.keys.set(0, 9);                                  // break the order: 9, 2, 3
  map.flags |= RedMap.Flags.NotSorted;
  assert.equal(map.Get(2).value, 20, 'LowerBound sorts first');
  assert.deepEqual([[...map], map.flags], [[[2, 20], [3, 30], [9, 10]], 0], 'the insertion sort moves keys and values together');
  map.keys.set(2, 1); map.Sort();
  assert.deepEqual([...map], [[1, 10], [2, 20], [3, 30]]);
  map.Clear(); map.Sort(); assert.equal(map.GetSize(), 0);
  map.keys.destroy(); map.values.destroy();
});

test('strings and ids: CString, StringView, CNamePool, NodeRef, ResourcePath, TweakDBID, ItemID, NativeArray', () => {
  const {HashMapHash} = S('HashMap.js');
  const {StringView} = S('StringView.js');
  const {CNamePool, $js: {localPoolSize}} = S('CNamePool.js');
  const {NodeRef} = S('NodeRef.js');
  const {ResourcePath} = S('ResourcePath.js');
  const {TweakDBID, ItemID, NativeArray, gamedataLocKeyWrapper} = S('NativeTypes.js');
  const {FNV1a64} = S('Hashing/FNV1a.js');

  // ---- CString: begin() / end() and HashMapHash<CString> (hash = char + 31 * hash, chars sign-extended)
  const text = new CString('abc');
  assert.deepEqual([text.begin().value, text.end().sub(text.begin()), [...text], String(text)], [97, 3, [97, 98, 99], 'abc']);
  assert.equal(HashMapHash(CString)(text), 99 + 31 * (98 + 31 * 97)); assert.equal(HashMapHash(CString)(new CString()), 0);
  assert.equal(HashMapHash('CString'), HashMapHash(CString));
  const high = new CString(Int8Array.from([-1])); // one char 0xFF: static_cast<uint32_t>(char(-1)) is 0xFFFFFFFF
  assert.equal(HashMapHash(CString)(high), 0xFFFFFFFF);
  const long = new CString('a string that does not fit the inline buffer');
  assert.equal(long.IsInline(), false); assert.equal(long.end().sub(long.begin()), 44); assert.equal(long.begin().array, long.text.str.ptr);

  // ---- StringView
  const view = new StringView('héllo'.normalize()); // 6 chars of UTF-8
  const sameView = view.clone();
  assert.notEqual(sameView, view); assert.ok(sameView.eq(view)); assert.equal(sameView.ptr, view.ptr, 'a view is copied, its chars are not');
  assert.deepEqual([view.Length(), view.get(0), view.get(1), view.get(2), view.begin().value, view.end().sub(view.begin()), [...view].length], [6, 104, -61, -87, 104, 6, 6]);
  assert.equal(String(view), view.Data()); assert.equal(String(new StringView()), '');

  // ---- CNamePool::Add(const CString&), Add(const CName&, const char*), Add(const CName&, const CString&)
  const size = localPoolSize();
  const added = CNamePool.Add(new CString('rest-test-cstring'));
  assert.ok(added.eq(new CName('rest-test-cstring'))); assert.equal(CNamePool.Get(added), 'rest-test-cstring');
  const pair = new CName('rest-test-pair');
  assert.equal(CNamePool.Get(pair), '', 'not in the pool yet');
  assert.equal(CNamePool.Add(pair, 'rest-test-pair'), undefined, 'a void function');
  assert.equal(CNamePool.Get(pair), 'rest-test-pair');
  const pair2 = new CName('rest-test-pair-2');
  assert.equal(CNamePool.Add(pair2, new CString('rest-test-pair-2')), undefined); assert.equal(CNamePool.Get(pair2), 'rest-test-pair-2');
  CNamePool.Add(pair2, 'another text'); assert.equal(CNamePool.Get(pair2), 'rest-test-pair-2', 'a known name keeps its text');
  assert.equal(localPoolSize() - size, 3);

  // ---- NodeRef
  const node = new NodeRef('$/world/node');
  const nodeCopy = node.clone();
  assert.notEqual(nodeCopy, node); assert.ok(nodeCopy.eq(node));
  assert.equal(node.toUint64(), node.hash);                         // operator uint64_t
  assert.equal(node.call(nodeCopy), node.hash);                     // size_t operator()(const NodeRef&): the hasher of std::unordered_map
  const assigned = new NodeRef();
  assert.equal(assigned.assign('$/world/node'), assigned); assert.ok(assigned.eq(node)); // operator=(const char*)
  assert.equal(assigned.assign(5n).hash, 5n);                       // operator=(uint64_t)
  assert.ok(assigned.assign(node).eq(node));                        // operator=(const NodeRef&)
  assert.equal(HashMapHash(NodeRef)(new NodeRef(0x100000002n)), 3); // static_cast<uint32_t>(aKey) ^ ((aKey >> 32) & 0xFFFFFFFF)
  assert.equal(HashMapHash('NodeRef'), HashMapHash(NodeRef));
  assert.equal(NodeRef.GlobalRoot, FNV1a64('$')); assert.equal(NodeRef.RelativeRoot, FNV1a64('~'));

  // ---- ResourcePath
  const resource = new ResourcePath('base\\characters\\x.ent');
  assert.equal(resource.call(resource), resource.hash);             // size_t operator()(const ResourcePath&)
  assert.deepEqual([resource.ne(resource), resource.ne(new ResourcePath(1n)), resource.ne(resource.hash), resource.ne('base/characters/X.ent')], [false, true, false, false]);
  assert.equal(HashMapHash(ResourcePath)(new ResourcePath(0x300000001n)), 2);
  assert.equal(HashMapHash('ResourcePath'), HashMapHash(ResourcePath));

  // ---- TweakDBID: `name` is the struct member of the union; operator uint64_t; a std::string_view argument
  const id = new TweakDBID('Items.Foo');
  const sameId = new TweakDBID();
  sameId.name = id.name;                                            // the struct is copied member by member
  assert.equal(sameId.value, id.value); assert.equal(id.toUint64(), id.value);
  id.SetTDBOffset(0x123456);
  const withOffset = new TweakDBID();
  withOffset.name = id.name;
  assert.deepEqual([withOffset.value === id.value, withOffset.ToTDBOffset(), withOffset.name.tdbOffsetBE.length, [...Array(3).keys()].map(i => withOffset.name.tdbOffsetBE[i])],
    [true, 0x123456, 3, [0x12, 0x34, 0x56]]);
  const plain = new TweakDBID('Items.Foo').value;
  assert.equal(new TweakDBID(new TweakDBID('Items.'), Int8Array.from([70, 111, 111])).value, plain, 'chars as a string_view');
  assert.equal(TweakDBID.fromView(Uint8Array.from([70, 111, 111])).value, new TweakDBID('Foo').value, 'bytes as a string_view');
  assert.equal(TweakDBID.fromView({Data: () => 'Foobar', Length: () => 3}).value, new TweakDBID('Foo').value, 'data() and size()');
  assert.throws(() => TweakDBID.fromView(5), /std::string_view/);
  assert.equal(new TweakDBID('Items.Foobar', 9).value, plain, 'TweakDBID(const char* aName, size_t aLength)');

  // ---- ItemID / gamedataLocKeyWrapper: implicit copies
  const item = new ItemID({tdbid: new TweakDBID('Items.Foo'), rngSeed: 5});
  const itemCopy = item.clone();
  itemCopy.rngSeed = 6; itemCopy.tdbid.value = 1n;
  assert.deepEqual([item.rngSeed, item.tdbid.value === plain, item.toBool(), itemCopy.IsValid()], [5, true, true, false]);
  const key = new gamedataLocKeyWrapper('LocKey#1');
  const keyCopy = key.clone();
  keyCopy.primaryKey = 1n;
  assert.equal(key.primaryKey, FNV1a64('LocKey#1')); assert.notEqual(keyCopy, key);

  // ---- template<typename T, uint32_t MAX_LEN> using NativeArray = std::array<T, MAX_LEN>;
  assert.ok(NativeArray('float', 3) instanceof Float32Array); assert.ok(NativeArray('uint64_t', 2) instanceof BigUint64Array);
  assert.deepEqual([...NativeArray('int16_t', 3)], [0, 0, 0]);
  const names = NativeArray(CName, 2);
  assert.ok(names[0] instanceof CName && names[1] instanceof CName && names[0] !== names[1]); assert.ok(names[0].IsNone());
  assert.ok(NativeArray('CName', 2)[1] instanceof CName);
});

test('smart pointers and locks: UniquePtr, SharedPtr, WeakPtr, RefCnt, SpinLock, SharedSpinLock', () => {
  const {UniquePtr, MakeUnique} = S('Memory/UniquePtr.js');
  const {SharedPtr, WeakPtr, MakeShared, RefCnt} = S('Memory/SharedPtr.js');
  const {SpinLock} = S('SpinLock.js');
  const {SharedSpinLock} = S('SharedSpinLock.js');
  class Thing {
    static AllocatorType = EngineAllocator;
    constructor(v) { this.v = v; this.destroyed = false; }
    destroy() { this.destroyed = true; }
  }

  // UniquePtr& operator=(UniquePtr&& aRhs) { UniquePtr(std::move(aRhs)).Swap(*this); }: the old instance is deleted
  const a = MakeUnique(Thing, 1), b = MakeUnique(Thing, 2);
  const first = a.GetPtr(), second = b.GetPtr();
  assert.equal(a.moveAssign(b), a);
  assert.deepEqual([first.destroyed, second.destroyed, a.toPtr() === second, b.toPtr(), b.toBool()], [true, false, true, null, false]);
  assert.deepEqual([a.ne(b), a.ne(a), a.ne(second), a.ne(null), b.ne(null)], [true, false, false, true, false]); // through operator T*()
  a.destroy(); assert.equal(second.destroyed, true);
  assert.throws(() => new UniquePtr({}).destroy(), /only supports types that define the allocator type/);

  // WeakPtr: copy, move, move assignment and Reset keep the weak count right
  const shared = MakeShared(Thing, 3);
  const count = shared.refCount;
  const weak = new WeakPtr(shared);
  const weakCopy = weak.clone();
  assert.deepEqual([count.strongRefs, count.weakRefs], [1, 3]);
  const weakMoved = WeakPtr.movedFrom(weakCopy);       // WeakPtr(WeakPtr&&): no count changes
  assert.deepEqual([count.weakRefs, weakCopy.refCount, weakCopy.instance, weakMoved.refCount === count], [3, null, null, true]);
  const weakTarget = new WeakPtr();
  assert.equal(weakTarget.moveAssign(weakMoved), weakTarget);
  assert.deepEqual([count.weakRefs, weakMoved.refCount, weakTarget.refCount === count, weakTarget.Expired()], [3, null, true, false]);
  weakTarget.Reset();                                  // WeakPtr().Swap(*this): one weak reference less
  assert.deepEqual([count.weakRefs, weakTarget.refCount, weakTarget.Expired(), weakTarget.toBool()], [2, null, true, false]);
  assert.equal(weak.assign(weak.clone()), weak); assert.equal(count.weakRefs, 3, 'the temporary copy is still alive');
  // SharedPtr from a WeakPtr: Lock()
  const locked = weak.Lock();
  assert.deepEqual([locked.GetPtr() === shared.GetPtr(), count.strongRefs], [true, 2]);
  locked.destroy(); assert.equal(count.strongRefs, 1);
  shared.destroy();
  assert.deepEqual([shared.instance, weak.Expired(), weak.Lock().GetPtr()], [null, true, null], 'the object is gone, the weak pointer knows');

  // RefCnt::IncRefIfNotZero: the compare-exchange loop; a pointer without a count cannot be locked
  const refs = new RefCnt();
  assert.deepEqual([refs.IncRefIfNotZero(), refs.strongRefs], [true, 2]);
  refs.strongRefs = 0;
  assert.deepEqual([refs.IncRefIfNotZero(), refs.strongRefs], [false, 0]);
  assert.equal(new WeakPtr().IncRefIfNotZero(), false); assert.equal(new WeakPtr().Lock().GetPtr(), null);
  // ~SharedPtr() of a type without AllocatorType does not compile upstream
  assert.throws(() => new SharedPtr({}).destroy(), /only supports types that define the allocator type/);

  // SpinLock / SharedSpinLock: lock() / try_lock() / unlock() are the names std::lock_guard needs
  const lock = new SpinLock();
  lock.lock();
  assert.deepEqual([lock.state, lock.try_lock()], [1, false]);
  assert.throws(() => lock.lock(), /already held/); // upstream spins until another thread unlocks
  lock.unlock(); assert.deepEqual([lock.state, lock.try_lock()], [0, true]);
  const rw = new SharedSpinLock();
  assert.deepEqual([rw.try_lock(), rw.state, rw.try_lock(), rw.try_lock_shared()], [true, -1, false, false]);
  assert.throws(() => rw.lock(), /already held/); assert.throws(() => rw.lock_shared(), /held exclusively/);
  rw.unlock();
  rw.lock_shared(); rw.lock_shared();
  assert.deepEqual([rw.state, rw.try_lock()], [2, false], 'two readers keep a writer out');
  rw.unlock_shared(); rw.unlock_shared(); assert.deepEqual([rw.state, rw.try_lock()], [0, true]);
});

test('RTTITypes: what CClass, TTypedClass, CEnum, CBitfield and the script reference type pass to the game', () => {
  const {CClass, TTypedClass, CEnum, CBitfield, CRTTIScriptReferenceType} = S('RTTITypes.js');
  const {rtti: {ERTTIType}} = S('RTTI/ERTTIType.js');
  const {CNamePool} = S('CNamePool.js');

  class Data {
    constructor() { this.a = 0; this.destroyed = false; }
    destroy() { this.destroyed = true; }
  }
  L.struct(Data, 'rest::Data', {fields: {a: 'uint32_t', pad: 'uint8_t[0x1C]'}});
  const cls = new (TTypedClass.of(Data))('restData');
  const stream = {}, instance = new Data(), other = new Data(), out = new CString(), props = new (DynArray.of('CProperty*'))(), name = new CName('a');
  const property = {};

  // [hash name, the SDK call, the arguments the game must see, what the game returns (undefined for a void function)]
  const forwarded = [
    ['CClass_Unserialize', () => cls.Unserialize(stream, instance, 3n), [cls, stream, instance, 3n], true],
    ['CClass_ToString', () => cls.ToString(instance, out), [cls, instance, out], true],
    ['CClass_sub_80', () => cls.sub_80(1n, instance), [cls, 1n, instance], true],
    ['CClass_sub_88', () => cls.sub_88(2n, instance), [cls, 2n, instance], false],
    ['CClass_sub_90', () => cls.sub_90(1n, instance, out, 4n), [cls, 1n, instance, out, 4n], true],
    ['CClass_sub_98', () => cls.sub_98(1n, instance, out, 4n, true), [cls, 1n, instance, out, 4n, true], true],
    ['CClass_sub_A0', () => cls.sub_A0(1n, out, false), [cls, 1n, out, false], true],
    ['CClass_sub_B0', () => cls.sub_B0(1n, 2n), [cls, 1n, 2n], undefined],
    ['CClass_sub_C0', () => cls.sub_C0(), [cls], undefined],
    ['CClass_GetMaxAlignment', () => cls.GetMaxAlignment(), [cls], 16],
    ['CClass_sub_D0', () => cls.sub_D0(), [cls], true],
    ['CClass_CreateInstance', () => cls.CreateInstance(), [cls, 0x20, false], instance],   // func(this, GetSize(), aZeroMemory)
    ['CClass_GetProperty', () => cls.GetProperty(name), [cls, name], property],
    ['CClass_GetProperties', () => cls.GetProperties(props), [cls, props], undefined],
    ['CClass_ClearScriptedData', () => cls.ClearScriptedData(), [cls], undefined],
    ['TTypedClass_IsEqual', () => cls.IsEqual(instance, other, 7), [cls, instance, other, 7], true],
  ];
  for (const [hash, call] of forwarded) needsEngine(call, hash);
  for (const [hash, call, args, result] of forwarded) {
    fake(hash, () => result === undefined ? 'ignored' : result);
    assert.strictEqual(call(), result, hash + ': the result');
    called(hash, args);
  }
  assert.equal(cls.GetSize(), 0x20, 'sizeof(T)');
  // the deprecated names forward: AllocInstance -> CreateInstance, InitCls -> ConstructCls, DestroyCls -> DestructCls
  assert.equal(cls.AllocInstance(true), instance); called('CClass_CreateInstance', [cls, 0x20, true]);
  assert.equal(cls.IsEqual(instance, other), true); called('TTypedClass_IsEqual', [cls, instance, other, 0]); // uint32_t a3 = 0
  const memory = new Ref();
  cls.InitCls(memory);                                  // new (aMemory) T()
  assert.ok(memory.value instanceof Data);
  const made = memory.value;
  cls.DestroyCls(memory);                               // static_cast<T*>(aMemory)->~T()
  assert.equal(made.destroyed, true);
  // CClass::Flags is copied with the class: the constructor argument stays the caller's
  const flags = new CClass.Flags({isNative: 1, isSavable: 1});
  const flagsCopy = flags.clone();
  flagsCopy.isNative = 0;
  assert.deepEqual([flags.isNative, flagsCopy.isNative, flagsCopy.isSavable, flagsCopy.isAbstract], [1, 0, 1, 0]);
  assert.deepEqual([cls.flags.isNative, cls.flags.isAbstract], [1, 0], 'TTypedClass defaults to {.isNative = true}');
  assert.throws(() => new TTypedClass('x'), /class template/); assert.throws(() => TTypedClass.of('uint32_t'), /T must be a struct or class/);

  // TTypedClass<T>::Assign for a type with a copy constructor and no copy assignment: destroy, then copy-construct in place
  class OnlyCopy {
    constructor(v = 0) { this.v = v; this.destroyed = false; this.copyOf = null; }
    clone() { const c = new OnlyCopy(this.v); c.copyOf = this; return c; }
    destroy() { this.destroyed = true; }
  }
  L.struct(OnlyCopy, 'rest::OnlyCopy', {fields: {v: 'uint32_t'}});
  const onlyCopy = new (TTypedClass.of(OnlyCopy))('restOnlyCopy');
  const slot = new Ref(new OnlyCopy(1)), right = new OnlyCopy(2);
  const left = slot.value;
  onlyCopy.Assign(slot, right);
  assert.deepEqual([left.destroyed, slot.value !== right, slot.value.v, slot.value.copyOf === right, right.destroyed], [true, true, 2, true, false]);
  // with operator= the left object is assigned in place
  class WithAssign {
    constructor(v = 0) { this.v = v; }
    assign(o) { this.v = o.v; return this; }
    clone() { return new WithAssign(this.v); }
  }
  L.struct(WithAssign, 'rest::WithAssign', {fields: {v: 'uint32_t'}});
  const target = new WithAssign(1);
  new (TTypedClass.of(WithAssign))('restWithAssign').Assign(target, new WithAssign(8));
  assert.equal(target.v, 8);

  // ---- CEnum
  const enum1 = new CEnum('restEnum8', 1), enum2 = new CEnum('restEnum16', 2), enum4 = new CEnum(CNamePool.Add('restEnum32'), 4), enum8 = new CEnum('restEnum64', 8);
  assert.deepEqual([enum4.GetType(), enum4.GetSize(), enum4.GetAlignment(), enum4.GetName().eq('restEnum32')], [ERTTIType.Enum, 4, 1, true]);
  assert.ok(enum4.GetComputedName().eq(enum4.computedName)); assert.notEqual(enum4.GetComputedName(), enum4.computedName, 'returned by value');
  assert.equal(enum4.GetComputedName().ToString(), 'script_ref:restEnum32', 'rtti::IType::GetComputedName() at construction');
  assert.equal(enum1.GetComputedName().ToString(), 'script_ref:', 'a name that is not in the name pool has no text to append');
  const untouched = new Ref(5);
  enum4.Construct(untouched); enum4.Destruct(untouched); assert.equal(untouched.value, 5, 'both do nothing');
  // IsEqual / Assign read the value through a pointer of the enum's width, signed
  const bytes = new Uint8Array(32);
  const at = offset => B.ptr(bytes, 'uint8_t', offset);
  bytes.set([0xFF, 0x7F], 0); bytes.set([0xFF, 0x80], 8);
  assert.deepEqual([enum1.IsEqual(at(0), at(8)), enum2.IsEqual(at(0), at(8)), enum4.IsEqual(at(0), at(8)), enum8.IsEqual(at(0), at(8))], [true, false, false, false]);
  enum1.Assign(at(16), at(8)); assert.deepEqual([...bytes.subarray(16, 18)], [0xFF, 0]);
  enum2.Assign(at(16), at(8)); assert.deepEqual([...bytes.subarray(16, 19)], [0xFF, 0x80, 0]);
  bytes.set([1, 2, 3, 4, 5, 6, 7, 8], 24);
  enum4.Assign(at(16), at(24)); assert.deepEqual([...bytes.subarray(16, 24)], [1, 2, 3, 4, 0, 0, 0, 0]);
  enum8.Assign(at(16), at(24)); assert.deepEqual([...bytes.subarray(16, 24)], [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(enum8.IsEqual(at(16), at(24)), true);
  // a value in a variable is a slot
  const lhs = new Ref(0), rhs = new Ref(-3);
  enum4.Assign(lhs, rhs); assert.equal(lhs.value, -3); assert.equal(enum4.IsEqual(lhs, rhs), true);
  const wide = new Ref(0n);
  enum8.Assign(wide, new Ref(-1n)); assert.equal(wide.value, -1n);
  // a size the switch does not know: nothing is assigned, nothing is equal
  const odd = new CEnum('restEnum24', 3);
  odd.Assign(lhs, new Ref(9)); assert.equal(lhs.value, -3); assert.equal(odd.IsEqual(lhs, lhs), false);
  const enumFlags = new CEnum.Flags({isScripted: 1});
  assert.deepEqual([enumFlags.clone().isScripted, enumFlags.clone() !== enumFlags, new CEnum('restScripted', 1, enumFlags).flags.isScripted], [1, true, 1]);

  // ---- CBitfield: the same, unsigned
  const bits1 = new CBitfield('restBits8', 1), bits2 = new CBitfield('restBits16', 2), bits4 = new CBitfield(CNamePool.Add('restBits32'), 4), bits8 = new CBitfield('restBits64', 8);
  assert.deepEqual([bits4.GetType(), bits4.GetSize(), bits4.GetAlignment(), bits4.GetName().eq('restBits32')], [ERTTIType.BitField, 4, 1, true]);
  assert.ok(bits4.GetComputedName().eq(bits4.computedName)); assert.equal(bits4.GetComputedName().ToString(), 'script_ref:restBits32');
  bits4.Construct(untouched); bits4.Destruct(untouched); assert.equal(untouched.value, 5);
  assert.deepEqual([bits4.validBits, bits4.bitNames.length, bits4.bitNames.every(n => n.IsNone())], [0n, 64, true]);
  bytes.fill(0); bytes.set([0xFF, 0x7F], 0); bytes.set([0xFF, 0x80], 8);
  assert.deepEqual([bits1.IsEqual(at(0), at(8)), bits2.IsEqual(at(0), at(8)), bits4.IsEqual(at(0), at(8)), bits8.IsEqual(at(0), at(8))], [true, false, false, false]);
  bits1.Assign(at(16), at(8)); assert.deepEqual([...bytes.subarray(16, 18)], [0xFF, 0]);
  bits2.Assign(at(16), at(8)); assert.deepEqual([...bytes.subarray(16, 19)], [0xFF, 0x80, 0]);
  bytes.set([1, 2, 3, 4, 5, 6, 7, 0x88], 24);
  bits4.Assign(at(16), at(24)); assert.deepEqual([...bytes.subarray(16, 24)], [1, 2, 3, 4, 0, 0, 0, 0]);
  bits8.Assign(at(16), at(24)); assert.deepEqual([...bytes.subarray(16, 24)], [1, 2, 3, 4, 5, 6, 7, 0x88]);
  assert.deepEqual([bits8.IsEqual(at(16), at(24)), bits4.IsEqual(at(16), at(24))], [true, true]);
  const unsigned = new Ref(0);
  bits1.Assign(unsigned, new Ref(-1)); assert.equal(unsigned.value, 0xFF, 'uint8_t');
  bits2.Assign(unsigned, new Ref(-1)); assert.equal(unsigned.value, 0xFFFF);
  bits4.Assign(unsigned, new Ref(-1)); assert.equal(unsigned.value, 0xFFFFFFFF);
  const unsigned64 = new Ref(0n);
  bits8.Assign(unsigned64, new Ref(-1n)); assert.equal(unsigned64.value, 0xFFFFFFFFFFFFFFFFn);
  const oddBits = new CBitfield('restBits24', 3);
  oddBits.Assign(unsigned, new Ref(1)); assert.equal(unsigned.value, 0xFFFFFFFF); assert.equal(oddBits.IsEqual(unsigned, unsigned), false);
  const bitFlags = new CBitfield.Flags({isScripted: 1});
  assert.deepEqual([bitFlags.clone().isScripted, bitFlags.clone() !== bitFlags], [1, true]);

  // serialisation and text conversion of both are the game's
  const serialised = [
    ['CEnum_Unserialize', () => enum4.Unserialize(stream, lhs, 1n), [enum4, stream, lhs, 1n]],
    ['CEnum_ToString', () => enum4.ToString(lhs, out), [enum4, lhs, out]],
    ['CEnum_FromString', () => enum4.FromString(lhs, out), [enum4, lhs, out]],
    ['CBitfield_Unserialize', () => bits4.Unserialize(stream, unsigned, 2n), [bits4, stream, unsigned, 2n]],
    ['CBitfield_ToString', () => bits4.ToString(unsigned, out), [bits4, unsigned, out]],
    ['CBitfield_FromString', () => bits4.FromString(unsigned, out), [bits4, unsigned, out]],
  ];
  for (const [hash, call] of serialised) needsEngine(call, hash);
  for (const [hash, call, args] of serialised) {
    fake(hash, () => true);
    assert.strictEqual(call(), true, hash);
    called(hash, args);
  }

  // ---- CRTTIScriptReferenceType: constructed and filled by the game
  const blockMemory = new MemoryBlock(0x28, 8);
  const refType = new CRTTIScriptReferenceType();
  needsEngine(() => CRTTIScriptReferenceType.New(blockMemory), 'CRTTIScriptReferenceType_ctor');
  needsEngine(() => refType.Set(enum4, lhs), 'CRTTIScriptReferenceType_Set');
  fake('CRTTIScriptReferenceType_ctor', (aMemory, aUnknownArg) => { aMemory.value = refType; });
  fake('CRTTIScriptReferenceType_Set');
  assert.equal(CRTTIScriptReferenceType.New(blockMemory), refType, '(CRTTIScriptReferenceType*)aMemory');
  called('CRTTIScriptReferenceType_ctor', [blockMemory, null]); // void* aUnknownArg = nullptr
  const unknown = {};
  CRTTIScriptReferenceType.New(blockMemory, unknown); called('CRTTIScriptReferenceType_ctor', [blockMemory, unknown]);
  assert.equal(refType.Set(enum4, lhs), undefined); called('CRTTIScriptReferenceType_Set', [refType, enum4, lhs]);
  assert.deepEqual([refType.innerType, refType.unk18, refType.name.IsNone()], [null, 0n, true]);
  props.destroy();
});

test('Variant: Set / Get, ToVariant / FromVariant, copy and move assignment over a type system of the test', () => {
  const {Variant, ToVariant, FromVariant} = S('NativeTypes.js');
  const {TTypedClass, CEnum} = S('RTTITypes.js');
  const {Vector4} = S('Scripting/Natives/Vector4.js');

  // The game's type system, reduced to three types. `Int32` is played by a 4-byte CEnum: a signed value that is
  // assigned and compared as the fundamental type is.
  class Big {
    constructor() { this.a = 0; this.destroyed = false; }
    destroy() { this.destroyed = true; }
    clone() { const c = new Big(); c.a = this.a; return c; }
  }
  L.struct(Big, 'rest::Big', {fields: {a: 'uint32_t', pad: 'uint8_t[0x3C]'}});
  const int32 = new CEnum('Int32', 4);
  const vector4 = new (TTypedClass.of(Vector4))('Vector4'); vector4.alignment = 4;
  const big = new (TTypedClass.of(Big))('restBig'); big.alignment = 8;
  const types = new Map([int32, vector4, big].map(t => [t.GetName().hash, t]));

  needsEngine(() => new Variant().Set(1, 'int32_t'), 'CRTTISystem_Get'); // CRTTISystem::Get()->GetType(GetTypeName<T>())
  needsEngine(() => new Variant(new CName('Int32')), 'CRTTISystem_Get');
  rttiOfTheTest.GetType = aName => types.get(aName.hash) || null;
  engine.implement(AddressHashes.CRTTISystem_Get, () => rttiOfTheTest, 'CRTTISystem_Get', NOTE);

  // template<typename T> bool Set(const T& acValue) / std::optional<T> Get() const
  const v = new Variant();
  assert.equal(v.Set(-42, 'int32_t'), true);
  assert.deepEqual([v.IsEmpty(), v.IsInlined(), v.GetType() === int32], [false, true, true]);
  assert.equal(new DataView(v.inlined.buffer).getInt32(0, true), -42, 'the value lives in the inline buffer');
  assert.equal(v.Get('int32_t'), -42);
  assert.equal(v.Get('float'), null, 'std::nullopt: the type name differs');
  assert.equal(FromVariant('int32_t', v), -42); assert.equal(FromVariant('uint32_t', v), null);
  assert.equal(new Variant().Get('int32_t'), null, 'an empty variant has no type');
  assert.throws(() => v.Set(1), /a scalar needs its C\+\+ type/);
  // a type the type system does not know: Init(nullptr) frees the variant and fails
  assert.equal(v.Set(1.5, 'float'), false); assert.equal(v.IsEmpty(), true);

  // Variant(CName aTypeName) / Variant(CName aTypeName, const void* aData)
  const byName = new Variant(new CName('Int32'));
  assert.deepEqual([byName.IsEmpty(), byName.GetType() === int32, byName.Get('int32_t')], [false, true, 0]);
  assert.equal(new Variant(new CName('Int32'), new Ref(5)).Get('int32_t'), 5);
  assert.equal(new Variant(new CName('restNoSuchType')).IsEmpty(), true);
  assert.throws(() => new Variant(5), /must be an rtti::IType, a CName or a Variant/);

  // template<typename T> Variant ToVariant(const T& acValue) { return {acValue}; }
  const vector = ToVariant(new Vector4(1, 2, 3, 4));
  assert.deepEqual([vector.GetType() === vector4, vector.IsInlined()], [true, true]);
  const got = vector.Get(Vector4);
  assert.ok(got instanceof Vector4); assert.deepEqual([got.X, got.Y, got.Z, got.W], [1, 2, 3, 4]);
  assert.equal(ToVariant(7, 'int32_t').Get('int32_t'), 7);
  assert.throws(() => ToVariant({}), /Type is currently unsupported/);

  // operator=(const Variant&): Fill(aRhs.GetType(), aRhs.GetDataPtr()), a copy of the value
  const copy = new Variant();
  assert.equal(copy.assign(vector), copy);
  assert.equal(copy.GetType(), vector4); assert.equal(copy.Get(Vector4).Z, 3);
  new DataView(copy.inlined.buffer).setFloat32(0, 9, true);
  assert.deepEqual([copy.Get(Vector4).X, vector.Get(Vector4).X], [9, 1]);
  const cloned = copy.clone();                          // Variant(const Variant&)
  assert.notEqual(cloned, copy); assert.equal(cloned.Get(Vector4).X, 9);

  // Init() over a variant that holds another type: the old value is destructed and, when not inline, freed
  const holder = new Variant(big);
  assert.deepEqual([holder.IsInlined(), Variant.CanBeInlined(big), Variant.CanBeInlined(vector4), Variant.CanBeInlined(int32)], [false, false, true, true]);
  const block = holder.instance, held = holder.instance.value;
  assert.ok(block instanceof MemoryBlock && held instanceof Big); assert.deepEqual([block.size, block.alignment, block.freed], [0x40, 8, false]);
  assert.equal(holder.Init(big), true, 'the same type: nothing changes'); assert.equal(holder.instance, block);
  assert.equal(holder.Set(3, 'int32_t'), true);
  assert.deepEqual([held.destroyed, block.freed, holder.IsInlined(), holder.Get('int32_t')], [true, true, true, 3]);
  // and Init(nullptr) on a non-inline value frees it too
  const second = new Variant(big);
  const secondBlock = second.instance;
  assert.equal(second.Init(null), false); assert.deepEqual([second.IsEmpty(), second.instance, secondBlock.freed, secondBlock.value.destroyed], [true, null, true, true]);
  assert.equal(new Variant().Fill(int32, null), false, 'no data: the variant is initialised and Fill reports false');

  // operator=(Variant&&): type and bytes move over, the source is left empty
  const target = new Variant();
  assert.equal(target.moveAssign(vector), target);
  assert.deepEqual([vector.IsEmpty(), vector.type, [...vector.inlined].every(b => b === 0)], [true, null, true]);
  assert.deepEqual([target.GetType() === vector4, target.Get(Vector4).W], [true, 4]);
  for (const x of [byName, copy, cloned, holder, target]) x.destroy();
  assert.equal(target.IsEmpty(), true);
});

test('Memory allocators: Alloc<T>(), the pure virtuals of IAllocator, sub_28 and the out-of-memory call', () => {
  const {Memory: {IAllocator, AllocationResult, Allocator}} = S('Memory/Allocators.js');
  const {Memory: {PoolDefault, TPoolInfo}} = S('Memory/Pools.js');
  const allocator = DefaultAllocator.Get(), pool = PoolDefault.Get();

  // template<typename T> T* Alloc() const { return static_cast<T*>(Alloc(sizeof(T)).memory); }
  const memory = allocator.Alloc('uint64_t');
  assert.ok(memory instanceof MemoryBlock); assert.deepEqual([memory.size, memory.freed], [8, false]);
  assert.equal(allocator.Alloc(CString).size, 0x20);
  // void Free(void* aMemory) wraps the pointer in an AllocationResult
  allocator.Free(memory); assert.equal(memory.freed, true);

  // IAllocator is abstract
  assert.throws(() => new IAllocator().Alloc(8), e => e instanceof L.LayoutError && /Memory::IAllocator::Alloc is a pure virtual function/.test(e.message));
  assert.throws(() => new IAllocator().Alloc('uint64_t'), /pure virtual/);
  assert.throws(() => new IAllocator().Free(new AllocationResult()), /Memory::IAllocator::Free is a pure virtual function/);
  assert.throws(() => new IAllocator().Free(memory), /pure virtual/);
  assert.throws(() => new IAllocator().AllocAligned(8, 8), /engine virtual function \(vtable \+0x8\)/);
  // template<typename T> struct Allocator : IAllocator needs a pool: static_assert(std::is_base_of_v<TPoolInfo<T>, T>)
  assert.throws(() => Allocator(class NotAPool {}), /An allocator must inherit from 'TPoolInfo'/);
  assert.equal(Allocator(PoolDefault), Object.getPrototypeOf(DefaultAllocator), 'struct DefaultAllocator : Allocator<PoolDefault> {}');
  assert.equal(Allocator(PoolDefault).PoolType, PoolDefault); assert.ok(PoolDefault.prototype instanceof TPoolInfo);
  assert.equal(allocator.GetHandle(), pool.handle);
  // every Allocator<T> is one vtable pointer
  assert.deepEqual([L.sizeOf('Memory::Allocator<Memory::PoolDefault>'), L.sizeOf(DefaultAllocator), L.sizeOf(IAllocator), L.sizeOf(AllocationResult)], [8, 8, 8, 0x10]);

  // sub_28 and OOM are the game's; OOM is private upstream and runs when an allocation comes back without memory
  needsEngine(() => allocator.sub_28(memory), 'Memory_Vault_Unk1');
  needsEngine(() => allocator.OOM(16, 8), 'Memory_PoolStorage_OOM');
  fake('Memory_Vault_Unk1'); fake('Memory_PoolStorage_OOM');
  allocator.sub_28(memory); called('Memory_Vault_Unk1', [pool.storage.GetAllocatorStorage(), memory]);
  allocator.OOM(2 ** 32 + 5, 16); called('Memory_PoolStorage_OOM', [pool.storage, 4294967301n, 16]); // (PoolStorage*, uint64_t aSize, uint32_t aAlignment)
});

test('Relocation: the offset-based classes need the game image; the resolver says what is missing', () => {
  const {RelocBase, RelocFunc, RelocPtr, RelocVtbl, UniversalRelocBase, UniversalRelocFunc, UniversalRelocPtr, UniversalRelocVtbl} = S('Relocation.js');
  const {v1: {PluginInfo}} = S('Api/v1/PluginInfo.js');

  // base + offset: there is no GetModuleHandle(nullptr) in a JS runtime
  assert.throws(() => RelocBase.GetImageBase(), e => e instanceof RelocationError && /no game executable image/.test(e.message));
  for (const C of [RelocFunc, RelocPtr, RelocVtbl]) assert.throws(() => new C(0x1000), RelocationError);
  // the conversion operators only hand out the address, so they can be read on an object that has one
  const at = (C, address) => Object.assign(Object.create(C.prototype), {m_address: address});
  const fn = () => 1, cell = {value: 7}, table = [];
  assert.equal(at(RelocFunc, fn).toFunction(), fn);     // operator T() const { return m_address; }
  assert.equal(at(RelocPtr, cell).deref(), 7);          // operator T() const { return *m_address; }
  assert.equal(at(RelocPtr, cell).GetAddr(), cell);
  assert.equal(at(RelocVtbl, table).toPointer(), table);

  // a hash that stands for data: a function relocation refuses it, the pointer and vtable relocations hand it out
  const data = {value: theEngine};
  engine.implement(AddressHashes.CGameEngine, data, 'CGameEngine', NOTE);
  assert.equal(engine.has(AddressHashes.CGameEngine), true); assert.equal(engine.has(0x12345678), false);
  assert.throws(() => UniversalRelocFunc(AddressHashes.CGameEngine), e => e instanceof RelocationError && /\(CGameEngine\) did not resolve to a function/.test(e.message));
  const pointer = new UniversalRelocPtr(AddressHashes.CGameEngine);
  assert.equal(pointer.GetAddr(), data); assert.equal(pointer.deref(), theEngine);
  assert.equal(new UniversalRelocVtbl(AddressHashes.CGameEngine).toPointer(), data);

  // GetModuleHandleExW fails: no plugin module is known
  UniversalRelocBase.SetCurrentModule(null);
  assert.throws(() => UniversalRelocBase.GetCurrentModuleHandle(),
    e => e instanceof RelocationError && e.title === 'RED4ext.SDK' && e.message.startsWith('Unable to retrieve the handle for a plugin.') && e.lastError === 0);
  assert.throws(() => UniversalRelocBase.GetCurrentModulePath(), RelocationError);
  try {
    // GetProcAddress(handle, "Query") fails: the error names the plugin from its file name and does not query it
    UniversalRelocBase.SetCurrentModule({path: path.join('mods', 'rest_plugin.dll')});
    assert.equal(UniversalRelocBase.GetCurrentModulePath(), path.join('mods', 'rest_plugin.dll'));
    assert.throws(() => UniversalRelocBase.GetCurrentPluginQueryFunction(), e => e instanceof RelocationError && e.title === 'rest_plugin: Address Resolver' &&
      e.message.startsWith("Could not get the 'Query' function for the current mod.") && e.message.includes('- Plugin: rest_plugin\n') &&
      e.message.includes('- Version: Not available (Query was intentionally disabled)') && e.message.endsWith('- Path: ' + path.join('mods', 'rest_plugin.dll')));
    assert.throws(() => UniversalRelocBase.QueryCurrentPlugin(new PluginInfo()), RelocationError);
    // a module without a path
    UniversalRelocBase.SetCurrentModule({Query: info => { info.name = 'Named'; }});
    assert.equal(UniversalRelocBase.GetCurrentModulePath(), '');
    const info = new PluginInfo();
    assert.equal(UniversalRelocBase.QueryCurrentPlugin(info), true); assert.equal(info.name, 'Named');
  } finally { UniversalRelocBase.SetCurrentModule(null); }

  // GetProcAddress(handle, "RED4ext_ResolveAddress") fails: RED4ext.dll is loaded but does not export the resolver
  const realModule = engine.module;
  engine.module = () => ({name: 'RED4ext.dll'});
  try {
    assert.throws(() => UniversalRelocBase.InitializeAddressResolverFunction(), e => e instanceof RelocationError && e.title === 'Unknown plugin: Address Resolver' &&
      e.message.startsWith('The mod you are using is unable to find the required address resolver function from RED4ext.') &&
      e.message.includes('- Version: Not available (no plugin module registered)'));
    assert.throws(() => UniversalRelocFunc(AddressHashes.CGameEngine), /unable to find the required address resolver function/);
  } finally { engine.module = realModule; }
  // strict mode: no module at all
  assert.equal(engine.isEnabled(), true);
  engine.setEnabled(false);
  try {
    assert.equal(engine.isEnabled(), false);
    assert.throws(() => UniversalRelocBase.GetRED4extModule(), /could not locate the necessary module \(i\.e\. RED4ext\.dll\)/);
  } finally { engine.setEnabled(true); }
  assert.equal(new UniversalRelocPtr(AddressHashes.CGameEngine).deref(), theEngine);
});

test('default bodies and nested structs: game::IGameSystem, the engine structs, ent / world helpers, Package, Common', () => {
  const {game: {IGameSystem}} = S('Scripting/Natives/gameIGameSystem.js');
  const {game: {SaveLock}} = S('Scripting/Natives/gameSaveLock.js');
  const {CBaseEngine, CGameEngine} = S('GameEngine.js');
  const {ent: {IKTargetController, LookAtController}} = S('Scripting/Natives/entAnimationControllerComponent.js');
  const {world: {AnimatedEntitiesBucket}} = S('Scripting/Natives/worldAnimationSystem.js');
  const {PackageHeader, ObjectPackageReader} = S('Package.js');
  const {Handle} = S('Handle.js');
  const Common = S('Common.js');

  // every virtual of game::IGameSystem has the body of the -inl.hpp: the parameters are unused
  const system = new IGameSystem();
  const scene = {}, jobs = {}, streamArg = {};
  const success = new Ref(false);
  for (const call of [() => system.OnWorldAttached(scene), () => system.OnBeforeWorldDetach(scene), () => system.OnWorldDetached(scene), () => system.OnAfterWorldDetach(),
    () => system.OnGameSave(streamArg), () => system.OnAfterGameSave(), () => system.OnGameLoad(jobs, success, streamArg), () => system.OnGamePrepared(),
    () => system.OnGamePaused(), () => system.OnGameResumed(), () => system.OnStreamingWorldLoaded(scene, 1n, jobs), () => system.sub_180(), () => system.sub_188(),
    () => system.sub_190(scene), () => system.sub_198(), () => system.OnInitialize(jobs), () => system.OnUninitialize()]) {
    assert.equal(call(), undefined);
  }
  assert.equal(success.value, false, 'OnGameLoad leaves aSuccess alone');
  assert.deepEqual([system.OnBeforeGameSave(jobs, null), system.OnGameRestored(), system.gameInstance], [0, true, null]);
  const lock = new SaveLock();
  assert.equal(system.IsSavingLocked(lock, false), lock, '*aLock = {}; return aLock;');

  // structs declared inside CBaseEngine / CGameEngine
  const unkD0 = new CBaseEngine.UnkD0();
  assert.deepEqual([unkD0.unk140, unkD0.unk164, unkD0.unk174, unkD0.hWnd, unkD0.isClipped, unkD0.pad0.length], [0, 0, 0, null, 0, 0x140]);
  assert.deepEqual([L.offsetOf(CBaseEngine.UnkD0, 'unk164'), L.offsetOf(CBaseEngine.UnkD0, 'hWnd'), L.offsetOf(CBaseEngine.UnkD0, 'isClipped')], [0x164, 0x178, 0x189]);
  const unk108 = new CBaseEngine.Unk108();
  assert.deepEqual([unk108.unk0, unk108.unk8, L.sizeOf(CBaseEngine.Unk108)], [0n, 0n, 0x20]);
  const framework = new CGameEngine.CGameFramework();
  assert.deepEqual([framework.unk00, framework.unk08, framework.gameInstance, L.sizeOf(CGameEngine.CGameFramework), L.offsetOf(CGameEngine.CGameFramework, 'gameInstance')],
    [0n, 0n, null, 0x28, 0x10]);

  // ent::IKTargetController::IKTargetData, ent::LookAtController::LookAtData / AdditionalLookAtData
  const ik = new IKTargetController.IKTargetData();
  assert.ok(ik.positionProvider instanceof Handle && ik.orientationProvider instanceof Handle); assert.equal(L.sizeOf(IKTargetController.IKTargetData), 0x30);
  const lookAt = new LookAtController.LookAtData();
  assert.ok(lookAt.positionProvider instanceof Handle); assert.deepEqual([lookAt.unk20, L.sizeOf(LookAtController.LookAtData)], [0, 0x28]);
  const additional = new LookAtController.AdditionalLookAtData();
  assert.ok(additional.partName instanceof CName && additional.lookAtRefs instanceof DynArray); assert.equal(L.sizeOf(LookAtController.AdditionalLookAtData), 0x18);

  // world::AnimatedEntitiesBucket::ComponentBindings and its Binding
  const {ComponentBindings} = AnimatedEntitiesBucket;
  assert.equal(typeof ComponentBindings, 'function', 'the nested struct is a member of the bucket class');
  const bindings = new ComponentBindings();
  assert.ok(bindings.bindings instanceof DynArray); assert.deepEqual([bindings.unk10, L.sizeOf(ComponentBindings)], [0n, 0x18]);
  const binding = new ComponentBindings.Binding();
  assert.ok(binding.placedComponent instanceof Handle && binding.transformAttachment instanceof Handle);
  assert.deepEqual([binding.animComponent, L.sizeOf(ComponentBindings.Binding), AnimatedEntitiesBucket.MaxEntries], [null, 0x28, 2048]);

  // PackageHeader::Name / Import are bit-fields of one uint32_t; the reader destructors are defaulted
  const nameEntry = new PackageHeader.Name({offset: 0x123456, size: 0x7F});
  assert.deepEqual([nameEntry.offset, nameEntry.size], [0x123456, 0x7F]);
  const importEntry = new PackageHeader.Import({offset: 0x7FFFFF, size: 3, sync: 1});
  assert.deepEqual([importEntry.offset, importEntry.size, importEntry.sync], [0x7FFFFF, 3, 1]);
  const view = B.view(PackageHeader.Import, Uint8Array.from([0xFF, 0xFF, 0xFF, 0x81])); // 0x81FFFFFF: offset is 23 bits, size 8 bits, sync 1 bit
  assert.deepEqual([view.offset, view.size, view.sync], [0x7FFFFF, 3, 1]);
  const nameView = B.view(PackageHeader.Name, Uint8Array.from([0x56, 0x34, 0x12, 0x7F]));  // offset: 24 bits, size: 8 bits
  assert.deepEqual([nameView.offset, nameView.size], [0x123456, 0x7F]);
  const reader = new ObjectPackageReader(new Uint8Array(4), 4);
  assert.equal(reader.destroy(), undefined); assert.equal(Object.getPrototypeOf(ObjectPackageReader.prototype).destroy.call(reader), undefined);

  // Common.hpp: the macros that have nothing to do in JS hand back their argument
  const exported = () => 1;
  assert.equal(Common.RED4EXT_ASSERT_ESCAPE(5), 5); assert.deepEqual(Common.RED4EXT_ASSERT_ESCAPE(1, 2), [1, 2]); // __VA_ARGS__
  assert.equal(Common.RED4EXT_C_EXPORT(exported), exported); assert.equal(Common.RED4EXT_CALL(exported), exported);
  assert.deepEqual(Common.RED4EXT_DECLARE_TYPE('CClass', 'Thing'), {const_Thing: 'const CClass*', Thing: 'CClass*'});
  assert.throws(() => Common.RED4EXT_OFFSET_TO_ADDR(0x10), /no game module image/);
});

test('destructors and copies that only exist for the vtable or for value semantics', () => {
  const {BaseStream} = S('IO/BaseStream.js');
  const {IRenderObject} = S('Rendering/RenderObject.js');
  const {IRenderResource} = S('Rendering/RenderResource.js');
  const RenderProxy = S('Rendering/RenderProxy.js');
  const {ScriptReport} = S('Scripting/ScriptReport.js');
  const {CStack, CScriptStack} = S('Scripting/Stack.js');
  const {TweakDB} = S('TweakDB.js');
  const {ResourceRequest} = S('ResourceLoader.js');
  const {ResourcePath} = S('ResourcePath.js');
  const {CProperty} = S('Scripting/CProperty.js');
  const {CBaseFunction} = S('Scripting/Functions.js');
  const {GameTime} = S('Scripting/Natives/GameTime.js');
  const {ISerializable} = S('ISerializable.js');
  const {Handle, WeakHandle} = S('Handle.js');

  // `virtual ~T() = default;`: a destructor with nothing of its own to release
  const stream = new BaseStream(4);
  assert.equal(stream.destroy(), undefined); assert.deepEqual([stream.flags, stream.unkC], [4, 0xC3]);
  assert.equal(new IRenderObject().destroy(), undefined);
  assert.equal(new IRenderResource().destroy(), undefined);
  assert.equal(Object.create(RenderProxy.IRenderProxy.prototype).destroy(), undefined);
  const handle = new RenderProxy.CRenderProxyHandle();
  assert.equal(handle.destroy(), undefined); assert.deepEqual([handle.renderProxy, handle.unk08.length, handle.unk18.length], [null, 8, 0x10]);
  assert.equal(Object.create(CStack.prototype).destroy(), undefined); assert.equal(Object.create(CScriptStack.prototype).destroy(), undefined);
  assert.equal(Object.create(TweakDB.FlatValue.prototype).destroy(), undefined);
  // ~ScriptReport() destroys its own error list (the member `unk10`)
  const report = new ScriptReport();
  report.AddValidationError('%s at %d', 'here', 3);
  assert.deepEqual([report.errors === report.unk10, report.unk10.Size(), report.unk10.get(0).c_str()], [true, 1, 'here at 3']);
  report.destroy(); assert.equal(report.unk10.Size(), 0);

  // implicit copy constructors
  const request = new ResourceRequest({path: new ResourcePath(5n), unk10: true});
  const requestCopy = request.clone();
  requestCopy.path.hash = 6n; requestCopy.unk19 = false;
  assert.deepEqual([request.path.hash, request.unk19, request.archiveHandle, requestCopy.unk10, requestCopy.archiveHandle], [5n, true, -1, true, -1]);
  const propertyFlags = new CProperty.Flags({isPublic: 1});
  const propertyFlagsCopy = propertyFlags.clone();
  propertyFlagsCopy.isPublic = 0;
  assert.deepEqual([propertyFlags.isPublic, propertyFlagsCopy.isPublic, L.sizeOf(CProperty.Flags)], [1, 0, 8]);
  const functionFlags = new CBaseFunction.Flags({isStatic: 1});
  const functionFlagsCopy = functionFlags.clone();
  functionFlagsCopy.isNative = 1;
  assert.deepEqual([functionFlags.isNative, functionFlagsCopy.isStatic, functionFlagsCopy.isNative, L.sizeOf(CBaseFunction.Flags)], [0, 1, 1, 4]);
  const time = new GameTime(1, 2, 3, 4);
  const timeCopy = time.clone();
  timeCopy.seconds = 0;
  assert.deepEqual([time.ToString(), timeCopy.ToString(), time.seconds], ['1 02:03:04', '0 00:00:00', 86400 + 7384]);

  // ISerializable: operator const WeakHandle<ISerializable>&() and operator Handle<ISerializable>()
  const object = new ISerializable();
  assert.ok(object.toWeakHandle() instanceof WeakHandle); assert.equal(object.toWeakHandle(), object.ref, 'a reference to the member');
  const first = object.toHandle();                      // ref.instance is null: Handle(this) creates the count
  assert.ok(first instanceof Handle); assert.deepEqual([first.instance === object, first.GetUseCount(), object.ref.instance === object], [true, 1, true]);
  const second = object.toHandle();                     // now Handle(ref): one more strong reference to the same count
  assert.deepEqual([second.refCount === first.refCount, first.GetUseCount()], [true, 2]);
  second.destroy(); assert.equal(first.GetUseCount(), 1);
});

test('generated natives: every override is the hand-written class; base classes from outside Natives/ load on demand', () => {
  const Generated = S('Scripting/Natives/Generated/index.js');

  assert.deepEqual([Generated.has('ent::Entity'), Generated.has('entEntity'), Generated.has('RED4ext::ent::Entity'), Generated.has('rest::Nope')], [true, true, true, false]);
  assert.deepEqual([Generated.hasNamespace('ent'), Generated.hasNamespace('rest')], [true, false]);
  const headers = Generated.headers();
  assert.deepEqual([headers.length, Generated.manifest.headers, Generated.manifest.overrides, Generated.stats().missingChunks], [10189, 10189, 82, []]);
  assert.ok(headers.includes('ent/Entity') && headers.includes('Vector4'));
  assert.equal(Generated.get('rest::Nope'), null); assert.equal(Generated.describe('rest::Nope'), null); assert.equal(Generated.header('rest/Nope'), null);

  // A generated header that only includes a hand-written one gives the hand-written class, and asserts its size.
  const overridden = Generated.names().map(n => Generated.describe(n)).filter(d => d.kind === 'struct' && d.override);
  assert.equal(overridden.length, 82);
  for (const d of overridden) {
    const cls = Generated.get(d.qualified);
    const entry = L.registry.get(d.qualified);
    assert.equal(typeof cls, 'function', d.qualified);
    assert.ok(entry && !entry.generated, d.qualified + ' is declared by ' + d.override + ', not by the reflection tables');
    assert.equal(entry.cls, cls, d.qualified);
    assert.equal(L.sizeOf(cls), d.size, d.qualified + ': RED4EXT_ASSERT_SIZE of the generated header');
    for (const alias of d.usings) assert.equal(Generated.get(alias), cls, alias);
    const declared = Generated.header(d.header.replace('RED4ext/Scripting/Natives/Generated/', '').replace('.hpp', ''));
    assert.equal(declared[d.qualified], cls, d.header);
  }

  // In a process that has only loaded the generated tables, a struct deriving from CGameEngine / BaseGameEngine makes
  // GameEngine.js load (`#include <RED4ext/GameEngine.hpp>` in the generated header).
  const child = (repo, first, second) => {
    const path = require('path');
    const loaded = () => Object.keys(require.cache).some(f => f.endsWith(path.sep + 'RED4ext' + path.sep + 'GameEngine.js'));
    const Generated = require(path.join(repo, 'sdk', 'RED4ext', 'Scripting', 'Natives', 'Generated', 'index.js'));
    const before = loaded();
    const one = Generated.get(first);
    const afterBase = loaded();
    const two = Generated.get(second);
    const [Headless, Debug] = first === 'HeadlessGameEngine' ? [one, two] : [two, one];
    const {CGameEngine, BaseGameEngine, CBaseEngine} = require(path.join(repo, 'sdk', 'RED4ext', 'GameEngine.js'));
    console.log(JSON.stringify({before, afterBase, headless: Headless.prototype instanceof BaseGameEngine, headlessIsGame: Headless.prototype instanceof CGameEngine,
      debug: Debug.prototype instanceof CGameEngine, chain: Debug.prototype instanceof CBaseEngine, name: Debug.name}));
  };
  for (const order of [['HeadlessGameEngine', 'DebugGameEngine'], ['DebugGameEngine', 'HeadlessGameEngine']]) {
    const output = execFileSync(process.execPath, ['-e', '(' + child.toString() + ')(...process.argv.slice(1))', path.join(__dirname, '..'), ...order], {encoding: 'utf8'});
    assert.deepEqual(JSON.parse(output), {before: false, afterBase: true, headless: true, headlessIsGame: false, debug: true, chain: true, name: 'DebugGameEngine'}, order[0] + ' first');
  }
});

test('runtime: the support code of the translation that no SDK test reached', () => {
  const sdk = require('../sdk/index.js');
  const stl = R('stl.js');
  const {overloadSet} = R('overload.js');
  const namespace = R('namespace.js');
  const {CGUID} = S('NativeTypes.js');

  // ---- sdk/index.js: runtime modules are loaded when first asked for
  for (const name of ['layout', 'engine', 'bytes', 'memory', 'ref', 'value', 'ints', 'cstr', 'stl', 'printf', 'overload', 'namespace']) {
    assert.equal(sdk.runtime[name], R(name + '.js'), 'runtime.' + name);
  }
  sdk.include('Common');
  assert.equal(namespace.isIncluded('Common'), true); assert.equal(namespace.isIncluded('RED4ext/Common.hpp'), true);
  assert.equal(namespace.isIncluded('Dump/Reflection'), sdk.included().includes('Dump/Reflection'));

  // ---- bytes: every primitive kind is read and written little-endian
  const bytes = new Uint8Array(16);
  const kinds = [['int8_t', -2, [0xFE]], ['uint8_t', 0xFE, [0xFE]], ['int16_t', -2, [0xFE, 0xFF]], ['uint16_t', 0xFFFE, [0xFE, 0xFF]], ['int32_t', -2, [0xFE, 0xFF, 0xFF, 0xFF]],
    ['uint32_t', 0xFFFFFFFE, [0xFE, 0xFF, 0xFF, 0xFF]], ['float', 1.5, [0, 0, 0xC0, 0x3F]], ['double', 1.5, [0, 0, 0, 0, 0, 0, 0xF8, 0x3F]],
    ['int64_t', -2n, [0xFE, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]], ['uint64_t', 0xFFFFFFFFFFFFFFFEn, [0xFE, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]], ['bool', true, [1]]];
  for (const [type, value, expected] of kinds) {
    bytes.fill(0);
    const p = B.ptr(bytes, type, 4);
    p.value = value;
    assert.deepEqual([...bytes.subarray(4, 4 + expected.length)], expected, type); assert.equal(bytes[4 + expected.length] || 0, 0, type + ' writes sizeof(T) bytes');
    assert.strictEqual(p.value, value, type);
  }
  bytes.fill(0);
  B.ptr(bytes, 'int64_t').value = 7; B.ptr(bytes, 'uint64_t', 8).value = true; // a number or a bool converts to the 64-bit type
  assert.deepEqual([B.ptr(bytes, 'int64_t').value, B.ptr(bytes, 'uint64_t', 8).value], [7n, 1n]);
  assert.deepEqual([B.hasBytes(bytes), B.hasBytes(new MemoryBlock(4)), B.hasBytes(new Ptr(new Float32Array(2), 1)), B.hasBytes({}), B.hasBytes(new Ptr([1], 0))],
    [true, true, true, false, false]);
  assert.deepEqual(B.bytesOf(new Ptr(new Float32Array(2), 1)).offset, 4); assert.equal(B.bytesOf(new ArrayBuffer(3)).bytes.length, 3);
  assert.throws(() => B.bytesOf({}), /no bytes behind it/);
  // a typed pointer: --p, the comparisons, toArray and iteration with a count
  bytes.set([1, 0, 2, 0, 3, 0, 4, 0]);
  const words = B.ptr(bytes, 'uint16_t', 0, 4);
  assert.deepEqual([words.toArray(), [...words], words.toArray(2)], [[1, 2, 3, 4], [1, 2, 3, 4], [1, 2]]);
  const third = words.add(2), again = words.add(3).dec();
  assert.deepEqual([again.value, again.eq(third), again.ne(third), again.ne(words), words.le(third), third.le(third), third.le(words), third.ge(words), words.ge(third)],
    [3, true, false, true, true, true, false, true, false]);
  assert.throws(() => B.ptr(bytes, 'uint16_t').toArray(), /needs a count/); assert.throws(() => [...B.ptr(bytes, 'uint16_t')], /no element count/);
  assert.throws(() => words.sub(B.ptr(new Uint8Array(2), 'uint16_t')), /same buffer/);
  assert.throws(() => B.ptr(bytes, 'uint32_t', 14).value, /outside a buffer/); assert.throws(() => { B.ptr(bytes, 'uint32_t', 14).value = 1; }, /outside a buffer/);
  // a struct view: an anonymous union member is read and written through the same bytes
  class Mixed { constructor() { L.zeroInit(this, Mixed); } }
  L.struct(Mixed, 'rest::Mixed', {fields: {
    tag: 'uint16_t',
    '(union)': {anonymous: true, union: {whole: 'uint32_t', parts: {struct: {low: 'uint16_t', high: 'uint16_t'}}}},
    wide: 'uint64_t:40',
    flag: 'uint64_t:1',
    raw: 'uint8_t[3]',
  }});
  const mixedBytes = new Uint8Array(L.sizeOf(Mixed));
  const mixed = B.view(Mixed, mixedBytes);
  mixed.whole = 0x12345678;
  assert.deepEqual([mixed.parts.low, mixed.parts.high], [0x5678, 0x1234]);
  mixed.parts = {low: 1, high: 2};
  assert.equal(mixed.whole, 0x20001);
  mixed.wide = 0x1FFFFFFFFFn; mixed.flag = 1;
  assert.deepEqual([mixed.wide, mixed.flag], [0x1FFFFFFFFFn, 1], 'a bit-field wider than 32 bits is a BigInt');
  mixed.wide = 0n; assert.deepEqual([mixed.wide, mixed.flag], [0n, 1]);
  mixed.raw = [7, 8, 9]; assert.deepEqual([...mixed.raw], [7, 8, 9]);
  mixed.raw = B.ptr(Uint8Array.from([4, 5, 6]), 'uint8_t'); assert.deepEqual([...mixed.raw], [4, 5, 6]);
  assert.throws(() => B.view('uint32_t', mixedBytes), /view\(\) is for structs/); assert.throws(() => B.view(Mixed, new Uint8Array(2)), /does not fit/);

  // ---- ref: Ptr comparisons and a range of two pointers
  const array = [5, 6, 7, 8];
  const p1 = new Ptr(array, 1), p3 = new Ptr(array, 3);
  assert.deepEqual([p1.le(p3), p1.le(p1), p3.le(p1), p3.ge(p1), p1.ge(p1), p1.ge(p3)], [true, true, false, true, true, false]);
  assert.deepEqual([...range(p1, p3)], [6, 7]);
  assert.throws(() => [...range(p1, new Ptr([1], 0))], /same array/); assert.throws(() => p1.sub(new Ptr([1], 0)), /same array/);

  // ---- memory: addresses inside a block
  const block = new MemoryBlock(64, 16);
  const base = new BlockAddress(block), ahead = base.add(24);
  assert.deepEqual([ahead.offset, ahead.sub(base), ahead.sub(8).offset, base.add(9).alignUp(8).offset], [24, 24, 16, 16]);
  assert.deepEqual([base.eq(new BlockAddress(block, 0)), base.eq(ahead), base.ne(ahead), base.lt(ahead), base.le(ahead), base.le(base), ahead.le(base), ahead.gt(base), ahead.ge(base),
    base.ge(base), base.ge(ahead)], [true, false, true, true, true, true, false, true, true, true, false]);
  ahead.slot().value = 'stored'; assert.equal(block.at(24).value, 'stored');
  assert.throws(() => new BlockAddress({}), /needs a MemoryBlock/); assert.throws(() => base.sub(new BlockAddress(new MemoryBlock(8))), /same block/);

  // ---- stl: std::set / std::map members
  const set = new stl.StdSet();
  assert.deepEqual([set.empty(), set.begin(), set.end()], [true, 0, 0]);
  assert.deepEqual([set.insert('b'), set.insert('a'), set.insert('b')], [{first: 0, second: true}, {first: 0, second: true}, {first: 1, second: false}]);
  assert.deepEqual([set.contains('a'), set.contains('z'), set.at(0), set.at(1), set.empty()], [true, false, 'a', 'b', false]);
  assert.equal(set.eraseAt(0), 0, 'the iterator of the element that follows'); assert.deepEqual([...set], ['b']);
  set.clear(); assert.deepEqual([set.size(), set.empty()], [0, true]);
  const map = new stl.StdMap();
  assert.equal(map.empty(), true);
  map.set(2, 'two'); map.set(1, 'one');
  assert.deepEqual([map.erase(1), map.erase(1), map.empty(), [...map]], [1, 0, false, [[2, 'two']]]);
  map.clear(); assert.deepEqual([map.size(), map.empty(), map.begin() === map.end()], [0, true, true]);

  // ---- overload: one function name, one overload per parameter class
  class A {} class A2 extends A {} class Other {}
  const describe = overloadSet('rest::describe');
  assert.equal(overloadSet('rest::describe'), describe); assert.deepEqual(describe.overloads(), []);
  assert.throws(() => describe(new A()), /No overload of rest::describe takes A \(overloads are loaded for: none\)/);
  const forA = x => 'A';
  assert.equal(describe.add(A, forA), describe); describe.add(A, forA);
  assert.deepEqual(describe.overloads(), [A]);
  assert.deepEqual([describe(new A()), describe(new A2())], ['A', 'A'], 'a derived object takes the overload of its base');
  assert.throws(() => describe.add(A, () => 'again'), /already has an overload for A/); assert.throws(() => describe.add('A', forA), TypeError);
  assert.throws(() => describe(new Other()), /takes Other \(overloads are loaded for: A\)/); assert.throws(() => describe(null), /takes null/);

  // ---- layout: std templates with a fixed size, opaque types, array counts, the registry
  assert.deepEqual(['std::unique_ptr<CName>', 'std::shared_ptr<CName>', 'std::weak_ptr<CName>', 'std::vector<CName>', 'std::span<uint8_t>', 'std::basic_string_view<char>',
    'std::initializer_list<int>', 'std::function<void()>'].map(t => L.sizeOf(t)), [8, 0x10, 0x10, 0x18, 0x10, 0x10, 0x10, 0x40]);
  assert.deepEqual(['std::optional<uint8_t>', 'std::optional<uint32_t>', 'std::optional<uint64_t>', 'std::pair<uint8_t, uint64_t>', 'std::array<uint16_t, 3>', 'std::atomic<uint32_t>']
    .map(t => [L.sizeOf(t), L.alignOf(t)]), [[2, 1], [8, 4], [16, 8], [16, 8], [6, 2], [4, 4]]);
  L.opaque('rest::Opaque', 0x30, 16);
  assert.deepEqual([L.sizeOf('rest::Opaque'), L.alignOf('rest::Opaque'), L.has('rest::Opaque'), L.has('rest::Missing'), L.has('CName')], [0x30, 16, true, false, true]);
  class Holder { constructor() { L.zeroInit(this, Holder); } }
  L.struct(Holder, 'rest::Holder', {constants: {Count: 3}, fields: {first: 'uint8_t', thing: 'rest::Opaque', list: 'uint16_t[Count]'}});
  assert.deepEqual([L.sizeOf(Holder), L.offsetOf(Holder, 'thing'), L.offsetOf(Holder, 'list')], [0x50, 0x10, 0x40]);
  assert.deepEqual(L.describe(Holder).fields.map(f => [f.name, f.type, f.offset, f.size]), [['first', 'uint8_t', 0, 1], ['thing', 'rest::Opaque', 0x10, 0x30], ['list', 'uint16_t[Count]', 0x40, 6]]);
  const holder = new Holder();
  assert.ok(holder.list instanceof Uint16Array && holder.list.length === 3);
  assert.throws(() => L.defineEnum('rest::BadEnum', 'rest::Opaque', {}), /unknown underlying type/);
  // T x[A][B] is A * B elements; a count may be a constant of the struct
  class Grid { constructor() { L.zeroInit(this, Grid); } }
  L.struct(Grid, 'rest::Grid', {constants: {Count: 3}, fields: {cells: 'uint8_t[Count][2]', plain: 'uint16_t[2][3]'}});
  assert.deepEqual(L.layoutOf(Grid).fields.map(f => [f.name, f.offset, f.size]), [['cells', 0, 6], ['plain', 6, 12]]); assert.equal(L.sizeOf(Grid), 18);
  assert.throws(() => L.sizeOf('rest::Missing[4]'), e => e instanceof L.LayoutError && e.message === 'Unknown type rest::Missing[4]');
  assert.throws(() => L.sizeOf('rest::Missing[N][2]'), e => e.message === 'Unknown type rest::Missing[(N)*(2)]');
  // a member whose type is not declared yet has no size: its layout is provisional and a view reads no bytes for it
  class Early { constructor() { this.a = 0; this.later = null; this.b = 0; } }
  L.struct(Early, 'rest::Early', {fields: {a: ['uint32_t', 0x00], later: ['rest::DeclaredLater', 0x08], b: ['uint32_t', 0x18]}});
  assert.deepEqual([L.layoutOf(Early).provisional, L.layoutOf(Early).fields.map(f => [f.name, f.offset, f.size, f.unresolved])],
    [true, [['a', 0, 4, false], ['later', 8, 0, true], ['b', 0x18, 4, false]]]);
  const earlyBytes = new Uint8Array(0x20).fill(1);
  const early = B.view(Early, earlyBytes);
  assert.deepEqual([early.a, early.later.length, early.b], [0x01010101, 0, 0x01010101]);
  early.later = Uint8Array.from([9, 9, 9, 9]); assert.ok(earlyBytes.every(b => b === 1), 'nothing is written for it');
  // once the type is declared the layout is complete
  class Later { constructor() { L.zeroInit(this, Later); } }
  L.struct(Later, 'rest::DeclaredLater', {fields: {x: 'uint64_t', y: 'uint64_t'}});
  assert.deepEqual([L.layoutOf(Early).provisional, L.sizeOf(Early), L.layoutOf(Early).fields[1].size], [false, 0x20, 0x10]);
  const complete = B.view(Early, earlyBytes);
  complete.later.y = 5n;
  assert.deepEqual([complete.later.x, complete.later.y, [...earlyBytes.subarray(0x10, 0x18)]], [0x0101010101010101n, 5n, [5, 0, 0, 0, 0, 0, 0, 0]]);

  // ---- value: conversions of a scalar to T, and memset over a whole struct
  assert.deepEqual([V.typeInfo('int8_t').copy(200), V.typeInfo('uint8_t').copy(-1), V.typeInfo('int16_t').copy(0x18000), V.typeInfo('uint16_t').copy(70000),
    V.typeInfo('int32_t').copy(2 ** 31), V.typeInfo('uint32_t').copy(-1), V.typeInfo('float').copy(0.1), V.typeInfo('double').copy(0.1), V.typeInfo('bool').copy(2)],
    [-56, 255, -32768, 4464, -(2 ** 31), 0xFFFFFFFF, Math.fround(0.1), 0.1, true]);
  assert.deepEqual([V.typeInfo('int64_t').copy(-1), V.typeInfo('uint64_t').copy(-1), V.typeInfo('uint32_t').copy(2n ** 32n + 5n), V.typeInfo('int32_t').copy(2n ** 31n)],
    [-1n, 0xFFFFFFFFFFFFFFFFn, 5, -(2 ** 31)]);
  const guid = new CGUID({unk00: 5n, unk08: 6n});
  assert.equal(V.memset(guid, 0, 0x10), guid); assert.deepEqual([guid.unk00, guid.unk08], [0n, 0n]);
  class Derived extends CGUID { constructor() { super({unk00: 1n, unk08: 2n}); this.extra = 3n; } }
  L.struct(Derived, 'rest::Derived', {base: 'CGUID', fields: {extra: 'uint64_t'}});
  const derived = new Derived();
  V.memset(derived, 0, 0x18); assert.deepEqual([derived.unk00, derived.unk08, derived.extra], [0n, 0n, 0n], 'the members of the base class too');
  assert.throws(() => V.memset(new Derived(), 0, 0x10), /only a typed array or a whole translated struct/);
  assert.throws(() => V.memset(new Derived(), 1, 0x18), /only a typed array or a whole translated struct/);
  const raw = new Uint8Array(8);
  V.memset(new Ptr(raw, 2), 0x1FF, 4); assert.deepEqual([...raw], [0, 0, 0xFF, 0xFF, 0xFF, 0xFF, 0, 0]);
  assert.throws(() => V.memset(raw, 0, 9), /past a buffer/);
});

test('branches the tests above did not take: Erase of a range, a hash chain, hooks, value holders, buffer version 62', () => {
  const {HashMap} = S('HashMap.js');
  const {Memory} = S('Memory/Utils.js');
  const {Detail: {ConstructorHook, AfterConstructedHook, BeforeDestructedHook}} = S('Detail/Memory.js');
  const {IScriptable} = S('Scripting/IScriptable.js');
  const {CProperty} = S('Scripting/CProperty.js');
  const {CEnum} = S('RTTITypes.js');
  const {world: {CompiledNodeInstanceSetupInfo: Info}} = S('Scripting/Natives/worldCompiledNodeInstanceSetupInfoBuffer.js');
  const {ScriptGameInstance} = S('Scripting/Natives/ScriptGameInstance.js');
  const allocator = EngineAllocator.Get();

  // ---- DynArray::Erase(aFirst, aLast) when the range is longer than the tail behind it
  class Tracked {
    constructor(n) { this.n = n; this.destroyed = false; }
    destroy() { this.destroyed = true; }
  }
  const items = [1, 2, 3, 4, 5].map(n => new Tracked(n));
  const array = new DynArray(allocator);
  for (const item of items) array.PushBack(item);
  let it = array.Erase(array.Begin().add(1), array.Begin().add(4)); // erases 2, 3, 4; the tail is the single 5
  assert.deepEqual([array.toArray().map(t => t.n), it.sub(array.Begin()), items.map(t => t.destroyed)], [[1, 5], 1, [false, true, true, true, false]]);
  it = array.Erase(array.End(), array.Begin().add(1));              // (std::min)(aFirst, aLast): the order does not matter
  assert.deepEqual([array.toArray().map(t => t.n), it.eq(array.End()), items[4].destroyed], [[1], true, true], 'no tail: End() is returned');
  assert.ok(array.Erase(array.Begin(), array.Begin()).eq(array.Begin()), 'an empty range erases nothing'); assert.equal(array.Size(), 1);
  array.destroy(); assert.equal(items[0].destroyed, true);

  // ---- HashMap::Remove walks the chain of a bucket
  const map = new (HashMap.of('uint32_t', 'int32_t'))(allocator);
  for (const key of [1, 5, 9]) map.Insert(key, key * 10); // capacity 4: the three keys share bucket 1, newest first
  assert.deepEqual([map.capacity, map.indexTable[1] !== HashMap.INVALID_INDEX, [...map].map(e => e[0])], [4, true, [9, 5, 1]]);
  assert.equal(map.Remove(13), false, 'the same bucket, no such key');
  assert.equal(map.Remove(5), true, 'the middle of the chain');
  assert.deepEqual([[...map].map(e => e[0]), map.size, map.Get(5), map.Get(1).value, map.Get(9).value], [[9, 1], 2, null, 10, 90]);
  assert.equal(map.Remove(1), true, 'the end of the chain'); assert.deepEqual([...map].map(e => e[0]), [9]);
  map.destroy();

  // ---- Memory::New<T>(IAllocator*, args...) with ConstructorHook<T> / AfterConstructedHook<T>; Delete with BeforeDestructedHook<T>
  class Hooked { constructor() { this.byConstructor = true; } }
  L.struct(Hooked, 'rest::Hooked', {fields: {a: 'uint64_t', b: 'uint64_t'}});
  const order = [];
  ConstructorHook.specialize(Hooked, {Apply(instance) { order.push('construct'); instance.byHook = true; }});
  AfterConstructedHook.specialize(Hooked, {Apply(instance) { order.push('after constructed'); }});
  BeforeDestructedHook.specialize(Hooked, {Apply(instance) { order.push('before destructed'); }});
  try {
    const made = Memory.New(Hooked, allocator);
    assert.ok(made instanceof Hooked);
    assert.deepEqual([made.byHook, made.byConstructor, order], [true, undefined, ['construct', 'after constructed']], 'the hook replaces the constructor');
    const block = blockOf(made);
    assert.deepEqual([block.size, block.value === made, block.freed], [0x10, true, false], 'aAllocator->Alloc<T>() is sizeof(T) bytes');
    Memory.Delete(allocator, made);
    assert.deepEqual([order, block.freed], [['construct', 'after constructed', 'before destructed'], true]);
  } finally {
    for (const hook of [ConstructorHook, AfterConstructedHook, BeforeDestructedHook]) hook.unspecialize(Hooked);
  }
  assert.equal(Memory.New(Hooked, allocator).byConstructor, true, 'without the hook the constructor runs');

  // ---- CProperty::GetValuePtr for a property kept in the value holder of a scripted object
  class Holder { constructor() { this.x = 0; this.y = 0; } }
  L.struct(Holder, 'rest::ValueHolder', {fields: {x: 'uint32_t', y: 'uint32_t'}});
  const scriptable = new IScriptable();
  scriptable.valueHolder = new Holder();
  const inHolder = new CProperty(new CEnum('restHeld', 4), 'm_y', null, 4, null, {inValueHolder: 1});
  assert.equal(inHolder.name.eq('y'), true, 'the m_ prefix is dropped'); assert.equal(inHolder.flags.inValueHolder, 1);
  inHolder.SetValue(scriptable, 9);
  assert.deepEqual([scriptable.valueHolder.x, scriptable.valueHolder.y, inHolder.GetValue(scriptable), inHolder.GetValuePtr(scriptable).value], [0, 9, 9, 9]);

  // ---- world::CompiledNodeInstanceSetupInfo: buffers older than version 68 use the `v62` layout of the same bytes
  const bytes = new Uint8Array(L.sizeOf(Info));
  const info = B.view(Info, bytes);
  const float32 = offset => new DataView(bytes.buffer).getFloat32(offset, true);
  info.SetSecondaryRefPointDistance(62, 2.5); info.SetStreamingDistance(62, 1.5); // floats at 70 and 74
  assert.deepEqual([float32(0x70), float32(0x74), info.GetSecondaryRefPointDistance(62), info.GetStreamingDistance(62)], [2.5, 1.5, 2.5, 1.5]);
  info.SetNodeIndex(62, 0xABCD); info.SetStreamingPriority(62, 0x1AB); info.SetTimeOfDayVisibilityMask(62, 0x1F00D); // the bit-fields of the uint64_t at 78
  assert.deepEqual([...bytes.subarray(0x78, 0x80)], [0xCD, 0xAB, 0, 0, 0, 0xAB, 0x0D, 0xF0], 'nodeIndex:20, flags:20, streamingPriority:8, todvisMask:16');
  assert.deepEqual([info.GetNodeIndex(62), info.GetStreamingPriority(62), info.GetTimeOfDayVisibilityMask(62)], [0xABCD, 0xAB, 0xF00D]);
  info.SetFlags(62, 0xFFFFFFFF);                                    // uint64_t flags : 20
  assert.deepEqual([info.GetFlags(62), [...bytes.subarray(0x78, 0x80)]], [0xFFFFF, [0xCD, 0xAB, 0xF0, 0xFF, 0xFF, 0xAB, 0x0D, 0xF0]]);
  info.SetDataGroup(62, 1);                                         // StreamingDataGroup (int8_t) at 80
  assert.deepEqual([bytes[0x80], info.GetDataGroup(62), bytes[0x84], info.GetDataGroup(68)], [1, 1, 0, 0]);
  info.SetInnerNodeIndex(62, 7);                                    // version 62 has no inner node index
  assert.deepEqual([info.GetInnerNodeIndex(62), info.GetInnerNodeIndex(68)], [0xFFFF, 1], 'in version 68 the uint32_t at 80 is the inner node index');
  // the same bytes read as version 68: other fields at other places
  assert.deepEqual([info.GetStreamingDistance(68), info.GetNodeIndex(68)], [float32(0x7C), new DataView(bytes.buffer).getUint32(0x70, true) & 0x7FFFF]);
  info.SetSecondaryRefPointDistance(68, 4.5);                       // version 68 keeps this float at 78
  assert.deepEqual([float32(0x78), info.GetSecondaryRefPointDistance(68), info.GetSecondaryRefPointDistance(62)], [4.5, 4.5, 2.5]);
  // in a plain object the two layouts are separate members
  const plain = new Info();
  plain.SetStreamingPriority(62, 7); plain.SetStreamingDistance(62, 0.1); plain.SetDataGroup(62, 1);
  assert.deepEqual([plain.v62.streamingPriority, plain.streamingPriority, plain.v62.streamingDistance, plain.streamingDistance, plain.v62.dataGroup, plain.dataGroup],
    [7, 0, Math.fround(0.1), 0, 1, 0]);

  // ---- ScriptGameInstance(): std::call_once compares sizeof(ScriptGameInstance) with the size the game reports
  let nativeSize = 0x20;
  const asked = [];
  rttiOfTheTest.GetClass = aName => { asked.push(aName.hash); return {GetSize: () => nativeSize}; };
  // upstream shows a message box and aborts; here the constructor throws, and the check runs again next time
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.throws(() => new ScriptGameInstance(), e => e.title === 'RED4ext.SDK' && e.message.startsWith('The compiled size do not match the native size of ScriptGameInstance.'));
  }
  nativeSize = L.sizeOf(ScriptGameInstance);
  assert.equal(nativeSize, 0x18);
  const instance = new ScriptGameInstance();
  assert.deepEqual([instance.instance, instance.unk8, instance.unk10, asked.length], [theEngine.framework.gameInstance, 1, 0n, 3], 'CGameEngine::Get()->framework->gameInstance');
  assert.equal(asked[0], new CName('ScriptGameInstance').hash);
  nativeSize = 0x99;                                                // the flag is set: the size is not asked for again
  const given = {};
  assert.equal(new ScriptGameInstance(given).instance, given); assert.equal(asked.length, 3);
});
