'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkDrawArea.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
const Generated = require('./Generated/index.js');
for (const header of ['Vector2', 'ink/UITransform']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class DrawArea {
  static NAME = "inkDrawArea";
  static ALIAS = DrawArea.NAME;
  constructor() { L.zeroInit(this, DrawArea); }
}
L.struct(DrawArea, 'ink::DrawArea', {
  fields: {
    size: ['Vector2', 0x0],
    scale: ['float', 0x8],
    relativePosition: ['Vector2', 0xC],
    absolutePosition: ['Vector2', 0x14],
    transform: ['UITransform', 0x1C]
  }
});
L.RED4EXT_ASSERT_SIZE(DrawArea, 0x4C);

module.exports = {ink: {DrawArea}};
