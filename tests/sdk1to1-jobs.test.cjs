'use strict';
// JobQueue.hpp + JobQueue-inl.hpp, Detail/JobQueue.hpp, Detail/Function.hpp, TLS.hpp.
// The job dispatcher is engine code. The descriptors and the closures are code of the SDK: they are tested with a
// dispatcher written here, registered behind the address hashes the SDK calls.
const test = require('node:test');
const assert = require('node:assert/strict');

const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const engine = require('../sdk/runtime/engine.js');
const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
const {RelocationError} = S('Relocation.js');
const {FNV1a32} = S('Hashing/FNV1a.js');
const {TLS, $js: tls} = S('TLS.js');
const {Detail} = S('Detail/JobQueue.js');
const {Detail: {IsClosure, UnboundFunctionPtr, MemberFunctionPtr}} = S('Detail/Function.js');
const {$js: {localVaultStats}} = S('Memory/Vault.js');
const J = S('JobQueue.js');
const {JobInternals, JobFamily, JobParamSet, JobInternalHandle, JobHandle, JobGroup, JobInstance, JobClosure, ParallelJobInstance, ParallelJobClosure, JobQueue} = J;

const NOTE = 'tests/sdk1to1-jobs.test.cjs';
// the engine creates job groups (the constructors of JobGroup are deleted)
function engineGroup(unk02) {
  const group = Object.create(JobGroup.prototype);
  L.zeroInit(group, JobGroup);
  group.params.unk02 = unk02;
  return group;
}

test('job descriptors are plain data', () => {
  const family = new JobFamily();
  assert.deepEqual({...family}, {name: '', unk08: 'src', unk10: 'func', unk18: 1, unk1C: 0, unk20: 0, unk24: 0, hash: FNV1a32(''), unk2C: 0, unk30: 0, unk34: 1, unk38: 0, unk3C: 0});
  assert.equal(family.hash, 0x811C9DC5); // the FNV-1a offset basis: the hash of the empty string
  assert.equal(new JobFamily('Physics').hash, FNV1a32('Physics')); assert.equal(new JobFamily('Physics').name, 'Physics');

  const params = new JobParamSet();
  assert.deepEqual({...params}, {unk00: 0, unk01: 0, unk02: 255});
  params.unk00 = 3; params.unk02 = 9;
  const copy = params.clone();
  assert.notEqual(copy, params); assert.deepEqual({...copy}, {unk00: 3, unk01: 0, unk02: 9});
  assert.equal(new JobParamSet().assign(params).unk00, 3);

  const handler = () => {}, target = {}, finisher = () => {};
  const instance = new JobInstance(handler, target, family);
  assert.deepEqual([instance.handler, instance.target, instance.family, instance.unk18], [handler, target, family, 0n]);

  // ParallelJobInstance(handler, finisher, primary, jobSize, batchSize, family): no secondary target
  const one = new ParallelJobInstance(handler, finisher, target, 100, 8, family);
  assert.deepEqual([one.handleFunc, one.finishFunc, one.primaryTarget, one.secondaryTarget, one.jobSize, one.batchSize, one.family, one.unk08, one.unk38],
    [handler, finisher, target, null, 100, 8, family, 0n, 0n]);
  // ParallelJobInstance(handler, finisher, primary, secondary, jobSize, batchSize, family)
  const second = {};
  const two = new ParallelJobInstance(handler, finisher, target, second, 2 ** 32 + 5, 0, family);
  assert.equal(two.secondaryTarget, second); assert.equal(two.jobSize, 5, 'uint32_t'); assert.equal(two.batchSize, 0); assert.equal(two.family, family);

  assert.throws(() => new JobGroup(), /JobGroup cannot be constructed: its constructors are deleted upstream/);
  assert.deepEqual([JobFamily, JobParamSet, JobInternalHandle, JobHandle, JobGroup, JobInstance, ParallelJobInstance, JobQueue].map(c => L.sizeOf(c)),
    [0x40, 0x3, 0x28, 0x8, 0x38, 0x20, 0x40, 0x38]);
  assert.equal(L.offsetOf(JobInternalHandle, 'params'), 0x21); assert.equal(L.offsetOf(JobGroup, 'params'), 0x30);
  assert.equal(L.offsetOf(JobQueue, 'captured'), 0x30); assert.equal(L.offsetOf(ParallelJobInstance, 'family'), 0x30);
  assert.deepEqual([L.sizeOf(TLS), L.offsetOf(TLS, 'jobParam')], [0x19B, 0x19A]);
});

