'use strict';
// Translated from RED4ext.SDK include/RED4ext/Callback.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// Callback<R (*)(Args...), InlineSize> and FlexCallback<R (*)(Args...), InlineSize>: type-erased callables that
// keep their target in an inline buffer (FlexCallback moves it to the heap when it does not fit). The buffer is a
// storage cell object here (see Detail/Callback.js). InlineSize is a template argument: Callback.of(InlineSize).
//   Callback(R (*aFunc)(Args...))            -> new Callback(aFunc)
//   Callback(C* aContext, R (C::*aFunc)(...)) -> new Callback(aContext, aFunc)        (function or method name)
//   Callback(L&& aClosure)                    -> Callback.fromClosure(aClosure)         (a JS function is both a
//                                                function pointer and a closure; this picks the closure target)
//   copy / move constructors -> clone() / Callback.movedFrom(aOther)    operator= -> assign / moveAssign
//   operator()(args...) -> call(...args)                                 destructor -> destroy()
const L = require('../runtime/layout.js');
const {bind} = require('../runtime/memory.js');
const {ptrTo} = require('../runtime/ref.js');
const {Detail: {IsClosure}} = require('./Detail/Function.js');
const {Detail: {UnboundFunctionTarget, MemberFunctionTarget, ClosureTarget, CallbackHandlerImpl, CallbackHandlerFactory}} = require('./Detail/Callback.js');
const {Memory: {DefaultAllocator}} = require('./Memory/Allocators.js');

const DefaultFixedCallbackBufferSize = 64;
const DefaultFlexCallbackBufferSize = 24;

/** template<typename R, typename... Args> struct CallbackHandler */
class CallbackHandler {
  constructor(aInvoke, aCopy, aMove, aDestruct) {
    this.invoke = aInvoke;     // 00  R (*)(const T* aTarget, Args&&... aArgs)
    this.copy = aCopy;         // 08  void (*)(T* aDst, T* aSrc)
    this.move = aMove;         // 10
    this.destruct = aDestruct; // 18  void (*)(T* aTarget)
  }
}
L.struct(CallbackHandler, 'CallbackHandler', {template: ['R'], fields: {
  invoke: ['void*', 0x00], copy: ['void*', 0x08], move: ['void*', 0x10], destruct: ['void*', 0x18]}});
L.RED4EXT_ASSERT_SIZE('CallbackHandler<void>', 0x20);
L.RED4EXT_ASSERT_OFFSET('CallbackHandler<void>', 'invoke', 0x00);
L.RED4EXT_ASSERT_OFFSET('CallbackHandler<void>', 'copy', 0x08);
L.RED4EXT_ASSERT_OFFSET('CallbackHandler<void>', 'move', 0x10);
L.RED4EXT_ASSERT_OFFSET('CallbackHandler<void>', 'destruct', 0x18);

// Which target a set of constructor arguments describes: [Impl, source target, sizeof(TargetType)].
function targetOf(a1, a2, closure) {
  if (closure) return [CallbackHandlerImpl.ClosureTarget, new ClosureTarget(a1), ClosureTarget.sizeOf(a1)];
  if (a2 !== undefined) return [CallbackHandlerImpl.MemberFunctionTarget, new MemberFunctionTarget(a1, a2), MemberFunctionTarget.SIZE];
  if (typeof a1 !== 'function') throw new TypeError('Callback needs a function, (context, member function) or a closure');
  return [CallbackHandlerImpl.UnboundFunctionTarget, new UnboundFunctionTarget(a1), UnboundFunctionTarget.SIZE];
}

const sized = new Map();
function withInlineSize(Base, tag, InlineSize) {
  if (!Number.isInteger(InlineSize) || InlineSize < 8) throw new TypeError("Buffer size can't be less than pointer size");
  let byBase = sized.get(Base);
  if (!byBase) sized.set(Base, byBase = new Map());
  if (!byBase.has(InlineSize)) {
    const name = tag + '<' + InlineSize + '>';
    const cls = {[name]: class extends Base {}}[name];
    Object.defineProperty(cls, 'InlineSize', {value: InlineSize, enumerable: true});
    Object.defineProperty(cls, 'TemplateArgs', {value: Object.freeze(['void (*)()', InlineSize])});
    byBase.set(InlineSize, cls);
  }
  return byBase.get(InlineSize);
}

