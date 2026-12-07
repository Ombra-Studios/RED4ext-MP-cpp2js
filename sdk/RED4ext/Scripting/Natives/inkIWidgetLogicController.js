'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkIWidgetLogicController.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../IScriptable.js');
const Generated = require('./Generated/index.js');
for (const header of ['ink/LayerProxy', 'ink/Widget']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class IWidgetLogicController extends L.baseClass('IScriptable', 'ink') {
  static NAME = "inkIWidgetLogicController";
  static ALIAS = "inkILogicController";
  constructor() { super(); L.zeroInit(this, IWidgetLogicController); }
}
L.struct(IWidgetLogicController, 'ink::IWidgetLogicController', {
  base: 'IScriptable',
  vtable: {
    OnInitialize: 0x108,
    OnUninitialize: 0x110,
    OnArrangeChildrenComplete: 0x118
  },
  fields: {
    widget: ['WeakHandle<Widget>', 0x40],
    layerProxy: ['WeakHandle<LayerProxy>', 0x50],
    unk60: ['WeakHandle<ISerializable>', 0x60],
    audioMetadataName: ['CName', 0x70]
  }
});
L.RED4EXT_ASSERT_SIZE(IWidgetLogicController, 0x78);

module.exports = {ink: {IWidgetLogicController}};
