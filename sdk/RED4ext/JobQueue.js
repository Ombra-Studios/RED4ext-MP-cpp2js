'use strict';
// Translated from RED4ext.SDK include/RED4ext/JobQueue.hpp + JobQueue-inl.hpp (src/JobQueue.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Jobs run on the game's job dispatcher. Everything that reaches the dispatcher (JobHandle, JobQueue) needs the
// engine and throws without it; the descriptors (JobFamily, JobParamSet, JobInstance, the closures) are plain data.
//   JobClosure<HandlerType> / ParallelJobClosure<HandlerType, FinisherType>: the type arguments are the closure
//     types; every JS function has the same type, so these are single classes and GetFamily() has one family each.
//   Memory::New<AllocatorType, ClosureType>(std::move(aClosure)): a JS function cannot be move-constructed into job
//     memory; the allocation is made and bound to the function itself.
//   Dispatch(handler) / Dispatch(handler, jobSize[, batchSize]) / Dispatch(handler, finisher, jobSize[, batchSize])
//     are told apart by their arguments; so are the two JobQueue constructors and the two DispatchJob overloads.
//   copy / move constructors of JobHandle -> clone() / JobHandle.movedFrom(aOther); operator= -> assign / moveAssign
const L = require('../runtime/layout.js');
const {u8, u32} = require('../runtime/ints.js');
const {bind} = require('../runtime/memory.js');
require('./Common.js');
const {Detail} = require('./Detail/JobQueue.js');
const {Memory: {Jobs2DataAllocator}} = require('./Memory/Allocators.js');
const {Memory} = require('./Memory/Utils.js');

/** (*aTarget)(args...) for a closure that is a function or an object with a call operator */
const invoke = (aTarget, ...aArgs) => typeof aTarget === 'function' ? aTarget(...aArgs) : aTarget.call(...aArgs);

// Memory::New<AllocatorType, ClosureType>(std::move(aClosure))
function CreateTarget(AllocatorType, aClosure) {
  const allocator = Memory.GetAllocator(AllocatorType);
  bind(aClosure, allocator.Alloc(8).memory);
  return aClosure;
}

const JobInternals = {
  /** void SetLocalThreadParam(uint8_t aParam); */
  SetLocalThreadParam(aParam) {
    const tls = TLS.Get();
    tls.jobParam = u8(aParam);
  },
};

class JobFamily {
  /** explicit JobFamily(const char* aName = "") noexcept; */
  constructor(aName = '') {
    this.name = aName;           // 00
    this.unk08 = 'src';          // 08
    this.unk10 = 'func';         // 10
    this.unk18 = 1;              // 18
    this.unk1C = 0;              // 1C
    this.unk20 = 0;              // 20
    this.unk24 = 0;              // 24
    this.hash = FNV1a32(this.name); // 28
    this.unk2C = 0;              // 2C
    this.unk30 = 0;              // 30
    this.unk34 = 1;              // 34
    this.unk38 = 0;              // 38
    this.unk3C = 0;              // 3C
  }
}
L.struct(JobFamily, 'JobFamily', {fields: {
  name: ['const char*', 0x00],
  unk08: ['const char*', 0x08],
  unk10: ['const char*', 0x10],
  unk18: ['uint32_t', 0x18],
  unk1C: ['uint32_t', 0x1C],
  unk20: ['uint32_t', 0x20],
  unk24: ['uint32_t', 0x24],
  hash: ['uint32_t', 0x28],
  unk2C: ['uint32_t', 0x2C],
  unk30: ['uint32_t', 0x30],
  unk34: ['uint32_t', 0x34],
  unk38: ['uint16_t', 0x38],
  unk3C: ['uint32_t', 0x3C],
}});
L.RED4EXT_ASSERT_SIZE(JobFamily, 0x40);
L.RED4EXT_ASSERT_OFFSET(JobFamily, 'name', 0x00);
L.RED4EXT_ASSERT_OFFSET(JobFamily, 'hash', 0x28);
L.RED4EXT_ASSERT_OFFSET(JobFamily, 'unk3C', 0x3C);

