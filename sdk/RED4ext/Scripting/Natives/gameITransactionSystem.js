'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/gameITransactionSystem.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['Transform', 'ent/EntityID', 'game/AttachmentSlotData', 'game/IAttachmentSlotsListener', 'game/IGameSystem', 'game/IInventoryListener', 'game/ItemData', 'game/ItemDropObject', 'game/ItemModParams', 'game/ItemObject', 'game/Object', 'game/StatsBundle', 'game/data/Character_Record', 'game/data/Item_Record', 'game/interactions/SetChoicesEvent', 'game/projectile/SetUpAndLaunchEvent']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class ITransactionSystem extends L.baseClass('IGameSystem', 'game') {
  static NAME = "gameITransactionSystem";
  static ALIAS = "ITransactionSystem";
  constructor() { super(); L.zeroInit(this, ITransactionSystem); }
}
L.struct(ITransactionSystem, 'game::ITransactionSystem', {
  base: 'IGameSystem',
  vtable: {
    GetFirstItemID: 0x1B0,
    InitializeFromCharacterRec: 0x1B8,
    PrefetchItemAppearance: 0x1C0,
    ChangeItemAppearance: 0x1C8,
    GetItemAppearance: 0x1D0,
    ResetItemAppearance: 0x1D8,
    sub_1E0: 0x1E0,
    sub_1E8: 0x1E8,
    ClearAttachmentAppearance: 0x1F0,
    RemoveMoney: 0x1F8,
    TransferMoney: 0x200,
    GiveMoney: 0x208,
    RemoveItemByTDBID: 0x210,
    RemoveItem: 0x218,
    ExtractItem: 0x220,
    ReparentItem: 0x228,
    RemoveAllItemsByIds: 0x230,
    RemoveAllItems: 0x238,
    RemoveItemsByTag: 0x240,
    RemoveItemsOfTweakDBID: 0x248,
    GiveItemByModParams: 0x250,
    GiveItem: 0x258,
    GiveItemByItemQuery: 0x260,
    GiveItems: 0x268,
    GiveItemByItemData: 0x270,
    GiveItemByItemDataToTarget: 0x278,
    GiveItemByItemIDToTarget: 0x280,
    GiveItemsByItemData: 0x288,
    TransferItem: 0x290,
    TransferItems: 0x298,
    TransferAllItems: 0x2A0,
    TakeItem: 0x2A8,
    DropItem: 0x2B0,
    ThrowItem: 0x2B8,
    ReleaseItem: 0x2C0,
    SellItem: 0x2C8,
    SellItemStrict: 0x2D0,
    HasItem: 0x2D8,
    HasItemByItemID: 0x2E0,
    HasTag: 0x2E8,
    GetItemQuantity: 0x2F0,
    GetItemQuantityWithDuplicates: 0x2F8,
    GetItemQuantityByTag: 0x300,
    GetTotalItemQuantity: 0x308,
    GetItemDataByOwnerEntityID: 0x310,
    GetItemData: 0x318,
    GetItemDataByTweakDBID: 0x320,
    GetItemsByTweakDBID: 0x328,
    FetchItemRecord: 0x330,
    GetItemList: 0x338,
    GetItemListByTag: 0x340,
    GetItemListByTags: 0x348,
    GetItemListExcludingTags: 0x350,
    GetItemListFilteredByTags: 0x358,
    GetNumItems: 0x360,
    GenerateLootItemChoices: 0x368,
    SetIllegalToLoot: 0x370,
    GetIllegalToLoot: 0x378,
    InitializeSlots: 0x380,
    RefreshAttachment: 0x388,
    AddAndEquipItem: 0x390,
    AddItemToSlot: 0x398,
    DropItemFromSlot: 0x3A0,
    RemoveItemFromSlot: 0x3A8,
    RemoveItemFromAnySlot: 0x3B0,
    ChangeItemToSlot: 0x3B8,
    ClearAllSlots: 0x3C0,
    IsSlotEmpty: 0x3C8,
    IsSlotEmptySpawningItem: 0x3D0,
    IsSlotSpawningItem: 0x3D8,
    IsSlotSpawningAnyItem: 0x3E0,
    IsSlotLogicallyEmpty: 0x3E8,
    HasItemDataInSlot: 0x3F0,
    HasItemDataInSlotByItemID: 0x3F8,
    HasItemInSlot: 0x400,
    HasItemInSlotByItemID: 0x408,
    HasItemInAnySlotAndGetSlotID: 0x410,
    HasItemInAnySlot: 0x418,
    CanPlaceItemInSlot: 0x420,
    GetItemInSlot: 0x428,
    GetItemInSlotByItemID: 0x430,
    GetAttachedItems: 0x438,
    IterateOnAttachedItems: 0x440,
    FindAttachedItemsIf: 0x448,
    FindSlotData: 0x450,
    CycleActiveItemInSlot: 0x458,
    SetActiveItemInSlot: 0x460,
    EquipActiveItemInSlot: 0x468,
    GetActiveItemInSlot: 0x470,
    CanItemBeActiveInSlot: 0x478,
    GetNextActiveItemInSlot: 0x480,
    RegisterInventoryCallback: 0x488,
    UnregisterInventoryCallback: 0x490,
    RegisterAttachmentSlotsCallback: 0x498,
    UnregisterAttachmentSlotsCallback: 0x4A0,
    RemovePart: 0x4A8,
    AddPart: 0x4B0,
    ForcePartInSlot: 0x4B8,
    CalculateTemporaryStatsBundle: 0x4C0,
    HandlePointOfNoReturnLoot: 0x4C8,
    AddInventoryListenerData: 0x4D0,
    MatchVisualTagByItemID: 0x4D8,
    MatchVisualTag: 0x4E0,
    GetVisualTagsByItemID: 0x4E8,
    GetVisualTags: 0x4F0
  }
});
L.RED4EXT_ASSERT_SIZE(ITransactionSystem, 0x48);

L.alias('game::AttachmentSlotDataPredicate', 'std::function<bool(const AttachmentSlotData&)>', 'game');
L.alias('game::AttachmentSlotDataAction', 'std::function<void(const AttachmentSlotData&)>', 'game');
L.alias('gameITransactionSystem', 'game::ITransactionSystem', '');
L.alias('ITransactionSystem', 'game::ITransactionSystem', '');

module.exports = {game: {ITransactionSystem}};

// `using` names of the header
module.exports.game.AttachmentSlotDataPredicate = Function; // using AttachmentSlotDataPredicate = std::function<bool(const AttachmentSlotData&)>;
module.exports.game.AttachmentSlotDataAction = Function; // using AttachmentSlotDataAction = std::function<void(const AttachmentSlotData&)>;
module.exports.gameITransactionSystem = ITransactionSystem; // using gameITransactionSystem = game::ITransactionSystem;
module.exports.ITransactionSystem = ITransactionSystem; // using ITransactionSystem = game::ITransactionSystem;
