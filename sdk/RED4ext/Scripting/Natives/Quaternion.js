'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/Quaternion.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The members are `float`: every result is rounded to single precision (Math.fround) where C++ rounds it.
//   operator* -> mul (a Quaternion, a Vector4 or a number)      operator/ -> div      copy constructor -> clone()
//   inline Vector4 operator*(const Vector4& aVector, const Quaternion& aQuaternion)  (a free function upstream)
//       -> aVector.mul(aQuaternion): this module adds the Quaternion case to Vector4.prototype.mul.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const {Vector3} = require('./Vector3.js');
const {Vector4} = require('./Vector4.js'); // Scripting/Natives/Generated/Vector4.hpp includes the hand-written header

const f = Math.fround;

class Quaternion {
  static NAME = 'Quaternion';
  static ALIAS = Quaternion.NAME;

  /** Quaternion() : i(0), j(0), k(0), r(1)  /  Quaternion(float aI, float aJ, float aK, float aR) */
  constructor(aI = 0, aJ = 0, aK = 0, aR = 1) {
    this.i = f(aI); // 00
    this.j = f(aJ); // 04
    this.k = f(aK); // 08
    this.r = f(aR); // 0C
  }
  clone() { return new Quaternion(this.i, this.j, this.k, this.r); }

  /**
   * inline Quaternion operator*(const Quaternion& aOther) const
   * inline Vector4 operator*(const Vector4& aVector) const
   * inline Quaternion operator*(const float aScalar) const
   */
  mul(aOther) {
    if (aOther instanceof Quaternion) {
      const {i, j, k, r} = this;
      return new Quaternion(
        f(f(f(f(r * aOther.i) + f(i * aOther.r)) + f(j * aOther.k)) - f(k * aOther.j)),
        f(f(f(f(r * aOther.j) + f(j * aOther.r)) + f(k * aOther.i)) - f(i * aOther.k)),
        f(f(f(f(r * aOther.k) + f(k * aOther.r)) + f(i * aOther.j)) - f(j * aOther.i)),
        f(f(f(f(r * aOther.r) - f(i * aOther.i)) - f(j * aOther.j)) - f(k * aOther.k)));
    }
    if (aOther instanceof Vector4) return this.Transform(aOther);
    const aScalar = f(aOther);
    return new Quaternion(this.i * aScalar, this.j * aScalar, this.k * aScalar, this.r * aScalar);
  }

  /** inline Quaternion operator/(const float aScalar) const */
  div(aScalar) {
    aScalar = f(aScalar);
    return new Quaternion(this.i / aScalar, this.j / aScalar, this.k / aScalar, this.r / aScalar);
  }

  /** inline Vector4 Transform(const Vector4& aVector) const */
  Transform(aVector) {
    const q = this.Normalized().AsVector4();
    const t = q.Cross(aVector).mul(2.0);            // t = 2 * (q x v)
    return aVector.add(t.mul(q.W)).add(q.Cross(t)); // v + (w * t) + (q x t)
  }

  /** inline Quaternion Normalized() const */
  Normalized() {
    const mag = this.Magnitude();
    return mag !== 0 ? this.mul(f(1.0 / mag)) : this.clone();
  }

  /** inline float MagnitudeSquared() const */
  MagnitudeSquared() {
    return f(f(f(f(this.i * this.i) + f(this.j * this.j)) + f(this.k * this.k)) + f(this.r * this.r));
  }

  /** inline float Magnitude() const */
  Magnitude() { return f(Math.sqrt(this.MagnitudeSquared())); }

  /** inline Quaternion Conjugate() const */
  Conjugate() { return new Quaternion(-this.i, -this.j, -this.k, this.r); }

  /** inline Quaternion Inverse() const */
  Inverse() { return this.Conjugate().mul(f(1.0 / this.MagnitudeSquared())); }

  /** inline Vector3 AxisX() const */
  AxisX() {
    const {i, j, k, r} = this;
    return new Vector3(
      f(1.0 - f(2.0 * f(f(j * j) + f(k * k)))),
      f(2.0 * f(f(i * j) + f(r * k))),
      f(2.0 * f(f(i * k) - f(r * j))));
  }

  /** inline Vector3 AxisY() const */
  AxisY() {
    const {i, j, k, r} = this;
    return new Vector3(
      f(2.0 * f(f(i * j) - f(r * k))),
      f(1.0 - f(2.0 * f(f(i * i) + f(k * k)))),
      f(2.0 * f(f(j * k) + f(r * i))));
  }

  /** inline Vector3 AxisZ() const */
  AxisZ() {
    const {i, j, k, r} = this;
    return new Vector3(
      f(2.0 * f(f(i * k) + f(r * j))),
      f(2.0 * f(f(j * k) - f(r * i))),
      f(1.0 - f(2.0 * f(f(i * i) + f(j * j)))));
  }

  /** inline Vector4 AsVector4() const */
  AsVector4() { return new Vector4(this.i, this.j, this.k, this.r); }
}
L.struct(Quaternion, 'Quaternion', {align: 0x10, fields: {
  i: ['float', 0x00],
  j: ['float', 0x04],
  k: ['float', 0x08],
  r: ['float', 0x0C],
}});
L.RED4EXT_ASSERT_SIZE(Quaternion, 0x10);

// inline Vector4 operator*(const Vector4& aVector, const Quaternion& aQuaternion) { return aQuaternion.Transform(aVector); }
const vectorMul = Vector4.prototype.mul;
Vector4.prototype.mul = function mul(aOther) {
  if (aOther instanceof Quaternion) return aOther.Transform(this);
  return vectorMul.call(this, aOther);
};

module.exports = {Quaternion};
