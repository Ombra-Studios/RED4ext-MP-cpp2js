'use strict';
// Translated from RED4ext.SDK include/RED4ext/RTTITypes.hpp + RTTITypes-inl.hpp (src/RTTITypes.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The engine's type descriptions: CClass, CEnum, CBitfield and the array / pointer / handle / reference types.
//   TTypedClass<T>                    -> TTypedClass.of(T)   (T is a translated class with a registered layout)
//   CClass::Flags{.isNative = true}   -> new CClass.Flags({isNative: true})   (bit-fields are numeric members)
//   a `void*` that points to a value  -> the object itself, or a slot whose `value` it is (sdk/runtime/ref.js)
// The array / pointer / handle / curve types have no constructor upstream (the engine creates them); their JS
// classes can be instantiated, but every function the game implements throws.
const L = require('../runtime/layout.js');
const B = require('../runtime/bytes.js');
const {i8, i16, i32, i64, u8, u16, u32, u64} = require('../runtime/ints.js');
const {deref, store} = require('../runtime/ref.js');
const V = require('../runtime/value.js');
const {CName} = require('./CName.js');
require('./CString.js');
const {Callback} = require('./Callback.js');
const {DynArray} = require('./Containers/DynArray.js');
const {HashMap} = require('./HashMap.js');
require('./InstanceType.js');
const {Map} = require('./Map.js');
const {SharedSpinLock} = require('./SharedSpinLock.js');
const {AlignUp} = require('./Utils.js');
const {rtti: {ERTTIType}} = require('./RTTI/ERTTIType.js');
const {rtti: {IType}} = require('./RTTI/IType.js');

// `*static_cast<const T*>(p)` and `*static_cast<T*>(p) = v` for a scalar behind a `void*` (a slot, or bytes read as T)
const load = (p, T) => deref(B.typed(p, T));
const save = (p, T, v) => store(B.typed(p, T), v);

// using ERTTIType [[deprecated("Use 'rtti::ERTTIType' instead.")]] = rtti::ERTTIType;
L.alias('ERTTIType', 'rtti::ERTTIType');
// using CBaseRTTIType [[deprecated("Use 'rtti::IType' instead.")]] = rtti::IType;
L.alias('CBaseRTTIType', 'rtti::IType');
const CBaseRTTIType = IType;

// ---------------------------------------------------------------------------------------------------------------
// CClass
// ---------------------------------------------------------------------------------------------------------------
/** struct CClass::Flags */
class CClass_Flags {
  /** Flags{} / Flags{.isNative = true} / a copy of another Flags */
  constructor(aInit) { L.init(this, CClass_Flags, aInit); }
  clone() { return new CClass_Flags(this); }
}
L.struct(CClass_Flags, 'CClass::Flags', {fields: {
  isAbstract: 'uint32_t:1',                      // 00
  isNative: 'uint32_t:1',                        // 01
  isScriptedClass: 'uint32_t:1',                 // 02
  isScriptedStruct: 'uint32_t:1',                // 03
  hasNoDefaultObjectSerialization: 'uint32_t:1', // 04
  isAlwaysTransient: 'uint32_t:1',               // 05
  isImportOnly: 'uint32_t:1',                    // 06
  isPrivate: 'uint32_t:1',                       // 07
  isProtected: 'uint32_t:1',                     // 08
  isTestOnly: 'uint32_t:1',                      // 09
  isSavable: 'uint32_t:1',                       // 0A
  b10: 'uint32_t:21',                            // 0B
}});
L.RED4EXT_ASSERT_SIZE(CClass_Flags, 0x4);

/** struct CClass::Listener */
class CClass_Listener {
  constructor(aInit) { L.init(this, CClass_Listener, aInit); }
}
L.struct(CClass_Listener, 'CClass::Listener', {fields: {
  callback: ['Callback<void (*)(IScriptable&, Handle<IScriptable>&), 16>', 0x00],
  callbackName: ['CName', 0x18],
  eventTypeId: ['int16_t', 0x20],
  isScripted: ['bool', 0x22],
}});
L.RED4EXT_ASSERT_SIZE(CClass_Listener, 0x28);
L.RED4EXT_ASSERT_OFFSET(CClass_Listener, 'callbackName', 0x18);
L.RED4EXT_ASSERT_OFFSET(CClass_Listener, 'isScripted', 0x22);

class CClass extends IType {
  /** CClass(CName aName, uint32_t aSize, Flags aFlags) */
  constructor(aName, aSize, aFlags) {
    super();
    const rtti = RTTIAllocator.Get();
    // members are initialised in declaration order, as C++ does whatever the order of the initialiser list
    this.parent = null;                                                            // 10  CClass*
    this.name = new CName(aName);                                                  // 18
    this.computedName = IType.prototype.GetComputedName.call(this);                // 20  rtti::IType::GetComputedName()
    this.props = new (DynArray.of('CProperty*'))(rtti);                            // 28
    this.overriddenProps = new (DynArray.of('CProperty*'))(rtti);                  // 38
    this.funcs = new (DynArray.of('CClassFunction*'))(rtti);                       // 48
    this.staticFuncs = new (DynArray.of('CClassStaticFunction*'))(rtti);           // 58
    this.size = u32(aSize);                                                        // 68
    this.holderSize = 0;                                                           // 6C
    this.flags = new CClass_Flags(aFlags);                                         // 70
    this.alignment = 4;                                                            // 74
    this.funcsByName = new (HashMap.of('CName', 'CClassFunction*'))(rtti);         // 78
    this.unkA8 = new (HashMap.of('void*', 'void*'))(rtti);                         // A8
    this.unkD8 = 0n;                                                               // D8
    this.unkE0 = 0n;                                                               // E0
    this.propsByName = new (HashMap.of('CName', 'CProperty*'))(rtti);              // E8
    this.unk118 = new (DynArray.of('CProperty*'))(rtti);                           // 118 - More entries than 0x28, will contain native props
    this.unk128 = new (DynArray.of('void*'))(rtti);                                // 128
    this.unk138 = new (DynArray.of('CProperty*'))(rtti);                           // 138 - Only RT_Class types?
    this.unk148 = new (DynArray.of('void*'))(rtti);                                // 148
    this.defaults = new (Map.of('CName', 'Variant*'))(ScriptAllocator.Get());      // 158
    this.unk180 = new (HashMap.of('void*', 'void*'))(rtti);                        // 180
    this.listeners = new (DynArray.of('CClass::Listener'))(rtti);                  // 1B0 - Event listeners
    this.listening = new Int8Array(256);                                           // 1C0 - Bitmask of event types that this class listens to
    this.eventTypeId = -1;                                                         // 2C0 - Assigned to event classes only
    this.unk2C4 = -1;                                                              // 2C4
    this.unk2C8 = new SharedSpinLock();                                            // 2C8
    this.unk2C9 = 0xE6;                                                            // 2C9
    // std::memset(listening, 0, sizeof(listening));  -- a new Int8Array is zero-filled
  }

