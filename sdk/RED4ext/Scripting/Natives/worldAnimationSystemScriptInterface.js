'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldAnimationSystemScriptInterface.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../IScriptable.js');

class AnimationSystemScriptInterface extends L.baseClass('IScriptable', 'world') {
  static NAME = "worldAnimationSystemScriptInterface";
  static ALIAS = "AnimationSystem";
  constructor() { super(); L.zeroInit(this, AnimationSystemScriptInterface); }
}
L.struct(AnimationSystemScriptInterface, 'world::AnimationSystemScriptInterface', {
  base: 'IScriptable',
  fields: {
    animationSystem: ['AnimationSystem*', 0x40]
  }
});
L.RED4EXT_ASSERT_SIZE(AnimationSystemScriptInterface, 0x48);

L.alias('worldAnimationSystemScriptInterface', 'world::AnimationSystemScriptInterface', '');
L.alias('AnimationSystem', 'world::AnimationSystemScriptInterface', '');

module.exports = {world: {AnimationSystemScriptInterface}};

// `using` names of the header
module.exports.worldAnimationSystemScriptInterface = AnimationSystemScriptInterface; // using worldAnimationSystemScriptInterface = world::AnimationSystemScriptInterface;
module.exports.AnimationSystem = AnimationSystemScriptInterface; // using AnimationSystem = world::AnimationSystemScriptInterface;