test('Detail: the closure concepts count parameters, or read the declared signature', () => {
  assert.ok(IsClosure(() => {})); assert.ok(IsClosure({call() {}})); assert.ok(!IsClosure({})); assert.ok(!IsClosure(null)); assert.ok(!IsClosure(5));
  assert.equal(typeof UnboundFunctionPtr, 'string'); assert.equal(typeof MemberFunctionPtr, 'string');
  const f0 = () => {}, f1 = a => a, f2 = (a, b) => [a, b], f3 = (a, b, c) => [a, b, c], f4 = (a, b, c, d) => d;
  const names = ['IsJobHandlerWithNoParams', 'IsJobHandlerWithGroupParam', 'IsJobHandlerWithIndexParam', 'IsJobHandlerWithIndexAndGroupParams',
    'IsJobHandlerWithRangeParams', 'IsJobHandlerWithRangeAndGroupParams', 'IsAnyRegularJobHandler', 'IsAnyParallelJobHandler', 'IsAnyParallelJobFinisher'];
  const row = f => names.map(n => Detail[n](f) ? 1 : 0).join('');
  // a JS function is a generic closure: it satisfies every concept that has its number of parameters
  assert.equal(row(f0), '100000111');
  assert.equal(row(f1), '011000111');
  assert.equal(row(f2), '000110011');
  assert.equal(row(f3), '000001010');
  assert.equal(row(f4), '000000000');
  assert.equal(row({}), '000000000'); assert.equal(row(null), '000000000');
  // an object with a call operator counts by the parameters of call()
  assert.equal(row({call(a, b, c) { return [a, b, c]; }}), '000001010');
  // `signature` pins the C++ parameter types
  const indexAndGroup = (i, group) => [i, group]; indexAndGroup.signature = ['uint32_t', 'const JobGroup&'];
  assert.equal(row(indexAndGroup), '000100011');
  const range = (from, to) => [from, to]; range.signature = ['uint32_t', 'uint32_t'];
  assert.equal(row(range), '000010010');
  const index = i => i; index.signature = ['uint32_t'];
  assert.equal(row(index), '001000011');
  const group = g => g; group.signature = ['const RED4ext::JobGroup &'];
  assert.equal(row(group), '010000111');
  const other = x => x; other.signature = ['float'];
  assert.equal(row(other), '000000000');
});

test('without the engine nothing reaches the dispatcher', () => {
  assert.throws(() => new JobHandle(), e => e instanceof RelocationError && e.message.includes('Detail::AddressHashes::JobInternalHandle_Acquire'));
  assert.throws(() => new JobQueue(), e => e instanceof RelocationError && e.message.includes('JobInternalHandle_Acquire'), 'the two JobHandle members are constructed first');
  assert.equal(tls.threadBlock(), null);
  assert.throws(() => JobInternals.SetLocalThreadParam(1), /TLS::Get: __readgsqword\(0x58\) reads the Windows thread environment block/);
  assert.throws(() => tls.setThreadBlock({}), /setThreadBlock expects a TLS or null/);
  // a closure allocates its target and needs nothing else; running it needs the thread block
  assert.throws(() => new JobClosure((a, b) => a + b), /JobClosure requires Detail::IsAnyRegularJobHandler<HandlerType>/);
  assert.throws(() => new ParallelJobClosure((a, b, c, d) => d, () => {}, 4, 0), /requires Detail::IsAnyParallelJobHandler<HandlerType>/);
  assert.throws(() => new ParallelJobClosure(i => i, (a, b, c) => c, 4, 0), /requires Detail::IsAnyParallelJobFinisher<FinisherType>/);
  const before = localVaultStats();
  const closure = new JobClosure(() => {});
  assert.equal(closure.handler, JobClosure.HandleTarget); assert.equal(closure.family, JobClosure.GetFamily()); assert.equal(JobClosure.GetFamily(), JobClosure.GetFamily());
  assert.notEqual(JobClosure.GetFamily(), ParallelJobClosure.GetFamily());
  assert.equal(localVaultStats().allocations, before.allocations + 1, 'Memory::New<Jobs2DataAllocator, HandlerType>');
  assert.throws(() => closure.handler(closure.target, engineGroup(1)), /TLS::Get/);
});

