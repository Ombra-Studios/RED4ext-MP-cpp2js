'use strict';
// Translated from RED4ext.SDK include/RED4ext/CName.hpp + CName-inl.hpp (src/CName.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// struct CName { uint64_t hash; }. The hash is a BigInt.
//   operator uint64_t() -> toUint64()        operator()(const CName&) -> call(aName)
//   operator=           -> assign(aRhs)      operator== / != -> eq(aRhs) / ne(aRhs)   (CName, BigInt or number; a string
//                                             converts like the implicit CName(const char*) does)
const L = require('../runtime/layout.js');
const {u64} = require('../runtime/ints.js');
const {chars} = require('../runtime/cstr.js');
const {FNV1a64} = require('./Hashing/FNV1a.js');
const {HashMapHash} = require('./HashMap.js');

class CName {
  /**
   * constexpr CName(uint64_t aHash = 0) noexcept
   * constexpr CName(const char* aName) noexcept            : FNV1a64(aName); "" and "None" hash to 0
   * CName(const char* aName, size_t aLength) noexcept      : FNV1a64 of exactly aLength bytes
   */
  constructor(aName = 0n, aLength) {
    if (aName instanceof CName) {
      this.hash = aName.hash; // implicit copy constructor
    } else if (typeof aName === 'string' || aName instanceof Uint8Array || aName instanceof Int8Array) {
      if (aLength !== undefined) {
        const bytes = chars(aName);
        this.hash = FNV1a64(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length), aLength);
      } else {
        this.hash = FNV1a64(typeof aName === 'string' ? aName : new Uint8Array(aName.buffer, aName.byteOffset, aName.length), typeof aName === 'string' ? undefined : aName.length);
      }
      if (this.hash === CName.EmptyStrHash || this.hash === CName.NoneStrHash) this.hash = 0n;
    } else if (aName === null) {
      this.hash = FNV1a64(null); // FNV1a64(nullptr) is the seed: EmptyStrHash
      if (this.hash === CName.EmptyStrHash || this.hash === CName.NoneStrHash) this.hash = 0n;
    } else {
      this.hash = u64(aName); // 00
    }
  }
  clone() { return new CName(this.hash); }

  /** constexpr operator uint64_t() const noexcept */
  toUint64() { return this.hash; }

  /** constexpr size_t operator()(const CName& aName) const noexcept */
  call(aName) { return aName.hash; }

  /** constexpr CName& operator=(const uint64_t aRhs) noexcept / operator=(const char* aRhs) noexcept */
  assign(aRhs) {
    if (typeof aRhs === 'string' || aRhs === null) this.hash = new CName(aRhs).hash; // *this = CName(aRhs);
    else this.hash = aRhs instanceof CName ? aRhs.hash : u64(aRhs);
    return this;
  }

  /** constexpr bool operator==(const CName& aRhs) const noexcept / operator==(const uint64_t aRhs) const noexcept */
  eq(aRhs) { return this.hash === (aRhs instanceof CName ? aRhs.hash : typeof aRhs === 'string' ? new CName(aRhs).hash : u64(aRhs)); }
  ne(aRhs) { return !this.eq(aRhs); }

  /** const char* ToString() const { return CNamePool::Get(*this); } */
  ToString() {
    const {CNamePool} = require('./CNamePool.js'); // CName-inl.hpp includes CNamePool.hpp
    return CNamePool.Get(this);
  }

  /** constexpr bool IsNone() const noexcept */
  IsNone() { return this.hash === 0n; }
}
CName.EmptyStrHash = FNV1a64('');
CName.NoneStrHash = FNV1a64('None');
L.struct(CName, 'CName', {fields: {hash: ['uint64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(CName, 0x8);

/** struct HashMapHash<CName>: return static_cast<uint32_t>(aKey) ^ ((aKey >> 32) & 0xFFFFFFFF); */
HashMapHash.specialize(CName, aKey => Number((aKey.hash & 0xFFFFFFFFn) ^ ((aKey.hash >> 32n) & 0xFFFFFFFFn)));
HashMapHash.specialize('CName', HashMapHash(CName));

module.exports = {CName};
