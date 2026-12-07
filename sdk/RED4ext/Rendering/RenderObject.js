'use strict';
// Translated from RED4ext.SDK include/RED4ext/Rendering/RenderObject.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// IRenderObject is an intrusively reference-counted object; TRenderPtr<T> is the smart pointer that counts.
// JS has no destructors: call destroy() where C++ would run ~TRenderPtr(), otherwise the count never drops.
//   TRenderPtr<T = IRenderObject>   -> one JS class (T only types the pointer)
//   copy / move constructors        -> new TRenderPtr(aOther) or clone() / TRenderPtr.movedFrom(aOther)
//   operator= -> assign / moveAssign      explicit operator bool -> toBool()      operator-> / operator* -> ptr() / deref()
// Release() and AddRef() are protected upstream (TRenderPtr is a friend); m_refCount is private.
const L = require('../../runtime/layout.js');
const {Memory: {RenderDataAllocator}} = require('../Memory/Allocators.js');
const {Memory} = require('../Memory/Utils.js');

class IRenderObject {
  constructor() {
    this.m_refCount = 1; // 08  uint32_t m_refCount{1};
  }

  /** virtual Memory::IAllocator* GetAllocator() */
  GetAllocator() { return IRenderObject.AllocatorType.Get(); }

  /** virtual void Destroy() */
  Destroy() {
    // if (this) -- a method always has an object in JS
    Memory.Delete(this);
  }

  /** virtual ~IRenderObject() = default; */
  destroy() {}

  // ---- protected in C++ -----------------------------------------------------------------------------------------
  /** void Release() */
  Release() {
    this.m_refCount = (this.m_refCount - 1) >>> 0; // InterlockedDecrement(&m_refCount)
    if (this.m_refCount === 0) this.Destroy();
  }

  /** void AddRef() */
  AddRef() { this.m_refCount = (this.m_refCount + 1) >>> 0; } // InterlockedIncrement(&m_refCount)
}
/** using AllocatorType = Memory::RenderDataAllocator; */
IRenderObject.AllocatorType = RenderDataAllocator;
L.struct(IRenderObject, 'IRenderObject', {
  vtable: {GetAllocator: null, Destroy: null, '~IRenderObject': null},
  fields: {m_refCount: 'uint32_t'},
});
L.RED4EXT_ASSERT_SIZE(IRenderObject, 0x10);

/** template<std::derived_from<IRenderObject> T = IRenderObject> class TRenderPtr */
class TRenderPtr {
  /**
   * TRenderPtr() = default;  /  TRenderPtr(std::nullptr_t) noexcept
   * explicit TRenderPtr(T* aPointer) noexcept : m_instance(aPointer)
   * TRenderPtr(const TRenderPtr& aOther) noexcept
   */
  constructor(aPointer = null) {
    this.m_instance = null; // 00  T* m_instance{nullptr};
    if (aPointer instanceof TRenderPtr) {
      this.m_instance = aPointer.m_instance;
      if (this.m_instance) this.m_instance.AddRef();
    } else {
      this.m_instance = aPointer;
    }
  }
  clone() { return new TRenderPtr(this); }

  /** TRenderPtr(TRenderPtr&& aOther) noexcept */
  static movedFrom(aOther) {
    const self = new TRenderPtr();
    self.Swap(aOther);
    return self;
  }

  /** ~TRenderPtr() */
  destroy() { this.Release(); }

  /** explicit operator bool() const noexcept */
  toBool() { return this.m_instance !== null; }

  /** TRenderPtr& operator=(const TRenderPtr& aRhs) noexcept */
  assign(aRhs) {
    const tmp = new TRenderPtr(aRhs); // TRenderPtr(aRhs).Swap(*this);
    tmp.Swap(this);
    tmp.destroy();
    return this;
  }

  /** TRenderPtr& operator=(TRenderPtr&& aRhs) noexcept */
  moveAssign(aRhs) {
    this.Swap(aRhs);
    return this;
  }

  /** T* operator->() const noexcept */
  ptr() { return this.m_instance; }

  /** T& operator*() const noexcept */
  deref() { return this.m_instance; }

  /** void Swap(TRenderPtr& aOther) noexcept */
  Swap(aOther) { [this.m_instance, aOther.m_instance] = [aOther.m_instance, this.m_instance]; }

  /** T* GetPtr() const noexcept */
  GetPtr() { return this.m_instance; }

  // ---- private in C++ -------------------------------------------------------------------------------------------
  /** void Release() */
  Release() {
    if (this.m_instance) this.m_instance.Release();
  }
}
L.struct(TRenderPtr, 'TRenderPtr', {template: ['T'], templateDefaults: {T: 'IRenderObject'}, fields: {m_instance: 'T*'}});
L.RED4EXT_ASSERT_SIZE('TRenderPtr<>', 0x8);

module.exports = {IRenderObject, TRenderPtr};