class JobParamSet {
  /** JobParamSet() noexcept; / JobParamSet(const JobParamSet&) = default; */
  constructor(aOther) {
    this.unk00 = 0;   // 00
    this.unk01 = 0;   // 01
    this.unk02 = 255; // 02
    if (aOther instanceof JobParamSet) this.assign(aOther);
  }
  clone() { return new JobParamSet(this); }
  /** JobParamSet& operator=(const JobParamSet&) = default; */
  assign(aOther) {
    this.unk00 = aOther.unk00;
    this.unk01 = aOther.unk01;
    this.unk02 = aOther.unk02;
    return this;
  }
}
L.struct(JobParamSet, 'JobParamSet', {fields: {unk00: ['uint8_t', 0x00], unk01: ['uint8_t', 0x01], unk02: ['uint8_t', 0x02]}});
L.RED4EXT_ASSERT_SIZE(JobParamSet, 0x3);

class JobInternalHandle {
  constructor() { L.zeroInit(this, JobInternalHandle); }
}
L.struct(JobInternalHandle, 'JobInternalHandle', {fields: {
  unk00: ['uint64_t', 0x00],
  unk08: ['uint64_t', 0x08],
  unk10: ['uint64_t', 0x10],
  unk18: ['uint32_t', 0x18], // volatile
  unk1C: ['uint32_t', 0x1C], // volatile
  unk20: ['uint8_t', 0x20],
  params: ['JobParamSet', 0x21],
}});
L.RED4EXT_ASSERT_SIZE(JobInternalHandle, 0x28);
L.RED4EXT_ASSERT_OFFSET(JobInternalHandle, 'unk1C', 0x1C);

class JobHandle {
  /** JobHandle(uintptr_t aUnk = 0); / JobHandle(const JobHandle&); */
  constructor(aUnk = 0n) {
    this.internal = null; // 00  JobInternalHandle*
    if (aUnk instanceof JobHandle) this.CopyInternalHandle(aUnk);
    else this.AcquireInternalHandle(aUnk);
  }
  clone() { return new JobHandle(this); }

  /** JobHandle(JobHandle&&) noexcept; */
  static movedFrom(aOther) {
    const self = Object.create(JobHandle.prototype);
    self.internal = null;
    self.MoveInternalHandle(aOther);
    return self;
  }

  /** JobHandle& operator=(const JobHandle&); */
  assign(aOther) {
    if (this !== aOther) {
      this.ReleaseInternalHandle();
      this.CopyInternalHandle(aOther);
    }
    return this;
  }

  /** JobHandle& operator=(JobHandle&&) noexcept; */
  moveAssign(aOther) {
    if (this !== aOther) {
      this.ReleaseInternalHandle();
      this.MoveInternalHandle(aOther);
    }
    return this;
  }

  /** ~JobHandle(); */
  destroy() { this.ReleaseInternalHandle(); }

  /** void Join(const JobHandle& aOther); */
  Join(aOther) {
    const func = UniversalRelocFunc(AddressHashes.JobHandle_Join); // void (*)(JobHandle*, const JobHandle&)
    func(this, aOther);
  }

  // ---- private in C++ -------------------------------------------------------------------------------------------
  AcquireInternalHandle(aUnk) {
    const func = UniversalRelocFunc(AddressHashes.JobInternalHandle_Acquire); // JobInternalHandle* (*)(void*, uintptr_t)
    this.internal = func(null, aUnk);
  }

  CopyInternalHandle(aOther) {
    this.internal = aOther.internal;
    this.internal.unk1C = (this.internal.unk1C + 1) >>> 0; // InterlockedExchangeAdd(&internal->unk1C, static_cast<uint32_t>(1));
  }

