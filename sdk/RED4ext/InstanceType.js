'use strict';
// Translated from RED4ext.SDK include/RED4ext/InstanceType.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// union ScriptInstanceUnion: one pointer seen through 36 differently typed members
// (RED4EXT_DECLARE_TYPE(type, name) declares `const type* const_name; type* name;`). Every member is a pointer, so
// in JS they all read and write the same slot.
const L = require('../runtime/layout.js');
const {RED4EXT_DECLARE_TYPE} = require('./Common.js');
require('./Containers/DynArray.js');
require('./Handle.js');

const MEMBERS = [
  ['void', 'ptr'], ['uint8_t', 'u8'], ['int8_t', 'i8'], ['uint16_t', 'u16'], ['int16_t', 'i16'], ['uint32_t', 'u32'], ['int32_t', 'i32'],
  ['uint64_t', 'u64'], ['int64_t', 'i64'], ['CString', 'str'], ['TweakDBID', 'tdbid'], ['ItemID', 'itemid'], ['ISerializable', 'serializable'],
  ['IScriptable', 'scriptable'], ['Handle<IScriptable>', 'ref'], ['WeakHandle<IScriptable>', 'wref'], ['DynArray<void*>', 'array'],
  ['DynArray<Handle<IScriptable>>', 'array_ref'],
];

const SLOT = Symbol('ScriptInstanceUnion.pointer');

class ScriptInstanceUnion {
  constructor(aPointer = null) { this[SLOT] = aPointer; }
}
const fields = {};
for (const [type, name] of MEMBERS) {
  Object.assign(fields, RED4EXT_DECLARE_TYPE(type, name));
  for (const member of ['const_' + name, name]) {
    Object.defineProperty(ScriptInstanceUnion.prototype, member, {
      get() { return this[SLOT]; },
      set(v) { this[SLOT] = v; },
      enumerable: true, configurable: true,
    });
  }
}
L.struct(ScriptInstanceUnion, 'ScriptInstanceUnion', {union: fields});
L.RED4EXT_ASSERT_SIZE(ScriptInstanceUnion, 0x8);

module.exports = {ScriptInstanceUnion};
