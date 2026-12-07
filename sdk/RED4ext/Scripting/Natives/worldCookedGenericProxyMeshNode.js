'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedGenericProxyMeshNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
const {BufferView} = require('../../Views/BufferView.js'); // included through the base class header
const Generated = require('./Generated/index.js');
for (const header of ['world/CookedPrefabProxyMeshNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CookedGenericProxyMeshInnerNode extends L.baseClass('CookedMeshInnerNode', 'world') {
  constructor() { super(); L.zeroInit(this, CookedGenericProxyMeshInnerNode); }
}
L.struct(CookedGenericProxyMeshInnerNode, 'world::CookedGenericProxyMeshInnerNode', {
  base: 'CookedMeshInnerNode',
  pack: 1,
  fields: {
    nbNodesUnderProxy: ['uint32_t', 0x21],
    nearAutoHideDistance: ['float', 0x25]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedGenericProxyMeshInnerNode, 0x29);

class CookedGenericProxyMeshNode extends L.baseClass('CookedPrefabProxyMeshNode', 'world') {
  static NAME = "worldCookedGenericProxyMeshNode";
  static ALIAS = CookedGenericProxyMeshNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedGenericProxyMeshNode); }
  /** BufferView<CookedGenericProxyMeshInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedGenericProxyMeshInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
}
L.struct(CookedGenericProxyMeshNode, 'world::CookedGenericProxyMeshNode', {
  base: 'CookedPrefabProxyMeshNode'
});
L.RED4EXT_ASSERT_SIZE(CookedGenericProxyMeshNode, 0x58);

L.alias('worldCookedGenericProxyMeshNode', 'world::CookedGenericProxyMeshNode', '');
L.alias('worldCookedGenericProxyMeshInnerNode', 'world::CookedGenericProxyMeshInnerNode', '');

module.exports = {world: {CookedGenericProxyMeshInnerNode, CookedGenericProxyMeshNode}};

// `using` names of the header
module.exports.worldCookedGenericProxyMeshNode = CookedGenericProxyMeshNode; // using worldCookedGenericProxyMeshNode = world::CookedGenericProxyMeshNode;
module.exports.worldCookedGenericProxyMeshInnerNode = CookedGenericProxyMeshInnerNode; // using worldCookedGenericProxyMeshInnerNode = world::CookedGenericProxyMeshInnerNode;
