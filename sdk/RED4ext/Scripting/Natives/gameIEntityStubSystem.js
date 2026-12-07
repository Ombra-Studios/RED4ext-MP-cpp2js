'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameIEntityStubSystem.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   EntityStubCreateRequest(EntityID, const WorldTransform&, TweakDBID) /
//   EntityStubCreateRequest(EntityID, const Vector4&, const Quaternion&, TweakDBID): told apart by the second argument
//   using EntityStubTokenPtr = SharedPtr<EntityStubToken>                            -> SharedPtr
//   using EntityStubCallback = Callback<void (*)(EntityStubTokenPtr& aToken), 128>   -> Callback.of(128)
// game::IEntityStubSystem declares pure virtuals only: they are implemented by the engine (see `vtable`).
// A float outside the range of int32_t converts to INT32_MIN, as the x64 code MSVC emits does (undefined behaviour
// in C++).
const L = require('../../../runtime/layout.js');
const {Callback} = require('../../Callback.js');
require('../../Common.js');
const {Memory: {GMPL_PSAllocator, GMPL_SpawnAllocator}} = require('../../Memory/Allocators.js');
const {SharedPtr} = require('../../Memory/SharedPtr.js');
const {UniquePtr} = require('../../Memory/UniquePtr.js');
const {TweakDBID} = require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['Quaternion', 'Vector4', 'WorldTransform', 'ent/EntityID', 'game/EntityStubComponentPS', 'game/IGameSystem']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>
const {ent: {EntityID}} = require('./entEntityID.js'); // Scripting/Natives/Generated/ent/EntityID.hpp includes the hand-written header
const {Vector4} = require('./Vector4.js');             // Scripting/Natives/Generated/Vector4.hpp

const f = Math.fround;
// static_cast<int32_t>(aValue * (2 << 16)) : the product is a float
const toBits = aValue => {
  const scaled = f(aValue * (2 << 16));
  return scaled >= -2147483648 && scaled < 2147483648 ? Math.trunc(scaled) : -2147483648;
};

/** enum class EntityStubType : uint8_t */
const EntityStubType = L.defineEnum('EntityStubType', 'uint8_t', {World: 0, Character: 1, Vehicle: 2});

/** enum class EntityStubStatus : uint8_t */
const EntityStubStatus = L.defineEnum('EntityStubStatus', 'uint8_t', {Requested: 0, Created: 1, InvalidRecord: 2, DuplicateEntityId: 3, Cancelled: 4});

class EntityStub {
  static AllocatorType = GMPL_PSAllocator; // using AllocatorType = Memory::GMPL_PSAllocator;

  constructor() { L.zeroInit(this, EntityStub); }
}
L.struct(EntityStub, 'EntityStub', {
  fields: {
    persistencySystem: ['game::IPersistencySystem*', 0x0],
    componentStates: ['StaticArray<Handle<game::ComponentPS>, 2>', 0x8],
    stubState: ['Handle<game::EntityStubComponentPS>', 0x30],
    entityID: ['EntityID', 0x40],
    stubType: ['EntityStubType', 0x48]
  }
});
L.RED4EXT_ASSERT_SIZE(EntityStub, 0x50);
L.RED4EXT_ASSERT_OFFSET(EntityStub, 'entityID', 0x40);

class EntityStubToken {
  static AllocatorType = GMPL_SpawnAllocator; // using AllocatorType = Memory::GMPL_SpawnAllocator;

  constructor() { L.zeroInit(this, EntityStubToken); }

  /** UniquePtr<EntityStub> ExtractStub() */
  ExtractStub() {
    return UniquePtr.movedFrom(this.stub); // return std::move(stub);
  }
}
L.struct(EntityStubToken, 'EntityStubToken', {
  fields: {
    stub: ['UniquePtr<EntityStub>', 0x0],
    entityID: ['EntityID', 0x8],
    status: ['EntityStubStatus', 0x10]
  }
});
L.RED4EXT_ASSERT_SIZE(EntityStubToken, 0x18);
L.RED4EXT_ASSERT_OFFSET(EntityStubToken, 'stub', 0x0);
L.RED4EXT_ASSERT_OFFSET(EntityStubToken, 'entityID', 0x8);

// using EntityStubTokenPtr = SharedPtr<EntityStubToken>;
L.alias('EntityStubTokenPtr', 'SharedPtr<EntityStubToken>', '');
const EntityStubTokenPtr = SharedPtr;
// using EntityStubCallback = Callback<void (*)(EntityStubTokenPtr& aToken), 128>;
L.alias('EntityStubCallback', 'Callback<void(*)(EntityStubTokenPtr&aToken), 128>', '');
const EntityStubCallback = Callback.of(128);

