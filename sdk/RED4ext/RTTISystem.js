'use strict';
// Translated from RED4ext.SDK include/RED4ext/RTTISystem.hpp + RTTISystem-inl.hpp (src/RTTISystem.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// IRTTISystem is the interface of the game's RTTI registry: every function is implemented by the game, so on a JS
// object each of them throws. CRTTISystem::Get() asks the engine for the singleton and throws without one.
const L = require('../runtime/layout.js');

class IRTTISystem {}
L.struct(IRTTISystem, 'IRTTISystem', {vtable: {
  GetType: 0x00,                 // virtual rtti::IType* GetType(CName aName) = 0;
  GetTypeByAsyncId: 0x08,        // virtual rtti::IType* GetTypeByAsyncId(uint32_t aAsyncId) = 0;
  GetClass: 0x10,                // virtual CClass* GetClass(CName aName) = 0;
  GetEnum: 0x18,                 // virtual CEnum* GetEnum(CName aName) = 0;
  GetBitfield: 0x20,             // virtual CBitfield* GetBitfield(CName aName) = 0;
  GetFunctionByHash: 0x28,       // virtual CGlobalFunction* GetFunctionByHash(uint64_t aHash) = 0;
  GetFunction: 0x30,             // virtual CGlobalFunction* GetFunction(CName aName) = 0;
  sub_38: 0x38,                  // virtual void sub_38() = 0;
  GetNativeTypes: 0x40,          // virtual void GetNativeTypes(DynArray<rtti::IType*>& aTypes) = 0;
  GetGlobalFunctions: 0x48,      // virtual void GetGlobalFunctions(DynArray<CBaseFunction*>& aFunctions) = 0;
  sub_50: 0x50,                  // virtual void sub_50() = 0;
  GetClassFunctions: 0x58,       // virtual void GetClassFunctions(DynArray<CBaseFunction*>& aFunctions) = 0;
  GetEnums: 0x60,                // virtual void GetEnums(DynArray<CEnum*>& aEnums, bool aScriptedOnly = false) = 0;
  GetBitfields: 0x68,            // virtual void GetBitfields(DynArray<CBitfield*>& aBitfields, bool aScriptedOnly = false) = 0;
  GetClasses: 0x70,              // virtual void GetClasses(CClass* aIsAClass, DynArray<CClass*>& aClasses, bool (*aFilter)(CClass*) = nullptr, bool aIncludeAbstract = false) = 0;
  GetDerivedClasses: 0x78,       // virtual void GetDerivedClasses(CClass* aBaseClass, DynArray<CClass*>& aClasses) = 0;
  RegisterType: 0x80,            // virtual void RegisterType(rtti::IType* aType, uint32_t aAsyncId) = 0;
  sub_88: 0x88,                  // virtual void sub_88() = 0;
  sub_90: 0x90,                  // virtual void sub_90() = 0;  - added in 2.0
  UnregisterType: 0x98,          // virtual void UnregisterType(rtti::IType* aType) = 0;
  RegisterFunction: 0xA0,        // virtual void RegisterFunction(CGlobalFunction* aFunc) = 0;
  UnregisterFunction: 0xA8,      // virtual void UnregisterFunction(CGlobalFunction* aFunc) = 0;
  sub_B0: 0xB0,                  // virtual void sub_B0() = 0;
  sub_B8: 0xB8,                  // virtual void sub_B8() = 0;  - added in 2.0
  AddRegisterCallback: 0xC0,     // virtual void AddRegisterCallback(Callback<void (*)()>) = 0;
  AddPostRegisterCallback: 0xC8, // virtual void AddPostRegisterCallback(Callback<void (*)()>) = 0;
  sub_D0: 0xD0,                  // virtual void sub_D0() = 0;
  sub_D8: 0xD8,                  // virtual void sub_D8() = 0;
  CreateScriptedClass: 0xE0,     // virtual void CreateScriptedClass(CName aName, CClass::Flags aFlags, CClass* aParent) = 0;
  CreateScriptedEnum: 0xE8,      // virtual void CreateScriptedEnum(CName aName, int8_t aSize, DynArray<uint64_t>& aMembers) = 0;  - The members array is not of type "uint64_t", it is a struct
  CreateScriptedBitfield: 0xF0,  // virtual void CreateScriptedBitfield(CName aName, DynArray<uint64_t>& aBits) = 0;  - The bits array is not of type "uint64_t", it is a struct
  InitializeScriptRuntime: 0xF8, // virtual void InitializeScriptRuntime() = 0;  - Called by script loader at the very end
  RegisterScriptName: 0x100,     // virtual void RegisterScriptName(CName aNativeName, CName aScriptedName) = 0;
  GetClassByScriptName: 0x108,   // virtual CClass* GetClassByScriptName(CName aName) = 0;
  GetEnumByScriptName: 0x110,    // virtual CEnum* GetEnumByScriptName(CName aName) = 0;
  ConvertNativeToScriptName: 0x118, // virtual CName ConvertNativeToScriptName(CName aName) = 0;
  ConvertScriptToNativeName: 0x120, // virtual CName ConvertScriptToNativeName(CName aName) = 0;
  GetStringConst: 0x128,         // virtual CString* GetStringConst(uint32_t aIndex) = 0;  - Used by StringConst opcode (0x10)
  SetStringTable: 0x130,         // virtual void SetStringTable(DynArray<CString>& aStrings) = 0;  - Called by script loader
  sub_138: 0x138,                // virtual void sub_138() = 0;  - Added in 2.5
  sub_140: 0x140,                // virtual void sub_140() = 0;  - Added in 2.5
  sub_148: 0x148,                // virtual void sub_148() = 0;  - Added in 2.5
  sub_150: 0x150,                // virtual void sub_150() = 0;  - Added in 2.5
  '~IRTTISystem': 0x158,         // virtual ~IRTTISystem() = 0;
}});
L.RED4EXT_ASSERT_SIZE(IRTTISystem, 0x8);