  MoveInternalHandle(aOther) {
    this.internal = aOther.internal;
    aOther.internal = null;
  }

  ReleaseInternalHandle() {
    if (this.internal) {
      const func = UniversalRelocFunc(AddressHashes.JobHandle_dtor); // void (*)(JobHandle*)
      func(this);
    }
  }
}
L.struct(JobHandle, 'JobHandle', {fields: {internal: ['JobInternalHandle*', 0x00]}});
L.RED4EXT_ASSERT_SIZE(JobHandle, 0x8);

class JobGroup {
  // JobGroup() = delete; the copy / move constructors and assignments are deleted too: only the game creates one.
  constructor() { throw new TypeError('JobGroup cannot be constructed: its constructors are deleted upstream (the job dispatcher creates it)'); }
}
L.struct(JobGroup, 'JobGroup', {fields: {
  unk00: ['uint64_t', 0x00],
  unk08: ['uint64_t', 0x08],
  unk10: ['uint64_t', 0x10],
  unk18: ['uint64_t', 0x18],
  unk20: ['uint64_t', 0x20],
  unk28: ['uint64_t', 0x28],
  params: ['JobParamSet', 0x30],
}});
L.RED4EXT_ASSERT_SIZE(JobGroup, 0x38);
L.RED4EXT_ASSERT_OFFSET(JobGroup, 'params', 0x30);

class JobInstance {
  /**
   * JobInstance(HandleFunc<void> aHandler, TargetPtr<void> aTarget, JobFamily* aFamily) noexcept
   * template<typename T> JobInstance(HandleFunc<T> aHandler, TargetPtr<T> aTarget, JobFamily* aFamily) noexcept
   */
  constructor(aHandler, aTarget, aFamily) {
    this.handler = aHandler; // 00 - Called by job dispatcher to execute the job
    this.target = aTarget;   // 08 - Job data that is passed to the handler
    this.family = aFamily;   // 10
    this.unk18 = 0n;         // 18
  }
}
// template<typename T> using TargetPtr = T*;
L.alias('JobInstance::TargetPtr', 'T*', 'JobInstance', ['T']);
// template<typename T> using HandleFunc = void (*)(TargetPtr<T> aTarget, const JobGroup& aGroup);
L.alias('JobInstance::HandleFunc', 'void (*)(TargetPtr<T>, const JobGroup&)', 'JobInstance', ['T']);
L.struct(JobInstance, 'JobInstance', {fields: {
  handler: ['HandleFunc<void>', 0x00],
  target: ['TargetPtr<void>', 0x08],
  family: ['JobFamily*', 0x10],
  unk18: ['uint64_t', 0x18],
}});
L.RED4EXT_ASSERT_SIZE(JobInstance, 0x20);
L.RED4EXT_ASSERT_OFFSET(JobInstance, 'handler', 0x00);
L.RED4EXT_ASSERT_OFFSET(JobInstance, 'target', 0x08);
L.RED4EXT_ASSERT_OFFSET(JobInstance, 'family', 0x10);

let closureFamily = null;

/** template<typename HandlerType> requires Detail::IsAnyRegularJobHandler<HandlerType> struct JobClosure : JobInstance */
class JobClosure extends JobInstance {
  /** JobClosure(HandlerType&& aClosure) : JobInstance(&HandleTarget, CreateTarget(std::forward<HandlerType>(aClosure)), &GetFamily()) */
  constructor(aClosure) {
    if (!Detail.IsAnyRegularJobHandler(aClosure)) throw new TypeError('JobClosure requires Detail::IsAnyRegularJobHandler<HandlerType>: a closure of () or (const JobGroup&)');
    super(JobClosure.HandleTarget, JobClosure.CreateTarget(aClosure), JobClosure.GetFamily());
  }

  /** static HandlerPtr CreateTarget(HandlerType&& aClosure) */
  static CreateTarget(aClosure) { return CreateTarget(JobClosure.AllocatorType, aClosure); }