  GetName() { return this.name.clone(); }                  // 08
  GetSize() { return this.size; }                          // 10
  GetAlignment() { return this.alignment; }                // 18
  GetType() { return ERTTIType.Class; }                    // 20
  GetComputedName() { return this.computedName.clone(); }  // 30
  Construct(aMemory) { this.ConstructCls(aMemory); }       // 38
  Destruct(aMemory) { this.DestructCls(aMemory); }         // 40

  /** bool Unserialize(BaseStream* aStream, void* aInstance, int64_t a3) const final; // 60 */
  Unserialize(aStream, aInstance, a3) {
    const func = UniversalRelocFunc(AddressHashes.CClass_Unserialize); // bool (*)(const CClass*, BaseStream*, void*, int64_t)
    return func(this, aStream, aInstance, a3);
  }

  /** bool ToString(const void* aInstance, CString& aOut) const final; // 68 */
  ToString(aInstance, aOut) {
    const func = UniversalRelocFunc(AddressHashes.CClass_ToString); // bool (*)(const CClass*, const void*, CString&)
    return func(this, aInstance, aOut);
  }

  /** bool sub_80(int64_t a1, void* aInstance) final; // 80 */
  sub_80(a1, aInstance) {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_80); // bool (*)(const CClass*, int64_t, void*)
    return func(this, a1, aInstance);
  }

  /** bool sub_88(int64_t a1, void* aInstance) final; // 88 */
  sub_88(a1, aInstance) {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_88); // bool (*)(const CClass*, int64_t, void*)
    return func(this, a1, aInstance);
  }

  /** bool sub_90(int64_t a1, void* aInstance, CString& a3, int64_t a4) final; // 90 */
  sub_90(a1, aInstance, a3, a4) {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_90); // bool (*)(const CClass*, int64_t, void*, CString&, int64_t)
    return func(this, a1, aInstance, a3, a4);
  }

  /** bool sub_98(int64_t a1, void* aInstance, CString& a3, int64_t a4, bool a5) final; // 98 */
  sub_98(a1, aInstance, a3, a4, a5) {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_98); // bool (*)(const CClass*, int64_t, void*, CString&, int64_t, bool)
    return func(this, a1, aInstance, a3, a4, a5);
  }

  /** bool sub_A0(int64_t a1, CString& a2, bool a3) final; // A0 */
  sub_A0(a1, a2, a3) {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_A0); // bool (*)(const CClass*, int64_t, CString&, bool)
    return func(this, a1, a2, a3);
  }

  /** void sub_B0(int64_t a1, int64_t a2) final; // B0 */
  sub_B0(a1, a2) {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_B0); // bool (*)(const CClass*, int64_t, int64_t)
    func(this, a1, a2);
  }

  /** virtual void sub_C0(); // C0 */
  sub_C0() {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_C0); // void (*)(CClass*)
    func(this);
  }

  /** virtual uint32_t GetMaxAlignment() const; // C8 */
  GetMaxAlignment() {
    const func = UniversalRelocFunc(AddressHashes.CClass_GetMaxAlignment); // uint32_t (*)(const CClass*)
    return func(this);
  }

  /** virtual bool sub_D0() const; // D0 */
  sub_D0() {
    const func = UniversalRelocFunc(AddressHashes.CClass_sub_D0); // bool (*)(const CClass*)
    return func(this);
  }

  /** void* CreateInstance(bool aZeroMemory = false) const; */
  CreateInstance(aZeroMemory = false) {
    const func = UniversalRelocFunc(AddressHashes.CClass_CreateInstance); // void* (*)(const CClass*, uint32_t, bool)
    return func(this, this.GetSize(), aZeroMemory);
  }

  /** bool IsA(const rtti::IType* aType) const; */
  IsA(aType) {
    if (this === aType) return true;
    if (this.parent) return this.parent.IsA(aType);
    return false;
  }

  /** CProperty* GetProperty(CName aName); */
  GetProperty(aName) {
    const func = UniversalRelocFunc(AddressHashes.CClass_GetProperty); // CProperty* (*)(CClass*, CName)
    return func(this, aName);
  }

  /** CClassFunction* GetFunction(CName aShortName) const; */
  GetFunction(aShortName) {
    for (const func of this.staticFuncs) {
      if (func.shortName.eq(aShortName)) return func;
    }
    for (const func of this.funcs) {
      if (func.shortName.eq(aShortName)) return func;
    }
    if (this.parent) return this.parent.GetFunction(aShortName);
    return null;
  }

  /** void InitializeProperties(void* aInstance); */
  InitializeProperties(aInstance) {
    const initializeProperties = UniversalRelocFunc(AddressHashes.CClass_InitializeProperties); // void (*)(CClass*, void*)
    initializeProperties(this, aInstance);
    const assignDefaultValuesToProperties = UniversalRelocFunc(AddressHashes.CClass_AssignDefaultValuesToProperties); // void (*)(CClass*, void*)
    assignDefaultValuesToProperties(this, aInstance);
  }

  /** void GetProperties(DynArray<CProperty*>& aProps); */
  GetProperties(aProps) {
    const func = UniversalRelocFunc(AddressHashes.CClass_GetProperties); // CProperty* (*)(CClass*, DynArray<CProperty*>&)
    func(this, aProps);
  }

  /** void RegisterFunction(CClassFunction* aFunc); */
  RegisterFunction(aFunc) {
    if (aFunc.flags.isStatic) this.staticFuncs.PushBack(aFunc); // static_cast<CClassStaticFunction*>(aFunc)
    else this.funcs.PushBack(aFunc);
  }

  /** void ClearScriptedData(); */
  ClearScriptedData() {
    const func = UniversalRelocFunc(AddressHashes.CClass_ClearScriptedData); // void (*)(CClass*)
    func(this);
  }

  /** [[deprecated("Use 'ConstructCls()' instead.")]] inline void InitCls(void* aMemory) const */
  InitCls(aMemory) { this.ConstructCls(aMemory); }
  /** [[deprecated("Use 'DestructCls()' instead.")]] inline void DestroyCls(void* aMemory) const */
  DestroyCls(aMemory) { this.DestructCls(aMemory); }
  /** [[deprecated("Use 'CreateInstance()' instead.")]] inline void* AllocInstance(bool aZeroMemory = false) const */
  AllocInstance(aZeroMemory = false) { return this.CreateInstance(aZeroMemory); }
}
CClass.Flags = CClass_Flags;
CClass.Listener = CClass_Listener;
L.struct(CClass, 'CClass', {
  base: 'rtti::IType',
  vtable: {
    sub_C0: 0xC0,
    GetMaxAlignment: 0xC8,
    sub_D0: 0xD0,
    ConstructCls: 0xD8, // virtual void ConstructCls(void* aMemory) const = 0;
    DestructCls: 0xE0,  // virtual void DestructCls(void* aMemory) const = 0;
    AllocMemory: 0xE8,  // virtual void* AllocMemory() const = 0;
  },
  fields: {
    parent: ['CClass*', 0x10],
    name: ['CName', 0x18],
    computedName: ['CName', 0x20],
    props: ['DynArray<CProperty*>', 0x28],
    overriddenProps: ['DynArray<CProperty*>', 0x38],
    funcs: ['DynArray<CClassFunction*>', 0x48],
    staticFuncs: ['DynArray<CClassStaticFunction*>', 0x58],
    size: ['uint32_t', 0x68],
    holderSize: ['uint32_t', 0x6C],
    flags: ['Flags', 0x70],
    alignment: ['uint32_t', 0x74],
    funcsByName: ['HashMap<CName, CClassFunction*>', 0x78],
    unkA8: ['HashMap<void*, void*>', 0xA8],
    unkD8: ['int64_t', 0xD8],
    unkE0: ['int64_t', 0xE0],
    propsByName: ['HashMap<CName, CProperty*>', 0xE8],
    unk118: ['DynArray<CProperty*>', 0x118],
    unk128: ['DynArray<void*>', 0x128],
    unk138: ['DynArray<CProperty*>', 0x138],
    unk148: ['DynArray<void*>', 0x148],
    defaults: ['Map<CName, Variant*>', 0x158],
    unk180: ['HashMap<void*, void*>', 0x180],
    listeners: ['DynArray<Listener>', 0x1B0],
    listening: ['int8_t[256]', 0x1C0],
    eventTypeId: ['int16_t', 0x2C0],
    unk2C4: ['int32_t', 0x2C4],
    unk2C8: ['SharedSpinLock', 0x2C8],
    unk2C9: ['uint8_t', 0x2C9],
  },
});
L.RED4EXT_ASSERT_SIZE(CClass, 0x2D0);
L.RED4EXT_ASSERT_OFFSET(CClass, 'parent', 0x10);
L.RED4EXT_ASSERT_OFFSET(CClass, 'name', 0x18);
L.RED4EXT_ASSERT_OFFSET(CClass, 'props', 0x28);
L.RED4EXT_ASSERT_OFFSET(CClass, 'overriddenProps', 0x38);
L.RED4EXT_ASSERT_OFFSET(CClass, 'funcs', 0x48);
L.RED4EXT_ASSERT_OFFSET(CClass, 'size', 0x68);
L.RED4EXT_ASSERT_OFFSET(CClass, 'flags', 0x70);
L.RED4EXT_ASSERT_OFFSET(CClass, 'alignment', 0x74);

