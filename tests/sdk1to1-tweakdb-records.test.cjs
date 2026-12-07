'use strict';
// TweakDB.hpp + TweakDB-inl.hpp: the record, query, group and default-value side of TweakDB, and the typed access
// to flat values (tests/sdk1to1-tweakdb.test.cjs covers the flat data buffer). The database of the game is an
// object the game owns: here one is built by the test and put behind TweakDB::Get().
const test = require('node:test');
const assert = require('node:assert/strict');

const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const engine = require('../sdk/runtime/engine.js');
const {Ref} = require('../sdk/runtime/ref.js');
const {copyBlock} = require('../sdk/runtime/memory.js');
const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
const {RelocationError} = S('Relocation.js');
const {TweakDB} = S('TweakDB.js');
const {TweakDBID} = S('NativeTypes.js');
const {CName} = S('CName.js');
const {CNamePool} = S('CNamePool.js');
const {CString} = S('CString.js');
const {DynArray} = S('Containers/DynArray.js');
const {SortedUniqueArray} = S('Containers/SortedArray.js');
const {Handle} = S('Handle.js');
const {CStackType} = S('Scripting/Stack.js');
const {CEnum, TTypedClass} = S('RTTITypes.js');
const {Quaternion} = S('Scripting/Natives/Quaternion.js');
const {game: {data: {TweakDBRecord}}} = S('Scripting/Natives/gamedataTweakDBRecord.js');
const {Memory: {IAllocator, AllocationResult, GMPL_TDB_DataAllocator, EngineAllocator}} = S('Memory/Allocators.js');

const NOTE = 'tests/sdk1to1-tweakdb-records.test.cjs';

// a record class of this test: its type object copies records field by field, as the RTTI class of the game does
class ItemRecord extends TweakDBRecord {
  constructor(aName, aPrice = 0) { super(); this.recordID = new TweakDBID(aName === undefined ? 0n : aName); this.price = aPrice; }
  GetNativeType() { return itemType; }
  GetTweakBaseHash() { return 0x1234ABCD; }
}
L.struct(ItemRecord, 'T1to1::ItemRecord', {base: 'game::data::TweakDBRecord', fields: {price: 'uint32_t'}});
const itemType = new (TTypedClass.of(ItemRecord))(CNamePool.Add('gamedataItem_Record'));
const otherType = new (TTypedClass.of(ItemRecord))(CNamePool.Add('gamedataOther_Record'));

function database() {
  const tdb = new TweakDB();
  // the game creates the database with its own allocators; a default-constructed TweakDB has none in its hash maps
  for (const map of [tdb.recordsByID, tdb.recordsByType, tdb.defaultValues]) map.allocator = EngineAllocator.Get();
  const add = (aName, aPrice) => { // what the game does when it creates a record
    const record = new ItemRecord(aName, aPrice);
    const handle = new Handle(record);
    tdb.recordsByID.Insert(record.recordID, handle);
    let list = tdb.recordsByType.Get(itemType);
    if (list === null) list = tdb.recordsByType.Insert(itemType, new (DynArray.of('Handle<IScriptable>'))()).first;
    list.value.PushBack(handle);
    handle.destroy();
    return record;
  };
  return {tdb, add};
}

