'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkControllerProcessor.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../ISerializable.js');

class ControllerProcessor extends L.baseClass('ISerializable', 'ink') {
  static NAME = "inkControllerProcessor";
  static ALIAS = ControllerProcessor.NAME;
  constructor() { super(); L.zeroInit(this, ControllerProcessor); }
}
L.struct(ControllerProcessor, 'ink::ControllerProcessor', {
  base: 'ISerializable',
  fields: {
    unk30: ['uint64_t', 0x30],
    unk38: ['DynArray<void*>', 0x38],
    unk48: ['uint64_t', 0x48],
    controllers: ['DynArray<Handle<IWidgetController>>', 0x50],
    unk60: ['uint8_t[0x90 - 0x60]', 0x60]
  }
});
L.RED4EXT_ASSERT_SIZE(ControllerProcessor, 0x90);
L.RED4EXT_ASSERT_OFFSET(ControllerProcessor, 'controllers', 0x50);

module.exports = {ink: {ControllerProcessor}};
