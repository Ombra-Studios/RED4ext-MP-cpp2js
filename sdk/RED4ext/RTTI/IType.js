'use strict';
// Translated from RED4ext.SDK include/RED4ext/RTTI/IType.hpp + IType-inl.hpp (src/RTTI/IType.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// rtti::IType is the base of every engine type description. Most of its virtual functions are implemented by the
// game; a JS object has no engine vtable, so those throw unless a JS subclass overrides them. `void* aInstance`
// / `void* aMemory` arguments point to a value of the described type.
// The deprecated out-parameter overloads would be hidden by the overrides of derived classes, so they have their
// own names: GetName(CName&) -> GetNameInto, GetName2(CName&) -> GetName2Into, GetTypeName(CString&) -> GetTypeNameInto.
const L = require('../../runtime/layout.js');
const {CName} = require('../CName.js');
const {CString} = require('../CString.js');
require('../IO/BaseStream.js');
require('../InstanceType.js');
const {rtti: {ERTTIType}} = require('./ERTTIType.js');

class IType {
  /** IType() : unk8(0) */
  constructor() {
    this.unk8 = null; // void*
  }

  /** virtual ~IType() = default; // 00 */
  destroy() {}

  /** virtual CString GetTypeName() const; // 28 */
  GetTypeName() {
    switch (this.GetType()) {
      case ERTTIType.Name: return new CString('RT_Name');
      case ERTTIType.Fundamental: return new CString('RT_Fundamental');
      case ERTTIType.Class: return new CString('RT_Class');
      case ERTTIType.Array: return new CString('RT_Array');
      case ERTTIType.Simple: return new CString('RT_Simple');
      case ERTTIType.Enum: return new CString('RT_Enum');
      case ERTTIType.StaticArray: return new CString('RT_StaticArray');
      case ERTTIType.NativeArray: return new CString('RT_NativeArray');
      case ERTTIType.Pointer: return new CString('RT_Pointer');
      case ERTTIType.Handle: return new CString('RT_Handle');
      case ERTTIType.WeakHandle: return new CString('RT_WeakHandle');
      case ERTTIType.ResourceReference: return new CString('RT_ResourceReference');
      case ERTTIType.ResourceAsyncReference: return new CString('RT_ResourceAsyncReference');
      case ERTTIType.BitField: return new CString('RT_BitField');
      case ERTTIType.LegacySingleChannelCurve: return new CString('RT_LegacySingleChannelCurve');
      case ERTTIType.ScriptReference: return new CString('RT_ScriptReference');
      default: return new CString('Unhandled ERTTITypeType');
    }
  }

  /** virtual CName GetComputedName() const; // 30 */
  GetComputedName() {
    const hash = this.GetName();
    if (!hash.IsNone()) {
      let name = 'script_ref:';
      name += hash.ToString();
      return CNamePool.Add(name);
    }
    return new CName(0n);
  }

  /** virtual void Move(void* aLhs, void* aRhs) const; // 58 */
  Move(aLhs, aRhs) { this.Assign(aLhs, aRhs); }

  /** virtual bool ToString(const void* aInstance, CString& aOut) const; // 68 */
  ToString(aInstance, aOut) { return false; }

  /** virtual bool FromString(void* aInstance, const CString& aString) const; // 70 */
  FromString(aInstance, aString) { return false; }

  /** virtual bool sub_78(); // 78 */
  sub_78() { return true; }

  /** virtual bool sub_80(int64_t a1, void* aInstance); // 80 */
  sub_80(a1, aInstance) {
    const func = UniversalRelocFunc(AddressHashes.CBaseRTTIType_sub_80); // bool (*)(IType*, int64_t, void*)
    return func(this, a1, aInstance);
  }

  /** virtual bool sub_88(int64_t a1, void* aInstance); // 88 */
  sub_88(a1, aInstance) {
    const func = UniversalRelocFunc(AddressHashes.CBaseRTTIType_sub_88);
    return func(this, a1, aInstance);
  }

