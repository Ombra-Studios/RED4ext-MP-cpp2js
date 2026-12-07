'use strict';
// Translated from RED4ext.SDK include/RED4ext/NativeTypes.hpp + NativeTypes-inl.hpp (src/NativeTypes.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// TweakDBID
//   union { uint64_t value; struct { hash, length, tdbOffsetBE[3] } name; }  -> `value` is the storage (a BigInt);
//       `name` is a live view of the same 8 bytes (name.hash, name.length, name.tdbOffsetBE[0..2]).
//   TweakDBID(const char* aName, size_t aLength = 0)  -> new TweakDBID('Items.Foo'[, aLength])
//   TweakDBID(const std::string_view aName)           -> TweakDBID.fromView(aName)   (JS has one string type)
//   TweakDBID(const TweakDBID& aBase, std::string_view aName) -> new TweakDBID(aBase, aName)
//   operator uint64_t -> toUint64()   operator=(std::string_view) -> assign(aName)   operator+ -> add(aName)
//   operator< / > / == / != -> lt / gt / eq / ne
// Variant
//   `type` carries the inline flag in its lowest bit upstream; here a tagged pointer object holds both
//       (sdk/runtime/ref.js). `instance` shares its storage with `inlined`, as in the union.
//   Variant(const T& acValue)  -> Variant.fromValue(acValue[, T])     Set<T>(v) -> Set(v[, T])     Get<T>() -> Get(T)
//   GetTypeName<T>()           -> Variant.GetTypeName(T): T is a C++ type spelling ('int32_t') or a translated class.
//       A JS number does not say whether it is an int32_t or a float, so T must be given for scalars.
//   std::optional<T>           -> the value, or null for std::nullopt
//   copy / move constructors -> new Variant(aOther) or clone() / Variant.movedFrom(aOther); operator= -> assign / moveAssign
// CurveData<T> / CurveBuffer<T> / CurvePoint<T> / ScriptRef<T> / BitSetDynamicBase<T> -> X.of(T)
//   The curve lives in the raw bytes of `buffer`: CurveBuffer is read through sdk/runtime/bytes.js.
//   CurveData::operator[] -> get(aIndex);  SetPoint(aIndex, acPoint) and SetPoint(aIndex, aPoint, acValue) by arity.
// template<typename T, uint32_t MAX_LEN> using NativeArray = std::array<T, MAX_LEN>;
//   -> NativeArray(T, MAX_LEN) creates the value-initialised array (a typed array for scalar T).
const L = require('../runtime/layout.js');
const B = require('../runtime/bytes.js');
const {u8, u32, u64, i32, utf8} = require('../runtime/ints.js');
const {copyBytes, fillBytes, storePointer, loadPointer} = require('../runtime/memory.js');
const {Ref, tagPointer, pointerBits, untagPointer} = require('../runtime/ref.js');
const V = require('../runtime/value.js');
const {cstr} = require('../runtime/cstr.js');
const {RawBuffer} = require('./Buffer.js');
const {CName} = require('./CName.js');
const {CString} = require('./CString.js');
require('./Common.js');
const {HashMapHash} = require('./HashMap.js');
const {CRC32} = require('./Hashing/CRC.js');
const {FNV1a64} = require('./Hashing/FNV1a.js');
const {rtti: {IType}} = require('./RTTI/IType.js');
const {AlignUp} = require('./Utils.js');
const {DynArray} = require('./Containers/DynArray.js');
const Generated = require('./Scripting/Natives/Generated/index.js');
const {Quaternion} = require('./Scripting/Natives/Quaternion.js');
const {Vector2} = require('./Scripting/Natives/Vector2.js');
const {Vector3} = require('./Scripting/Natives/Vector3.js');
const {Vector4} = require('./Scripting/Natives/Vector4.js');

const isText = x => typeof x === 'string' || x instanceof Int8Array;
// The bytes of a std::string_view argument: a JS string (UTF-8) or a byte / char buffer.
const viewBytes = aName => {
  if (typeof aName === 'string') return utf8(aName);
  if (aName instanceof Uint8Array) return aName;
  if (aName instanceof Int8Array) return new Uint8Array(aName.buffer, aName.byteOffset, aName.length);
  if (aName && typeof aName.Data === 'function' && typeof aName.Length === 'function') return viewBytes(aName.Data()).subarray(0, aName.Length());
  throw new TypeError('Expected a string or a byte buffer (std::string_view)');
};