// ---------------------------------------------------------------------------------------------------------------
// TTypedClass<T>
// ---------------------------------------------------------------------------------------------------------------
const typedClasses = new globalThis.Map(); // T -> TTypedClass<T>

/** template<typename T> struct TTypedClass : CClass  --  TTypedClass.of(T) is the class TTypedClass<T>. */
class TTypedClass extends CClass {
  /** TTypedClass(CName aName, CClass::Flags aFlags = {.isNative = true}) : CClass(aName, sizeof(T), aFlags) */
  constructor(aName, aFlags = {isNative: true}) {
    const T = new.target.Type;
    if (!T) throw new TypeError('TTypedClass is a class template: construct TTypedClass.of(T)');
    super(aName, L.sizeOf(T), aFlags);
  }

  static of(T) {
    // static_assert(std::is_class_v<T>, "T must be a struct or class");
    if (typeof T !== 'function') throw new TypeError('T must be a struct or class');
    // std::is_default_constructible_v<T> and std::is_destructible_v<T> cannot be checked for a JS class.
    if (!typedClasses.has(T)) {
      const name = 'TTypedClass<' + (L.nameOf(T) || T.name) + '>';
      const cls = {[name]: class extends TTypedClass {}}[name];
      Object.defineProperty(cls, 'Type', {value: T, enumerable: true});
      Object.defineProperty(cls, 'TemplateArgs', {value: Object.freeze([T])});
      typedClasses.set(T, cls);
    }
    return typedClasses.get(T);
  }

