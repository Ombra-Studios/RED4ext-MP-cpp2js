'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entIPlacedComponent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Handle.js');
const Generated = require('./Generated/index.js');
for (const header of ['WorldTransform', 'ent/IComponent']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class IPlacedComponent extends L.baseClass('ent::IComponent', 'ent') {
  static NAME = "entIPlacedComponent";
  static ALIAS = "IPlacedComponent";
  constructor() { super(); L.zeroInit(this, IPlacedComponent); }
}
L.struct(IPlacedComponent, 'ent::IPlacedComponent', {
  base: 'ent::IComponent',
  align: 0x10,
  fields: {
    parentTransform: ['Handle<ent::ITransformBinding>', 0x90],
    unkA0: ['uint8_t[0xC0 - 0xA0]', 0xA0],
    localTransform: ['WorldTransform', 0xC0],
    worldTransform: ['WorldTransform', 0xE0],
    unkE0: ['uint8_t[0x120 - 0x100]', 0x100]
  }
});
L.RED4EXT_ASSERT_SIZE(IPlacedComponent, 0x120);

L.alias('entIPlacedComponent', 'ent::IPlacedComponent', '');
L.alias('IPlacedComponent', 'ent::IPlacedComponent', '');

module.exports = {ent: {IPlacedComponent}};

// `using` names of the header
module.exports.entIPlacedComponent = IPlacedComponent; // using entIPlacedComponent = ent::IPlacedComponent;
module.exports.IPlacedComponent = IPlacedComponent; // using IPlacedComponent = ent::IPlacedComponent;
