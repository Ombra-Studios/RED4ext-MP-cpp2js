'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/CMeshMaterialEntry.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('./IMaterial.js');

class CMeshMaterialEntry {
  static NAME = "CMeshMaterialEntry";
  static ALIAS = CMeshMaterialEntry.NAME;
  constructor() { L.zeroInit(this, CMeshMaterialEntry); }
}
L.struct(CMeshMaterialEntry, 'CMeshMaterialEntry', {
  fields: {
    materialWeak: ['WeakHandle<IMaterial>', 0x0],
    material: ['Handle<IMaterial>', 0x10],
    name: ['CName', 0x20],
    index: ['uint16_t', 0x28],
    isLocalInstance: ['bool', 0x2A],
    unk2B: ['uint8_t[0x30 - 0x2B]', 0x2B]
  }
});
L.RED4EXT_ASSERT_SIZE(CMeshMaterialEntry, 0x30);

module.exports = {CMeshMaterialEntry};