test('TweakDB records: lookup by id and by type, creation, update, removal', () => {
  const {tdb, add} = database();
  const sword = add('Items.Sword', 100), shield = add('Items.Shield', 50);
  assert.equal(tdb.recordsByID.size, 2);

  // GetRecord / TryGetRecord: a new handle to the record
  const got = tdb.GetRecord(new TweakDBID('Items.Sword'));
  assert.ok(got instanceof Handle); assert.equal(got.instance, sword); assert.equal(got.GetUseCount(), 3, 'the two maps and this handle');
  got.destroy();
  assert.equal(tdb.GetRecord('Items.Shield').instance, shield, 'a name converts to a TweakDBID');
  assert.equal(tdb.GetRecord('Items.Missing').instance, null);
  const into = new Handle();
  assert.equal(tdb.TryGetRecord(new TweakDBID(), into), false, 'an invalid id is not looked up'); assert.equal(tdb.TryGetRecord('Items.Missing', into), false);
  assert.equal(tdb.TryGetRecord('Items.Sword', into), true); assert.equal(into.instance, sword);
  assert.equal(tdb.mutex01.state, 0, 'the lock is released');
  // GetRecordsByType / TryGetRecordsByType: a copy of the array of handles
  const byType = tdb.GetRecordsByType(itemType);
  assert.equal(byType.Size(), 2); assert.deepEqual([byType.get(0).instance, byType.get(1).instance], [sword, shield]);
  assert.notEqual(byType.get(0), tdb.recordsByType.Get(itemType).value.get(0), 'the handles are copies'); assert.equal(sword.ref.refCount.strongRefs, 4);
  assert.equal(tdb.GetRecordsByType(otherType).Size(), 0);
  const array = new (DynArray.of('Handle<IScriptable>'))();
  assert.equal(tdb.TryGetRecordsByType(otherType, array), false); assert.equal(tdb.TryGetRecordsByType(itemType, array), true); assert.equal(array.Size(), 2);

  // CreateRecord(id, hash): the game creates it; the SDK only refuses invalid and existing ids
  const idNew = new TweakDBID('Items.Axe');
  assert.throws(() => tdb.CreateRecord(idNew, 0x55), e => e instanceof RelocationError && e.message.includes('TweakDB_CreateRecord'));
  const created = [];
  let produce = (aDb, aHash, aId) => {
    const record = new ItemRecord(); record.recordID = new TweakDBID(aId); record.price = 999;
    const handle = new Handle(record);
    aDb.recordsByID.Insert(record.recordID, handle);
    aDb.recordsByType.Insert(itemType, new (DynArray.of('Handle<IScriptable>'))()).first.value.PushBack(handle);
    handle.destroy();
  };
  engine.implement(AddressHashes.TweakDB_CreateRecord, (aDb, aHash, aId) => { created.push([aDb, aHash, aId.value]); if (produce) produce(aDb, aHash, aId); }, 'TweakDB_CreateRecord', NOTE);
  assert.equal(tdb.CreateRecord(new TweakDBID(), 0x55), false); assert.equal(tdb.CreateRecord('Items.Sword', 0x55), false, 'already exists');
  assert.deepEqual(created, []);
  produce = null;
  assert.equal(tdb.CreateRecord(idNew, 2 ** 32 + 0x55), true, 'assumed to have worked');
  assert.deepEqual(created.splice(0), [[tdb, 0x55, idNew.value]]);
  // CreateRecord(id, type): the base hash of the first record of that type
  assert.equal(tdb.CreateRecord('Items.Mace', otherType), false, 'no record of that type to take the base from'); assert.deepEqual(created, []);
  const refsBefore = sword.ref.refCount.strongRefs;
  assert.equal(tdb.CreateRecord('Items.Mace', itemType), true);
  assert.deepEqual(created.splice(0), [[tdb, 0x1234ABCD, new TweakDBID('Items.Mace').value]]);
  assert.equal(sword.ref.refCount.strongRefs, refsBefore, 'the handle taken for the base hash is released');

  // UpdateRecord: the game rebuilds the record in a scratch database; its values are assigned to the live record
  assert.equal(tdb.UpdateRecord(new TweakDBID('Items.Missing')), false);
  let scratch = null;
  produce = (aDb, aHash, aId) => {
    scratch = aDb;
    const record = new ItemRecord(); record.recordID = new TweakDBID(aId); record.price = 999;
    const handle = new Handle(record);
    aDb.recordsByID.Insert(record.recordID, handle);
    aDb.recordsByType.Insert(itemType, new (DynArray.of('Handle<IScriptable>'))()).first.value.PushBack(handle);
    handle.destroy();
  };
  assert.equal(tdb.UpdateRecord(new TweakDBID('Items.Sword')), true);
  assert.equal(sword.price, 999, 'the fresh values are assigned to the record'); assert.equal(sword.recordID.value, new TweakDBID('Items.Sword').value);
  assert.notEqual(scratch, tdb); assert.ok(scratch instanceof TweakDB);
  assert.deepEqual(created.splice(0), [[scratch, 0x1234ABCD, new TweakDBID('Items.Sword').value]]);
  // the scratch database allocates from its own allocator, which is malloc and free and nothing else
  const fakeAllocator = scratch.recordsByID.allocator;
  assert.ok(fakeAllocator instanceof IAllocator); assert.equal(scratch.recordsByType.allocator, fakeAllocator);
  const allocation = fakeAllocator.Alloc(24);
  assert.deepEqual([allocation.size, allocation.memory.size, allocation.memory.alignment], [24n, 24, 8]);
  assert.equal(fakeAllocator.AllocAligned(40, 16).memory.alignment, 16);
  assert.deepEqual([fakeAllocator.Realloc(allocation, 48).memory, fakeAllocator.ReallocAligned(allocation, 48, 8).memory, fakeAllocator.sub_28(null), fakeAllocator.GetHandle()], [null, null, undefined, 0]);
  fakeAllocator.Free(allocation); assert.equal(allocation.memory.freed, true);
  // UpdateRecord(record) directly; a string is a TweakDBID; nothing produced means nothing updated
  shield.price = 1;
  assert.equal(tdb.UpdateRecord(shield), true); assert.equal(shield.price, 999);
  sword.price = 5; assert.equal(tdb.UpdateRecord('Items.Sword'), true); assert.equal(sword.price, 999);
  produce = null; created.length = 0; sword.price = 7;
  assert.equal(tdb.UpdateRecord(sword), false); assert.equal(sword.price, 7); assert.equal(created.length, 1);

  // RemoveRecord: out of both maps
  assert.equal(tdb.RemoveRecord('Items.Missing'), false); assert.equal(tdb.RemoveRecord(new TweakDBID()), false);
  assert.equal(tdb.RemoveRecord('Items.Shield'), true);
  assert.equal(tdb.GetRecord('Items.Shield').instance, null); assert.equal(tdb.GetRecordsByType(itemType).Size(), 1); assert.equal(tdb.recordsByID.size, 1);
  assert.equal(tdb.RemoveRecord('Items.Shield'), false);
  assert.equal(tdb.mutex01.state, 0);
});

