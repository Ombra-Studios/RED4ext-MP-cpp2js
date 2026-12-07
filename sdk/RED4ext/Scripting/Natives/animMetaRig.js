'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/animMetaRig.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['QsTransform']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class MetaRig {
  constructor() { L.zeroInit(this, MetaRig); }
}
L.struct(MetaRig, 'anim::MetaRig', {
  fields: {
    boneTransforms: ['DynArray<QsTransform>', 0x0],
    parentIndeces: ['DynArray<int16_t>', 0x10],
    boneNames: ['DynArray<CName>', 0x20],
    unk30: ['DynArray<uint16_t>', 0x30],
    referenceTracks: ['DynArray<float>', 0x40],
    trackNames: ['DynArray<CName>', 0x50],
    hash: ['uint64_t', 0x60],
    unk68: ['DynArray<uint64_t>', 0x68]
  }
});
L.RED4EXT_ASSERT_SIZE(MetaRig, 0x78);

class MetaRigReference {
  constructor() { L.zeroInit(this, MetaRigReference); }
}
L.struct(MetaRigReference, 'anim::MetaRigReference', {
  fields: {
    metaRigID: ['uint32_t', 0x0],
    unk04: ['uint32_t', 0x4],
    metaRig: ['MetaRig*', 0x8],
    unk10: ['bool', 0x10],
    unk11: ['bool', 0x11]
  }
});
L.RED4EXT_ASSERT_SIZE(MetaRigReference, 0x18);

class MetaRigInfo {
  constructor() { L.zeroInit(this, MetaRigInfo); }
}
L.struct(MetaRigInfo, 'anim::MetaRigInfo', {
  fields: {
    metaRigReferences: ['DynArray<MetaRigReference*>', 0x0],
    unk10: ['uint32_t', 0x10],
    unk14: ['uint32_t', 0x14]
  }
});
L.RED4EXT_ASSERT_SIZE(MetaRigInfo, 0x18);

module.exports = {anim: {MetaRig, MetaRigReference, MetaRigInfo}};
