'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkWidget.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
require('../IScriptable.js');
const Generated = require('./Generated/index.js');
for (const header of ['HDRColor', 'RectF', 'Vector2', 'ink/UITransform', 'ink/WidgetLayout']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class Widget extends L.baseClass('IScriptable', 'ink') {
  static NAME = "inkWidget";
  static ALIAS = Widget.NAME;
  constructor() { super(); L.zeroInit(this, Widget); }
}
L.struct(Widget, 'ink::Widget', {
  base: 'IScriptable',
  fields: {
    propertyManager: ['Handle<PropertyManager>', 0x40],
    unk50: ['uint8_t[0x88 - 0x50]', 0x50],
    layout: ['WidgetLayout', 0x88],
    renderTransform: ['UITransform', 0xB8],
    unkE8: ['uint8_t[0xF8 - 0xE8]', 0xE8],
    userData: ['DynArray<Handle<UserData>>', 0xF8],
    secondaryControllers: ['DynArray<Handle<WidgetLogicController>>', 0x108],
    effects: ['DynArray<Handle<IEffect>>', 0x118],
    logicController: ['Handle<WidgetLogicController>', 0x128],
    style: ['Handle<StyleResourceWrapper>', 0x138],
    layerProxy: ['Handle<LayerProxy>', 0x148],
    unk158: ['uint8_t[0x168 - 0x158]', 0x158],
    parentWidget: ['WeakHandle<Widget>', 0x168],
    unk178: ['uint8_t[0x188 - 0x178]', 0x178],
    name: ['CName', 0x188],
    state: ['CName', 0x190],
    size: ['Vector2', 0x198],
    desiredSize: ['Vector2', 0x1A0],
    renderTransformPivot: ['Vector2', 0x1A8],
    unk1B0: ['uint8_t[0x1E0 - 0x1B0]', 0x1B0],
    tintColor: ['HDRColor', 0x1E0],
    opacity: ['float', 0x1F0],
    parentLock: ['SharedSpinLock', 0x1F4],
    unk1F5: ['SharedSpinLock', 0x1F5],
    unk1F6: ['SharedSpinLock', 0x1F6],
    userDataLock: ['SharedSpinLock', 0x1F7],
    visible: ['bool', 0x1F8],
    canSupportFocus: ['bool', 0x1F9],
    fitToContent: ['bool', 0x1FA],
    isInteractive: ['bool', 0x1FB],
    affectsLayoutWhenHidden: ['bool', 0x1FC],
    flags: ['uint8_t', 0x1FD],
    unk1FE: ['uint8_t[0x210 - 0x1FE]', 0x1FE]
  }
});
L.RED4EXT_ASSERT_SIZE(Widget, 0x210);
L.RED4EXT_ASSERT_OFFSET(Widget, 'tintColor', 0x1E0);
L.RED4EXT_ASSERT_OFFSET(Widget, 'opacity', 0x1F0);
L.RED4EXT_ASSERT_OFFSET(Widget, 'visible', 0x1F8);
L.RED4EXT_ASSERT_OFFSET(Widget, 'flags', 0x1FD);

module.exports = {ink: {Widget}};