  /** const bool IsEqual(const void* aLhs, const void* aRhs, uint32_t a3 = 0) final // 48 */
  IsEqual(aLhs, aRhs, a3 = 0) {
    // This is doing something extra beside comparing properties, using the native func until we figure it out.
    const func = UniversalRelocFunc(AddressHashes.TTypedClass_IsEqual); // bool (*)(TTypedClass<T>*, const void*, const void*, uint32_t)
    return func(this, aLhs, aRhs, a3);
  }

  /** void Assign(void* aLhs, const void* aRhs) const final // 50 */
  Assign(aLhs, aRhs) {
    const T = this.constructor.Type;
    aLhs = B.typed(aLhs, T); // reinterpret_cast<T*>(aLhs)
    aRhs = B.typed(aRhs, T);
    const lhs = deref(aLhs), rhs = deref(aRhs);
    const copyAssignable = !!lhs && typeof lhs.assign === 'function';
    const copyConstructible = !!rhs && typeof rhs.clone === 'function';
    if (copyAssignable || !copyConstructible) {
      // if constexpr (std::is_copy_assignable_v<T>): the translated operator=, or the implicit member-wise one
      V.assign(aLhs, aRhs); // *reinterpret_cast<T*>(aLhs) = *reinterpret_cast<const T*>(aRhs);
    } else {
      // else if constexpr (std::is_copy_constructible_v<T>)
      V.destroy(lhs);               // reinterpret_cast<T*>(aLhs)->~T();
      V.place(aLhs, rhs.clone());   // new (aLhs) T(*reinterpret_cast<const T*>(aRhs));
    }
  }

  /** void ConstructCls(void* aMemory) const final // D8 */
  ConstructCls(aMemory) {
    const T = this.constructor.Type;
    V.construct(B.typed(aMemory, T), T); // new (aMemory) T();
  }

  /** void DestructCls(void* aMemory) const final // E0 */
  DestructCls(aMemory) {
    V.destroy(deref(B.typed(aMemory, this.constructor.Type))); // static_cast<T*>(aMemory)->~T();
  }

  /** void* AllocMemory() const final // E8 */
  AllocMemory() {
    const classAlignment = this.GetAlignment();
    const alignedSize = AlignUp(this.GetSize(), classAlignment);

    const allocator = this.GetAllocator();
    const allocResult = allocator.AllocAligned(alignedSize, classAlignment);

    // std::memset(allocResult.memory, 0, allocResult.size);  -- a memory block has no bytes in JS
    return allocResult.memory;
  }
}
TTypedClass.Type = null;
L.struct(TTypedClass, 'TTypedClass', {template: ['T'], base: 'CClass'});
L.RED4EXT_ASSERT_SIZE('TTypedClass<CName>', 0x2D0); // sizeof(CClass)

// ---------------------------------------------------------------------------------------------------------------
// CEnum
// ---------------------------------------------------------------------------------------------------------------
/** struct CEnum::Flags */
class CEnum_Flags {
  constructor(aInit) { L.init(this, CEnum_Flags, aInit); }
  clone() { return new CEnum_Flags(this); }
}
L.struct(CEnum_Flags, 'CEnum::Flags', {fields: {
  isScripted: 'uint8_t:1', // 00
  b2: 'uint8_t:7',
}});
L.RED4EXT_ASSERT_SIZE(CEnum_Flags, 0x01);

class CEnum extends IType {
  /** CEnum(CName aName, int8_t aActualSize, Flags aFlags = {}) */
  constructor(aName, aActualSize, aFlags = {}) {
    super();
    const rtti = RTTIAllocator.Get();
    this.name = new CName(aName);                                    // 10
    this.computedName = IType.prototype.GetComputedName.call(this);  // 18  rtti::IType::GetComputedName()
    this.actualSize = u8(aActualSize);                               // 20
    this.flags = new CEnum_Flags(aFlags);                            // 21
    this.hashList = new (DynArray.of('CName'))(rtti);                // 28
    this.valueList = new (DynArray.of('int64_t'))(rtti);             // 38
    this.aliasList = new (DynArray.of('CName'))(rtti);               // 48
    this.aliasValueList = new (DynArray.of('int64_t'))(rtti);        // 58
  }

  GetName() { return this.name.clone(); }                  // 08
  GetSize() { return this.actualSize; }                    // 10
  GetAlignment() { return 1; }                             // 18
  GetType() { return ERTTIType.Enum; }                     // 20
  GetComputedName() { return this.computedName.clone(); }  // 30
  Construct(aMemory) {}                                    // 38  RED4EXT_UNUSED_PARAMETER(aMemory);
  Destruct(aMemory) {}                                     // 40  RED4EXT_UNUSED_PARAMETER(aMemory);

  /** const bool IsEqual(const void* aLhs, const void* aRhs, uint32_t a3 = 0) final; // 48 */
  IsEqual(aLhs, aRhs, a3 = 0) {
    switch (this.actualSize) {
      case 1: return i8(load(aLhs, 'int8_t')) === i8(load(aRhs, 'int8_t'));
      case 2: return i16(load(aLhs, 'int16_t')) === i16(load(aRhs, 'int16_t'));
      case 4: return i32(load(aLhs, 'int32_t')) === i32(load(aRhs, 'int32_t'));
      case 8: return i64(load(aLhs, 'int64_t')) === i64(load(aRhs, 'int64_t'));
    }
    return false;
  }

  /** void Assign(void* aLhs, const void* aRhs) const final; // 50 */
  Assign(aLhs, aRhs) {
    switch (this.actualSize) {
      case 1: save(aLhs, 'int8_t', i8(load(aRhs, 'int8_t'))); break;
      case 2: save(aLhs, 'int16_t', i16(load(aRhs, 'int16_t'))); break;
      case 4: save(aLhs, 'int32_t', i32(load(aRhs, 'int32_t'))); break;
      case 8: save(aLhs, 'int64_t', i64(load(aRhs, 'int64_t'))); break;
    }
  }

