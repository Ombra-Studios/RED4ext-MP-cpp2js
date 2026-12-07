'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/MorphTargetMesh.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
require('../../NativeTypes.js');
require('../../Rendering/RenderResource.js');
const Generated = require('./Generated/index.js');
for (const header of ['Box', 'MorphTargetMeshEntry', 'res/StreamedResource']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class MorphTargetMesh extends L.baseClass('res::StreamedResource', '') {
  static NAME = "MorphTargetMesh";
  static ALIAS = MorphTargetMesh.NAME;
  constructor() { super(); L.zeroInit(this, MorphTargetMesh); }
}
L.struct(MorphTargetMesh, 'MorphTargetMesh', {
  base: 'res::StreamedResource',
  align: 0x10,
  fields: {
    boundingBox: ['Box', 0x40],
    baseMesh: ['Ref<CMesh>', 0x60],
    baseTextureParamName: ['CName', 0x78],
    baseTexture: ['Ref<ITexture>', 0x80],
    baseMeshAppearance: ['CName', 0x98],
    blob: ['Handle<IRenderResourceBlob>', 0xA0],
    targets: ['DynArray<MorphTargetMeshEntry>', 0xB0],
    renderResource: ['CRenderMorphTargetMesh*', 0xC0],
    unkC8: ['uint8_t[0xD0 - 0xC8]', 0xC8]
  }
});
L.RED4EXT_ASSERT_SIZE(MorphTargetMesh, 0xD0);

module.exports = {MorphTargetMesh};