/** template<typename R, typename... Args, size_t InlineSize> class Callback<R (*)(Args...), InlineSize> */
class Callback {
  constructor(a1, a2, closure = false) {
    this.buffer = {};    //     uint8_t buffer[InlineSize]
    this.handler = null; //     HandlerPtr
    if (a1 === undefined) return; // Callback() : buffer(), handler(nullptr)
    const [Impl, target, size] = targetOf(a1, a2, closure);
    if (size > this.constructor.InlineSize) throw new RangeError((closure ? 'Closure' : 'Function') + ' size is too big for this callback');
    this.InitializeHandler(Impl, target);
  }

  /** template<typename L> requires Detail::IsClosure<L, R, Args...> Callback(L&& aClosure) noexcept */
  static fromClosure(aClosure) {
    if (!IsClosure(aClosure)) throw new TypeError('Callback.fromClosure needs a callable');
    return new this(aClosure, undefined, true);
  }
  /** Callback<T, InlineSize> */
  static of(InlineSize) { return withInlineSize(Callback, 'Callback', InlineSize); }
  /** Callback<R (*)(Args...), InlineSize> named in a C++ type string: only InlineSize selects the JS class. */
  static fromTypeArgs(args) { return args[1] === undefined ? Callback : Callback.of(args[1]); }

  /** Callback(const Callback& aOther) noexcept */
  clone() {
    const self = new this.constructor();
    self.CopyHandlerFrom(this.handler);
    self.CopyTargetFrom(this.buffer);
    return self;
  }

  /** Callback(Callback&& aOther) noexcept */
  static movedFrom(aOther) {
    const self = new this();
    self.MoveHandlerFrom(ptrTo(aOther, 'handler'));
    self.MoveTargetFrom(aOther.buffer);
    return self;
  }

  assign(aOther) {
    if (this !== aOther) {
      this.DestroyTarget();
      this.CopyHandlerFrom(aOther.handler);
      this.CopyTargetFrom(aOther.buffer);
    }
    return this;
  }

  moveAssign(aOther) {
    if (this !== aOther) {
      this.DestroyTarget();
      this.MoveHandlerFrom(ptrTo(aOther, 'handler'));
      this.MoveTargetFrom(aOther.buffer);
    }
    return this;
  }

  /** ~Callback() */
  destroy() {
    this.DestroyTarget();
    this.ResetHandler();
  }

  /** auto operator()(Args&&... aArgs) const */
  call(...aArgs) { return this.InvokeTarget(...aArgs); }

  // ---- private in C++ -------------------------------------------------------------------------------------------
  /** template<class TargetType> void InitializeHandler(TargetType* aSrc) noexcept */
  InitializeHandler(Impl, aSrc) {
    this.handler = CallbackHandlerFactory.Get(Impl);
    this.handler.copy(this.buffer, aSrc);
  }
  CopyHandlerFrom(aHandler) { this.handler = aHandler; }
  /** void MoveHandlerFrom(HandlerPtr& aHandler) noexcept : aHandler refers to the member of the other callback (ptrTo(other, 'handler')) */
  MoveHandlerFrom(aHandler) {
    this.handler = aHandler.value;
    aHandler.value = null;
  }
  ResetHandler() { this.handler = null; }
  /** return handler->invoke(buffer, ...): calling an empty callback dereferences a null handler upstream */
  InvokeTarget(...aArgs) {
    if (!this.handler) throw new TypeError('Callback has no target (upstream dereferences a null handler here)');
    return this.handler.invoke(this.buffer, ...aArgs);
  }
  CopyTargetFrom(aTarget) { if (this.handler) this.handler.copy(this.buffer, aTarget); }
  MoveTargetFrom(aTarget) { if (this.handler) this.handler.move(this.buffer, aTarget); }
  DestroyTarget() { if (this.handler) this.handler.destruct(this.buffer); }
}
Callback.InlineSize = DefaultFixedCallbackBufferSize;
L.struct(Callback, 'Callback', {template: ['T', 'InlineSize'], templateDefaults: {InlineSize: DefaultFixedCallbackBufferSize},
  fields: {buffer: 'uint8_t[InlineSize]', handler: 'void*'}});
