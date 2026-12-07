'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/Transform.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   Transform(const Vector3&, const Quaternion&) / Transform(const Vector4&, const Quaternion&): by the first argument
//   operator* -> mul      operator*= -> imul (it returns a copy of *this upstream, by value)      copy -> clone()
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const {Quaternion} = require('./Quaternion.js'); // Scripting/Natives/Generated/Quaternion.hpp includes the hand-written header
const {Vector3} = require('./Vector3.js');
const {Vector4} = require('./Vector4.js');       // Scripting/Natives/Generated/Vector4.hpp

class Transform {
  static NAME = 'Transform';
  static ALIAS = Transform.NAME;

  /**
   * Transform() = default;
   * Transform(const Vector3& aPosition, const Quaternion& aOrientation)   : position(aPosition, 0), orientation(aOrientation)
   * Transform(const Vector4& aPosition, const Quaternion& aOrientation)   : position(aPosition), orientation(aOrientation) { position.W = 0; }
   */
  constructor(aPosition, aOrientation) {
    if (aPosition === undefined) {
      this.position = new Vector4();       // 00
      this.orientation = new Quaternion(); // 10
    } else if (aPosition instanceof Vector3) {
      this.position = new Vector4(aPosition, 0);
      this.orientation = aOrientation.clone();
    } else {
      this.position = aPosition.clone();
      this.orientation = aOrientation.clone();
      this.position.W = 0;
    }
  }
  clone() {
    const copy = new Transform();
    copy.position.assign(this.position);
    copy.orientation = this.orientation.clone();
    return copy;
  }

  /** inline Transform operator*(const Transform& aOther) const */
  mul(aOther) {
    const finalOrientation = aOther.orientation.mul(this.orientation).Normalized();
    const finalPosition = aOther.orientation.mul(this.position).add(aOther.position);
    return new Transform(finalPosition, finalOrientation);
  }

  /** inline Transform operator*=(const Transform& aOther) */
  imul(aOther) {
    if (this !== aOther) {
      this.orientation = aOther.orientation.mul(this.orientation).Normalized();
      this.position.assign(aOther.orientation.mul(this.position).add(aOther.position));
    }
    return this.clone(); // return *this;  (returned by value)
  }

  /** inline Transform Inverse() const */
  Inverse() {
    const inverseOrientation = this.orientation.Conjugate();
    const inversePosition = inverseOrientation.mul(this.position.neg());
    return new Transform(inversePosition, inverseOrientation);
  }
}
L.struct(Transform, 'Transform', {align: 0x10, fields: {
  position: ['Vector4', 0x00],
  orientation: ['Quaternion', 0x10],
}});
L.RED4EXT_ASSERT_SIZE(Transform, 0x20);

module.exports = {Transform};
