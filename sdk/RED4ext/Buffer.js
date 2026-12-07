'use strict';
// Translated from RED4ext.SDK include/RED4ext/Buffer.hpp + Buffer-inl.hpp (src/Buffer.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// RawBuffer owns raw memory; `data` is the pointer to it: a MemoryBlock from an allocator, or whatever the caller
// passes (a typed array). TDataBuffer<T> reinterprets those bytes as T through sdk/runtime/bytes.js.
//   RawBuffer(RawBuffer&&) -> RawBuffer.movedFrom(aOther)     operator=(RawBuffer&&) -> moveAssign(aRhs)
//   ~RawBuffer()           -> destroy()                        operator bool          -> toBool()
//   uint64_t allocator[2]  -> a two-cell array: the storage in which Initialize() constructs a RawBufferAllocator
//                             (cell 0 holds that object and stays 0 until then, as upstream tests `allocator[0]`)
//   TDataBuffer<T>         -> TDataBuffer.of(T);  operator* / operator-> -> deref() / ptr(),  operator[] -> get(i) / set(i, v)
//   RawBufferAllocator::allocator holds the vtable pointer of the allocator upstream; here it holds the allocator.
const L = require('../runtime/layout.js');
const B = require('../runtime/bytes.js');
const {u32} = require('../runtime/ints.js');
const {Ptr, ptrTo} = require('../runtime/ref.js');
const V = require('../runtime/value.js');
const {Callback} = require('./Callback.js');
const {JobHandle, JobQueue} = require('./JobQueue.js');
const {Memory: {AllocationResult, EngineAllocator}} = require('./Memory/Allocators.js');
const {SharedPtr, WeakPtr, MakeShared} = require('./Memory/SharedPtr.js');
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('./Relocation.js');
const {SharedSpinLock} = require('./SharedSpinLock.js');

const invoke = (aCallback, ...aArgs) => typeof aCallback === 'function' ? aCallback(...aArgs) : aCallback.call(...aArgs);

class RawBufferAllocator {
  /** RawBufferAllocator(Memory::IAllocator* aAllocator); */
  constructor(aAllocator) {
    this.allocator = aAllocator || null; // 08  aAllocator ? *reinterpret_cast<uintptr_t*>(aAllocator) : 0
  }

  /** virtual void* ReallocAligned(void* aData, uint32_t aSize, uint32_t aAlignment) const; // 00 */
  ReallocAligned(aData, aSize, aAlignment) {
    const innerAllocator = this.allocator; // reinterpret_cast<const Memory::IAllocator*>(&allocator)
    if (!innerAllocator) return null;

    const allocation = new AllocationResult(); // Memory::AllocationResult allocation{aData, 0};
    allocation.memory = aData;
    allocation.size = 0n;
    return innerAllocator.ReallocAligned(allocation, aSize, aAlignment).memory;
  }

  /** virtual void Free(void* aData) const; // 08 */
  Free(aData) {
    const innerAllocator = this.allocator; // reinterpret_cast<const Memory::IAllocator*>(&allocator)
    if (!innerAllocator) return;

    const allocation = new AllocationResult(); // Memory::AllocationResult allocation{aData, 0};
    allocation.memory = aData;
    allocation.size = 0n;
    innerAllocator.Free(allocation);
  }

  /** virtual Memory::IAllocator* GetAllocator() const; // 10 */
  GetAllocator() { return this.allocator; } // reinterpret_cast<Memory::IAllocator*>(const_cast<uintptr_t*>(&allocator))
}
L.struct(RawBufferAllocator, 'RawBufferAllocator', {
  vtable: {ReallocAligned: 0x00, Free: 0x08, GetAllocator: 0x10},
  fields: {allocator: 'uintptr_t'},
});
L.RED4EXT_ASSERT_SIZE(RawBufferAllocator, 0x10);

class RawBuffer {
  /**
   * RawBuffer();
   * RawBuffer(void* aData, uint32_t aSize, uint32_t aAlignment = 8);
   */
  constructor(aData = null, aSize = 0, aAlignment = 8) {
    this.data = aData;                // 00
    this.size = u32(aSize);           // 08
    this.alignment = u32(aAlignment); // 0C
    this.allocator = [0n, 0n];        // 10  uint64_t allocator[2]
  }
  // RawBuffer(const RawBuffer&) = delete; RawBuffer& operator=(const RawBuffer& aRhs) = delete;

  /** RawBuffer(RawBuffer&& aOther); */
  static movedFrom(aOther) {
    const self = new RawBuffer();
    self.Swap(aOther);
    return self;
  }

  /** ~RawBuffer(); */
  destroy() { this.Clear(); }

