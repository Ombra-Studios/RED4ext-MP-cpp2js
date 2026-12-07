'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameAttachmentSlotData.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Handle.js');
require('../../NativeTypes.js');

class AttachmentSlotData {
  static NAME = "gameAttachmentSlotData";
  static ALIAS = "AttachmentSlotData";
  constructor() { L.zeroInit(this, AttachmentSlotData); }
}
L.struct(AttachmentSlotData, 'game::AttachmentSlotData', {
  fields: {
    slotID: ['TweakDBID', 0x0],
    itemObject: ['Handle<game::ItemObject>', 0x8],
    spawningItemID: ['ItemID', 0x18],
    activeItemID: ['ItemID', 0x28],
    prevItemID: ['ItemID', 0x38],
    unk48: ['uint8_t[0x58 - 0x48]', 0x48],
    appearanceItemID: ['ItemID', 0x58],
    unk68: ['uint8_t[0x90 - 0x68]', 0x68]
  }
});
L.RED4EXT_ASSERT_SIZE(AttachmentSlotData, 0x90);

L.alias('gameAttachmentSlotData', 'game::AttachmentSlotData', '');
L.alias('AttachmentSlotData', 'game::AttachmentSlotData', '');

module.exports = {game: {AttachmentSlotData}};

// `using` names of the header
module.exports.gameAttachmentSlotData = AttachmentSlotData; // using gameAttachmentSlotData = game::AttachmentSlotData;
module.exports.AttachmentSlotData = AttachmentSlotData; // using AttachmentSlotData = game::AttachmentSlotData;
