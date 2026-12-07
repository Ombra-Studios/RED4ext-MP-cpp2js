'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedCableMeshNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
const {BufferView} = require('../../Views/BufferView.js'); // included through the base class header
const Generated = require('./Generated/index.js');
for (const header of ['world/CookedBendedMeshNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CookedCableMeshInnerNode extends L.baseClass('CookedBendedMeshInnerNode', 'world') {
  constructor() { super(); L.zeroInit(this, CookedCableMeshInnerNode); }
}
L.struct(CookedCableMeshInnerNode, 'world::CookedCableMeshInnerNode', {
  base: 'CookedBendedMeshInnerNode',
  pack: 1,
  fields: {
    destructionHashes: ['NodeRef[2]', 0x1E]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedCableMeshInnerNode, 0x2E);

class CookedCableMeshNode extends L.baseClass('CookedBendedMeshNode', 'world') {
  static NAME = "worldCookedCableMeshNode";
  static ALIAS = CookedCableMeshNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedCableMeshNode); }
  /** BufferView<CookedCableMeshInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedCableMeshInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
}
L.struct(CookedCableMeshNode, 'world::CookedCableMeshNode', {
  base: 'CookedBendedMeshNode'
});
L.RED4EXT_ASSERT_SIZE(CookedCableMeshNode, 0x78);

L.alias('worldCookedCableMeshNode', 'world::CookedCableMeshNode', '');
L.alias('worldCookedCableMeshInnerNode', 'world::CookedCableMeshInnerNode', '');

module.exports = {world: {CookedCableMeshInnerNode, CookedCableMeshNode}};

// `using` names of the header
module.exports.worldCookedCableMeshNode = CookedCableMeshNode; // using worldCookedCableMeshNode = world::CookedCableMeshNode;
module.exports.worldCookedCableMeshInnerNode = CookedCableMeshInnerNode; // using worldCookedCableMeshInnerNode = world::CookedCableMeshInnerNode;
