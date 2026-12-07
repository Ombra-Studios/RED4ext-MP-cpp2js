'use strict';
// Translated from RED4ext.SDK include/RED4ext/Memory/UniquePtr.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename T> class UniquePtr { T* instance; }. JS has no destructors: call destroy() where C++ would
// run ~UniquePtr().
//   operator* / operator-> / operator T* -> deref() / ptr() / toPtr()     explicit operator bool -> toBool()
//   UniquePtr(UniquePtr&&) -> UniquePtr.movedFrom(aOther)                 operator=(UniquePtr&&) -> moveAssign(aRhs)
const L = require('../../runtime/layout.js');
const {Memory} = require('./Utils.js');

class UniquePtr {
  /** UniquePtr(T* aPtr = nullptr) */
  constructor(aPtr = null) {
    this.instance = aPtr; // 00  T*
  }
  // UniquePtr(const UniquePtr&) = delete; UniquePtr& operator=(const UniquePtr&) = delete;

  /** UniquePtr(UniquePtr&& aOther) noexcept { instance = aOther.Release(); } */
  static movedFrom(aOther) { return new this(aOther.Release()); }

  /** ~UniquePtr() */
  destroy() {
    if (this.instance) {
      if (!Memory.IsDeleteCompatible(this.instance.constructor)) {
        throw new TypeError('UniquePtr only supports types that define the allocator type and are destructible (a polymorphic type requires a virtual destructor)');
      }
      Memory.Delete(this.instance);
    }
  }

  /** UniquePtr& operator=(UniquePtr&& aRhs) noexcept { UniquePtr(std::move(aRhs)).Swap(*this); return *this; } */
  moveAssign(aRhs) {
    const tmp = this.constructor.movedFrom(aRhs);
    tmp.Swap(this);
    tmp.destroy();
    return this;
  }

  deref() { return this.GetPtr(); }
  ptr() { return this.GetPtr(); }
  toPtr() { return this.GetPtr(); }
  toBool() { return this.GetPtr() !== null; }
  GetPtr() { return this.instance; }
  /** `a == b`: upstream has no operator==; both sides convert through operator T*() and the pointers are compared */
  eq(aRhs) { return this.GetPtr() === (aRhs !== null && typeof aRhs === 'object' && typeof aRhs.toPtr === 'function' ? aRhs.toPtr() : aRhs); }
  ne(aRhs) { return !this.eq(aRhs); }

  Release() {
    const released = this.instance;
    this.instance = null;
    return released;
  }

  /** void Reset() noexcept / void Reset(T* aPtr) noexcept */
  Reset(aPtr = null) {
    const tmp = new this.constructor(aPtr);
    tmp.Swap(this);
    tmp.destroy();
  }

  Swap(aOther) { [this.instance, aOther.instance] = [aOther.instance, this.instance]; }
}
L.struct(UniquePtr, 'UniquePtr', {template: ['T'], fields: {instance: ['T*', 0x0]}});
L.RED4EXT_ASSERT_SIZE('UniquePtr<void>', 0x8);
L.RED4EXT_ASSERT_OFFSET('UniquePtr<void>', 'instance', 0x0);

/** template<typename T, typename... Args> inline UniquePtr<T> MakeUnique(Args&&... args) : MakeUnique(T, ...args) */
const MakeUnique = (T, ...args) => new UniquePtr(Memory.New(T, ...args));

module.exports = {UniquePtr, MakeUnique};
