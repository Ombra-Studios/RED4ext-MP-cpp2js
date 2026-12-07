'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Functions.hpp + Functions-inl.hpp (src/Scripting/Functions.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// IFunction and CBaseFunction describe script functions. The Create() factories allocate the function and let the
// game's constructor initialise it (CGlobalFunction_ctor, ...): without the engine they throw after allocating.
//   template<typename T> Create(..., ScriptingFunction_t<T> aFunc) -> Create(..., aFunc)   (T only types the pointer)
// The private members Execute_, GetHandler and ExecuteNative are ordinary methods here.
const L = require('../../runtime/layout.js');
const {deref, Ptr} = require('../../runtime/ref.js');
const {CNamePool} = require('../CNamePool.js');
const {Memory: {RTTIFunctionAllocator}} = require('../Memory/Allocators.js');

/** struct IFunction::Invokable */
class IFunction_Invokable {}
L.struct(IFunction_Invokable, 'IFunction::Invokable', {vtable: {
  sub_0: null,   // virtual void sub_0() = 0;
  sub_8: null,   // virtual void sub_8() = 0;
  Execute: null, // virtual void Execute(void* aInstance, CStackFrame& aFrame, void* aResult, const rtti::IType* aResultType) = 0;
}});

class IFunction {}
IFunction.Invokable = IFunction_Invokable;
L.struct(IFunction, 'IFunction', {vtable: {
  GetAllocator: 0x00, // virtual Memory::IAllocator* GetAllocator() = 0;
  '~IFunction': 0x08, // virtual ~IFunction() = 0;
  GetParent: 0x10,    // virtual CClass* GetParent() = 0;
  GetRegIndex: 0x18,  // virtual uint32_t GetRegIndex() = 0;
  GetInvokable: 0x20, // virtual Invokable* GetInvokable() = 0;  - Returns an object, vf obj+0x20 is the function to invoke only used
}});
L.RED4EXT_ASSERT_SIZE(IFunction, 0x8);

// template<typename T> using ScriptingFunction_t = void (*)(IScriptable*, CStackFrame*, T, int64_t);
L.alias('ScriptingFunction_t', 'void (*)(IScriptable*, CStackFrame*, T, int64_t)', '', ['T']);

/** struct CBaseFunction::Flags */
class CBaseFunction_Flags {
  constructor(aInit) { L.init(this, CBaseFunction_Flags, aInit); }
  clone() { return new CBaseFunction_Flags(this); }
}
L.struct(CBaseFunction_Flags, 'CBaseFunction::Flags', {fields: {
  isNative: 'uint32_t:1',         // 00
  isStatic: 'uint32_t:1',         // 01
  isFinal: 'uint32_t:1',          // 02
  isEvent: 'uint32_t:1',          // 03
  isExec: 'uint32_t:1',           // 04
  hasUndefinedBody: 'uint32_t:1', // 05 Unused
  isTimer: 'uint32_t:1',          // 06 Unused
  isPrivate: 'uint32_t:1',        // 07
  isProtected: 'uint32_t:1',      // 08
  isPublic: 'uint32_t:1',         // 09
  b10: 'uint32_t:1',              // 0A
  b11: 'uint32_t:1',              // 0B
  b12: 'uint32_t:1',              // 0C
  isConst: 'uint32_t:1',          // 0D
  isQuest: 'uint32_t:1',          // 0E
  isThreadsafe: 'uint32_t:1',     // 0F
  b16: 'uint32_t:16',             // 10
}});
L.RED4EXT_ASSERT_SIZE(CBaseFunction_Flags, 0x4);

class CBaseFunction extends IFunction {
  // Functions are created by the game or by the Create() factories; upstream declares no constructor.
  constructor() { super(); L.zeroInit(this, CBaseFunction); }

  /** bool Execute(CStack* aStack); */
  Execute(aStack) {
    if (!this.flags.isNative) {
      const executeScriptedFn = UniversalRelocFunc(AddressHashes.CBaseFunction_ExecuteScripted); // bool (*)(CBaseFunction*, CStack*, void*)
      return executeScriptedFn(this, aStack, null);
    }

    const executeNativeFn = UniversalRelocFunc(AddressHashes.CBaseFunction_ExecuteNative); // bool (*)(CBaseFunction*, CStack*)
    return executeNativeFn(this, aStack);
  }

  /** bool SetReturnType(CName aType); */
  SetReturnType(aType) {
    const rtti = CRTTISystem.Get();
    const type = rtti.GetType(aType);
    if (!type) return false;

    const propertyFlags = new CProperty.Flags();
    propertyFlags.isReturn = 1; // = true
    this.returnType = CProperty.Create(type, '__return', null, 0, null, propertyFlags);
    return this.returnType !== null;
  }