class EntityStubCreateRequest {
  /**
   * EntityStubCreateRequest() = default;
   * EntityStubCreateRequest(EntityID aEntityID, const WorldTransform& aTransform, TweakDBID aRecordID)
   * EntityStubCreateRequest(EntityID aEntityID, const Vector4& aPosition, const Quaternion& aOrientation, TweakDBID aRecordID)
   */
  constructor(aEntityID, a2, a3, a4) {
    L.zeroInit(this, EntityStubCreateRequest);
    if (aEntityID === undefined) return; // = default
    if (a2 instanceof Vector4) {
      const aPosition = a2, aOrientation = a3, aRecordID = a4;
      this.entityID = new EntityID(aEntityID);   // 00
      this.unk08 = null;                         // 08
      // transform()                                10
      this.recordID = new TweakDBID(aRecordID);  // 30

      this.transform.Position.x.Bits = toBits(aPosition.X);
      this.transform.Position.y.Bits = toBits(aPosition.Y);
      this.transform.Position.z.Bits = toBits(aPosition.Z);
      this.transform.Orientation = aOrientation.clone();
    } else {
      const aTransform = a2, aRecordID = a3;
      this.entityID = new EntityID(aEntityID);
      this.unk08 = null;
      this.transform = aTransform.clone();
      this.recordID = new TweakDBID(aRecordID);
    }
  }
}
L.struct(EntityStubCreateRequest, 'EntityStubCreateRequest', {
  fields: {
    entityID: ['EntityID', 0x0],
    unk08: ['void*', 0x8],
    transform: ['WorldTransform', 0x10],
    recordID: ['TweakDBID', 0x30]
  }
});
L.RED4EXT_ASSERT_SIZE(EntityStubCreateRequest, 0x40);
L.RED4EXT_ASSERT_OFFSET(EntityStubCreateRequest, 'entityID', 0x0);
L.RED4EXT_ASSERT_OFFSET(EntityStubCreateRequest, 'transform', 0x10);
L.RED4EXT_ASSERT_OFFSET(EntityStubCreateRequest, 'recordID', 0x30);

class EntityStubRestoreRequest {
  /**
   * EntityStubRestoreRequest() = default;
   * EntityStubRestoreRequest(EntityID aEntityId, TweakDBID aRecordId)
   */
  constructor(aEntityId, aRecordId) {
    L.zeroInit(this, EntityStubRestoreRequest);
    if (aEntityId === undefined) return; // = default
    this.entityID = new EntityID(aEntityId);  // 00
    this.recordID = new TweakDBID(aRecordId); // 08
  }
}
L.struct(EntityStubRestoreRequest, 'EntityStubRestoreRequest', {
  fields: {
    entityID: ['EntityID', 0x0],
    recordID: ['TweakDBID', 0x8]
  }
});
L.RED4EXT_ASSERT_SIZE(EntityStubRestoreRequest, 0x10);
L.RED4EXT_ASSERT_OFFSET(EntityStubRestoreRequest, 'entityID', 0x0);
L.RED4EXT_ASSERT_OFFSET(EntityStubRestoreRequest, 'recordID', 0x8);

class IEntityStubSystem extends L.baseClass('IGameSystem', 'game') {
  static NAME = "gameIEntityStubSystem";
  static ALIAS = IEntityStubSystem.NAME;
  constructor() { super(); L.zeroInit(this, IEntityStubSystem); }
}
L.struct(IEntityStubSystem, 'game::IEntityStubSystem', {
  base: 'IGameSystem',
  vtable: {
    CreateStub: 0x1B0,  // virtual EntityStubTokenPtr CreateStub(EntityStubCreateRequest& aRequest, EntityStubCallback&& aCallback) = 0;
    RestoreStub: 0x1B8, // virtual EntityStubTokenPtr RestoreStub(EntityStubRestoreRequest& aRequest, EntityStubCallback&& aCallback) = 0;
    CancelStub: 0x1C0,  // virtual void CancelStub(EntityStubTokenPtr& aToken) = 0;
    DeleteStub: 0x1C8,  // virtual void DeleteStub(UniquePtr<EntityStub>&& aStub) = 0;
    FindStub: 0x1D0,    // virtual EntityStub* FindStub(EntityID aEntityID) = 0;
    sub_1D8: 0x1D8,     // virtual void sub_1D8() = 0;  (the same for every sub_ below)
    sub_1E0: 0x1E0,
    sub_1E8: 0x1E8,
    sub_1F0: 0x1F0,
    sub_1F8: 0x1F8,
    sub_200: 0x200,
    sub_208: 0x208,
    sub_210: 0x210,
    sub_218: 0x218,
    sub_220: 0x220,
    sub_228: 0x228
  }
});
L.RED4EXT_ASSERT_SIZE(IEntityStubSystem, 0x48);

// using IEntityStubSystem = game::IEntityStubSystem;
L.alias('IEntityStubSystem', 'game::IEntityStubSystem', '');

module.exports = {EntityStubType, EntityStubStatus, EntityStub, EntityStubToken, EntityStubTokenPtr, EntityStubCallback, EntityStubCreateRequest, EntityStubRestoreRequest,
  game: {IEntityStubSystem}, IEntityStubSystem};
