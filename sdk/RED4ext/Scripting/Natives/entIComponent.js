'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entIComponent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../NativeTypes.js');
require('../IScriptable.js');
const Generated = require('./Generated/index.js');
for (const header of ['ent/IAttachment']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class IComponent extends L.baseClass('IScriptable', 'ent') {
  static NAME = "entIComponent";
  static ALIAS = "IComponent";
  constructor() { super(); L.zeroInit(this, IComponent); }
}
L.struct(IComponent, 'ent::IComponent', {
  base: 'IScriptable',
  fields: {
    name: ['CName', 0x40],
    appearanceName: ['CName', 0x48],
    owner: ['Entity*', 0x50],
    unk58: ['void*', 0x58],
    id: ['CRUID', 0x60],
    appearancePath: ['ResourcePath', 0x68],
    attachments: ['DynArray<Handle<IAttachment>>', 0x70],
    unk80: ['uint16_t', 0x80],
    unk82: ['uint8_t[0x8B - 0x82]', 0x82],
    isEnabled: ['bool', 0x8B],
    isReplicable: ['bool', 0x8C],
    unk8D: ['uint8_t[0x90 - 0x8D]', 0x8D]
  }
});
L.RED4EXT_ASSERT_SIZE(IComponent, 0x90);
L.RED4EXT_ASSERT_OFFSET(IComponent, 'isEnabled', 0x8B);

module.exports = {ent: {IComponent}};
