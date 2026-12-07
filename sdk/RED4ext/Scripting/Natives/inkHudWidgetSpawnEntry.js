'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkHudWidgetSpawnEntry.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['Vector2', 'game/ui/Context', 'ink/EAnchor', 'ink/Margin', 'ink/SpawnMode', 'ink/WidgetSlotAttachmentParams', 'world/ui/ContextVisibility']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class HudWidgetSpawnEntry {
  static NAME = "inkHudWidgetSpawnEntry";
  static ALIAS = HudWidgetSpawnEntry.NAME;
  constructor() { L.zeroInit(this, HudWidgetSpawnEntry); }
}
L.struct(HudWidgetSpawnEntry, 'ink::HudWidgetSpawnEntry', {
  fields: {
    hudEntryName: ['CName', 0x0],
    enabled: ['bool', 0x8],
    unk09: ['uint8_t[0x10 - 0x9]', 0x9],
    contextVisibility: ['world::ui::ContextVisibility', 0x10],
    gameContextVisibility: ['game::ui::Context', 0x18],
    unk1C: ['uint8_t[0x20 - 0x1C]', 0x1C],
    spawnMode: ['ink::SpawnMode', 0x20],
    unk24: ['uint8_t[0x28 - 0x24]', 0x24],
    widgetResource: ['Ref<ink::WidgetLibraryResource>', 0x28],
    anchorPlace: ['ink::EAnchor', 0x40],
    unk41: ['uint8_t[0x44 - 0x41]', 0x41],
    anchorPoint: ['Vector2', 0x44],
    margins: ['ink::Margin', 0x4C],
    attachToSlot: ['bool', 0x5C],
    unk5D: ['uint8_t[0x60 - 0x5D]', 0x5D],
    slotParams: ['ink::WidgetSlotAttachmentParams', 0x60],
    useSeparateWindow: ['bool', 0xA0],
    ignoreHudSafezones: ['bool', 0xA1],
    ignoreHudScaleOverride: ['bool', 0xA2],
    unkA3: ['uint8_t[0xA4 - 0xA3]', 0xA3],
    hudScalingInterpolationValue: ['float', 0xA4],
    hudScalingMarginCorrection: ['ink::Margin', 0xA8],
    slotTexture: ['Handle<DynamicTexture>', 0xB8],
    window: ['Handle<VirtualWindow>', 0xC8],
    slotWidget: ['Handle<ImageWidget>', 0xD8],
    unkE8: ['uint8_t[0xF8 - 0xE8]', 0xE8],
    rootWidget: ['Handle<Widget>', 0xF8],
    gameController: ['Handle<IWidgetController>', 0x108],
    unk110: ['uint8_t[0x127 - 0x118]', 0x118],
    affectedByGlitchEffect: ['bool', 0x127],
    affectedByBlackwallEffect: ['bool', 0x128],
    spawnBeforeSlots: ['bool', 0x129],
    unk12A: ['uint8_t[0x130 - 0x12A]', 0x12A]
  }
});
L.RED4EXT_ASSERT_SIZE(HudWidgetSpawnEntry, 0x130);
L.RED4EXT_ASSERT_OFFSET(HudWidgetSpawnEntry, 'window', 0xC8);
L.RED4EXT_ASSERT_OFFSET(HudWidgetSpawnEntry, 'rootWidget', 0xF8);
L.RED4EXT_ASSERT_OFFSET(HudWidgetSpawnEntry, 'gameController', 0x108);
L.RED4EXT_ASSERT_OFFSET(HudWidgetSpawnEntry, 'affectedByGlitchEffect', 0x127);

module.exports = {ink: {HudWidgetSpawnEntry}};
