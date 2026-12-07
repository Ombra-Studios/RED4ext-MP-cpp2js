'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/Vector2.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The members are `float`: every result is rounded to single precision (Math.fround) where C++ rounds it.
//   operator=  -> assign      operator+ -> add      unary operator- -> neg      binary operator- -> sub
//   operator*  -> mul (a number or a Vector2)       operator== / != -> eq / ne  copy constructor -> clone()
const L = require('../../../runtime/layout.js');
require('../../Common.js');

const f = Math.fround;

class Vector2 {
  static NAME = 'Vector2';
  static ALIAS = Vector2.NAME;

  /** Vector2() : X(0), Y(0)  /  Vector2(float aX, float aY) */
  constructor(aX = 0, aY = 0) {
    this.X = f(aX); // 00
    this.Y = f(aY); // 04
  }
  clone() { return new Vector2(this.X, this.Y); }

  /** inline Vector2& operator=(const Vector2& aOther) */
  assign(aOther) {
    if (this !== aOther) {
      this.X = aOther.X;
      this.Y = aOther.Y;
    }
    return this;
  }

  /** inline Vector2 operator+(const Vector2& aOther) const */
  add(aOther) { return new Vector2(this.X + aOther.X, this.Y + aOther.Y); }

  /** inline Vector2 operator-() const */
  neg() { return new Vector2(-this.X, -this.Y); }

  /** inline Vector2 operator-(const Vector2& aOther) const */
  sub(aOther) { return new Vector2(this.X - aOther.X, this.Y - aOther.Y); }

  /** inline Vector2 operator*(float aScalar) const  /  inline Vector2 operator*(const Vector2& aOther) const */
  mul(aOther) {
    if (aOther instanceof Vector2) return new Vector2(this.X * aOther.X, this.Y * aOther.Y);
    const aScalar = f(aOther);
    return new Vector2(this.X * aScalar, this.Y * aScalar);
  }

  /** inline bool operator==(const Vector2& aOther) const */
  eq(aOther) { return this.X === aOther.X && this.Y === aOther.Y; }

  /** inline bool operator!=(const Vector2& aOther) const */
  ne(aOther) { return !this.eq(aOther); }

  /** inline float Magnitude() const */
  Magnitude() { return f(Math.sqrt(f(f(this.X * this.X) + f(this.Y * this.Y)))); }

  /** inline void Normalize() */
  Normalize() {
    const mag = this.Magnitude();
    if (mag !== 0) { // prevent divide by zero
      const invertedMag = f(1 / mag); // invert magnitude so we only divide once
      this.X = f(this.X * invertedMag);
      this.Y = f(this.Y * invertedMag);
    }
  }

  /** inline float Dot(const Vector2& aOther) const */
  Dot(aOther) { return f(f(this.X * aOther.X) + f(this.Y * aOther.Y)); }

  /** inline float Cross(const Vector2& aOther) const */
  Cross(aOther) { return f(f(this.X * aOther.Y) - f(this.Y * aOther.X)); }
}
L.struct(Vector2, 'Vector2', {fields: {
  X: ['float', 0x00],
  Y: ['float', 0x04],
}});
L.RED4EXT_ASSERT_SIZE(Vector2, 0x8);

module.exports = {Vector2};
