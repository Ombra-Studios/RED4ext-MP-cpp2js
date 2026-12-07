'use strict';
// The scripting side of the SDK: ISerializable, Scripting/IScriptable, RTTI/IType (the default bodies), RTTISystem,
// Scripting/Stack, Scripting/Functions, Scripting/Utils and Meta. The script machine is the game's: where the SDK
// calls it, the test registers functions behind the address hashes and checks what arrives.
const test = require('node:test');
const assert = require('node:assert/strict');

const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const engine = require('../sdk/runtime/engine.js');
const {Ref, Ptr, isSlot} = require('../sdk/runtime/ref.js');
const {loadPointer} = require('../sdk/runtime/memory.js');
const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
const {RelocationError} = S('Relocation.js');
const {CName} = S('CName.js');
const {CNamePool} = S('CNamePool.js');
const {CString} = S('CString.js');
const {Handle, WeakHandle} = S('Handle.js');
const {ISerializable, PostLoadParams} = S('ISerializable.js');
const {IScriptable} = S('Scripting/IScriptable.js');
const {rtti: {IType}} = S('RTTI/IType.js');
const {rtti: {ERTTIType}} = S('RTTI/ERTTIType.js');
const {CClass, TTypedClass} = S('RTTITypes.js');
const {IRTTISystem, CRTTISystem, RTTIRegistrator} = S('RTTISystem.js');
const {CProperty} = S('Scripting/CProperty.js');
const Stack = S('Scripting/Stack.js');
const {CStackType, IStack, CBaseStack, CStack, CScriptStack, CStackFrame} = Stack;
const {IFunction, CBaseFunction, CGlobalFunction, CClassFunction, CClassStaticFunction, CScriptedFunction} = S('Scripting/Functions.js');
const {ExecuteFunction, ExecuteGlobalFunction, GetParameter, details, RED4EXT_MAKE_RED_NATIVE_CALL} = S('Scripting/Utils.js');
const {OpcodeHandlers} = S('Scripting/OpcodeHandlers.js');
const {Meta} = S('Meta.js');
const {Memory: {ScriptAllocator, RTTIAllocator}} = S('Memory/Allocators.js');

const NOTE = 'tests/sdk1to1-scripting.test.cjs';
const log = [];
const fake = (name, body) => engine.implement(AddressHashes[name], (...args) => { log.push([name, ...args]); return body ? body(...args) : undefined; }, name, NOTE);
const needsEngine = (call, name) => assert.throws(call, e => e instanceof RelocationError && e.message.includes('Detail::AddressHashes::' + name), name);

// a class of this test, with the type object TTypedClass<T> gives it
class Thing extends IScriptable { GetNativeType() { return thingClass; } }
L.struct(Thing, 'T1to1::ScriptThing', {base: 'IScriptable'});
const thingClass = new (TTypedClass.of(Thing))(CNamePool.Add('ScriptThing'));

// what the tests put behind the RTTI system of the game
const rtti = {classes: new Map(), types: new Map(), functions: new Map(),
  GetClass(aName) { return this.classes.get(new CName(aName).hash) || null; },
  GetType(aName) { return this.types.get(new CName(aName).hash) || null; },
  GetFunction(aName) { return this.functions.get(new CName(aName).hash) || null; }};

