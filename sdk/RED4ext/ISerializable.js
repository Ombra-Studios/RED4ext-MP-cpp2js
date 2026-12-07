'use strict';
// Translated from RED4ext.SDK include/RED4ext/ISerializable.hpp + ISerializable-inl.hpp (src/ISerializable.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   operator const WeakHandle<ISerializable>&() -> toWeakHandle()      operator Handle<ISerializable>() -> toHandle()
//   ~ISerializable()                             -> destroy()
//   RED4EXT_IMPL_NATIVE_TYPE()                   -> RED4EXT_IMPL_NATIVE_TYPE(cls), applied to the class after its body
// The constructor numbers every object from the game's global counter and the destructor unregisters that number.
// A JS object is not a game object: both go through JS-local stand-ins (see the end of this file).
const L = require('../runtime/layout.js');
const engine = require('../runtime/engine.js');
const {Ref} = require('../runtime/ref.js');
const V = require('../runtime/value.js');
require('./Common.js');
const {Handle, WeakHandle} = require('./Handle.js');

class PostLoadParams {
  constructor(aInit) { L.init(this, PostLoadParams, aInit); }
}
L.struct(PostLoadParams, 'PostLoadParams', {fields: {disablePreInitialization: ['bool', 0x00]}});
L.RED4EXT_ASSERT_SIZE(PostLoadParams, 0x1);

class ISerializable {
  /** ISerializable() */
  constructor() {
    this.ref = new WeakHandle();   // 08 - Initialized in Handle ctor
    this.unk18 = new WeakHandle(); // 18
    this.unk28 = 0n;               // 28 - Global incremental ID, used in serialization

    const s_globalIDCounter = new UniversalRelocPtr(AddressHashes.ISerializable_Counter); // UniversalRelocPtr<volatile int64_t>
    // unk28 = InterlockedIncrement64(s_globalIDCounter.GetAddr());
    const counter = s_globalIDCounter.GetAddr();
    counter.value = BigInt.asIntN(64, BigInt(counter.value) + 1n);
    this.unk28 = BigInt.asUintN(64, counter.value);
  }

  /** virtual CClass* GetType(); // 08 */
  GetType() { return this.GetNativeType(); }

  /** virtual Memory::IAllocator* GetAllocator(); // 10 */
  GetAllocator() { return ScriptAllocator.Get(); }

  /** virtual ~ISerializable(); // 18 */
  destroy() {
    const func = UniversalRelocFunc(AddressHashes.ISerializable_Unregister); // void (*)(ISerializable*, uint64_t)
    func(this, this.unk28);
    // the members are destroyed after the body, in reverse order of declaration
    this.unk18.destroy();
    this.ref.destroy();
  }

  /** virtual void sub_20(); // 20 */
  sub_20() {}

  /** virtual void PostLoad(const PostLoadParams& aParams); // 28 */
  PostLoad(aParams) {}

  /** virtual bool sub_30(); // 30 */
  sub_30() {
    const func = UniversalRelocFunc(AddressHashes.ISerializable_sub_30); // bool (*)(ISerializable*)
    return func(this);
  }

  /** virtual void sub_38(); // 38 */
  sub_38() {}

  /** virtual bool sub_40(BaseStream* aStream); // 40 */
  sub_40(aStream) {
    const func = UniversalRelocFunc(AddressHashes.ISerializable_sub_40); // bool (*)(ISerializable*, BaseStream*)
    return func(this, aStream);
  }

  /** virtual bool sub_48(int64_t a1); // 48 */
  sub_48(a1) {
    const type = this.GetType();
    return type.sub_80(a1, this);
  }

  /** virtual bool sub_50(int64_t a1); // 50 */
  sub_50(a1) {
    const type = this.GetType();
    return type.sub_88(a1, this);
  }

  sub_58() { return false; } // 58
  sub_60() { return false; } // 60
  sub_68() { return false; } // 68
  sub_70() { return true; }  // 70

  /** virtual int64_t sub_78(int64_t a1, int64_t a2, uint8_t a3, int64_t a4, int64_t a5); // 78 */
  sub_78(a1, a2, a3, a4, a5) {
    const func = UniversalRelocFunc(AddressHashes.ISerializable_sub_78); // int64_t (*)(ISerializable*, int64_t, int64_t, uint8_t, int64_t, int64_t)
    return func(this, a1, a2, a3, a4, a5);
  }

  sub_80() { return false; } // 80
  sub_88() {}                // 88
  sub_90() { return false; } // 90
  sub_98() { return false; } // 98

