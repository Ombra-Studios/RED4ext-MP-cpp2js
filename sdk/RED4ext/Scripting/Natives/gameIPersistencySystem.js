'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameIPersistencySystem.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['game/IGameSystem', 'game/PersistentID', 'game/PersistentState']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

const EntityPersistenceStatus = L.defineEnum('EntityPersistenceStatus', 'uint64_t', {NotPersisted: 0, CanBePersisted: 1, Persisted: 2});

class IPersistencySystem extends L.baseClass('IGameSystem', 'game') {
  static NAME = "gameIPersistencySystem";
  static ALIAS = "IGamePersistencySystem";
  constructor() { super(); L.zeroInit(this, IPersistencySystem); }
}
L.struct(IPersistencySystem, 'game::IPersistencySystem', {
  base: 'IGameSystem',
  vtable: {
    GetPersistentState: 0x1A8,
    sub_1B0: 0x1B0,
    sub_1B8: 0x1B8,
    sub_1C0: 0x1C0,
    ResetPersistentState: 0x1C8,
    sub_1D0: 0x1D0,
    sub_1D8: 0x1D8,
    RemoveDynamicEntityState: 0x1E0,
    GetEntityStatus: 0x1E8,
    EnableDynamicEntityPersistence: 0x1F0,
    DisableDynamicEntityPersistence: 0x1F8,
    sub_200: 0x200,
    sub_208: 0x208,
    sub_210: 0x210,
    sub_218: 0x218,
    sub_220: 0x220,
    sub_228: 0x228,
    sub_230: 0x230,
    sub_238: 0x238,
    sub_240: 0x240
  }
});
L.RED4EXT_ASSERT_SIZE(IPersistencySystem, 0x48);

L.alias('IPersistencySystem', 'game::IPersistencySystem', '');

module.exports = {EntityPersistenceStatus, game: {IPersistencySystem}};

// `using` names of the header
module.exports.IPersistencySystem = IPersistencySystem; // using IPersistencySystem = game::IPersistencySystem;