test('ISerializable and IScriptable: the bodies the SDK defines', () => {
  const first = new ISerializable(), second = new ISerializable();
  assert.equal(second.unk28, first.unk28 + 1n, 'a global incremental id');
  assert.ok(first.ref instanceof WeakHandle && first.unk18 instanceof WeakHandle);
  assert.deepEqual([L.sizeOf(ISerializable), L.sizeOf(IScriptable), L.sizeOf(PostLoadParams), L.offsetOf(IScriptable, 'nativeType'), L.offsetOf(IScriptable, 'valueHolder')], [0x30, 0x40, 1, 0x30, 0x38]);
  assert.throws(() => first.GetNativeType(), /ISerializable::GetNativeType is an engine virtual function \(vtable \+0x0\)/);
  assert.throws(() => first.GetType(), /GetNativeType is an engine virtual function/, 'GetType() is GetNativeType()');

  const thing = new Thing();
  assert.equal(thing.GetType(), thingClass); assert.equal(thing.sub_A8(), thingClass);
  assert.equal(thing.GetAllocator(), ScriptAllocator.Get());
  assert.deepEqual([thing.sub_20(), thing.PostLoad(new PostLoadParams()), thing.sub_38(), thing.sub_88()], [undefined, undefined, undefined, undefined]);
  assert.deepEqual([thing.sub_58(), thing.sub_60(), thing.sub_68(), thing.sub_70(), thing.sub_80(), thing.sub_90(), thing.sub_98(), thing.CanBeDestructed()], [false, false, false, true, false, false, false, true]);
  assert.deepEqual([thing.sub_E0(), thing.sub_E8(), thing.sub_F0(), thing.sub_F8(), thing.sub_100()], [undefined, undefined, undefined, undefined, undefined]);
  // sub_B0 / sub_C8 clear 0x20 / 0x10 bytes
  const bytes = new Uint8Array(0x30).fill(0xEE);
  thing.sub_B0(bytes); assert.deepEqual([bytes[0], bytes[0x1F], bytes[0x20]], [0, 0, 0xEE]);
  bytes.fill(0xEE); assert.equal(thing.sub_C8(bytes), bytes); assert.deepEqual([bytes[0], bytes[0xF], bytes[0x10]], [0, 0, 0xEE]);
  // sub_B8: the name of the type
  const name = thing.sub_B8(); assert.ok(name instanceof CString); assert.equal(name.c_str(), 'ScriptThing');
  // sub_48 / sub_50 ask the type
  const asked = [];
  class Asking extends ISerializable { GetNativeType() { return {sub_80: (a1, aInstance) => { asked.push(['sub_80', a1, aInstance]); return true; }, sub_88: (a1, aInstance) => { asked.push(['sub_88', a1, aInstance]); return false; }}; } }
  const asking = new Asking();
  assert.equal(asking.sub_48(5n), true); assert.equal(asking.sub_50(6n), false);
  assert.deepEqual(asked, [['sub_80', 5n, asking], ['sub_88', 6n, asking]]);

  // IScriptable::GetType prefers the scripted class
  const scripted = {the: 'scripted class'};
  thing.nativeType = scripted; assert.equal(thing.GetType(), scripted); thing.nativeType = null;

  // the conversions to handles: the first one creates the reference count, later ones share it
  assert.equal(thing.toWeakHandle(), thing.ref); assert.equal(thing.ref.instance, null);
  const h1 = thing.toHandle();
  assert.ok(h1 instanceof Handle); assert.equal(h1.instance, thing); assert.equal(thing.ref.instance, thing, 'Handle(T*) fills ISerializable::ref'); assert.equal(h1.refCount.strongRefs, 1);
  const h2 = thing.toHandle();
  assert.equal(h2.refCount, h1.refCount); assert.equal(h1.refCount.strongRefs, 2);
  h2.destroy(); assert.equal(h1.refCount.strongRefs, 1);

  // forwarded to the game
  for (const [call, name] of [[() => thing.sub_30(), 'ISerializable_sub_30'], [() => thing.sub_40({}), 'ISerializable_sub_40'], [() => thing.sub_78(1n, 2n, 3, 4n, 5n), 'ISerializable_sub_78'],
    [() => thing.sub_A0(), 'ISerializable_sub_A0'], [() => thing.sub_C0({}), 'ISerializable_sub_C0'], [() => thing.sub_D8(1n, 2n), 'IScriptable_sub_D8']]) needsEngine(call, name);
  needsEngine(() => thing.GetValueHolder(), 'CClass_InitializeProperties');
  const returns = {ISerializable_sub_30: true, ISerializable_sub_40: false, ISerializable_sub_78: 99n, ISerializable_sub_A0: bytes, ISerializable_sub_C0: bytes};
  for (const name of ['ISerializable_sub_30', 'ISerializable_sub_40', 'ISerializable_sub_78', 'ISerializable_sub_A0', 'ISerializable_sub_C0', 'IScriptable_sub_D8']) fake(name, () => returns[name]);
  const stream = {}, arg = {};
  assert.deepEqual([thing.sub_30(), thing.sub_40(stream), thing.sub_78(1n, 2n, 3, 4n, 5n), thing.sub_A0(), thing.sub_C0(arg), thing.sub_D8(7n, 8n)], [true, false, 99n, bytes, bytes, undefined]);
  assert.deepEqual(log.splice(0), [['ISerializable_sub_30', thing], ['ISerializable_sub_40', thing, stream], ['ISerializable_sub_78', thing, 1n, 2n, 3, 4n, 5n], ['ISerializable_sub_A0', thing],
    ['ISerializable_sub_C0', thing, arg], ['IScriptable_sub_D8', thing, 7n, 8n]]);
  // GetValueHolder(): the holder when there is one, otherwise the class initialises the properties first
  fake('CClass_InitializeProperties', (aClass, aInstance) => { aInstance.valueHolder = {made: 'by the class'}; });
  fake('CClass_AssignDefaultValuesToProperties');
  const holder = thing.GetValueHolder();
  assert.deepEqual(holder, {made: 'by the class'});
  assert.deepEqual(log.splice(0), [['CClass_InitializeProperties', thingClass, thing], ['CClass_AssignDefaultValuesToProperties', thingClass, thing]]);
  assert.equal(thing.GetValueHolder(), holder); assert.deepEqual(log, [], 'the holder is created once');
  const other = new Thing(); const scriptedClass = new (TTypedClass.of(Thing))(CNamePool.Add('ScriptThingChild'));
  other.nativeType = scriptedClass; other.GetValueHolder();
  assert.equal(log.splice(0)[0][1], scriptedClass, 'the scripted class initialises its own properties');

  // ~IScriptable(): the value holder, then ~ISerializable(), then the members
  h1.destroy();
  thing.destroy();
  assert.equal(thing.valueHolder, null);
});

