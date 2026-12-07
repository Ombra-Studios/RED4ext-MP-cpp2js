'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkLayerProxy.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../ISerializable.js');

class LayerProxy extends L.baseClass('ISerializable', 'ink') {
  static NAME = "inkLayerProxy";
  static ALIAS = LayerProxy.NAME;
  constructor() { super(); L.zeroInit(this, LayerProxy); }
}
L.struct(LayerProxy, 'ink::LayerProxy', {
  base: 'ISerializable',
  fields: {
    isFullscreen: ['bool', 0x30],
    layer: ['WeakHandle<Layer>', 0x38],
    unk48: ['WeakHandle<ISerializable>', 0x48],
    resource: ['WeakHandle<WidgetLibraryResource>', 0x58]
  }
});
L.RED4EXT_ASSERT_SIZE(LayerProxy, 0x68);

module.exports = {ink: {LayerProxy}};
