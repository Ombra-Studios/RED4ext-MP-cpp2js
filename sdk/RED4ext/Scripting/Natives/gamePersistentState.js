'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gamePersistentState.hpp + gamePersistentState-inl.hpp
// (src/Scripting/Natives/gamePersistentState.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Every virtual has the default body of the -inl.hpp (empty).
const L = require('../../../runtime/layout.js');
const {RED4EXT_UNUSED_PARAMETER} = require('../../Common.js');
require('../IScriptable.js');

class PersistentState extends L.baseClass('IScriptable', 'game') {
  static NAME = "gamePersistentState";
  static ALIAS = "PersistentState";
  constructor() { super(); L.zeroInit(this, PersistentState); }
  /** virtual void OnInitialize(); // 110 */
  OnInitialize() {}
  /** virtual void sub_118(); // 118 */
  sub_118() {}
  /** virtual void sub_120(void* a1); // 120 - Called during PersistencySystem::OnInitialize on default object */
  sub_120(a1) { RED4EXT_UNUSED_PARAMETER(a1); }
  /** virtual void sub_128(void* a1); // 128 */
  sub_128(a1) { RED4EXT_UNUSED_PARAMETER(a1); }
}
L.struct(PersistentState, 'game::PersistentState', {
  base: 'IScriptable',
  vtable: {
    OnInitialize: 0x110,
    sub_118: 0x118,
    sub_120: 0x120,
    sub_128: 0x128
  },
  fields: {
    unk40: ['uint8_t[0x68 - 0x40]', 0x40]
  }
});
L.RED4EXT_ASSERT_SIZE(PersistentState, 0x68);

module.exports = {game: {PersistentState}};
