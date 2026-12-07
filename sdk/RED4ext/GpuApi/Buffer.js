'use strict';
// Translated from RED4ext.SDK include/RED4ext/GpuApi/Buffer.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Microsoft::WRL::ComPtr<ID3D12Resource> is a Direct3D interface pointer: a JS runtime has no Direct3D, the member
// is a plain pointer slot (null).
const L = require('../../runtime/layout.js');
require('../Common.js');

class SBufferData {
  constructor() { L.zeroInit(this, SBufferData); }
}
L.struct(SBufferData, 'GpuApi::SBufferData', {fields: {
  bufferSize: ['uint32_t', 0x00],
  unk04: ['uint8_t[0x10 - 0x04]', 0x04],
  bufferResource: ['Microsoft::WRL::ComPtr<ID3D12Resource>', 0x10],
  unk18: ['void*', 0x18],
  unk20: ['uint8_t[0xa8 - 0x20]', 0x20],
}});
L.RED4EXT_ASSERT_SIZE(SBufferData, 0xa8);
L.RED4EXT_ASSERT_OFFSET(SBufferData, 'bufferResource', 0x10);

module.exports = {GpuApi: {SBufferData}};
