'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/IMaterial.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['CResource']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class IMaterial extends L.baseClass('CResource', '') {
  static NAME = "IMaterial";
  static ALIAS = IMaterial.NAME;
  constructor() { super(); L.zeroInit(this, IMaterial); }
}
L.struct(IMaterial, 'IMaterial', {
  base: 'CResource',
  fields: {
    unk40: ['uint8_t[0x48 - 0x40]', 0x40],
    baseMaterial: ['Ref<IMaterial>', 0x48],
    unk60: ['uint8_t[0x78 - 0x60]', 0x60]
  }
});
L.RED4EXT_ASSERT_SIZE(IMaterial, 0x78);

module.exports = {IMaterial};
