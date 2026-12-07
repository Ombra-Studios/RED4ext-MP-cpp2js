'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entSkinnedMeshComponent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../NativeTypes.js');
require('../../Rendering/RenderProxy.js');
const Generated = require('./Generated/index.js');
for (const header of ['CMesh', 'NavGenNavigationSetting', 'ent/ForcedLodDistance', 'ent/ISkinTargetComponent', 'ent/MeshComponentLODMode', 'shadows/ShadowCastingMode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class SkinnedMeshComponent extends L.baseClass('ent::ISkinTargetComponent', 'ent') {
  static NAME = "entSkinnedMeshComponent";
  static ALIAS = SkinnedMeshComponent.NAME;
  constructor() { super(); L.zeroInit(this, SkinnedMeshComponent); }
}
L.struct(SkinnedMeshComponent, 'ent::SkinnedMeshComponent', {
  base: 'ent::ISkinTargetComponent',
  align: 0x10,
  fields: {
    renderProxy: ['SharedPtr<IRenderProxy>', 0x1E0],
    appearanceHandle: ['Handle<mesh::MeshAppearance>', 0x1F0],
    meshHandle: ['Handle<CMesh>', 0x200],
    unk1F0: ['uint8_t[0x228 - 0x210]', 0x210],
    mesh: ['RaRef<CMesh>', 0x228],
    meshAppearance: ['CName', 0x230],
    renderingPlaneAnimationParam: ['CName', 0x238],
    visibilityAnimationParam: ['CName', 0x240],
    chunkMask: ['uint64_t', 0x248],
    navigationImpact: ['NavGenNavigationSetting', 0x250],
    LODMode: ['ent::MeshComponentLODMode', 0x252],
    unk253: ['uint8_t[0x255 - 0x253]', 0x253],
    order: ['uint8_t', 0x255],
    castShadows: ['shadows::ShadowCastingMode', 0x256],
    castLocalShadows: ['shadows::ShadowCastingMode', 0x257],
    useProxyMeshAsShadowMesh: ['bool', 0x258],
    acceptDismemberment: ['bool', 0x259],
    overrideMeshNavigationImpact: ['bool', 0x25A],
    unk25B: ['uint8_t[0x25D - 0x25B]', 0x25B],
    forcedLodDistance: ['ent::ForcedLodDistance', 0x25D],
    unk25E: ['uint8_t[0x268 - 0x25E]', 0x25E],
    version: ['uint8_t', 0x268],
    unk269: ['uint8_t[0x270 - 0x269]', 0x269]
  }
});
L.RED4EXT_ASSERT_SIZE(SkinnedMeshComponent, 0x270);

module.exports = {ent: {SkinnedMeshComponent}};
