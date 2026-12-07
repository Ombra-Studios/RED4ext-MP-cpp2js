'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldAnimationSystem.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Nested structs are static members of their outer class: AnimatedEntitiesBucket.ComponentBindings and
// AnimatedEntitiesBucket.ComponentBindings.Binding.
//
// The offsets are the ones the compiler produces for the structs as they are declared; all three asserted sizes
// (0x2E170, 0x8010, 0xB2B90) hold with them. Several upstream comments differ:
//   - AnimatedEntitiesBucket: every member after animatedObjects is commented 0x50 or more past its place
//     (animationBounds is at 4040, not 4090; ... unk2E0C0 is at 2E070). unk2E0C0 is declared as an array of 0x20
//     uint64_t (0x100 bytes), which is what makes the size 0x2E170.
//   - RagdollEntitiesBucket: the comments are offsets inside AnimationSystem (A2948, A6950); in the struct the
//     members are at 0 and 4008.
//   - AnimationSystem: entitityBuckets follows the world::IRuntimeSystem base at 50 (comment: 00), and the members
//     from renderingSystem on sit 8 bytes before their comments (the padding array before them ends at B2AE8).
// A new AnimationSystem value-initialises three buckets of 2048 entries each, as the C++ constructor does.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../HashMap.js');
require('../../NativeTypes.js');
require('./animAnimatedObject.js');
require('./animMetaRig.js');
require('./animRig.js');
require('./entEntity.js');
const {UpdateBucketEnum} = require('../../SystemUpdate.js');
const Generated = require('./Generated/index.js');
for (const header of ['Box', 'appearance/AppearanceResource', 'ent/RagdollComponent', 'world/IRuntimeSystem']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

/** struct AnimatedEntitiesBucket::ComponentBindings::Binding */
class Binding {
  constructor() { L.zeroInit(this, Binding); }
}
L.struct(Binding, 'world::AnimatedEntitiesBucket::ComponentBindings::Binding', {
  fields: {
    placedComponent: ['Handle<ent::IPlacedComponent>', 0x0],
    animComponent: ['ent::AnimatedComponent*', 0x10],
    transformAttachment: ['Handle<ent::ITransformAttachment>', 0x18]
  }
});
L.RED4EXT_ASSERT_SIZE(Binding, 0x28);

/** struct AnimatedEntitiesBucket::ComponentBindings */
class ComponentBindings {
  constructor() { L.zeroInit(this, ComponentBindings); }
}
L.struct(ComponentBindings, 'world::AnimatedEntitiesBucket::ComponentBindings', {
  fields: {
    bindings: ['DynArray<Binding>', 0x0],
    unk10: ['uint64_t', 0x10]
  }
});
L.RED4EXT_ASSERT_SIZE(ComponentBindings, 0x18);
ComponentBindings.Binding = Binding;

class AnimatedEntitiesBucket {
  static MaxEntries = 2048; // static constexpr uint32_t MaxEntries = 2048;

  constructor() { L.zeroInit(this, AnimatedEntitiesBucket); }
}
L.struct(AnimatedEntitiesBucket, 'world::AnimatedEntitiesBucket', {
  constants: {MaxEntries: AnimatedEntitiesBucket.MaxEntries},
  fields: {
    entityIDs: ['HashMap<ent::EntityID, uint32_t>', 0x0],
    animatedObjects: ['StaticArray<anim::AnimatedObject*, MaxEntries>', 0x30],
    animationBounds: ['StaticArray<Box, MaxEntries>', 0x4040],                     // the upstream comment says 4090
    animatedComponents: ['StaticArray<ent::AnimatedComponent*, MaxEntries>', 0x14050], // 140A0
    entities: ['StaticArray<Handle<ent::Entity>, MaxEntries>', 0x18058],           // 180A8
    componentBindings: ['StaticArray<ComponentBindings, MaxEntries>', 0x20060],    // 200B0
    unk2C0B8: ['StaticArray<uint32_t, MaxEntries>', 0x2C068],                      // 2C0B8
    unk2E0C0: ['uint64_t[0x2E0E0 - 0x2E0C0]', 0x2E070]                             // 2E0C0
  }
});
L.RED4EXT_ASSERT_SIZE(AnimatedEntitiesBucket, 0x2E170);
AnimatedEntitiesBucket.ComponentBindings = ComponentBindings;

class RagdollEntitiesBucket {
  constructor() { L.zeroInit(this, RagdollEntitiesBucket); }
}
L.struct(RagdollEntitiesBucket, 'world::RagdollEntitiesBucket', {
  fields: {
    rigs: ['StaticArray<anim::Rig*, 2048>', 0x0],                             // the upstream comment says A2948 (the offset in AnimationSystem)
    ragdollComponents: ['StaticArray<ent::RagdollComponent*, 2048>', 0x4008]  // A6950
  }
});
L.RED4EXT_ASSERT_SIZE(RagdollEntitiesBucket, 0x8010);

class AnimationSystem extends L.baseClass('world::IRuntimeSystem', 'world') {
  static NAME = "worldAnimationSystem";
  static ALIAS = AnimationSystem.NAME;

  static BucketCount = UpdateBucketEnum.BucketCount & 0xFF; // static constexpr uint8_t BucketCount = static_cast<uint8_t>(UpdateBucketEnum::BucketCount);

  constructor() { super(); L.zeroInit(this, AnimationSystem); }
}
L.struct(AnimationSystem, 'world::AnimationSystem', {
  base: 'world::IRuntimeSystem',
  constants: {BucketCount: AnimationSystem.BucketCount},
  fields: {
    entitityBuckets: ['AnimatedEntitiesBucket[BucketCount]', 0x50],                         // the upstream comment says 00
    unk8A4D0: ['uint8_t[0x8A5A0 - 0x8A4A0]', 0x8A4A0],                                      // 8A4D0
    animatedComponents: ['HashMap<ent::EntityID, ent::AnimatedComponent*>', 0x8A5A0],
    unk8A600: ['uint8_t[0xA2948 - 0x8A5D0]', 0x8A5D0],                                      // 8A600
    ragdollEntities: ['RagdollEntitiesBucket', 0xA2948],
    unkAA958: ['uint8_t[0xAAA00 - 0xAA958]', 0xAA958],
    globalTimeMS: ['uint64_t', 0xAAA00],                                                    // milliseconds
    globalTimeS: ['double', 0xAAA08],                                                       // seconds
    unkAAA10: ['uint8_t[0xB2AE8 - 0xAAA10]', 0xAAA10],
    renderingSystem: ['RuntimeSystemRendering*', 0xB2AE8],                                  // B2AF0
    metaRigInfo: ['anim::MetaRigInfo', 0xB2AF0],                                            // B2AF8
    scriptInterface: ['Handle<AnimationSystemScriptInterface>', 0xB2B08],                   // B2B10
    unkB2B28: ['uint8_t[0xB2B38 - 0xB2B20]', 0xB2B18],                                      // B2B28
    animSetupResource: ['Handle<anim::AnimSetupResource>', 0xB2B30],                        // B2B38
    unkB2B48: ['uint8_t[0xB2B90 - 0xB2B48]', 0xB2B40]                                       // B2B48
  }
});
L.RED4EXT_ASSERT_SIZE(AnimationSystem, 0xB2B90);

// using worldAnimationSystem = world::AnimationSystem;
L.alias('worldAnimationSystem', 'world::AnimationSystem', '');

module.exports = {world: {AnimatedEntitiesBucket, RagdollEntitiesBucket, AnimationSystem}, worldAnimationSystem: AnimationSystem};
