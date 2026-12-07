'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/IUpdatableSystem.hpp + IUpdatableSystem-inl.hpp
// (src/Scripting/Natives/IUpdatableSystem.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The virtual has the default body of the -inl.hpp (it does nothing); a system overrides it.
const L = require('../../../runtime/layout.js');
const {RED4EXT_UNUSED_PARAMETER} = require('../../Common.js');
require('../IScriptable.js');

class IUpdatableSystem extends L.baseClass('IScriptable', '') {
  static NAME = "IUpdatableSystem";
  static ALIAS = IUpdatableSystem.NAME;
  constructor() { super(); L.zeroInit(this, IUpdatableSystem); }
  /** virtual void OnRegisterUpdates(UpdateRegistrar* aRegistrar); // 108 */
  OnRegisterUpdates(aRegistrar) { RED4EXT_UNUSED_PARAMETER(aRegistrar); }
}
L.struct(IUpdatableSystem, 'IUpdatableSystem', {
  base: 'IScriptable',
  vtable: {
    OnRegisterUpdates: 0x108
  }
});
L.RED4EXT_ASSERT_SIZE(IUpdatableSystem, 0x40);

module.exports = {IUpdatableSystem};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('../../SystemUpdate.js');