test('rtti::IType: the defaults of the base class', () => {
  const calls = [];
  class Mine extends IType {
    constructor(aName, aKind) { super(); this.n = aName; this.kind = aKind; }
    GetName() { return new CName(this.n); }
    GetType() { return this.kind; }
    Assign(aLhs, aRhs) { calls.push(['Assign', aLhs, aRhs]); }
    Construct(aMemory) { calls.push(['Construct', aMemory]); }
    Destruct(aMemory) { calls.push(['Destruct', aMemory]); }
  }
  assert.equal(L.sizeOf(IType), 0x10); assert.equal(new IType().unk8, null);
  const names = {Name: 'RT_Name', Fundamental: 'RT_Fundamental', Class: 'RT_Class', Array: 'RT_Array', Simple: 'RT_Simple', Enum: 'RT_Enum', StaticArray: 'RT_StaticArray',
    NativeArray: 'RT_NativeArray', Pointer: 'RT_Pointer', Handle: 'RT_Handle', WeakHandle: 'RT_WeakHandle', ResourceReference: 'RT_ResourceReference',
    ResourceAsyncReference: 'RT_ResourceAsyncReference', BitField: 'RT_BitField', LegacySingleChannelCurve: 'RT_LegacySingleChannelCurve', ScriptReference: 'RT_ScriptReference'};
  for (const [kind, text] of Object.entries(names)) { assert.notEqual(ERTTIType[kind], undefined, kind); assert.equal(new Mine('x', ERTTIType[kind]).GetTypeName().c_str(), text); }
  for (const kind of Object.keys(ERTTIType)) if (!(kind in names)) assert.equal(new Mine('x', ERTTIType[kind]).GetTypeName().c_str(), 'Unhandled ERTTITypeType', kind);
  assert.equal(new Mine('x', 250).GetTypeName().c_str(), 'Unhandled ERTTITypeType');

  CNamePool.Add('Sample');
  const type = new Mine('Sample', ERTTIType.Simple);
  const computed = type.GetComputedName();
  assert.equal(computed.ToString(), 'script_ref:Sample'); assert.equal(computed.hash, new CName('script_ref:Sample').hash);
  assert.equal(new Mine('None', ERTTIType.Simple).GetComputedName().hash, 0n, 'a type without a name has none computed');
  const a = {}, b = {};
  type.Move(a, b); assert.deepEqual(calls.splice(0), [['Assign', a, b]], 'Move is Assign by default');
  assert.deepEqual([type.ToString(a, new CString()), type.FromString(a, new CString('x')), type.sub_78(), type.sub_A8(), type.sub_B0(1n, 2n)], [false, false, true, false, undefined]);
  assert.equal(type.GetAllocator(), RTTIAllocator.Get());
  assert.throws(() => new IType().GetName(), /rtti::IType::GetName is an engine virtual function \(vtable \+0x8\)/);
  assert.throws(() => type.GetSize(), /GetSize is an engine virtual function \(vtable \+0x10\)/);
  assert.throws(() => type.Unserialize(null, a, 0n), /Unserialize is an engine virtual function \(vtable \+0x60\)/);
  // the deprecated forms
  const out = new CName(); type.GetNameInto(out); assert.equal(out.hash, new CName('Sample').hash);
  assert.equal(type.GetName2().ToString(), 'script_ref:Sample'); type.GetName2Into(out); assert.equal(out.ToString(), 'script_ref:Sample');
  const text = new CString(); type.GetTypeNameInto(text); assert.equal(text.c_str(), 'RT_Simple');
  type.Init(a); type.Destroy(a); assert.deepEqual(calls.splice(0), [['Construct', a], ['Destruct', a]]);
  // forwarded to the game
  const text3 = new CString();
  for (const [call, name] of [[() => type.sub_80(1n, a), 'CBaseRTTIType_sub_80'], [() => type.sub_88(1n, a), 'CBaseRTTIType_sub_88'], [() => type.sub_90(1n, a, text3, 2n), 'CBaseRTTIType_sub_90'],
    [() => type.sub_98(1n, a, text3, 2n, true), 'CBaseRTTIType_sub_98'], [() => type.sub_A0(1n, text3, false), 'CBaseRTTIType_sub_A0']]) needsEngine(call, name);
  for (const name of ['CBaseRTTIType_sub_80', 'CBaseRTTIType_sub_88', 'CBaseRTTIType_sub_90', 'CBaseRTTIType_sub_98', 'CBaseRTTIType_sub_A0']) fake(name, () => name.endsWith('80'));
  assert.deepEqual([type.sub_80(1n, a), type.sub_88(2n, b), type.sub_90(3n, a, text3, 4n), type.sub_98(5n, a, text3, 6n, true), type.sub_A0(7n, text3, false)], [true, false, false, false, false]);
  assert.deepEqual(log.splice(0), [['CBaseRTTIType_sub_80', type, 1n, a], ['CBaseRTTIType_sub_88', type, 2n, b], ['CBaseRTTIType_sub_90', type, 3n, a, text3, 4n],
    ['CBaseRTTIType_sub_98', type, 5n, a, text3, 6n, true], ['CBaseRTTIType_sub_A0', type, 7n, text3, false]]);
});

test('CRTTISystem and RTTIRegistrator', () => {
  assert.deepEqual([L.sizeOf(IRTTISystem), L.sizeOf(CRTTISystem), L.sizeOf(RTTIRegistrator)], [0x8, 0x238, 0x1]);
  assert.deepEqual(['types', 'typesByAsyncId', 'typeAsyncIds', 'funcs', 'funcsByHash', 'unkF8', 'unk130', 'scriptToNative', 'nativeToScript', 'strings', 'typesLock', 'rttiRegistratorMutex'].map(m => L.offsetOf(CRTTISystem, m)),
    [0x10, 0x40, 0x70, 0xA0, 0xD0, 0x100, 0x130, 0x150, 0x180, 0x1B0, 0x208, 0x210]);
  needsEngine(() => CRTTISystem.Get(), 'CRTTISystem_Get');
  needsEngine(() => RTTIRegistrator.GetNextId(), 'CRTTIRegistrator_RTTIAsyncId');
  const system = new CRTTISystem();
  assert.throws(() => system.GetType(new CName('x')), /IRTTISystem::GetType is an engine virtual function \(vtable \+0x0\)/);
  assert.throws(() => system.GetClassByScriptName(new CName('x')), /GetClassByScriptName is an engine virtual function \(vtable \+0x108\)/);
  // RegisterType(aType) takes the next async id and calls the virtual RegisterType(aType, aAsyncId)
  const counter = {value: 41};
  engine.implement(AddressHashes.CRTTIRegistrator_RTTIAsyncId, counter, 'CRTTIRegistrator_RTTIAsyncId', NOTE);
  assert.equal(RTTIRegistrator.GetNextId(), 42); assert.equal(counter.value, 42);
  assert.throws(() => system.RegisterType({}), /RegisterType is an engine virtual function \(vtable \+0x80\)/); assert.equal(counter.value, 43, 'the id is taken before the call');
  const registered = [];
  class LocalSystem extends CRTTISystem { RegisterType(aType, aAsyncId) { if (aAsyncId === undefined) return super.RegisterType(aType); registered.push([aType, aAsyncId]); } }
  const local = new LocalSystem(), type = {};
  local.RegisterType(type); local.RegisterType(type, 7);
  assert.deepEqual(registered, [[type, 44], [type, 7]]);
  counter.value = 0xFFFFFFFF; assert.equal(RTTIRegistrator.GetNextId(), 0, 'uint32_t');
  // the game's RTTI system, from here on
  engine.implement(AddressHashes.CRTTISystem_Get, () => rtti, 'CRTTISystem_Get', NOTE);
  assert.equal(CRTTISystem.Get(), rtti);
});

