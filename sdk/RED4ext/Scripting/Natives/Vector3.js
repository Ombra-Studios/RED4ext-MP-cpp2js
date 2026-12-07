'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/Vector3.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The members are `float`: every result is rounded to single precision (Math.fround) where C++ rounds it.
//   operator=  -> assign      operator+ -> add      unary operator- -> neg      binary operator- -> sub
//   operator*  -> mul (a number or a Vector3)       operator== / != -> eq / ne  copy constructor -> clone()
const L = require('../../../runtime/layout.js');
require('../../Common.js');

const f = Math.fround;
const min = (a, b) => b < a ? b : a; // std::min
const max = (a, b) => a < b ? b : a; // std::max

class Vector3 {
  static NAME = 'Vector3';
  static ALIAS = Vector3.NAME;

  /** Vector3() : X(0), Y(0), Z(0)  /  Vector3(float aX, float aY, float aZ) */
  constructor(aX = 0, aY = 0, aZ = 0) {
    this.X = f(aX); // 00
    this.Y = f(aY); // 04
    this.Z = f(aZ); // 08
  }
  clone() { return new Vector3(this.X, this.Y, this.Z); }

  /** inline Vector3& operator=(const Vector3& aOther) */
  assign(aOther) {
    if (this !== aOther) {
      this.X = aOther.X;
      this.Y = aOther.Y;
      this.Z = aOther.Z;
    }
    return this;
  }

  /** inline Vector3 operator+(const Vector3& aOther) const */
  add(aOther) { return new Vector3(this.X + aOther.X, this.Y + aOther.Y, this.Z + aOther.Z); }

  /** inline Vector3 operator-() const */
  neg() { return new Vector3(-this.X, -this.Y, -this.Z); }

  /** inline Vector3 operator-(const Vector3& aOther) const */
  sub(aOther) { return new Vector3(this.X - aOther.X, this.Y - aOther.Y, this.Z - aOther.Z); }

  /** inline Vector3 operator*(float aScalar) const  /  inline Vector3 operator*(const Vector3& aOther) const */
  mul(aOther) {
    if (aOther instanceof Vector3) return new Vector3(this.X * aOther.X, this.Y * aOther.Y, this.Z * aOther.Z);
    const aScalar = f(aOther);
    return new Vector3(this.X * aScalar, this.Y * aScalar, this.Z * aScalar);
  }

  /** inline bool operator==(const Vector3& aOther) const */
  eq(aOther) { return this.X === aOther.X && this.Y === aOther.Y && this.Z === aOther.Z; }

  /** inline bool operator!=(const Vector3& aOther) const */
  ne(aOther) { return !this.eq(aOther); }

  /** inline float Magnitude() const */
  Magnitude() { return f(Math.sqrt(f(f(f(this.X * this.X) + f(this.Y * this.Y)) + f(this.Z * this.Z)))); }

  /** inline void Normalize() */
  Normalize() {
    const mag = this.Magnitude();
    if (mag !== 0) { // prevent divide by zero
      const invertedMag = f(1 / mag); // invert magnitude so we only divide once
      this.X = f(this.X * invertedMag);
      this.Y = f(this.Y * invertedMag);
      this.Z = f(this.Z * invertedMag);
    }
  }

  /** inline float Dot(const Vector3& aOther) const */
  Dot(aOther) { return f(f(f(this.X * aOther.X) + f(this.Y * aOther.Y)) + f(this.Z * aOther.Z)); }

  /** inline Vector3 Cross(const Vector3& aOther) const */
  Cross(aOther) {
    return new Vector3(f(this.Y * aOther.Z) - f(this.Z * aOther.Y), f(this.Z * aOther.X) - f(this.X * aOther.Z), f(this.X * aOther.Y) - f(this.Y * aOther.X));
  }

  /** inline Vector3 Min(const Vector3& aOther) const */
  Min(aOther) { return new Vector3(min(this.X, aOther.X), min(this.Y, aOther.Y), min(this.Z, aOther.Z)); }

  /** inline Vector3 Max(const Vector3& aOther) const */
  Max(aOther) { return new Vector3(max(this.X, aOther.X), max(this.Y, aOther.Y), max(this.Z, aOther.Z)); }
}
L.struct(Vector3, 'Vector3', {fields: {
  X: ['float', 0x00],
  Y: ['float', 0x04],
  Z: ['float', 0x08],
}});
L.RED4EXT_ASSERT_SIZE(Vector3, 0xC);

module.exports = {Vector3};
