'use strict';
// Translated from RED4ext.SDK include/RED4ext/Memory/SharedPtr.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// RefCnt, SharedPtrBase<T>, SharedPtrWithAccess<T>, WeakPtrWithAccess<T>, SharedPtr<T>, WeakPtr<T>, MakeShared.
// A JS runtime has one thread, so the Interlocked* operations are plain arithmetic. JS has no destructors: call
// destroy() where C++ would run ~SharedPtr() / ~WeakPtr(), otherwise the counts never drop.
//   operator* / operator-> / operator T* -> deref() / ptr() / toPtr()   (all return the pointee)
//   explicit operator bool -> toBool()        copy / move -> new X(other) or clone() / X.movedFrom(other)
//   operator= -> assign(aRhs) / moveAssign(aRhs)
const L = require('../../runtime/layout.js');
const engine = require('../../runtime/engine.js');
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('../Relocation.js');
const {Memory: {RefCountAllocator}} = require('./Allocators.js');
const {Memory} = require('./Utils.js');

class RefCnt {
  constructor() {
    this.strongRefs = 1; // volatile uint32_t
    this.weakRefs = 1;   // volatile uint32_t
  }
  /** InterlockedIncrement(&strongRefs); */
  IncRef() { this.strongRefs = (this.strongRefs + 1) >>> 0; }

  IncRefIfNotZero() {
    let uses = this.strongRefs;
    while (uses !== 0) {
      // const uint32_t oldUses = InterlockedCompareExchange(&strongRefs, uses + 1, uses);
      const oldUses = this.strongRefs;
      if (oldUses === uses) {
        this.strongRefs = (uses + 1) >>> 0;
        return true;
      }
      uses = oldUses;
    }
    return false;
  }

  /** return InterlockedExchangeAdd(&strongRefs, static_cast<uint32_t>(-1)) == 1; */
  DecRef() {
    const previous = this.strongRefs;
    this.strongRefs = (previous - 1) >>> 0;
    return previous === 1;
  }

  /** InterlockedIncrement(&weakRefs); */
  IncWeakRef() { this.weakRefs = (this.weakRefs + 1) >>> 0; }
}
/** using AllocatorType = Memory::RefCountAllocator; */
RefCnt.AllocatorType = RefCountAllocator;
L.struct(RefCnt, 'RefCnt', {fields: {strongRefs: 'uint32_t', weakRefs: 'uint32_t'}});
L.RED4EXT_ASSERT_SIZE(RefCnt, 0x8);

/** template<typename T> class SharedPtrBase */
class SharedPtrBase {
  // SharedPtrBase(const SharedPtrBase&) = delete; operator= deleted; protected: constexpr SharedPtrBase() noexcept
  constructor() {
    this.instance = null; // 00  T*
    this.refCount = null; // 08  RefCnt*
  }

  /** [[nodiscard]] uint32_t GetUseCount() const noexcept */
  GetUseCount() { return this.refCount ? this.refCount.strongRefs : 0; }

  // ---- protected in C++ -----------------------------------------------------------------------------------------
  Swap(aOther) {
    [this.instance, aOther.instance] = [aOther.instance, this.instance];
    [this.refCount, aOther.refCount] = [aOther.refCount, this.refCount];
  }

  CopyConstructFrom(aOther) {
    aOther.IncRef();
    this.instance = aOther.instance;
    this.refCount = aOther.refCount;
  }

  TryCopyConstructFromWeak(aOther) {
    if (aOther.IncRefIfNotZero()) {
      this.instance = aOther.instance;
      this.refCount = aOther.refCount;
      return true;
    }
    return false;
  }

  MoveConstructFrom(aOther) {
    this.instance = aOther.instance;
    this.refCount = aOther.refCount;
    aOther.instance = null;
    aOther.refCount = null;
  }

  CopyConstructWeakFrom(aOther) {
    this.instance = aOther.instance;
    this.refCount = aOther.refCount;
    this.IncWeakRef();
  }

  IncRef() { if (this.refCount) this.refCount.IncRef(); }

  IncRefIfNotZero() {
    if (this.refCount) return this.refCount.IncRefIfNotZero();
    return false;
  }

  DecRef() {
    if (this.refCount && this.refCount.DecRef()) {
      this.DecWeakRef();
      return true;
    }
    return false;
  }

