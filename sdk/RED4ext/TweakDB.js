'use strict';
// Translated from RED4ext.SDK include/RED4ext/TweakDB.hpp + TweakDB-inl.hpp (src/TweakDB.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The game's TweakDB is reached through TweakDB::Get() (an engine function): without the engine there is no
// database to query. The struct itself is translated in full and works on a TweakDB that JS code constructs.
// The flat data buffer is raw memory in which FlatValue objects are constructed. Here it is a memory block
// (sdk/runtime/memory.js): the flat values are JS objects placed at byte offsets of the block, and the
// `uintptr_t` members that hold addresses (flatDataBuffer, flatDataBufferEnd, staticFlatDataBuffer) hold a
// BlockAddress (null for 0).
//   FlatValueImpl<T, N>                   -> TweakDB.FlatValueImpl.of(T, N)   (N: the type name, a string)
//   template<typename T> T* FlatValue::GetValue()  -> GetValueAs()             (the virtual GetValue() keeps its name)
//   template<typename T> T GetValue(TweakDBID)     -> GetValue(aDBID, T)
//   template<typename T> bool TryGetValue(TweakDBID, T& aValue) -> TryGetValue(aDBID, aValue): aValue is the object
//       to assign to, or a slot (Ref) for a scalar
//   UpdateRecord(TweakDBID) / UpdateRecord(gamedataTweakDBRecord*) and CreateRecord(TweakDBID, rtti::IType*) /
//       CreateRecord(TweakDBID, uint32_t) are told apart by the argument.
//   RED4EXT_TDB_FLAT_VALUE_GETTER(N) / RED4EXT_TDB_FLAT_VALUE_IMPL(N) declare GetValueOffset_array_N and
//       GetValueOffset_N for the thirteen flat types.
// ::GetAddressFromInstruction (declared in the global namespace by the -inl.hpp) reads the game image: it throws.
const L = require('../runtime/layout.js');
const B = require('../runtime/bytes.js');
const {u32, i32} = require('../runtime/ints.js');
const {MemoryBlock, BlockAddress, offsetIn, copyBlock, blockOf} = require('../runtime/memory.js');
const {deref} = require('../runtime/ref.js');
const V = require('../runtime/value.js');
const {RED4EXT_UNUSED_PARAMETER} = require('./Common.js');
const {CName} = require('./CName.js');
const {CString} = require('./CString.js');
const {DynArray} = require('./Containers/DynArray.js');
const {SortedUniqueArray} = require('./Containers/SortedArray.js');
const {Handle} = require('./Handle.js');
const {HashMap} = require('./HashMap.js');
const {Map} = require('./Map.js');
const {TweakDBID, gamedataLocKeyWrapper} = require('./NativeTypes.js');
const {CRTTISystem} = require('./RTTISystem.js');
require('./RTTITypes.js');
require('./Scripting/IScriptable.js');
const Generated = require('./Scripting/Natives/Generated/index.js');
for (const header of ['Color', 'EulerAngles', 'Quaternion', 'Vector2', 'Vector3']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>
require('./Scripting/Natives/gamedataTweakDBRecord.js');
const {CStackType} = require('./Scripting/Stack.js');
const {SharedSpinLock} = require('./SharedSpinLock.js');
const {Memory: {IAllocator, AllocationResult, GMPL_TDB_DataAllocator}} = require('./Memory/Allocators.js');
const {ResourceAsyncReference} = require('./ResourceReference.js');
const {AlignUp} = require('./Utils.js');
const {Quaternion} = require('./Scripting/Natives/Quaternion.js');
const {Vector2} = require('./Scripting/Natives/Vector2.js');
const {Vector3} = require('./Scripting/Natives/Vector3.js');

/** RED4EXT_INLINE uintptr_t GetAddressFromInstruction(uintptr_t aRVAAddress, int32_t aAddressOffset) */
function GetAddressFromInstruction(aRVAAddress, aAddressOffset) {
  // auto address = reinterpret_cast<uintptr_t>(GetModuleHandle(nullptr)) + aRVAAddress;
  throw new Error('GetAddressFromInstruction(0x' + Number(aRVAAddress).toString(16) + ', ' + aAddressOffset + '): a JS runtime has no game module image to read the instruction from');
}

// `reinterpret_cast<FlatValue*>(flatDataBuffer + offset)`: the flat value placed there (null when nothing was)
const flatAt = (aBuffer, aOffset) => {
  if (!aBuffer) return null;
  const value = aBuffer.add(aOffset).slot().value;
  return value === undefined ? null : value;
};
const lockShared = (aLock, aBody) => { aLock.lock_shared(); try { return aBody(); } finally { aLock.unlock_shared(); } }; // std::shared_lock<SharedSpinLock> _(lock);
const lockExclusive = (aLock, aBody) => { aLock.lock(); try { return aBody(); } finally { aLock.unlock(); } };            // std::lock_guard<SharedSpinLock> _(lock);

/** enum class GroupTag : int8_t */
const GroupTag = L.defineEnum('TweakDB::GroupTag', 'int8_t', {
  None: 0,
  Abstract: 1 << 0,
  NotQueryable: 1 << 1,
  CPO: 1 << 2,
  Debug: 1 << 3,
});

// RED4EXT_TDB_FLAT_VALUE_GETTER(N) for each of:
const FLAT_NAMES = ['TweakDBID', 'Quaternion', 'EulerAngles', 'Vector3', 'Vector2', 'Color', 'gamedataLocKeyWrapper', 'raRefCResource', 'CName', 'Bool',
  'String', 'Float', 'Int32'];
const flatVtable = {'~FlatValue': null};
for (const N of FLAT_NAMES) {
  flatVtable['GetValueOffset_array_' + N] = null; // virtual bool GetValueOffset_array_##N(TweakDBID* aFlat) const = 0;
  flatVtable['GetValueOffset_' + N] = null;       // virtual bool GetValueOffset_##N(TweakDBID* aFlat) const = 0;
}
Object.assign(flatVtable, {
  GetValue: null,    // virtual CStackType GetValue() = 0;
  GetTypeName: null, // virtual CName* GetTypeName(CName* aName) = 0;
  GetDataPtr: null,  // virtual void* GetDataPtr() = 0;
});

/** struct TweakDB::FlatValue */
class FlatValue {
  /** virtual ~FlatValue() = default; */
  destroy() {}

  /** template<typename T> T* GetValue() { return reinterpret_cast<T*>(GetValue().value); } */
  GetValueAs(T) { return this.GetValue().value; }

  /** int32_t ToTDBOffset() const; */
  ToTDBOffset() {
    // return static_cast<int32_t>((uintptr_t)this - TweakDB::Get()->flatDataBuffer);
    const buffer = TweakDB.Get().flatDataBuffer;
    const offset = buffer ? offsetIn(this, buffer.block) : null;
    if (offset === null) throw new TypeError('FlatValue::ToTDBOffset: this flat value does not live in the flat data buffer of TweakDB::Get()');
    return i32(offset - buffer.offset);
  }
}
L.struct(FlatValue, 'TweakDB::FlatValue', {vtable: flatVtable});

const flatImpls = new globalThis.Map(); // T -> Map(N -> FlatValueImpl<T, N>)

/** template<typename T, auto N> struct FlatValueImpl : FlatValue  --  FlatValueImpl.of(T, N) */
class FlatValueImpl extends FlatValue {
  /** explicit FlatValueImpl(T&& aData) : data(std::forward<T>(aData)) */
  constructor(aData) {
    super();
    if (!this.constructor.TypeName) throw new TypeError('FlatValueImpl is a class template: construct TweakDB.FlatValueImpl.of(T, N)');
    const data = V.moveFrom(aData); // std::forward<T>(aData)
    this.data = data !== null && typeof data === 'object' ? data : V.typeInfo(this.constructor.ValueType).construct(data); // 08 (aligned to T)
  }

  static of(T, N) {
    T = L.canon(T);
    N = N instanceof CName ? N : String(N);
    let byN = flatImpls.get(T);
    if (!byN) flatImpls.set(T, byN = new globalThis.Map());
    const key = N instanceof CName ? N.hash : N;
    if (!byN.has(key)) {
      const name = 'FlatValueImpl<' + (typeof T === 'function' ? L.nameOf(T) || T.name : T) + ', ' + (N instanceof CName ? '0x' + N.hash.toString(16) : JSON.stringify(N)) + '>';
      const cls = {[name]: class extends FlatValueImpl {}}[name];
      Object.defineProperties(cls, {ValueType: {value: T, enumerable: true}, TypeName: {value: new CName(N), enumerable: true},
        TemplateArgs: {value: Object.freeze([T])}});
      byN.set(key, cls);
    }
    return byN.get(key);
  }

  /** offsetof(FlatValueImpl, data) */
  static DataOffset() { return L.alignUp(8, L.alignOf(this.ValueType)); }

  /** CStackType GetValue() override */
  GetValue() { return new CStackType(CRTTISystem.Get().GetType(this.constructor.TypeName), V.memberPtr(this, 'data')); } // {CRTTISystem::Get()->GetType(N), &data}

  /** virtual CName* GetTypeName(CName* aName) override */
  GetTypeName(aName) {
    aName.assign(this.constructor.TypeName); // *aName = N;
    return aName;
  }

  /** virtual void* GetDataPtr() override */
  GetDataPtr() { return V.memberPtr(this, 'data'); } // &data
}
FlatValueImpl.ValueType = null;
FlatValueImpl.TypeName = null;
// RED4EXT_TDB_FLAT_VALUE_IMPL(N) for each flat type
for (const N of FLAT_NAMES) {
  for (const fn of ['GetValueOffset_array_' + N, 'GetValueOffset_' + N]) {
    /** bool GetValueOffset_[array_]##N(TweakDBID* aFlat) const override */
    FlatValueImpl.prototype[fn] = function (aFlat) {
      aFlat.SetTDBOffset(this.ToTDBOffset() + this.constructor.DataOffset()); // ToTDBOffset() + offsetof(FlatValueImpl, data)
      return true;
    };
  }
}
L.struct(FlatValueImpl, 'TweakDB::FlatValueImpl', {template: ['T'], base: 'FlatValue', fields: {data: 'T'}});
// using QuaternionFlatValue = FlatValueImpl<Quaternion, CName("Quaternion")>;
const QuaternionFlatValue = FlatValueImpl.of('Quaternion', 'Quaternion');
L.alias('TweakDB::QuaternionFlatValue', 'TweakDB::FlatValueImpl<Quaternion>');
L.RED4EXT_ASSERT_OFFSET('TweakDB::QuaternionFlatValue', 'data', 0x10);
L.RED4EXT_ASSERT_SIZE('TweakDB::QuaternionFlatValue', 0x20);

// RED4EXT_TDB_FLAT_CASE(N, T): the cases of AllocateFlatValue
const FLAT_CASES = [
  ['TweakDBID', 'TweakDBID'], ['Quaternion', 'Quaternion'], ['EulerAngles', 'EulerAngles'], ['Vector3', 'Vector3'], ['Vector2', 'Vector2'],
  ['Color', 'Color'], ['gamedataLocKeyWrapper', 'gamedataLocKeyWrapper'], ['raRef:CResource', 'ResourceAsyncReference<CResource>'], ['CName', 'CName'],
  ['Bool', 'bool'], ['String', 'CString'], ['Float', 'float'], ['Int32', 'int32_t'],
];

let fakeAllocator = null;       // static FakeAllocator fakeAllocator;   (TweakDB::UpdateRecord)
let lastFlatDataBuffer = null;  // static void* lastFlatDataBuffer = nullptr;   (TweakDB::UpsizeFlatDataBuffer)

class TweakDB {
  /** static constexpr uint32_t MaxFlatDataBufferSize = 0x00FFFFFF; */
  static MaxFlatDataBufferSize = 0x00FFFFFF;

  // Upstream declares no constructor: `TweakDB fakeTweakDB;` default-initialises the members (the scalars are
  // left uninitialised in C++; here they start at zero).
  constructor() {
    this.staticFlatDataBuffer = null;                                              // 00 - same as flatDataBuffer, used for direct access
    this.unk08 = 0n;                                                               // 08
    this.unkF0 = null;                                                             // 10  (the upstream name and comment say F0)
    this.unkF8 = null;                                                             // 18  (the upstream name and comment say F8)
    this.mutex00 = new SharedSpinLock();                                           // 20 - used with flats, flatDataBuffer* and defaultValues
    this.mutex01 = new SharedSpinLock();                                           // 21 - used with recordsByID, recordsByType, queries and groups
    this.unk28 = null;                                                             // 28 - class - 344 bytes - has DynArray<GroupTagCName> and DynArray<TagVal-1byte>
    this.unk30 = null;                                                             // 30 - class - 248 bytes
    this.unk38 = false;                                                            // 38
    this.flats = new (SortedUniqueArray.of('TweakDBID'))();                        // 40
    this.recordsByID = new (HashMap.of('TweakDBID', 'Handle<IScriptable>'))();     // 58
    this.recordsByType = new (HashMap.of('rtti::IType*', 'DynArray<Handle<IScriptable>>'))(); // 88
    this.queries = new (Map.of('TweakDBID', 'DynArray<TweakDBID>'))();             // B8
    this.groups = new (Map.of('TweakDBID', 'TweakDB::GroupTag'))();                // E0
    this.defaultValues = new (HashMap.of('CName', 'TweakDB::FlatValue*'))();       // 108
    this.unk138 = new (DynArray.of('CString'))();                                  // 138 - empty - maybe not CString
    this.flatDataBuffer = null;                                                    // 148
    this.flatDataBufferCapacity = 0;                                               // 150
    this.flatDataBufferEnd = null;                                                 // 158
    this.unk160 = 0;                                                               // 160
    this.unk164 = 0;                                                               // 164
  }

  /** (implicit) ~TweakDB(): the members are destroyed in reverse order of declaration */
  destroy() {
    this.unk138.destroy();
    this.defaultValues.destroy();
    this.groups.keys.destroy(); this.groups.values.destroy();
    this.queries.keys.destroy(); this.queries.values.destroy();
    this.recordsByType.destroy();
    this.recordsByID.destroy();
    this.flats.destroy();
  }

  /** template<typename T> T GetValue(TweakDBID aDBID) */
  GetValue(aDBID, T) {
    const value = V.pointerTo(V.typeInfo(T).construct()); // T value{};
    this.TryGetValue(aDBID, value);
    return deref(value);
  }

  /** template<typename T> bool TryGetValue(TweakDBID aDBID, T& aValue) */
  TryGetValue(aDBID, aValue) {
    return lockShared(this.mutex00, () => {
      const flatValue = this.GetFlatValue(aDBID);
      if (flatValue === null) return false;

      V.assign(aValue, flatValue.GetValueAs()); // aValue = *flatValue->GetValue<T>();
      return true;
    });
  }

  /** Handle<IScriptable> GetRecord(TweakDBID aDBID); */
  GetRecord(aDBID) {
    const record = new Handle();
    this.TryGetRecord(aDBID, record);
    return record;
  }

  /** bool TryGetRecord(TweakDBID aDBID, Handle<IScriptable>& aRecord); */
  TryGetRecord(aDBID, aRecord) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockShared(this.mutex01, () => {
      const record = this.recordsByID.Get(aDBID);
      if (record === null) return false;

      aRecord.assign(record.value); // aRecord = *record;
      return true;
    });
  }

  /** DynArray<Handle<IScriptable>> GetRecordsByType(rtti::IType* aType); */
  GetRecordsByType(aType) {
    const records = new (DynArray.of('Handle<IScriptable>'))();
    this.TryGetRecordsByType(aType, records);
    return records;
  }

  /** bool TryGetRecordsByType(rtti::IType* aType, DynArray<Handle<IScriptable>>& aRecordsArray); */
  TryGetRecordsByType(aType, aRecordsArray) {
    return lockShared(this.mutex01, () => {
      const records = this.recordsByType.Get(aType);
      if (records === null) return false;

      aRecordsArray.assign(records.value); // aRecordsArray = *records;
      return true;
    });
  }

  /** bool AddQuery(TweakDBID aDBID, const DynArray<TweakDBID>& aArray); */
  AddQuery(aDBID, aArray) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockExclusive(this.mutex01, () => this.queries.Insert(aDBID, aArray).second);
  }

  /** bool ReplaceQuery(TweakDBID aDBID, const DynArray<TweakDBID>& aArray); */
  ReplaceQuery(aDBID, aArray) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockExclusive(this.mutex01, () => this.queries.InsertOrAssign(aDBID, aArray).second);
  }

  /** DynArray<TweakDBID> Query(TweakDBID aDBID); */
  Query(aDBID) {
    const array = new (DynArray.of('TweakDBID'))();
    this.TryQuery(aDBID, array);
    return array;
  }

  /** bool TryQuery(TweakDBID aDBID, DynArray<TweakDBID>& aArray); */
  TryQuery(aDBID, aArray) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockShared(this.mutex01, () => {
      const recordArray = this.queries.Get(aDBID);
      if (recordArray === null) return false;

      aArray.assign(recordArray.value); // aArray = *recordArray;
      return true;
    });
  }

  /** bool HasQuery(TweakDBID aDBID); */
  HasQuery(aDBID) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockShared(this.mutex01, () => {
      const queriesArray = this.queries.Get(aDBID);
      return queriesArray !== null;
    });
  }

  /** bool AddGroupTag(TweakDBID aDBID, GroupTag aGroup); */
  AddGroupTag(aDBID, aGroup) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockExclusive(this.mutex01, () => this.groups.Insert(aDBID, aGroup).second);
  }

  /** bool ReplaceGroupTag(TweakDBID aDBID, GroupTag aGroup); */
  ReplaceGroupTag(aDBID, aGroup) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockExclusive(this.mutex01, () => this.groups.InsertOrAssign(aDBID, aGroup).second);
  }

  /** bool HasGroupTag(TweakDBID aDBID); */
  HasGroupTag(aDBID) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return false;

    return lockShared(this.mutex01, () => {
      const group = this.groups.Get(aDBID);
      return group !== null;
    });
  }

  /**
   * bool UpdateRecord(TweakDBID aDBID);
   * bool UpdateRecord(gamedataTweakDBRecord* aRecord);
   */
  UpdateRecord(aRecord) {
    // a TweakDBID, or what converts to one (a name, a number); anything else is the record
    if (aRecord instanceof TweakDBID || aRecord === null || typeof aRecord !== 'object') {
      const aDBID = new TweakDBID(aRecord === null ? undefined : aRecord);
      const pRecordHandle = this.recordsByID.Get(aDBID);
      if (pRecordHandle === null) return false;

      return this.UpdateRecord(pRecordHandle.value.GetPtr()); // reinterpret_cast<gamedataTweakDBRecord*>(pRecordHandle->GetPtr())
    }

    const CreateTDBRecord = UniversalRelocFunc(AddressHashes.TweakDB_CreateRecord); // void (*)(TweakDB*, uint32_t aBaseMurmur3, TweakDBID aDBID)

    const fakeTweakDB = new TweakDB();
    try {
      if (!fakeAllocator) fakeAllocator = new FakeAllocator();
      fakeTweakDB.recordsByID.moveAssign(new (HashMap.of('TweakDBID', 'Handle<IScriptable>'))(fakeAllocator));          // fakeTweakDB.recordsByID = {&fakeAllocator};
      fakeTweakDB.recordsByType.moveAssign(new (HashMap.of('rtti::IType*', 'DynArray<Handle<IScriptable>>'))(fakeAllocator)); // fakeTweakDB.recordsByType = {&fakeAllocator};

      CreateTDBRecord(fakeTweakDB, aRecord.GetTweakBaseHash(), aRecord.recordID);
      let updated = false;
      if (fakeTweakDB.recordsByID.size !== 0) {
        const newRecord = fakeTweakDB.recordsByType.Get(aRecord.GetNativeType()).value.Begin().value.instance;
        aRecord.GetNativeType().Assign(aRecord, newRecord);
        updated = true;
      }

      return updated;
    } finally {
      fakeTweakDB.destroy(); // the local leaves its scope
    }
  }

  /**
   * bool CreateRecord(TweakDBID aDBID, rtti::IType* aType);
   * bool CreateRecord(TweakDBID aDBID, uint32_t aTweakBaseHash);
   */
  CreateRecord(aDBID, aType) {
    aDBID = new TweakDBID(aDBID);
    if (typeof aType !== 'number' && typeof aType !== 'bigint') {
      const record = new Handle();
      try {
        const found = lockShared(this.mutex01, () => {
          const records = this.recordsByType.Get(aType);
          if (records === null || records.value.IsEmpty()) return false;

          record.assign(records.value.get(0)); // record = (*records)[0];
          return true;
        });
        if (!found) return false;

        const tweakRecord = record.GetPtr(); // reinterpret_cast<gamedataTweakDBRecord*>(record.GetPtr())
        return this.CreateRecord(aDBID, tweakRecord.GetTweakBaseHash());
      } finally {
        record.destroy(); // the local leaves its scope
      }
    }
    const aTweakBaseHash = u32(aType);
    const CreateTDBRecord = UniversalRelocFunc(AddressHashes.TweakDB_CreateRecord); // void (*)(TweakDB*, uint32_t aBaseMurmur3, TweakDBID aDBID)

    if (!aDBID.IsValid()) return false;

    const existing = this.GetRecord(aDBID);
    const exists = existing.toBool();
    existing.destroy(); // the temporary of `if (GetRecord(aDBID))`
    if (exists) return false; // Already exists

    CreateTDBRecord(this, aTweakBaseHash, aDBID);
    return true; // Assume all went well
  }

  /** bool RemoveRecord(TweakDBID aDBID); */
  RemoveRecord(aDBID) {
    aDBID = new TweakDBID(aDBID);
    const record = this.GetRecord(aDBID);
    try {
      if (!record.toBool()) return false;

      return lockExclusive(this.mutex01, () => {
        if (this.recordsByID.Remove(aDBID)) {
          const records = this.recordsByType.Get(record.ptr().GetNativeType());
          return records.value.Remove(record);
        }

        return false;
      });
    } finally {
      record.destroy(); // the local leaves its scope
    }
  }

  /** bool AddFlat(TweakDBID aDBID); */
  AddFlat(aDBID) {
    return lockExclusive(this.mutex00, () => this.flats.Insert(new TweakDBID(aDBID)).second);
  }

  /** bool AddFlats(const SortedUniqueArray<TweakDBID>& aDBIDs); */
  AddFlats(aDBIDs) {
    return lockExclusive(this.mutex00, () => this.flats.Insert(aDBIDs) > 0);
  }

  /** bool RemoveFlat(TweakDBID aDBID); */
  RemoveFlat(aDBID) {
    return lockExclusive(this.mutex00, () => this.flats.Remove(new TweakDBID(aDBID)));
  }

  /** FlatValue* GetFlatValue(TweakDBID aDBID); */
  GetFlatValue(aDBID) {
    aDBID = new TweakDBID(aDBID);
    if (!aDBID.IsValid()) return null;

    return lockShared(this.mutex00, () => {
      if (!aDBID.HasTDBOffset()) {
        const it = this.flats.Find(aDBID);
        return it.eq(this.flats.end()) ? null : flatAt(this.flatDataBuffer, it.value.ToTDBOffset()); // reinterpret_cast<FlatValue*>(flatDataBuffer + it->ToTDBOffset())
      }

      return flatAt(this.flatDataBuffer, aDBID.ToTDBOffset()); // reinterpret_cast<FlatValue*>(flatDataBuffer + aDBID.ToTDBOffset())
    });
  }

  /** int32_t CreateFlatValue(const CStackType& aStackType); */
  CreateFlatValue(aStackType) {
    return lockExclusive(this.mutex00, () => {
      this.UpsizeFlatDataBuffer(TweakDB.MaxFlatDataBufferSize);

      const flatAlignment = Math.max(aStackType.type.GetAlignment(), 8);
      const flatValueSize = AlignUp(8 + aStackType.type.GetSize(), flatAlignment);

      const flatAddressAligned = this.flatDataBufferEnd.alignUp(flatAlignment);
      const newFlatDataBufferEnd = flatAddressAligned.add(flatValueSize);

      if (newFlatDataBufferEnd.gt(this.flatDataBuffer.add(this.flatDataBufferCapacity)) || !this.AllocateFlatValue(flatAddressAligned.slot(), aStackType)) {
        return -1;
      }

      this.flatDataBufferEnd = newFlatDataBufferEnd;
      return flatAddressAligned.slot().value.ToTDBOffset(); // reinterpret_cast<FlatValue*>(flatAddressAligned)->ToTDBOffset()
    });
  }

  /** const FlatValue* GetDefaultFlatValue(CName aTypeName); */
  GetDefaultFlatValue(aTypeName) {
    return lockShared(this.mutex00, () => {
      const flatValue = this.defaultValues.Get(new CName(aTypeName));
      return flatValue ? flatValue.value : null;
    });
  }

  /** void UpsizeFlatDataBufferToMax(); */
  UpsizeFlatDataBufferToMax() {
    lockExclusive(this.mutex00, () => this.UpsizeFlatDataBuffer(TweakDB.MaxFlatDataBufferSize));
  }

  /** static TweakDB* Get(); */
  static Get() {
    const func = UniversalRelocFunc(AddressHashes.TweakDB_Get); // TweakDB* (*)()
    return func();
  }

  // ---- private in C++ -------------------------------------------------------------------------------------------
  /** void SetFlatDataBuffer(void* aBuffer, uint32_t aSize, uint32_t aCapacity); */
  SetFlatDataBuffer(aBuffer, aSize, aCapacity) {
    const oldFlatDataBuffer = this.flatDataBuffer;
    this.flatDataBuffer = new BlockAddress(blockOf(aBuffer)); // reinterpret_cast<uintptr_t>(aBuffer)
    this.flatDataBufferEnd = this.flatDataBuffer.add(aSize);
    this.flatDataBufferCapacity = Math.max(u32(aCapacity), TweakDB.MaxFlatDataBufferSize);
    this.staticFlatDataBuffer = this.flatDataBuffer;

    this.defaultValues.ForEach((aKey, defaultFlatValue, aSlot) => {
      // int32_t offset = static_cast<int32_t>(reinterpret_cast<uintptr_t>(defaultFlatValue) - oldFlatDataBuffer);
      const offset = oldFlatDataBuffer ? offsetIn(defaultFlatValue, oldFlatDataBuffer.block) : null;
      if (offset === null) return; // not a value of the old buffer: nothing to rebase (upstream would compute a wild pointer)
      aSlot.value = flatAt(this.flatDataBuffer, i32(offset - oldFlatDataBuffer.offset)); // reinterpret_cast<FlatValue*>(flatDataBuffer + offset)
    });
  }

  /** bool AllocateFlatValue(void* aBuffer, const CStackType& aStackType); */
  AllocateFlatValue(aBuffer, aStackType) {
    const typeName = aStackType.type.GetName();
    for (const [N, T] of FLAT_CASES) {
      // case CName(N):
      if (typeName.eq(new CName(N))) {
        V.construct(aBuffer, FlatValueImpl.of(T, N), deref(B.typed(aStackType.value, T))); // new (aBuffer) FlatValueImpl<T, CName(N)>(std::forward<T>(*reinterpret_cast<T*>(aStackType.value)));
        return true;
      }
      // case CName("array:" N):
      if (typeName.eq(new CName('array:' + N))) {
        const Array_t = 'DynArray<' + T + '>';
        V.construct(aBuffer, FlatValueImpl.of(Array_t, 'array:' + N), deref(aStackType.value)); // new (aBuffer) FlatValueImpl<Array_t, CName("array:" N)>(std::forward<Array_t>(...));
        return true;
      }
    }

    return false;
  }

  /** void UpsizeFlatDataBuffer(uint32_t aCapacity); */
  UpsizeFlatDataBuffer(aCapacity) {
    if (this.flatDataBufferCapacity >= aCapacity || aCapacity > TweakDB.MaxFlatDataBufferSize) return;

    const allocator = new GMPL_TDB_DataAllocator();
    const result = allocator.AllocAligned(aCapacity, 8);
    if (result.memory === null) return;

    const currentSize = this.flatDataBuffer ? u32(this.flatDataBufferEnd.sub(this.flatDataBuffer)) : 0; // static_cast<uint32_t>(flatDataBufferEnd - flatDataBuffer)
    const oldFlatDataBuffer = this.flatDataBuffer ? this.flatDataBuffer.block : null;                 // reinterpret_cast<void*>(flatDataBuffer)
    copyBlock(result.memory, oldFlatDataBuffer, currentSize);                                         // memcpy(result.memory, oldFlatDataBuffer, currentSize);
    this.SetFlatDataBuffer(result.memory, currentSize, u32(result.size));

    if (lastFlatDataBuffer !== null) allocator.Free(lastFlatDataBuffer);
    lastFlatDataBuffer = oldFlatDataBuffer;
  }
}
TweakDB.GroupTag = GroupTag;
TweakDB.FlatValue = FlatValue;
TweakDB.FlatValueImpl = FlatValueImpl;
TweakDB.QuaternionFlatValue = QuaternionFlatValue;
L.struct(TweakDB, 'TweakDB', {fields: {
  staticFlatDataBuffer: ['uintptr_t', 0x00],
  unk08: ['uint64_t', 0x08],
  unkF0: ['void*', 0x10],
  unkF8: ['void*', 0x18],
  mutex00: ['SharedSpinLock', 0x20],
  mutex01: ['SharedSpinLock', 0x21],
  unk28: ['void*', 0x28],
  unk30: ['void*', 0x30],
  unk38: ['bool', 0x38],
  flats: ['SortedUniqueArray<TweakDBID>', 0x40],
  recordsByID: ['HashMap<TweakDBID, Handle<IScriptable>>', 0x58],
  recordsByType: ['HashMap<rtti::IType*, DynArray<Handle<IScriptable>>>', 0x88],
  queries: ['Map<TweakDBID, DynArray<TweakDBID>>', 0xB8],
  groups: ['Map<TweakDBID, GroupTag>', 0xE0],
  defaultValues: ['HashMap<CName, FlatValue*>', 0x108],
  unk138: ['DynArray<CString>', 0x138],
  flatDataBuffer: ['uintptr_t', 0x148],
  flatDataBufferCapacity: ['uint32_t', 0x150],
  flatDataBufferEnd: ['uintptr_t', 0x158],
  unk160: ['uint8_t', 0x160],
  unk164: ['uint32_t', 0x164],
}});
L.RED4EXT_ASSERT_OFFSET(TweakDB, 'mutex00', 0x20);
L.RED4EXT_ASSERT_OFFSET(TweakDB, 'flats', 0x40);
L.RED4EXT_ASSERT_OFFSET(TweakDB, 'flatDataBuffer', 0x148);
L.RED4EXT_ASSERT_OFFSET(TweakDB, 'unk160', 0x160);
L.RED4EXT_ASSERT_SIZE(TweakDB, 0x168);