  /** bool AddParam(CName aType, const char* aName, bool aIsOut = false, bool aIsOptional = false); */
  AddParam(aType, aName, aIsOut = false, aIsOptional = false) {
    const rtti = CRTTISystem.Get();
    const type = rtti.GetType(aType);
    if (!type) return false;

    const paramFlags = new CProperty.Flags();
    paramFlags.isOut = aIsOut ? 1 : 0;
    paramFlags.isOptional = aIsOptional ? 1 : 0;
    const param = CProperty.Create(type, aName, null, this.unkAC, null, paramFlags);
    if (!param) return false;

    this.params.PushBack(param);
    return true;
  }

  // ---- private in C++ -------------------------------------------------------------------------------------------
  /** bool Execute_(CStack* aStack); */
  Execute_(aStack) {
    if (!this.flags.isNative) {
      const func = UniversalRelocFunc(AddressHashes.CBaseFunction_ExecuteScripted); // bool (*)(CBaseFunction*, CStack*)
      return func(this, aStack);
    }

    const code = new Int8Array(264); // char code[264];
    aStack.GenerateCode(new Ptr(code, 0));

    const stackFrame = new CStackFrame(aStack.GetContext(), new Ptr(code, 0), aStack.unk10);
    try {
      return this.ExecuteNative(aStack, stackFrame);
    } finally {
      stackFrame.destroy(); // ~CStackFrame() when the local leaves its scope
    }
  }

  /** static Handler_t GetHandler(uint32_t aIndex); */
  static GetHandler(aIndex) {
    const handlers = new UniversalRelocPtr(AddressHashes.CBaseFunction_Handlers); // UniversalRelocPtr<Handler_t*>
    return handlers.deref()[aIndex];
  }

  /** bool ExecuteNative(CStack* aStack, CStackFrame& aFrame); */
  ExecuteNative(aStack, aFrame) {
    let context = aStack.GetContext();
    const resultType = aStack.GetResultType();
    const resultAddress = aStack.GetResultAddr();

    if (!this.flags.isStatic) {
      if (!context) {
        context = aStack.context20;
        this.GetInvokable().Execute(context, aFrame, resultAddress, resultType);
        return true;
      }

      const func = CBaseFunction.GetHandler(this.GetRegIndex());
      if (func) {
        func(context, aFrame, resultAddress, resultType);
        return true;
      }

      return false;
    }

    const func = OpcodeHandlers.Get(this.GetRegIndex() & 0xFF);
    if (!func) return false;

    func(context, aFrame, resultAddress, resultType); // func(context, &aFrame, resultAddress, resultType)
    return true;
  }
}
CBaseFunction.Flags = CBaseFunction_Flags;
// private: using Handler_t = void (*)(void*, RED4ext::CStackFrame&, void*, rtti::IType*);
L.alias('CBaseFunction::Handler_t', 'void (*)(void*, CStackFrame&, void*, rtti::IType*)');
L.struct(CBaseFunction, 'CBaseFunction', {base: 'IFunction', fields: {
  fullName: ['CName', 0x08],
  shortName: ['CName', 0x10],
  returnType: ['CProperty*', 0x18],
  unk20: ['int64_t', 0x20],
  params: ['DynArray<CProperty*>', 0x28],
  localVars: ['DynArray<CProperty*>', 0x38],
  unk48: ['HashMap<uint64_t, void*>', 0x48],
  bytecode: ['CCompiledCode', 0x78],
  flags: ['Flags', 0xA8],
  unkAC: ['int32_t', 0xAC],
  unkB0: ['uint8_t[0x18]', 0xB0],  // red::Set<uint64_t>, checked by the script call path
  unkC8: ['uint8_t[0x18]', 0xC8],  // red::Set<uint64_t>, checked by the script call path
  unkE0: ['int64_t', 0xE0],
  unkE8: ['CBaseFunction*', 0xE8], // Redirect target used by the script call path when set
}});
L.RED4EXT_ASSERT_SIZE(CBaseFunction, 0xF0);
L.RED4EXT_ASSERT_OFFSET(CBaseFunction, 'fullName', 0x08);
L.RED4EXT_ASSERT_OFFSET(CBaseFunction, 'bytecode', 0x78);
L.RED4EXT_ASSERT_OFFSET(CBaseFunction, 'flags', 0xA8);

class CGlobalFunction extends CBaseFunction {
  constructor() { super(); L.zeroInit(this, CGlobalFunction); }

