'use strict';
// Translated from RED4ext.SDK include/RED4ext/Rendering/RenderResource.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../runtime/layout.js');
require('../Common.js');
const {Memory: {RenderResourcesAllocator}} = require('../Memory/Allocators.js');
const {IRenderObject} = require('./RenderObject.js');
require('../Scripting/Natives/Vector4.js');

class IRenderResource extends IRenderObject {
  /** virtual Memory::IAllocator* GetAllocator() override */
  GetAllocator() { return IRenderResource.AllocatorType.Get(); }

  /** virtual ~IRenderResource() = default; */
  destroy() {}
}
/** using AllocatorType = Memory::RenderResourcesAllocator; */
IRenderResource.AllocatorType = RenderResourcesAllocator;
L.struct(IRenderResource, 'IRenderResource', {base: 'IRenderObject', vtable: {
  GetResourceName: null, // virtual CName GetResourceName() = 0;
  sub_20: null,          // virtual char** sub_20() = 0;
  sub_28: null,          // virtual int32_t sub_28() = 0;
}});
L.RED4EXT_ASSERT_SIZE(IRenderResource, 0x10);

class CRenderMesh extends IRenderResource {
  constructor() { super(); L.zeroInit(this, CRenderMesh); }
}
L.struct(CRenderMesh, 'CRenderMesh', {base: 'IRenderResource', fields: {
  quantizationScale: ['Vector4', 0x10],
  quantizationBias: ['Vector4', 0x20],
  vertexBufferID: ['uint32_t', 0x30],       // GpuApi buffer ID
  indexBufferID: ['uint32_t', 0x34],
  unk38: ['uint8_t[0xa0 - 0x38]', 0x38],
  chunks: ['DynArray<rend::Chunk>', 0xA0],
  unkB0: ['uint8_t[0x158 - 0xb0]', 0xB0],
}});
L.RED4EXT_ASSERT_SIZE(CRenderMesh, 0x158);
L.RED4EXT_ASSERT_OFFSET(CRenderMesh, 'quantizationScale', 0x10);
L.RED4EXT_ASSERT_OFFSET(CRenderMesh, 'quantizationBias', 0x20);
L.RED4EXT_ASSERT_OFFSET(CRenderMesh, 'vertexBufferID', 0x30);
L.RED4EXT_ASSERT_OFFSET(CRenderMesh, 'indexBufferID', 0x34);
L.RED4EXT_ASSERT_OFFSET(CRenderMesh, 'chunks', 0xA0);

class CRenderMorphTargetMesh extends CRenderMesh {
  constructor() { super(); L.zeroInit(this, CRenderMorphTargetMesh); }
}
L.struct(CRenderMorphTargetMesh, 'CRenderMorphTargetMesh', {base: 'CRenderMesh', fields: {
  unk158: ['uint8_t[0x160 - 0x158]', 0x158],
  baseVertexBufferID: ['uint32_t', 0x160],
  unk164: ['uint8_t[0x168 - 0x164]', 0x164],
}});
L.RED4EXT_ASSERT_SIZE(CRenderMorphTargetMesh, 0x168);
L.RED4EXT_ASSERT_OFFSET(CRenderMorphTargetMesh, 'baseVertexBufferID', 0x160);

module.exports = {IRenderResource, CRenderMesh, CRenderMorphTargetMesh};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
const Generated = require('../Scripting/Natives/Generated/index.js');
for (const header of ['rend/Chunk']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>