  Destroy() {
    Memory.Delete(this.instance);
    this.instance = null;
    this.refCount = null;
  }

  IncWeakRef() { if (this.refCount) this.refCount.IncWeakRef(); }

  DecWeakRef() {
    if (this.refCount) {
      const decWeakRefFn = UniversalRelocFunc(AddressHashes.Handle_DecWeakRef); // void (*)(SharedPtrBase*)
      decWeakRefFn(this);
    }
  }
}
L.struct(SharedPtrBase, 'SharedPtrBase', {template: ['T'], fields: {instance: ['T*', 0x00], refCount: ['RefCnt*', 0x08]}});
L.RED4EXT_ASSERT_SIZE('SharedPtrBase<void>', 0x10);
L.RED4EXT_ASSERT_OFFSET('SharedPtrBase<void>', 'instance', 0x00);
L.RED4EXT_ASSERT_OFFSET('SharedPtrBase<void>', 'refCount', 0x08);

/** template<typename T> class SharedPtrWithAccess : public SharedPtrBase<T> */
class SharedPtrWithAccess extends SharedPtrBase {
  /** U& operator*() const */
  deref() { return this.GetPtr(); }
  /** T* operator->() const */
  ptr() { return this.GetPtr(); }
  /** operator T*() const */
  toPtr() { return this.GetPtr(); }
  /** explicit operator bool() const noexcept */
  toBool() { return this.GetPtr() !== null; }
  /** T* GetPtr() const noexcept / template<typename U> U* GetPtr() const noexcept */
  GetPtr() { return this.instance; }
  /** `a == b`: upstream has no operator==; both sides convert through operator T*() and the pointers are compared */
  eq(aRhs) { return this.GetPtr() === (aRhs !== null && typeof aRhs === 'object' && typeof aRhs.toPtr === 'function' ? aRhs.toPtr() : aRhs); }
  ne(aRhs) { return !this.eq(aRhs); }
}
L.struct(SharedPtrWithAccess, 'SharedPtrWithAccess', {template: ['T'], base: 'SharedPtrBase<T>'});

/** template<typename T> class WeakPtrWithAccess : public SharedPtrBase<T> */
class WeakPtrWithAccess extends SharedPtrBase {
  /** explicit operator bool() const noexcept */
  toBool() { return !this.Expired(); }
  Expired() { return this.GetUseCount() === 0; }
}
L.struct(WeakPtrWithAccess, 'WeakPtrWithAccess', {template: ['T'], base: 'SharedPtrBase<T>'});

/** template<typename T> class SharedPtr : public SharedPtrWithAccess<T> */
class SharedPtr extends SharedPtrWithAccess {
  /**
   * constexpr SharedPtr() noexcept / SharedPtr(std::nullptr_t) noexcept
   * explicit SharedPtr(T* aPtr) noexcept        : refCount = Memory::New<RefCnt>()
   * SharedPtr(const SharedPtr& aOther) noexcept
   * SharedPtr(const WeakPtr<T>& aOther) noexcept
   */
  constructor(aPtr = null) {
    super();
    if (aPtr === null) return;
    if (aPtr instanceof SharedPtr) this.CopyConstructFrom(aPtr);
    else if (aPtr instanceof WeakPtrWithAccess) this.TryCopyConstructFromWeak(aPtr);
    else {
      this.instance = aPtr;
      this.refCount = Memory.New(RefCnt);
    }
  }
  clone() { return new this.constructor(this); }

  /** SharedPtr(SharedPtr&& aRhs) noexcept */
  static movedFrom(aRhs) {
    const self = new this();
    self.MoveConstructFrom(aRhs);
    return self;
  }

  /** ~SharedPtr() noexcept */
  destroy() {
    if (this.instance && !Memory.IsDeleteCompatible(this.instance.constructor)) {
      throw new TypeError('SharedPtr only supports types that define the allocator type and are destructible (a polymorphic type requires a virtual destructor)');
    }
    if (this.DecRef()) this.Destroy();
  }

  /** SharedPtr& operator=(const SharedPtr& aRhs) noexcept { SharedPtr(aRhs).Swap(*this); return *this; } */
  assign(aRhs) {
    const tmp = new this.constructor(aRhs);
    tmp.Swap(this);
    tmp.destroy();
    return this;
  }

