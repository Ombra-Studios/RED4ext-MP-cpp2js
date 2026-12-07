'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameIAttachmentSlotsListener.hpp + gameIAttachmentSlotsListener-inl.hpp
// (src/Scripting/Natives/gameIAttachmentSlotsListener.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Every virtual has the default body of the -inl.hpp (the parameters are unused); a listener overrides them.
const L = require('../../../runtime/layout.js');
const {RED4EXT_UNUSED_PARAMETER} = require('../../Common.js');
require('../IScriptable.js');

class IAttachmentSlotsListener extends L.baseClass('IScriptable', 'game') {
  static NAME = "gameIAttachmentSlotsListener";
  static ALIAS = "AttachmentSlotsListener";
  constructor() { super(); L.zeroInit(this, IAttachmentSlotsListener); }
  /** virtual void OnItemEquippingStarted(const ItemID& aItemID, TweakDBID aSlotID); // 108 */
  OnItemEquippingStarted(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemEquippingCanceled(const ItemID& aItemID, TweakDBID aSlotID); // 110 */
  OnItemEquippingCanceled(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemEquipped(const ItemID& aItemID, TweakDBID aSlotID); // 118 */
  OnItemEquipped(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemEquippedComplete(const ItemID& aItemID, TweakDBID aSlotID); // 120 */
  OnItemEquippedComplete(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemEquippedVisual(const ItemID& aItemID, TweakDBID aSlotID); // 128 */
  OnItemEquippedVisual(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemUnequippingStarted(const ItemID& aItemID, TweakDBID aSlotID); // 130 */
  OnItemUnequippingStarted(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemUnequippingCanceled(const ItemID& aItemID, TweakDBID aSlotID); // 138 */
  OnItemUnequippingCanceled(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemUnequipped(const ItemID& aItemID, TweakDBID aSlotID); // 140 */
  OnItemUnequipped(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnItemUnequippedComplete(const ItemID& aItemID, TweakDBID aSlotID); // 148 */
  OnItemUnequippedComplete(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnAttachmentPreRefreshed(const ItemID& aItemID, TweakDBID aSlotID); // 150 */
  OnAttachmentPreRefreshed(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnAttachmentRefreshed(const ItemID& aItemID, TweakDBID aSlotID); // 158 */
  OnAttachmentRefreshed(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnChangeAppearanceComplete(const ItemID& aItemID, TweakDBID aSlotID); // 160 */
  OnChangeAppearanceComplete(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
  /** virtual void OnChangeAppearanceCanceled(const ItemID& aItemID, TweakDBID aSlotID); // 168 */
  OnChangeAppearanceCanceled(aItemID, aSlotID) {
    RED4EXT_UNUSED_PARAMETER(aItemID);
    RED4EXT_UNUSED_PARAMETER(aSlotID);
  }
}
L.struct(IAttachmentSlotsListener, 'game::IAttachmentSlotsListener', {
  base: 'IScriptable',
  vtable: {
    OnItemEquippingStarted: 0x108,
    OnItemEquippingCanceled: 0x110,
    OnItemEquipped: 0x118,
    OnItemEquippedComplete: 0x120,
    OnItemEquippedVisual: 0x128,
    OnItemUnequippingStarted: 0x130,
    OnItemUnequippingCanceled: 0x138,
    OnItemUnequipped: 0x140,
    OnItemUnequippedComplete: 0x148,
    OnAttachmentPreRefreshed: 0x150,
    OnAttachmentRefreshed: 0x158,
    OnChangeAppearanceComplete: 0x160,
    OnChangeAppearanceCanceled: 0x168
  }
});
L.RED4EXT_ASSERT_SIZE(IAttachmentSlotsListener, 0x40);

L.alias('gameIAttachmentSlotsListener', 'game::IAttachmentSlotsListener', '');
L.alias('AttachmentSlotsListener', 'game::IAttachmentSlotsListener', '');

module.exports = {game: {IAttachmentSlotsListener}};

// `using` names of the header
module.exports.gameIAttachmentSlotsListener = IAttachmentSlotsListener; // using gameIAttachmentSlotsListener = game::IAttachmentSlotsListener;
module.exports.AttachmentSlotsListener = IAttachmentSlotsListener; // using AttachmentSlotsListener = game::IAttachmentSlotsListener;

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('../../NativeTypes.js');
