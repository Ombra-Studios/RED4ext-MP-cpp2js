'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldStreamingSector.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['CResource', 'world/CompiledSector', 'world/StreamingSectorCategory']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class StreamingSector extends L.baseClass('CResource', 'world') {
  static NAME = "worldStreamingSector";
  static ALIAS = StreamingSector.NAME;
  constructor() { super(); L.zeroInit(this, StreamingSector); }
}
L.struct(StreamingSector, 'world::StreamingSector', {
  base: 'CResource',
  fields: {
    compiled: ['CompiledSector', 0x40],
    localInplaceResource: ['DynArray<Ref<CResource>>', 0xA8],
    unkB8: ['uint8_t[0xC8 - 0xB8]', 0xB8],
    externInplaceResource: ['RaRef<StreamingSectorInplaceContent>', 0xC8],
    unkD0: ['uint8_t[0xE0 - 0xD0]', 0xD0],
    level: ['uint8_t', 0xE0],
    category: ['StreamingSectorCategory', 0xE1],
    unkE2: ['uint8_t[0xE8 - 0xE2]', 0xE2]
  }
});
L.RED4EXT_ASSERT_SIZE(StreamingSector, 0xE8);

L.alias('worldStreamingSector', 'world::StreamingSector', '');

module.exports = {world: {StreamingSector}};

// `using` names of the header
module.exports.worldStreamingSector = StreamingSector; // using worldStreamingSector = world::StreamingSector;
