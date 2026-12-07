'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameIGameSystem.hpp + gameIGameSystem-inl.hpp
// (src/Scripting/Natives/gameIGameSystem.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Every virtual has the default body of the -inl.hpp: the parameters are unused, OnBeforeGameSave returns 0,
// OnGameRestored returns true and IsSavingLocked value-initialises the lock (`*aLock = {}`) and returns it.
const L = require('../../../runtime/layout.js');
const {assign} = require('../../../runtime/value.js');
const {RED4EXT_UNUSED_PARAMETER} = require('../../Common.js');
require('./IUpdatableSystem.js');

class IGameSystem extends L.baseClass('IUpdatableSystem', 'game') {
  static NAME = "gameIGameSystem";
  static ALIAS = "IGameSystem";
  constructor() { super(); L.zeroInit(this, IGameSystem); }
  /** virtual void OnWorldAttached(world::RuntimeScene* aScene); // 110 */
  OnWorldAttached(aScene) { RED4EXT_UNUSED_PARAMETER(aScene); }
  /** virtual void OnBeforeWorldDetach(world::RuntimeScene* aScene); // 118 */
  OnBeforeWorldDetach(aScene) { RED4EXT_UNUSED_PARAMETER(aScene); }
  /** virtual void OnWorldDetached(world::RuntimeScene* aScene); // 120 */
  OnWorldDetached(aScene) { RED4EXT_UNUSED_PARAMETER(aScene); }
  /** virtual void OnAfterWorldDetach(); // 128 */
  OnAfterWorldDetach() {}
  /** virtual uint32_t OnBeforeGameSave(const JobGroup& aJobGroup, void* a2); // 130 */
  OnBeforeGameSave(aJobGroup, a2) {
    RED4EXT_UNUSED_PARAMETER(aJobGroup);
    RED4EXT_UNUSED_PARAMETER(a2);

    return 0;
  }
  /** virtual void OnGameSave(void* aStream); // 138 */
  OnGameSave(aStream) { RED4EXT_UNUSED_PARAMETER(aStream); }
  /** virtual void OnAfterGameSave(); // 140 */
  OnAfterGameSave() {}
  /** virtual void OnGameLoad(const JobGroup& aJobGroup, bool& aSuccess, void* aStream); // 148 */
  OnGameLoad(aJobGroup, aSuccess, aStream) {
    RED4EXT_UNUSED_PARAMETER(aJobGroup);
    RED4EXT_UNUSED_PARAMETER(aSuccess);
    RED4EXT_UNUSED_PARAMETER(aStream);
  }
  /** virtual bool OnGameRestored(); // 150 */
  OnGameRestored() { return true; }
  /** virtual void OnGamePrepared(); // 158 */
  OnGamePrepared() {}
  /** virtual void OnGamePaused(); // 160 */
  OnGamePaused() {}
  /** virtual void OnGameResumed(); // 168 */
  OnGameResumed() {}
  /** virtual void* IsSavingLocked(SaveLock* aLock, bool a2); // 170 */
  IsSavingLocked(aLock, a2) {
    RED4EXT_UNUSED_PARAMETER(a2);

    assign(aLock, new SaveLock()); // *aLock = {};
    return aLock;
  }
  /** virtual void OnStreamingWorldLoaded(world::RuntimeScene* aScene, uint64_t a2, const JobGroup& aJobGroup); // 178 */
  OnStreamingWorldLoaded(aScene, a2, aJobGroup) {
    RED4EXT_UNUSED_PARAMETER(aScene);
    RED4EXT_UNUSED_PARAMETER(a2);
    RED4EXT_UNUSED_PARAMETER(aJobGroup);
  }
  /** virtual void sub_180(); // 180 */
  sub_180() {}
  /** virtual void sub_188(); // 188 */
  sub_188() {}
  /** virtual void sub_190(void* a1); // 190 */
  sub_190(a1) { RED4EXT_UNUSED_PARAMETER(a1); }
  /** virtual void sub_198(); // 198 */
  sub_198() {}
  /** virtual void OnInitialize(const JobHandle& aJob); // 1A0 */
  OnInitialize(aJob) { RED4EXT_UNUSED_PARAMETER(aJob); }
  /** virtual void OnUninitialize(); // 1A8 */
  OnUninitialize() {}
}
L.struct(IGameSystem, 'game::IGameSystem', {
  base: 'IUpdatableSystem',
  vtable: {
    OnWorldAttached: 0x110,
    OnBeforeWorldDetach: 0x118,
    OnWorldDetached: 0x120,
    OnAfterWorldDetach: 0x128,
    OnBeforeGameSave: 0x130,
    OnGameSave: 0x138,
    OnAfterGameSave: 0x140,
    OnGameLoad: 0x148,
    OnGameRestored: 0x150,
    OnGamePrepared: 0x158,
    OnGamePaused: 0x160,
    OnGameResumed: 0x168,
    IsSavingLocked: 0x170,
    OnStreamingWorldLoaded: 0x178,
    sub_180: 0x180,
    sub_188: 0x188,
    sub_190: 0x190,
    sub_198: 0x198,
    OnInitialize: 0x1A0,
    OnUninitialize: 0x1A8
  },
  fields: {
    gameInstance: ['GameInstance*', 0x40]
  }
});
L.RED4EXT_ASSERT_SIZE(IGameSystem, 0x48);

module.exports = {game: {IGameSystem}};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('../../JobQueue.js');

// included by the -inl.hpp (after the declarations above)
const Generated = require('./Generated/index.js');
for (const header of ['game/SaveLock', 'world/RuntimeScene']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>
const {game: {SaveLock}} = require('./gameSaveLock.js'); // Scripting/Natives/Generated/game/SaveLock.hpp includes the hand-written header
