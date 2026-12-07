'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/WorldPosition.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// A position in fixed point: every coordinate is a FixedPoint (int32_t Bits) scaled by (2 << 16).
//   WorldPosition(const Vector3&) / WorldPosition(const Vector4&): the same constructor here (both read X, Y, Z)
// A float outside the range of int32_t converts to INT32_MIN, as the x64 code MSVC emits does (undefined behaviour
// in C++).
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['FixedPoint']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/FixedPoint.hpp>
const {Vector3} = require('./Vector3.js'); // Scripting/Natives/Generated/Vector3.hpp includes the hand-written header
const {Vector4} = require('./Vector4.js'); // Scripting/Natives/Generated/Vector4.hpp

const f = Math.fround;
const SCALE = 2 << 16;
// static_cast<int32_t>(aValue * (2 << 16)) : the product is a float
const toBits = aValue => {
  const scaled = f(aValue * SCALE);
  return scaled >= -2147483648 && scaled < 2147483648 ? Math.trunc(scaled) : -2147483648;
};
// static_cast<float>(aBits) / (2 << 16)
const toFloat = aBits => f(f(aBits) / SCALE);
const fixed = aBits => {
  const p = new (Generated.get('FixedPoint'))();
  p.Bits = aBits;
  return p;
};

class WorldPosition {
  static NAME = 'WorldPosition';
  static ALIAS = WorldPosition.NAME;

  /**
   * WorldPosition() = default;
   * WorldPosition(const Vector3& aPosition)
   * WorldPosition(const Vector4& aPosition)
   */
  constructor(aPosition) {
    if (aPosition === undefined) {
      this.x = fixed(0); // 00
      this.y = fixed(0); // 04
      this.z = fixed(0); // 08
    } else {
      this.x = fixed(toBits(aPosition.X));
      this.y = fixed(toBits(aPosition.Y));
      this.z = fixed(toBits(aPosition.Z));
    }
  }
  clone() {
    const copy = new WorldPosition();
    copy.x.Bits = this.x.Bits; copy.y.Bits = this.y.Bits; copy.z.Bits = this.z.Bits;
    return copy;
  }

  /** inline Vector3 AsVector3() const noexcept */
  AsVector3() { return new Vector3(toFloat(this.x.Bits), toFloat(this.y.Bits), toFloat(this.z.Bits)); }

  /** inline Vector4 AsVector4() const noexcept */
  AsVector4() { return new Vector4(toFloat(this.x.Bits), toFloat(this.y.Bits), toFloat(this.z.Bits), 0); }
}
L.struct(WorldPosition, 'WorldPosition', {fields: {
  x: ['FixedPoint', 0x00],
  y: ['FixedPoint', 0x04],
  z: ['FixedPoint', 0x08],
}});
L.RED4EXT_ASSERT_SIZE(WorldPosition, 0xC);

module.exports = {WorldPosition};
