'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkChildren.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../ISerializable.js');

class Children extends L.baseClass('ISerializable', 'ink') {
  static NAME = "inkChildren";
  static ALIAS = Children.NAME;
  constructor() { super(); L.zeroInit(this, Children); }
}
L.struct(Children, 'ink::Children', {
  base: 'ISerializable',
  vtable: {
    GetNumChildren: 0xD8,
    GetChildPtrByIndex: 0xE0,
    GetChildPtrByName: 0xE8,
    GetChildByIndex: 0xF0,
    AddChild: 0xF8,
    InsertChild: 0x100,
    RemoveChild: 0x108,
    RemoveChildByIndex: 0x110,
    RemoveAllChildren: 0x118,
    ReorderChild: 0x120,
    sub_128: 0x128,
    sub_130: 0x130,
    GetChildIndex: 0x138
  }
});
L.RED4EXT_ASSERT_SIZE(Children, 0x30);

module.exports = {ink: {Children}};
