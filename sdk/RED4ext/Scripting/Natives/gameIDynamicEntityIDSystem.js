'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameIDynamicEntityIDSystem.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['ent/EntityID', 'game/IGameSystem']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class IDynamicEntityIDSystem extends L.baseClass('IGameSystem', 'game') {
  static NAME = "gameIDynamicEntityIDSystem";
  static ALIAS = IDynamicEntityIDSystem.NAME;
  constructor() { super(); L.zeroInit(this, IDynamicEntityIDSystem); }
}
L.struct(IDynamicEntityIDSystem, 'game::IDynamicEntityIDSystem', {
  base: 'IGameSystem',
  vtable: {
    GetNextTransientID: 0x1A8,
    GetNextPersistableID: 0x1B0,
    sub_1B8: 0x1B8,
    sub_1C0: 0x1C0,
    sub_1C8: 0x1C8,
    sub_1D0: 0x1D0,
    sub_1D8: 0x1D8,
    sub_1E0: 0x1E0,
    sub_1E8: 0x1E8,
    sub_1F0: 0x1F0,
    sub_1F8: 0x1F8,
    sub_200: 0x200,
    sub_208: 0x208,
    sub_210: 0x210
  }
});
L.RED4EXT_ASSERT_SIZE(IDynamicEntityIDSystem, 0x48);

L.alias('IDynamicEntityIDSystem', 'game::IDynamicEntityIDSystem', '');

module.exports = {game: {IDynamicEntityIDSystem}};

// `using` names of the header
module.exports.IDynamicEntityIDSystem = IDynamicEntityIDSystem; // using IDynamicEntityIDSystem = game::IDynamicEntityIDSystem;
