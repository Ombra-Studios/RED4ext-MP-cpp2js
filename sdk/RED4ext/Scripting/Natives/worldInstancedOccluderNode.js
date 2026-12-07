'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldInstancedOccluderNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['Box', 'Matrix', 'vis/WorldOccluderType', 'world/Node']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class InstancedOccluderNode extends L.baseClass('world::Node', 'world') {
  static NAME = "worldInstancedOccluderNode";
  static ALIAS = InstancedOccluderNode.NAME;
  constructor() { super(); L.zeroInit(this, InstancedOccluderNode); }
}
L.struct(InstancedOccluderNode, 'world::InstancedOccluderNode', {
  base: 'world::Node',
  align: 0x10,
  fields: {
    worldTransforms: ['DynArray<Matrix>', 0x38],
    worldBounds: ['Box', 0x50],
    mesh: ['RaRef<CMesh>', 0x70],
    autohideDistanceScale: ['uint8_t', 0x78],
    occluderType: ['vis::WorldOccluderType', 0x79],
    unk7A: ['uint8_t[0x80 - 0x7A]', 0x7A]
  }
});
L.RED4EXT_ASSERT_SIZE(InstancedOccluderNode, 0x80);
L.RED4EXT_ASSERT_OFFSET(InstancedOccluderNode, 'worldTransforms', 0x38);

L.alias('worldInstancedOccluderNode', 'world::InstancedOccluderNode', '');

module.exports = {world: {InstancedOccluderNode}};

// `using` names of the header
module.exports.worldInstancedOccluderNode = InstancedOccluderNode; // using worldInstancedOccluderNode = world::InstancedOccluderNode;