L.RED4EXT_ASSERT_SIZE('Callback<void (*)()>', DefaultFixedCallbackBufferSize + 0x8);
L.RED4EXT_ASSERT_OFFSET('Callback<void (*)()>', 'handler', DefaultFixedCallbackBufferSize);

/** template<typename R, typename... Args, size_t InlineSize> class FlexCallback<R (*)(Args...), InlineSize> */
class FlexCallback {
  constructor(a1, a2, closure = false) {
    this.buffer = {};       //  uint8_t buffer[InlineSize]  (in extended mode its first 8 bytes point to the heap cell)
    this.handler = null;    //  HandlerPtr
    this.allocator = null;  //  uint64_t: not a pointer to an allocator, the allocator instance itself (8 bytes)
    this.extendedSize = 0;  //  uint32_t
    if (a1 === undefined) return;
    const [Impl, target, size] = targetOf(a1, a2, closure);
    this.InitializeBuffer(size);
    this.InitializeHandler(Impl, target);
  }

  static fromClosure(aClosure) {
    if (!IsClosure(aClosure)) throw new TypeError('FlexCallback.fromClosure needs a callable');
    return new this(aClosure, undefined, true);
  }
  /** FlexCallback<T, InlineSize> */
  static of(InlineSize) { return withInlineSize(FlexCallback, 'FlexCallback', InlineSize); }
  static fromTypeArgs(args) { return args[1] === undefined ? FlexCallback : FlexCallback.of(args[1]); }

  /** FlexCallback(const FlexCallback& aOther) */
  clone() {
    const self = new this.constructor();
    self.InitializeBuffer(this.GetSize(), this.allocator);
    self.CopyHandlerFrom(this.handler);
    self.CopyTargetFrom(this.GetBuffer());
    return self;
  }

  /** FlexCallback(FlexCallback&& aOther) noexcept */
  static movedFrom(aOther) {
    const self = new this();
    self.InitializeBuffer(aOther.GetSize(), aOther.allocator);
    self.MoveHandlerFrom(ptrTo(aOther, 'handler'));
    self.MoveTargetFrom(aOther.GetBuffer());
    return self;
  }

  assign(aOther) {
    if (this !== aOther) {
      this.DestroyTarget();
      this.ResetBuffer();
      this.InitializeBuffer(aOther.GetSize(), aOther.allocator);
      this.CopyHandlerFrom(aOther.handler);
      this.CopyTargetFrom(aOther.GetBuffer());
    }
    return this;
  }

  moveAssign(aOther) {
    if (this !== aOther) {
      this.DestroyTarget();
      this.ResetBuffer();
      this.InitializeBuffer(aOther.GetSize(), aOther.allocator);
      this.MoveHandlerFrom(ptrTo(aOther, 'handler'));
      this.MoveTargetFrom(aOther.GetBuffer());
    }
    return this;
  }

  /** ~FlexCallback() */
  destroy() {
    this.DestroyTarget();
    this.ResetBuffer();
    this.ResetHandler();
  }

  call(...aArgs) { return this.InvokeTarget(...aArgs); }

  // ---- protected in C++ -----------------------------------------------------------------------------------------
  InitializeHandler(Impl, aSrc) {
    this.handler = CallbackHandlerFactory.Get(Impl);
    this.handler.copy(this.GetBuffer(), aSrc);
  }
  CopyHandlerFrom(aHandler) { this.handler = aHandler; }
  /** void MoveHandlerFrom(HandlerPtr& aHandler) noexcept : aHandler refers to the member of the other callback (ptrTo(other, 'handler')) */
  MoveHandlerFrom(aHandler) {
    this.handler = aHandler.value;
    aHandler.value = null;
  }
  ResetHandler() { this.handler = null; }

  /** inline Memory::IAllocator* GetAllocator() { return reinterpret_cast<Memory::IAllocator*>(&allocator); } */
  GetAllocator() { return this.allocator; }

