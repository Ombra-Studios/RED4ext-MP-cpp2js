'use strict';
// Handle.hpp, Buffer.hpp, ResourceLoader.hpp and ResourceReference.hpp: reference-counted handles, raw and
// deferred buffers, and resources loaded by the game. Loading is the game's work: the test registers a loader
// behind the address hashes and checks what the SDK asks of it.
const test = require('node:test');
const assert = require('node:assert/strict');

const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const engine = require('../sdk/runtime/engine.js');
const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
const {RelocationError} = S('Relocation.js');
const {ISerializable} = S('ISerializable.js');
const {Handle, WeakHandle, MakeHandle} = S('Handle.js');
const {SharedPtr, WeakPtr, RefCnt} = S('Memory/SharedPtr.js');
const {Memory} = S('Memory/Utils.js');
const {Memory: {EngineAllocator, ScriptAllocator, IAllocator}} = S('Memory/Allocators.js');
const {$js: {localVaultStats}} = S('Memory/Vault.js');
const Buffers = S('Buffer.js');
const {RawBufferAllocator, RawBuffer, DataBuffer, TDataBuffer, DeferredDataBuffer, DeferredDataBufferState, DeferredDataBufferToken, DeferredDataBufferCopyToken} = Buffers;
const {JobHandle, JobInternalHandle, JobQueue, JobGroup} = S('JobQueue.js');
const {TLS, $js: tls} = S('TLS.js');
const {ResourcePath} = S('ResourcePath.js');
const {ResourceToken, ResourceRequest, ResourceBankEntry, ResourceCacheEntry, ResourceBank, ResourceLoader} = S('ResourceLoader.js');
const References = S('ResourceReference.js');
const {ResourceReference, ResourceAsyncReference} = References;
const {Callback, FlexCallback} = S('Callback.js');

const NOTE = 'tests/sdk1to1-resources.test.cjs';
const log = [];
const fake = (name, body) => engine.implement(AddressHashes[name], (...args) => { log.push([name, ...args]); return body ? body(...args) : undefined; }, name, NOTE);
const needsEngine = (call, name) => assert.throws(call, e => e instanceof RelocationError && e.message.includes('Detail::AddressHashes::' + name), name);

// an ISerializable of this test; `destroyed` counts the destructor calls
class Res extends ISerializable {
  constructor(aName) { super(); this.name = aName; this.destroyed = 0; this.destructible = true; }
  GetNativeType() { return null; }
  CanBeDestructed() { return this.destructible; }
  destroy() { this.destroyed++; super.destroy(); }
}
L.struct(Res, 'T1to1::Res', {base: 'ISerializable'});

