'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/animAnimBufferState.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// `unk1E` follows `state` directly, at 1D (the upstream name and comment say 1E).
const L = require('../../../runtime/layout.js');
require('../../Buffer.js');
require('../../Memory/SharedPtr.js');
require('../../NativeTypes.js');

const AnimBufferState_State = L.defineEnum('anim::AnimBufferState::State', 'uint8_t', {Empty: 0, Loading: 1, Ready: 2, External: 3});

class AnimBufferState {
  constructor() { L.zeroInit(this, AnimBufferState); }
}
L.struct(AnimBufferState, 'anim::AnimBufferState', {
  fields: {
    token: ['SharedPtr<DeferredDataBufferCopyToken>', 0x0],
    job: ['JobHandle', 0x10],
    requestsCounter: ['uint32_t', 0x18],
    state: ['State', 0x1C],
    unk1E: ['uint8_t', 0x1D] // the upstream name and comment say 1E
  }
});
L.RED4EXT_ASSERT_SIZE(AnimBufferState, 0x20);

AnimBufferState.State = AnimBufferState_State;

module.exports = {anim: {AnimBufferState}};
