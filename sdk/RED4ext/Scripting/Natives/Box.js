'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/Box.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   Box(const Vector4& aMin, const Vector4& aMax) / Box(const Vector4& aCenter, float aHalfExtents): by the second argument
//   operator| / |= -> or / ior        operator+ / += -> add / iadd        operator- / -= -> sub / isub
//   operator* / *= -> mul / imul (a number, a Vector4 or a Quaternion)     operator== / != -> eq / ne
//   copy constructor -> clone();  the implicit operator= -> assign
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const {Quaternion} = require('./Quaternion.js'); // Scripting/Natives/Generated/Quaternion.hpp includes the hand-written header
const {Vector4} = require('./Vector4.js');       // Scripting/Natives/Generated/Vector4.hpp

class Box {
  static NAME = 'Box';
  static ALIAS = Box.NAME;

  /**
   * Box() = default;
   * Box(const Vector4& aMin, const Vector4& aMax)          : Min(aMin), Max(aMax)
   * Box(const Vector4& aCenter, float aHalfExtents)
   */
  constructor(aMin, aMax) {
    if (aMin === undefined) {
      this.Min = new Vector4(); // 00
      this.Max = new Vector4(); // 10
    } else if (aMax instanceof Vector4) {
      this.Min = aMin.clone();
      this.Max = aMax.clone();
    } else {
      const aCenter = aMin, aHalfExtents = aMax;
      this.Min = aCenter.sub(new Vector4(aHalfExtents, aHalfExtents, aHalfExtents, 0));
      this.Max = aCenter.add(new Vector4(aHalfExtents, aHalfExtents, aHalfExtents, 0));
    }
  }
  clone() { return new Box(this.Min, this.Max); }
  assign(aOther) {
    this.Min.assign(aOther.Min);
    this.Max.assign(aOther.Max);
    return this;
  }

  /** inline Box operator|(const Box& aOther) const */
  or(aOther) { return new Box(this.Min.Min(aOther.Min), this.Max.Max(aOther.Max)); }

  /** inline Box& operator|=(const Box& aOther) */
  ior(aOther) {
    if (this !== aOther) {
      this.Min.assign(this.Min.Min(aOther.Min));
      this.Max.assign(this.Max.Max(aOther.Max));
    }
    return this;
  }

  /** inline Box operator+(const Vector4& aPosition) const */
  add(aPosition) { return new Box(this.Min.add(aPosition), this.Max.add(aPosition)); }

  /** inline Box& operator+=(const Vector4& aPosition) */
  iadd(aPosition) {
    this.Min.iadd(aPosition);
    this.Max.iadd(aPosition);
    return this;
  }

  /** inline Box operator-(const Vector4& aPosition) const */
  sub(aPosition) { return new Box(this.Min.sub(aPosition), this.Max.sub(aPosition)); }

  /** inline Box& operator-=(const Vector4& aPosition) */
  isub(aPosition) {
    this.Min.isub(aPosition);
    this.Max.isub(aPosition);
    return this;
  }

  /**
   * inline Box operator*(float aScale) const
   * inline Box operator*(const Vector4& aScale) const
   * inline Box operator*(const Quaternion& aRotation) const
   */
  mul(aScale) {
    if (aScale instanceof Quaternion) {
      const aRotation = aScale;
      const rn = aRotation.Normalized();
      const xAxis = rn.AxisX();
      const yAxis = rn.AxisY();
      const zAxis = rn.AxisZ();
      const x1 = xAxis.mul(this.Min.X);
      const x2 = xAxis.mul(this.Max.X);
      const y1 = yAxis.mul(this.Min.Y);
      const y2 = yAxis.mul(this.Max.Y);
      const z1 = zAxis.mul(this.Min.Z);
      const z2 = zAxis.mul(this.Max.Z);
      const pMin = x1.Min(x2).add(y1.Min(y2)).add(z1.Min(z2));
      const pMax = x1.Max(x2).add(y1.Max(y2)).add(z1.Max(z2));
      return new Box(new Vector4(pMin), new Vector4(pMax)); // {pMin, pMax}: Vector3 -> Vector4(const Vector3&, float aW = 1.0)
    }
    return new Box(this.Min.mul(aScale), this.Max.mul(aScale));
  }

  /**
   * inline Box& operator*=(float aScale)
   * inline Box& operator*=(const Vector4& aScale)
   * inline Box& operator*=(const Quaternion& aRotation)
   */
  imul(aScale) {
    if (aScale instanceof Quaternion) return this.assign(this.mul(aScale)); // *this = *this * aRotation;
    this.Min.imul(aScale);
    this.Max.imul(aScale);
    return this;
  }

  /** inline bool operator==(const Box& aOther) const */
  eq(aOther) { return this.Min.eq(aOther.Min) && this.Max.eq(aOther.Max); }

  /** inline bool operator!=(const Box& aOther) const */
  ne(aOther) { return !this.eq(aOther); }

  /** inline Vector4 GetCenter() const */
  GetCenter() { return this.Max.add(this.Min).mul(0.5); }

  /** inline Vector4 GetExtents() const */
  GetExtents() { return this.Max.sub(this.Min).mul(0.5); }

  /** inline Vector4 GetSize() const */
  GetSize() { return this.Max.sub(this.Min); }

  /** inline bool IsZeroSize() const */
  IsZeroSize() { return this.Max.eq(this.Min); }

  /** inline bool IsValid() const */
  IsValid() { return this.Max.X >= this.Min.X && this.Max.Y >= this.Min.Y && this.Max.Z >= this.Min.Z; }
}
L.struct(Box, 'Box', {align: 0x10, fields: {
  Min: ['Vector4', 0x00],
  Max: ['Vector4', 0x10],
}});
L.RED4EXT_ASSERT_SIZE(Box, 0x20);

module.exports = {Box};