test('Handle and WeakHandle: counting, copying, moving, locking, destroying', () => {
  assert.deepEqual([L.sizeOf('Handle<ISerializable>'), L.sizeOf('WeakHandle<ISerializable>'), L.sizeOf(RefCnt)], [0x10, 0x10, 0x8]);
  const empty = new Handle();
  assert.deepEqual([empty.instance, empty.refCount, empty.GetUseCount(), empty.toBool(), empty.GetPtr()], [null, null, 0, false, null]);
  empty.destroy(); new Handle(null).destroy(); // nothing to release

  // explicit Handle(T* aPtr): the first handle of an object creates its reference count and fills ISerializable::ref
  const a = new Res('a');
  const h1 = new Handle(a);
  assert.deepEqual([h1.instance, h1.GetUseCount(), h1.refCount.weakRefs, a.ref.instance, a.ref.refCount === h1.refCount], [a, 1, 2, a, true]);
  assert.deepEqual([h1.toBool(), h1.GetPtr(), h1.ptr(), h1.deref(), h1.toPtr(), h1.toHandle() === h1], [true, a, a, a, a, true]);
  const h2 = new Handle(h1), h3 = h1.clone(); // Handle(const Handle&)
  assert.deepEqual([h1.GetUseCount(), h2.instance, h3.refCount === h1.refCount], [3, a, true]);
  assert.ok(h1.eq(h2)); assert.ok(h1.eq(a)); assert.ok(h1.ne(empty)); assert.ok(empty.eq(null));
  const h4 = Handle.movedFrom(h3); // Handle(Handle&&): the pointer changes hands, the count does not
  assert.deepEqual([h1.GetUseCount(), h3.instance, h3.refCount, h4.instance], [3, null, null, a]);
  h3.destroy(); assert.equal(h1.GetUseCount(), 3);
  const again = new Handle(a); // a second Handle(T*) shares the count found in ISerializable::ref
  assert.equal(again.refCount, h1.refCount); assert.equal(h1.GetUseCount(), 4);
  again.destroy(); assert.equal(h1.GetUseCount(), 3);

  // operator= is copy-and-swap: the old target loses a reference
  const b = new Res('b');
  const hb = new Handle(b), other = new Handle(b);
  assert.equal(hb.GetUseCount(), 2);
  assert.equal(other.assign(h1), other);
  assert.deepEqual([other.instance, h1.GetUseCount(), hb.GetUseCount()], [a, 4, 1]);
  assert.equal(other.assign(other), other); assert.equal(h1.GetUseCount(), 4, 'self-assignment keeps the count');
  const moved = new Handle(b);
  moved.moveAssign(other); // takes other's reference, releases its own
  assert.deepEqual([moved.instance, other.instance, h1.GetUseCount(), hb.GetUseCount()], [a, null, 4, 1]);
  moved.Reset(); assert.deepEqual([moved.instance, h1.GetUseCount()], [null, 3]);
  moved.Reset(b); assert.deepEqual([moved.instance, hb.GetUseCount()], [b, 2]);
  moved.Swap(h4); assert.deepEqual([moved.instance, h4.instance], [a, b]);
  moved.destroy(); h4.destroy();
  assert.deepEqual([h1.GetUseCount(), hb.GetUseCount()], [2, 1]);

  // WeakHandle: does not keep the object alive; Lock() gives a handle while one exists
  const w1 = new WeakHandle(h1); // WeakHandle(const Handle<T>&)
  assert.deepEqual([w1.instance, w1.refCount === h1.refCount, h1.refCount.weakRefs, h1.GetUseCount(), w1.Expired(), w1.toBool()], [a, true, 3, 2, false, true]);
  const w2 = new WeakHandle(w1), w3 = w1.clone(), w4 = WeakHandle.movedFrom(w3);
  assert.deepEqual([h1.refCount.weakRefs, w3.instance, w4.instance], [5, null, a]);
  w3.destroy(); assert.equal(h1.refCount.weakRefs, 5, 'a moved-from weak handle releases nothing');
  assert.equal(w1.toWeakHandle(), w1);
  const locked = w1.Lock();
  assert.ok(locked instanceof Handle); assert.deepEqual([locked.instance, h1.GetUseCount()], [a, 3]);
  const converted = w1.toHandle(); assert.equal(h1.GetUseCount(), 4); converted.destroy(); locked.destroy();
  const fromWeak = new Handle(w2); assert.equal(h1.GetUseCount(), 3); fromWeak.destroy(); // Handle(const WeakHandle<T>&)
  const wb = new WeakHandle(hb);
  wb.assign(h1); // operator=(const Handle<T>&)
  assert.deepEqual([wb.instance, h1.refCount.weakRefs, hb.refCount.weakRefs], [a, 6, 2]);
  wb.assign(w1); assert.equal(h1.refCount.weakRefs, 6);
  wb.moveAssign(w4); assert.deepEqual([wb.instance, w4.instance, h1.refCount.weakRefs], [a, null, 5]);
  wb.Reset(); assert.deepEqual([wb.instance, h1.refCount.weakRefs], [null, 4]);
  wb.Swap(w2); assert.deepEqual([wb.instance, w2.instance], [a, null]);
  wb.destroy(); w2.destroy();
  assert.equal(h1.refCount.weakRefs, 3);

  // the last handle destroys the object when the object allows it
  const count = h1.refCount;
  h2.destroy(); assert.deepEqual([a.destroyed, count.strongRefs], [0, 1]);
  h1.destroy();
  assert.deepEqual([a.destroyed, count.strongRefs, h1.instance, h1.refCount], [1, 0, null, null], '~Handle: DecRef, CanBeDestructed, Destroy');
  assert.equal(w1.Expired(), true); assert.equal(w1.toBool(), false);
  const dead = w1.Lock(); assert.deepEqual([dead.instance, dead.refCount], [null, null], 'an expired weak handle locks to an empty handle');
  assert.equal(new Handle(w1).instance, null);
  w1.destroy();
  // an object that says it cannot be destructed is left alone
  b.destructible = false;
  hb.destroy();
  assert.equal(b.destroyed, 0); assert.equal(hb.instance, b, 'Destroy() did not run');
  // Handle supports only ISerializable types
  const plain = new SharedPtr({not: 'serializable'});
  const wrong = new Handle(); wrong.instance = plain.instance; wrong.refCount = plain.refCount;
  assert.throws(() => wrong.destroy(), /Handle only supports types that inherit from ISerializable/);
  const wrongWeak = new WeakHandle(); wrongWeak.instance = plain.instance; wrongWeak.refCount = plain.refCount;
  assert.throws(() => wrongWeak.destroy(), /WeakHandle only supports types that inherit from ISerializable/);

  // MakeHandle<T>(args...) is Handle<T>(Memory::New<T>(args...)): T must name its allocator
  assert.throws(() => MakeHandle(Res, 'x'), /New<Res>: the type is not new-compatible/);
  class Pooled extends Res {}
  Pooled.AllocatorType = EngineAllocator;
  const live = localVaultStats().liveBytes;
  const made = MakeHandle(Pooled, 'made');
  assert.ok(made.instance instanceof Pooled); assert.equal(made.instance.name, 'made'); assert.equal(made.GetUseCount(), 1);
  assert.ok(localVaultStats().liveBytes > live);
  const object = made.instance;
  made.destroy();
  assert.equal(object.destroyed, 1);
});

