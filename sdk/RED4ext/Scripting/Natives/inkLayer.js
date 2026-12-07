'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkLayer.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../ISerializable.js');
const Generated = require('./Generated/index.js');
for (const header of ['Vector2']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class Layer extends L.baseClass('ISerializable', 'ink') {
  static NAME = "inkLayer";
  static ALIAS = Layer.NAME;
  constructor() { super(); L.zeroInit(this, Layer); }
}
L.struct(Layer, 'ink::Layer', {
  base: 'ISerializable',
  fields: {
    size: ['Vector2', 0x30],
    unk38: ['void*', 0x38],
    window: ['Handle<VirtualWindow>', 0x40],
    libraryItem: ['Handle<WidgetLibraryItemInstance>', 0x50],
    controllerProcessor: ['Handle<ControllerProcessor>', 0x60],
    animationProcessor: ['Handle<anim::Processor>', 0x70],
    spawningProcessor: ['Handle<SpawningProcessor>', 0x80],
    layerProxy: ['Handle<LayerProxy>', 0x90],
    unkA0: ['void*', 0xA0],
    unkA8: ['void*', 0xA8],
    active: ['bool', 0xB0],
    unkB1: ['uint8_t[0xB7 - 0xB1]', 0xB1],
    isInteractive: ['bool', 0xB7],
    useGameInput: ['bool', 0xB8],
    unkB9: ['uint8_t[0xC0 - 0xB9]', 0xB9],
    inputContext: ['CName', 0xC0],
    unkC8: ['uint8_t[0x150 - 0xC8]', 0xC8]
  }
});
L.RED4EXT_ASSERT_SIZE(Layer, 0x150);
L.RED4EXT_ASSERT_OFFSET(Layer, 'window', 0x40);
L.RED4EXT_ASSERT_OFFSET(Layer, 'controllerProcessor', 0x60);
L.RED4EXT_ASSERT_OFFSET(Layer, 'isInteractive', 0xB7);
L.RED4EXT_ASSERT_OFFSET(Layer, 'inputContext', 0xC0);

module.exports = {ink: {Layer}};