  /** bool Unserialize(BaseStream* aStream, void* aInstance, int64_t a3) const final; // 60 */
  Unserialize(aStream, aInstance, a3) {
    const func = UniversalRelocFunc(AddressHashes.CEnum_Unserialize); // bool (*)(const CEnum*, BaseStream*, void*, int64_t)
    return func(this, aStream, aInstance, a3);
  }

  /** bool ToString(const void* aInstance, CString& aOut) const final; // 68 */
  ToString(aInstance, aOut) {
    const func = UniversalRelocFunc(AddressHashes.CEnum_ToString); // bool (*)(const CEnum*, const void*, CString&)
    return func(this, aInstance, aOut);
  }

  /** bool FromString(void* aInstance, const CString& aString) const final; // 70 */
  FromString(aInstance, aString) {
    const func = UniversalRelocFunc(AddressHashes.CEnum_FromString); // bool (*)(const CEnum*, void*, const CString&)
    return func(this, aInstance, aString);
  }
}
CEnum.Flags = CEnum_Flags;
L.struct(CEnum, 'CEnum', {base: 'rtti::IType', fields: {
  name: ['CName', 0x10],
  computedName: ['CName', 0x18],
  actualSize: ['uint8_t', 0x20],
  flags: ['Flags', 0x21],
  hashList: ['DynArray<CName>', 0x28],
  valueList: ['DynArray<int64_t>', 0x38],
  aliasList: ['DynArray<CName>', 0x48],
  aliasValueList: ['DynArray<int64_t>', 0x58],
}});
L.RED4EXT_ASSERT_SIZE(CEnum, 0x68);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'name', 0x10);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'computedName', 0x18);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'actualSize', 0x20);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'flags', 0x21);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'hashList', 0x28);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'valueList', 0x38);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'aliasList', 0x48);
L.RED4EXT_ASSERT_OFFSET(CEnum, 'aliasValueList', 0x58);

// ---------------------------------------------------------------------------------------------------------------
// CBitfield
// ---------------------------------------------------------------------------------------------------------------
/** struct CBitfield::Flags */
class CBitfield_Flags {
  constructor(aInit) { L.init(this, CBitfield_Flags, aInit); }
  clone() { return new CBitfield_Flags(this); }
}
L.struct(CBitfield_Flags, 'CBitfield::Flags', {fields: {
  isScripted: 'uint8_t:1', // 00
  b2: 'uint8_t:7',
}});
L.RED4EXT_ASSERT_SIZE(CBitfield_Flags, 0x01);

class CBitfield extends IType {
  /** CBitfield(CName aName, int8_t aActualSize, Flags aFlags = {}) */
  constructor(aName, aActualSize, aFlags = {}) {
    super();
    this.name = new CName(aName);                                    // 10
    this.computedName = IType.prototype.GetComputedName.call(this);  // 18  rtti::IType::GetComputedName()
    this.actualSize = u8(aActualSize);                               // 20
    this.flags = new CBitfield_Flags(aFlags);                        // 21
    this.validBits = 0n;                                             // 28
    this.bitNames = Array.from({length: 64}, () => new CName());     // 30  std::memset(bitNames, 0, sizeof(bitNames));
  }

  GetName() { return this.name.clone(); }                  // 08
  GetSize() { return this.actualSize; }                    // 10
  GetAlignment() { return 1; }                             // 18
  GetType() { return ERTTIType.BitField; }                 // 20
  GetComputedName() { return this.computedName.clone(); }  // 30
  Construct(aMemory) {}                                    // 38  RED4EXT_UNUSED_PARAMETER(aMemory);
  Destruct(aMemory) {}                                     // 40  RED4EXT_UNUSED_PARAMETER(aMemory);

  /** const bool IsEqual(const void* aLhs, const void* aRhs, uint32_t a3 = 0) final; // 48 */
  IsEqual(aLhs, aRhs, a3 = 0) {
    switch (this.actualSize) {
      case 1: return u8(load(aLhs, 'uint8_t')) === u8(load(aRhs, 'uint8_t'));
      case 2: return u16(load(aLhs, 'uint16_t')) === u16(load(aRhs, 'uint16_t'));
      case 4: return u32(load(aLhs, 'uint32_t')) === u32(load(aRhs, 'uint32_t'));
      case 8: return u64(load(aLhs, 'uint64_t')) === u64(load(aRhs, 'uint64_t'));
    }
    return false;
  }

  /** void Assign(void* aLhs, const void* aRhs) const final; // 50 */
  Assign(aLhs, aRhs) {
    switch (this.actualSize) {
      case 1: save(aLhs, 'uint8_t', u8(load(aRhs, 'uint8_t'))); break;
      case 2: save(aLhs, 'uint16_t', u16(load(aRhs, 'uint16_t'))); break;
      case 4: save(aLhs, 'uint32_t', u32(load(aRhs, 'uint32_t'))); break;
      case 8: save(aLhs, 'uint64_t', u64(load(aRhs, 'uint64_t'))); break;
    }
  }

  /** bool Unserialize(BaseStream* aStream, void* aInstance, int64_t a3) const final; // 60 */
  Unserialize(aStream, aInstance, a3) {
    const func = UniversalRelocFunc(AddressHashes.CBitfield_Unserialize); // bool (*)(const CBitfield*, BaseStream*, void*, int64_t)
    return func(this, aStream, aInstance, a3);
  }

  /** bool ToString(const void* aInstance, CString& aOut) const final; // 68 */
  ToString(aInstance, aOut) {
    const func = UniversalRelocFunc(AddressHashes.CBitfield_ToString); // bool (*)(const CBitfield*, const void*, CString&)
    return func(this, aInstance, aOut);
  }