test('RawBuffer and TDataBuffer', () => {
  assert.deepEqual([RawBufferAllocator, RawBuffer, DataBuffer, DeferredDataBuffer, DeferredDataBufferCopyToken].map(c => L.sizeOf(c)), [0x10, 0x20, 0x28, 0x58, 0x38]);
  assert.equal(RawBuffer.AllocatorType, EngineAllocator);
  const empty = new RawBuffer();
  assert.deepEqual([empty.data, empty.size, empty.alignment, empty.allocator, empty.toBool(), empty.GetAllocator()], [null, 0, 8, [0n, 0n], false, null]);
  empty.Resize(8); empty.Clear(); empty.destroy(); assert.equal(empty.data, null, 'nothing to resize or free without data and an allocator');
  // RawBuffer(void*, uint32_t, uint32_t): a view of memory someone else owns
  const foreign = new Uint8Array(4);
  const view = new RawBuffer(foreign, 4, 16);
  assert.deepEqual([view.data, view.size, view.alignment, view.toBool()], [foreign, 4, 16, true]);
  view.Clear(); assert.equal(view.data, foreign, 'no allocator: the memory is not freed');

  // Initialize allocates from the engine allocator by default and remembers the allocator
  const live = localVaultStats().liveBytes;
  const buffer = new RawBuffer();
  buffer.Initialize(null, 24, 16);
  assert.deepEqual([buffer.size, buffer.alignment, buffer.data.size, buffer.GetAllocator(), localVaultStats().liveBytes - live], [24, 16, 24, EngineAllocator.Get(), 24n]);
  assert.ok(buffer.allocator[0] instanceof RawBufferAllocator); assert.ok(buffer.GetAllocator() instanceof IAllocator);
  const first = buffer.data;
  buffer.Initialize(ScriptAllocator.Get(), 100); assert.equal(buffer.data, first, 'a buffer that has data is not initialised again');
  buffer.Resize(64);
  assert.deepEqual([buffer.size, buffer.data.size, first.freed, localVaultStats().liveBytes - live], [64, 64, true, 64n]);
  // RawBuffer(RawBuffer&&) and operator=(RawBuffer&&)
  const taken = RawBuffer.movedFrom(buffer);
  assert.deepEqual([taken.size, taken.GetAllocator(), buffer.data, buffer.size, buffer.alignment, buffer.GetAllocator()], [64, EngineAllocator.Get(), null, 0, 8, null]);
  const target = new RawBuffer(); target.Initialize(ScriptAllocator.Get(), 8);
  const old = target.data;
  assert.equal(target.moveAssign(taken), target);
  assert.deepEqual([target.size, target.GetAllocator(), taken.data, old.freed], [64, EngineAllocator.Get(), null, true], 'the previous memory is freed by its own allocator');
  const swapA = new RawBuffer(foreign, 4), swapB = new RawBuffer(null, 0, 32);
  swapA.Swap(swapB); assert.deepEqual([swapA.data, swapA.alignment, swapB.data, swapB.size], [null, 32, foreign, 4]);
  target.destroy(); // ~RawBuffer(): Clear()
  assert.deepEqual([target.data, target.size, localVaultStats().liveBytes], [null, 0, live]);
  // RawBufferAllocator without an allocator does nothing
  const none = new RawBufferAllocator(null);
  assert.deepEqual([none.ReallocAligned(foreign, 8, 8), none.Free(foreign), none.GetAllocator()], [null, undefined, null]);

  // TDataBuffer<T>: the bytes of the buffer seen as T
  assert.throws(() => new TDataBuffer().Size(), /TDataBuffer is a class template: construct TDataBuffer\.of\(T\)/);
  const Typed = TDataBuffer.of('uint32_t');
  assert.equal(Typed, TDataBuffer.of('uint32_t')); assert.equal(Typed.name, 'TDataBuffer<uint32_t>');
  const typed = new Typed();
  assert.ok(typed instanceof DataBuffer); assert.deepEqual([typed.Size(), typed.IsEmpty(), typed.Begin(), typed.End(), typed.begin(), typed.end()], [0, true, null, null, null, null]);
  const bytes = new Uint8Array(14);
  new DataView(bytes.buffer).setUint32(0, 11, true); new DataView(bytes.buffer).setUint32(4, 22, true); new DataView(bytes.buffer).setUint32(8, 33, true);
  typed.buffer.data = bytes; typed.buffer.size = 14;
  assert.deepEqual([typed.Size(), typed.IsEmpty(), typed.At(1), typed.get(2), typed.Front(), typed.Back(), typed.deref(), typed.ptr()], [3, false, 22, 33, 11, 33, 11, 11], 'the two bytes left over are not an element');
  typed.set(1, 0xDEADBEEF); assert.equal(new DataView(bytes.buffer).getUint32(4, true), 0xDEADBEEF);
  assert.deepEqual([...typed], [11, 0xDEADBEEF, 33]);
  assert.equal(typed.Begin().value, 11); assert.equal(typed.End().sub(typed.Begin()), 3.5, 'End() is data + size bytes: three and a half elements');
});

