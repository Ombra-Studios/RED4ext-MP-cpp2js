'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entEntityID.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// struct ent::EntityID { uint64_t hash; }. The hash is a BigInt.
//   operator uint32_t / uint64_t / bool -> toUint32() / toUint64() / toBool()
//   operator== -> eq      operator<=> -> cmp (-1, 0, 1), with ne / lt / le / gt / ge derived from them
const L = require('../../../runtime/layout.js');
const {u64} = require('../../../runtime/ints.js');
require('../../Common.js');

class EntityID {
  static NAME = 'entEntityID';
  static ALIAS = 'EntityID';

  static DynamicUpperBound = 0xFFFFFFn;       // static constexpr uint64_t DynamicUpperBound = 0xFFFFFF;
  static PersistableLowerBound = 9000000n;    // static constexpr uint64_t PersistableLowerBound = 9000000;
  static PersistableUpperBound = 10000000n;   // static constexpr uint64_t PersistableUpperBound = 10000000;

  /** constexpr EntityID(uint64_t aHash = 0) noexcept */
  constructor(aHash = 0n) {
    this.hash = aHash instanceof EntityID ? aHash.hash : u64(aHash); // 00
  }
  clone() { return new EntityID(this); }

  /** constexpr operator uint32_t() const noexcept */
  toUint32() { return Number(this.hash & 0xFFFFFFFFn); }

  /** constexpr operator uint64_t() const noexcept */
  toUint64() { return this.hash; }

  /** constexpr operator bool() const noexcept */
  toBool() { return this.IsDefined(); }

  /** constexpr bool operator==(const EntityID& aRhs) const noexcept */
  eq(aRhs) { return this.hash === new EntityID(aRhs).hash; }
  ne(aRhs) { return !this.eq(aRhs); }

  /** constexpr std::strong_ordering operator<=>(const EntityID& aRhs) const noexcept */
  cmp(aRhs) {
    const rhs = new EntityID(aRhs).hash;
    return this.hash < rhs ? -1 : this.hash > rhs ? 1 : 0;
  }
  lt(aRhs) { return this.cmp(aRhs) < 0; }
  le(aRhs) { return this.cmp(aRhs) <= 0; }
  gt(aRhs) { return this.cmp(aRhs) > 0; }
  ge(aRhs) { return this.cmp(aRhs) >= 0; }

  /** [[nodiscard]] constexpr bool IsDefined() const noexcept */
  IsDefined() { return this.hash !== 0n; }

  /** [[nodiscard]] constexpr bool IsStatic() const noexcept */
  IsStatic() { return this.hash !== 0n && this.hash > EntityID.DynamicUpperBound; }

  /** [[nodiscard]] constexpr bool IsDynamic() const noexcept */
  IsDynamic() { return this.hash !== 0n && this.hash <= EntityID.DynamicUpperBound; }

  /** [[nodiscard]] constexpr bool IsPersistable() const noexcept */
  IsPersistable() { return this.hash >= EntityID.PersistableLowerBound && this.hash < EntityID.PersistableUpperBound; }

  /** [[nodiscard]] constexpr bool IsTransient() const noexcept */
  IsTransient() { return this.hash !== 0n && !this.IsPersistable(); }
}
L.struct(EntityID, 'ent::EntityID', {fields: {hash: ['uint64_t', 0x00]}});
L.RED4EXT_ASSERT_SIZE(EntityID, 0x8);

module.exports = {ent: {EntityID}};
