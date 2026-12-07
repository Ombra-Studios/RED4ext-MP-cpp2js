'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/questICharacterConditionType.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['game/EntityReference', 'quest/IConditionType']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class ICharacterConditionType extends L.baseClass('quest::IConditionType', 'quest') {
  static NAME = "questICharacterConditionType";
  static ALIAS = ICharacterConditionType.NAME;
  constructor() { super(); L.zeroInit(this, ICharacterConditionType); }
}
L.struct(ICharacterConditionType, 'quest::ICharacterConditionType', {
  base: 'quest::IConditionType',
  fields: {
    objectRef: ['game::EntityReference', 0x38],
    isPlayer: ['bool', 0x70],
    unk71: ['uint8_t[0x78 - 0x71]', 0x71]
  }
});
L.RED4EXT_ASSERT_SIZE(ICharacterConditionType, 0x78);

L.alias('questICharacterConditionType', 'quest::ICharacterConditionType', '');

module.exports = {quest: {ICharacterConditionType}};

// `using` names of the header
module.exports.questICharacterConditionType = ICharacterConditionType; // using questICharacterConditionType = quest::ICharacterConditionType;
