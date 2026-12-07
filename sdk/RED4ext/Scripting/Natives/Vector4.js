'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/Vector4.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The members are `float`: every result is rounded to single precision (Math.fround) where C++ rounds it.
//   operator=  -> assign    operator+ / += -> add / iadd    unary operator- -> neg    operator- / -= -> sub / isub
//   operator* / *= -> mul / imul    operator/ and /= -> div / idiv   (a number or a Vector4)
//   operator== / != -> eq / ne      copy constructor -> clone()
// `Vector4 * Quaternion` (the free operator of Quaternion.hpp) is added to mul() by Quaternion.js.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const {Vector3} = require('./Vector3.js'); // Scripting/Natives/Generated/Vector3.hpp includes the hand-written header

const f = Math.fround;
const min = (a, b) => b < a ? b : a; // std::min
const max = (a, b) => a < b ? b : a; // std::max

class Vector4 {
  static NAME = 'Vector4';
  static ALIAS = Vector4.NAME;

  /**
   * Vector4() : X(0), Y(0), Z(0), W(0)
   * Vector4(float aX, float aY, float aZ, float aW)
   * Vector4(const Vector3& aOther, float aW = 1.0)
   */
  constructor(aX = 0, aY = 0, aZ = 0, aW = 0) {
    if (aX instanceof Vector3) {
      const aOther = aX;
      aW = arguments.length > 1 ? aY : 1.0;
      aX = aOther.X; aY = aOther.Y; aZ = aOther.Z;
    }
    this.X = f(aX); // 00
    this.Y = f(aY); // 04
    this.Z = f(aZ); // 08
    this.W = f(aW); // 0C
  }
  clone() { return new Vector4(this.X, this.Y, this.Z, this.W); }

  /** inline Vector4& operator=(const Vector4& aOther) */
  assign(aOther) {
    if (this !== aOther) {
      this.X = aOther.X;
      this.Y = aOther.Y;
      this.Z = aOther.Z;
      this.W = aOther.W;
    }
    return this;
  }

  /** inline Vector4 operator+(const Vector4& aOther) const */
  add(aOther) { return new Vector4(this.X + aOther.X, this.Y + aOther.Y, this.Z + aOther.Z, this.W + aOther.W); }

  /** inline Vector4& operator+=(const Vector4& aOther) */
  iadd(aOther) {
    if (this !== aOther) {
      this.X = f(this.X + aOther.X);
      this.Y = f(this.Y + aOther.Y);
      this.Z = f(this.Z + aOther.Z);
      this.W = f(this.W + aOther.W);
    }
    return this;
  }

  /** inline Vector4 operator-() const */
  neg() { return new Vector4(-this.X, -this.Y, -this.Z, -this.W); }

  /** inline Vector4 operator-(const Vector4& aOther) const */
  sub(aOther) { return new Vector4(this.X - aOther.X, this.Y - aOther.Y, this.Z - aOther.Z, this.W - aOther.W); }

  /** inline Vector4& operator-=(const Vector4& aOther) */
  isub(aOther) {
    if (this !== aOther) {
      this.X = f(this.X - aOther.X);
      this.Y = f(this.Y - aOther.Y);
      this.Z = f(this.Z - aOther.Z);
      this.W = f(this.W - aOther.W);
    }
    return this;
  }

  /** inline Vector4 operator*(float aScalar) const  /  inline Vector4 operator*(const Vector4& aOther) const */
  mul(aOther) {
    if (aOther instanceof Vector4) return new Vector4(this.X * aOther.X, this.Y * aOther.Y, this.Z * aOther.Z, this.W * aOther.W);
    const aScalar = f(aOther);
    return new Vector4(this.X * aScalar, this.Y * aScalar, this.Z * aScalar, this.W * aScalar);
  }

  /** inline Vector4& operator*=(float aScalar)  /  inline Vector4& operator*=(const Vector4& aOther) */
  imul(aOther) {
    if (aOther instanceof Vector4) {
      if (this !== aOther) {
        this.X = f(this.X * aOther.X);
        this.Y = f(this.Y * aOther.Y);
        this.Z = f(this.Z * aOther.Z);
        this.W = f(this.W * aOther.W);
      }
      return this;
    }
    const aScalar = f(aOther);
    this.X = f(this.X * aScalar);
    this.Y = f(this.Y * aScalar);
    this.Z = f(this.Z * aScalar);
    this.W = f(this.W * aScalar);
    return this;
  }

