'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Utils.hpp + Utils-inl.hpp (src/Scripting/Utils.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// ExecuteFunction and ExecuteGlobalFunction are overload sets. JS picks the overload from the arguments:
//   first argument  a CClass                  -> the `CClass* aContext` overloads
//                   a CName or a string       -> the `CName aContext` overloads (a string converts to a CName)
//                   anything else             -> `void* aInstance`
//   second argument a CBaseFunction, or a CName / string (the name of the function)
//   after aOut      one JS array of CStackType -> the `StackArgs_t& aArgs` overload;
//                   any other arguments        -> the variadic templates, which wrap each argument in a CStackType
//                                                 (a scalar argument is passed through a temporary slot)
// ExecuteGlobalFunction(CName aFunc, void* aOut, ...) has one name less: it is recognised by `aOut` not being a
// function name (pass the context explicitly when aOut itself is a CName or a string).
//   GetParameter<T>(aFrame, aInstance) -> GetParameter(aFrame, aInstance[, T]); T matters only when it is a pointer
//       type ('IScriptable*'), as upstream tests std::is_pointer_v<T>.
//   details::Call(f, Ret* ret, args) / Call(f, void* ret, args) -> details.Call(f, ret, args): the result of f is
//       stored through `ret` when f returns one.
//   RED4EXT_MAKE_RED_NATIVE_CALL(retType, name, ...) -> RED4EXT_MAKE_RED_NATIVE_CALL(retType, name, impl): returns
//       {[name]: the native entry point, [name + 'Impl']: impl}; the macro's parameter list is impl's own.
const {u8, u32} = require('../../runtime/ints.js');
const {isSlot, ptrAt} = require('../../runtime/ref.js');
const V = require('../../runtime/value.js');
const {CName} = require('../CName.js');
require('../InstanceType.js');
const {Meta} = require('../Meta.js');

const isName = x => x instanceof CName || typeof x === 'string';
// StackArgs_t args; ((args.emplace_back(nullptr, &aArgs)), ...);
const pack = aArgs => aArgs.map(a => new CStackType(null, V.pointerTo(a)));
const isStackArgs = rest => rest.length === 1 && Array.isArray(rest[0]) && rest[0].every(a => a instanceof CStackType);

/**
 * bool ExecuteFunction(void* aInstance, CBaseFunction* aFunc, void* aOut);
 * bool ExecuteFunction(void* aInstance, CBaseFunction* aFunc, void* aOut, StackArgs_t& aArgs);
 * bool ExecuteFunction(CClass* aContext, CBaseFunction* aFunc, void* aOut, StackArgs_t& aArgs);
 * bool ExecuteFunction(CClass* aContext, CName aFunc, void* aOut, StackArgs_t& aArgs);
 * bool ExecuteFunction(CName aContext, CName aFunc, void* aOut, StackArgs_t& aArgs);
 * template<typename... Args> bool ExecuteFunction(CClass* aContext, CBaseFunction* aFunc, void* aOut, Args&&... aArgs)
 * template<typename... Args> bool ExecuteFunction(CClass* aContext, CName aFunc, void* aOut, Args&&... aArgs)
 * template<typename... Args> bool ExecuteFunction(CName aContext, CName aFunc, void* aOut, Args&&... aArgs)
 */
function ExecuteFunction(a1, a2, aOut, ...rest) {
  if (isName(a1)) {
    // bool ExecuteFunction(CName aContext, CName aFunc, void* aOut, StackArgs_t& aArgs)
    const aContext = new CName(a1), aFunc = a2, aArgs = isStackArgs(rest) ? rest[0] : pack(rest);
    const rtti = CRTTISystem.Get();
    const type = rtti.GetClass(aContext);
    if (!type) return false;

    return ExecuteFunction(type, aFunc, aOut, aArgs);
  }

  if (a1 instanceof CClass) {
    const aContext = a1, aArgs = isStackArgs(rest) ? rest[0] : pack(rest);
    if (isName(a2)) {
      // bool ExecuteFunction(CClass* aContext, CName aFunc, void* aOut, StackArgs_t& aArgs)
      const func = aContext.GetFunction(new CName(a2));
      if (!func) return false;

      return ExecuteFunction(aContext, func, aOut, aArgs);
    }

    // bool ExecuteFunction(CClass* aContext, CBaseFunction* aFunc, void* aOut, StackArgs_t& aArgs)
    const aFunc = a2;
    const engine = CGameEngine.Get();
    const gameInstance = engine.framework.gameInstance;
    const instance = new Handle(gameInstance.GetSystem(aContext));
    try {
      return ExecuteFunction(instance.GetPtr(), aFunc, aOut, aArgs); // the handle converts to the instance pointer
    } finally {
      instance.destroy(); // the local leaves its scope
    }
  }

  // bool ExecuteFunction(void* aInstance, CBaseFunction* aFunc, void* aOut[, StackArgs_t& aArgs])
  const aInstance = a1, aFunc = a2;
  if (rest.length > 1 || (rest.length === 1 && !isStackArgs(rest))) throw new TypeError('ExecuteFunction(void* aInstance, ...) takes its arguments as one StackArgs_t (an array of CStackType)');
  const aArgs = rest.length ? rest[0] : []; // StackArgs_t args;

  const result = new CStackType();
  if (aFunc.returnType) {
    if (!aOut) return false;

    result.type = aFunc.returnType.type;
    result.value = aOut;
  }

  for (let i = 0; i < aArgs.length && i < aFunc.params.Size(); i++) {
    const arg = aArgs[i];
    if (!arg.type) arg.type = aFunc.params.get(u32(i)).type;
  }

  const stack = new CStack(aInstance, ptrAt(aArgs, 0), u32(aArgs.length), aFunc.returnType ? result : null);
  return aFunc.Execute(stack);
}

