'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkIWidgetComponentWrapper.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Handle.js');

class IWidgetComponentWrapper {
  static NAME = "inkIWidgetComponentWrapper";
  static ALIAS = IWidgetComponentWrapper.NAME;
  constructor() { L.zeroInit(this, IWidgetComponentWrapper); }
}
L.struct(IWidgetComponentWrapper, 'ink::IWidgetComponentWrapper', {
  vtable: {
    GetNativeType: 0x0,
    GetType: 0x8,
    GetAllocator: 0x10,
    '~IWidgetComponentWrapper': 0x20,
    sub_20: 0x28,
    sub_28: 0x30,
    GetWindow: 0x38,
    sub_40: 0x40,
    sub_48: 0x48,
    sub_50: 0x50,
    sub_58: 0x58,
    sub_60: 0x60,
    sub_68: 0x68,
    sub_70: 0x70,
    sub_78: 0x78,
    sub_80: 0x80,
    sub_88: 0x88,
    sub_90: 0x90,
    GetGameController: 0x98,
    sub_A0: 0xA0,
    sub_A8: 0xA8,
    sub_B0: 0xB0,
    sub_B8: 0xB8,
    sub_C0: 0xC0,
    sub_C8: 0xC8,
    sub_D0: 0xD0,
    sub_D8: 0xD8,
    sub_E0: 0xE0,
    GetEntityPtr: 0xE8,
    GetWindowPtr: 0xF0,
    sub_F8: 0xF8,
    sub_100: 0x100,
    sub_108: 0x108,
    sub_110: 0x110,
    sub_118: 0x118,
    sub_120: 0x120,
    sub_128: 0x128,
    sub_130: 0x130
  }
});
L.RED4EXT_ASSERT_SIZE(IWidgetComponentWrapper, 0x8);

module.exports = {ink: {IWidgetComponentWrapper}};
