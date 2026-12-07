'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedBendedMeshNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const {BufferView} = require('../../Views/BufferView.js');
const Generated = require('./Generated/index.js');
for (const header of ['Box', 'Matrix', 'shadows/ShadowCastingMode', 'world/CookedNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CookedBendedMeshInnerNode {
  constructor() { L.zeroInit(this, CookedBendedMeshInnerNode); }
}
L.struct(CookedBendedMeshInnerNode, 'world::CookedBendedMeshInnerNode', {
  pack: 1,
  fields: {
    mesh: ['RaRef<CMesh>', 0x0],
    meshAppearance: ['CName', 0x8],
    deformationDataStartIndex: ['uint32_t', 0x10],
    deformationDataCount: ['uint32_t', 0x14],
    deformedBoxIndex: ['uint16_t', 0x18],
    castShadows: ['shadows::ShadowCastingMode', 0x1A],
    castLocalShadows: ['shadows::ShadowCastingMode', 0x1B],
    isBendedRoad: ['bool', 0x1C],
    removeFromRainMap: ['bool', 0x1D]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedBendedMeshInnerNode, 0x1E);

class CookedBendedMeshNode extends L.baseClass('CookedNode', 'world') {
  static NAME = "worldCookedBendedMeshNode";
  static ALIAS = CookedBendedMeshNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedBendedMeshNode); }
  /** BufferView<CookedBendedMeshInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedBendedMeshInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
}
L.struct(CookedBendedMeshNode, 'world::CookedBendedMeshNode', {
  base: 'CookedNode',
  fields: {
    unk38: ['uint8_t[0x40 - 0x38]', 0x38],
    cookedData: ['DynArray<uint8_t>', 0x40],
    cookedElementSize: ['uint32_t', 0x50],
    unk54: ['uint8_t[0x58 - 0x54]', 0x54],
    deformationData: ['DynArray<Matrix>', 0x58],
    deformedBoxes: ['DynArray<Box>', 0x68]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedBendedMeshNode, 0x78);
L.RED4EXT_ASSERT_OFFSET(CookedBendedMeshNode, 'cookedData', 0x40);
L.RED4EXT_ASSERT_OFFSET(CookedBendedMeshNode, 'deformationData', 0x58);
L.RED4EXT_ASSERT_OFFSET(CookedBendedMeshNode, 'deformedBoxes', 0x68);

L.alias('worldCookedBendedMeshNode', 'world::CookedBendedMeshNode', '');
L.alias('worldCookedBendedMeshInnerNode', 'world::CookedBendedMeshInnerNode', '');

module.exports = {world: {CookedBendedMeshInnerNode, CookedBendedMeshNode}};

// `using` names of the header
module.exports.worldCookedBendedMeshNode = CookedBendedMeshNode; // using worldCookedBendedMeshNode = world::CookedBendedMeshNode;
module.exports.worldCookedBendedMeshInnerNode = CookedBendedMeshInnerNode; // using worldCookedBendedMeshInnerNode = world::CookedBendedMeshInnerNode;
