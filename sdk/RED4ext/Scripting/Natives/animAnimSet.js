'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/animAnimSet.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
require('../../NativeTypes.js');
require('./animAnimBufferState.js');
const Generated = require('./Generated/index.js');
for (const header of ['CResource', 'anim/AnimDataChunk', 'anim/AnimFallbackFrameDesc', 'red/TagList']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class AnimSet extends L.baseClass('CResource', 'anim') {
  static NAME = "animAnimSet";
  static ALIAS = AnimSet.NAME;
  constructor() { super(); L.zeroInit(this, AnimSet); }
}
L.struct(AnimSet, 'anim::AnimSet', {
  base: 'CResource',
  fields: {
    animations: ['DynArray<Handle<anim::AnimSetEntry>>', 0x40],
    animationDataChunks: ['DynArray<anim::AnimDataChunk>', 0x50],
    dataState: ['AnimBufferState*', 0x60],
    fallbackAnimDataBuffer: ['DataBuffer', 0x68],
    unk90: ['uint8_t[0xA8 - 0x90]', 0x90],
    fallbackAnimFrameDescs: ['DynArray<anim::AnimFallbackFrameDesc>', 0xA8],
    unkB8: ['uint8_t[0xC8 - 0xB8]', 0xB8],
    fallbackDataAddresses: ['DynArray<uint16_t>', 0xC8],
    fallbackAnimDescIndexes: ['DynArray<uint8_t>', 0xD8],
    fallbackDataAddressIndexes: ['DynArray<uint8_t>', 0xE8],
    fallbackNumPositionData: ['uint16_t', 0xF8],
    fallbackNumRotationData: ['uint16_t', 0xFA],
    fallbackNumFloatTrackData: ['uint16_t', 0xFC],
    unkFE: ['uint8_t[0x130 - 0xFE]', 0xFE],
    rig: ['Ref<anim::Rig>', 0x130],
    tags: ['red::TagList', 0x148],
    unk158: ['uint8_t[0x1E8 - 0x158]', 0x158],
    version: ['uint32_t', 0x1E8],
    unk1EC: ['uint8_t[0x1F0 - 0x1EC]', 0x1EC]
  }
});
L.RED4EXT_ASSERT_SIZE(AnimSet, 0x1F0);

L.alias('animAnimSet', 'anim::AnimSet', '');

module.exports = {anim: {AnimSet}};

// `using` names of the header
module.exports.animAnimSet = AnimSet; // using animAnimSet = anim::AnimSet;
