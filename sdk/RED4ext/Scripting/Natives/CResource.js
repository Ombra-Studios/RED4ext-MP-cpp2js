'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/CResource.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../ISerializable.js');
require('../../ResourcePath.js');
const Generated = require('./Generated/index.js');
for (const header of ['ECookingPlatform']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CResource extends L.baseClass('ISerializable', '') {
  static NAME = "CResource";
  static ALIAS = CResource.NAME;
  constructor() { super(); L.zeroInit(this, CResource); }
}
L.struct(CResource, 'CResource', {
  base: 'ISerializable',
  fields: {
    path: ['ResourcePath', 0x30],
    cookingPlatform: ['ECookingPlatform', 0x38]
  }
});
L.RED4EXT_ASSERT_SIZE(CResource, 0x40);

module.exports = {CResource};
