'use strict';
// Translated from RED4ext.SDK include/RED4ext/NodeRef.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// struct NodeRef { uint64_t hash; }. The hash is a BigInt.
//   operator uint64_t() -> toUint64()      operator()(const NodeRef&) -> call(aNodeRef)
//   operator=           -> assign(aRhs)    operator== / != -> eq(aRhs) / ne(aRhs)   (NodeRef, BigInt, number; a string
//                                           converts like the implicit NodeRef(const char*) does)
const L = require('../runtime/layout.js');
const {u64, MASK64} = require('../runtime/ints.js');
const {cstr} = require('../runtime/cstr.js');
require('./Common.js');
const {HashMapHash} = require('./HashMap.js');
const {FNV1a64} = require('./Hashing/FNV1a.js');

class NodeRef {
  /** static constexpr auto GlobalRoot = FNV1a64("$"); // NodeRef("$") */
  static GlobalRoot = FNV1a64('$');
  /** static constexpr auto RelativeRoot = FNV1a64("~"); // NodeRef("~") */
  static RelativeRoot = FNV1a64('~');

  /**
   * constexpr NodeRef(uint64_t aHash = 0) noexcept
   * constexpr NodeRef(const char* aNodeRefStr) noexcept : hash(Hash(aNodeRefStr))
   */
  constructor(aHash = 0n) {
    if (aHash instanceof NodeRef) this.hash = aHash.hash; // implicit copy constructor
    else if (typeof aHash === 'string' || aHash === null || aHash instanceof Int8Array) this.hash = NodeRef.Hash(aHash);
    else this.hash = u64(aHash);
  }
  clone() { return new this.constructor(this); }

  /** constexpr operator uint64_t() const noexcept */
  toUint64() { return this.hash; }

  /** constexpr size_t operator()(const NodeRef& aNodeRef) const */
  call(aNodeRef) { return aNodeRef.hash; }

  /**
   * constexpr NodeRef& operator=(const uint64_t aRhs) noexcept
   * constexpr NodeRef& operator=(const char* aRhs) noexcept       : *this = NodeRef(aRhs);
   * constexpr NodeRef& operator=(const NodeRef& aRhs) noexcept
   */
  assign(aRhs) {
    this.hash = new NodeRef(aRhs).hash;
    return this;
  }

  /** constexpr bool operator==(const NodeRef& aRhs) const noexcept / operator==(const uint64_t aRhs) const noexcept */
  eq(aRhs) { return this.hash === (aRhs instanceof NodeRef ? aRhs.hash : new NodeRef(aRhs).hash); }
  ne(aRhs) { return !this.eq(aRhs); }

  /** [[nodiscard]] constexpr bool IsEmpty() const noexcept */
  IsEmpty() { return this.hash === 0n; }

  /** static constexpr uint64_t Hash(const char* aNodeRefStr) */
  static Hash(aNodeRefStr) {
    const prime = 0x100000001b3n;
    const seed = 0xCBF29CE484222325n;

    let hash = seed;
    const text = aNodeRefStr === null || aNodeRefStr === undefined ? null : cstr(aNodeRefStr);
    const at = i => i < text.length ? text[i] : 0; // *aNodeRefStr; the terminator reads as 0
    let p = 0;
    while (text && at(p)) {
      if (at(p) === 0x23) { // '#'
        ++p;
        continue;
      }

      if (at(p) === 0x3B) { // ';'
        ++p;
        while (at(p) && at(p) !== 0x2F) ++p; // '/'

        if (!at(p)) break;
      }

      hash ^= BigInt.asUintN(64, BigInt(at(p))); // `char` is signed: a byte >= 0x80 is sign-extended
      hash = (hash * prime) & MASK64;

      ++p;
    }

    return hash === seed ? 0n : hash;
  }
}
L.struct(NodeRef, 'NodeRef', {fields: {hash: 'uint64_t'}});
L.RED4EXT_ASSERT_SIZE(NodeRef, 0x8);

/** namespace world { struct GlobalNodeRef : NodeRef { using NodeRef::NodeRef; }; } */
class GlobalNodeRef extends NodeRef {}
L.struct(GlobalNodeRef, 'world::GlobalNodeRef', {base: 'NodeRef'});
L.RED4EXT_ASSERT_SIZE(GlobalNodeRef, 0x8);
// using GlobalNodeRef = world::GlobalNodeRef; using worldGlobalNodeRef = world::GlobalNodeRef;
L.alias('GlobalNodeRef', 'world::GlobalNodeRef', '');
L.alias('worldGlobalNodeRef', 'world::GlobalNodeRef', '');

/** struct HashMapHash<NodeRef>: return static_cast<uint32_t>(aKey) ^ ((aKey >> 32) & 0xFFFFFFFF); */
HashMapHash.specialize(NodeRef, aKey => Number((aKey.hash & 0xFFFFFFFFn) ^ ((aKey.hash >> 32n) & 0xFFFFFFFFn)));
HashMapHash.specialize('NodeRef', HashMapHash(NodeRef));

module.exports = {NodeRef, world: {GlobalNodeRef}, GlobalNodeRef, worldGlobalNodeRef: GlobalNodeRef};