test('DeferredDataBuffer: loading is a job of the game; the tokens wait for it', () => {
  const buffer = new DeferredDataBuffer();
  assert.deepEqual([buffer.raw.instance, buffer.unk30, buffer.state, buffer.unk50, buffer.temp.size], [null, null, DeferredDataBufferState.Unloaded, 0, 0]);
  assert.deepEqual({...DeferredDataBufferState}, {Unloaded: 0, Loading: 1, Loaded: 2});
  assert.deepEqual([L.offsetOf(DeferredDataBuffer, 'raw'), L.offsetOf(DeferredDataBuffer, 'state'), L.offsetOf(DeferredDataBuffer, 'lock')], [0x20, 0x54, 0x55]);
  assert.equal(DeferredDataBufferToken.LoadedCallback, Callback); assert.equal(DeferredDataBufferCopyToken.LoadedCallback, Callback); assert.equal(DeferredDataBufferToken.AllocatorType, EngineAllocator);
  needsEngine(() => buffer.LoadAsync(), 'DeferredDataBuffer_LoadAsync');
  needsEngine(() => buffer.LoadCopyAsync(), 'DeferredDataBuffer_LoadRefAsync');

  // the job system of this test
  let acquired = 0;
  fake('JobInternalHandle_Acquire', () => { const internal = new JobInternalHandle(); internal.unk1C = 1; internal.unk00 = BigInt(++acquired); return internal; });
  fake('JobHandle_dtor', aHandle => { aHandle.internal.unk1C--; aHandle.internal = null; });
  fake('JobHandle_Join');
  fake('JobQueue_ctor_FromParams', aThis => aThis); fake('JobQueue_dtor'); fake('JobQueue_SyncWait');
  const group = Object.create(JobGroup.prototype); L.zeroInit(group, JobGroup);
  const pending = [];
  engine.implement(AddressHashes.JobDispatcher, {value: {}}, 'JobDispatcher', NOTE);
  fake('JobDispatcher_DispatchJob', (aDispatcher, aJob) => { pending.push(aJob); return 0; }); // runs later, like a worker thread
  tls.setThreadBlock(new TLS());

  // LoadAsync(): the game starts the job; the token keeps the buffer and its own reference to the job
  let loadingJob = null;
  fake('DeferredDataBuffer_LoadAsync', (aThis, aJob, a3) => { loadingJob = aJob.internal; aThis.state = DeferredDataBufferState.Loading; return aJob; });
  const token = buffer.LoadAsync();
  assert.ok(token instanceof SharedPtr && token.ptr() instanceof DeferredDataBufferToken);
  assert.deepEqual([token.ptr().buffer, token.ptr().job.internal, loadingJob.unk1C, token.GetUseCount()], [buffer, loadingJob, 1, 1], 'the local JobHandle is released, the token holds one');
  assert.deepEqual(log.splice(0).map(e => e[0]), ['JobInternalHandle_Acquire', 'DeferredDataBuffer_LoadAsync', 'JobHandle_dtor']);
  // OnLoaded(callback): a queue waits for the loading job, then runs the callback with the buffer
  const loaded = [];
  token.ptr().OnLoaded(aBuffer => { loaded.push(aBuffer); });
  const steps = log.splice(0).map(e => e[0]);
  assert.deepEqual(steps, ['JobInternalHandle_Acquire', 'JobInternalHandle_Acquire', 'JobQueue_ctor_FromParams', 'JobHandle_Join', 'JobDispatcher_DispatchJob', 'JobQueue_SyncWait', 'JobQueue_dtor',
    'JobHandle_dtor', 'JobHandle_dtor'], 'JobQueue jobQueue; Wait(job); Dispatch(closure); ~JobQueue()');
  assert.equal(loadingJob.unk1C, 2, 'the closure holds a copy of the token, with its own reference to the job');
  assert.deepEqual(loaded, []);
  const job = pending.shift();
  job.handler(job.target, group); // the dispatcher runs the job
  assert.deepEqual(loaded, [buffer]);
  assert.equal(loadingJob.unk1C, 1, 'the closure is deleted after it ran: its copy of the token releases the job');
  // copies and moves of a token
  const copy = token.ptr().clone();
  assert.deepEqual([copy.buffer, copy.job.internal, loadingJob.unk1C], [buffer, loadingJob, 2]);
  const movedToken = DeferredDataBufferToken.movedFrom(copy);
  assert.deepEqual([movedToken.job.internal, copy.job.internal, loadingJob.unk1C], [loadingJob, null, 2]);
  movedToken.destroy(); copy.destroy(); assert.equal(loadingJob.unk1C, 1);
  token.destroy();
  assert.equal(loadingJob.unk1C, 0, 'the last token releases the job');

  // LoadCopyAsync(): the game returns the token
  log.length = 0;
  fake('ResourceToken_DestructUnk38');
  let made = null;
  fake('DeferredDataBuffer_LoadRefAsync', (aThis, aToken, a3, a4) => {
    made = Memory.New(EngineAllocator, DeferredDataBufferCopyToken);
    made.job = new JobHandle();
    const owner = new SharedPtr(made); made.self.assign(owner);
    aToken.moveAssign(owner);
    return aToken;
  });
  const copyToken = buffer.LoadCopyAsync();
  assert.ok(copyToken instanceof SharedPtr); assert.equal(copyToken.ptr(), made);
  const call = log.find(e => e[0] === 'DeferredDataBuffer_LoadRefAsync');
  assert.deepEqual([call[1], call[2], call[3], call[4]], [buffer, copyToken, 0, false]);
  log.length = 0;
  const seen = [];
  made.OnLoaded(aToken => { seen.push(aToken.ptr()); });
  assert.deepEqual(log.splice(0).map(e => e[0]), ['JobInternalHandle_Acquire', 'JobInternalHandle_Acquire', 'JobQueue_ctor_FromParams', 'JobHandle_Join', 'JobDispatcher_DispatchJob', 'JobQueue_SyncWait',
    'JobQueue_dtor', 'JobHandle_dtor', 'JobHandle_dtor']);
  assert.equal(copyToken.GetUseCount(), 2, 'the closure locked the token');
  const copyJob = pending.shift();
  copyJob.handler(copyJob.target, group);
  assert.deepEqual(seen, [made]); assert.equal(copyToken.GetUseCount(), 1);
  log.length = 0;
  copyToken.destroy(); // ~DeferredDataBufferCopyToken(): the game destructs unk28, then the members go
  assert.equal(log[0][0], 'ResourceToken_DestructUnk38'); assert.equal(log[0][1].value, null, 'a pointer to unk28');
  assert.deepEqual(log.slice(1).map(e => e[0]), ['JobHandle_dtor']);
  tls.setThreadBlock(null);
});