  /** void InitializeBuffer(uint32_t aSize) / void InitializeBuffer(uint32_t aSize, uint64_t aAllocator) */
  InitializeBuffer(aSize, aAllocator) {
    if (arguments.length > 1) this.allocator = aAllocator || null;
    if (aSize > this.constructor.InlineSize) {
      if (!this.allocator) this.allocator = FlexCallback.AllocatorType.Get(); // std::memcpy(&allocator, AllocatorType::Get(), sizeof(uint64_t));
      // *reinterpret_cast<void**>(buffer) = allocator->Alloc(aSize).memory;
      this.buffer.extended = bind({}, this.allocator.Alloc(aSize).memory);
      this.extendedSize = aSize;
      this.extendedSize = (this.extendedSize | FlexCallback.ExtendedFlag) >>> 0;
    } else {
      this.extendedSize = 0;
    }
  }

  IsInlineMode() { return this.extendedSize === 0; }
  IsExtendedMode() { return this.extendedSize !== 0; }

  GetSize() {
    if (this.IsExtendedMode()) return (this.extendedSize & FlexCallback.SizeMask) >>> 0;
    return this.constructor.InlineSize;
  }

  GetBuffer() {
    if (this.IsExtendedMode()) return this.buffer.extended;
    return this.buffer;
  }

  ResetBuffer() {
    if (this.IsExtendedMode()) {
      this.allocator.Free(this.GetBuffer());
      delete this.buffer.extended;
      this.extendedSize = 0;
    }
  }

  InvokeTarget(...aArgs) {
    if (!this.handler) throw new TypeError('FlexCallback has no target (upstream dereferences a null handler here)');
    return this.handler.invoke(this.GetBuffer(), ...aArgs);
  }
  CopyTargetFrom(aOther) { if (this.handler) this.handler.copy(this.GetBuffer(), aOther); }
  MoveTargetFrom(aOther) { if (this.handler) this.handler.move(this.GetBuffer(), aOther); }
  DestroyTarget() { if (this.handler) this.handler.destruct(this.GetBuffer()); }
}
FlexCallback.InlineSize = DefaultFlexCallbackBufferSize;
/** using AllocatorType = Memory::DefaultAllocator; */
FlexCallback.AllocatorType = DefaultAllocator;
FlexCallback.ExtendedFlag = 0x80000000;
FlexCallback.SizeMask = ~0x80000000 >>> 0;
L.struct(FlexCallback, 'FlexCallback', {template: ['T', 'InlineSize'], templateDefaults: {InlineSize: DefaultFlexCallbackBufferSize},
  fields: {buffer: 'uint8_t[InlineSize]', handler: 'void*', allocator: 'uint64_t', extendedSize: 'uint32_t'}});
L.RED4EXT_ASSERT_SIZE('FlexCallback<void (*)()>', DefaultFlexCallbackBufferSize + 0x18);
L.RED4EXT_ASSERT_OFFSET('FlexCallback<void (*)()>', 'extendedSize', DefaultFlexCallbackBufferSize + 0x10);

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('Callback::HandlerPtr', 'CallbackHandler<R, Args...>*', 'Callback', ['T', 'InlineSize']);
L.alias('FlexCallback::HandlerPtr', 'CallbackHandler<R, Args...>*', 'FlexCallback', ['T', 'InlineSize']);
L.alias('CallbackHandler::InvokeFunc', 'R(*)(const T*aTarget, Args&&...aArgs)', 'CallbackHandler', ['R', 'Args']);
L.alias('CallbackHandler::CopyFunc', 'void(*)(T*aDst, T*aSrc)', 'CallbackHandler', ['R', 'Args']);
L.alias('CallbackHandler::MoveFunc', 'CopyFunc<T>', 'CallbackHandler', ['R', 'Args']);
L.alias('CallbackHandler::DestructFunc', 'void(*)(T*aTarget)', 'CallbackHandler', ['R', 'Args']);

module.exports = {DefaultFixedCallbackBufferSize, DefaultFlexCallbackBufferSize, CallbackHandler, Callback, FlexCallback};