test('JobHandle, JobQueue and the closures against a dispatcher written in JS', () => {
  const log = [];
  const dispatcher = {name: 'the job dispatcher'};
  const group = engineGroup(7);
  const block = new TLS();
  tls.setThreadBlock(block);
  assert.equal(TLS.Get(), block);
  let acquired = 0;
  // JobInternalHandle* (*)(void*, uintptr_t)
  engine.implement(AddressHashes.JobInternalHandle_Acquire, (aThis, aUnk) => {
    log.push(['acquire', aThis, aUnk]);
    const internal = new JobInternalHandle(); internal.unk1C = 1; internal.unk00 = BigInt(++acquired);
    return internal;
  }, 'JobInternalHandle_Acquire', NOTE);
  // void (*)(JobHandle*)
  engine.implement(AddressHashes.JobHandle_dtor, aHandle => { log.push(['release', aHandle.internal.unk00]); aHandle.internal.unk1C--; aHandle.internal = null; }, 'JobHandle_dtor', NOTE);
  // void (*)(JobHandle*, const JobHandle&)
  engine.implement(AddressHashes.JobHandle_Join, (aThis, aOther) => { log.push(['join', aThis.internal.unk00, aOther.internal.unk00]); }, 'JobHandle_Join', NOTE);
  // JobQueue* (*)(JobQueue*, uint8_t, uint8_t, uint64_t)
  engine.implement(AddressHashes.JobQueue_ctor_FromParams, (aThis, a1, a2, aUnk) => { log.push(['queue', a1, a2, aUnk]); aThis.params.unk00 = a1; aThis.params.unk01 = a2; return aThis; },
    'JobQueue_ctor_FromParams', NOTE);
  // JobQueue* (*)(JobQueue*, const JobGroup&)
  engine.implement(AddressHashes.JobQueue_ctor_FromGroup, (aThis, aGroup) => { log.push(['queue from group', aGroup]); aThis.params.assign(aGroup.params); return aThis; }, 'JobQueue_ctor_FromGroup', NOTE);
  // void (*)(JobQueue*)
  engine.implement(AddressHashes.JobQueue_dtor, aThis => { log.push(['~queue', aThis.unk10.internal.unk00, aThis.unk18.internal.unk00]); }, 'JobQueue_dtor', NOTE);
  // JobHandle* (*)(JobQueue*, JobHandle*)
  engine.implement(AddressHashes.JobQueue_Capture, (aThis, aHandle) => { log.push(['capture', aHandle.internal.unk00]); aThis.captured = true; return aHandle; }, 'JobQueue_Capture', NOTE);
  // void (*)(JobQueue*)
  engine.implement(AddressHashes.JobQueue_SyncWait, aThis => { log.push(['sync wait', aThis.params.unk00]); }, 'JobQueue_SyncWait', NOTE);
  // the variable that holds the dispatcher, and uint32_t (*)(void*, const JobInstance&, uint8_t, JobInternalHandle*, JobInternalHandle*)
  engine.implement(AddressHashes.JobDispatcher, {value: dispatcher}, 'JobDispatcher', NOTE);
  engine.implement(AddressHashes.JobDispatcher_DispatchJob, (aDispatcher, aJob, aParam, a10, a18) => {
    log.push(['dispatch', aDispatcher, aParam, a10.unk00, a18.unk00, aJob.family === JobClosure.GetFamily()]);
    aJob.handler(aJob.target, group); // what the dispatcher does on a worker thread
    return 0;
  }, 'JobDispatcher_DispatchJob', NOTE);
  // void (*)(void*, const ParallelJobInstance&, uint8_t, JobInternalHandle*, JobInternalHandle*)
  engine.implement(AddressHashes.JobDispatcher_DispatchParallelJob, (aDispatcher, aJob, aParam, a10, a18) => {
    log.push(['dispatch parallel', aDispatcher, aParam, a10.unk00, a18.unk00, aJob.jobSize, aJob.batchSize, aJob.family === ParallelJobClosure.GetFamily()]);
    const batch = aJob.batchSize || 2;
    for (let from = 0; from < aJob.jobSize; from += batch) aJob.handleFunc(aJob.primaryTarget, aJob.secondaryTarget, from, Math.min(from + batch, aJob.jobSize), group);
    block.jobParam = 42;
    aJob.handleFunc(aJob.primaryTarget, aJob.secondaryTarget, 3, 3, group); // an empty batch returns at once
    assert.equal(block.jobParam, 42, 'an empty batch does not touch the thread block');
    aJob.finishFunc(aJob.primaryTarget, aJob.secondaryTarget, aJob.jobSize, group);
  }, 'JobDispatcher_DispatchParallelJob', NOTE);

  // ---- JobHandle
  const a = new JobHandle(5n);
  assert.deepEqual(log.splice(0), [['acquire', null, 5n]]);
  assert.equal(a.internal.unk1C, 1);
  const b = a.clone(); // JobHandle(const JobHandle&): shares the internal handle and counts the reference
  assert.equal(b.internal, a.internal); assert.equal(a.internal.unk1C, 2); assert.deepEqual(log, []);
  const c = JobHandle.movedFrom(b); // JobHandle(JobHandle&&): takes it, no count
  assert.equal(c.internal, a.internal); assert.equal(b.internal, null); assert.equal(a.internal.unk1C, 2);
  b.destroy(); assert.deepEqual(log, [], 'a moved-from handle has nothing to release');
  const d = new JobHandle();
  assert.deepEqual(log.splice(0), [['acquire', null, 0n]]);
  const first = a.internal, second = d.internal;
  assert.equal(d.assign(d), d); assert.deepEqual(log, [], 'self-assignment does nothing');
  d.assign(a); // operator=(const JobHandle&): releases its own, then copies
  assert.deepEqual(log.splice(0), [['release', 2n]]); assert.equal(second.unk1C, 0); assert.equal(d.internal, first); assert.equal(first.unk1C, 3);
  const e = new JobHandle(); log.length = 0;
  assert.equal(e.moveAssign(e), e); assert.deepEqual(log, []);
  e.moveAssign(d); // operator=(JobHandle&&): releases its own, then takes
  assert.deepEqual(log.splice(0), [['release', 3n]]); assert.equal(e.internal, first); assert.equal(d.internal, null); assert.equal(first.unk1C, 3);
  a.Join(c); assert.deepEqual(log.splice(0), [['join', 1n, 1n]]);
  for (const h of [a, c, e]) h.destroy();
  assert.deepEqual(log.splice(0), [['release', 1n], ['release', 1n], ['release', 1n]]); assert.equal(first.unk1C, 0);

  // ---- JobQueue(JobParamSet aParams = {}, uintptr_t aUnk = 0)
  acquired = 10;
  const queue = new JobQueue();
  assert.deepEqual(log.splice(0), [['acquire', null, 0n], ['acquire', null, 0n], ['queue', 0, 0, 0n]], 'the two JobHandle members, then the constructor of the engine');
  assert.deepEqual([queue.unk10.internal.unk00, queue.unk18.internal.unk00, queue.params.unk02, queue.captured], [11n, 12n, 255, false]);
  const given = new JobParamSet(); given.unk00 = 4; given.unk01 = 2;
  const custom = new JobQueue(given, 99n);
  assert.deepEqual(log.splice(0), [['acquire', null, 0n], ['acquire', null, 0n], ['queue', 4, 2, 99n]]);
  // ---- JobQueue(const JobGroup&)
  const fromGroup = new JobQueue(group);
  assert.deepEqual(log.splice(0), [['acquire', null, 0n], ['acquire', null, 0n], ['queue from group', group]]);
  assert.equal(fromGroup.params.unk02, 7);

  // ---- Wait and Capture
  const job = new JobHandle(); log.length = 0;
  custom.Wait(job); // unk10.Join(aJob)
  assert.deepEqual(log.splice(0), [['join', 13n, job.internal.unk00]]);
  const captured = custom.Capture(); // JobHandle handle{}; func(this, &handle); return handle;
  assert.ok(captured instanceof JobHandle);
  assert.deepEqual(log.splice(0), [['acquire', null, 0n], ['capture', captured.internal.unk00]]); assert.equal(custom.captured, true);

  // ---- Dispatch(handler): a JobClosure, then SyncWait
  const live = localVaultStats().liveBytes;
  const seen = [];
  custom.Dispatch(() => { seen.push(['no params', block.jobParam]); });
  assert.deepEqual(log.splice(0), [['dispatch', dispatcher, 4, 13n, 14n, true], ['sync wait', 4]]);
  assert.deepEqual(seen.splice(0), [['no params', 7]], 'the handler runs with the job parameter of its group in the thread block');
  assert.equal(block.jobParam, 255, 'and the parameter is reset afterwards');
  assert.equal(localVaultStats().liveBytes, live, 'Memory::Delete<AllocatorType>(aTarget) after the handler');
  custom.Dispatch(aGroup => { seen.push(['group', aGroup === group, block.jobParam]); });
  assert.deepEqual(seen.splice(0), [['group', true, 7]]); log.length = 0;
  custom.Dispatch({call(aGroup) { seen.push(['call operator', aGroup === group]); }}); // an object with operator()
  assert.deepEqual(seen.splice(0), [['call operator', true]]); log.length = 0;
  assert.throws(() => custom.Dispatch((x, y) => x + y), /JobClosure requires Detail::IsAnyRegularJobHandler/);
  assert.deepEqual(log, [], 'nothing is dispatched when the handler is not a job handler');

  // ---- Dispatch(handler, jobSize[, batchSize]): a ParallelJobClosure with an empty finisher
  custom.Dispatch(i => { seen.push(i); }, 5);
  assert.deepEqual(log.splice(0), [['dispatch parallel', null, 4, 13n, 14n, 5, 0, true], ['sync wait', 4]], 'the parallel dispatch passes nullptr as the dispatcher');
  assert.deepEqual(seen.splice(0), [0, 1, 2, 3, 4], 'an index handler is called once per element of each batch');
  assert.equal(block.jobParam, 255); assert.equal(localVaultStats().liveBytes, live, 'the handler and the finisher are deleted by FinishJob');
  custom.Dispatch((from, to) => { seen.push([from, to, block.jobParam]); }, 7, 3);
  assert.deepEqual(log.splice(0)[0].slice(5, 7), [7, 3]);
  assert.deepEqual(seen.splice(0), [[0, 3, 7], [3, 6, 7], [6, 7, 7]], 'a range handler is called once per batch');
  custom.Dispatch((from, to, aGroup) => { seen.push([from, to, aGroup === group]); }, 4, 4);
  assert.deepEqual(seen.splice(0), [[0, 4, true]]); log.length = 0;
  const indexAndGroup = (i, aGroup) => { seen.push([i, aGroup === group]); }; indexAndGroup.signature = ['uint32_t', 'const JobGroup&'];
  custom.Dispatch(indexAndGroup, 2);
  assert.deepEqual(seen.splice(0), [[0, true], [1, true]]); log.length = 0;

  // ---- Dispatch(handler, finisher, jobSize[, batchSize])
  custom.Dispatch(i => { seen.push(i); }, () => { seen.push(['finished', block.jobParam]); }, 3);
  assert.deepEqual(seen.splice(0), [0, 1, 2, ['finished', 7]]);
  assert.deepEqual(log.splice(0), [['dispatch parallel', null, 4, 13n, 14n, 3, 0, true], ['sync wait', 4]]);
  custom.Dispatch(i => { seen.push(i); }, aGroup => { seen.push(['finished with group', aGroup === group]); }, 1, 1);
  assert.deepEqual(seen.splice(0), [0, ['finished with group', true]]);
  const sizeAndGroup = (aJobSize, aGroup) => { seen.push(['finished', aJobSize, aGroup === group]); }; sizeAndGroup.signature = ['uint32_t', 'const JobGroup&'];
  custom.Dispatch(i => { seen.push(i); }, sizeAndGroup, 2);
  assert.deepEqual(seen.splice(0), [0, 1, ['finished', 2, true]]);
  assert.equal(block.jobParam, 255); assert.equal(localVaultStats().liveBytes, live);
  // FinishJob without a finisher only deletes the handler
  const lone = ParallelJobClosure.CreateTarget(i => i);
  assert.ok(localVaultStats().liveBytes > live);
  block.jobParam = 9;
  ParallelJobClosure.FinishJob(lone, null, 0, group);
  assert.equal(block.jobParam, 9); assert.equal(localVaultStats().liveBytes, live);

  // ---- ~JobQueue(): the destructor of the engine, then the members in reverse order
  log.length = 0;
  queue.destroy();
  assert.deepEqual(log.splice(0), [['~queue', 11n, 12n], ['release', 12n], ['release', 11n]]);

  tls.setThreadBlock(null);
  assert.throws(() => TLS.Get(), /thread environment block/);
});
