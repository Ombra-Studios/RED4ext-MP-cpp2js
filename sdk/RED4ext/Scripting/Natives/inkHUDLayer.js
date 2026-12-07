'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkHUDLayer.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../JobQueue.js');
const Generated = require('./Generated/index.js');
for (const header of ['ink/FullScreenLayer']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class HUDLayer extends L.baseClass('ink::FullScreenLayer', 'ink') {
  static NAME = "inkHUDLayer";
  static ALIAS = HUDLayer.NAME;
  constructor() { super(); L.zeroInit(this, HUDLayer); }
}
L.struct(HUDLayer, 'ink::HUDLayer', {
  base: 'ink::FullScreenLayer',
  align: 0x10,
  fields: {
    entries: ['DynArray<HudWidgetSpawnEntry>', 0x150],
    sceneTier: ['uint64_t', 0x160],
    gameContext: ['uint32_t', 0x168],
    resource: ['Ref<HudEntriesResource>', 0x170],
    definition: ['HUDLayerDefinition*', 0x188],
    spawningJob: ['JobHandle', 0x190],
    spawningLock: ['SharedSpinLock', 0x198],
    unk199: ['uint8_t[0x200 - 0x199]', 0x199]
  }
});
L.RED4EXT_ASSERT_SIZE(HUDLayer, 0x200);
L.RED4EXT_ASSERT_OFFSET(HUDLayer, 'entries', 0x150);
L.RED4EXT_ASSERT_OFFSET(HUDLayer, 'definition', 0x188);
L.RED4EXT_ASSERT_OFFSET(HUDLayer, 'spawningLock', 0x198);

module.exports = {ink: {HUDLayer}};
