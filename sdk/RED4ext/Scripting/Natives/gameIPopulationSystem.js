'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameIPopulationSystem.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['ent/Entity', 'ent/EntityID', 'game/IGameSystem']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

const PopulationEntityPriority = L.defineEnum('PopulationEntityPriority', 'uint8_t', {Quest: 0, Community: 1, Crowd: 2});

class PopulationEntityRegisterRequest {
  constructor() { L.zeroInit(this, PopulationEntityRegisterRequest); }
}
L.struct(PopulationEntityRegisterRequest, 'PopulationEntityRegisterRequest', {
  fields: {
    entityID: ['EntityID', 0x0],
    appearanceName: ['CName', 0x8],
    priority: ['PopulationEntityPriority', 0x10],
    unk11: ['uint8_t', 0x11],
    alwaysSpawned: ['bool', 0x12],
    spawnInView: ['bool', 0x13],
    prefetchAppearance: ['bool', 0x14],
    unk15: ['bool', 0x15],
    unk18: ['void*', 0x18],
    unk20: ['void*', 0x20]
  }
});
L.RED4EXT_ASSERT_SIZE(PopulationEntityRegisterRequest, 0x28);
L.RED4EXT_ASSERT_OFFSET(PopulationEntityRegisterRequest, 'entityID', 0x0);
L.RED4EXT_ASSERT_OFFSET(PopulationEntityRegisterRequest, 'appearanceName', 0x8);
L.RED4EXT_ASSERT_OFFSET(PopulationEntityRegisterRequest, 'alwaysSpawned', 0x12);
L.RED4EXT_ASSERT_OFFSET(PopulationEntityRegisterRequest, 'unk18', 0x18);

class IPopulationSystem extends L.baseClass('IGameSystem', 'game') {
  static NAME = "gameIPopulationSystem";
  static ALIAS = IPopulationSystem.NAME;
  constructor() { super(); L.zeroInit(this, IPopulationSystem); }
}
L.struct(IPopulationSystem, 'game::IPopulationSystem', {
  base: 'IGameSystem',
  vtable: {
    FindEntity: 0x1A8,
    sub_1B0: 0x1B0,
    sub_1B8: 0x1B8,
    sub_1C0: 0x1C0,
    IsSpawning: 0x1C8,
    sub_1D0: 0x1D0,
    sub_1D8: 0x1D8,
    sub_1E0: 0x1E0,
    RegisterEntity: 0x1E8,
    RemoveEntity: 0x1F0,
    sub_1F8: 0x1F8,
    sub_200: 0x200,
    sub_208: 0x208,
    sub_210: 0x210,
    sub_218: 0x218,
    sub_220: 0x220,
    sub_228: 0x228,
    sub_230: 0x230,
    sub_238: 0x238,
    sub_240: 0x240,
    sub_248: 0x248,
    sub_250: 0x250,
    sub_258: 0x258,
    sub_260: 0x260,
    sub_268: 0x268,
    sub_270: 0x270,
    sub_278: 0x278,
    sub_280: 0x280,
    sub_288: 0x288,
    sub_290: 0x290,
    sub_298: 0x298,
    sub_2A0: 0x2A0,
    sub_2A8: 0x2A8,
    sub_2B0: 0x2B0,
    sub_2B8: 0x2B8,
    sub_2C0: 0x2C0,
    sub_2C8: 0x2C8,
    sub_2D0: 0x2D0,
    sub_2D8: 0x2D8,
    sub_2E0: 0x2E0,
    sub_2E8: 0x2E8,
    sub_2F0: 0x2F0,
    sub_2F8: 0x2F8,
    sub_300: 0x300,
    sub_308: 0x308,
    sub_310: 0x310
  }
});
L.RED4EXT_ASSERT_SIZE(IPopulationSystem, 0x48);

L.alias('IPopulationSystem', 'game::IPopulationSystem', '');

module.exports = {PopulationEntityPriority, PopulationEntityRegisterRequest, game: {IPopulationSystem}};

// `using` names of the header
module.exports.IPopulationSystem = IPopulationSystem; // using IPopulationSystem = game::IPopulationSystem;