  /** RawBuffer& operator=(RawBuffer&& aRhs); */
  moveAssign(aRhs) {
    const tmp = RawBuffer.movedFrom(aRhs); // RawBuffer(std::move(aRhs)).Swap(*this);
    tmp.Swap(this);
    tmp.destroy();
    return this;
  }

  /** Memory::IAllocator* GetAllocator() const; */
  GetAllocator() {
    if (!this.allocator[0]) return null;
    return this.allocator[0].GetAllocator(); // reinterpret_cast<const RawBufferAllocator*>(&allocator)->GetAllocator()
  }

  /** void Initialize(Memory::IAllocator* aAllocator, uint32_t aSize, uint32_t aAlignment = 8); */
  Initialize(aAllocator, aSize, aAlignment = 8) {
    if (this.data) return;

    if (!aAllocator) aAllocator = RawBuffer.AllocatorType.Get();

    this.data = aAllocator.AllocAligned(aSize, aAlignment).memory;
    this.size = u32(aSize);
    this.alignment = u32(aAlignment);
    V.construct(new Ptr(this.allocator, 0), RawBufferAllocator, aAllocator); // new (reinterpret_cast<RawBufferAllocator*>(&allocator)) RawBufferAllocator(aAllocator);
  }

  /** void Resize(uint32_t aSize); */
  Resize(aSize) {
    if (!this.data || !this.allocator[0]) return;

    this.data = this.allocator[0].ReallocAligned(this.data, aSize, this.alignment);
    this.size = u32(aSize);
  }

  /** void Clear(); */
  Clear() {
    if (this.data && this.allocator[0]) {
      this.allocator[0].Free(this.data);
      this.data = null;
      this.size = 0;
    }
  }

  /** void Swap(RawBuffer& aOther); */
  Swap(aOther) {
    [this.data, aOther.data] = [aOther.data, this.data];
    [this.size, aOther.size] = [aOther.size, this.size];
    [this.alignment, aOther.alignment] = [aOther.alignment, this.alignment];
    [this.allocator, aOther.allocator] = [aOther.allocator, this.allocator];
  }

  /** operator bool() const noexcept; */
  toBool() { return !!this.data; }
}
/** using AllocatorType = Memory::EngineAllocator; */
RawBuffer.AllocatorType = EngineAllocator;
L.struct(RawBuffer, 'RawBuffer', {fields: {
  data: ['void*', 0x00],
  size: ['uint32_t', 0x08],
  alignment: ['uint32_t', 0x0C],
  allocator: ['uint64_t[2]', 0x10],
}});
L.RED4EXT_ASSERT_SIZE(RawBuffer, 0x20);

class DataBuffer {
  constructor() {
    this.buffer = new RawBuffer(); // 00
    this.unk20 = 0n;               // 20 - Pointer to something
  }
}
L.struct(DataBuffer, 'DataBuffer', {fields: {buffer: ['RawBuffer', 0x00], unk20: ['uint64_t', 0x20]}});
L.RED4EXT_ASSERT_SIZE(DataBuffer, 0x28);

const typedBuffers = new Map(); // T -> TDataBuffer<T>

/** template<typename T> struct TDataBuffer : DataBuffer  --  TDataBuffer.of(T) is the class TDataBuffer<T>. */
class TDataBuffer extends DataBuffer {
  static of(T) {
    T = L.canon(T);
    if (!typedBuffers.has(T)) {
      const name = 'TDataBuffer<' + (typeof T === 'function' ? L.nameOf(T) || T.name : T) + '>';
      const cls = {[name]: class extends TDataBuffer {}}[name];
      Object.defineProperty(cls, 'ValueType', {value: T, enumerable: true});
      Object.defineProperty(cls, 'TemplateArgs', {value: Object.freeze([T])});
      typedBuffers.set(T, cls);
    }
    return typedBuffers.get(T);
  }

  // JS only: the template argument, and `reinterpret_cast<T*>(buffer.data) + aByteOffset bytes`
  get ValueType() {
    const T = this.constructor.ValueType;
    if (T === null || T === undefined) throw new TypeError('TDataBuffer is a class template: construct TDataBuffer.of(T)');
    return T;
  }
  pointer(aByteOffset = 0) { return B.ptr(this.buffer.data, this.ValueType, aByteOffset); }

  /** T& operator*() */
  deref() { return this.Front(); }
  /** T& operator->() */
  ptr() { return this.Front(); }
  /** T& operator[](uint32_t aIndex) */
  get(aIndex) { return this.At(aIndex); }
  set(aIndex, aValue) { this.pointer().set(aIndex, aValue); } // At(aIndex) = aValue

  /** [[nodiscard]] T& At(uint32_t aIndex) const */
  At(aIndex) { return this.pointer().at(aIndex); } // *(reinterpret_cast<T*>(buffer.data) + aIndex)

  /** [[nodiscard]] uint32_t Size() const */
  Size() { return Math.floor(this.buffer.size / L.sizeOf(this.ValueType)); }

