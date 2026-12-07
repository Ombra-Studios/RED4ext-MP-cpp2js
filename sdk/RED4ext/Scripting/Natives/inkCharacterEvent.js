'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkCharacterEvent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['ink/InputEvent']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

const EInputAction = L.defineEnum('EInputAction', 'uint32_t', {IACT_None: 0, IACT_Press: 1, IACT_Release: 2, IACT_Axis: 3});

const inkCharacterEventType = L.defineEnum('inkCharacterEventType', 'uint8_t', {CharInput: 0, MoveCaretForward: 1, MoveCaretBackward: 2, Delete: 3, Backspace: 4});

class CharacterEvent extends L.baseClass('InputEvent', 'ink') {
  static NAME = "inkCharacterEvent";
  static ALIAS = CharacterEvent.NAME;
  constructor() { super(); L.zeroInit(this, CharacterEvent); }
}
L.struct(CharacterEvent, 'ink::CharacterEvent', {
  base: 'InputEvent',
  fields: {
    action: ['EInputAction', 0x90],
    character: ['char', 0x94],
    type: ['inkCharacterEventType', 0x95],
    unk96: ['uint8_t[0xA0 - 0x96]', 0x96]
  }
});
L.RED4EXT_ASSERT_SIZE(CharacterEvent, 0xA0);
L.RED4EXT_ASSERT_OFFSET(CharacterEvent, 'action', 0x90);
L.RED4EXT_ASSERT_OFFSET(CharacterEvent, 'character', 0x94);
L.RED4EXT_ASSERT_OFFSET(CharacterEvent, 'type', 0x95);

module.exports = {EInputAction, inkCharacterEventType, ink: {CharacterEvent}};
