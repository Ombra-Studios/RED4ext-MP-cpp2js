'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/animRig.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
const Generated = require('./Generated/index.js');
for (const header of ['CResource', 'QsTransform', 'anim/FloatTrackInfo', 'anim/RigPart', 'anim/RigRetarget', 'physics/RagdollBodyInfo', 'physics/RagdollBodyNames', 'red/TagList']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class Rig extends L.baseClass('CResource', 'anim') {
  static NAME = "animRig";
  static ALIAS = Rig.NAME;
  constructor() { super(); L.zeroInit(this, Rig); }
}
L.struct(Rig, 'anim::Rig', {
  base: 'CResource',
  fields: {
    parentIndices: ['int16_t*', 0x40],
    referencePoseLS: ['QsTransform*', 0x48],
    boneNames: ['DynArray<CName>', 0x50],
    referencePoseMS: ['DynArray<QsTransform>', 0x60],
    levelOfDetailStartIndices: ['DynArray<int16_t>', 0x70],
    distanceCategoryToLodMap: ['DynArray<int16_t>', 0x80],
    turnOffLOD: ['int32_t', 0x90],
    turningOffUpdateAndSample: ['bool', 0x94],
    unk95: ['uint8_t[0xB8 - 0x95]', 0x95],
    aPoseLS: ['DynArray<QsTransform>', 0xB8],
    aPoseMS: ['DynArray<QsTransform>', 0xC8],
    boneMetaNames: ['DynArray<CName>', 0xD8],
    trackNames: ['DynArray<CName>', 0xE8],
    referenceTracks: ['DynArray<float>', 0xF8],
    rigExtraTracks: ['DynArray<anim::FloatTrackInfo>', 0x108],
    hash: ['uint64_t', 0x118],
    tags: ['red::TagList', 0x120],
    parts: ['DynArray<anim::RigPart>', 0x130],
    retargets: ['DynArray<anim::RigRetarget>', 0x140],
    ikSetups: ['DynArray<Handle<anim::IRigIkSetup>>', 0x150],
    ragdollDesc: ['DynArray<physics::RagdollBodyInfo>', 0x160],
    ragdollNames: ['DynArray<physics::RagdollBodyNames>', 0x170]
  }
});
L.RED4EXT_ASSERT_SIZE(Rig, 0x180);

module.exports = {anim: {Rig}};
