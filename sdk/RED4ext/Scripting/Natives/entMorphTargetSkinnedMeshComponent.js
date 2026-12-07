'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entMorphTargetSkinnedMeshComponent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../NativeTypes.js');
require('../../Rendering/RenderProxy.js');
const Generated = require('./Generated/index.js');
for (const header of ['ent/ISkinTargetComponent', 'red/TagList', 'shadows/ShadowCastingMode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class MorphTargetSkinnedMeshComponent extends L.baseClass('ent::ISkinTargetComponent', 'ent') {
  static NAME = "entMorphTargetSkinnedMeshComponent";
  static ALIAS = MorphTargetSkinnedMeshComponent.NAME;
  constructor() { super(); L.zeroInit(this, MorphTargetSkinnedMeshComponent); }
}
L.struct(MorphTargetSkinnedMeshComponent, 'ent::MorphTargetSkinnedMeshComponent', {
  base: 'ent::ISkinTargetComponent',
  align: 0x10,
  fields: {
    unk1E0: ['uint8_t[0x1E8 - 0x1E0]', 0x1E0],
    renderProxy: ['SharedPtr<IRenderProxy>', 0x1E8],
    unk1F0: ['uint8_t[0x200 - 0x1F8]', 0x1F8],
    morphResource: ['RaRef<MorphTargetMesh>', 0x200],
    meshHandle: ['Handle<MorphTargetMesh>', 0x208],
    unk208: ['uint8_t[0x238 - 0x218]', 0x218],
    meshAppearance: ['CName', 0x238],
    chunkMask: ['uint64_t', 0x240],
    unk248: ['uint8_t[0x2E8 - 0x248]', 0x248],
    renderingPlaneAnimationParam: ['CName', 0x2E8],
    visibilityAnimationParam: ['CName', 0x2F0],
    unk2F8: ['uint8_t[0x308 - 0x2F8]', 0x2F8],
    tags: ['red::TagList', 0x308],
    unk318: ['uint8_t[0x35C - 0x318]', 0x318],
    castShadows: ['shadows::ShadowCastingMode', 0x35C],
    castLocalShadows: ['shadows::ShadowCastingMode', 0x35D],
    acceptDismemberment: ['bool', 0x35E],
    unk35F: ['uint8_t[0x361 - 0x35F]', 0x35F],
    version: ['uint8_t', 0x361],
    unk362: ['uint8_t[0x370 - 0x362]', 0x362]
  }
});
L.RED4EXT_ASSERT_SIZE(MorphTargetSkinnedMeshComponent, 0x370);

module.exports = {ent: {MorphTargetSkinnedMeshComponent}};