  /** static void HandleTarget(HandlerPtr aTarget, const JobGroup& aGroup) */
  static HandleTarget(aTarget, aGroup) {
    JobInternals.SetLocalThreadParam(aGroup.params.unk02);

    if (Detail.IsJobHandlerWithGroupParam(aTarget)) invoke(aTarget, aGroup);
    else invoke(aTarget);

    JobInternals.SetLocalThreadParam(255);

    Memory.Delete(JobClosure.AllocatorType, aTarget);
  }

  /** inline static JobFamily& GetFamily() { static JobFamily s_family; return s_family; } */
  static GetFamily() {
    if (!closureFamily) closureFamily = new JobFamily();
    return closureFamily;
  }
}
/** using AllocatorType = Memory::Jobs2DataAllocator; */
JobClosure.AllocatorType = Jobs2DataAllocator;
L.struct(JobClosure, 'JobClosure', {template: ['HandlerType'], base: 'JobInstance'});

class ParallelJobInstance {
  /**
   * template<typename Primary> ParallelJobInstance(HandleFunc<Primary, void> aHandler, FinishFunc<Primary, void> aFinisher,
   *     TargetPtr<Primary> aPrimaryTarget, uint32_t aJobSize, uint32_t aBatchSize, JobFamily* aFamily) noexcept
   * template<typename Primary, typename Secondary> ParallelJobInstance(HandleFunc<Primary, Secondary> aHandler,
   *     FinishFunc<Primary, Secondary> aFinisher, TargetPtr<Primary> aPrimaryTarget, TargetPtr<Secondary> aSecondaryTarget,
   *     uint32_t aJobSize, uint32_t aBatchSize, JobFamily* aFamily) noexcept
   */
  constructor(aHandler, aFinisher, aPrimaryTarget, ...rest) {
    let aSecondaryTarget = null, aJobSize, aBatchSize, aFamily;
    if (rest.length >= 4) [aSecondaryTarget, aJobSize, aBatchSize, aFamily] = rest;
    else [aJobSize, aBatchSize, aFamily] = rest;
    this.handleFunc = aHandler;              // 00 - Called by job dispatcher to execute the job batch
    this.unk08 = 0n;                         // 08
    this.finishFunc = aFinisher;             // 10 - Called by job dispatcher after executing all job batches
    this.primaryTarget = aPrimaryTarget;     // 18 - Job data passed to the handler as first argument
    this.secondaryTarget = aSecondaryTarget; // 20 - Job data passed to the handler as second argument
    this.jobSize = u32(aJobSize);            // 28 - The number of elements in the job
    this.batchSize = u32(aBatchSize);        // 2C - The preferred size of job batch (auto calculated if zero)
    this.family = aFamily;                   // 30
    this.unk38 = 0n;                         // 38
  }
}
// template<typename T> using TargetPtr = T*;
L.alias('ParallelJobInstance::TargetPtr', 'T*', 'ParallelJobInstance', ['T']);
// template<typename Primary, typename Secondary> using HandleFunc = void (*)(TargetPtr<Primary>, TargetPtr<Secondary>, uint32_t, uint32_t, const JobGroup&);
L.alias('ParallelJobInstance::HandleFunc', 'void (*)(TargetPtr<Primary>, TargetPtr<Secondary>, uint32_t, uint32_t, const JobGroup&)', 'ParallelJobInstance', ['Primary', 'Secondary']);
// template<typename Primary, typename Secondary> using FinishFunc = void (*)(TargetPtr<Primary>, TargetPtr<Secondary>, uint32_t, const JobGroup&);
L.alias('ParallelJobInstance::FinishFunc', 'void (*)(TargetPtr<Primary>, TargetPtr<Secondary>, uint32_t, const JobGroup&)', 'ParallelJobInstance', ['Primary', 'Secondary']);
L.struct(ParallelJobInstance, 'ParallelJobInstance', {fields: {
  handleFunc: ['HandleFunc<void, void>', 0x00],
  unk08: ['uint64_t', 0x08],
  finishFunc: ['FinishFunc<void, void>', 0x10],
  primaryTarget: ['TargetPtr<void>', 0x18],
  secondaryTarget: ['TargetPtr<void>', 0x20],
  jobSize: ['uint32_t', 0x28],
  batchSize: ['uint32_t', 0x2C],
  family: ['JobFamily*', 0x30],
  unk38: ['uint64_t', 0x38],
}});
L.RED4EXT_ASSERT_SIZE(ParallelJobInstance, 0x40);
L.RED4EXT_ASSERT_OFFSET(ParallelJobInstance, 'handleFunc', 0x00);
L.RED4EXT_ASSERT_OFFSET(ParallelJobInstance, 'finishFunc', 0x10);
L.RED4EXT_ASSERT_OFFSET(ParallelJobInstance, 'primaryTarget', 0x18);
L.RED4EXT_ASSERT_OFFSET(ParallelJobInstance, 'secondaryTarget', 0x20);
L.RED4EXT_ASSERT_OFFSET(ParallelJobInstance, 'jobSize', 0x28);
L.RED4EXT_ASSERT_OFFSET(ParallelJobInstance, 'batchSize', 0x2C);
L.RED4EXT_ASSERT_OFFSET(ParallelJobInstance, 'family', 0x30);

