'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gamePersistentID.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   PersistentID(EntityID aEntityID = 0ull, CName aComponentName = 0ull) / PersistentID(uint64_t aEntityHash):
//       the first argument may be an EntityID or a hash (BigInt / number)
//   operator uint64_t / bool -> toUint64() / toBool()
const L = require('../../../runtime/layout.js');
const {MASK64} = require('../../../runtime/ints.js');
const {CName} = require('../../CName.js');
require('../../Common.js');
const {ent: {EntityID}} = require('./entEntityID.js'); // Scripting/Natives/Generated/ent/EntityID.hpp includes the hand-written header

class PersistentID {
  static NAME = 'gamePersistentID';
  static ALIAS = 'PersistentID';

  /**
   * constexpr PersistentID(EntityID aEntityID = 0ull, CName aComponentName = 0ull) noexcept
   * constexpr PersistentID(uint64_t aEntityHash) noexcept : PersistentID(EntityID(aEntityHash))
   */
  constructor(aEntityID = 0n, aComponentName = 0n) {
    if (aEntityID instanceof PersistentID) { aComponentName = aEntityID.componentName; aEntityID = aEntityID.entityID; } // implicit copy constructor
    this.entityID = new EntityID(aEntityID);         // 00
    this.componentName = new CName(aComponentName);  // 08
  }
  clone() { return new PersistentID(this); }

  /** constexpr operator uint64_t() const noexcept */
  toUint64() { return this.GetHash(); }

  /** constexpr operator bool() const noexcept */
  toBool() { return this.IsDefined(); }

  /** [[nodiscard]] constexpr bool IsDefined() const noexcept */
  IsDefined() { return this.entityID.IsDefined(); }

  /** [[nodiscard]] constexpr uint64_t GetHash() const noexcept */
  GetHash() {
    if (this.IsComponent()) {
      const magic = 0XC6A4A7935BD1E995n;
      const e = this.entityID.hash;
      const c = this.componentName.hash;
      const mc = (magic * c) & MASK64;
      return (magic * (e ^ ((magic * (mc ^ (mc >> 47n))) & MASK64))) & MASK64; // magic * (e ^ (magic * ((magic * c) ^ ((magic * c) >> 47))))
    }

    return this.entityID.hash;
  }

  /** [[nodiscard]] constexpr bool IsEntity() const noexcept */
  IsEntity() { return this.componentName.IsNone(); }

  /** [[nodiscard]] constexpr bool IsComponent() const noexcept */
  IsComponent() { return !this.componentName.IsNone(); }
}
L.struct(PersistentID, 'game::PersistentID', {fields: {
  entityID: ['EntityID', 0x00],
  componentName: ['CName', 0x08],
}});
L.RED4EXT_ASSERT_SIZE(PersistentID, 0x10);

module.exports = {game: {PersistentID}};
