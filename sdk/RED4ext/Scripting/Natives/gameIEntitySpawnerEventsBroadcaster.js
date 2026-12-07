'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameIEntitySpawnerEventsBroadcaster.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
const {Callback} = require('../../Callback.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['ent/EntityID', 'game/EntitySpawnerEventType', 'game/IGameSystem']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class IEntitySpawnerEventsBroadcaster extends L.baseClass('IGameSystem', 'game') {
  static NAME = "gameIEntitySpawnerEventsBroadcaster";
  static ALIAS = "IEntitySpawnerEventsBroadcaster";
  constructor() { super(); L.zeroInit(this, IEntitySpawnerEventsBroadcaster); }
}
L.struct(IEntitySpawnerEventsBroadcaster, 'game::IEntitySpawnerEventsBroadcaster', {
  base: 'IGameSystem',
  vtable: {
    RegisterListener: 0x1A8,
    UnregisterListener: 0x1B0,
    sub_1B8: 0x1B8,
    sub_1C0: 0x1C0,
    sub_1C8: 0x1C8
  }
});
L.RED4EXT_ASSERT_SIZE(IEntitySpawnerEventsBroadcaster, 0x48);

L.alias('game::EntitySpawnerCallback', 'Callback<void(*)(EntitySpawnerEventType, EntityID, EntityID, EntityStub*), 32>', 'game');

// using EntitySpawnerCallback = Callback<void (*)(EntitySpawnerEventType, EntityID, EntityID, EntityStub*), 32>;
const EntitySpawnerCallback = Callback.of(32);

module.exports = {game: {IEntitySpawnerEventsBroadcaster, EntitySpawnerCallback}};
