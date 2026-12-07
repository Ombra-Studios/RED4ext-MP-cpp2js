'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/CProperty.hpp + CProperty-inl.hpp (src/Scripting/CProperty.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The member templates take T only to cast pointers; JS needs no cast, so they are plain methods:
//   IsEqual<T>(aInstance, aValue, a3)  -> IsEqual(aInstance, aValue, a3)
//   SetValue<T>(aInstance, aValue)     -> SetValue(aInstance, aValue)
//   GetValue<T>(aInstance)             -> GetValue(aInstance)      (T not a pointer: a copy of the value)
//   GetValue<T*>(aInstance)            -> GetValuePtr(aInstance)   (T a pointer: the pointer to the value)
//   GetValuePtr<T>(aInstance)          -> GetValuePtr(aInstance)
// A value argument that is an object or a slot counts as the pointer to itself (`&aValue`); a scalar is passed
// through a temporary slot. GetValuePtr finds the member that lives `valueOffset` bytes into the instance through
// the declared layout of its class (see value.offsetPtr).
const L = require('../../runtime/layout.js');
const {u32} = require('../../runtime/ints.js');
const {deref} = require('../../runtime/ref.js');
const V = require('../../runtime/value.js');
const {CName} = require('../CName.js');

/** struct CProperty::Flags */
class CProperty_Flags {
  constructor(aInit) { L.init(this, CProperty_Flags, aInit); }
  clone() { return new CProperty_Flags(this); }
}
L.struct(CProperty_Flags, 'CProperty::Flags', {fields: {
  b0: 'uint64_t:1',                           // 00
  b1: 'uint64_t:1',                           // 01
  b2: 'uint64_t:1',                           // 02
  notSerializable: 'uint64_t:1',              // 03
  notSerializableInCookedMode: 'uint64_t:1',  // 04
  isScripted: 'uint64_t:1',                   // 05
  isReturn: 'uint64_t:1',                     // 06
  b7: 'uint64_t:1',                           // 07
  isLocalVar: 'uint64_t:1',                   // 08
  isOut: 'uint64_t:1',                        // 09
  isOptional: 'uint64_t:1',                   // 0A
  b11: 'uint64_t:1',                          // 0B
  b12: 'uint64_t:1',                          // 0C
  b13: 'uint64_t:1',                          // 0D
  isOverriding: 'uint64_t:1',                 // 0E
  b15: 'uint64_t:1',                          // 0F
  isPrivate: 'uint64_t:1',                    // 10
  isProtected: 'uint64_t:1',                  // 11
  isPublic: 'uint64_t:1',                     // 12
  b19: 'uint64_t:2',                          // 13
  inValueHolder: 'uint64_t:1',                // 15 - When true, acquire value from holder
  b22: 'uint64_t:5',                          // 16
  isHandle: 'uint64_t:1',                     // 1B
  isPersistent: 'uint64_t:1',                 // 1C
  b29: 'uint64_t:1',                          // 1D
  onlySerializableInCookedMode: 'uint64_t:1', // 1E
  b31: 'uint64_t:1',                          // 1F
  b32: 'uint64_t:1',                          // 20
  isSavable: 'uint64_t:1',                    // 21
  b34: 'uint64_t:30',
}});
L.RED4EXT_ASSERT_SIZE(CProperty_Flags, 0x8);

class CProperty {
  /**
   * CProperty(rtti::IType* aType, const char* aName, CClass* aParent = nullptr, uint32_t aValueOffset = 0,
   *           const char* aGroup = nullptr, Flags aFlags = {});
   */
  constructor(aType, aName, aParent = null, aValueOffset = 0, aGroup = null, aFlags = {}) {
    this.type = aType;                        // 00
    this.name = new CName();                  // 08
    this.group = new CName();                 // 10
    this.parent = aParent;                    // 18
    this.valueOffset = u32(aValueOffset);     // 20
    this.flags = new CProperty_Flags(aFlags); // 28

    const memberPrefix = 'm_';
    const length = memberPrefix.length; // sizeof(memberPrefix) - 1
    // if (strncmp(aName, memberPrefix, length) == 0) aName += length;
    if (aName.slice(0, length) === memberPrefix) aName = aName.slice(length);

    this.name = CNamePool.Add(aName);
    this.group = CNamePool.Add(aGroup);
  }