test('ResourceLoader, ResourceToken and ResourceBank ask the game', () => {
  assert.deepEqual([L.sizeOf('ResourceToken<>'), L.sizeOf(ResourceRequest), L.sizeOf(ResourceBankEntry), L.sizeOf(ResourceCacheEntry), L.sizeOf(ResourceBank), L.sizeOf(ResourceLoader)],
    [0x60, 0x30, 0x18, 0x18, 0xA0, 0x80]);
  assert.deepEqual(['resource', 'unk38', 'path', 'job', 'finished', 'error'].map(m => L.offsetOf('ResourceToken<>', m)), [0x28, 0x38, 0x48, 0x50, 0x58, 0x5C]);
  assert.equal(ResourceToken.LoadedCallback, FlexCallback); assert.equal(ResourceToken.AllocatorType, EngineAllocator);
  // ResourceRequest: the member initialisers
  const request = new ResourceRequest();
  assert.deepEqual([request.path.hash, request.unk08, request.unk10, request.disablePreInitialization, request.disableImports, request.disablePostLoad, request.updateCache, request.unk18, request.unk19,
    request.archiveHandle, request.unk24, request.unk28], [0n, 0n, false, false, false, false, false, false, true, -1, 0, 0n]);
  assert.deepEqual([...request.unk1A], [0, 0, 0, 0, 0, 0]);

  // a token: created by the loader; its state is three flags
  log.length = 0;
  const token = new ResourceToken();
  assert.deepEqual(log.splice(0).map(e => e[0]), ['JobInternalHandle_Acquire'], 'the JobHandle member');
  assert.deepEqual([token.IsLoaded(), token.IsFailed(), token.IsFinished(), token.Get(), token.toPtr()], [false, false, false, token.resource, null]);
  token.finished = 1; assert.deepEqual([token.IsLoaded(), token.IsFailed(), token.IsFinished()], [true, false, true]);
  token.error = 1; assert.deepEqual([token.IsLoaded(), token.IsFailed(), token.IsFinished()], [false, true, true]);
  token.finished = 0; assert.deepEqual([token.IsLoaded(), token.IsFailed(), token.IsFinished()], [false, true, true]);
  const resource = new Res('resource');
  token.resource.Reset(resource); assert.equal(token.toPtr(), resource);
  needsEngine(() => token.Fetch(), 'ResourceToken_Fetch'); needsEngine(() => token.OnLoaded(null), 'ResourceToken_OnLoaded');
  fake('ResourceToken_Fetch', aThis => aThis.resource); fake('ResourceToken_OnLoaded'); fake('ResourceToken_CancelUnk38');
  assert.equal(token.Fetch(), token.resource); assert.deepEqual(log.splice(0), [['ResourceToken_Fetch', token]]);
  const callback = new FlexCallback(() => {});
  token.OnLoaded(callback); // JobHandle handle{}; func(this, &handle, &aCallback); ~JobHandle
  const steps = log.splice(0);
  assert.deepEqual(steps.map(e => e[0]), ['JobInternalHandle_Acquire', 'ResourceToken_OnLoaded', 'JobHandle_dtor']);
  assert.deepEqual([steps[1][1], steps[1][2] instanceof JobHandle, steps[1][3]], [token, true, callback]);
  // ~ResourceToken(): a finished token is only destructed; an unfinished one is cancelled first
  token.unk38 = {the: 'unk38'};
  token.destroy();
  let ended = log.splice(0);
  assert.deepEqual(ended.map(e => e[0]), ['ResourceToken_DestructUnk38', 'JobHandle_dtor']); assert.deepEqual(ended[0][1].value, {the: 'unk38'});
  assert.equal(resource.destroyed, 1, 'the resource handle is released with the token');
  const unfinished = new ResourceToken(); unfinished.unk38 = 'pending'; log.length = 0;
  unfinished.destroy();
  ended = log.splice(0);
  assert.deepEqual(ended.map(e => e[0]), ['ResourceToken_CancelUnk38', 'ResourceToken_DestructUnk38', 'JobHandle_dtor']); assert.equal(ended[0][1], 'pending');

  // the loader
  needsEngine(() => ResourceLoader.Get(), 'ResourceLoader');
  const loader = new ResourceLoader();
  assert.deepEqual([loader.tokens.size, loader.failed.Size(), loader.bank.GetPtr(), loader.unk50], [0, 0, null, 0n]);
  engine.implement(AddressHashes.ResourceLoader, {value: loader}, 'ResourceLoader', NOTE);
  assert.equal(ResourceLoader.Get(), loader);
  const path = new ResourcePath('base\\characters\\player.ent');
  needsEngine(() => loader.LoadAsync(path), 'ResourceLoader_IssueLoadingRequestByPath');
  needsEngine(() => loader.LoadAsync(request), 'ResourceLoader_IssueLoadingRequest');
  needsEngine(() => loader.FindToken(path), 'ResourceLoader_FindTokenFast');
  const issue = (aThis, aToken, aWhat) => { const made = new ResourceToken(); made.path = new ResourcePath(aWhat instanceof ResourceRequest ? aWhat.path : aWhat); aToken.moveAssign(new SharedPtr(made)); return 0n; };
  fake('ResourceLoader_IssueLoadingRequestByPath', issue); fake('ResourceLoader_IssueLoadingRequest', issue);
  let lockDuringFind = null;
  fake('ResourceLoader_FindTokenFast', (aThis, aToken, aPath) => { lockDuringFind = aThis.tokenLock.state; return 0n; });
  log.length = 0;
  const byPath = loader.LoadAsync(path);
  assert.ok(byPath instanceof SharedPtr && byPath.ptr() instanceof ResourceToken); assert.equal(byPath.ptr().path.hash, path.hash);
  let call = log.find(e => e[0] === 'ResourceLoader_IssueLoadingRequestByPath');
  assert.deepEqual([call[1], call[2], call[3].hash], [loader, byPath, path.hash]); assert.notEqual(call[3], path, 'the path is passed by value');
  assert.equal(loader.LoadAsync('base\\worlds\\city.streamingsector').ptr().path.hash, new ResourcePath('base\\worlds\\city.streamingsector').hash, 'a string converts to a ResourcePath');
  request.path = new ResourcePath(path); log.length = 0;
  const byRequest = loader.LoadAsync(request);
  call = log.find(e => e[0] === 'ResourceLoader_IssueLoadingRequest');
  assert.deepEqual([call[1], call[2], call[3]], [loader, byRequest, request], 'the request is passed by reference');
  const found = loader.FindToken(path);
  assert.ok(found instanceof SharedPtr); assert.equal(found.ptr(), null);
  assert.notEqual(lockDuringFind, 0, 'FindToken holds the token lock for reading'); assert.equal(loader.tokenLock.state, 0, 'and releases it');

  // the resource bank
  const bank = new ResourceBank();
  needsEngine(() => bank.GetResource(path), 'ResourceBank_GetResource');
  const banked = new Res('banked');
  fake('ResourceBank_GetResource', (aThis, aOut, aPath) => { aOut.Reset(banked); return 0n; });
  const got = bank.GetResource(path);
  assert.ok(got instanceof Handle); assert.equal(got.instance, banked);
  assert.deepEqual([L.offsetOf(ResourceBank, 'resolvedPathMap'), L.offsetOf(ResourceBank, 'resourceCache1'), L.offsetOf(ResourceBank, 'resourceCacheShutdown'), L.offsetOf(ResourceBank, 'resourceSwapList')], [0x30, 0x60, 0x84, 0x90]);
});