  /** virtual bool sub_90(int64_t a1, void* aInstance, CString& a3, int64_t a4); // 90 */
  sub_90(a1, aInstance, a3, a4) {
    const func = UniversalRelocFunc(AddressHashes.CBaseRTTIType_sub_90);
    return func(this, a1, aInstance, a3, a4);
  }

  /** virtual bool sub_98(int64_t a1, void* aInstance, CString& a3, int64_t a4, bool a5); // 98 */
  sub_98(a1, aInstance, a3, a4, a5) {
    const func = UniversalRelocFunc(AddressHashes.CBaseRTTIType_sub_98);
    return func(this, a1, aInstance, a3, a4, a5);
  }

  /** virtual bool sub_A0(int64_t a1, CString& a2, bool a3); // A0 */
  sub_A0(a1, a2, a3) {
    const func = UniversalRelocFunc(AddressHashes.CBaseRTTIType_sub_A0);
    return func(this, a1, a2, a3);
  }

  /** virtual bool sub_A8(); // A8 */
  sub_A8() { return false; }

  /** virtual void sub_B0(int64_t a1, int64_t a2); // B0 */
  sub_B0(a1, a2) {}

  /** virtual Memory::IAllocator* GetAllocator() const; // B8 */
  GetAllocator() { return RTTIAllocator.Get(); }

  // #pragma region deprecated
  /** [[deprecated("Use 'GetName()' instead.")]] inline void GetName(CName& aOut) const */
  GetNameInto(aOut) { aOut.assign(this.GetName()); }
  /** [[deprecated("Use 'GetComputedName()' instead.")]] inline CName GetName2() const */
  GetName2() { return this.GetComputedName(); }
  /** [[deprecated("Use 'GetComputedName()' instead.")]] inline void GetName2(CName& aOut) const */
  GetName2Into(aOut) { aOut.assign(this.GetComputedName()); }
  /** [[deprecated("Use 'GetTypeName()' instead.")]] inline void GetTypeName(CString& aOut) const */
  GetTypeNameInto(aOut) {
    const name = this.GetTypeName();
    aOut.assign(name);
  }
  /** [[deprecated("Use 'Construct()' instead.")]] inline void Init(void* aMemory) const */
  Init(aMemory) { this.Construct(aMemory); }
  /** [[deprecated("Use 'Destruct()' instead.")]] inline void Destroy(void* aMemory) const */
  Destroy(aMemory) { this.Destruct(aMemory); }
  // #pragma endregion
}
L.struct(IType, 'rtti::IType', {
  vtable: {
    '~IType': 0x00,
    GetName: 0x08,          // virtual CName GetName() const = 0;
    GetSize: 0x10,          // virtual uint32_t GetSize() const = 0;
    GetAlignment: 0x18,     // virtual uint32_t GetAlignment() const = 0;
    GetType: 0x20,          // virtual ERTTIType GetType() const = 0;
    GetTypeName: 0x28,
    GetComputedName: 0x30,
    Construct: 0x38,        // virtual void Construct(void* aMemory) const = 0;
    Destruct: 0x40,         // virtual void Destruct(void* aMemory) const = 0;
    IsEqual: 0x48,          // virtual const bool IsEqual(const void* aLhs, const void* aRhs, uint32_t a3 = 0) = 0;
    Assign: 0x50,           // virtual void Assign(void* aLhs, const void* aRhs) const = 0;
    Move: 0x58,
    Unserialize: 0x60,      // virtual bool Unserialize(BaseStream* aStream, void* aInstance, int64_t a3) const = 0;
    ToString: 0x68,
    FromString: 0x70,
    sub_78: 0x78,
    sub_80: 0x80,
    sub_88: 0x88,
    sub_90: 0x90,
    sub_98: 0x98,
    sub_A0: 0xA0,
    sub_A8: 0xA8,
    sub_B0: 0xB0,
    GetAllocator: 0xB8,
  },
  fields: {
    unk8: 'void*',
  },
});
L.RED4EXT_ASSERT_SIZE(IType, 0x10);

module.exports = {rtti: {IType}};

// included by the -inl.hpp (after the declarations above)
const {CNamePool} = require('../CNamePool.js');
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('../Relocation.js');
const {Memory: {RTTIAllocator}} = require('../Memory/Allocators.js');
