'use strict';
// 1:1 translation of RED4ext.SDK (sdk/RED4ext): RTTITypes (CClass, TTypedClass, CEnum, CBitfield, the array, handle
// and curve types), RTTI/IType, Scripting/CProperty, Scripting/IScriptable, ISerializable, Handle, NativeTypes
// (TweakDBID, ItemID, Variant, CurveData, ...), ResourcePath and NodeRef. Known answers come from the C++ definitions.
const {test} = require('node:test');
const path = require('node:path');

test("RTTI types, properties, handles, native value types", () => {
  const assert = require('node:assert');

  const repo = path.join(__dirname, '..');
  const S = p => require(path.join(repo, 'sdk/RED4ext', p));
  const L = require(path.join(repo, 'sdk/runtime/layout.js'));
  const B = require(path.join(repo, 'sdk/runtime/bytes.js'));
  const {Ref, Ptr} = require(path.join(repo, 'sdk/runtime/ref.js'));
  const {MemoryBlock} = require(path.join(repo, 'sdk/runtime/memory.js'));
  const {RelocationError} = S('Relocation.js');

  const {CClass, TTypedClass, CEnum, CBitfield, CRTTIArrayType, BoolType, CFundamentalRTTITypeBool} = S('RTTITypes.js');
  const {rtti: {IType}} = S('RTTI/IType.js');
  const {rtti: {ERTTIType}} = S('RTTI/ERTTIType.js');
  const {CName} = S('CName.js');
  const {CNamePool} = S('CNamePool.js');
  const {CProperty} = S('Scripting/CProperty.js');
  const {IScriptable} = S('Scripting/IScriptable.js');
  const {ISerializable, RED4EXT_IMPL_NATIVE_TYPE} = S('ISerializable.js');
  const {Handle, MakeHandle} = S('Handle.js');
  const {Vector4} = S('Scripting/Natives/Vector4.js');
  const {Vector3} = S('Scripting/Natives/Vector3.js');
  const {Quaternion} = S('Scripting/Natives/Quaternion.js');
  const NT = S('NativeTypes.js');
  const {ResourcePath} = S('ResourcePath.js');
  const {NodeRef} = S('NodeRef.js');

  // --- TTypedClass
  class MyData { constructor() { this.a = 0; this.b = 0n; this.pos = new Vector4(); } }
  L.struct(MyData, 'test::MyData', {fields: {a: 'uint32_t', b: 'uint64_t', pos: 'Vector4'}});
  const MyClass = TTypedClass.of(MyData);
  assert.strictEqual(MyClass, TTypedClass.of(MyData));
  assert.strictEqual(new MyClass('unregistered').GetName().ToString(), '');
  const cls = new MyClass(CNamePool.Add('testMyData'));
  assert.ok(cls instanceof CClass && cls instanceof IType);
  assert.strictEqual(cls.GetSize(), 0x20);
  assert.strictEqual(cls.GetAlignment(), 4);
  assert.strictEqual(cls.GetType(), ERTTIType.Class);
  assert.strictEqual(cls.flags.isNative, 1); assert.strictEqual(cls.flags.isAbstract, 0);
  assert.strictEqual(cls.GetName().ToString(), 'testMyData');
  assert.strictEqual(cls.GetComputedName().ToString(), 'script_ref:testMyData');
  assert.strictEqual(cls.GetTypeName().c_str(), 'RT_Class');
  assert.ok(cls.IsA(cls)); const child = new MyClass('child'); child.parent = cls; assert.ok(child.IsA(cls) && !cls.IsA(child));
  assert.strictEqual(L.sizeOf(MyClass), 0x2D0);
  const slot = new Ref();
  cls.ConstructCls(slot);
  assert.ok(slot.value instanceof MyData);
  slot.value.a = 7; slot.value.pos.X = 2;
  const slot2 = new Ref(); cls.Construct(slot2);
  cls.Assign(slot2, slot);
  assert.strictEqual(slot2.value.a, 7); assert.strictEqual(slot2.value.pos.X, 2); assert.notStrictEqual(slot2.value.pos, slot.value.pos);
  const mem = cls.AllocMemory();
  assert.ok(mem instanceof MemoryBlock && mem.size === 0x20);
  cls.ConstructCls(mem); assert.ok(mem.value instanceof MyData);
  // bytes
  const raw = new Uint8Array(0x20);
  cls.ConstructCls(B.ptr(raw, 'uint8_t'));
  cls.Assign(B.ptr(raw, 'uint8_t'), slot);
  assert.strictEqual(new DataView(raw.buffer).getUint32(0, true), 7);
  assert.strictEqual(new DataView(raw.buffer).getFloat32(0x10, true), 2);
  assert.throws(() => cls.IsEqual(slot, slot2), RelocationError);
  assert.throws(() => cls.CreateInstance(), RelocationError);
  assert.throws(() => new TTypedClass('x'), /class template/);
  assert.throws(() => TTypedClass.of('int'), /struct or class/);
  assert.strictEqual(new CClass.Flags({isAbstract: true, b10: 5}).b10, 5);
  assert.throws(() => new CClass.Flags({nope: 1}), /no member nope/);
  assert.ok(new BoolType() instanceof IType); assert.strictEqual(CFundamentalRTTITypeBool, IType);
  assert.throws(() => new CRTTIArrayType().GetInnerType(), /engine virtual/);

  // functions on the class
  const fakeFn = {flags: {isStatic: 0}, shortName: new CName('Foo')};
  const fakeStatic = {flags: {isStatic: 1}, shortName: new CName('Bar')};
  cls.RegisterFunction(fakeFn); cls.RegisterFunction(fakeStatic);
  assert.strictEqual(cls.funcs.Size(), 1); assert.strictEqual(cls.staticFuncs.Size(), 1);
  assert.strictEqual(cls.GetFunction(new CName('Foo')), fakeFn); assert.strictEqual(child.GetFunction('Bar'), fakeStatic); assert.strictEqual(cls.GetFunction('Nope'), null);

  // --- CEnum / CBitfield
  const en = new CEnum('testEnum', 2);
  assert.strictEqual(en.GetSize(), 2); assert.strictEqual(en.GetType(), ERTTIType.Enum);
  const e1 = new Ref(0x12345), e2 = new Ref(0);
  en.Assign(e2, e1); assert.strictEqual(e2.value, 0x2345); assert.ok(en.IsEqual(e1, e2)); e2.value = 1; assert.ok(!en.IsEqual(e1, e2));
  const bf = new CBitfield('testBits', 8);
  const b1 = new Ref(-1n), b2 = new Ref(0n); bf.Assign(b2, b1); assert.strictEqual(b2.value, 0xFFFFFFFFFFFFFFFFn); assert.strictEqual(bf.bitNames.length, 64);
  assert.throws(() => en.ToString(e1, null), RelocationError);
  assert.throws(() => en.Assign({}, e1), /slot/);

  // --- CProperty
  const prop = CProperty.Create(en, 'm_kind', cls, 0, null, {isPublic: true});
  assert.ok(prop instanceof CProperty); assert.strictEqual(prop.name.ToString(), 'kind'); assert.ok(prop.group.IsNone()); assert.strictEqual(prop.flags.isPublic, 1);
  const inst = new MyData();
  const propA = new CProperty(new CEnum('u32', 4), 'a', cls, 0), propPos = new CProperty(new (TTypedClass.of(Vector4))(CNamePool.Add('Vector4')), 'pos', cls, 0x10);
  propA.SetValue(inst, 99); assert.strictEqual(inst.a, 99); assert.strictEqual(propA.GetValue(inst), 99); assert.ok(propA.IsEqual(inst, 99)); assert.ok(!propA.IsEqual(inst, 98));
  propPos.SetValue(inst, new Vector4(1, 2, 3, 4)); assert.strictEqual(inst.pos.Z, 3);
  const got = propPos.GetValue(inst); assert.ok(got instanceof Vector4 && got !== inst.pos && got.W === 4);
  assert.strictEqual(propPos.GetValuePtr(inst).value, inst.pos);
  assert.throws(() => new CProperty(en, 'x', cls, 4).GetValuePtr(inst), /Nothing is declared 4/);

  // --- ISerializable / IScriptable / Handle
  class MyScriptable extends IScriptable { static NAME = 'testMyScriptable'; }
  RED4EXT_IMPL_NATIVE_TYPE(MyScriptable);
  L.struct(MyScriptable, 'test::MyScriptable', {base: 'IScriptable'});
  const o1 = new MyScriptable(), o2 = new MyScriptable();
  assert.strictEqual(o2.unk28 - o1.unk28, 1n);
  assert.throws(() => o1.GetNativeType(), RelocationError);
  assert.throws(() => new ISerializable().GetNativeType(), /engine virtual/);
  o1.nativeType = cls; assert.strictEqual(o1.GetType(), cls); assert.strictEqual(o1.sub_B8().c_str(), 'testMyData'); assert.strictEqual(o1.sub_A8(), cls);
  assert.strictEqual(o1.CanBeDestructed(), true); assert.strictEqual(o1.sub_70(), true);
  const h = o1.toHandle(); assert.ok(h instanceof Handle && h.instance === o1 && h.GetUseCount() === 1 && o1.ref.instance === o1);
  const hh = o1.toHandle(); assert.strictEqual(h.GetUseCount(), 2); hh.destroy(); assert.strictEqual(h.GetUseCount(), 1);
  h.destroy(); assert.strictEqual(o1.valueHolder, null);
  assert.throws(() => MakeHandle(MyScriptable), /not new-compatible/);
  MyScriptable.AllocatorType = S('Memory/Allocators.js').Memory.ScriptAllocator;
  const mh = MakeHandle(MyScriptable); assert.ok(mh.instance instanceof MyScriptable); mh.destroy();

  // --- Variant
  const {Variant, TweakDBID, ItemID, CurveData, gamedataLocKeyWrapper} = NT;
  const v4type = new (TTypedClass.of(Vector4))('Vector4'); v4type.alignment = 4;
  assert.ok(Variant.CanBeInlined(v4type));
  const v = new Variant(v4type, new Vector4(1, 2, 3, 4));
  assert.ok(v.IsInlined() && !v.IsEmpty()); assert.strictEqual(v.GetType(), v4type);
  assert.strictEqual(new DataView(v.inlined.buffer).getFloat32(8, true), 3);
  const out = new Vector4(); assert.ok(v.Extract(out)); assert.strictEqual(out.W, 4);
  const big = new Variant(cls, slot); assert.ok(!big.IsInlined()); assert.ok(big.instance instanceof MemoryBlock); assert.strictEqual(big.GetDataPtr().value.a, 7);
  const moved = Variant.movedFrom(big); assert.ok(big.IsEmpty() && big.instance === null && moved.instance.value.a === 7);
  const copy = new Variant(moved); assert.strictEqual(copy.GetDataPtr().value.a, 7); assert.notStrictEqual(copy.GetDataPtr(), moved.GetDataPtr());
  moved.Free(); assert.ok(moved.IsEmpty()); copy.destroy(); v.destroy();
  assert.ok(new Variant().IsEmpty()); assert.ok(!new Variant().Extract(out));
  assert.ok(Variant.GetTypeName('int32_t').eq('Int32')); assert.ok(Variant.GetTypeName(Vector4).eq('Vector4')); assert.ok(Variant.GetTypeName(S('CString.js').CString).eq('String'));
  assert.throws(() => Variant.GetTypeName('char'), /unsupported/);
  assert.throws(() => Variant.fromValue(new Vector4()), RelocationError);
  assert.strictEqual(L.sizeOf('Variant'), 0x18); assert.strictEqual(L.offsetOf(Variant, 'inlined'), 8); assert.strictEqual(L.offsetOf(Variant, 'instance'), 8);

  // --- TweakDBID
  const t = new TweakDBID('Items.money');
  assert.strictEqual(t.name.length, 11); assert.ok(t.IsValid() && !t.HasTDBOffset());
  assert.strictEqual(t.value, BigInt(t.name.hash) | (11n << 32n));
  t.SetTDBOffset(0x123456); assert.strictEqual(t.ToTDBOffset(), 0x123456); assert.strictEqual(t.name.tdbOffsetBE[0], 0x12); assert.strictEqual(Number(t.value >> 40n), 0x563412);
  const base = new TweakDBID('Items.'), full = base.add('money');
  assert.ok(full.eq(new TweakDBID('Items.money'))); assert.ok(new TweakDBID(base, 'money').eq(full)); assert.ok(TweakDBID.fromView('Items.money').eq(full));
  assert.ok(new TweakDBID(full.value).eq(full)); assert.ok(new TweakDBID(full.name.hash, 11).eq(full)); assert.ok(!base.eq(full) && base.ne(full));
  assert.ok(new TweakDBID(1, 1).lt(new TweakDBID(2, 1)) && new TweakDBID(2, 2).gt(new TweakDBID(2, 1)));
  assert.strictEqual(new TweakDBID('abc', 2).name.length, 2);
  assert.strictEqual(L.sizeOf('TweakDBID'), 8); assert.strictEqual(L.offsetOf(TweakDBID, 'name'), 0); assert.strictEqual(L.sizeOf('ItemID'), 0x10);
  const item = new ItemID({rngSeed: 5}); item.tdbid.assign('Items.money'); assert.ok(item.IsValid() && item.toBool()); assert.ok(!new ItemID().IsValid());
  assert.strictEqual(new gamedataLocKeyWrapper('x').primaryKey, S('Hashing/FNV1a.js').FNV1a64('x'));

  // --- hashes
  assert.strictEqual(new ResourcePath('base\\gameplay\\Foo.ENT').hash, new ResourcePath('"base/gameplay//foo.ent"').hash);
  assert.strictEqual(new ResourcePath('').hash, 0n); assert.ok(new ResourcePath().IsEmpty());
  assert.strictEqual(ResourcePath.HashSanitized('a/b'), S('Hashing/FNV1a.js').FNV1a64('a\\b'));
  assert.strictEqual(NodeRef.Hash('$/a/#b'), NodeRef.Hash('$/a/b')); assert.strictEqual(NodeRef.Hash('$/a;x/b'), NodeRef.Hash('$/a/b')); assert.strictEqual(NodeRef.Hash(''), 0n);
  assert.strictEqual(new NodeRef('$').hash, NodeRef.GlobalRoot);

  // --- vectors
  const q = new Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2); // 90 degrees about Z
  const r = q.mul(new Vector4(1, 0, 0, 0));
  assert.ok(Math.abs(r.X) < 1e-6 && Math.abs(r.Y - 1) < 1e-6);
  assert.ok(new Vector4(1, 0, 0, 0).mul(q).eq(r));
  assert.strictEqual(new Vector3(0.1, 0.2, 0.3).X, Math.fround(0.1));
  assert.strictEqual(new Vector4(3, 4, 0, 0).Magnitude(), 5); assert.strictEqual(new Vector4(new Vector3(1, 2, 3)).W, 1);
  assert.ok(new Vector3(1, 0, 0).Cross(new Vector3(0, 1, 0)).eq(new Vector3(0, 0, 1)));

  // --- CurveData
  const Curve = CurveData.of('Vector4');
  const c = new Curve();
  assert.strictEqual(c.GetSize(), 0); assert.strictEqual(c.GetPoint(0).point, Infinity);
  c.Resize(2);
  assert.strictEqual(c.GetSize(), 2); assert.strictEqual(c.GetCurve().valuesOffset, 0x18); assert.strictEqual(c.buffer.size, 0x18 + 0x20);
  c.SetPoint(0, 0.5, new Vector4(1, 1, 1, 1)); c.SetPoint(1, new (NT.CurvePoint.of('Vector4'))(1.5, new Vector4(2, 2, 2, 2)));
  c.Resize(4);
  assert.strictEqual(c.GetSize(), 4); assert.strictEqual(c.get(1).point, 1.5); assert.strictEqual(c.get(1).value.X, 2); assert.strictEqual(c.get(3).value.X, 0); assert.strictEqual(c.get(2).point, 0);
  c.Resize(1); assert.strictEqual(c.GetSize(), 1); assert.strictEqual(c.get(0).value.Y, 1); assert.strictEqual(c.get(0).point, 0.5);
  const cf = new (CurveData.of('float'))(); cf.Resize(3); cf.SetPoint(2, 9, 7.5); assert.strictEqual(cf.get(2).value, 7.5); assert.strictEqual(cf.GetCurve().valuesOffset, 0x1C);
  c.buffer.destroy(); assert.strictEqual(c.buffer.data, null);
});