  /** bool FromString(void* aInstance, const CString& aString) const final; // 70 */
  FromString(aInstance, aString) {
    const func = UniversalRelocFunc(AddressHashes.CBitfield_FromString); // bool (*)(const CBitfield*, void*, const CString&)
    return func(this, aInstance, aString);
  }
}
CBitfield.Flags = CBitfield_Flags;
L.struct(CBitfield, 'CBitfield', {base: 'rtti::IType', fields: {
  name: ['CName', 0x10],
  computedName: ['CName', 0x18],
  actualSize: ['uint8_t', 0x20],
  flags: ['Flags', 0x21],
  validBits: ['uint64_t', 0x28],
  bitNames: ['CName[64]', 0x30],
}});
L.RED4EXT_ASSERT_SIZE(CBitfield, 0x230);
L.RED4EXT_ASSERT_OFFSET(CBitfield, 'name', 0x10);
L.RED4EXT_ASSERT_OFFSET(CBitfield, 'computedName', 0x18);
L.RED4EXT_ASSERT_OFFSET(CBitfield, 'actualSize', 0x20);
L.RED4EXT_ASSERT_OFFSET(CBitfield, 'flags', 0x21);
L.RED4EXT_ASSERT_OFFSET(CBitfield, 'validBits', 0x28);
L.RED4EXT_ASSERT_OFFSET(CBitfield, 'bitNames', 0x30);

// ---------------------------------------------------------------------------------------------------------------
// #pragma region Fundamentals / Simples : `using CFundamentalRTTITypeBool = rtti::IType;` ...
// ---------------------------------------------------------------------------------------------------------------
const FUNDAMENTALS = ['Bool', 'Int8', 'Uint8', 'Int16', 'Uint16', 'Int32', 'Uint32', 'Int64', 'Uint64', 'Float', 'Double'];
const SIMPLES = ['CName', 'String', 'LocalizationString', 'TweakDBID', 'DataBuffer', 'SerializationDeferredDataBuffer', 'SharedDataBuffer', 'Variant',
  'CDateTime', 'CGUID', 'CRUID', 'CRUIDRef', 'EditorObjectID', 'GamedataLocKeyWrapper', 'MessageResourcePath', 'NodeRef', 'RuntimeEntityRef'];
const usings = {};
for (const n of FUNDAMENTALS) { L.alias('CFundamentalRTTIType' + n, 'rtti::IType'); usings['CFundamentalRTTIType' + n] = IType; }
for (const n of SIMPLES) { L.alias('CSimpleRTTIType' + n, 'rtti::IType'); usings['CSimpleRTTIType' + n] = IType; }

// ---------------------------------------------------------------------------------------------------------------
// #pragma region Arrays
// ---------------------------------------------------------------------------------------------------------------
class CRTTIBaseArrayType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIBaseArrayType); }
}
L.struct(CRTTIBaseArrayType, 'CRTTIBaseArrayType', {
  base: 'rtti::IType',
  vtable: {
    GetInnerType: 0xC0,  // virtual rtti::IType* GetInnerType() const = 0;
    sub_C8: 0xC8,        // virtual bool sub_C8() = 0;                                            ret 1
    GetLength: 0xD0,     // virtual uint32_t GetLength(void* aInstance) const = 0;
    GetMaxLength: 0xD8,  // virtual int32_t GetMaxLength() const = 0;                             ret -1
    GetElement: 0xE0,    // virtual void* GetElement(void* aInstance, uint32_t aIndex) const = 0;
    sub_E8: 0xE8,        // virtual void* sub_E8(void* aInstance, uint32_t aIndex) const = 0;     Same as E0
    Add: 0xF0,           // virtual int32_t Add(void* aInstance, int32_t aCount) const = 0;
    RemoveAt: 0xF8,      // virtual bool RemoveAt(void* aInstance, int32_t aIndex) const = 0;
    InsertAt: 0x100,     // virtual bool InsertAt(void* aInstance, int32_t aIndex) const = 0;
    Resize: 0x108,       // virtual bool Resize(void* aInstance, uint32_t aSize) const = 0;
  },
  fields: {innerType: ['rtti::IType*', 0x10]},
});
L.RED4EXT_ASSERT_SIZE(CRTTIBaseArrayType, 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIBaseArrayType, 'innerType', 0x10);

class CRTTIArrayType extends CRTTIBaseArrayType {
  constructor() { super(); L.zeroInit(this, CRTTIArrayType); }
}
L.struct(CRTTIArrayType, 'CRTTIArrayType', {base: 'CRTTIBaseArrayType', fields: {
  name: ['CName', 0x18],
  parent: ['rtti::IType*', 0x20],
  unk28: ['uintptr_t', 0x28],
  unk30: ['uintptr_t', 0x30],
  unk38: ['uintptr_t', 0x38],
}});
L.RED4EXT_ASSERT_SIZE(CRTTIArrayType, 0x40);
L.RED4EXT_ASSERT_OFFSET(CRTTIArrayType, 'parent', 0x20);

class CRTTIStaticArrayType extends CRTTIBaseArrayType {
  constructor() { super(); L.zeroInit(this, CRTTIStaticArrayType); }
}
L.struct(CRTTIStaticArrayType, 'CRTTIStaticArrayType', {base: 'CRTTIBaseArrayType', fields: {
  size: ['int32_t', 0x18],
  pad1C: ['uint32_t', 0x1C],
  name: ['CName', 0x20],
  computedName: ['CName', 0x28],
}});
L.RED4EXT_ASSERT_SIZE(CRTTIStaticArrayType, 0x30);
L.RED4EXT_ASSERT_OFFSET(CRTTIStaticArrayType, 'size', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIStaticArrayType, 'name', 0x20);
L.RED4EXT_ASSERT_OFFSET(CRTTIStaticArrayType, 'computedName', 0x28);

class CRTTINativeArrayType extends CRTTIBaseArrayType {
  constructor() { super(); L.zeroInit(this, CRTTINativeArrayType); }
}
L.struct(CRTTINativeArrayType, 'CRTTINativeArrayType', {base: 'CRTTIBaseArrayType', fields: {
  size: ['int32_t', 0x18],
  pad1C: ['uint32_t', 0x1C],
  name: ['CName', 0x20],
  computedName: ['CName', 0x28],
}});
L.RED4EXT_ASSERT_SIZE(CRTTINativeArrayType, 0x30);
L.RED4EXT_ASSERT_OFFSET(CRTTINativeArrayType, 'size', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTINativeArrayType, 'name', 0x20);
L.RED4EXT_ASSERT_OFFSET(CRTTINativeArrayType, 'computedName', 0x28);
// #pragma endregion