test('TweakDB queries, group tags and flats', () => {
  const {tdb} = database();
  const list = (...names) => { const a = new (DynArray.of('TweakDBID'))(); for (const n of names) a.PushBack(new TweakDBID(n)); return a; };
  const none = new TweakDBID();
  // queries: Insert keeps the first array, InsertOrAssign replaces it; the second of the pair says whether it inserted
  assert.equal(tdb.AddQuery('Query.Weapons', list('a', 'b')), true); assert.equal(tdb.AddQuery('Query.Weapons', list('c')), false);
  assert.equal(tdb.Query('Query.Weapons').Size(), 2);
  assert.equal(tdb.ReplaceQuery('Query.Weapons', list('c', 'd', 'e')), false, 'assigned, not inserted'); assert.equal(tdb.Query('Query.Weapons').Size(), 3);
  assert.equal(tdb.ReplaceQuery('Query.Armor', list('x')), true); assert.equal(tdb.HasQuery('Query.Armor'), true); assert.equal(tdb.HasQuery('Query.None'), false);
  assert.deepEqual([tdb.AddQuery(none, list()), tdb.ReplaceQuery(none, list()), tdb.HasQuery(none)], [false, false, false]);
  const out = list('stale');
  assert.equal(tdb.TryQuery(none, out), false); assert.equal(tdb.TryQuery('Query.None', out), false); assert.equal(out.Size(), 1, 'untouched when not found');
  assert.equal(tdb.TryQuery('Query.Weapons', out), true);
  assert.deepEqual([...out].map(id => id.value), ['c', 'd', 'e'].map(n => new TweakDBID(n).value));
  out.PushBack(new TweakDBID('f')); assert.equal(tdb.Query('Query.Weapons').Size(), 3, 'the result is a copy');
  // group tags
  const {GroupTag} = TweakDB;
  assert.deepEqual({...GroupTag}, {None: 0, Abstract: 1, NotQueryable: 2, CPO: 4, Debug: 8});
  assert.equal(tdb.AddGroupTag('Group.A', GroupTag.Abstract), true); assert.equal(tdb.AddGroupTag('Group.A', GroupTag.Debug), false);
  assert.equal(tdb.groups.Get(new TweakDBID('Group.A')).value, GroupTag.Abstract);
  assert.equal(tdb.ReplaceGroupTag('Group.A', GroupTag.Debug), false); assert.equal(tdb.groups.Get(new TweakDBID('Group.A')).value, GroupTag.Debug);
  assert.equal(tdb.ReplaceGroupTag('Group.B', GroupTag.CPO), true); assert.equal(tdb.HasGroupTag('Group.B'), true);
  assert.deepEqual([tdb.AddGroupTag(none, 1), tdb.ReplaceGroupTag(none, 1), tdb.HasGroupTag(none), tdb.HasGroupTag('Group.None')], [false, false, false, false]);
  // flats: a sorted set of ids
  assert.equal(tdb.AddFlat('Flat.b'), true); assert.equal(tdb.AddFlat('Flat.b'), false);
  const more = new (SortedUniqueArray.of('TweakDBID'))(); for (const n of ['Flat.a', 'Flat.b', 'Flat.c']) more.Insert(new TweakDBID(n));
  assert.equal(tdb.AddFlats(more), true, 'two of the three were new'); assert.equal(tdb.flats.size, 3);
  assert.equal(tdb.AddFlats(more), false, 'nothing new');
  const sorted = [...tdb.flats].map(id => id.value);
  assert.deepEqual(sorted, [...sorted].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  assert.equal(tdb.RemoveFlat('Flat.a'), true); assert.equal(tdb.RemoveFlat('Flat.a'), false); assert.equal(tdb.flats.size, 2);
  assert.deepEqual([tdb.mutex00.state, tdb.mutex01.state], [0, 0]);
  tdb.destroy();
});

test('TweakDB flat values by type, default values, and moving the flat data buffer', () => {
  const {tdb} = database();
  engine.implement(AddressHashes.TweakDB_Get, () => tdb, 'TweakDB_Get', NOTE);
  assert.equal(TweakDB.Get(), tdb);
  const rttiTypes = new Map();
  engine.implement(AddressHashes.CRTTISystem_Get, () => ({GetType: aName => rttiTypes.get(new CName(aName).hash) || null}), 'CRTTISystem_Get', NOTE);
  const int32 = new CEnum(CNamePool.Add('Int32'), 4), float = new CEnum(CNamePool.Add('Float'), 4), bool = new CEnum(CNamePool.Add('Bool'), 1);
  const string = new (TTypedClass.of(CString))(CNamePool.Add('String')), quaternion = new (TTypedClass.of(Quaternion))(CNamePool.Add('Quaternion'));
  const name = new (TTypedClass.of(CName))(CNamePool.Add('CName')), tweakId = new (TTypedClass.of(TweakDBID))(CNamePool.Add('TweakDBID'));
  const intArray = new CEnum(CNamePool.Add('array:Int32'), 0x10);
  quaternion.alignment = 0x10;
  for (const t of [int32, float, bool, string, quaternion, name, tweakId, intArray]) rttiTypes.set(t.GetName().hash, t);

  // CreateFlatValue: one FlatValueImpl<T, N> per type name, placed in the flat data buffer
  const flat = (aType, aValue, aId) => { const offset = tdb.CreateFlatValue(new CStackType(aType, aValue)); assert.ok(offset >= 0, aId); const id = new TweakDBID(aId); id.SetTDBOffset(offset); tdb.AddFlat(id); return id; };
  const idInt = flat(int32, new Ref(-7), 'Flat.int'), idFloat = flat(float, new Ref(1.1), 'Flat.float'), idBool = flat(bool, new Ref(true), 'Flat.bool');
  const idString = flat(string, new CString('text'), 'Flat.string'), idQuat = flat(quaternion, new Quaternion(1, 2, 3, 4), 'Flat.quat');
  const idName = flat(name, new CName('SomeName'), 'Flat.name'), idId = flat(tweakId, new TweakDBID('Items.Ref'), 'Flat.id');
  const numbers = new (DynArray.of('int32_t'))(); numbers.PushBack(4); numbers.PushBack(5);
  const idArray = flat(intArray, numbers, 'Flat.ints');
  assert.equal(tdb.flatDataBufferCapacity, TweakDB.MaxFlatDataBufferSize);
  // GetFlatValue: by an id that carries the offset, or by name through the sorted list of flats
  const flatInt = tdb.GetFlatValue(idInt);
  assert.equal(flatInt.constructor, TweakDB.FlatValueImpl.of('int32_t', 'Int32')); assert.equal(flatInt.data, -7);
  assert.equal(tdb.GetFlatValue(new TweakDBID('Flat.int')), flatInt, 'found in `flats`, which holds the offset');
  assert.equal(tdb.GetFlatValue(new TweakDBID('Flat.none')), null); assert.equal(tdb.GetFlatValue(new TweakDBID()), null);
  // the virtual GetValue(): the type from the RTTI system and a pointer to the data
  const stackType = flatInt.GetValue();
  assert.ok(stackType instanceof CStackType); assert.equal(stackType.type, int32); assert.equal(stackType.value.value, -7);
  stackType.value.value = 9; assert.equal(flatInt.data, 9, 'the pointer writes the flat');
  assert.equal(tdb.GetFlatValue(idQuat).GetValue().value, tdb.GetFlatValue(idQuat).data, 'a struct value is its own address');
  // every GetValueOffset_* writes the offset of the data into the id it is given
  for (const N of ['TweakDBID', 'Quaternion', 'EulerAngles', 'Vector3', 'Vector2', 'Color', 'gamedataLocKeyWrapper', 'raRefCResource', 'CName', 'Bool', 'String', 'Float', 'Int32']) {
    for (const fn of ['GetValueOffset_' + N, 'GetValueOffset_array_' + N]) {
      const probe = new TweakDBID('probe');
      assert.equal(flatInt[fn](probe), true, fn); assert.equal(probe.ToTDBOffset(), idInt.ToTDBOffset() + 8, fn + ': the data follows the vtable pointer');
    }
  }
  const quatProbe = new TweakDBID('probe'); tdb.GetFlatValue(idQuat).GetValueOffset_Quaternion(quatProbe);
  assert.equal(quatProbe.ToTDBOffset(), idQuat.ToTDBOffset() + 0x10, 'aligned data');

  // GetValue<T>(id) / TryGetValue(id, value): a copy of the data
  assert.equal(tdb.GetValue(idInt, 'int32_t'), 9); assert.equal(tdb.GetValue(idFloat, 'float'), Math.fround(1.1)); assert.equal(tdb.GetValue(idBool, 'bool'), true);
  const text = tdb.GetValue(idString, CString);
  assert.ok(text instanceof CString); assert.equal(text.c_str(), 'text'); assert.notEqual(text, tdb.GetFlatValue(idString).data);
  const q = tdb.GetValue(idQuat, Quaternion); assert.deepEqual([q.i, q.j, q.k, q.r], [1, 2, 3, 4]);
  assert.equal(tdb.GetValue(idName, CName).hash, new CName('SomeName').hash); assert.equal(tdb.GetValue(idId, TweakDBID).value, new TweakDBID('Items.Ref').value);
  const ints = tdb.GetValue(idArray, 'DynArray<int32_t>'); assert.deepEqual([...ints], [4, 5]);
  assert.equal(tdb.GetValue(new TweakDBID('Flat.none'), 'int32_t'), 0, 'T value{} when the flat does not exist');
  const slot = new Ref(123);
  assert.equal(tdb.TryGetValue(new TweakDBID('Flat.none'), slot), false); assert.equal(slot.value, 123);
  assert.equal(tdb.TryGetValue(idInt, slot), true); assert.equal(slot.value, 9);
  assert.deepEqual([tdb.mutex00.state, tdb.mutex01.state], [0, 0]);
  // a type TweakDB has no flat for
  assert.equal(tdb.CreateFlatValue(new CStackType(new CEnum(CNamePool.Add('Uint64'), 8), new Ref(1n))), -1);

  // default values: one flat per type name
  assert.equal(tdb.GetDefaultFlatValue(new CName('Int32')), null);
  tdb.defaultValues.Insert(new CName('Int32'), flatInt);
  assert.equal(tdb.GetDefaultFlatValue(new CName('Int32')), flatInt); assert.equal(tdb.GetDefaultFlatValue('Int32'), flatInt);

  // the buffer is already at its maximum: another upsize does nothing
  const buffer = tdb.flatDataBuffer, end = tdb.flatDataBufferEnd;
  tdb.UpsizeFlatDataBufferToMax(); tdb.UpsizeFlatDataBuffer(TweakDB.MaxFlatDataBufferSize + 1);
  assert.equal(tdb.flatDataBuffer, buffer); assert.equal(tdb.flatDataBufferEnd, end);
  // SetFlatDataBuffer: the default values are rebased into the new buffer
  const used = Number(end.sub(buffer));
  const moved = new GMPL_TDB_DataAllocator().AllocAligned(used + 64, 8);
  assert.ok(moved instanceof AllocationResult);
  copyBlock(moved.memory, buffer.block, used); // what UpsizeFlatDataBuffer does before it switches
  tdb.SetFlatDataBuffer(moved.memory, used, 16);
  assert.equal(tdb.flatDataBuffer.block, moved.memory); assert.equal(tdb.staticFlatDataBuffer, tdb.flatDataBuffer);
  assert.equal(Number(tdb.flatDataBufferEnd.sub(tdb.flatDataBuffer)), used); assert.equal(tdb.flatDataBufferCapacity, TweakDB.MaxFlatDataBufferSize, 'never below the maximum');
  const rebased = tdb.GetDefaultFlatValue('Int32');
  assert.equal(rebased, tdb.GetFlatValue(idInt), 'the default value is the flat at the same offset of the new buffer'); assert.equal(rebased.data, 9); assert.equal(rebased.ToTDBOffset(), idInt.ToTDBOffset());
  // a fresh database grows its buffer once, to the maximum
  const fresh = new TweakDB();
  assert.equal(fresh.flatDataBuffer, null);
  fresh.UpsizeFlatDataBufferToMax();
  assert.equal(fresh.flatDataBufferCapacity, TweakDB.MaxFlatDataBufferSize); assert.equal(Number(fresh.flatDataBufferEnd.sub(fresh.flatDataBuffer)), 0); assert.equal(fresh.mutex00.state, 0);
});
