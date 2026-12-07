'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/physicsTraceResult.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['Transform', 'Vector3', 'physics/ProxyType', 'physics/SimulationType']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class TraceResult {
  static NAME = "physicsTraceResult";
  static ALIAS = "TraceResult";
  constructor() { L.zeroInit(this, TraceResult); }
}
L.struct(TraceResult, 'physics::TraceResult', {
  align: 0x10,
  fields: {
    position: ['Vector3', 0x0],
    normal: ['Vector3', 0xC],
    material: ['CName', 0x18],
    transform: ['Transform', 0x20],
    unk40: ['uint64_t', 0x40],
    proxyID: ['uint32_t', 0x48],
    actorIndex: ['uint32_t', 0x4C],
    shapeIndex: ['uint32_t', 0x50],
    distance: ['float', 0x54],
    flags: ['uint8_t', 0x58],
    proxyType: ['ProxyType', 0x59],
    simulationType: ['SimulationType', 0x5A]
  }
});
L.RED4EXT_ASSERT_SIZE(TraceResult, 0x60);
L.RED4EXT_ASSERT_OFFSET(TraceResult, 'proxyID', 0x48);
L.RED4EXT_ASSERT_OFFSET(TraceResult, 'actorIndex', 0x4C);
L.RED4EXT_ASSERT_OFFSET(TraceResult, 'proxyType', 0x59);

module.exports = {physics: {TraceResult}};
