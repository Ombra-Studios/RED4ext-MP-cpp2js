'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/appearanceAppearanceDefinition.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../ISerializable.js');
require('../../NativeTypes.js');
require('../../Package.js');
const Generated = require('./Generated/index.js');
for (const header of ['appearance/AppearancePart', 'appearance/AppearancePartOverrides', 'ent/EntityParametersBuffer', 'game/HitRepresentationOverride', 'red/TagList']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class AppearanceDefinition extends L.baseClass('ISerializable', 'appearance') {
  static NAME = "appearanceAppearanceDefinition";
  static ALIAS = AppearanceDefinition.NAME;
  constructor() { super(); L.zeroInit(this, AppearanceDefinition); }
}
L.struct(AppearanceDefinition, 'appearance::AppearanceDefinition', {
  base: 'ISerializable',
  fields: {
    name: ['CName', 0x30],
    parentAppearance: ['CName', 0x38],
    partsMasks: ['DynArray<DynArray<CName>>', 0x40],
    partsValues: ['DynArray<appearance::AppearancePart>', 0x50],
    proxyMesh: ['RaRef<CMesh>', 0x60],
    proxyMeshAppearance: ['CName', 0x68],
    cookedDataPathOverride: ['RaRef<CResource>', 0x70],
    partsOverrides: ['DynArray<appearance::AppearancePartOverrides>', 0x78],
    visualTags: ['red::TagList', 0x88],
    inheritedVisualTags: ['red::TagList', 0x98],
    hitRepresentationOverrides: ['DynArray<game::HitRepresentationOverride>', 0xA8],
    parametersBuffer: ['ent::EntityParametersBuffer', 0xB8],
    censorFlags: ['uint32_t', 0xE0],
    forcedLodDistance: ['uint8_t', 0xE4],
    unkE5: ['uint8_t[0xF0 - 0xE5]', 0xE5],
    compiledData: ['DeferredDataBuffer', 0xF0],
    compiledDataHeader: ['ObjectPackageHeader', 0x148],
    resolvedDependencies: ['DynArray<RaRef<CResource>>', 0x1B8],
    looseDependencies: ['DynArray<RaRef<CResource>>', 0x1C8]
  }
});
L.RED4EXT_ASSERT_SIZE(AppearanceDefinition, 0x1D8);

module.exports = {appearance: {AppearanceDefinition}};
