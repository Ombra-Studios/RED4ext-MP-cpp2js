'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/animKeyFrames.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The offsets are the ones the compiler produces (they satisfy the asserted sizes). Some upstream comments
// differ: in KeyFrameCompressed / KeyFrameRaw they count from the end of the KeyFrameHeader base, and in
// KeyFrameConst / TrackKeyConst they describe a packed layout (the float is aligned to 4 here).
const L = require('../../../runtime/layout.js');

const KeyFrameChannel = L.defineEnum('anim::KeyFrameChannel', 'int32_t', {Translation: 0, Rotation: 1, Scale: 2});

class KeyFrameHeader {
  constructor() { L.zeroInit(this, KeyFrameHeader); }
}
L.struct(KeyFrameHeader, 'anim::KeyFrameHeader', {
  fields: {
    timeNormalized: ['uint16_t', 0x0],
    boneIndex: 'uint16_t:13',
    channel: 'uint16_t:2',
    rotationWSign: 'uint16_t:1'
  }
});
L.RED4EXT_ASSERT_SIZE(KeyFrameHeader, 0x4);
L.RED4EXT_ASSERT_OFFSET(KeyFrameHeader, 'timeNormalized', 0x0);

class KeyFrameCompressed extends L.baseClass('KeyFrameHeader', 'anim') {
  constructor() { super(); L.zeroInit(this, KeyFrameCompressed); }
}
L.struct(KeyFrameCompressed, 'anim::KeyFrameCompressed', {
  base: 'KeyFrameHeader',
  fields: {
    x: ['uint16_t', 0x4], // the upstream comment says 00 (after the 4 bytes of the header)
    y: ['uint16_t', 0x6], // 02
    z: ['uint16_t', 0x8]  // 04
  }
});
L.RED4EXT_ASSERT_SIZE(KeyFrameCompressed, 0xA);

class KeyFrameRaw extends L.baseClass('KeyFrameHeader', 'anim') {
  constructor() { super(); L.zeroInit(this, KeyFrameRaw); }
}
L.struct(KeyFrameRaw, 'anim::KeyFrameRaw', {
  base: 'KeyFrameHeader',
  fields: {
    x: ['float', 0x4], // the upstream comment says 00 (after the 4 bytes of the header)
    y: ['float', 0x8], // 04
    z: ['float', 0xC]  // 08
  }
});
L.RED4EXT_ASSERT_SIZE(KeyFrameRaw, 0x10);

class KeyFrameConst {
  constructor() { L.zeroInit(this, KeyFrameConst); }
}
L.struct(KeyFrameConst, 'anim::KeyFrameConst', {
  fields: {
    boneIndex: 'uint16_t:13',
    channel: 'uint16_t:2',
    rotationWSign: 'uint16_t:1',
    x: ['float', 0x4], // the upstream comment says 02
    y: ['float', 0x8], // 06
    z: ['float', 0xC]  // 0A
  }
});
L.RED4EXT_ASSERT_SIZE(KeyFrameConst, 0x10);

class TrackKey {
  constructor() { L.zeroInit(this, TrackKey); }
}
L.struct(TrackKey, 'anim::TrackKey', {
  fields: {
    time: ['uint16_t', 0x0],
    index: ['uint16_t', 0x2],
    value: ['float', 0x4]
  }
});
L.RED4EXT_ASSERT_SIZE(TrackKey, 0x8);

class TrackKeyConst {
  constructor() { L.zeroInit(this, TrackKeyConst); }
}
L.struct(TrackKeyConst, 'anim::TrackKeyConst', {
  fields: {
    index: ['uint16_t', 0x0],
    value: ['float', 0x4] // the upstream comment says 02 ("6 Bytes?")
  }
});
L.RED4EXT_ASSERT_SIZE(TrackKeyConst, 0x8);

module.exports = {anim: {KeyFrameChannel, KeyFrameHeader, KeyFrameCompressed, KeyFrameRaw, KeyFrameConst, TrackKey, TrackKeyConst}};
