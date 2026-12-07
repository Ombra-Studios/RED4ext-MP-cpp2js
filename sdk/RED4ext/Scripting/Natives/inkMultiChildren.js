'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkMultiChildren.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
const Generated = require('./Generated/index.js');
for (const header of ['ink/Children']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class MultiChildren extends L.baseClass('Children', 'ink') {
  static NAME = "inkMultiChildren";
  static ALIAS = MultiChildren.NAME;
  constructor() { super(); L.zeroInit(this, MultiChildren); }
}
L.struct(MultiChildren, 'ink::MultiChildren', {
  base: 'Children',
  fields: {
    lock: ['SharedSpinLock', 0x30],
    children: ['DynArray<Handle<Widget>>', 0x38]
  }
});
L.RED4EXT_ASSERT_SIZE(MultiChildren, 0x48);

module.exports = {ink: {MultiChildren}};