class CRTTISystem extends IRTTISystem {
  // The singleton is created by the game; upstream declares no constructor.
  constructor() { super(); L.zeroInit(this, CRTTISystem); }

  /** static CRTTISystem* Get(); */
  static Get() {
    const func = UniversalRelocFunc(AddressHashes.CRTTISystem_Get); // CRTTISystem* (*)()
    return func();
  }

  /**
   * using IRTTISystem::RegisterType;      // void RegisterType(rtti::IType* aType, uint32_t aAsyncId)   (vtable +0x80)
   * void RegisterType(rtti::IType* aType);
   */
  RegisterType(aType, aAsyncId) {
    if (aAsyncId === undefined) return this.RegisterType(aType, RTTIRegistrator.GetNextId());
    return super.RegisterType(aType, aAsyncId);
  }
}
L.struct(CRTTISystem, 'CRTTISystem', {base: 'IRTTISystem', fields: {
  unk8: ['int32_t', 0x08],
  types: ['HashMap<CName, rtti::IType*>', 0x10],
  typesByAsyncId: ['HashMap<uint64_t, rtti::IType*>', 0x40],
  typeAsyncIds: ['HashMap<CName, uint32_t>', 0x70],
  funcs: ['HashMap<CName, CGlobalFunction*>', 0xA0],
  funcsByHash: ['HashMap<uint64_t, CGlobalFunction*>', 0xD0],
  unkF8: ['HashMap<void*, void*>', 0x100], // the upstream name and comment say F8; funcsByHash ends at 0x100
  unk130: ['DynArray<void*>', 0x130],
  unk140: ['DynArray<void*>', 0x140],
  scriptToNative: ['HashMap<CName, CName>', 0x150],
  nativeToScript: ['HashMap<CName, CName>', 0x180],
  strings: ['DynArray<CString>', 0x1B0],  // Used by StringConst opcode (0x10)
  unk1C0: ['DynArray<void*>', 0x1C0],
  unk1D0: ['DynArray<void*>', 0x1D0],
  unk1E0: ['Mutex', 0x1E0],
  typesLock: ['SharedSpinLock', 0x208],
  rttiRegistratorMutex: ['Mutex', 0x210],
}});
L.RED4EXT_ASSERT_SIZE(CRTTISystem, 0x238);
L.RED4EXT_ASSERT_OFFSET(CRTTISystem, 'types', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRTTISystem, 'funcs', 0xA0);
L.RED4EXT_ASSERT_OFFSET(CRTTISystem, 'scriptToNative', 0x150);
L.RED4EXT_ASSERT_OFFSET(CRTTISystem, 'nativeToScript', 0x180);

class RTTIRegistrator {
  /** static const uint32_t GetNextId(); */
  static GetNextId() {
    const ptr = new UniversalRelocPtr(AddressHashes.CRTTIRegistrator_RTTIAsyncId); // UniversalRelocPtr<volatile uint32_t>
    // return InterlockedIncrement(ptr.GetAddr());
    const counter = ptr.GetAddr();
    counter.value = (Number(counter.value) + 1) >>> 0;
    return counter.value;
  }
}
// typedef void (*CallbackFunc)(void);
L.alias('RTTIRegistrator::CallbackFunc', 'void (*)()');
L.struct(RTTIRegistrator, 'RTTIRegistrator', {});
L.RED4EXT_ASSERT_SIZE(RTTIRegistrator, 0x01);

module.exports = {IRTTISystem, CRTTISystem, RTTIRegistrator};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('./CName.js');
require('./Callback.js');
require('./Common.js');
require('./Containers/DynArray.js');
require('./HashMap.js');
require('./Mutex.js');
require('./RTTITypes.js');
require('./SharedSpinLock.js');

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc, UniversalRelocPtr} = require('./Relocation.js');
