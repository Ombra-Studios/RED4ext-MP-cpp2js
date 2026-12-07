'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/CMaterialInstance.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['IMaterial', 'MaterialParameterInstance']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CMaterialInstance extends L.baseClass('IMaterial', '') {
  static NAME = "CMaterialInstance";
  static ALIAS = CMaterialInstance.NAME;
  constructor() { super(); L.zeroInit(this, CMaterialInstance); }
}
L.struct(CMaterialInstance, 'CMaterialInstance', {
  base: 'IMaterial',
  fields: {
    params: ['DynArray<MaterialParameterInstance>', 0x78],
    enableMask: ['bool', 0x88],
    resourceVersion: ['uint8_t', 0x89],
    unk8A: ['uint8_t[0x90 - 0x8A]', 0x8A],
    audioTag: ['CName', 0x90]
  }
});
L.RED4EXT_ASSERT_SIZE(CMaterialInstance, 0x98);

module.exports = {CMaterialInstance};
