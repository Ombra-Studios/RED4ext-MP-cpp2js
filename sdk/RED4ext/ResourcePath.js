'use strict';
// Translated from RED4ext.SDK include/RED4ext/ResourcePath.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// struct ResourcePath { uint64_t hash; }. The hash is a BigInt.
//   operator uint64_t() -> toUint64()      operator()(const ResourcePath&) -> call(aResource)
//   operator=           -> assign(aRhs)    operator== / != -> eq(aRhs) / ne(aRhs)   (ResourcePath, BigInt, number; a
//                                           string converts like the implicit ResourcePath(const char*) does)
const L = require('../runtime/layout.js');
const {u64} = require('../runtime/ints.js');
const {cstr} = require('../runtime/cstr.js');
require('./Common.js');
const {HashMapHash} = require('./HashMap.js');
const {FNV1a64} = require('./Hashing/FNV1a.js');

const isText = x => typeof x === 'string' || x === null || x instanceof Int8Array;

class ResourcePath {
  /**
   * constexpr ResourcePath(uint64_t aHash = 0) noexcept
   * constexpr ResourcePath(const char* aPath, size_t aLength = 0) noexcept : hash(HashSanitized(aPath, aLength))
   */
  constructor(aHash = 0n, aLength = 0) {
    if (aHash instanceof ResourcePath) this.hash = aHash.hash; // implicit copy constructor
    else if (isText(aHash)) this.hash = ResourcePath.HashSanitized(aHash, aLength);
    else this.hash = u64(aHash);
  }
  clone() { return new ResourcePath(this); }

  /** constexpr operator uint64_t() const noexcept */
  toUint64() { return this.hash; }

  /** constexpr size_t operator()(const ResourcePath& aResource) const */
  call(aResource) { return aResource.hash; }

  /**
   * constexpr ResourcePath& operator=(const uint64_t aRhs) noexcept
   * constexpr ResourcePath& operator=(const char* aRhs) noexcept     : hash = HashSanitized(aRhs);
   */
  assign(aRhs) {
    this.hash = new ResourcePath(aRhs).hash;
    return this;
  }

  /** constexpr bool operator==(const ResourcePath& aRhs) const noexcept / operator==(const uint64_t aRhs) const noexcept */
  eq(aRhs) { return this.hash === (aRhs instanceof ResourcePath ? aRhs.hash : new ResourcePath(aRhs).hash); }
  ne(aRhs) { return !this.eq(aRhs); }

  /** [[nodiscard]] constexpr bool IsEmpty() const noexcept */
  IsEmpty() { return this.hash === 0n; }

  /** static constexpr uint64_t HashSanitized(const char* aPath, size_t aLength = 0) */
  static HashSanitized(aPath, aLength = 0) {
    const text = aPath === null || aPath === undefined ? null : cstr(aPath);
    const at = i => i < text.length ? text[i] : 0; // *in; the terminator reads as 0
    if (!text || at(0) === 0) return 0n;

    const MaxPathLength = 216;
    aLength = Number(aLength);
    if (aLength <= 0 || aLength > MaxPathLength) aLength = MaxPathLength;

    const buffer = new Int8Array(MaxPathLength + 1); // char buffer[MaxPathLength + 1];
    let pos = 0;

    let i = 0; // const char* in = aPath;
    if (at(i) === 0x22 || at(i) === 0x27) ++i; // '"' or '\''

    while (at(i) === 0x2F || at(i) === 0x5C) ++i; // '/' or '\\'

    while (at(i) !== 0 && at(i) !== 0x22 && at(i) !== 0x27) {
      if (at(i) === 0x2F || at(i) === 0x5C) {
        buffer[pos] = 0x5C; // '\\'
        ++pos;
        ++i;
        while (at(i) === 0x2F || at(i) === 0x5C) ++i;
      } else {
        const c = at(i);
        buffer[pos] = (c >= 0x41 && c <= 0x5A) ? c + (0x61 - 0x41) : c; // 'A'..'Z' -> lower case
        ++pos;
        ++i;
      }
      if (pos === aLength) break;
    }

    if (pos === 0) return 0n;

    buffer[pos] = 0; // '\0'

    return FNV1a64(buffer);
  }
}
L.struct(ResourcePath, 'ResourcePath', {fields: {hash: 'uint64_t'}});
L.RED4EXT_ASSERT_SIZE(ResourcePath, 0x8);

/** struct HashMapHash<ResourcePath>: return static_cast<uint32_t>(aKey) ^ ((aKey >> 32) & 0xFFFFFFFF); */
HashMapHash.specialize(ResourcePath, aKey => Number((aKey.hash & 0xFFFFFFFFn) ^ ((aKey.hash >> 32n) & 0xFFFFFFFFn)));
HashMapHash.specialize('ResourcePath', HashMapHash(ResourcePath));

module.exports = {ResourcePath};
