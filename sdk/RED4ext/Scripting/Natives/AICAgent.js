'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/AICAgent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['AI/behavior/Instance', 'game/Component']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CAgent extends L.baseClass('game::Component', 'AI') {
  static NAME = "AICAgent";
  static ALIAS = "AIComponent";
  constructor() { super(); L.zeroInit(this, CAgent); }
}
L.struct(CAgent, 'AI::CAgent', {
  base: 'game::Component',
  fields: {
    unkA8: ['uint8_t[0xE0 - 0xA8]', 0xA8],
    instance: ['behavior::Instance', 0xE0],
    unk1C8: ['uint8_t[0x4F0 - 0x1C8]', 0x1C8]
  }
});
L.RED4EXT_ASSERT_SIZE(CAgent, 0x4F0);
L.RED4EXT_ASSERT_OFFSET(CAgent, 'instance', 0xE0);

L.alias('AICAgent', 'AI::CAgent', '');
L.alias('AIComponent', 'AI::CAgent', '');

module.exports = {AI: {CAgent}};

// `using` names of the header
module.exports.AICAgent = CAgent; // using AICAgent = AI::CAgent;
module.exports.AIComponent = CAgent; // using AIComponent = AI::CAgent;
