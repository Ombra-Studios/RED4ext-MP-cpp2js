'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldInstancedMeshNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['Box', 'RenderSceneLayerMask', 'shadows/ShadowCastingMode', 'vis/WorldOccluderType', 'world/CookedNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class InstancedMeshInnerNode {
  constructor() { L.zeroInit(this, InstancedMeshInnerNode); }
}
L.struct(InstancedMeshInnerNode, 'world::InstancedMeshInnerNode', {
  fields: {
    groupWorldBoundingBox: ['Box', 0x0],
    mesh: ['RaRef<CMesh>', 0x20],
    meshAppearance: ['CName', 0x28],
    forceAutoHideDistance: ['float', 0x30],
    lodLevelScales: ['uint32_t', 0x34],
    castShadows: ['shadows::ShadowCastingMode', 0x38],
    castLocalShadows: ['shadows::ShadowCastingMode', 0x39],
    renderSceneLayerMask: ['RenderSceneLayerMask', 0x3A],
    occluderType: ['visWorldOccluderType', 0x3B],
    occluderAutoHideDistanceScale: ['uint8_t', 0x3C],
    removeFromRainMap: ['bool', 0x3D],
    unk3E: ['uint8_t[0x40 - 0x3E]', 0x3E]
  }
});
L.RED4EXT_ASSERT_SIZE(InstancedMeshInnerNode, 0x40);

class InstancedMeshNodeTranformRange {
  constructor() { L.zeroInit(this, InstancedMeshNodeTranformRange); }
}
L.struct(InstancedMeshNodeTranformRange, 'world::InstancedMeshNodeTranformRange', {
  fields: {
    transformStartIndex: ['uint16_t', 0x0],
    numTransforms: ['uint16_t', 0x2]
  }
});
L.RED4EXT_ASSERT_SIZE(InstancedMeshNodeTranformRange, 0x4);

class InstancedMeshNode extends L.baseClass('CookedNode', 'world') {
  static NAME = "worldInstancedMeshNode";
  static ALIAS = InstancedMeshNode.NAME;
  constructor() { super(); L.zeroInit(this, InstancedMeshNode); }
}
L.struct(InstancedMeshNode, 'world::InstancedMeshNode', {
  base: 'CookedNode',
  fields: {
    cookedWorldTransformsBuffer: ['TDataBuffer<rend::RenderProxyTransform>', 0x38],
    unk60: ['DynArray<rend::RenderProxyTransform>', 0x60],
    cookedInstances: ['DynArray<InstancedMeshInnerNode>', 0x70],
    transformRanges: ['DynArray<InstancedMeshNodeTranformRange>', 0x80],
    version: ['uint8_t', 0x90],
    unk91: ['uint8_t[0x98 - 0x91]', 0x91]
  }
});
L.RED4EXT_ASSERT_SIZE(InstancedMeshNode, 0x98);
L.RED4EXT_ASSERT_OFFSET(InstancedMeshNode, 'cookedWorldTransformsBuffer', 0x38);
L.RED4EXT_ASSERT_OFFSET(InstancedMeshNode, 'cookedInstances', 0x70);
L.RED4EXT_ASSERT_OFFSET(InstancedMeshNode, 'transformRanges', 0x80);
L.RED4EXT_ASSERT_OFFSET(InstancedMeshNode, 'version', 0x90);

L.alias('worldInstancedMeshNode', 'world::InstancedMeshNode', '');
L.alias('worldInstancedMeshInnerNode', 'world::InstancedMeshInnerNode', '');
L.alias('worldInstancedMeshNodeTranformRange', 'world::InstancedMeshNodeTranformRange', '');

module.exports = {world: {InstancedMeshInnerNode, InstancedMeshNodeTranformRange, InstancedMeshNode}};

// `using` names of the header
module.exports.worldInstancedMeshNode = InstancedMeshNode; // using worldInstancedMeshNode = world::InstancedMeshNode;
module.exports.worldInstancedMeshInnerNode = InstancedMeshInnerNode; // using worldInstancedMeshInnerNode = world::InstancedMeshInnerNode;
module.exports.worldInstancedMeshNodeTranformRange = InstancedMeshNodeTranformRange; // using worldInstancedMeshNodeTranformRange = world::InstancedMeshNodeTranformRange;
