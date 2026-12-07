'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entMorphTargetManagerComponent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// `unk98` comes after weightEntries (98), at A8: its upstream name and comment say 98.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['ent/ExternalComponent', 'ent/MorphTargetWeightEntry']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class MorphTargetManagerComponent extends L.baseClass('ent::ExternalComponent', 'ent') {
  static NAME = "entMorphTargetManagerComponent";
  static ALIAS = MorphTargetManagerComponent.NAME;
  constructor() { super(); L.zeroInit(this, MorphTargetManagerComponent); }
}
L.struct(MorphTargetManagerComponent, 'ent::MorphTargetManagerComponent', {
  base: 'ent::ExternalComponent',
  fields: {
    weightEntries: ['DynArray<MorphTargetWeightEntry>', 0x98],
    unk98: ['uint8_t[0x110 - 0xa8]', 0xA8] // the upstream name and comment say 98
  }
});
L.RED4EXT_ASSERT_SIZE(MorphTargetManagerComponent, 0x110);

L.alias('entMorphTargetManagerComponent', 'ent::MorphTargetManagerComponent', '');

module.exports = {ent: {MorphTargetManagerComponent}};

// `using` names of the header
module.exports.entMorphTargetManagerComponent = MorphTargetManagerComponent; // using entMorphTargetManagerComponent = ent::MorphTargetManagerComponent;
