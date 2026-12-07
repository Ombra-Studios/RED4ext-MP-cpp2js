'use strict';
// Translated from RED4ext.SDK include/RED4ext/Handle.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// Handle<T> and WeakHandle<T>: the engine's reference-counted handles to ISerializable objects. They share the
// layout and the counting of SharedPtrBase (Memory/SharedPtr.js). JS has no destructors: call destroy() where C++
// would run ~Handle() / ~WeakHandle().
//   Handle(const Handle<U>&), operator const Handle<U>&()  -> a Handle is not typed in JS: the same object serves
//   copy / move -> new Handle(other) or clone() / Handle.movedFrom(other)      operator= -> assign / moveAssign
const L = require('../runtime/layout.js');
const engine = require('../runtime/engine.js');
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('./Relocation.js');
const {RefCnt, SharedPtrWithAccess, WeakPtrWithAccess} = require('./Memory/SharedPtr.js');
const {Memory} = require('./Memory/Utils.js');

// struct ISerializable; -- only forward-declared in this header
const isSerializable = x => { const {ISerializable} = require('./ISerializable.js'); return x instanceof ISerializable; };

/** template<typename T> class Handle : public SharedPtrWithAccess<T> */
class Handle extends SharedPtrWithAccess {
  /**
   * constexpr Handle() noexcept / Handle(std::nullptr_t) noexcept
   * explicit Handle(T* aPtr)                       : the engine's Handle_ctor
   * Handle(const Handle& aOther) noexcept / explicit Handle(const Handle<U>& aOther) noexcept
   * Handle(const WeakHandle<T>& aOther) noexcept
   */
  constructor(aPtr = null) {
    super();
    if (aPtr === null) return;
    if (aPtr instanceof Handle) this.CopyConstructFrom(aPtr);
    else if (aPtr instanceof WeakPtrWithAccess) this.TryCopyConstructFromWeak(aPtr);
    else {
      const ctor = UniversalRelocFunc(AddressHashes.Handle_ctor); // Handle* (*)(Handle*, T*)
      ctor(this, aPtr);
    }
  }
  clone() { return new this.constructor(this); }

  /** Handle(Handle&& aRhs) noexcept / explicit Handle(Handle<U>&& aOther) noexcept */
  static movedFrom(aRhs) {
    const self = new this();
    self.MoveConstructFrom(aRhs);
    return self;
  }

  /** ~Handle() */
  destroy() {
    if (this.instance && !isSerializable(this.instance)) throw new TypeError('Handle only supports types that inherit from ISerializable.');
    if (this.DecRef() && this.instance.CanBeDestructed()) this.Destroy();
  }

  /** operator const Handle<U>&() const noexcept / operator Handle<U>&() & noexcept : reinterpret_cast of this */
  toHandle() { return this; }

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

  /** void Reset() noexcept / void Reset(T* aPtr) */
  Reset(aPtr = null) {
    const tmp = new this.constructor(aPtr);
    tmp.Swap(this);
    tmp.destroy();
  }

  Swap(aOther) { super.Swap(aOther); }
}
L.struct(Handle, 'Handle', {template: ['T'], base: 'SharedPtrBase<T>'});
L.RED4EXT_ASSERT_SIZE('Handle<ISerializable>', 0x10);

/** template<typename T> class WeakHandle : public WeakPtrWithAccess<T> */
class WeakHandle extends WeakPtrWithAccess {
  /**
   * constexpr WeakHandle() noexcept
   * WeakHandle(const WeakHandle& aOther) noexcept / WeakHandle(const Handle<T>& aOther) noexcept
   */
  constructor(aOther = null) {
    super();
    if (aOther !== null) this.CopyConstructWeakFrom(aOther);
  }
  clone() { return new this.constructor(this); }

  /** WeakHandle(WeakHandle&& aOther) noexcept */
  static movedFrom(aOther) {
    const self = new this();
    self.MoveConstructFrom(aOther);
    return self;
  }

  /** ~WeakHandle() noexcept */
  destroy() {
    if (this.instance && !isSerializable(this.instance)) throw new TypeError('WeakHandle only supports types that inherit from ISerializable.');
    this.DecWeakRef();
  }

  /** operator const WeakHandle<U>&() const noexcept : reinterpret_cast of this */
  toWeakHandle() { return this; }
  /** template<typename U = T> operator Handle<U>() const noexcept { return *this; } */
  toHandle() { return new Handle(this); }

  /** operator=(const WeakHandle&) / operator=(const Handle<T>&) */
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

  /** [[nodiscard]] Handle<T> Lock() const noexcept { return *this; } */
  Lock() { return new Handle(this); }
}
L.struct(WeakHandle, 'WeakHandle', {template: ['T'], base: 'SharedPtrBase<T>'});
L.RED4EXT_ASSERT_SIZE('WeakHandle<ISerializable>', 0x10);

/** template<typename T, typename... Args> inline Handle<T> MakeHandle(Args&&... args) : MakeHandle(T, ...args) */
const MakeHandle = (T, ...args) => new Handle(Memory.New(T, ...args));

// JS-local stand-in for the engine function behind Handle_ctor: Handle* (*)(Handle*, T*).
// An ISerializable keeps a weak reference to itself (ISerializable::ref). The stand-in follows that convention:
// a handle made from a raw pointer shares the RefCnt found there, or creates one and stores it there. The engine's
// exact behaviour is not known beyond this.
engine.implement(AddressHashes.Handle_ctor, (aThis, aPtr) => {
  aThis.instance = aPtr;
  aThis.refCount = null;
  if (aPtr) {
    const self = aPtr.ref instanceof WeakPtrWithAccess ? aPtr.ref : null;
    if (self && self.refCount && self.refCount.IncRefIfNotZero()) {
      aThis.refCount = self.refCount;
    } else {
      aThis.refCount = Memory.New(RefCnt);
      if (self) {
        self.instance = aPtr;
        self.refCount = aThis.refCount;
        self.IncWeakRef();
      }
    }
  }
  return aThis;
}, 'Handle_ctor', 'shares or creates the RefCnt kept in ISerializable::ref');

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('Handle::BaseType', 'SharedPtrWithAccess<T>', 'Handle', ['T']);
L.alias('WeakHandle::BaseType', 'WeakPtrWithAccess<T>', 'WeakHandle', ['T']);

module.exports = {Handle, WeakHandle, MakeHandle};
