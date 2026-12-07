'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameSaveLock.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The upstream comment places `description` at 04; a CString is aligned to 8, so the compiler puts it at 08
// (the asserted size, 0x28, agrees: 8 + 0x20).
const L = require('../../../runtime/layout.js');
require('../../CString.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['game/SaveLockReason']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class SaveLock {
  static NAME = "gameSaveLock";
  static ALIAS = SaveLock.NAME;
  constructor() { L.zeroInit(this, SaveLock); }
}
L.struct(SaveLock, 'game::SaveLock', {
  fields: {
    reason: ['SaveLockReason', 0x0],
    description: ['CString', 0x8] // the upstream comment says 04
  }
});
L.RED4EXT_ASSERT_SIZE(SaveLock, 0x28);

module.exports = {game: {SaveLock}};
