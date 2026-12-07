'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkWorldLayer.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Memory/SharedPtr.js');
const Generated = require('./Generated/index.js');
for (const header of ['ink/Layer']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class WorldLayer extends L.baseClass('ink::Layer', 'ink') {
  static NAME = "inkWorldLayer";
  static ALIAS = WorldLayer.NAME;
  constructor() { super(); L.zeroInit(this, WorldLayer); }
}
L.struct(WorldLayer, 'ink::WorldLayer', {
  base: 'ink::Layer',
  fields: {
    unk150: ['SharedSpinLock', 0x150],
    unk158: ['DynArray<void*>', 0x158],
    unk168: ['SharedSpinLock', 0x168],
    components: ['DynArray<SharedPtr<IWidgetComponentWrapper>>', 0x170],
    unk180: ['uint8_t[0x1B8 - 0x180]', 0x180]
  }
});
L.RED4EXT_ASSERT_SIZE(WorldLayer, 0x1B8);

module.exports = {ink: {WorldLayer}};