  /** virtual void* sub_A0(); // A0 */
  sub_A0() {
    const func = UniversalRelocFunc(AddressHashes.ISerializable_sub_A0); // void* (*)(ISerializable*)
    return func(this);
  }

  /** virtual CClass* sub_A8(); // A8 */
  sub_A8() { return this.GetType(); }

  /** virtual void sub_B0(void* a1); // B0 */
  sub_B0(a1) { V.memset(a1, 0, 0x20); }

  /** virtual CString sub_B8(); // B8 */
  sub_B8() {
    const type = this.GetType();
    const name = type.GetName();
    return new CString(name.ToString());
  }

  /** virtual void* sub_C0(void* a1); // C0 */
  sub_C0(a1) {
    const func = UniversalRelocFunc(AddressHashes.ISerializable_sub_C0); // void* (*)(ISerializable*, void*)
    return func(this, a1);
  }

  /** virtual void* sub_C8(void* a1); // C8 */
  sub_C8(a1) {
    V.memset(a1, 0, 0x10);
    return a1;
  }

  /** virtual bool CanBeDestructed(); // D0 */
  CanBeDestructed() { return true; }

  /** operator const WeakHandle<ISerializable>&() const noexcept */
  toWeakHandle() { return this.ref; }

  /** operator Handle<ISerializable>() noexcept */
  toHandle() {
    if (this.ref.instance) return new Handle(this.ref);
    else return new Handle(this);
  }
}
L.struct(ISerializable, 'ISerializable', {
  vtable: {
    GetNativeType: 0x00, // virtual CClass* GetNativeType() = 0;
    GetType: 0x08,
    GetAllocator: 0x10,
    '~ISerializable': 0x18,
    sub_20: 0x20,
    PostLoad: 0x28,
    sub_30: 0x30,
    sub_38: 0x38,
    sub_40: 0x40,
    sub_48: 0x48,
    sub_50: 0x50,
    sub_58: 0x58,
    sub_60: 0x60,
    sub_68: 0x68,
    sub_70: 0x70,
    sub_78: 0x78,
    sub_80: 0x80,
    sub_88: 0x88,
    sub_90: 0x90,
    sub_98: 0x98,
    sub_A0: 0xA0,
    sub_A8: 0xA8,
    sub_B0: 0xB0,
    sub_B8: 0xB8,
    sub_C0: 0xC0,
    sub_C8: 0xC8,
    CanBeDestructed: 0xD0,
  },
  fields: {
    ref: ['WeakHandle<ISerializable>', 0x08],
    unk18: ['WeakHandle<ISerializable>', 0x18],
    unk28: ['uint64_t', 0x28],
  },
});
L.RED4EXT_ASSERT_SIZE(ISerializable, 0x30);

/**
 * #define RED4EXT_IMPL_NATIVE_TYPE()
 *     CClass* GetNativeType() override { return CRTTISystem::Get()->GetClass(NAME); }
 * The macro is written inside a class body upstream. Here it is applied to the class: `NAME` is its static NAME.
 */
function RED4EXT_IMPL_NATIVE_TYPE(cls) {
  Object.defineProperty(cls.prototype, 'GetNativeType', {
    value() {
      const {CRTTISystem} = require('./RTTISystem.js');
      return CRTTISystem.Get().GetClass(cls.NAME);
    },
    writable: true, configurable: true, enumerable: false,
  });
  return cls;
}

module.exports = {PostLoadParams, ISerializable, RED4EXT_IMPL_NATIVE_TYPE};

// included by the -inl.hpp (after the declarations above)
const {CString} = require('./CString.js');
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {Memory: {ScriptAllocator}} = require('./Memory/Allocators.js');
require('./RTTITypes.js');
const {UniversalRelocFunc, UniversalRelocPtr} = require('./Relocation.js');

// ---------------------------------------------------------------------------------------------------------------
// JS-local engine stand-ins (not in the upstream header)
// ---------------------------------------------------------------------------------------------------------------
// ISerializable_Counter is the game's global object counter and ISerializable_Unregister removes an object's
// number from the game's bookkeeping. JS objects never enter that bookkeeping, so they are numbered by a counter
// of this JS runtime (the numbers are unrelated to the game's) and there is nothing to unregister.
engine.implement(AddressHashes.ISerializable_Counter, new Ref(0n), 'ISerializable_Counter', 'a counter of this JS runtime; the ids are unrelated to the game\'s');
engine.implement(AddressHashes.ISerializable_Unregister, (aThis, aId) => {}, 'ISerializable_Unregister', 'no-op: JS objects are not in the game\'s table');