  /** template<typename T> static CGlobalFunction* Create(const char* aFullName, const char* aShortName, ScriptingFunction_t<T> aFunc) */
  static Create(aFullName, aShortName, aFunc) {
    const allocator = new RTTIFunctionAllocator();
    const memory = allocator.Alloc(CGlobalFunction); // allocator.Alloc<CGlobalFunction>()

    if (memory) {
      const fullName = CNamePool.Add(aFullName);
      const shortName = CNamePool.Add(aShortName);

      const func = UniversalRelocFunc(AddressHashes.CGlobalFunction_ctor); // CGlobalFunction* (*)(CGlobalFunction*, CName, CName, ScriptingFunction_t<T>)
      func(memory, fullName, shortName, aFunc);
    }

    return deref(memory); // the object that the constructor built in `memory`
  }
}
L.struct(CGlobalFunction, 'CGlobalFunction', {base: 'CBaseFunction', fields: {regIndex: ['uint32_t', 0xF0]}});
L.RED4EXT_ASSERT_SIZE(CGlobalFunction, 0xF8);
L.RED4EXT_ASSERT_OFFSET(CGlobalFunction, 'regIndex', 0xF0);

class CClassFunction extends CBaseFunction {
  constructor() { super(); L.zeroInit(this, CClassFunction); }

  /**
   * template<typename T> static CClassFunction* Create(CClass* aParent, const char* aFullName, const char* aShortName,
   *                                                    ScriptingFunction_t<T> aFunc, Flags aFlags = {})
   */
  static Create(aParent, aFullName, aShortName, aFunc, aFlags = {}) {
    const allocator = new RTTIFunctionAllocator();
    const memory = allocator.Alloc(CClassFunction); // allocator.Alloc<CClassFunction>()

    if (memory) {
      const fullName = CNamePool.Add(aFullName);
      const shortName = CNamePool.Add(aShortName);

      const func = UniversalRelocFunc(AddressHashes.CClassFunction_ctor); // CClassFunction* (*)(CClassFunction*, CClass*, CName, CName, ScriptingFunction_t<T>, Flags)
      func(memory, aParent, fullName, shortName, aFunc, new CBaseFunction_Flags(aFlags));
    }

    return deref(memory);
  }
}
L.struct(CClassFunction, 'CClassFunction', {base: 'CBaseFunction', fields: {
  parent: ['CClass*', 0xF0],
  regIndex: ['uint32_t', 0xF8],
}});
L.RED4EXT_ASSERT_SIZE(CClassFunction, 0x100);
L.RED4EXT_ASSERT_OFFSET(CClassFunction, 'parent', 0xF0);
L.RED4EXT_ASSERT_OFFSET(CClassFunction, 'regIndex', 0xF8);

class CClassStaticFunction extends CClassFunction {
  /**
   * template<typename T> static CClassStaticFunction* Create(CClass* aParent, const char* aFullName, const char* aShortName,
   *                                                          ScriptingFunction_t<T> aFunc, Flags aFlags = {})
   */
  static Create(aParent, aFullName, aShortName, aFunc, aFlags = {}) {
    const allocator = new RTTIFunctionAllocator();
    const memory = allocator.Alloc(CClassStaticFunction); // allocator.Alloc<CClassStaticFunction>()

    if (memory) {
      const fullName = CNamePool.Add(aFullName);
      const shortName = CNamePool.Add(aShortName);

      const func = UniversalRelocFunc(AddressHashes.CClassStaticFunction_ctor); // CClassStaticFunction* (*)(CClassStaticFunction*, CClass*, CName, CName, ScriptingFunction_t<T>, Flags)
      func(memory, aParent, fullName, shortName, aFunc, new CBaseFunction_Flags(aFlags));
    }

    return deref(memory);
  }
}
L.struct(CClassStaticFunction, 'CClassStaticFunction', {base: 'CClassFunction'});
L.RED4EXT_ASSERT_SIZE(CClassStaticFunction, 0x100);

class CScriptedFunction extends CBaseFunction {
  constructor() { super(); L.zeroInit(this, CScriptedFunction); }
}
L.struct(CScriptedFunction, 'CScriptedFunction', {base: 'CBaseFunction', fields: {parent: ['CClass*', 0xF0]}});
L.RED4EXT_ASSERT_SIZE(CScriptedFunction, 0xF8);
L.RED4EXT_ASSERT_OFFSET(CScriptedFunction, 'parent', 0xF0);

module.exports = {IFunction, CBaseFunction, CGlobalFunction, CClassFunction, CClassStaticFunction, CScriptedFunction};

// `using` names of the header
module.exports.ScriptingFunction_t = Function; // using ScriptingFunction_t = void(*)(IScriptable*, CStackFrame*, T, int64_t);

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('../CName.js');
require('../Containers/DynArray.js');
require('../HashMap.js');
require('../InstanceType.js');
require('./Script.js');

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {CRTTISystem} = require('../RTTISystem.js');
const {UniversalRelocFunc, UniversalRelocPtr} = require('../Relocation.js');
const {CProperty} = require('./CProperty.js');
const {OpcodeHandlers} = require('./OpcodeHandlers.js');
const {CStackFrame} = require('./Stack.js');
