'use strict';
// Translated from RED4ext.SDK include/RED4ext/Detail/Callback.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// A callback stores its target in a raw buffer and reaches it through a CallbackHandler (invoke / copy / move /
// destruct). Here the buffer is a plain object (a storage cell) and the three target kinds keep their fields in
// it: {func}, {context, func} or {closure}. R and Args do not exist in JS, so there is one handler per target kind.
const L = require('../../runtime/layout.js');
const {Detail: {IsClosure}} = require('./Function.js');

/** template<typename R, typename... Args> struct UnboundFunctionTarget { TargetFunc func; }; */
class UnboundFunctionTarget {
  constructor(func = null) { this.func = func; }
}
UnboundFunctionTarget.SIZE = 8;

/** template<typename C, typename R, typename... Args> struct MemberFunctionTarget { ContextPtr context; TargetFunc func; }; */
class MemberFunctionTarget {
  constructor(context = null, func = null) {
    this.context = context;
    this.func = func; // a function called with `context` as this, or the name of a method of `context`
  }
}
MemberFunctionTarget.SIZE = 16;

/**
 * template<typename L, typename R, typename... Args> requires IsClosure<L, R, Args...> struct ClosureTarget : L
 * The closure object itself is the target. sizeof(L) is the size of its captures, which JS cannot see: it counts
 * as 8 unless the closure carries a numeric `closureSize` property.
 */
class ClosureTarget {
  constructor(closure = null) {
    if (closure !== null && !IsClosure(closure)) throw new TypeError('ClosureTarget needs a callable');
    this.closure = closure;
  }
  static sizeOf(closure) { return closure && Number.isInteger(closure.closureSize) ? closure.closureSize : 8; }
}

// template<typename T> struct CallbackHandlerImpl; -- one specialisation per target type
const CallbackHandlerImpl = {
  UnboundFunctionTarget: {
    TargetType: UnboundFunctionTarget,
    // Upstream writes `std::invoke(aTarget->func, ...)` without `return`; the result is returned here.
    Invoke: (aTarget, ...aArgs) => aTarget.func(...aArgs),
    Copy: (aDst, aSrc) => { aDst.func = aSrc.func; },
    Move: (aDst, aSrc) => { aDst.func = aSrc.func; aSrc.func = null; },
    Destruct: aTarget => { aTarget.func = null; },
  },
  MemberFunctionTarget: {
    TargetType: MemberFunctionTarget,
    Invoke: (aTarget, ...aArgs) => typeof aTarget.func === 'string' ? aTarget.context[aTarget.func](...aArgs) : aTarget.func.apply(aTarget.context, aArgs),
    Copy: (aDst, aSrc) => { aDst.context = aSrc.context; aDst.func = aSrc.func; },
    Move: (aDst, aSrc) => { aDst.context = aSrc.context; aDst.func = aSrc.func; aSrc.context = null; aSrc.func = null; },
    Destruct: aTarget => { aTarget.context = null; aTarget.func = null; },
  },
  ClosureTarget: {
    TargetType: ClosureTarget,
    Invoke: (aTarget, ...aArgs) => typeof aTarget.closure === 'function' ? aTarget.closure(...aArgs) : aTarget.closure.call(...aArgs),
    Copy: (aDst, aSrc) => { aDst.closure = aSrc.closure; },                      // new (aDst) TargetType(*aSrc);
    Move: (aDst, aSrc) => { aDst.closure = aSrc.closure; aSrc.closure = null; }, // new (aDst) TargetType(std::move(*aSrc)); aSrc->~TargetType();
    Destruct: aTarget => { aTarget.closure = null; },                            // aTarget->~TargetType();
  },
};
for (const impl of Object.values(CallbackHandlerImpl)) Object.freeze(impl);
Object.freeze(CallbackHandlerImpl);

const handlers = new Map(); // Impl -> the `static HandlerType s_handler`

/**
 * template<typename Impl, typename R, typename... Args> struct CallbackHandlerFactory
 * static HandlerType* Get() noexcept { static HandlerType s_handler{&Impl::Invoke, &Impl::Copy, &Impl::Move, &Impl::Destruct}; return &s_handler; }
 */
const CallbackHandlerFactory = {
  Get(Impl) {
    if (!handlers.has(Impl)) {
      const {CallbackHandler} = require('../Callback.js'); // CallbackHandler is only forward-declared in this header
      handlers.set(Impl, new CallbackHandler(Impl.Invoke, Impl.Copy, Impl.Move, Impl.Destruct));
    }
    return handlers.get(Impl);
  },
};
Object.freeze(CallbackHandlerFactory);

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('Detail::UnboundFunctionTarget::TargetFunc', 'UnboundFunctionPtr<R, Args...>', 'Detail::UnboundFunctionTarget', ['R', 'Args']);
L.alias('Detail::MemberFunctionTarget::TargetFunc', 'MemberFunctionPtr<C, R, Args...>', 'Detail::MemberFunctionTarget', ['C', 'R', 'Args']);
L.alias('Detail::MemberFunctionTarget::ContextPtr', 'C*', 'Detail::MemberFunctionTarget', ['C', 'R', 'Args']);
L.alias('Detail::CallbackHandlerFactory::HandlerType', 'CallbackHandler<R, Args...>', 'Detail::CallbackHandlerFactory', ['Impl', 'R', 'Args']);

module.exports = {Detail: {UnboundFunctionTarget, MemberFunctionTarget, ClosureTarget, CallbackHandlerImpl, CallbackHandlerFactory}};
