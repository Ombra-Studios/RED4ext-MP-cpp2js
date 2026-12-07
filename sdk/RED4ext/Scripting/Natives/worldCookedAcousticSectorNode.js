'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedAcousticSectorNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const {BufferView} = require('../../Views/BufferView.js');
const Generated = require('./Generated/index.js');
for (const header of ['world/AcousticDataResource', 'world/CookedNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CookedAcousticSectorInnerNode {
  constructor() { L.zeroInit(this, CookedAcousticSectorInnerNode); }
}
L.struct(CookedAcousticSectorInnerNode, 'world::CookedAcousticSectorInnerNode', {
  pack: 1,
  fields: {
    data: ['RaRef<AcousticDataResource>', 0x0],
    inSectorCoordsX: ['uint32_t', 0x8],
    inSectorCoordsY: ['uint32_t', 0xC],
    inSectorCoordsZ: ['uint32_t', 0x10],
    edgeMask: ['uint8_t', 0x14]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedAcousticSectorInnerNode, 0x15);

class CookedAcousticSectorNode extends L.baseClass('CookedNode', 'world') {
  static NAME = "worldCookedAcousticSectorNode";
  static ALIAS = CookedAcousticSectorNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedAcousticSectorNode); }
  /** BufferView<CookedAcousticSectorInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedAcousticSectorInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
}
L.struct(CookedAcousticSectorNode, 'world::CookedAcousticSectorNode', {
  base: 'CookedNode',
  fields: {
    unk38: ['uint8_t[0x40 - 0x38]', 0x38],
    cookedData: ['DynArray<uint8_t>', 0x40],
    cookedElementSize: ['uint32_t', 0x50],
    unk54: ['uint8_t[0x58 - 0x54]', 0x54],
    generatorId: ['uint32_t', 0x58]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedAcousticSectorNode, 0x60);
L.RED4EXT_ASSERT_OFFSET(CookedAcousticSectorNode, 'cookedData', 0x40);

L.alias('worldCookedAcousticSectorNode', 'world::CookedAcousticSectorNode', '');
L.alias('worldCookedAcousticSectorInnerNode', 'world::CookedAcousticSectorInnerNode', '');

module.exports = {world: {CookedAcousticSectorInnerNode, CookedAcousticSectorNode}};

// `using` names of the header
module.exports.worldCookedAcousticSectorNode = CookedAcousticSectorNode; // using worldCookedAcousticSectorNode = world::CookedAcousticSectorNode;
module.exports.worldCookedAcousticSectorInnerNode = CookedAcousticSectorInnerNode; // using worldCookedAcousticSectorInnerNode = world::CookedAcousticSectorInnerNode;