  /** inline Vector4 operator/(float aScalar) const  /  inline Vector4 operator/(const Vector4& aOther) const */
  div(aOther) {
    if (aOther instanceof Vector4) return new Vector4(this.X / aOther.X, this.Y / aOther.Y, this.Z / aOther.Z, this.W / aOther.W);
    const aScalar = f(aOther);
    return new Vector4(this.X / aScalar, this.Y / aScalar, this.Z / aScalar, this.W / aScalar);
  }

  /** inline Vector4& operator/=(float aScalar)  /  inline Vector4& operator/=(const Vector4& aOther) */
  idiv(aOther) {
    if (aOther instanceof Vector4) {
      if (this !== aOther) {
        this.X = f(this.X / aOther.X);
        this.Y = f(this.Y / aOther.Y);
        this.Z = f(this.Z / aOther.Z);
        this.W = f(this.W / aOther.W);
      }
      return this;
    }
    const aScalar = f(aOther);
    this.X = f(this.X / aScalar);
    this.Y = f(this.Y / aScalar);
    this.Z = f(this.Z / aScalar);
    this.W = f(this.W / aScalar);
    return this;
  }

  /** inline bool operator==(const Vector4& aOther) const */
  eq(aOther) { return this.X === aOther.X && this.Y === aOther.Y && this.Z === aOther.Z && this.W === aOther.W; }

  /** inline bool operator!=(const Vector4& aOther) const */
  ne(aOther) { return !this.eq(aOther); }

  /** inline float Magnitude() const */
  Magnitude() {
    return f(Math.sqrt(f(f(f(f(this.X * this.X) + f(this.Y * this.Y)) + f(this.Z * this.Z)) + f(this.W * this.W))));
  }

  /** inline Vector4 Normalized() const */
  Normalized() {
    const mag = this.Magnitude();
    return mag !== 0 ? this.div(mag) : this.clone();
  }

  /** inline void Normalize() */
  Normalize() {
    const mag = this.Magnitude();
    if (mag !== 0) { // prevent divide by zero
      const invertedMag = f(1 / mag); // invert magnitude so we only divide once
      this.X = f(this.X * invertedMag);
      this.Y = f(this.Y * invertedMag);
      this.Z = f(this.Z * invertedMag);
      this.W = f(this.W * invertedMag);
    }
  }

  /** inline float Dot(const Vector4& aOther) const */
  Dot(aOther) { return f(f(f(f(this.X * aOther.X) + f(this.Y * aOther.Y)) + f(this.Z * aOther.Z)) + f(this.W * aOther.W)); }

  /** inline Vector4 Cross(const Vector4& aOther) const */
  Cross(aOther) {
    return new Vector4(
      f(this.Y * aOther.Z) - f(this.Z * aOther.Y), f(this.Z * aOther.X) - f(this.X * aOther.Z), f(this.X * aOther.Y) - f(this.Y * aOther.X),
      0 // W is ignored for cross of Vector4
    );
  }

  /** inline Vector4 Min(const Vector4& aOther) const */
  Min(aOther) { return new Vector4(min(this.X, aOther.X), min(this.Y, aOther.Y), min(this.Z, aOther.Z), min(this.W, aOther.W)); }

  /** inline Vector4 Max(const Vector4& aOther) const */
  Max(aOther) { return new Vector4(max(this.X, aOther.X), max(this.Y, aOther.Y), max(this.Z, aOther.Z), max(this.W, aOther.W)); }

  /** inline Vector3 AsVector3() const */
  AsVector3() { return new Vector3(this.X, this.Y, this.Z); }
}
L.struct(Vector4, 'Vector4', {fields: {
  X: ['float', 0x00],
  Y: ['float', 0x04],
  Z: ['float', 0x08],
  W: ['float', 0x0C],
}});
L.RED4EXT_ASSERT_SIZE(Vector4, 0x10);

module.exports = {Vector4};
