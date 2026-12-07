'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entEntity.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../IScriptable.js');
require('./ScriptGameInstance.js');
const Generated = require('./Generated/index.js');
for (const header of ['ECustomCameraTarget', 'RenderSceneLayerMask', 'ent/EntityID', 'ent/IComponent', 'red/TagList']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

const EntityStatus = L.defineEnum('EntityStatus', 'uint8_t', {Undefined: 0, Initializing: 1, Detached: 2, Attaching: 3, Attached: 4, Detaching: 5, Uninitializing: 6, Uninitialized: 7});

class Entity extends L.baseClass('IScriptable', 'ent') {
  static NAME = "entEntity";
  static ALIAS = "Entity";
  constructor() { super(); L.zeroInit(this, Entity); }
}
L.struct(Entity, 'ent::Entity', {
  base: 'IScriptable',
  fields: {
    unk40: ['uint32_t', 0x40],
    unk44: ['uint32_t', 0x44],
    entityID: ['EntityID', 0x48],
    appearanceName: ['CName', 0x50],
    unk58: ['uint64_t', 0x58],
    templatePath: ['ResourcePath', 0x60],
    unk68: ['uint64_t', 0x68],
    componentsStorage: ['uint8_t[0x30]', 0x70],
    components: ['DynArray<Handle<IComponent>>', 0xA0],
    transformComponent: ['IPlacedComponent*', 0xB0],
    runtimeScene: ['world::RuntimeScene*', 0xB8],
    gameInstance: ['ScriptGameInstance*', 0xC0],
    unkC8: ['void*', 0xC8],
    unkD0: ['void*', 0xD0],
    eventManager: ['uint8_t[0x138 - 0xD8]', 0xD8],
    visualTags: ['red::TagList', 0x138],
    unk148: ['uint8_t[0x154 - 0x148]', 0x148],
    customCameraTarget: ['ECustomCameraTarget', 0x154],
    unk155: ['uint8_t', 0x155],
    status: ['EntityStatus', 0x156],
    unk157: ['uint8_t[0x15B - 0x157]', 0x157],
    renderSceneLayerMask: ['RenderSceneLayerMask', 0x15B],
    unk15C: ['uint8_t[0x160 - 0x15C]', 0x15C]
  }
});
L.RED4EXT_ASSERT_SIZE(Entity, 0x160);

module.exports = {EntityStatus, ent: {Entity}};
