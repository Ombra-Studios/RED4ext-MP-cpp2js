'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCookedStaticDecalNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetInnerNodes() views the bytes of `cookedData` as inner nodes that lie `cookedElementSize` bytes apart: the
// elements of the view read and write those bytes (see Views/BufferView.js).
const L = require('../../../runtime/layout.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const {BufferView} = require('../../Views/BufferView.js');
const Generated = require('./Generated/index.js');
for (const header of ['EDecalRenderMode', 'ERenderObjectType', 'HDRColor', 'RenderDecalNormalsBlendingMode', 'world/CookedNode']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CookedStaticDecalInnerNode {
  constructor() { L.zeroInit(this, CookedStaticDecalInnerNode); }
}
L.struct(CookedStaticDecalInnerNode, 'world::CookedStaticDecalInnerNode', {
  pack: 1,
  fields: {
    material: ['RaRef<IMaterial>', 0x0],
    forcedAutoHideDistance: ['float', 0x8],
    autoHideDistance: ['float', 0xC],
    alpha: ['float', 0x10],
    normalThreshold: ['float', 0x14],
    roughnessScale: ['float', 0x18],
    orderNo: ['uint16_t', 0x1C],
    diffuseColorScaleIndex: ['uint16_t', 0x1E],
    surfaceType: ['ERenderObjectType', 0x20],
    decalRenderMode: ['EDecalRenderMode', 0x21],
    normalsBlendingMode: ['RenderDecalNormalsBlendingMode', 0x22],
    flags: ['uint8_t', 0x23]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedStaticDecalInnerNode, 0x24);

class CookedStaticDecalNode extends L.baseClass('CookedNode', 'world') {
  static NAME = "worldCookedStaticDecalNode";
  static ALIAS = CookedStaticDecalNode.NAME;
  constructor() { super(); L.zeroInit(this, CookedStaticDecalNode); }
  /** BufferView<CookedStaticDecalInnerNode> GetInnerNodes() */
  GetInnerNodes() {
    return new (BufferView.of(CookedStaticDecalInnerNode))(this.cookedData.Data(), this.cookedData.Size(), this.cookedElementSize);
  }
}
L.struct(CookedStaticDecalNode, 'world::CookedStaticDecalNode', {
  base: 'CookedNode',
  fields: {
    unk38: ['uint8_t[0x40 - 0x38]', 0x38],
    cookedData: ['DynArray<uint8_t>', 0x40],
    cookedElementSize: ['uint32_t', 0x50],
    unk54: ['uint8_t[0x58 - 0x54]', 0x54],
    diffuseColorScales: ['DynArray<HDRColor>', 0x58]
  }
});
L.RED4EXT_ASSERT_SIZE(CookedStaticDecalNode, 0x68);
L.RED4EXT_ASSERT_OFFSET(CookedStaticDecalNode, 'cookedData', 0x40);
L.RED4EXT_ASSERT_OFFSET(CookedStaticDecalNode, 'diffuseColorScales', 0x58);

L.alias('worldCookedStaticDecalNode', 'world::CookedStaticDecalNode', '');
L.alias('worldCookedStaticDecalInnerNode', 'world::CookedStaticDecalInnerNode', '');

module.exports = {world: {CookedStaticDecalInnerNode, CookedStaticDecalNode}};

// `using` names of the header
module.exports.worldCookedStaticDecalNode = CookedStaticDecalNode; // using worldCookedStaticDecalNode = world::CookedStaticDecalNode;
module.exports.worldCookedStaticDecalInnerNode = CookedStaticDecalInnerNode; // using worldCookedStaticDecalInnerNode = world::CookedStaticDecalInnerNode;