/**
 * bool ExecuteGlobalFunction(CClass* aContext, CName aFunc, void* aOut, StackArgs_t& aArgs);
 * bool ExecuteGlobalFunction(CName aContext, CName aFunc, void* aOut, StackArgs_t& aArgs);
 * bool ExecuteGlobalFunction(CName aFunc, void* aOut, StackArgs_t& aArgs);
 * template<typename... Args> bool ExecuteGlobalFunction(CClass* aContext, CName aFunc, void* aOut, Args&&... aArgs)
 * template<typename... Args> bool ExecuteGlobalFunction(CName aContext, CName aFunc, void* aOut, Args&&... aArgs)
 * template<typename... Args> bool ExecuteGlobalFunction(CName aFunc, void* aOut, Args&&... aArgs)
 */
function ExecuteGlobalFunction(a1, a2, ...rest) {
  if (a1 instanceof CClass) {
    // bool ExecuteGlobalFunction(CClass* aContext, CName aFunc, void* aOut, StackArgs_t& aArgs)
    const aContext = a1, aFunc = new CName(a2), aOut = rest[0], tail = rest.slice(1);
    const aArgs = isStackArgs(tail) ? tail[0] : pack(tail);
    const rtti = CRTTISystem.Get();
    const func = rtti.GetFunction(aFunc);
    if (!func) return false;

    return ExecuteFunction(aContext, func, aOut, aArgs);
  }

  if (isName(a2)) {
    // bool ExecuteGlobalFunction(CName aContext, CName aFunc, void* aOut, StackArgs_t& aArgs)
    const aContext = new CName(a1), aFunc = a2, aOut = rest[0], tail = rest.slice(1);
    const aArgs = isStackArgs(tail) ? tail[0] : pack(tail);
    const rtti = CRTTISystem.Get();
    const type = rtti.GetClass(aContext);
    if (!type) return false;

    return ExecuteGlobalFunction(type, aFunc, aOut, aArgs);
  }

  // bool ExecuteGlobalFunction(CName aFunc, void* aOut, StackArgs_t& aArgs)
  const aFunc = a1, aOut = a2;
  const aArgs = isStackArgs(rest) ? rest[0] : pack(rest);
  return ExecuteGlobalFunction('cpPlayerSystem', aFunc, aOut, aArgs);
}

/** template<typename T> inline void GetParameter(RED4ext::CStackFrame* aFrame, T* aInstance) */
function GetParameter(aFrame, aInstance, T) {
  const isPointer = typeof T === 'string' && /\*\s*$/.test(T); // std::is_pointer_v<T>
  if (isPointer) aFrame.useDirectData = true;

  aFrame.data = null;
  aFrame.dataType = null;

  aFrame.currentParam = u8(aFrame.currentParam + 1);

  const opcode = u8(aFrame.code.value); // *(aFrame->code++)
  aFrame.code = aFrame.code.add(1);
  OpcodeHandlers.Run(opcode, aFrame.context, aFrame, aInstance, null);

  if (isPointer) {
    aFrame.useDirectData = false;

    if (aFrame.data) aInstance.value = aFrame.data; // *aInstance = reinterpret_cast<T>(aFrame->data);
  }
}

const details = {
  /**
   * template<class Func, class Ret, class... Args> void Call(Func f, Ret* ret, Args&&... args)
   * template<class Func, class... Args> void Call(Func f, void* ret, Args&&... args)
   * `args` is the tuple of arguments (std::apply).
   */
  Call(f, ret, args) {
    const result = f(...args); // std::apply(f, std::forward<Args>(args)...)
    if (ret && result !== undefined) {
      if (isSlot(ret)) ret.value = result; // *ret = result;
      else V.assign(ret, result);
    }
  },
};

/**
 * #define RED4EXT_MAKE_RED_NATIVE_CALL(retType, name, ...)
 *     static retType name##Impl(__VA_ARGS__);
 *     static void name(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, retType* aOut, int64_t a4) { ... }
 */
function RED4EXT_MAKE_RED_NATIVE_CALL(retType, name, impl) {
  if (typeof impl !== 'function') throw new TypeError('RED4EXT_MAKE_RED_NATIVE_CALL(retType, name, impl): impl is the ' + name + 'Impl function');
  const native = {[name](aContext, aFrame, aOut, a4) {
    const args = Meta.GetFunctionArgs(impl);
    Meta.ForEach(apInstance => { GetParameter(aFrame, apInstance); }, args);
    aFrame.code = aFrame.code.add(1); // aFrame->code++;
    details.Call(impl, aOut, args);
  }}[name];
  return {[name]: native, [name + 'Impl']: impl};
}

module.exports = {ExecuteFunction, ExecuteGlobalFunction, GetParameter, details, RED4EXT_MAKE_RED_NATIVE_CALL};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
const {OpcodeHandlers} = require('./OpcodeHandlers.js');
const {CStackType, CStack} = require('./Stack.js');

// included by the -inl.hpp (after the declarations above)
const {CGameEngine} = require('../GameEngine.js');
const {Handle} = require('../Handle.js');
const {CRTTISystem} = require('../RTTISystem.js');
const {CClass} = require('../RTTITypes.js');
require('./CProperty.js');
require('./Functions.js');
require('./IScriptable.js');