let parallelClosureFamily = null;

/**
 * template<typename HandlerType, typename FinisherType>
 * requires Detail::IsAnyParallelJobHandler<HandlerType> && Detail::IsAnyParallelJobFinisher<FinisherType>
 * struct ParallelJobClosure : ParallelJobInstance
 */
class ParallelJobClosure extends ParallelJobInstance {
  /** ParallelJobClosure(HandlerType&& aHandler, FinisherType&& aFinisher, uint32_t aJobSize, uint32_t aBatchSize) */
  constructor(aHandler, aFinisher, aJobSize, aBatchSize) {
    if (!Detail.IsAnyParallelJobHandler(aHandler)) throw new TypeError('ParallelJobClosure requires Detail::IsAnyParallelJobHandler<HandlerType>');
    if (!Detail.IsAnyParallelJobFinisher(aFinisher)) throw new TypeError('ParallelJobClosure requires Detail::IsAnyParallelJobFinisher<FinisherType>');
    super(ParallelJobClosure.HandleBatch, ParallelJobClosure.FinishJob, ParallelJobClosure.CreateTarget(aHandler),
      ParallelJobClosure.CreateTarget(aFinisher), aJobSize, aBatchSize, ParallelJobClosure.GetFamily());
  }

  /** template<typename ClosureType> static ClosureType* CreateTarget(ClosureType&& aClosure) */
  static CreateTarget(aClosure) { return CreateTarget(ParallelJobClosure.AllocatorType, aClosure); }

  /** static void HandleBatch(HandlerPtr aHandler, FinisherPtr aFinisher, uint32_t aFromInclusive, uint32_t aToExclusive, const JobGroup& aGroup) */
  static HandleBatch(aHandler, aFinisher, aFromInclusive, aToExclusive, aGroup) {
    if (aFromInclusive >= aToExclusive) return;

    JobInternals.SetLocalThreadParam(aGroup.params.unk02);

    if (Detail.IsJobHandlerWithRangeAndGroupParams(aHandler)) invoke(aHandler, aFromInclusive, aToExclusive, aGroup);
    else if (Detail.IsJobHandlerWithRangeParams(aHandler)) invoke(aHandler, aFromInclusive, aToExclusive);
    else {
      for (let i = aFromInclusive; i < aToExclusive; ++i) {
        if (Detail.IsJobHandlerWithIndexAndGroupParams(aHandler)) invoke(aHandler, i, aGroup);
        else invoke(aHandler, i);
      }
    }

    JobInternals.SetLocalThreadParam(255);
  }