  /** [[nodiscard]] bool IsEmpty() const */
  IsEmpty() { return this.buffer.size === 0; }

  /** [[nodiscard]] T* Begin() const */
  Begin() { return this.buffer.data ? this.pointer() : null; }

  /** [[nodiscard]] T* End() const */
  End() { return this.buffer.data ? this.pointer(this.buffer.size) : null; } // reinterpret_cast<T*>(reinterpret_cast<uintptr_t>(buffer.data) + buffer.size)

  /** [[nodiscard]] T& Front() const */
  Front() { return this.At(0); }

  /** [[nodiscard]] T& Back() const */
  Back() { return this.At(this.Size() - 1); }

  // #pragma region STL
  begin() { return this.Begin(); }
  end() { return this.End(); }
  // #pragma endregion

  *[Symbol.iterator]() { for (let i = 0, n = this.Size(); i < n; i++) yield this.At(i); }
}
TDataBuffer.ValueType = null;
L.struct(TDataBuffer, 'TDataBuffer', {template: ['T'], base: 'DataBuffer'});

class SharedDataBuffer {
  constructor() {
    this.unk00 = 0n; // 00
  }
}
L.struct(SharedDataBuffer, 'SharedDataBuffer', {fields: {unk00: ['int64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(SharedDataBuffer, 0x8);

/** enum class DeferredDataBufferState : uint8_t */
const DeferredDataBufferState = L.defineEnum('DeferredDataBufferState', 'uint8_t', {
  Unloaded: 0,
  Loading: 1,
  Loaded: 2,
});

class DeferredDataBuffer {
  constructor() {
    this.temp = new RawBuffer();                   // 00 - Can be used during loading
    this.raw = new SharedPtr();                    // 20 - Loaded data
    this.unk30 = null;                             // 30
    this.unk38 = 0;                                // 38
    this.unk40 = 0n;                               // 40
    this.unk48 = 0n;                               // 48
    this.unk50 = 0;                                // 50
    this.state = DeferredDataBufferState.Unloaded; // 54
    this.lock = new SharedSpinLock();              // 55
    this.unk56 = 0;                                // 56
  }

  /** SharedPtr<DeferredDataBufferToken> LoadAsync(); */
  LoadAsync() {
    const func = UniversalRelocFunc(AddressHashes.DeferredDataBuffer_LoadAsync); // JobHandle* (*)(DeferredDataBuffer*, JobHandle*, int64_t)

    const loadingJob = new JobHandle();
    func(this, loadingJob, 0n);

    const token = MakeShared(DeferredDataBufferToken, this, loadingJob);
    loadingJob.destroy(); // the local leaves its scope
    return token;
  }

  /** SharedPtr<DeferredDataBufferCopyToken> LoadCopyAsync(); */
  LoadCopyAsync() {
    const func = UniversalRelocFunc(AddressHashes.DeferredDataBuffer_LoadRefAsync); // void* (*)(DeferredDataBuffer*, SharedPtr<DeferredDataBufferCopyToken>*, int8_t, bool)

    const token = new SharedPtr();
    func(this, token, 0, false);

    return token;
  }
}
L.struct(DeferredDataBuffer, 'DeferredDataBuffer', {fields: {
  temp: ['RawBuffer', 0x00],
  raw: ['SharedPtr<RawBuffer>', 0x20],
  unk30: ['void*', 0x30],
  unk38: ['uint8_t', 0x38],
  unk40: ['uint64_t', 0x40],
  unk48: ['uint64_t', 0x48],
  unk50: ['uint32_t', 0x50],
  state: ['DeferredDataBufferState', 0x54],
  lock: ['SharedSpinLock', 0x55],
  unk56: ['uint16_t', 0x56],
}});
L.RED4EXT_ASSERT_SIZE(DeferredDataBuffer, 0x58);
L.RED4EXT_ASSERT_OFFSET(DeferredDataBuffer, 'raw', 0x20);
L.RED4EXT_ASSERT_OFFSET(DeferredDataBuffer, 'state', 0x54);
L.RED4EXT_ASSERT_OFFSET(DeferredDataBuffer, 'lock', 0x55);

class DeferredDataBufferToken {
  /**
   * DeferredDataBufferToken(DeferredDataBuffer& aBuffer, JobHandle& aJob) noexcept;
   * DeferredDataBufferToken(const DeferredDataBufferToken&) = default;
   */
  constructor(aBuffer, aJob) {
    if (aBuffer instanceof DeferredDataBufferToken) { aJob = aBuffer.job; aBuffer = aBuffer.buffer; }
    this.buffer = aBuffer;          // DeferredDataBuffer&
    this.job = new JobHandle(aJob); // JobHandle
  }
  clone() { return new DeferredDataBufferToken(this); }

  /** DeferredDataBufferToken(DeferredDataBufferToken&&) = default; */
  static movedFrom(aOther) {
    const self = Object.create(DeferredDataBufferToken.prototype);
    self.buffer = aOther.buffer;
    self.job = JobHandle.movedFrom(aOther.job);
    return self;
  }

  /** (implicit) ~DeferredDataBufferToken() */
  destroy() { this.job.destroy(); }

  /** void OnLoaded(LoadedCallback&& aCallback); */
  OnLoaded(aCallback) {
    const jobQueue = new JobQueue();
    jobQueue.Wait(this.job);
    // [self = MakeShared<DeferredDataBufferToken>(*this), callback = std::move(aCallback)]() { callback(self->buffer); }
    const self = MakeShared(DeferredDataBufferToken, this), callback = aCallback;
    const closure = () => { invoke(callback, self.ptr().buffer); };
    closure.destroy = () => { V.destroy(callback); self.destroy(); }; // the destructor of the closure: its captures, last first
    jobQueue.Dispatch(closure);
    jobQueue.destroy(); // the local leaves its scope
  }
}
/** using AllocatorType = Memory::EngineAllocator; */
DeferredDataBufferToken.AllocatorType = EngineAllocator;
/** using LoadedCallback = Callback<void (*)(DeferredDataBuffer&)>; */
DeferredDataBufferToken.LoadedCallback = Callback;
L.alias('DeferredDataBufferToken::LoadedCallback', 'Callback<void (*)(DeferredDataBuffer&)>');
L.struct(DeferredDataBufferToken, 'DeferredDataBufferToken', {fields: {buffer: 'DeferredDataBuffer&', job: 'JobHandle'}});

class DeferredDataBufferCopyToken {
  // Created by the game (DeferredDataBuffer::LoadCopyAsync); upstream declares no constructor.
  constructor() {
    this.self = new WeakPtr();  // 00
    this.job = null;            // 10  JobHandle (acquired from the job dispatcher by the game)
    this.raw = new SharedPtr(); // 18
    this.unk28 = null;          // 28 - SharedPtr.instance
    this.unk30 = null;          // 30 - SharedPtr.refCount
  }

  /** ~DeferredDataBufferCopyToken(); */
  destroy() {
    const DestructUnk28 = UniversalRelocFunc(AddressHashes.ResourceToken_DestructUnk38); // void (*)(void**)
    DestructUnk28(ptrTo(this, 'unk28'));
    // the members are destroyed after the body, in reverse order of declaration
    this.raw.destroy();
    if (this.job) this.job.destroy();
    this.self.destroy();
  }

  /** void OnLoaded(LoadedCallback&& aCallback) const; */
  OnLoaded(aCallback) {
    const jobQueue = new JobQueue();
    jobQueue.Wait(this.job);
    // [self = self.Lock(), callback = std::move(aCallback)]() { callback(self); }
    const self = this.self.Lock(), callback = aCallback;
    const closure = () => { invoke(callback, self); };
    closure.destroy = () => { V.destroy(callback); self.destroy(); }; // the destructor of the closure: its captures, last first
    jobQueue.Dispatch(closure);
    jobQueue.destroy(); // the local leaves its scope
  }
}
/** using AllocatorType = Memory::EngineAllocator; */
DeferredDataBufferCopyToken.AllocatorType = EngineAllocator;
/** using LoadedCallback = Callback<void (*)(const SharedPtr<DeferredDataBufferCopyToken>&)>; */
DeferredDataBufferCopyToken.LoadedCallback = Callback;
L.alias('DeferredDataBufferCopyToken::LoadedCallback', 'Callback<void (*)(const SharedPtr<DeferredDataBufferCopyToken>&)>');
L.struct(DeferredDataBufferCopyToken, 'DeferredDataBufferCopyToken', {fields: {
  self: ['WeakPtr<DeferredDataBufferCopyToken>', 0x00],
  job: ['JobHandle', 0x10],
  raw: ['SharedPtr<RawBuffer>', 0x18],
  unk28: ['void*', 0x28],
  unk30: ['void*', 0x30],
}});
L.RED4EXT_ASSERT_SIZE(DeferredDataBufferCopyToken, 0x38);
L.RED4EXT_ASSERT_OFFSET(DeferredDataBufferCopyToken, 'job', 0x10);
L.RED4EXT_ASSERT_OFFSET(DeferredDataBufferCopyToken, 'raw', 0x18);
L.RED4EXT_ASSERT_OFFSET(DeferredDataBufferCopyToken, 'unk28', 0x28);

module.exports = {RawBufferAllocator, RawBuffer, DataBuffer, TDataBuffer, SharedDataBuffer, DeferredDataBufferState, DeferredDataBuffer,
  DeferredDataBufferToken, DeferredDataBufferCopyToken};
