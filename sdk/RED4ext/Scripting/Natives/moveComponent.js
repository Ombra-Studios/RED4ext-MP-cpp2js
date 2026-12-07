'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/moveComponent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('./Vector3.js');
require('./Vector4.js');
const Generated = require('./Generated/index.js');
for (const header of ['WorldTransform', 'ent/IMoverComponent']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class Component extends L.baseClass('ent::IMoverComponent', 'move') {
  static NAME = "moveComponent";
  static ALIAS = Component.NAME;
  constructor() { super(); L.zeroInit(this, Component); }
}
L.struct(Component, 'move::Component', {
  base: 'ent::IMoverComponent',
  fields: {
    unk90: ['uint8_t[0x1C0 - 0x90]', 0x90],
    worldTransform: ['WorldTransform', 0x1C0],
    unk1E0: ['uint8_t[0x1E8 - 0x1E0]', 0x1E0],
    position: ['Vector4', 0x1E8],
    unk1F8: ['uint8_t[0x220 - 0x1F8]', 0x1F8],
    speed: ['Vector3', 0x220],
    deltaFrame: ['float', 0x22C],
    unk230: ['uint8_t[0x2C0 - 0x230]', 0x230]
  }
});
L.RED4EXT_ASSERT_SIZE(Component, 0x2C0);
L.RED4EXT_ASSERT_OFFSET(Component, 'worldTransform', 0x1C0);
L.RED4EXT_ASSERT_OFFSET(Component, 'position', 0x1E8);
L.RED4EXT_ASSERT_OFFSET(Component, 'speed', 0x220);
L.RED4EXT_ASSERT_OFFSET(Component, 'deltaFrame', 0x22C);

L.alias('moveComponent', 'move::Component', '');

module.exports = {move: {Component}};

// `using` names of the header
module.exports.moveComponent = Component; // using moveComponent = move::Component;
