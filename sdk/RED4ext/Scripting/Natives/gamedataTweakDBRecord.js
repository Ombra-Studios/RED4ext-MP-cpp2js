'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gamedataTweakDBRecord.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../IScriptable.js');

class TweakDBRecord extends L.baseClass('IScriptable', 'game::data') {
  static NAME = "gamedataTweakDBRecord";
  static ALIAS = "TweakDBRecord";
  constructor() { super(); L.zeroInit(this, TweakDBRecord); }
}
L.struct(TweakDBRecord, 'game::data::TweakDBRecord', {
  base: 'IScriptable',
  vtable: {
    sub_108: 0x108,
    GetTweakBaseHash: 0x110
  },
  fields: {
    recordID: 'TweakDBID'
  }
});
L.RED4EXT_ASSERT_SIZE(TweakDBRecord, 0x48);

L.alias('gamedataTweakDBRecord', 'game::data::TweakDBRecord', '');
L.alias('TweakDBRecord', 'game::data::TweakDBRecord', '');

module.exports = {game: {data: {TweakDBRecord}}};

// `using` names of the header
module.exports.gamedataTweakDBRecord = TweakDBRecord; // using gamedataTweakDBRecord = game::data::TweakDBRecord;
module.exports.TweakDBRecord = TweakDBRecord; // using TweakDBRecord = game::data::TweakDBRecord;