test('Scripting/Stack: stack types, the base stack, and the stack frame', () => {
  const scriptableClass = {name: 'IScriptable class'};
  rtti.classes.set(new CName('IScriptable').hash, scriptableClass);
  assert.deepEqual([CStackType, IStack, CBaseStack, CStack, CScriptStack, CStackFrame].map(c => L.sizeOf(c)), [0x10, 0x8, 0x30, 0x58, 0x48, 0xA8]);
  assert.deepEqual({...new CStackType()}, {type: null, value: null});
  const type = {}, value = new Ref(5);
  assert.deepEqual({...new CStackType(type, value)}, {type, value});
  assert.equal(Stack.StackArgs_t, Array);
  const plain = new IStack();
  assert.deepEqual([plain.GetResultAddr(), plain.GetResultType(), plain.sub_18(1n), plain.destroy()], [null, null, undefined, undefined]);

  // CBaseStack(aContext): both contexts, and the IScriptable class from the RTTI system
  const context = new Thing();
  const base = new CBaseStack(context);
  assert.deepEqual([base.unk08, base.unk10, base.context18, base.context20, base.unk28], [0n, null, context, context, scriptableClass]);
  assert.equal(base.GetContext(), context); assert.deepEqual([base.sub_20(), base.GenerateCode(null)], [undefined, undefined]);
  base.context18 = null; assert.equal(base.GetContext(), context, 'context20 when the class is known');
  base.unk28 = null; assert.equal(base.GetContext(), null);
  const script = new CScriptStack(context);
  assert.deepEqual([script.args, script.value, script.type, script.context18], [null, null, null, context]);

  // CStack takes the vtable of the game
  needsEngine(() => new CStack(), 'CStack_vtbl');
  const vtbl = {GetResultAddr() { return this.result ? this.result.value : null; }, GetResultType() { return this.result ? this.result.type : null; },
    GenerateCode(aCode) { aCode.set(0, 0x26); aCode.set(1, 0x27); }};
  engine.implement(AddressHashes.CStack_vtbl, vtbl, 'CStack_vtbl', NOTE);
  const empty = new CStack();
  assert.deepEqual([empty.context18, empty.args, empty.argsCount, empty.result, empty.pad48.length], [null, null, 0, null, 0x10]);
  assert.equal(empty.GetResultAddr(), null); assert.equal(empty.GetContext(), null, 'no context: context20 is null too');
  const result = new CStackType(type, value), args = [new CStackType(), new CStackType()];
  const stack = new CStack(context, new Ptr(args, 0), 2 ** 32 + 2, result);
  assert.deepEqual([stack.context18, stack.argsCount, stack.result, stack.GetResultAddr(), stack.GetResultType()], [context, 2, result, value, type]);
  assert.equal(stack.args.at(1), args[1]); assert.equal(stack.destroy(), undefined);

  // CStackFrame: a root frame over a code buffer
  const code = new Int8Array([0x10, 0x20, 0x30, 0]);
  needsEngine(() => new CStackFrame(context, code), 'Memory_PoolScript_vtbl');
  const poolVtbl = {the: 'vtable of the script pool'};
  engine.implement(AddressHashes.Memory_PoolScript_vtbl, poolVtbl, 'Memory_PoolScript_vtbl', NOTE);
  fake('CStackFrame_dtor');
  const unk = {};
  const frame = new CStackFrame(context, code, unk);
  assert.deepEqual([frame.func, frame.localVars, frame.params, frame.unk20, frame.unk28, frame.data, frame.dataType, frame.context, frame.parent, frame.unk50, frame.unk58, frame.paramFlags,
    frame.currentParam, frame.useDirectData, frame.isRoot, frame.unkA0], [null, null, null, 0n, unk, null, null, context, null, 0, 0n, 0, 0, false, true, 0]);
  assert.equal(new CStackFrame(context, code).unk28, 0n);
  assert.equal(frame.code.value, 0x10);
  frame.Step(); assert.equal(frame.code.value, 0x20, 'Step() moves to the next opcode');
  assert.equal(frame.unk68.length, 0x30); assert.equal(frame.unk98, frame.unk68);
  const bytes = new DataView(frame.unk68.buffer, frame.unk68.byteOffset, 0x30);
  assert.equal(bytes.getUint32(0x20, true), 0xFFFFFFFF); assert.equal(bytes.getUint32(0, true), 0); assert.equal(loadPointer(frame.unk68, 0x28), poolVtbl);
  frame.paramFlags = 0b0101;
  assert.deepEqual([0, 1, 2, 3].map(i => { frame.currentParam = i; return frame.IsCurrentParamSet(); }), [true, false, true, false]);
  log.length = 0;
  frame.destroy();
  assert.deepEqual(log.splice(0), [['CStackFrame_dtor', frame]]);
});

