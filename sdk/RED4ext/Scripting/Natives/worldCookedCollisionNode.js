'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedCollisionNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
require('../../Buffer.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
const {BufferView} = require('../../Views/BufferView.js');
const Generated = require('./Generated/index.js');
for (const header of ['Quaternion', 'Vector3', 'WorldTransform', 'physics/ShapeType', 'world/CollisionNode', 'world/CookedNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

const {world: {CollisionDataView}} = require('./worldCollisionNode.js'); // Scripting/Natives/Generated/world/CollisionNode.hpp includes the hand-written header

class CookedCollisionInnerNode {
  constructor() { L.zeroInit(this, CookedCollisionInnerNode); }
}
L.struct(CookedCollisionInnerNode, 'world::CookedCollisionInnerNode', {
  fields: {
    extents: ['Vector4', 0x0],
    sectorHash: ['uint64_t', 0x10],
    dataOffset: ['uint32_t', 0x18],
    numActors: ['uint16_t', 0x1C],
    numShapeInfos: ['uint16_t', 0x1E],
    numShapePositions: ['uint16_t', 0x20],
    numShapeRotations: ['uint16_t', 0x22],
    numScales: ['uint16_t', 0x24],
    numMaterials: ['uint16_t', 0x26],
    numPresets: ['uint16_t', 0x28],
    numShapeIndices: ['uint16_t', 0x2A],
    numMaterialIndices: ['uint16_t', 0x2C],
    lod: ['uint8_t', 0x2E],
    unk2F: ['uint8_t', 0x2F]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedCollisionInnerNode, 0x30);

class CookedCollisionNode extends L.baseClass('CookedNode', 'world') {
  static NAME = "worldCookedCollisionNode";
  static ALIAS = CookedCollisionNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedCollisionNode); }
  /** BufferView<CookedCollisionInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedCollisionInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
  /** CollisionDataView GetCollisionDataView(uint32_t aInnerNodeIndex) */
  GetCollisionDataView(aInnerNodeIndex) {
    const node = this.GetInnerNodes().At(aInnerNodeIndex);
    return new CollisionDataView(this.compiledData, node.dataOffset, node.numActors, node.numShapeInfos,
      node.numShapePositions, node.numShapeRotations, node.numScales, node.numMaterials,
      node.numPresets, node.numShapeIndices, node.numMaterialIndices);
  }
}
L.struct(CookedCollisionNode, 'world::CookedCollisionNode', {
  base: 'CookedNode',
  fields: {
    unk38: ['uint8_t[0x40 - 0x38]', 0x38],
    cookedData: ['DynArray<uint8_t>', 0x40],
    cookedElementSize: ['uint32_t', 0x50],
    unk54: ['uint8_t[0x58 - 0x54]', 0x54],
    compiledData: ['DataBuffer', 0x58]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedCollisionNode, 0x80);
L.RED4EXT_ASSERT_OFFSET(CookedCollisionNode, 'cookedData', 0x40);
L.RED4EXT_ASSERT_OFFSET(CookedCollisionNode, 'compiledData', 0x58);

L.alias('worldCookedCollisionNode', 'world::CookedCollisionNode', '');
L.alias('worldCookedCollisionInnerNode', 'world::CookedCollisionInnerNode', '');

module.exports = {world: {CookedCollisionInnerNode, CookedCollisionNode}};

// `using` names of the header
module.exports.worldCookedCollisionNode = CookedCollisionNode; // using worldCookedCollisionNode = world::CookedCollisionNode;
module.exports.worldCookedCollisionInnerNode = CookedCollisionInnerNode; // using worldCookedCollisionInnerNode = world::CookedCollisionInnerNode;
