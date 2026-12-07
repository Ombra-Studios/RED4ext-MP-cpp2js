'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/animAnimatedObject.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The padding arrays of the upstream struct end before the offsets its comments give, so the compiler places
// cameraDistanceLevel at 98 (comment: 9C), unkA0 at 9C, lastDistanceLevel at A4 (comment: AC) and unkB0 at A8.
// objectBounds is aligned to 0x10 and lands on C0 as commented; the asserted size (0x100) holds.
const L = require('../../../runtime/layout.js');
require('./animMetaRig.js');
const Generated = require('./Generated/index.js');
for (const header of ['Box']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class AnimatedObject {
  constructor() { L.zeroInit(this, AnimatedObject); }
}
L.struct(AnimatedObject, 'anim::AnimatedObject', {
  fields: {
    metaRigID: ['uint64_t', 0x0],
    metaRig: ['anim::MetaRig*', 0x8],
    metaRigInfo: ['anim::MetaRigInfo*', 0x10],
    unk18: ['uint8_t[0x98 - 0x18]', 0x18],
    cameraDistanceLevel: ['uint32_t', 0x98],  // the upstream comment says 9C
    unkA0: ['uint8_t[0xA8 - 0xA0]', 0x9C],    // A0
    lastDistanceLevel: ['uint32_t', 0xA4],    // AC
    unkB0: ['uint8_t[0xC0 - 0xB0]', 0xA8],    // B0
    objectBounds: ['Box', 0xC0],
    unkE0: ['uint32_t', 0xE0],
    distanceFromCamera: ['float', 0xE4],
    unkE8: ['uint8_t[0x100 - 0xE8]', 0xE8]
  }
});
L.RED4EXT_ASSERT_SIZE(AnimatedObject, 0x100);

module.exports = {anim: {AnimatedObject}};
