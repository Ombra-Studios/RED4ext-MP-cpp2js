'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedFoliageDestructionNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
const {BufferView} = require('../../Views/BufferView.js'); // included through the base class header
const Generated = require('./Generated/index.js');
for (const header of ['world/CookedCollisionNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CookedFoliageDestructionInnerNode extends L.baseClass('CookedCollisionInnerNode', 'world') {
  constructor() { super(); L.zeroInit(this, CookedFoliageDestructionInnerNode); }
}
L.struct(CookedFoliageDestructionInnerNode, 'world::CookedFoliageDestructionInnerNode', {
  base: 'CookedCollisionInnerNode',
  pack: 1,
  fields: {
    unk30: ['uint8_t[0x40 - 0x30]', 0x30],
    foliageResourceHash: ['uint64_t', 0x40],
    populationIndex: ['uint32_t', 0x48],
    populationCount: ['uint32_t', 0x4C]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedFoliageDestructionInnerNode, 0x50);

class CookedFoliageDestructionNode extends L.baseClass('CookedCollisionNode', 'world') {
  static NAME = "worldCookedFoliageDestructionNode";
  static ALIAS = CookedFoliageDestructionNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedFoliageDestructionNode); }
  /** BufferView<CookedFoliageDestructionInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedFoliageDestructionInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
}
L.struct(CookedFoliageDestructionNode, 'world::CookedFoliageDestructionNode', {
  base: 'CookedCollisionNode',
  fields: {
    populationIndices: ['DynArray<uint32_t>', 0x80],
    dataVersion: ['uint32_t', 0x90]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedFoliageDestructionNode, 0x98);
L.RED4EXT_ASSERT_OFFSET(CookedFoliageDestructionNode, 'populationIndices', 0x80);
L.RED4EXT_ASSERT_OFFSET(CookedFoliageDestructionNode, 'dataVersion', 0x90);

L.alias('worldCookedFoliageDestructionNode', 'world::CookedFoliageDestructionNode', '');
L.alias('worldCookedFoliageDestructionInnerNode', 'world::CookedFoliageDestructionInnerNode', '');

module.exports = {world: {CookedFoliageDestructionInnerNode, CookedFoliageDestructionNode}};

// `using` names of the header
module.exports.worldCookedFoliageDestructionNode = CookedFoliageDestructionNode; // using worldCookedFoliageDestructionNode = world::CookedFoliageDestructionNode;
module.exports.worldCookedFoliageDestructionInnerNode = CookedFoliageDestructionInnerNode; // using worldCookedFoliageDestructionInnerNode = world::CookedFoliageDestructionInnerNode;
