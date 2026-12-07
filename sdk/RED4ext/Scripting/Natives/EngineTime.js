'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/EngineTime.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');

class EngineTime {
  static NAME = "EngineTime";
  static ALIAS = EngineTime.NAME;
  constructor() { L.zeroInit(this, EngineTime); }
}
L.struct(EngineTime, 'EngineTime', {
  fields: {
    ticks: ['uint64_t', 0x0]
  }
});
L.RED4EXT_ASSERT_SIZE(EngineTime, 0x8);

module.exports = {EngineTime};