test('ResourceReference and ResourceAsyncReference', () => {
  assert.deepEqual([L.sizeOf('ResourceReference<>'), L.sizeOf('ResourceAsyncReference<>'), L.offsetOf('ResourceReference<>', 'token')], [0x18, 0x8, 0x8]);
  assert.equal(References.Ref, ResourceReference); assert.equal(References.RaRef, ResourceAsyncReference);
  const path = new ResourcePath('base\\gameplay\\item.ent');
  log.length = 0;

  // ResourceReference() = default: no path, no token, nothing asked of the loader
  const empty = new ResourceReference();
  assert.deepEqual([empty.path.hash, empty.token.toBool(), empty.IsLoaded(), empty.IsFailed()], [0n, false, false, false]); assert.deepEqual(log, []);
  // ResourceReference(ResourcePath): starts loading at once
  const ref = new ResourceReference(path);
  assert.equal(log.filter(e => e[0] === 'ResourceLoader_IssueLoadingRequestByPath').length, 1);
  const token = ref.token.ptr();
  assert.ok(token instanceof ResourceToken); assert.deepEqual([ref.path.hash, token.path.hash, ref.IsLoaded(), ref.IsFailed()], [path.hash, path.hash, false, false]);
  log.length = 0;
  assert.equal(ref.LoadAsync(), true); assert.deepEqual(log, [], 'a reference that has a token does not ask again');
  token.error = 1; assert.equal(ref.LoadAsync(), false); assert.equal(ref.IsFailed(), true); token.error = 0;
  // Load(): fetch and report
  const resource = new Res('loaded');
  engine.RED4ext_ResolveAddress(AddressHashes.ResourceToken_Fetch); // (registered by the test above)
  assert.equal(ref.Load(), false); assert.deepEqual(log.splice(0), [['ResourceToken_Fetch', token]]);
  token.resource.Reset(resource); token.finished = 1;
  assert.equal(ref.Load(), true); assert.equal(ref.IsLoaded(), true); log.length = 0;
  assert.equal(ref.Fetch(), token.resource); assert.deepEqual(log.splice(0), [['ResourceToken_Fetch', token]]);
  assert.equal(ref.Get(), token.resource); assert.equal(ref.Get().instance, resource);
  // a default reference loads on first use
  const lazy = new ResourceReference(); lazy.path = new ResourcePath(path);
  assert.equal(lazy.Fetch().instance, null);
  assert.deepEqual(log.splice(0).map(e => e[0]).filter(n => n.startsWith('Resource')), ['ResourceLoader_IssueLoadingRequestByPath', 'ResourceToken_Fetch']);
  const lazyLoad = new ResourceReference(); assert.equal(lazyLoad.Load(), false); assert.ok(lazyLoad.token.toBool());
  const lazyAsync = new ResourceReference(); assert.equal(lazyAsync.LoadAsync(), true); assert.ok(lazyAsync.token.toBool());

  // copies share the token; a move takes it and clears the source path
  const copy = new ResourceReference(ref), cloned = ref.clone();
  assert.deepEqual([copy.token.ptr(), copy.path.hash, ref.token.GetUseCount(), cloned.token.ptr()], [token, path.hash, 3, token]); assert.notEqual(copy.path, ref.path);
  const moved = ResourceReference.movedFrom(cloned);
  assert.deepEqual([moved.token.ptr(), moved.path.hash, cloned.token.ptr(), cloned.path.hash, ref.token.GetUseCount()], [token, path.hash, null, 0n, 3]);
  assert.equal(empty.assign(ref), empty); assert.deepEqual([empty.token.ptr(), empty.path.hash, ref.token.GetUseCount()], [token, path.hash, 4]);
  const target = new ResourceReference();
  assert.equal(target.moveAssign(moved), target);
  assert.deepEqual([target.token.ptr(), target.path.hash, moved.token.ptr(), moved.path.hash, ref.token.GetUseCount()], [token, path.hash, null, path.hash, 4], 'operator=(&&) leaves the source path');
  target.Reset(); assert.deepEqual([target.path.hash, target.token.ptr(), ref.token.GetUseCount()], [0n, null, 3]);
  for (const r of [copy, empty]) r.destroy(); // ~ResourceReference(): the token reference
  assert.equal(ref.token.GetUseCount(), 1);
  log.length = 0;
  ref.destroy();
  assert.deepEqual(log.map(e => e[0]), ['ResourceToken_DestructUnk38', 'JobHandle_dtor'], 'the last reference destroys the token');
  assert.equal(resource.destroyed, 1);

  // ResourceAsyncReference: only a path, until it is resolved
  const none = new ResourceAsyncReference(); assert.equal(none.path.hash, 0n);
  const async = new ResourceAsyncReference(path), same = new ResourceAsyncReference(async), other = new ResourceAsyncReference('base\\other.ent');
  assert.ok(async.eq(same)); assert.ok(!async.ne(same)); assert.ok(async.ne(other)); assert.notEqual(same.path, async.path);
  assert.ok(async.clone().eq(async));
  const taken = ResourceAsyncReference.movedFrom(same);
  assert.deepEqual([taken.path.hash, same.path.hash], [path.hash, 0n], 'the move clears the source path');
  assert.equal(none.assign(other), none); assert.ok(none.eq(other));
  assert.equal(none.moveAssign(async), none); assert.ok(none.eq(async)); assert.equal(async.path.hash, path.hash);
  log.length = 0;
  const resolved = async.Resolve(); // {path}: a ResourceReference, which starts loading
  assert.ok(resolved instanceof ResourceReference); assert.equal(resolved.path.hash, path.hash); assert.ok(resolved.token.toBool());
  assert.equal(log.filter(e => e[0] === 'ResourceLoader_IssueLoadingRequestByPath').length, 1);
});
