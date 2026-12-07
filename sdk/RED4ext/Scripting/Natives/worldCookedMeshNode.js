'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedMeshNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const {BufferView} = require('../../Views/BufferView.js');
const Generated = require('./Generated/index.js');
for (const header of ['RenderSceneLayerMask', 'shadows/ShadowCastingMode', 'vis/WorldOccluderType', 'world/CookedNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CookedMeshInnerNode {
  constructor() { L.zeroInit(this, CookedMeshInnerNode); }
}
L.struct(CookedMeshInnerNode, 'world::CookedMeshInnerNode', {
  pack: 1,
  fields: {
    mesh: ['RaRef<CMesh>', 0x0],
    meshAppearance: ['CName', 0x8],
    forceAutoHideDistance: ['float', 0x10],
    lodLevelScales: ['uint32_t', 0x14],
    occluderType: ['visWorldOccluderType', 0x18],
    occluderAutohideDistanceScale: ['uint8_t', 0x19],
    renderSceneLayerMask: ['RenderSceneLayerMask', 0x1A],
    castShadows: ['shadows::ShadowCastingMode', 0x1B],
    castLocalShadows: ['shadows::ShadowCastingMode', 0x1C],
    castRayTracedGlobalShadows: ['shadows::ShadowCastingMode', 0x1D],
    castRayTracedLocalShadows: ['shadows::ShadowCastingMode', 0x1E],
    windImpulseEnabled: ['bool', 0x1F],
    removeFromRainMap: ['bool', 0x20]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedMeshInnerNode, 0x21);

class CookedMeshNode extends L.baseClass('CookedNode', 'world') {
  static NAME = "worldCookedMeshNode";
  static ALIAS = CookedMeshNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedMeshNode); }
  /** BufferView<CookedMeshInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedMeshInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
}
L.struct(CookedMeshNode, 'world::CookedMeshNode', {
  base: 'CookedNode',
  fields: {
    unk38: ['uint8_t[0x40 - 0x38]', 0x38],
    cookedData: ['DynArray<uint8_t>', 0x40],
    cookedElementSize: ['uint32_t', 0x50],
    unk54: ['uint8_t[0x58 - 0x54]', 0x54]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedMeshNode, 0x58);
L.RED4EXT_ASSERT_OFFSET(CookedMeshNode, 'cookedData', 0x40);

L.alias('worldCookedMeshNode', 'world::CookedMeshNode', '');
L.alias('worldCookedMeshInnerNode', 'world::CookedMeshInnerNode', '');

module.exports = {world: {CookedMeshInnerNode, CookedMeshNode}};

// `using` names of the header
module.exports.worldCookedMeshNode = CookedMeshNode; // using worldCookedMeshNode = world::CookedMeshNode;
module.exports.worldCookedMeshInnerNode = CookedMeshInnerNode; // using worldCookedMeshInnerNode = world::CookedMeshInnerNode;
