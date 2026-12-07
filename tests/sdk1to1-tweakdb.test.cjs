'use strict';
// 1:1 translation of RED4ext.SDK (sdk/RED4ext): TweakDB (flat values in the flat data buffer, records, queries) and
// Views/BufferView over real bytes. TweakDB::Get() is an engine function: the test puts a TweakDB built here behind it.
const {test} = require('node:test');
const path = require('node:path');

test("TweakDB flats, records and buffer views", () => {
  const assert = require('node:assert');

  const repo = path.join(__dirname, '..');
  const S = p => require(path.join(repo, 'sdk/RED4ext', p));
  const L = require(path.join(repo, 'sdk/runtime/layout.js'));
  const B = require(path.join(repo, 'sdk/runtime/bytes.js'));
  const engine = require(path.join(repo, 'sdk/runtime/engine.js'));
  const {Ref} = require(path.join(repo, 'sdk/runtime/ref.js'));
  const {RelocationError} = S('Relocation.js');
  const {TweakDB, $global: {GetAddressFromInstruction}} = S('TweakDB.js');
  const {TweakDBID} = S('NativeTypes.js');
  const {CName} = S('CName.js');
  const {CNamePool} = S('CNamePool.js');
  const {CStackType} = S('Scripting/Stack.js');
  const {Quaternion} = S('Scripting/Natives/Quaternion.js');
  const {DynArray} = S('Containers/DynArray.js');
  const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
  const {rtti: {IType}} = S('RTTI/IType.js');
  const {CEnum, TTypedClass} = S('RTTITypes.js');
  const {BufferView} = S('Views/BufferView.js');
  const {Detail: {BufferIterator}} = S('Detail/Views/BufferIterator.js');

  assert.throws(() => TweakDB.Get(), RelocationError);
  assert.throws(() => GetAddressFromInstruction(0x1000, 3), /no game module image/);
  assert.strictEqual(L.sizeOf('TweakDB'), 0x168);
  assert.strictEqual(TweakDB.GroupTag.Debug, 8);

  const tdb = new TweakDB();
  const id = new TweakDBID('Items.money');
  assert.ok(tdb.AddFlat(id)); assert.ok(!tdb.AddFlat(id), 'unique'); assert.strictEqual(tdb.flats.size, 1);
  assert.ok(tdb.AddGroupTag(id, TweakDB.GroupTag.CPO)); assert.ok(tdb.HasGroupTag(id)); assert.ok(!tdb.AddGroupTag(id, 1)); assert.ok(!tdb.HasGroupTag('Items.none'));
  const arr = new (DynArray.of('TweakDBID'))(); arr.PushBack(new TweakDBID('a')); arr.PushBack(new TweakDBID('b'));
  assert.ok(tdb.AddQuery('Query.x', arr)); assert.ok(tdb.HasQuery('Query.x')); assert.strictEqual(tdb.Query('Query.x').Size(), 2); assert.strictEqual(tdb.Query('Query.none').Size(), 0);
  assert.ok(!tdb.AddQuery(new TweakDBID(), arr), 'invalid id');
  assert.strictEqual(tdb.GetFlatValue(id), null, 'no buffer yet');
  assert.ok(!tdb.GetRecord(id).toBool());

  // flat values need TweakDB::Get() for ToTDBOffset: without it CreateFlatValue stops there
  const qtype = new (TTypedClass.of(Quaternion))(CNamePool.Add('Quaternion')); qtype.alignment = 0x10;
  assert.throws(() => tdb.CreateFlatValue(new CStackType(qtype, new Quaternion(0, 0, 0, 1))), RelocationError);
  // with the database registered as the engine's
  engine.implement(AddressHashes.TweakDB_Get, () => tdb, 'TweakDB_Get', 'test');
  const before = tdb.flatDataBufferEnd;
  const off = tdb.CreateFlatValue(new CStackType(qtype, new Quaternion(1, 2, 3, 4)));
  assert.ok(off >= 0 && off % 16 === 0);
  assert.strictEqual(tdb.flatDataBufferCapacity, TweakDB.MaxFlatDataBufferSize);
  assert.strictEqual(tdb.flatDataBufferEnd.sub(tdb.flatDataBuffer), off + 0x20);
  const flatId = new TweakDBID('Items.rot'); flatId.SetTDBOffset(off);
  assert.ok(tdb.AddFlat(flatId));
  const fv = tdb.GetFlatValue(new TweakDBID('Items.rot'));
  assert.ok(fv instanceof TweakDB.QuaternionFlatValue); assert.strictEqual(fv.data.k, 3); assert.strictEqual(fv.ToTDBOffset(), off);
  assert.strictEqual(tdb.GetFlatValue(flatId), fv);
  const probe = new TweakDBID('x'); assert.ok(fv.GetValueOffset_Quaternion(probe)); assert.strictEqual(probe.ToTDBOffset(), off + 0x10);
  const nm = new CName(); assert.strictEqual(fv.GetTypeName(nm), nm); assert.ok(nm.eq('Quaternion'));
  assert.strictEqual(fv.GetDataPtr(), fv.data);
  assert.throws(() => fv.GetValue(), RelocationError, 'needs CRTTISystem');
  const i32type = new CEnum(CNamePool.Add('Int32'), 4);
  const off2 = tdb.CreateFlatValue(new CStackType(i32type, new Ref(1234)));
  assert.ok(off2 > off); const idInt = new TweakDBID('Items.count'); idInt.SetTDBOffset(off2);
  assert.strictEqual(tdb.GetFlatValue(idInt).data, 1234); assert.strictEqual(tdb.GetFlatValue(idInt).GetDataPtr().value, 1234);
  assert.strictEqual(tdb.CreateFlatValue(new CStackType(new CEnum(CNamePool.Add('Unknown'), 4), new Ref(1))), -1);
  tdb.destroy();

  // BufferView over real bytes
  class Inner { constructor() { L.zeroInit(this, Inner); } }
  L.struct(Inner, 'test::InnerNode', {pack: 1, fields: {a: 'uint32_t', b: 'uint8_t'}});
  const bytes = new Uint8Array(21);
  const view = new (BufferView.of(Inner))(bytes, 21, 7);
  assert.strictEqual(view.Size(), 3); assert.ok(!view.IsEmpty());
  view.At(1).a = 0xAABBCCDD; view.At(2).b = 9;
  assert.strictEqual(bytes[7], 0xDD); assert.strictEqual(bytes[18], 9); assert.strictEqual(view.Back().b, 9); assert.strictEqual(view.get(1).a, 0xAABBCCDD);
  const it = view.Begin(); assert.ok(it instanceof BufferIterator); it.inc(); assert.strictEqual(it.value.a, 0xAABBCCDD); assert.strictEqual(it.sub(view.Begin()), 7);
  assert.ok(view.Begin().eq(view.End()), 'upstream quirk'); assert.throws(() => it.add(1), /does not compile upstream/);
  assert.strictEqual(new (BufferView.of('uint16_t'))(bytes, 4).Size(), 2);
  const da = new (DynArray.of('uint8_t'))(S('Memory/Allocators.js').Memory.EngineAllocator.Get()); for (let i = 0; i < 14; i++) da.PushBack(i);
  assert.ok(da.Data() instanceof Uint8Array);
  const v2 = new (BufferView.of(Inner))(da.Data(), da.Size(), 7); assert.strictEqual(v2.At(1).a, 0x0A090807); assert.strictEqual(v2.At(1).b, 11);
});
