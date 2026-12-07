'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entIPositionProvider.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../IScriptable.js');
require('./Vector3.js');

class IPositionProvider extends L.baseClass('IScriptable', 'ent') {
  static NAME = "entIPositionProvider";
  static ALIAS = "IPositionProvider";
  constructor() { super(); L.zeroInit(this, IPositionProvider); }
}
L.struct(IPositionProvider, 'ent::IPositionProvider', {
  base: 'IScriptable',
  fields: {
    worldOffset: ['Vector3', 0x40],
    unk4C: ['uint8_t[0x50 - 0x4C]', 0x4C]
  }
});
L.RED4EXT_ASSERT_SIZE(IPositionProvider, 0x50);
L.RED4EXT_ASSERT_OFFSET(IPositionProvider, 'worldOffset', 0x40);

L.alias('entIPositionProvider', 'ent::IPositionProvider', '');
L.alias('IPositionProvider', 'ent::IPositionProvider', '');

module.exports = {ent: {IPositionProvider}};

// `using` names of the header
module.exports.entIPositionProvider = IPositionProvider; // using entIPositionProvider = ent::IPositionProvider;
module.exports.IPositionProvider = IPositionProvider; // using IPositionProvider = ent::IPositionProvider;
