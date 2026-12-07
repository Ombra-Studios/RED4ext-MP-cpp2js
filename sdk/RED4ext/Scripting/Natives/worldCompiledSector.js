'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCompiledSector.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['world/CompiledNodeInstanceSetupInfoBuffer']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CompiledSector {
  static NAME = "worldCompiledSector";
  static ALIAS = CompiledSector.NAME;
  constructor() { L.zeroInit(this, CompiledSector); }
}
L.struct(CompiledSector, 'world::CompiledSector', {
  fields: {
    buffer: ['CompiledNodeInstanceSetupInfoBuffer', 0x0],
    nodes: ['DynArray<Handle<worldNode>>', 0x30],
    nodeRefs: ['DynArray<NodeRef>', 0x40],
    variantIndices: ['DynArray<uint32_t>', 0x50],
    persisentNodeIndex: ['uint32_t', 0x60],
    unk64: ['uint8_t[0x68 - 0x64]', 0x64]
  }
});
L.RED4EXT_ASSERT_SIZE(CompiledSector, 0x68);

L.alias('worldCompiledSector', 'world::CompiledSector', '');

module.exports = {world: {CompiledSector}};

// `using` names of the header
module.exports.worldCompiledSector = CompiledSector; // using worldCompiledSector = world::CompiledSector;