  /**
   * static CProperty* Create(rtti::IType* aType, const char* aName, CClass* aParent = nullptr, uint32_t aValueOffset = 0,
   *                          const char* aGroup = nullptr, Flags aFlags = {});
   */
  static Create(aType, aName, aParent = null, aValueOffset = 0, aGroup = null, aFlags = {}) {
    const allocator = new RTTIPropertyAllocator();
    const prop = allocator.Alloc(CProperty); // allocator.Alloc<CProperty>()
    if (!prop) return null;

    return V.construct(prop, CProperty, aType, aName, aParent, aValueOffset, aGroup, aFlags); // new (prop) CProperty(...)
  }

  /** template<typename T> bool IsEqual(void* aInstance, T aValue, uint32_t a3 = 0) const */
  IsEqual(aInstance, aValue, a3 = 0) {
    const currValue = this.GetValuePtr(aInstance);
    // if constexpr (std::is_pointer_v<T>) return type->IsEqual(currValue, aValue, a3);
    return this.type.IsEqual(currValue, V.pointerTo(aValue), a3); // type->IsEqual(currValue, &aValue, a3)
  }

  /** template<typename T> void SetValue(void* aInstance, T aValue) const */
  SetValue(aInstance, aValue) {
    const prevValue = this.GetValuePtr(aInstance);
    // if constexpr (std::is_pointer_v<T>) type->Assign(prevValue, aValue); else type->Assign(prevValue, &aValue);
    this.type.Assign(prevValue, V.pointerTo(aValue));
  }

  /** template<typename T> T GetValue(void* aInstance) const  (T not a pointer) : return *GetValuePtr<T>(aInstance); */
  GetValue(aInstance) {
    return V.copy(deref(this.GetValuePtr(aInstance)));
  }

  /** template<typename T> T* GetValuePtr(void* aInstance) const */
  GetValuePtr(aInstance) {
    let holder = aInstance;
    if (this.flags.inValueHolder) {
      const scriptable = aInstance; // static_cast<IScriptable*>(aInstance)
      holder = scriptable.GetValueHolder();
    }

    return V.offsetPtr(holder, this.valueOffset); // reinterpret_cast<T*>(reinterpret_cast<uintptr_t>(holder) + valueOffset)
  }
}
CProperty.Flags = CProperty_Flags;
L.struct(CProperty, 'CProperty', {fields: {
  type: ['rtti::IType*', 0x00],
  name: ['CName', 0x08],
  group: ['CName', 0x10],
  parent: ['CClass*', 0x18],
  valueOffset: ['uint32_t', 0x20],
  flags: ['Flags', 0x28],
}});
L.RED4EXT_ASSERT_SIZE(CProperty, 0x30);
L.RED4EXT_ASSERT_OFFSET(CProperty, 'type', 0x0);
L.RED4EXT_ASSERT_OFFSET(CProperty, 'name', 0x8);
L.RED4EXT_ASSERT_OFFSET(CProperty, 'parent', 0x18);
L.RED4EXT_ASSERT_OFFSET(CProperty, 'valueOffset', 0x20);
L.RED4EXT_ASSERT_OFFSET(CProperty, 'flags', 0x28);

module.exports = {CProperty};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('../Detail/AddressHashes.js');
require('../InstanceType.js');
require('../RTTITypes.js');
require('../Relocation.js');
require('./IScriptable.js');

// included by the -inl.hpp (after the declarations above)
const {CNamePool} = require('../CNamePool.js');
const {Memory: {RTTIPropertyAllocator}} = require('../Memory/Allocators.js');