class CRTTIPointerType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIPointerType); }
}
L.struct(CRTTIPointerType, 'CRTTIPointerType', {base: 'rtti::IType', fields: {
  innerType: ['rtti::IType*', 0x10],
  name: ['CName', 0x18],
  unk20: ['CName', 0x20],
}});
L.RED4EXT_ASSERT_SIZE(CRTTIPointerType, 0x28);
L.RED4EXT_ASSERT_OFFSET(CRTTIPointerType, 'innerType', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTIPointerType, 'name', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIPointerType, 'unk20', 0x20);

class CRTTIScriptReferenceType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIScriptReferenceType); }

  /** static CRTTIScriptReferenceType* New(void* aMemory, void* aUnknownArg = nullptr) */
  static New(aMemory, aUnknownArg = null) {
    const func = UniversalRelocFunc(AddressHashes.CRTTIScriptReferenceType_ctor); // void (*)(void*, void*)
    func(aMemory, aUnknownArg);
    return deref(aMemory); // (CRTTIScriptReferenceType*)aMemory
  }

  /** template<class T> void Set(rtti::IType* aBaseType, const T* aValue) */
  Set(aBaseType, aValue) {
    const func = UniversalRelocFunc(AddressHashes.CRTTIScriptReferenceType_Set); // void (*)(CRTTIScriptReferenceType*, rtti::IType*, const T*)
    func(this, aBaseType, aValue);
  }
}
L.struct(CRTTIScriptReferenceType, 'CRTTIScriptReferenceType', {base: 'rtti::IType', fields: {
  innerType: ['rtti::IType*', 0x10],
  unk18: ['int64_t', 0x18],
  name: ['CName', 0x20],
}});
L.RED4EXT_ASSERT_SIZE(CRTTIScriptReferenceType, 0x28);
L.RED4EXT_ASSERT_OFFSET(CRTTIScriptReferenceType, 'innerType', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTIScriptReferenceType, 'unk18', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIScriptReferenceType, 'name', 0x20);

class CRTTIHandleType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIHandleType); }
}
L.struct(CRTTIHandleType, 'CRTTIHandleType', {
  base: 'rtti::IType',
  vtable: {
    GetInnerType: 0xC0, // virtual rtti::IType* GetInnerType() const = 0;
    sub_C8: 0xC8,       // virtual void sub_C8(void* aUnk1, void* aUnk2) = 0;
    sub_D0: 0xD0,       // virtual void sub_D0(void* aUnk1, void* aUnk2) = 0;
    sub_D8: 0xD8,       // virtual void sub_D8(void* aUnk1, void* aUnk2) = 0;
  },
  fields: {
    innerType: ['rtti::IType*', 0x10],
    name: ['CName', 0x18],
    computedName: ['CName', 0x20],
  },
});
L.RED4EXT_ASSERT_SIZE(CRTTIHandleType, 0x28);
L.RED4EXT_ASSERT_OFFSET(CRTTIHandleType, 'innerType', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTIHandleType, 'name', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIHandleType, 'computedName', 0x20);

class CRTTIWeakHandleType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIWeakHandleType); }
}
L.struct(CRTTIWeakHandleType, 'CRTTIWeakHandleType', {
  base: 'rtti::IType',
  vtable: {
    GetInnerType: 0xC0, // virtual rtti::IType* GetInnerType() const = 0;
    sub_C8: 0xC8,       // virtual void sub_C8(void* aUnk1, void* aUnk2) = 0;
    sub_D0: 0xD0,       // virtual void sub_D0(void* aUnk1, void* aUnk2) = 0;
    sub_D8: 0xD8,       // virtual void sub_D8(void* aUnk1, void* aUnk2) = 0;  - Empty impl
  },
  fields: {
    innerType: ['rtti::IType*', 0x10],
    name: ['CName', 0x18],
    computedName: ['CName', 0x20],
  },
});
L.RED4EXT_ASSERT_SIZE(CRTTIWeakHandleType, 0x28);
L.RED4EXT_ASSERT_OFFSET(CRTTIWeakHandleType, 'innerType', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTIWeakHandleType, 'name', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIWeakHandleType, 'computedName', 0x20);

class CRTTIResourceReferenceType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIResourceReferenceType); }
}
L.struct(CRTTIResourceReferenceType, 'CRTTIResourceReferenceType', {base: 'rtti::IType', fields: {
  name: ['CName', 0x10],
  computedName: ['CName', 0x18],
  innerType: ['rtti::IType*', 0x20],
}});
L.RED4EXT_ASSERT_SIZE(CRTTIResourceReferenceType, 0x28);
L.RED4EXT_ASSERT_OFFSET(CRTTIResourceReferenceType, 'name', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTIResourceReferenceType, 'computedName', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIResourceReferenceType, 'innerType', 0x20);

class CRTTIResourceAsyncReferenceType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIResourceAsyncReferenceType); }
}
L.struct(CRTTIResourceAsyncReferenceType, 'CRTTIResourceAsyncReferenceType', {base: 'rtti::IType', fields: {
  name: ['CName', 0x10],
  computedName: ['CName', 0x18],
  innerType: ['rtti::IType*', 0x20],
}});
L.RED4EXT_ASSERT_SIZE(CRTTIResourceAsyncReferenceType, 0x28);
L.RED4EXT_ASSERT_OFFSET(CRTTIResourceAsyncReferenceType, 'name', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTIResourceAsyncReferenceType, 'computedName', 0x18);
L.RED4EXT_ASSERT_OFFSET(CRTTIResourceAsyncReferenceType, 'innerType', 0x20);