test('Scripting/Functions: flags, parameters, execution paths, the Create factories', () => {
  assert.deepEqual([IFunction, CBaseFunction.Flags, CBaseFunction, CGlobalFunction, CClassFunction, CClassStaticFunction, CScriptedFunction].map(c => L.sizeOf(c)), [0x8, 0x4, 0xF0, 0xF8, 0x100, 0x100, 0xF8]);
  assert.deepEqual(['fullName', 'shortName', 'returnType', 'params', 'localVars', 'unk48', 'bytecode', 'flags', 'unkAC', 'unkB0', 'unkE8'].map(m => L.offsetOf(CBaseFunction, m)),
    [0x8, 0x10, 0x18, 0x28, 0x38, 0x48, 0x78, 0xA8, 0xAC, 0xB0, 0xE8]);
  const bits = L.layoutOf(CBaseFunction.Flags).fields.map(m => [m.name, m.bitOffset, m.bits]);
  assert.deepEqual(bits.slice(0, 5), [['isNative', 0, 1], ['isStatic', 1, 1], ['isFinal', 2, 1], ['isEvent', 3, 1], ['isExec', 4, 1]]);
  assert.deepEqual(bits.slice(-4), [['isConst', 13, 1], ['isQuest', 14, 1], ['isThreadsafe', 15, 1], ['b16', 16, 16]]);
  const flags = new CBaseFunction.Flags({isNative: 1, isStatic: 1}); assert.deepEqual([flags.isNative, flags.isStatic, flags.isFinal], [1, 1, 0]);
  const fn = new CBaseFunction();
  assert.ok(fn instanceof IFunction); assert.deepEqual([fn.fullName.hash, fn.returnType, fn.params.Size(), fn.flags.isNative, fn.unkE8], [0n, null, 0, 0, null]);
  assert.throws(() => fn.GetRegIndex(), /IFunction::GetRegIndex is an engine virtual function \(vtable \+0x18\)/);
  assert.throws(() => new IFunction.Invokable().Execute(), /IFunction::Invokable::Execute is an engine virtual function/);

  // SetReturnType / AddParam: properties made from types of the RTTI system
  const int32 = {name: 'Int32'}, string = {name: 'String'};
  rtti.types.set(new CName('Int32').hash, int32); rtti.types.set(new CName('String').hash, string);
  assert.equal(fn.SetReturnType(new CName('NoSuchType')), false); assert.equal(fn.returnType, null);
  assert.equal(fn.SetReturnType(new CName('Int32')), true);
  assert.ok(fn.returnType instanceof CProperty);
  assert.deepEqual([fn.returnType.type, fn.returnType.name.ToString(), fn.returnType.parent, fn.returnType.valueOffset, fn.returnType.group.hash, fn.returnType.flags.isReturn, fn.returnType.flags.isOut],
    [int32, '__return', null, 0, 0n, 1, 0]);
  assert.equal(fn.AddParam(new CName('NoSuchType'), 'x'), false); assert.equal(fn.params.Size(), 0);
  fn.unkAC = 0x18;
  assert.equal(fn.AddParam(new CName('String'), 'm_text'), true);
  assert.equal(fn.AddParam(new CName('Int32'), 'count', true, true), true);
  assert.equal(fn.params.Size(), 2);
  const [text, count] = [fn.params.get(0), fn.params.get(1)];
  assert.deepEqual([text.type, text.name.ToString(), text.valueOffset, text.flags.isOut, text.flags.isOptional, text.flags.isReturn], [string, 'text', 0x18, 0, 0, 0], 'the m_ prefix is dropped; the offset is unkAC');
  assert.deepEqual([count.type, count.name.ToString(), count.flags.isOut, count.flags.isOptional], [int32, 'count', 1, 1]);

  // Execute: scripted and native functions go to different entry points of the game
  const stackArg = {};
  needsEngine(() => fn.Execute(stackArg), 'CBaseFunction_ExecuteScripted');
  fn.flags.isNative = 1; needsEngine(() => fn.Execute(stackArg), 'CBaseFunction_ExecuteNative');
  fake('CBaseFunction_ExecuteScripted', () => true); fake('CBaseFunction_ExecuteNative', () => false);
  assert.equal(fn.Execute(stackArg), false); assert.deepEqual(log.splice(0), [['CBaseFunction_ExecuteNative', fn, stackArg]]);
  fn.flags.isNative = 0;
  assert.equal(fn.Execute(stackArg), true); assert.deepEqual(log.splice(0), [['CBaseFunction_ExecuteScripted', fn, stackArg, null]]);
  assert.equal(fn.Execute_(stackArg), true); assert.deepEqual(log.splice(0), [['CBaseFunction_ExecuteScripted', fn, stackArg]], 'the private path passes two arguments');

  // ExecuteNative: member functions through the handler table, static ones through the opcode table
  const context = new Thing(), resultType = {}, resultValue = new Ref(0);
  const handlers = [], opcodes = [];
  engine.implement(AddressHashes.CBaseFunction_Handlers, {value: handlers}, 'CBaseFunction_Handlers', NOTE);
  engine.implement(AddressHashes.OpcodeHandlers, opcodes, 'OpcodeHandlers', NOTE);
  const calls = [];
  class Native extends CBaseFunction {
    constructor(aIndex) { super(); this.index = aIndex; this.flags.isNative = 1; }
    GetRegIndex() { return this.index; }
    GetInvokable() { return {Execute: (...args) => { calls.push(['invokable', ...args]); }}; }
  }
  const native = new Native(3);
  const stack = new CStack(context, null, 0, new CStackType(resultType, resultValue));
  const frame = new CStackFrame(context, new Int8Array(4));
  assert.equal(Native.GetHandler(3), undefined);
  assert.equal(native.ExecuteNative(stack, frame), false, 'no handler registered at that index');
  handlers[3] = (...args) => { calls.push(['handler', ...args]); };
  assert.equal(CBaseFunction.GetHandler(3), handlers[3]);
  assert.equal(native.ExecuteNative(stack, frame), true);
  assert.deepEqual(calls.splice(0), [['handler', context, frame, resultValue, resultType]]);
  // without a context the invokable of the function runs on context20
  const orphan = new CStack(null, null, 0, new CStackType(resultType, resultValue)); orphan.context20 = context; orphan.unk28 = null;
  assert.equal(orphan.GetContext(), null);
  assert.equal(native.ExecuteNative(orphan, frame), true);
  assert.deepEqual(calls.splice(0), [['invokable', context, frame, resultValue, resultType]]);
  // static: the low byte of the registration index selects an opcode handler
  const staticNative = new Native(0x1F7); staticNative.flags.isStatic = 1;
  assert.equal(staticNative.ExecuteNative(stack, frame), false, 'no opcode handler there');
  opcodes[0xF7] = (...args) => { calls.push(['opcode', ...args]); };
  assert.equal(staticNative.ExecuteNative(stack, frame), true);
  assert.deepEqual(calls.splice(0), [['opcode', context, frame, resultValue, resultType]]);
  // Execute_ for a native function: the stack writes the call code, a frame is made over it and destroyed afterwards
  log.length = 0;
  stack.unk10 = {unk: 10};
  let seenFrame = null;
  handlers[3] = (aContext, aFrame) => { seenFrame = aFrame; calls.push(['handler', aFrame.code.value, aFrame.code.at(1), aFrame.context === context, aFrame.unk28 === stack.unk10]); };
  assert.equal(native.Execute_(stack), true);
  assert.deepEqual(calls.splice(0), [['handler', 0x26, 0x27, true, true]], 'the frame runs the code GenerateCode() wrote, 264 chars');
  assert.equal(seenFrame.code.array.length, 264);
  assert.deepEqual(log.splice(0), [['CStackFrame_dtor', seenFrame]], '~CStackFrame() at the end of the call');
  handlers[3] = () => { throw new Error('the handler failed'); };
  assert.throws(() => native.Execute_(stack), /the handler failed/); assert.equal(log.splice(0).length, 1, 'the frame is destroyed when the call throws, too');

  // the factories allocate from the RTTI function pool and let the constructor of the game fill the object
  const impl = () => {}, parent = thingClass;
  needsEngine(() => CGlobalFunction.Create('Full', 'Short', impl), 'CGlobalFunction_ctor');
  const construct = Class => (aMemory, ...rest) => { const made = new Class(); aMemory.value = made; return made; };
  fake('CGlobalFunction_ctor', construct(CGlobalFunction)); fake('CClassFunction_ctor', construct(CClassFunction)); fake('CClassStaticFunction_ctor', construct(CClassStaticFunction));
  const global = CGlobalFunction.Create('Global;Full', 'Global', impl);
  assert.ok(global instanceof CGlobalFunction);
  let call = log.splice(0)[0];
  assert.deepEqual([call[0], call[2].ToString(), call[3].ToString(), call[4]], ['CGlobalFunction_ctor', 'Global;Full', 'Global', impl]); assert.equal(call[1].value, global, 'constructed in the allocated memory');
  const member = CClassFunction.Create(parent, 'Thing::Do', 'Do', impl, {isNative: 1, isFinal: 1});
  assert.ok(member instanceof CClassFunction);
  call = log.splice(0)[0];
  assert.deepEqual([call[0], call[2], call[3].ToString(), call[4].ToString(), call[5]], ['CClassFunction_ctor', parent, 'Thing::Do', 'Do', impl]);
  assert.ok(call[6] instanceof CBaseFunction.Flags); assert.deepEqual([call[6].isNative, call[6].isFinal, call[6].isStatic], [1, 1, 0]);
  const staticMember = CClassStaticFunction.Create(parent, 'Thing::Make', 'Make', impl);
  assert.ok(staticMember instanceof CClassStaticFunction && staticMember instanceof CClassFunction);
  call = log.splice(0)[0];
  assert.equal(call[0], 'CClassStaticFunction_ctor'); assert.deepEqual([call[6].isNative, call[6].isStatic], [0, 0], 'Flags aFlags = {}');
  assert.deepEqual([L.offsetOf(CGlobalFunction, 'regIndex'), L.offsetOf(CClassFunction, 'parent'), L.offsetOf(CClassFunction, 'regIndex'), L.offsetOf(CScriptedFunction, 'parent')], [0xF0, 0xF0, 0xF8, 0xF0]);
});

