'use strict';
// Translated from RED4ext.SDK include/RED4ext/SystemUpdate.hpp + SystemUpdate-inl.hpp (src/SystemUpdate.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// UpdateRegistrar::RegisterUpdate has two overloads, told apart by their first arguments:
//   RegisterUpdate(UpdateTickGroup aGroup, IScriptable* aSystem, const char* aName, GroupUpdateCallback&& aCallback)
//   RegisterUpdate(UpdateBucketMask aBuckets, UpdateBucketStage aStage, IScriptable* aSystem, const char* aName,
//                  BucketUpdateCallback&& aCallback)
// Both hand the callback to the game's update registry: they need the engine.
const L = require('../runtime/layout.js');
const {Callback} = require('./Callback.js');
require('./Common.js');

/** enum class UpdateTickGroup : uint8_t */
const UpdateTickGroup = L.defineEnum('UpdateTickGroup', 'uint8_t', {
  FrameBegin: 0,
  Multiplayer_UpdateStateSnapshots: 1,
  EntityUpdateState: 2,
  PreBuckets: 3,
  Buckets: 4,
  PostBuckets: 5,
  CameraUpdate: 6,
  PlayerAimUpdate: 7,
  PostPlayerAimUpdate: 8,
  MappinsUpdate: 9,
  BlackboardCallbacks_SecondPass: 10,
  PreRenderUpdate: 11,
  Multiplayer_CaptureStateSnapshots: 12,
  Unknown: 13,
});

/** enum class UpdateBucketEnum : uint8_t */
const UpdateBucketEnum = L.defineEnum('UpdateBucketEnum', 'uint8_t', {
  Vehicle: 0,
  Character: 1,
  AttachedObject: 2,
  BucketCount: 3,
});

/** enum class UpdateBucketMask : uint8_t */
const UpdateBucketMask = L.defineEnum('UpdateBucketMask', 'uint8_t', {
  Vehicle: 1 << UpdateBucketEnum.Vehicle,
  Character: 1 << UpdateBucketEnum.Character,
  AttachedObject: 1 << UpdateBucketEnum.AttachedObject,
  Everything: (1 << UpdateBucketEnum.Vehicle) | (1 << UpdateBucketEnum.Character) | (1 << UpdateBucketEnum.AttachedObject), // Vehicle | Character | AttachedObject
});

/** enum class UpdateBucketStage : uint8_t */
const UpdateBucketStage = L.defineEnum('UpdateBucketStage', 'uint8_t', {
  Entities_PreTick: 0,
  Entities_ServiceEvents: 1,
  PrePhysicsTick: 2,
  UpdateTransformPrePhysics: 3,
  PhysicsFlushBufferedState: 4,
  PhysicsExecuteAsyncQueries: 5,
  PostPhysicsSyncResults: 6,
  UpdateTransformPostPhysics: 7,
  AnimationUpdate: 8,
  PostPhysicsTick: 9,
  Entities_PostTick: 10,
  Entities_PostServiceEvents: 11,
  Unknown: 12,
});

class FrameDetailedInfo {
  constructor(aInit) { L.init(this, FrameDetailedInfo, aInit); }
}
L.struct(FrameDetailedInfo, 'FrameDetailedInfo', {fields: {
  deltaTime: ['float', 0x00],
  timeDilation: ['float', 0x04],
  unk08: ['void*', 0x08],
  unk10: ['uint32_t', 0x10],
}});
L.RED4EXT_ASSERT_SIZE(FrameDetailedInfo, 0x18);
L.RED4EXT_ASSERT_OFFSET(FrameDetailedInfo, 'timeDilation', 0x04);
L.RED4EXT_ASSERT_OFFSET(FrameDetailedInfo, 'unk10', 0x10);

class FrameInfo {
  constructor(aInit) { L.init(this, FrameInfo, aInit); }
}
L.struct(FrameInfo, 'FrameInfo', {fields: {
  deltaTime: ['float', 0x00],
  details: ['FrameDetailedInfo*', 0x08],
  unk10: ['uint8_t', 0x10],
}});
L.RED4EXT_ASSERT_SIZE(FrameInfo, 0x18);
L.RED4EXT_ASSERT_OFFSET(FrameInfo, 'deltaTime', 0x00);
L.RED4EXT_ASSERT_OFFSET(FrameInfo, 'details', 0x08);
L.RED4EXT_ASSERT_OFFSET(FrameInfo, 'unk10', 0x10);

// using GroupUpdateCallback = Callback<void (*)(FrameInfo&, JobQueue&)>;
L.alias('GroupUpdateCallback', 'Callback<void (*)(FrameInfo&, JobQueue&)>', '');
const GroupUpdateCallback = Callback;
// using BucketUpdateCallback = Callback<void (*)(UpdateBucketEnum, FrameInfo&, JobQueue&)>;
L.alias('BucketUpdateCallback', 'Callback<void (*)(UpdateBucketEnum, FrameInfo&, JobQueue&)>', '');
const BucketUpdateCallback = Callback;

class UpdateRegistrar {
  /**
   * void RegisterUpdate(UpdateTickGroup aGroup, IScriptable* aSystem, const char* aName, GroupUpdateCallback&& aCallback);
   * void RegisterUpdate(UpdateBucketMask aBuckets, UpdateBucketStage aStage, IScriptable* aSystem, const char* aName,
   *                     BucketUpdateCallback&& aCallback);
   */
  RegisterUpdate(a1, a2, a3, a4, a5) {
    if (typeof a2 === 'number') {
      const aBuckets = a1, aStage = a2, aSystem = a3, aName = a4, aCallback = a5;
      const func = UniversalRelocFunc(AddressHashes.UpdateRegistrar_RegisterBucketUpdate); // void (*)(UpdateRegistrar*, UpdateBucketMask, UpdateBucketStage, CClass*, const char*, BucketUpdateCallback&&, uint32_t)

      func(this, aBuckets, aStage, aSystem.GetNativeType(), aName, aCallback, 0);
      return;
    }
    const aGroup = a1, aSystem = a2, aName = a3, aCallback = a4;
    const func = UniversalRelocFunc(AddressHashes.UpdateRegistrar_RegisterGroupUpdate); // void (*)(UpdateRegistrar*, UpdateTickGroup, CClass*, const char*, GroupUpdateCallback&&, uint32_t)

    func(this, aGroup, aSystem.GetNativeType(), aName, aCallback, 0);
  }
}
L.struct(UpdateRegistrar, 'UpdateRegistrar', {});

module.exports = {UpdateTickGroup, UpdateBucketEnum, UpdateBucketMask, UpdateBucketStage, FrameDetailedInfo, FrameInfo, GroupUpdateCallback,
  BucketUpdateCallback, UpdateRegistrar};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('./JobQueue.js');
require('./Scripting/IScriptable.js');

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
require('./NativeTypes.js');
const {UniversalRelocFunc} = require('./Relocation.js');
