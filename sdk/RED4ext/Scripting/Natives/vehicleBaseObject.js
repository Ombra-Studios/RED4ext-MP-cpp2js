'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/vehicleBaseObject.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['game/Object']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class BaseObject extends L.baseClass('game::Object', 'vehicle') {
  static NAME = "vehicleBaseObject";
  static ALIAS = "VehicleObject";
  constructor() { super(); L.zeroInit(this, BaseObject); }
}
L.struct(BaseObject, 'vehicle::BaseObject', {
  base: 'game::Object',
  fields: {
    unk240: ['uint8_t[0x25C - 0x240]', 0x240],
    isOnGround: ['bool', 0x25C],
    unk25D: ['uint8_t[0x264 - 0x25D]', 0x25D],
    acceleration: ['float', 0x264],
    deceleration: ['float', 0x268],
    unk26C: ['uint8_t[0x2AB - 0x26C]', 0x26C],
    isReversing: ['bool', 0x2AB],
    unk2AC: ['uint8_t[0x2C4 - 0x2AC]', 0x2AC],
    burnout: ['float', 0x2C4],
    unk2C8: ['uint8_t[0x3B0 - 0x2C8]', 0x2C8],
    archetype: ['Ref<AI::Archetype>', 0x3B0],
    unk3C8: ['uint8_t[0x6F2 - 0x3C8]', 0x3C8],
    isVehicleOnStateLocked: ['bool', 0x6F2],
    unk6F3: ['uint8_t[0xBC0 - 0x6F3]', 0x6F3]
  }
});
L.RED4EXT_ASSERT_SIZE(BaseObject, 0xBC0);
L.RED4EXT_ASSERT_OFFSET(BaseObject, 'isOnGround', 0x25C);
L.RED4EXT_ASSERT_OFFSET(BaseObject, 'acceleration', 0x264);
L.RED4EXT_ASSERT_OFFSET(BaseObject, 'deceleration', 0x268);
L.RED4EXT_ASSERT_OFFSET(BaseObject, 'isReversing', 0x2AB);
L.RED4EXT_ASSERT_OFFSET(BaseObject, 'burnout', 0x2C4);
L.RED4EXT_ASSERT_OFFSET(BaseObject, 'archetype', 0x3B0);
L.RED4EXT_ASSERT_OFFSET(BaseObject, 'isVehicleOnStateLocked', 0x6F2);

L.alias('vehicleBaseObject', 'vehicle::BaseObject', '');
L.alias('VehicleObject', 'vehicle::BaseObject', '');

module.exports = {vehicle: {BaseObject}};

// `using` names of the header
module.exports.vehicleBaseObject = BaseObject; // using vehicleBaseObject = vehicle::BaseObject;
module.exports.VehicleObject = BaseObject; // using VehicleObject = vehicle::BaseObject;