class CDateTime {
  constructor(aInit) { L.init(this, CDateTime, aInit); }
}
L.struct(CDateTime, 'CDateTime', {fields: {unk00: ['int64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(CDateTime, 0x8);

class CGUID {
  constructor(aInit) { L.init(this, CGUID, aInit); }
}
L.struct(CGUID, 'CGUID', {fields: {unk00: ['int64_t', 0x00], unk08: ['int64_t', 0x08]}});
L.RED4EXT_ASSERT_SIZE(CGUID, 0x10);

class CRUID {
  constructor(aInit) { L.init(this, CRUID, aInit); }
}
L.struct(CRUID, 'CRUID', {fields: {unk00: ['int64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(CRUID, 0x8);

class CRUIDRef {
  constructor(aInit) { L.init(this, CRUIDRef, aInit); }
}
L.struct(CRUIDRef, 'CRUIDRef', {fields: {unk00: ['int64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(CRUIDRef, 0x8);

// ---------------------------------------------------------------------------------------------------------------
// TweakDBID
// ---------------------------------------------------------------------------------------------------------------
// `name`: the struct member of the union, seen through the uint64_t that stores it (little-endian).
class TweakDBID_name {
  constructor(aOwner) {
    this.owner = aOwner;
    this.tdbOffsetBE = new TweakDBID_offset(aOwner); // 05 - Big Endian
  }
  /** uint32_t hash; // 00 - CRC32 */
  get hash() { return Number(this.owner.value & 0xFFFFFFFFn); }
  set hash(v) { this.owner.value = (this.owner.value & ~0xFFFFFFFFn & 0xFFFFFFFFFFFFFFFFn) | BigInt(u32(v)); }
  /** uint8_t length; // 04 */
  get length() { return Number((this.owner.value >> 32n) & 0xFFn); }
  set length(v) { this.owner.value = (this.owner.value & ~(0xFFn << 32n) & 0xFFFFFFFFFFFFFFFFn) | (BigInt(u8(v)) << 32n); }
}
class TweakDBID_offset {
  constructor(aOwner) { this.owner = aOwner; }
  get length() { return 3; }
  fill(v) { for (let i = 0; i < 3; i++) this[i] = v; return this; }
}
for (let i = 0; i < 3; i++) {
  const shift = BigInt(40 + 8 * i);
  Object.defineProperty(TweakDBID_offset.prototype, i, {
    get() { return Number((this.owner.value >> shift) & 0xFFn); },
    set(v) { this.owner.value = (this.owner.value & ~(0xFFn << shift) & 0xFFFFFFFFFFFFFFFFn) | (BigInt(u8(v)) << shift); },
    enumerable: true,
  });
}
const NAME = Symbol('TweakDBID.name');

class TweakDBID {
  /**
   * constexpr TweakDBID() noexcept : value(0)
   * constexpr TweakDBID(uint64_t aValue) noexcept : value(aValue)
   * constexpr TweakDBID(uint32_t aNameHash, uint8_t aNameLength) noexcept
   * constexpr TweakDBID(const char* aName, size_t aLength = 0) noexcept
   * TweakDBID(const TweakDBID& aBase, const std::string_view aName) noexcept
   */
  constructor(a1 = 0n, a2) {
    this.value = 0n; // 00
    if (a1 instanceof TweakDBID) {
      if (a2 === undefined) { this.value = a1.value; return; } // implicit copy constructor
      const aBase = a1, aName = a2;
      this.value = aBase.add(aName).value; // *this = aBase + aName;
      this.name.tdbOffsetBE.fill(0);       // std::memset(name.tdbOffsetBE, 0, sizeof(name.tdbOffsetBE));
    } else if (isText(a1)) {
      const aName = a1, aLength = a2 === undefined ? 0 : Number(a2);
      if (aLength <= 0) {
        this.name.hash = CRC32(aName, 0);
        this.name.length = u8(cstr(aName).length); // static_cast<uint8_t>(std::char_traits<char>::length(aName))
      } else {
        this.name.hash = CRC32(viewBytes(aName), aLength, 0); // CRC32(reinterpret_cast<const uint8_t*>(aName), aLength, 0)
        this.name.length = u8(aLength);
      }
      this.name.tdbOffsetBE[0] = 0;
      this.name.tdbOffsetBE[1] = 0;
      this.name.tdbOffsetBE[2] = 0;
    } else if (a2 !== undefined) {
      const aNameHash = a1, aNameLength = a2;
      this.name.hash = aNameHash;
      this.name.length = aNameLength;
      this.name.tdbOffsetBE[0] = 0;
      this.name.tdbOffsetBE[1] = 0;
      this.name.tdbOffsetBE[2] = 0;
    } else {
      this.value = u64(a1);
    }
  }
  clone() { return new TweakDBID(this); }

  /** TweakDBID(const std::string_view aName) noexcept; */
  static fromView(aName) {
    const self = new TweakDBID();
    const bytes = viewBytes(aName);
    const len = bytes.length; // aName.size()
    self.name.hash = CRC32(bytes, len, 0);
    self.name.length = u8(len);
    self.name.tdbOffsetBE.fill(0); // std::memset(name.tdbOffsetBE, 0, sizeof(name.tdbOffsetBE));
    return self;
  }

  /** struct { uint32_t hash; uint8_t length; uint8_t tdbOffsetBE[3]; } name; */
  get name() {
    if (!this[NAME]) Object.defineProperty(this, NAME, {value: new TweakDBID_name(this)});
    return this[NAME];
  }
  set name(v) {
    const n = this.name;
    n.hash = v.hash;
    n.length = v.length;
    for (let i = 0; i < 3; i++) n.tdbOffsetBE[i] = v.tdbOffsetBE[i];
  }

  /** bool IsValid() const; */
  IsValid() { return this.name.hash !== 0 && this.name.length !== 0; }

  /** bool HasTDBOffset() const; */
  HasTDBOffset() { return this.name.tdbOffsetBE[0] !== 0 || this.name.tdbOffsetBE[1] !== 0 || this.name.tdbOffsetBE[2] !== 0; }

  /** int32_t ToTDBOffset() const; */
  ToTDBOffset() {
    // the three bytes are copied into the low bytes of an int32_t, last one first
    return i32(this.name.tdbOffsetBE[2] | (this.name.tdbOffsetBE[1] << 8) | (this.name.tdbOffsetBE[0] << 16));
  }

  /** void SetTDBOffset(int32_t aTDBOffset); */
  SetTDBOffset(aTDBOffset) {
    aTDBOffset = i32(aTDBOffset);
    this.name.tdbOffsetBE[0] = (aTDBOffset >>> 16) & 0xFF; // reinterpret_cast<uint8_t*>(&aTDBOffset)[2]
    this.name.tdbOffsetBE[1] = (aTDBOffset >>> 8) & 0xFF;  // reinterpret_cast<uint8_t*>(&aTDBOffset)[1]
    this.name.tdbOffsetBE[2] = aTDBOffset & 0xFF;          // reinterpret_cast<uint8_t*>(&aTDBOffset)[0]
  }

  /** operator uint64_t() const noexcept; */
  toUint64() { return this.value; }

  /** TweakDBID& operator=(const std::string_view aName) noexcept;  (and the implicit copy assignment) */
  assign(aName) {
    this.value = aName instanceof TweakDBID ? aName.value : TweakDBID.fromView(aName).value; // *this = TweakDBID(aName);
    return this;
  }

  /** TweakDBID operator+(const std::string_view aName) const noexcept; */
  add(aName) {
    const bytes = viewBytes(aName);
    const len = bytes.length; // aName.size()
    const hash = CRC32(bytes, len, this.name.hash);
    return new TweakDBID(hash, u8(this.name.length + u8(len)));
  }

  /** bool operator<(const TweakDBID& aDBID) const noexcept; */
  lt(aDBID) {
    if (this.name.hash < aDBID.name.hash) return true;
    return aDBID.name.hash === this.name.hash && this.name.length < aDBID.name.length;
  }

  /** bool operator>(const TweakDBID& aDBID) const noexcept; */
  gt(aDBID) {
    if (this.name.hash > aDBID.name.hash) return true;
    return aDBID.name.hash === this.name.hash && this.name.length > aDBID.name.length;
  }

  /** bool operator==(const TweakDBID& aDBID) const noexcept; */
  eq(aDBID) { return aDBID.name.hash === this.name.hash && aDBID.name.length === this.name.length; }

  /** bool operator!=(const TweakDBID& aDBID) const noexcept; */
  ne(aDBID) { return !aDBID.eq(this); }
}
L.struct(TweakDBID, 'TweakDBID', {fields: {
  // #pragma pack(push, 1) union { uint64_t value = 0; struct { ... } name; }; #pragma pack(pop)
  '(union)': {anonymous: true, pack: 1, union: {
    value: 'uint64_t',
    name: {struct: {
      hash: ['uint32_t', 0x00],     // CRC32
      length: ['uint8_t', 0x04],
      tdbOffsetBE: ['uint8_t[3]', 0x05], // Big Endian
    }},
  }},
}});
L.RED4EXT_ASSERT_SIZE(TweakDBID, 0x8);

/** struct HashMapHash<TweakDBID>: return static_cast<uint32_t>(aKey); */
HashMapHash.specialize(TweakDBID, aKey => Number(aKey.value & 0xFFFFFFFFn));
HashMapHash.specialize('TweakDBID', HashMapHash(TweakDBID));

class ItemID {
  constructor(aInit) {
    this.tdbid = new TweakDBID(); // 00
    this.rngSeed = 0;             // 08
    this.uniqueCounter = 0;       // 0C
    this.structure = 0;           // 0E -- gamedataItemStructure
    this.flags = 0;               // 0F -- gameEItemIDFlag
    if (aInit instanceof ItemID) L.copyFields(this, aInit, ItemID);
    else if (aInit) L.init(this, ItemID, Object.assign({tdbid: this.tdbid}, aInit));
  }
  clone() { return new ItemID(this); }

  /** bool IsValid() const noexcept; */
  IsValid() { return this.tdbid.IsValid() && !!this.rngSeed; }

  /** operator bool() const noexcept; */
  toBool() { return this.IsValid(); }
}
L.struct(ItemID, 'ItemID', {fields: {
  tdbid: ['TweakDBID', 0x00],
  rngSeed: ['uint32_t', 0x08],
  uniqueCounter: ['uint16_t', 0x0C],
  structure: ['uint8_t', 0x0E],
  flags: ['uint8_t', 0x0F],
}});
L.RED4EXT_ASSERT_SIZE(ItemID, 0x10);

class EditorObjectID {
  constructor(aInit) { L.init(this, EditorObjectID, aInit); }
}
L.struct(EditorObjectID, 'EditorObjectID', {fields: {
  unk00: ['int64_t', 0x00],
  unk08: ['int64_t', 0x08],
  unk10: ['int64_t', 0x10],
  unk18: ['int64_t', 0x18],
}});
L.RED4EXT_ASSERT_SIZE(EditorObjectID, 0x20);

// ---------------------------------------------------------------------------------------------------------------
// Variant
// ---------------------------------------------------------------------------------------------------------------
const TYPE_NAMES = new Map([
  ['bool', 'Bool'], ['int8_t', 'Int8'], ['int16_t', 'Int16'], ['int32_t', 'Int32'], ['int64_t', 'Int64'],
  ['uint8_t', 'Uint8'], ['uint16_t', 'Uint16'], ['uint32_t', 'Uint32'], ['uint64_t', 'Uint64'], ['float', 'Float'], ['double', 'Double'],
  ['CString', 'String'], ['CName', 'CName'], ['TweakDBID', 'TweakDBID'], ['Vector2', 'Vector2'], ['Vector3', 'Vector3'], ['Vector4', 'Vector4'],
  ['Quaternion', 'Quaternion'],
]);
const typeOfValue = acValue => acValue !== null && typeof acValue === 'object' ? acValue.constructor : undefined;

class Variant {
  static InlineSize = 16;      // static constexpr uint32_t InlineSize = 16;
  static InlineAlignment = 8;  // static constexpr uint32_t InlineAlignment = 8;
  static InlineFlag = 1n;      // static constexpr uintptr_t InlineFlag = 1;
  static TypeMask = 0xFFFFFFFFFFFFFFFEn; // static constexpr uintptr_t TypeMask = ~InlineFlag;

  /**
   * Variant() noexcept = default;
   * Variant(const rtti::IType* aType);          Variant(const rtti::IType* aType, const void* aData);
   * Variant(CName aTypeName);                   Variant(CName aTypeName, const void* aData);
   * Variant(const Variant& aOther);
   */
  constructor(a1 = null, aData) {
    this.type = null;                              // 00  const rtti::IType* type{nullptr};
    this.inlined = new Uint8Array(Variant.InlineSize); // 08  union { uint8_t inlined[InlineSize]{0}; void* instance; };
    if (a1 === null) return;
    let aType = a1;
    if (a1 instanceof Variant) {
      aType = a1.GetType();      // : Variant(aOther.GetType(), aOther.GetDataPtr())
      aData = a1.GetDataPtr();
    } else if (a1 instanceof CName) {
      aType = CRTTISystem.Get().GetType(a1); // : Variant(RED4ext::CRTTISystem::Get()->GetType(aTypeName)[, aData])
    } else if (!(a1 instanceof IType)) {
      throw new TypeError('Variant: the first argument must be an rtti::IType, a CName or a Variant; use Variant.fromValue(value[, T]) for a value');
    }
    if (aType) {
      if (aData === undefined) this.Init(aType);
      else this.Fill(aType, aData);
    }
  }
  clone() { return new Variant(this); }

  /**
   * template<typename T> requires(!std::derived_from<std::remove_pointer_t<std::decay_t<T>>, rtti::IType>)
   * Variant(const T& acValue) : Variant(GetTypeName<T>(), std::addressof(acValue))
   */
  static fromValue(acValue, T = typeOfValue(acValue)) {
    return new Variant(Variant.GetTypeName(T), V.pointerTo(acValue));
  }

  /** Variant(Variant&& aOther) noexcept; */
  static movedFrom(aOther) {
    const self = new Variant();
    self.type = aOther.type;
    copyBytes(self.inlined, 0, aOther.inlined, 0, Variant.InlineSize); // std::copy(std::begin(aOther.inlined), std::end(aOther.inlined), std::begin(inlined));
    fillBytes(aOther.inlined, 0, Variant.InlineSize, 0);               // std::fill(std::begin(aOther.inlined), std::end(aOther.inlined), static_cast<uint8_t>(0));
    aOther.type = null;
    return self;
  }

  /** ~Variant(); */
  destroy() { this.Free(); }

  /** Variant& operator=(const Variant& aRhs); */
  assign(aRhs) {
    this.Fill(aRhs.GetType(), aRhs.GetDataPtr());
    return this;
  }

  /** Variant& operator=(Variant&& aRhs) noexcept; */
  moveAssign(aRhs) {
    this.type = aRhs.type;
    aRhs.type = null;
    copyBytes(this.inlined, 0, aRhs.inlined, 0, Variant.InlineSize);
    fillBytes(aRhs.inlined, 0, Variant.InlineSize, 0);
    return this;
  }

  /** void* instance;  (the other member of the union: the first 8 bytes of `inlined`) */
  get instance() { return loadPointer(this.inlined, 0); }
  set instance(aPointer) {
    this.inlined.fill(0, 0, 8);
    storePointer(this.inlined, 0, aPointer);
  }

  /** bool IsEmpty() const noexcept; */
  IsEmpty() { return !this.type; }

  /** bool IsInlined() const noexcept; */
  IsInlined() { return pointerBits(this.type, Variant.InlineFlag) !== 0n; } // reinterpret_cast<uintptr_t>(type) & InlineFlag

  /** rtti::IType* GetType() const noexcept; */
  GetType() { return untagPointer(this.type); } // reinterpret_cast<uintptr_t>(type) & TypeMask

  /** void* GetDataPtr() const noexcept; */
  GetDataPtr() { return this.IsInlined() ? B.ptr(this.inlined, 'uint8_t') : this.instance; }

  /** bool Init(const rtti::IType* aType); */
  Init(aType) {
    if (!aType) {
      this.Free();
      return false;
    }

    const ownType = this.GetType();
    let ownData = this.GetDataPtr();

    if (ownType) {
      if (aType === ownType) return true;

      if (ownData) {
        ownType.Destruct(ownData);

        if (!this.IsInlined()) ownType.GetAllocator().Free(ownData);
      }
    }

    this.type = aType;

    if (Variant.CanBeInlined(aType)) {
      this.type = tagPointer(this.type, Variant.InlineFlag); // reinterpret_cast<uintptr_t&>(type) |= InlineFlag;
      ownData = B.ptr(this.inlined, 'uint8_t');
    } else {
      this.instance = aType.GetAllocator().AllocAligned(aType.GetSize(), aType.GetAlignment()).memory;
      ownData = this.instance;
    }

    aType.Construct(ownData);

    return true;
  }

  /** bool Fill(const rtti::IType* aType, const void* aData); */
  Fill(aType, aData) {
    if (!this.Init(aType)) return false;

    if (!aData) return false;

    this.GetType().Assign(this.GetDataPtr(), aData);

    return true;
  }

  /** bool Extract(void* aBuffer) const; */
  Extract(aBuffer) {
    if (this.IsEmpty()) return false;

    this.GetType().Assign(aBuffer, this.GetDataPtr());

    return true;
  }

  /** void Free(); */
  Free() {
    if (this.IsEmpty()) return;

    const ownType = this.GetType();
    const ownData = this.GetDataPtr();

    if (ownData) {
      ownType.Destruct(ownData);

      if (!this.IsInlined()) ownType.GetAllocator().Free(ownData);
    }

    this.instance = null;
    this.type = null;
  }

  /** template<typename T> bool Set(const T& acValue) */
  Set(acValue, T = typeOfValue(acValue)) {
    const valueType = CRTTISystem.Get().GetType(Variant.GetTypeName(T));
    return this.Fill(valueType, V.pointerTo(acValue));
  }

  /** template<typename T> [[nodiscard]] std::optional<T> Get() const */
  Get(T) {
    const valueType = this.GetType();
    if (!valueType || valueType.GetName().ne(Variant.GetTypeName(T))) return null; // std::nullopt

    const value = V.pointerTo(V.typeInfo(T).construct()); // T value;
    if (!this.Extract(value)) return null; // std::nullopt

    return value instanceof Ref ? value.value : value;
  }

  /** static bool CanBeInlined(const rtti::IType* aType) noexcept; */
  static CanBeInlined(aType) {
    return aType.GetSize() <= Variant.InlineSize && aType.GetAlignment() <= Variant.InlineAlignment;
  }

  /** template<typename T> static consteval CName GetTypeName() */
  static GetTypeName(T) {
    const key = typeof T === 'function' ? L.nameOf(T) : typeof T === 'string' ? L.canon(T) : null;
    const name = key === null ? undefined : TYPE_NAMES.get(key);
    // static_assert(!std::is_same_v<T, T>, "Type is currently unsupported.");
    if (name === undefined) throw new TypeError('Type is currently unsupported.' + (T === undefined ? ' (a scalar needs its C++ type: pass T)' : ''));
    return new CName(name);
  }
}
L.struct(Variant, 'Variant', {constants: {InlineSize: 16}, fields: {
  type: ['const rtti::IType*', 0x00],
  '(union)': {anonymous: true, union: {
    inlined: 'uint8_t[InlineSize]',
    instance: 'void*',
  }},
}});
L.RED4EXT_ASSERT_SIZE(Variant, 0x18);

/** template<typename T> [[nodiscard]] Variant ToVariant(const T& acValue) { return {acValue}; } */
const ToVariant = (acValue, T) => Variant.fromValue(acValue, T === undefined ? typeOfValue(acValue) : T);

/** template<typename T> [[nodiscard]] std::optional<T> FromVariant(const Variant& acValue) { return acValue.Get<T>(); } */
const FromVariant = (T, acValue) => acValue.Get(T);

class gamedataLocKeyWrapper {
  /**
   * gamedataLocKeyWrapper() noexcept;                            : primaryKey(0)
   * gamedataLocKeyWrapper(uint64_t aPrimaryKey) noexcept;        : primaryKey(aPrimaryKey)
   * gamedataLocKeyWrapper(const char* aSecondaryKey) noexcept;   : primaryKey(RED4ext::FNV1a64(aSecondaryKey))
   */
  constructor(aPrimaryKey = 0n) {
    if (aPrimaryKey instanceof gamedataLocKeyWrapper) this.primaryKey = aPrimaryKey.primaryKey;
    else if (isText(aPrimaryKey) || aPrimaryKey === null) this.primaryKey = FNV1a64(aPrimaryKey);
    else this.primaryKey = u64(aPrimaryKey); // 00
  }
  clone() { return new gamedataLocKeyWrapper(this); }
}
L.struct(gamedataLocKeyWrapper, 'gamedataLocKeyWrapper', {fields: {primaryKey: ['uint64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(gamedataLocKeyWrapper, 0x8);

class LocalizationString {
  constructor() {
    this.unk00 = 0n;            // 00
    this.unk08 = new CString(); // 08
  }
}
L.struct(LocalizationString, 'LocalizationString', {fields: {unk00: ['int64_t', 0x00], unk08: ['CString', 0x08]}});
L.RED4EXT_ASSERT_SIZE(LocalizationString, 0x28);

class MessageResourcePath {
  constructor(aInit) { L.init(this, MessageResourcePath, aInit); }
}
L.struct(MessageResourcePath, 'MessageResourcePath', {fields: {unk00: ['int64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(MessageResourcePath, 0x8);

class RuntimeEntityRef {
  constructor(aInit) { L.init(this, RuntimeEntityRef, aInit); }
}
L.struct(RuntimeEntityRef, 'RuntimeEntityRef', {fields: {unk00: ['int64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(RuntimeEntityRef, 0x8);

// template<typename T, uint32_t MAX_LEN> using NativeArray = std::array<T, MAX_LEN>;
L.alias('NativeArray', 'std::array<T, MAX_LEN>', '', ['T', 'MAX_LEN']);
/** `NativeArray<T, MAX_LEN> x{};` : the value-initialised array (a typed array when T is a scalar with one). */
function NativeArray(T, MAX_LEN) {
  const TYPED = {uint8_t: Uint8Array, int8_t: Int8Array, uint16_t: Uint16Array, int16_t: Int16Array, uint32_t: Uint32Array, int32_t: Int32Array,
    float: Float32Array, double: Float64Array, uint64_t: BigUint64Array, int64_t: BigInt64Array};
  if (typeof T === 'string' && TYPED[L.canon(T)]) return new TYPED[L.canon(T)](MAX_LEN);
  const info = V.typeInfo(T);
  return Array.from({length: MAX_LEN}, () => info.construct());
}

// ---------------------------------------------------------------------------------------------------------------
// Curves
// ---------------------------------------------------------------------------------------------------------------
// Class templates with one type parameter: X.of(T) is X<T>.
function instantiator(Base, tag) {
  const typed = new Map();
  return function of(T) {
    T = L.canon(T);
    if (!typed.has(T)) {
      const name = tag + '<' + (typeof T === 'function' ? L.nameOf(T) || T.name : T) + '>';
      const cls = {[name]: class extends Base {}}[name];
      Object.defineProperty(cls, 'ValueType', {value: T, enumerable: true});
      Object.defineProperty(cls, 'TemplateArgs', {value: Object.freeze([T])});
      typed.set(T, cls);
    }
    return typed.get(T);
  };
}
const valueTypeOf = (self, tag) => {
  const T = self.constructor.ValueType;
  if (T === null || T === undefined) throw new TypeError(tag + ' is a class template: use ' + tag + '.of(T)');
  return T;
};

/** template<typename T> struct CurvePoint */
class CurvePoint {
  /** aggregate: {point, value} */
  constructor(aPoint = 0, aValue) {
    this.point = Math.fround(aPoint);
    this.value = aValue === undefined && this.constructor.ValueType ? V.typeInfo(this.constructor.ValueType).construct() : aValue;
  }
}
CurvePoint.ValueType = null;
CurvePoint.of = instantiator(CurvePoint, 'CurvePoint');
L.struct(CurvePoint, 'CurvePoint', {template: ['T'], fields: {point: 'float', value: 'T'}});

/** template<typename T> struct CurveBuffer : the header of the bytes in CurveData<T>::buffer */
class CurveBuffer {
  constructor() { L.zeroInit(this, CurveBuffer); }

  /** [[nodiscard]] float* GetPoints() noexcept; */
  GetPoints() { return B.ptr(this, 'float', this.pointsOffset); } // reinterpret_cast<float*>(reinterpret_cast<uint8_t*>(this) + pointsOffset)

  /** [[nodiscard]] T* GetValues() noexcept; */
  GetValues() { return B.ptr(this, valueTypeOf(this, 'CurveBuffer'), this.valuesOffset); } // reinterpret_cast<T*>(reinterpret_cast<uint8_t*>(this) + valuesOffset)
}
CurveBuffer.ValueType = null;
CurveBuffer.of = instantiator(CurveBuffer, 'CurveBuffer');
L.struct(CurveBuffer, 'CurveBuffer', {template: ['T'], fields: {
  size: ['uint32_t', 0x00],
  alignment: ['uint32_t', 0x04],
  pointsOffset: ['uint32_t', 0x08],
  valuesOffset: ['uint32_t', 0x0C],
}});
L.RED4EXT_ASSERT_SIZE('CurveBuffer<float>', 0x10);
L.RED4EXT_ASSERT_OFFSET('CurveBuffer<float>', 'size', 0x00);
L.RED4EXT_ASSERT_OFFSET('CurveBuffer<float>', 'pointsOffset', 0x08);
L.RED4EXT_ASSERT_OFFSET('CurveBuffer<float>', 'valuesOffset', 0x0C);

/** template<typename T> struct CurveData */
class CurveData {
  constructor() {
    this.name = new CName();        // 00
    this.buffer = new RawBuffer();  // 08
    this.valueType = null;          // 28  (the upstream comments say 40 / 48 / 49 for the last three members)
    this.interpolationType = 0;     // 30  curve::EInterpolationType
    this.linkType = 0;              // 31  curve::ESegmentsLinkType
  }

  /** [[nodiscard]] CurveBuffer<T>* GetCurve() const noexcept; */
  GetCurve() {
    if (!this.buffer.data) return null;
    return B.view(CurveBuffer.of(valueTypeOf(this, 'CurveData')), this.buffer.data); // reinterpret_cast<RED4ext::CurveBuffer<T>*>(buffer.data)
  }

  /** [[nodiscard]] uint32_t GetSize() const noexcept; */
  GetSize() {
    const curve = this.GetCurve();
    return curve ? curve.size : 0;
  }

  /** [[nodiscard]] CurvePoint<T> GetPoint(uint32_t aIndex) const noexcept; */
  GetPoint(aIndex) {
    const T = valueTypeOf(this, 'CurveData');
    const Point = CurvePoint.of(T);
    if (aIndex >= this.GetSize()) return new Point(Infinity, V.typeInfo(T).construct()); // {.point = std::numeric_limits<float>::infinity(), .value = T()}

    const curve = this.GetCurve();
    const points = curve.GetPoints();
    const values = curve.GetValues();

    return new Point(points.at(aIndex), B.detach(values.at(aIndex)));
  }

  /**
   * void SetPoint(uint32_t aIndex, const CurvePoint<T>& acPoint) noexcept;
   * void SetPoint(uint32_t aIndex, float aPoint, const T& acValue) noexcept;
   */
  SetPoint(aIndex, aPoint, acValue) {
    if (arguments.length === 2) {
      const acPoint = aPoint;
      this.SetPoint(aIndex, acPoint.point, acPoint.value);
      return;
    }
    if (aIndex >= this.GetSize()) return;

    const curve = this.GetCurve();
    const points = curve.GetPoints();
    const values = curve.GetValues();

    points.set(aIndex, aPoint);
    values.set(aIndex, acValue);
  }

  /** void Resize(uint32_t aNewSize) noexcept; */
  Resize(aNewSize) {
    const T = valueTypeOf(this, 'CurveData');
    const HeaderSize = L.sizeOf(CurveBuffer.of(T)); // sizeof(CurveBuffer<T>)
    const FixedPointsOffset = HeaderSize;
    const PointSize = 4;                             // sizeof(float)
    const ValueSize = L.sizeOf(T);
    const ValueAlignment = L.alignOf(T);

    if (aNewSize < 1) return;

    const newValuesOffset = AlignUp(FixedPointsOffset + aNewSize * PointSize, ValueAlignment);
    const newBufferSize = newValuesOffset + aNewSize * ValueSize;

    if (!this.buffer.toBool()) {
      this.buffer.Initialize(null, newBufferSize, ValueAlignment);

      const curve = this.GetCurve();
      curve.size = aNewSize;
      curve.alignment = ValueAlignment;
      curve.pointsOffset = FixedPointsOffset;
      curve.valuesOffset = newValuesOffset;
      return;
    }

    let curve = this.GetCurve();
    const oldSize = curve.size;

    if (aNewSize === oldSize) return;

    const oldValuesOffset = curve.valuesOffset;

    if (aNewSize < oldSize) {
      const oldData = this.buffer.data;
      const oldValues = B.ptr(oldData, T, oldValuesOffset);
      const newValues = B.ptr(oldData, T, newValuesOffset);

      B.copy(oldValues, aNewSize, newValues); // std::copy(oldValues, oldValues + aNewSize, newValues);
    }

    this.buffer.Resize(newBufferSize);

    if (aNewSize > oldSize) {
      const newData = this.buffer.data;
      const oldValues = B.ptr(newData, T, oldValuesOffset);
      const newValues = B.ptr(newData, T, newValuesOffset);
      const newPoints = B.ptr(newData, 'float', FixedPointsOffset);

      B.copyBackward(oldValues, oldSize, newValues.add(oldSize));                      // std::copy_backward(oldValues, oldValues + oldSize, newValues + oldSize);
      B.fill(newPoints.add(oldSize), aNewSize - oldSize, 0);                           // std::fill(newPoints + oldSize, newPoints + aNewSize, float());
      B.fill(newValues.add(oldSize), aNewSize - oldSize, V.typeInfo(T).construct());   // std::fill(newValues + oldSize, newValues + aNewSize, T());
    }

    curve = this.GetCurve();
    curve.size = aNewSize;
    curve.valuesOffset = newValuesOffset;
  }

  /** [[nodiscard]] inline CurvePoint<T> operator[](uint32_t aIndex) const noexcept; */
  get(aIndex) { return this.GetPoint(aIndex); }
}
CurveData.ValueType = null;
CurveData.of = instantiator(CurveData, 'CurveData');
L.struct(CurveData, 'CurveData', {template: ['T'], fields: {
  name: ['CName', 0x00],
  buffer: ['RawBuffer', 0x08],
  valueType: ['rtti::IType*', 0x28],
  interpolationType: ['curve::EInterpolationType', 0x30],
  linkType: ['curve::ESegmentsLinkType', 0x31],
}});
L.RED4EXT_ASSERT_SIZE('CurveData<float>', 0x38);
L.RED4EXT_ASSERT_OFFSET('CurveData<float>', 'name', 0x00);
L.RED4EXT_ASSERT_OFFSET('CurveData<float>', 'buffer', 0x08);
L.RED4EXT_ASSERT_OFFSET('CurveData<float>', 'valueType', 0x28);
L.RED4EXT_ASSERT_OFFSET('CurveData<float>', 'interpolationType', 0x30);
L.RED4EXT_ASSERT_OFFSET('CurveData<float>', 'linkType', 0x31);

/** template<typename T> struct ScriptRef */
class ScriptRef {
  constructor() {
    this.unk00 = new Uint8Array(0x10); // 00
    this.innerType = null;             // 10
    this.ref = null;                   // 18
    this.hash = new CName();           // 20
  }
}
ScriptRef.ValueType = null;
ScriptRef.of = instantiator(ScriptRef, 'ScriptRef');
L.struct(ScriptRef, 'ScriptRef', {template: ['T'], fields: {
  unk00: ['uint8_t[0x10]', 0x00],
  innerType: ['rtti::IType*', 0x10],
  ref: ['T*', 0x18],
  hash: ['CName', 0x20],
}});
L.RED4EXT_ASSERT_SIZE('ScriptRef<void>', 0x28);

class BlobSpan {
  constructor(aInit) { L.init(this, BlobSpan, aInit); }
}
L.struct(BlobSpan, 'BlobSpan', {fields: {data: ['void*', 0x00], size: ['uint32_t', 0x08]}});
L.RED4EXT_ASSERT_SIZE(BlobSpan, 0x10);

class BlobView {
  constructor(aInit) { L.init(this, BlobView, aInit); }
}
L.struct(BlobView, 'BlobView', {fields: {data: ['void*', 0x00], size: ['uint32_t', 0x08]}});
L.RED4EXT_ASSERT_SIZE(BlobView, 0x10);

/** template<typename T> struct BitSetDynamicBase */
class BitSetDynamicBase {
  constructor() {
    this.bits = new (DynArray.of(this.constructor.ValueType))(); // 00
    this.size = 0;                                               // 10
    this.pad14 = 0;                                              // 14
  }
}
BitSetDynamicBase.ValueType = null;
BitSetDynamicBase.of = instantiator(BitSetDynamicBase, 'BitSetDynamicBase');
L.struct(BitSetDynamicBase, 'BitSetDynamicBase', {template: ['T'], fields: {
  bits: ['DynArray<T>', 0x00],
  size: ['uint32_t', 0x10],
  pad14: ['uint32_t', 0x14],
}});
L.RED4EXT_ASSERT_SIZE('BitSetDynamicBase<uint32_t>', 0x18);
L.RED4EXT_ASSERT_OFFSET('BitSetDynamicBase<uint32_t>', 'bits', 0x0);
L.RED4EXT_ASSERT_OFFSET('BitSetDynamicBase<uint32_t>', 'size', 0x10);

// using BitSetDynamic = BitSetDynamicBase<uint32_t>; using BitSet64Dynamic = BitSetDynamicBase<uint64_t>;
L.alias('BitSetDynamic', 'BitSetDynamicBase<uint32_t>');
L.alias('BitSet64Dynamic', 'BitSetDynamicBase<uint64_t>');
const BitSetDynamic = BitSetDynamicBase.of('uint32_t');
const BitSet64Dynamic = BitSetDynamicBase.of('uint64_t');

/** namespace rend { struct RenderProxyTransform } */
class RenderProxyTransform {
  constructor() {
    this.transform = new (Generated.get('WorldTransform'))(); // 00
    this.scale = new Vector3();                               // 20
  }
}
L.struct(RenderProxyTransform, 'rend::RenderProxyTransform', {fields: {
  transform: ['WorldTransform', 0x00],
  scale: ['Vector3', 0x20],
}});
L.RED4EXT_ASSERT_SIZE(RenderProxyTransform, 0x30);
// using rendRenderProxyTransform = rend::RenderProxyTransform;
L.alias('rendRenderProxyTransform', 'rend::RenderProxyTransform', '');

module.exports = {CDateTime, CGUID, CRUID, CRUIDRef, TweakDBID, ItemID, EditorObjectID, Variant, ToVariant, FromVariant, gamedataLocKeyWrapper,
  LocalizationString, MessageResourcePath, RuntimeEntityRef, NativeArray, CurvePoint, CurveBuffer, CurveData, ScriptRef, BlobSpan, BlobView,
  BitSetDynamicBase, BitSetDynamic, BitSet64Dynamic, rend: {RenderProxyTransform}, rendRenderProxyTransform: RenderProxyTransform};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('./InstanceType.js');
require('./NodeRef.js');
const {CRTTISystem} = require('./RTTISystem.js');
require('./RTTITypes.js');
require('./ResourceReference.js');
for (const header of ['WorldTransform', 'curve/EInterpolationType', 'curve/ESegmentsLinkType']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>