test('Scripting/Utils: ExecuteFunction and ExecuteGlobalFunction build the stack the game executes', () => {
  const executed = [];
  class Fn extends CBaseFunction { Execute(aStack) { executed.push(aStack); return this.answer; } }
  const int32 = rtti.types.get(new CName('Int32').hash), string = rtti.types.get(new CName('String').hash);
  const fn = new Fn(); fn.answer = true; fn.shortName = CNamePool.Add('Do');
  fn.AddParam(new CName('String'), 'text'); fn.AddParam(new CName('Int32'), 'count');
  const instance = new Thing();

  // ExecuteFunction(void* aInstance, CBaseFunction* aFunc, void* aOut): no arguments, no result
  assert.equal(ExecuteFunction(instance, fn, null), true);
  let stack = executed.pop();
  assert.ok(stack instanceof CStack); assert.deepEqual([stack.context18, stack.argsCount, stack.result], [instance, 0, null]);
  // with arguments: an argument without a type takes the type of its parameter; extra arguments keep theirs
  const given = {the: 'type given by the caller'};
  const args = [new CStackType(null, new Ref('hello')), new CStackType(given, new Ref(3)), new CStackType(null, new Ref('extra'))];
  fn.answer = false;
  assert.equal(ExecuteFunction(instance, fn, null, args), false, 'the answer of Execute');
  stack = executed.pop();
  assert.deepEqual([args[0].type, args[1].type, args[2].type], [string, given, null]);
  assert.equal(stack.argsCount, 3); assert.equal(stack.args.at(0), args[0]); assert.equal(stack.args.at(2), args[2]);
  // a function with a return type needs somewhere to put the result
  fn.SetReturnType(new CName('Int32')); fn.answer = true;
  assert.equal(ExecuteFunction(instance, fn, null), false); assert.equal(executed.length, 0, 'not executed without aOut');
  const out = new Ref(0);
  assert.equal(ExecuteFunction(instance, fn, out), true);
  stack = executed.pop();
  assert.ok(stack.result instanceof CStackType); assert.deepEqual([stack.result.type, stack.result.value], [int32, out]);
  assert.throws(() => ExecuteFunction(instance, fn, out, 1, 2), /takes its arguments as one StackArgs_t/);

  // ExecuteFunction(CClass* aContext, CBaseFunction* aFunc, ...): the instance is the game system of that class
  needsEngine(() => ExecuteFunction(thingClass, fn, out), 'CGameEngine');
  const system = new Thing(), asked = [];
  engine.implement(AddressHashes.CGameEngine, {value: {framework: {gameInstance: {GetSystem(aClass) { asked.push(aClass); return system; }}}}}, 'CGameEngine', NOTE);
  assert.equal(ExecuteFunction(thingClass, fn, out, [new CStackType(null, new Ref('a'))]), true);
  stack = executed.pop();
  assert.deepEqual(asked.splice(0), [thingClass]); assert.equal(stack.context18, system); assert.equal(stack.argsCount, 1);
  assert.equal(system.ref.refCount.strongRefs, 0, 'the handle made for the call is released');
  // the variadic form wraps each argument: objects are passed as they are, scalars through a slot
  const object = new CString('by reference');
  assert.equal(ExecuteFunction(thingClass, fn, out, object, 42), true);
  stack = executed.pop();
  assert.equal(stack.argsCount, 2);
  assert.deepEqual([stack.args.at(0).value, stack.args.at(0).type, isSlot(stack.args.at(1).value), stack.args.at(1).value.value, stack.args.at(1).type], [object, string, true, 42, int32]);
  // ExecuteFunction(CClass* aContext, CName aFunc, ...): the function is looked up in the class and its parents
  assert.equal(ExecuteFunction(thingClass, new CName('Missing'), out), false);
  thingClass.funcs.PushBack(fn);
  assert.equal(ExecuteFunction(thingClass, new CName('Do'), out), true); assert.equal(executed.pop().context18, system);
  assert.equal(ExecuteFunction(thingClass, 'Do', out, 'text'), true); assert.equal(executed.pop().argsCount, 1);
  // ExecuteFunction(CName aContext, CName aFunc, ...): the class is looked up in the RTTI system
  assert.equal(ExecuteFunction(new CName('NoSuchClass'), new CName('Do'), out), false);
  rtti.classes.set(new CName('ScriptThing').hash, thingClass);
  assert.equal(ExecuteFunction(new CName('ScriptThing'), new CName('Do'), out), true); assert.equal(executed.pop().context18, system);
  assert.equal(ExecuteFunction('ScriptThing', 'Do', out, [new CStackType(), new CStackType()]), true); assert.equal(executed.pop().argsCount, 2);

  // ExecuteGlobalFunction: a function of the RTTI system, run on a game system
  assert.equal(ExecuteGlobalFunction(thingClass, new CName('NoSuchFunction'), out), false);
  const globalFn = new Fn(); globalFn.answer = true;
  rtti.functions.set(new CName('GlobalDo').hash, globalFn);
  assert.equal(asked.length, 5, 'one GetSystem per call so far'); asked.length = 0;
  assert.equal(ExecuteGlobalFunction(thingClass, new CName('GlobalDo'), null, 1, 2), true);
  stack = executed.pop(); assert.deepEqual([stack.context18, stack.argsCount, stack.result], [system, 2, null]); assert.deepEqual(asked.splice(0), [thingClass]);
  assert.equal(ExecuteGlobalFunction(new CName('NoSuchClass'), new CName('GlobalDo'), null), false);
  assert.equal(ExecuteGlobalFunction(new CName('ScriptThing'), new CName('GlobalDo'), null, [new CStackType()]), true); assert.equal(executed.pop().argsCount, 1);
  // without a context it is the player system
  assert.equal(ExecuteGlobalFunction(new CName('GlobalDo'), null), false, 'cpPlayerSystem is not a class here');
  const playerSystem = new (TTypedClass.of(Thing))(CNamePool.Add('cpPlayerSystem'));
  rtti.classes.set(new CName('cpPlayerSystem').hash, playerSystem);
  asked.length = 0;
  assert.equal(ExecuteGlobalFunction(new CName('GlobalDo'), null, 7), true);
  assert.deepEqual(asked.splice(0), [playerSystem]); assert.equal(executed.pop().argsCount, 1);
  assert.equal(ExecuteGlobalFunction('GlobalDo', null, [new CStackType(), new CStackType()]), true); assert.equal(executed.pop().argsCount, 2);
});