class CRTTILegacySingleChannelCurveType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTILegacySingleChannelCurveType); }
}
L.struct(CRTTILegacySingleChannelCurveType, 'CRTTILegacySingleChannelCurveType', {base: 'rtti::IType', fields: {
  name: ['CName', 0x10],
  unk18: ['uint64_t', 0x18],
  unk20: ['uint64_t', 0x20],
  unk28: ['uint64_t', 0x28],
  unk30: ['uint8_t', 0x30],
  unk31: ['uint8_t', 0x31],
  pad32: ['uint16_t', 0x32],
  pad34: ['uint32_t', 0x34],
  curveType: ['rtti::IType*', 0x38],
  unk40: ['uint16_t', 0x40],
  pad42: ['uint16_t', 0x42],
  pad44: ['uint32_t', 0x44],
}});
L.RED4EXT_ASSERT_SIZE(CRTTILegacySingleChannelCurveType, 0x48);
L.RED4EXT_ASSERT_OFFSET(CRTTILegacySingleChannelCurveType, 'name', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTILegacySingleChannelCurveType, 'curveType', 0x38);

class CRTTIMultiChannelCurveType extends IType {
  constructor() { super(); L.zeroInit(this, CRTTIMultiChannelCurveType); }
}
L.struct(CRTTIMultiChannelCurveType, 'CRTTIMultiChannelCurveType', {base: 'rtti::IType', fields: {
  name: ['CName', 0x10],
  curveType: ['rtti::IType*', 0x18],
  unk20: ['int64_t', 0x20],
  unk28: ['int64_t', 0x28],
  unk30: ['int64_t', 0x30],
  unk38: ['int64_t', 0x38],
  unk40: ['int32_t', 0x40],
  unk44: ['int16_t', 0x44],
}});
L.RED4EXT_ASSERT_SIZE(CRTTIMultiChannelCurveType, 0x48);
L.RED4EXT_ASSERT_OFFSET(CRTTIMultiChannelCurveType, 'name', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTIMultiChannelCurveType, 'curveType', 0x18);

// ---------------------------------------------------------------------------------------------------------------
// Deprecated names: `struct [[deprecated("Use 'X' instead.")]] Old : X {};`
// ---------------------------------------------------------------------------------------------------------------
const DEPRECATED = [
  ['IRTTIType', 'rtti::IType'], ['CRTTIBaseType', 'rtti::IType'], ['CRTTIType', 'rtti::IType'],
  ['BoolType', 'CFundamentalRTTITypeBool'], ['Int8Type', 'CFundamentalRTTITypeInt8'], ['Uint8Type', 'CFundamentalRTTITypeUint8'],
  ['Int16Type', 'CFundamentalRTTITypeInt16'], ['Uint16Type', 'CFundamentalRTTITypeUint16'], ['Int32Type', 'CFundamentalRTTITypeInt32'],
  ['Uint32Type', 'CFundamentalRTTITypeUint32'], ['Int64Type', 'CFundamentalRTTITypeInt64'], ['Uint64Type', 'CFundamentalRTTITypeUint64'],
  ['FloatType', 'CFundamentalRTTITypeFloat'], ['DoubleType', 'CFundamentalRTTITypeDouble'],
  ['CNameType', 'CSimpleRTTITypeCName'], ['StringType', 'CSimpleRTTITypeString'], ['LocalizationStringType', 'CSimpleRTTITypeLocalizationString'],
  ['TweakDBIDType', 'CSimpleRTTITypeTweakDBID'], ['DataBufferType', 'CSimpleRTTITypeDataBuffer'],
  ['SharedDataBufferType', 'CSimpleRTTITypeSharedDataBuffer'],
  ['serializationDeferredDataBufferType', 'CSimpleRTTITypeSerializationDeferredDataBuffer'],
  ['VariantType', 'CSimpleRTTITypeVariant'], ['CDateTimeType', 'CSimpleRTTITypeCDateTime'], ['CGUIDType', 'CSimpleRTTITypeCGUID'],
  ['CRUIDType', 'CSimpleRTTITypeCRUID'], ['CRUIDRefType', 'CSimpleRTTITypeCRUIDRef'], ['EditorObjectIDType', 'CSimpleRTTITypeEditorObjectID'],
  ['gamedataLocKeyWrapperType', 'CSimpleRTTITypeGamedataLocKeyWrapper'], ['MessageResourcePathType', 'CSimpleRTTITypeMessageResourcePath'],
  ['NodeRefType', 'CSimpleRTTITypeNodeRef'], ['RuntimeEntityRefType', 'CSimpleRTTITypeRuntimeEntityRef'],
  ['CArrayBase', 'CRTTIBaseArrayType'], ['CArray', 'CRTTIArrayType'], ['CStaticArray', 'CRTTIStaticArrayType'], ['CNativeArray', 'CRTTINativeArrayType'],
  ['CHandle', 'CRTTIHandleType'], ['CWeakHandle', 'CRTTIWeakHandleType'], ['CResourceReference', 'CRTTIResourceReferenceType'],
  ['CResourceAsyncReference', 'CRTTIResourceAsyncReferenceType'], ['CLegacySingleChannelCurve', 'CRTTILegacySingleChannelCurveType'],
];
const deprecated = {};
for (const [name, base] of DEPRECATED) {
  const Base = L.baseClass(base, '');
  const cls = {[name]: class extends Base {}}[name];
  L.struct(cls, name, {base});
  deprecated[name] = cls;
}

module.exports = {
  ERTTIType, CBaseRTTIType, CClass, TTypedClass, CEnum, CBitfield, ...usings,
  CRTTIBaseArrayType, CRTTIArrayType, CRTTIStaticArrayType, CRTTINativeArrayType, CRTTIPointerType, CRTTIScriptReferenceType, CRTTIHandleType,
  CRTTIWeakHandleType, CRTTIResourceReferenceType, CRTTIResourceAsyncReferenceType, CRTTILegacySingleChannelCurveType, CRTTIMultiChannelCurveType,
  ...deprecated,
};

// included by the -inl.hpp (after the declarations above)
require('./CNamePool.js');
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('./Relocation.js');
const {Memory: {RTTIAllocator, ScriptAllocator}} = require('./Memory/Allocators.js');
require('./Scripting/CProperty.js');
require('./Scripting/Functions.js');