/** struct FakeAllocator : Memory::IAllocator  (local to TweakDB::UpdateRecord upstream) */
class FakeAllocator extends IAllocator {
  Alloc(aSize) {
    if (typeof aSize === 'function' || typeof aSize === 'string') return super.Alloc(aSize);
    return this.AllocAligned(aSize, 8);
  }

  AllocAligned(aSize, aAlignment) {
    const result = new AllocationResult();
    result.memory = new MemoryBlock(Number(aSize), aAlignment, this); // _aligned_malloc(aSize, aAlignment)
    result.size = BigInt(aSize);
    return result;
  }

  Realloc(aAllocation, aSize) {
    RED4EXT_UNUSED_PARAMETER(aAllocation);
    RED4EXT_UNUSED_PARAMETER(aSize);
    return new AllocationResult(); // {}
  }

  ReallocAligned(aAllocation, aSize, aAlignment) {
    RED4EXT_UNUSED_PARAMETER(aAllocation);
    RED4EXT_UNUSED_PARAMETER(aSize);
    RED4EXT_UNUSED_PARAMETER(aAlignment);
    return new AllocationResult(); // {}
  }

  Free(aAllocation) {
    if (!(aAllocation instanceof AllocationResult)) return super.Free(aAllocation);
    const block = blockOf(aAllocation.memory); // _aligned_free(aAllocation.memory)
    if (block) block.freed = true;
  }

  sub_28(aMemory) { RED4EXT_UNUSED_PARAMETER(aMemory); }

  GetHandle() { return 0; }
}

// `$global` holds what the header declares in the global namespace (outside RED4ext).
module.exports = {TweakDB, $global: {GetAddressFromInstruction}};

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('./Relocation.js');
