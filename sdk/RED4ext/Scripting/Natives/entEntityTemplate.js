'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entEntityTemplate.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Containers/DynArray.js');
require('../../Handle.js');
require('../../NativeTypes.js');
require('../../Package.js');
const Generated = require('./Generated/index.js');
for (const header of ['ent/TemplateAppearance', 'ent/TemplateBindingOverride', 'ent/TemplateComponentBackendDataOverrideInfo', 'ent/TemplateComponentResolveSettings', 'ent/TemplateInclude', 'res/StreamedResource']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class EntityTemplate extends L.baseClass('res::StreamedResource', 'ent') {
  static NAME = "entEntityTemplate";
  static ALIAS = EntityTemplate.NAME;
  constructor() { super(); L.zeroInit(this, EntityTemplate); }
}
L.struct(EntityTemplate, 'ent::EntityTemplate', {
  base: 'res::StreamedResource',
  fields: {
    includes: ['DynArray<ent::TemplateInclude>', 0x40],
    appearances: ['DynArray<ent::TemplateAppearance>', 0x50],
    defaultAppearance: ['CName', 0x60],
    componentResolveSettings: ['DynArray<ent::TemplateComponentResolveSettings>', 0x68],
    bindingOverrides: ['DynArray<ent::TemplateBindingOverride>', 0x78],
    backendDataOverrides: ['DynArray<ent::TemplateComponentBackendDataOverrideInfo>', 0x88],
    visualTagsSchema: ['Handle<ent::VisualTagsSchema>', 0x98],
    localDataHeader: ['ObjectPackageHeader', 0xA8],
    localData: ['DataBuffer', 0x118],
    includeInstanceBufferHeader: ['ObjectPackageHeader', 0x140],
    includeInstanceBuffer: ['DataBuffer', 0x1B0],
    compiledDataHeader: ['ObjectPackageHeader', 0x1D8],
    compiledData: ['DataBuffer', 0x248],
    resolvedDependencies: ['DynArray<RaRef<CResource>>', 0x270],
    inplaceResources: ['DynArray<Ref<CResource>>', 0x280],
    unk290: ['uint8_t[0x2A0 - 0x290]', 0x290],
    compiledEntityLODFlags: ['uint16_t', 0x2A0],
    unk2A2: ['uint8_t[0x2B0 - 0x2A2]', 0x2A2]
  }
});
L.RED4EXT_ASSERT_SIZE(EntityTemplate, 0x2B0);

module.exports = {ent: {EntityTemplate}};
