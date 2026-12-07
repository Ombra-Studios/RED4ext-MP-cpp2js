'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldWorldID.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CString.js');
require('../../Common.js');
require('../../NativeTypes.js');

class WorldID {
  static NAME = "worldWorldID";
  static ALIAS = WorldID.NAME;
  constructor() { L.zeroInit(this, WorldID); }
}
L.struct(WorldID, 'world::WorldID', {
  fields: {
    worldPath: ['ResourcePath', 0x0],
    streamingWorldPath: ['ResourcePath', 0x8],
    worldName: ['CString', 0x10],
    unk30: ['std::uint64_t', 0x30]
  }
});
L.RED4EXT_ASSERT_SIZE(WorldID, 0x38);
L.RED4EXT_ASSERT_OFFSET(WorldID, 'worldPath', 0x0);
L.RED4EXT_ASSERT_OFFSET(WorldID, 'streamingWorldPath', 0x8);
L.RED4EXT_ASSERT_OFFSET(WorldID, 'worldName', 0x10);
L.RED4EXT_ASSERT_OFFSET(WorldID, 'unk30', 0x30);

L.alias('worldWorldID', 'world::WorldID', '');

module.exports = {world: {WorldID}};

// `using` names of the header
module.exports.worldWorldID = WorldID; // using worldWorldID = world::WorldID;