  /** static void FinishJob(HandlerPtr aHandler, FinisherPtr aFinisher, uint32_t aJobSize, const JobGroup& aGroup) */
  static FinishJob(aHandler, aFinisher, aJobSize, aGroup) {
    if (aFinisher) {
      JobInternals.SetLocalThreadParam(aGroup.params.unk02);

      if (Detail.IsJobHandlerWithIndexAndGroupParams(aFinisher)) invoke(aFinisher, aJobSize, aGroup);
      else if (Detail.IsJobHandlerWithGroupParam(aFinisher)) invoke(aFinisher, aGroup);
      else invoke(aFinisher);

      JobInternals.SetLocalThreadParam(255);

      Memory.Delete(ParallelJobClosure.AllocatorType, aFinisher);
    }

    Memory.Delete(ParallelJobClosure.AllocatorType, aHandler);
  }

  /** inline static JobFamily& GetFamily() { static JobFamily s_family; return s_family; } */
  static GetFamily() {
    if (!parallelClosureFamily) parallelClosureFamily = new JobFamily();
    return parallelClosureFamily;
  }
}
/** using AllocatorType = Memory::Jobs2DataAllocator; */
ParallelJobClosure.AllocatorType = Jobs2DataAllocator;
L.struct(ParallelJobClosure, 'ParallelJobClosure', {template: ['HandlerType', 'FinisherType'], base: 'ParallelJobInstance'});

class JobQueue {
  /**
   * explicit JobQueue(const JobGroup& aGroup);
   * explicit JobQueue(JobParamSet aParams = {}, uintptr_t aUnk = 0);
   */
  constructor(aParams = new JobParamSet(), aUnk = 0n) {
    this.unk00 = null;                  // 00  const char*
    this.unk08 = 0n;                    // 08
    this.unk10 = new JobHandle();       // 10  (the members are default-constructed before the body runs)
    this.unk18 = new JobHandle();       // 18
    this.unk20 = 0n;                    // 20
    this.params = new JobParamSet();    // 28
    this.unk2C = 0;                     // 2C
    this.captured = false;              // 30
    this.unk31 = 0;                     // 31
    if (aParams instanceof JobGroup) {
      const aGroup = aParams;
      const func = UniversalRelocFunc(AddressHashes.JobQueue_ctor_FromGroup); // JobQueue* (*)(JobQueue*, const JobGroup&)
      func(this, aGroup);
    } else {
      const func = UniversalRelocFunc(AddressHashes.JobQueue_ctor_FromParams); // JobQueue* (*)(JobQueue*, uint8_t, uint8_t, uint64_t)
      func(this, aParams.unk00, aParams.unk01, aUnk);
    }
  }
  // JobQueue(const JobQueue&) = delete; JobQueue(JobQueue&&) = delete; both operator= are deleted.

  /** ~JobQueue(); */
  destroy() {
    const func = UniversalRelocFunc(AddressHashes.JobQueue_dtor); // void (*)(JobQueue*)
    func(this);
    // the members are destroyed after the body, in reverse order of declaration
    this.unk18.destroy();
    this.unk10.destroy();
  }