  /** SharedPtr& operator=(SharedPtr&& aRhs) noexcept */
  moveAssign(aRhs) {
    const tmp = this.constructor.movedFrom(aRhs);
    tmp.Swap(this);
    tmp.destroy();
    return this;
  }

  /** void Reset() noexcept / void Reset(T* aPtr) noexcept */
  Reset(aPtr = null) {
    const tmp = new this.constructor(aPtr);
    tmp.Swap(this);
    tmp.destroy();
  }

  Swap(aOther) { super.Swap(aOther); }
}
L.struct(SharedPtr, 'SharedPtr', {template: ['T'], base: 'SharedPtrBase<T>'});
L.RED4EXT_ASSERT_SIZE('SharedPtr<void*>', 0x10);

/** template<typename T> class WeakPtr : public WeakPtrWithAccess<T> */
class WeakPtr extends WeakPtrWithAccess {
  /**
   * constexpr WeakPtr() noexcept
   * WeakPtr(const WeakPtr& aOther) noexcept / WeakPtr(const SharedPtr<T>& aOther) noexcept
   */
  constructor(aOther = null) {
    super();
    if (aOther !== null) this.CopyConstructWeakFrom(aOther);
  }
  clone() { return new this.constructor(this); }

  /** WeakPtr(WeakPtr&& aOther) noexcept */
  static movedFrom(aOther) {
    const self = new this();
    self.MoveConstructFrom(aOther);
    return self;
  }

  /** ~WeakPtr() noexcept */
  destroy() { this.DecWeakRef(); }

  /** WeakPtr& operator=(const WeakPtr& aRhs) / operator=(const SharedPtr<T>& aRhs) */
  assign(aRhs) {
    const tmp = new this.constructor(aRhs);
    tmp.Swap(this);
    tmp.destroy();
    return this;
  }

  moveAssign(aRhs) {
    const tmp = this.constructor.movedFrom(aRhs);
    tmp.Swap(this);
    tmp.destroy();
    return this;
  }

  Reset() {
    const tmp = new this.constructor();
    tmp.Swap(this);
    tmp.destroy();
  }

  Swap(aOther) { super.Swap(aOther); }

  /** [[nodiscard]] SharedPtr<T> Lock() const noexcept { return *this; } */
  Lock() { return new SharedPtr(this); }
}
L.struct(WeakPtr, 'WeakPtr', {template: ['T'], base: 'SharedPtrBase<T>'});
L.RED4EXT_ASSERT_SIZE('WeakPtr<void>', 0x10);

/** concept IsSelfReference = requires(T* t) { { &t->self } -> std::same_as<WeakPtr<T>*>; }; (asked of an instance) */
const IsSelfReference = t => t !== null && typeof t === 'object' && t.self instanceof WeakPtr;

/** template<typename T, typename... Args> inline SharedPtr<T> MakeShared(Args&&... args) : MakeShared(T, ...args) */
function MakeShared(T, ...args) {
  const instance = new SharedPtr(Memory.New(T, ...args));
  if (IsSelfReference(instance.ptr())) instance.ptr().self.assign(instance); // instance->self = instance;
  return instance;
}

// JS-local stand-in for the engine function behind Handle_DecWeakRef: void (*)(SharedPtrBase*).
// It drops one weak reference and frees the RefCnt block when none is left.
engine.implement(AddressHashes.Handle_DecWeakRef, aPtr => {
  const refCount = aPtr.refCount;
  if (!refCount) return;
  refCount.weakRefs = (refCount.weakRefs - 1) >>> 0;
  if (refCount.weakRefs === 0) Memory.Delete(refCount);
}, 'Handle_DecWeakRef', 'decrements weakRefs and frees the RefCnt at zero');

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('SharedPtrWithAccess::BaseType', 'SharedPtrBase<T>', 'SharedPtrWithAccess', ['T']);
L.alias('WeakPtrWithAccess::BaseType', 'SharedPtrBase<T>', 'WeakPtrWithAccess', ['T']);
L.alias('SharedPtr::BaseType', 'SharedPtrWithAccess<T>', 'SharedPtr', ['T']);
L.alias('WeakPtr::BaseType', 'WeakPtrWithAccess<T>', 'WeakPtr', ['T']);

module.exports = {RefCnt, SharedPtrBase, SharedPtrWithAccess, WeakPtrWithAccess, SharedPtr, WeakPtr, IsSelfReference, MakeShared};
