'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameGameSessionDesc.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   game::MainQuestData is an aggregate: new MainQuestData({questPathValid: true}); copy -> clone()
//   implicit copy constructor of game::GameSessionDesc -> clone()
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../NativeTypes.js');
require('./worldWorldID.js');
const Generated = require('./Generated/index.js');
for (const header of ['game/PlayerSpawnParams', 'game/ui/CharacterCustomizationState']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class MainQuestData {
  constructor(aInit) { L.init(this, MainQuestData, aInit); }
  clone() { return new MainQuestData(this); }
}
L.struct(MainQuestData, 'game::MainQuestData', {
  fields: {
    questPath: ['ResourcePath', 0x0],
    questPathValid: ['bool', 0x8],
    additionalContentId: ['CName', 0x10]
  }
});
L.RED4EXT_ASSERT_SIZE(MainQuestData, 0x18);
L.RED4EXT_ASSERT_OFFSET(MainQuestData, 'questPath', 0x0);
L.RED4EXT_ASSERT_OFFSET(MainQuestData, 'questPathValid', 0x8);
L.RED4EXT_ASSERT_OFFSET(MainQuestData, 'additionalContentId', 0x10);

class GameSessionDesc {
  static NAME = "gameGameSessionDesc";
  static ALIAS = GameSessionDesc.NAME;

  /**
   * GameSessionDesc()
   *     : unk38(true), unk3C(), unk40(7u), unk44(257u), unk48(), unk4C(), unk50(), unk58(), unk60(), unk68(-1),
   *       saveName(), unk90(), unkB0(), unkD0(), unkD8(), playerSpawnParams(), unk150(), unk158(), mainQuests(),
   *       questsFromMainGameDefinitions(), unk180(), unk188(), unk190(), characterCustomizationState(), unk1A8(),
   *       unk1A9(), unk1AA(), unk1AB(), saveMetadataRelativePath()
   */
  constructor() {
    L.zeroInit(this, GameSessionDesc); // the initialiser list value-initialises every member; worldId is default-constructed
    this.unk38 = true; // 38, Seems to need to be true to load into session
    this.unk40 = 7;    // 40, Set to 7 in game ctor
    this.unk44 = 257;  // 44, Set to 257 in game ctor
    this.unk68 = -1;   // 68

    this.playerSpawnParams.spawnPoint.orientation.r = 1.0; // Game ctor does this
  }
  clone() { return L.cloneOf(this); }
}
L.struct(GameSessionDesc, 'game::GameSessionDesc', {
  fields: {
    worldId: ['world::WorldID', 0x0],
    unk38: ['bool', 0x38],
    unk3C: ['uint32_t', 0x3C],
    unk40: ['uint32_t', 0x40],
    unk44: ['uint32_t', 0x44],
    unk48: ['bool', 0x48],
    unk4C: ['uint32_t', 0x4C],
    unk50: ['uint64_t', 0x50],
    unk58: ['uint64_t', 0x58],
    unk60: ['uint64_t', 0x60],
    unk68: ['int32_t', 0x68],
    saveName: ['CString', 0x70],                 // 70 - QuickSave-1
    unk90: ['CString', 0x90],
    unkB0: ['CString', 0xB0],
    unkD0: ['uint64_t', 0xD0],
    unkD8: ['uint64_t', 0xD8],
    playerSpawnParams: ['PlayerSpawnParams', 0xE0],
    unk150: ['uint64_t', 0x150],
    unk158: ['uint64_t', 0x158],
    mainQuests: ['DynArray<MainQuestData>', 0x160],
    questsFromMainGameDefinitions: ['DynArray<DynArray<MainQuestData>>', 0x170], // 170, Filled with quests from ep1\quest\ep1.gamedef and
    unk180: ['uint64_t', 0x180],
    unk188: ['uint64_t', 0x188],
    unk190: ['uint64_t', 0x190],
    characterCustomizationState: ['Handle<game::ui::CharacterCustomizationState>', 0x198],
    unk1A8: ['bool', 0x1A8],
    unk1A9: ['bool', 0x1A9],
    unk1AA: ['bool', 0x1AA],
    unk1AB: ['bool', 0x1AB],
    saveMetadataRelativePath: ['CString', 0x1B0] // 1B0 - QuickSave-1/metadata.9.json
  }
});
L.RED4EXT_ASSERT_SIZE(GameSessionDesc, 0x1D0);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'worldId', 0x0);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'unk58', 0x58);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'unk60', 0x60);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'saveName', 0x70);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'unk90', 0x90);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'unkB0', 0xB0);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'unkD0', 0xD0);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'unkD8', 0xD8);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'playerSpawnParams', 0xE0);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'mainQuests', 0x160);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'questsFromMainGameDefinitions', 0x170);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'characterCustomizationState', 0x198);
L.RED4EXT_ASSERT_OFFSET(GameSessionDesc, 'saveMetadataRelativePath', 0x1B0);

// using gameGameSessionDesc = game::GameSessionDesc;
L.alias('gameGameSessionDesc', 'game::GameSessionDesc', '');

module.exports = {game: {MainQuestData, GameSessionDesc}, gameGameSessionDesc: GameSessionDesc};