  /**
   * template<typename HandlerType> requires Detail::IsAnyRegularJobHandler<HandlerType>
   * void Dispatch(HandlerType&& aHandler)
   * template<typename HandlerType> requires Detail::IsAnyParallelJobHandler<HandlerType>
   * void Dispatch(HandlerType&& aHandler, uint32_t aJobSize, uint32_t aBatchSize = 0)
   * template<typename HandlerType, typename FinisherType>
   * requires Detail::IsAnyParallelJobHandler<HandlerType> && Detail::IsAnyParallelJobFinisher<FinisherType>
   * void Dispatch(HandlerType&& aHandler, FinisherType&& aFinisher, uint32_t aJobSize, uint32_t aBatchSize = 0)
   */
  Dispatch(aHandler, a2, a3, a4) {
    if (a2 === undefined) {
      this.DispatchJob(new JobClosure(aHandler));
    } else if (typeof a2 === 'number') {
      const aJobSize = a2, aBatchSize = a3 === undefined ? 0 : a3;
      this.DispatchJob(new ParallelJobClosure(aHandler, () => {}, aJobSize, aBatchSize));
    } else {
      const aFinisher = a2, aJobSize = a3, aBatchSize = a4 === undefined ? 0 : a4;
      this.DispatchJob(new ParallelJobClosure(aHandler, aFinisher, aJobSize, aBatchSize));
    }
    this.SyncWait();
  }

  /** void Wait(const JobHandle& aJob); */
  Wait(aJob) { this.unk10.Join(aJob); }

  /** [[nodiscard]] JobHandle Capture(); */
  Capture() {
    const func = UniversalRelocFunc(AddressHashes.JobQueue_Capture); // JobHandle* (*)(JobQueue*, JobHandle*)
    const handle = new JobHandle();
    func(this, handle);
    return handle;
  }

  // ---- private in C++ -------------------------------------------------------------------------------------------
  /** void DispatchJob(const JobInstance& aJob); / void DispatchJob(const ParallelJobInstance& aJob); */
  DispatchJob(aJob) {
    if (aJob instanceof ParallelJobInstance) {
      const func = UniversalRelocFunc(AddressHashes.JobDispatcher_DispatchParallelJob); // void (*)(void*, const ParallelJobInstance&, uint8_t, JobInternalHandle*, JobInternalHandle*)
      func(null, aJob, this.params.unk00, this.unk10.internal, this.unk18.internal);
      return;
    }
    const func = UniversalRelocFunc(AddressHashes.JobDispatcher_DispatchJob); // uint32_t (*)(void*, const JobInstance&, uint8_t, JobInternalHandle*, JobInternalHandle*)
    const dispatcher = new UniversalRelocPtr(AddressHashes.JobDispatcher); // UniversalRelocPtr<void*>
    func(dispatcher.deref(), aJob, this.params.unk00, this.unk10.internal, this.unk18.internal);
  }

  /** void SyncWait(); */
  SyncWait() {
    const func = UniversalRelocFunc(AddressHashes.JobQueue_SyncWait); // void (*)(JobQueue*)
    func(this);
  }
}
L.struct(JobQueue, 'JobQueue', {fields: {
  unk00: ['const char*', 0x00],
  unk08: ['uintptr_t', 0x08],
  unk10: ['JobHandle', 0x10],
  unk18: ['JobHandle', 0x18],
  unk20: ['uintptr_t', 0x20],
  params: ['JobParamSet', 0x28],
  unk2C: ['uint32_t', 0x2C],
  captured: ['bool', 0x30],
  unk31: ['uint8_t', 0x31],
}});
L.RED4EXT_ASSERT_SIZE(JobQueue, 0x38);
L.RED4EXT_ASSERT_OFFSET(JobQueue, 'unk10', 0x10);
L.RED4EXT_ASSERT_OFFSET(JobQueue, 'unk18', 0x18);
L.RED4EXT_ASSERT_OFFSET(JobQueue, 'params', 0x28);
L.RED4EXT_ASSERT_OFFSET(JobQueue, 'unk2C', 0x2C);

module.exports = {JobInternals, JobFamily, JobParamSet, JobInternalHandle, JobHandle, JobGroup, JobInstance, JobClosure, ParallelJobInstance,
  ParallelJobClosure, JobQueue};

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {FNV1a32} = require('./Hashing/FNV1a.js');
const {UniversalRelocFunc, UniversalRelocPtr} = require('./Relocation.js');
const {TLS} = require('./TLS.js');
