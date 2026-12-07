'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/CMesh.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
require('../../NativeTypes.js');
require('../../Rendering/RenderResource.js');
const Generated = require('./Generated/index.js');
for (const header of ['Box', 'CMeshMaterialEntry', 'ERenderObjectType', 'Matrix', 'Vector3', 'mesh/MeshMaterialBuffer', 'res/StreamedResource']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CMesh extends L.baseClass('res::StreamedResource', '') {
  static NAME = "CMesh";
  static ALIAS = CMesh.NAME;
  constructor() { super(); L.zeroInit(this, CMesh); }
}
L.struct(CMesh, 'CMesh', {
  base: 'res::StreamedResource',
  align: 0x10,
  fields: {
    boundingBox: ['Box', 0x40],
    surfaceAreaPerAxis: ['Vector3', 0x60],
    constrainAutoHideDistanceToTerrainHeightMap: ['bool', 0x6C],
    forceLoadAllAppearances: ['bool', 0x6D],
    castGlobalShadowsCachedInCook: ['bool', 0x6E],
    castLocalShadowsCachedInCook: ['bool', 0x6F],
    parameters: ['DynArray<Handle<mesh::MeshParameter>>', 0x70],
    boneNames: ['DynArray<CName>', 0x80],
    boneRigMatrices: ['DynArray<Matrix>', 0x90],
    boneVertexEpsilons: ['DynArray<float>', 0xA0],
    lodBoneMask: ['DynArray<uint8_t>', 0xB0],
    floatTrackNames: ['DynArray<CName>', 0xC0],
    lodLevelInfo: ['DynArray<float>', 0xD0],
    materialEntries: ['DynArray<CMeshMaterialEntry>', 0xE0],
    externalMaterials: ['DynArray<RaRef<IMaterial>>', 0xF0],
    localMaterialInstances: ['DynArray<Handle<CMaterialInstance>>', 0x100],
    localMaterialBuffer: ['mesh::MeshMaterialBuffer', 0x110],
    preloadExternalMaterials: ['DynArray<Ref<IMaterial>>', 0x1B0],
    preloadLocalMaterialInstances: ['DynArray<Handle<IMaterial>>', 0x1C0],
    inplaceResources: ['DynArray<Ref<CResource>>', 0x1D0],
    appearances: ['DynArray<Handle<mesh::MeshAppearance>>', 0x1E0],
    renderResource: ['CRenderMesh*', 0x1F0],
    renderResourceBlob: ['Handle<IRenderResourceBlob>', 0x1F8],
    useRayTracingShadowLODBias: ['bool', 0x208],
    castsRayTracedShadowsFromOriginalGeometry: ['bool', 0x209],
    isShadowMesh: ['bool', 0x20A],
    isPlayerShadowMesh: ['bool', 0x20B],
    unk20C: ['uint8_t[0x219 - 0x20C]', 0x20C],
    objectType: ['ERenderObjectType', 0x219],
    unk21A: ['uint8_t[0x220 - 0x21A]', 0x21A]
  }
});
L.RED4EXT_ASSERT_SIZE(CMesh, 0x220);
L.RED4EXT_ASSERT_OFFSET(CMesh, 'appearances', 0x1E0);
L.RED4EXT_ASSERT_OFFSET(CMesh, 'renderResource', 0x1F0);
L.RED4EXT_ASSERT_OFFSET(CMesh, 'renderResourceBlob', 0x1F8);
L.RED4EXT_ASSERT_OFFSET(CMesh, 'objectType', 0x219);

module.exports = {CMesh};