test('Scripting/Utils: reading parameters from a stack frame, and RED4EXT_MAKE_RED_NATIVE_CALL', () => {
  const context = new Thing();
  const ran = [];
  // opcode handlers of this test: each one "evaluates" a parameter
  const opcodes = require('../sdk/runtime/engine.js').RED4ext_ResolveAddress(AddressHashes.OpcodeHandlers);
  opcodes[0x01] = (aContext, aFrame, aResult, a4) => { ran.push([0x01, aContext, aFrame.currentParam, aFrame.useDirectData, a4]); aResult.value = 11; };
  opcodes[0x02] = (aContext, aFrame, aResult) => { ran.push([0x02, aFrame.currentParam, aFrame.useDirectData]); aResult.value = 'two'; };
  const direct = {the: 'object the parameter refers to'};
  opcodes[0x03] = (aContext, aFrame) => { ran.push([0x03, aFrame.useDirectData]); aFrame.data = direct; };
  opcodes[0x04] = (aContext, aFrame) => { ran.push([0x04, aFrame.useDirectData]); };
  opcodes[0xFE] = (aContext, aFrame, aResult) => { ran.push([0xFE]); aResult.value = 'unsigned opcode'; };
  assert.equal(OpcodeHandlers.Get(0x02), opcodes[0x02]);

  const frame = new CStackFrame(context, new Int8Array([0x01, 0x02, 0x03, 0x04, -2, 0x26, 0]));
  frame.data = {}; frame.dataType = {};
  const first = new Ref();
  GetParameter(frame, first);
  assert.equal(first.value, 11); assert.deepEqual(ran.splice(0), [[0x01, context, 1, false, null]]);
  assert.deepEqual([frame.currentParam, frame.code.value, frame.data, frame.dataType, frame.useDirectData], [1, 0x02, null, null, false], 'the frame moved on; data is reset before the opcode runs');
  const second = new Ref();
  GetParameter(frame, second, 'CString');
  assert.equal(second.value, 'two'); assert.deepEqual(ran.splice(0), [[0x02, 2, false]]);
  // a pointer parameter: the opcode leaves the address in frame.data and the instance receives it
  const third = new Ref('before');
  GetParameter(frame, third, 'IScriptable*');
  assert.deepEqual(ran.splice(0), [[0x03, true]], 'useDirectData is set while the opcode runs'); assert.equal(third.value, direct); assert.equal(frame.useDirectData, false);
  const fourth = new Ref('kept');
  GetParameter(frame, fourth, 'void *');
  assert.deepEqual(ran.splice(0), [[0x04, true]]); assert.equal(fourth.value, 'kept', 'no data: the instance keeps its value');
  // the opcode is a char: it is read as an unsigned byte
  const fifth = new Ref();
  GetParameter(frame, fifth);
  assert.deepEqual(ran.splice(0), [[0xFE]]); assert.equal(fifth.value, 'unsigned opcode'); assert.equal(frame.currentParam, 5);
  frame.currentParam = 255; frame.code = new Ptr(new Int8Array([0x04]), 0);
  GetParameter(frame, new Ref()); assert.equal(frame.currentParam, 0, 'uint8_t'); ran.length = 0;

  // Meta: the tuple of arguments of a function, and a pointer to each element
  const impl = (a, b) => a + ':' + b;
  const tuple = Meta.GetFunctionArgs(impl);
  assert.deepEqual(tuple, [undefined, undefined]); assert.throws(() => Meta.GetFunctionArgs(5), /expects a function/);
  const seen = [];
  const each = p => { seen.push(isSlot(p)); p.value = seen.length; };
  assert.equal(Meta.ForEach(each, tuple), each); assert.deepEqual(tuple, [1, 2]); assert.deepEqual(seen, [true, true]);
  assert.equal(Meta.ForEachImpl(tuple, p => { p.value *= 10; }, [1]).length, 1); assert.deepEqual(tuple, [1, 20]);

  // details::Call stores the result through `ret` when there is one
  const ret = new Ref();
  details.Call(impl, ret, ['x', 'y']); assert.equal(ret.value, 'x:y');
  assert.doesNotThrow(() => details.Call(impl, null, ['x', 'y']));
  details.Call(() => {}, ret, []); assert.equal(ret.value, 'x:y', 'a void function stores nothing');
  const target = new CString('old');
  details.Call(() => new CString('new'), target, []); assert.equal(target.c_str(), 'new', 'a result object is assigned through the pointer');

  // RED4EXT_MAKE_RED_NATIVE_CALL(retType, name, impl): the native entry point reads the parameters, skips the
  // ParamEnd opcode and calls the implementation
  const made = RED4EXT_MAKE_RED_NATIVE_CALL('CString', 'Describe', (aCount, aText) => aText + ' x' + aCount);
  assert.deepEqual(Object.keys(made), ['Describe', 'DescribeImpl']); assert.equal(made.Describe.name, 'Describe');
  assert.throws(() => RED4EXT_MAKE_RED_NATIVE_CALL('void', 'Bad'), /impl is the BadImpl function/);
  const callFrame = new CStackFrame(context, new Int8Array([0x01, 0x02, 0x26, 0x7F]));
  const result = new Ref();
  made.Describe(context, callFrame, result, 0n);
  assert.equal(result.value, 'two x11'); assert.deepEqual(ran.splice(0).map(r => r[0]), [0x01, 0x02]);
  assert.equal(callFrame.code.value, 0x7F, 'one step past the opcode that ends the parameters'); assert.equal(callFrame.currentParam, 2);
  const nothing = RED4EXT_MAKE_RED_NATIVE_CALL('void', 'Nothing', () => { ran.push('ran'); });
  const emptyFrame = new CStackFrame(context, new Int8Array([0x26, 0]));
  nothing.Nothing(context, emptyFrame, null, 0n);
  assert.deepEqual(ran.splice(0), ['ran']); assert.equal(emptyFrame.code.value, 0);
});
