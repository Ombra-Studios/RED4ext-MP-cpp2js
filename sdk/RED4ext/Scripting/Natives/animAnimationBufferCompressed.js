'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/animAnimationBufferCompressed.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Containers/Span.js');
require('../../NativeTypes.js');
require('./animKeyFrames.js');
require('./animAnimBufferState.js');
const Generated = require('./Generated/index.js');
for (const header of ['anim/AnimDataAddress', 'anim/IAnimationBuffer']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class AnimationBufferCompressed extends L.baseClass('anim::IAnimationBuffer', 'anim') {
  static NAME = "animAnimationBufferCompressed";
  static ALIAS = AnimationBufferCompressed.NAME;
  constructor() { super(); L.zeroInit(this, AnimationBufferCompressed); }
}
L.struct(AnimationBufferCompressed, 'anim::AnimationBufferCompressed', {
  base: 'anim::IAnimationBuffer',
  fields: {
    fallbackFrameIndices: ['DynArray<uint16_t>', 0x30],
    duration: ['float', 0x40],
    numFrames: ['uint32_t', 0x44],
    numExtraJoints: ['uint8_t', 0x48],
    numExtraTracks: ['uint8_t', 0x49],
    isScaleConstant: ['bool', 0x4A],
    hasRawRotations: ['bool', 0x4B],
    numJoints: ['uint16_t', 0x4C],
    numTracks: ['uint16_t', 0x4E],
    numAnimKeysCompressed: ['uint32_t', 0x50],
    numAnimKeysRaw: ['uint32_t', 0x54],
    numConstAnimKeys: ['uint32_t', 0x58],
    numTrackKeys: ['uint32_t', 0x5C],
    numConstTrackKeys: ['uint32_t', 0x60],
    dataAddress: ['AnimDataAddress', 0x64],
    defferedBuffer: ['DeferredDataBuffer', 0x70],
    inplaceCompressedBuffer: ['DataBuffer', 0xC8],
    extraDataNames: ['DynArray<CName>', 0xF0],
    unk100: ['uint8_t[0x110 - 0x100]', 0x100],
    compressedAnimKeys: ['Span<KeyFrameCompressed>', 0x110],
    rawAnimKeys: ['Span<KeyFrameRaw>', 0x120],
    constAnimKeys: ['Span<KeyFrameConst>', 0x130],
    trackKeys: ['Span<TrackKey>', 0x140],
    constTrackKeys: ['Span<TrackKeyConst>', 0x150],
    dataState: ['AnimBufferState', 0x160],
    unk180: ['uint64_t', 0x180]
  }
});
L.RED4EXT_ASSERT_SIZE(AnimationBufferCompressed, 0x188);

L.alias('animAnimationBufferCompressed', 'anim::AnimationBufferCompressed', '');

module.exports = {anim: {AnimationBufferCompressed}};

// `using` names of the header
module.exports.animAnimationBufferCompressed = AnimationBufferCompressed; // using animAnimationBufferCompressed = anim::AnimationBufferCompressed;
