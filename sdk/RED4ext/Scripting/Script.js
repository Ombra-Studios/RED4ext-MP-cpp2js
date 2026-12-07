'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Script.hpp + include/RED4ext/Scripting/Script-inl.hpp (src/Scripting/Script.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../runtime/layout.js');
require('../Map.js');
require('../NativeTypes.js');

class CCompiledCode {
  constructor() { L.zeroInit(this, CCompiledCode); }
}
L.struct(CCompiledCode, 'CCompiledCode', {
  fields: {
    unk00: ['uint32_t', 0x0],
    unk04: ['uint32_t', 0x4],
    bytecode: ['DataBuffer', 0x8]
  }
});
L.RED4EXT_ASSERT_SIZE(CCompiledCode, 0x30);
L.RED4EXT_ASSERT_OFFSET(CCompiledCode, 'bytecode', 0x8);

module.exports = {CCompiledCode};
