'use strict';
// Translated from RED4ext.SDK include/RED4ext/ResourceDepot.hpp + include/RED4ext/ResourceDepot-inl.hpp (src/ResourceDepot.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('./../runtime/layout.js');
require('./CString.js');
require('./Common.js');
require('./Containers/DynArray.js');
require('./ResourcePath.js');

const ArchiveScope = L.defineEnum('ArchiveScope', 'uint32_t', {Invalid: 0, Content: 1, DLC: 2, Patch: 3, Mod: 6});

class Archive {
  constructor() { L.zeroInit(this, Archive); }
}
L.struct(Archive, 'Archive', {
  fields: {
    instance: ['void*', 0x0],
    asyncHandle: ['int32_t', 0x8],
    path: ['CString', 0x10],
    unk30: ['uint8_t[0x20]', 0x30]
  }
});
L.RED4EXT_ASSERT_SIZE(Archive, 0x50);
L.RED4EXT_ASSERT_OFFSET(Archive, 'path', 0x10);

class ArchiveGroup {
  constructor() { L.zeroInit(this, ArchiveGroup); }
}
L.struct(ArchiveGroup, 'ArchiveGroup', {
  fields: {
    archives: ['DynArray<Archive>', 0x0],
    basePath: ['CString', 0x10],
    scope: ['ArchiveScope', 0x30]
  }
});
L.RED4EXT_ASSERT_SIZE(ArchiveGroup, 0x38);
L.RED4EXT_ASSERT_OFFSET(ArchiveGroup, 'archives', 0x0);
L.RED4EXT_ASSERT_OFFSET(ArchiveGroup, 'basePath', 0x10);

class ResourceDepot {
  constructor() { L.zeroInit(this, ResourceDepot); }
  /** static ResourceDepot* Get(); */
  static Get() {
    const ptr = new UniversalRelocPtr(AddressHashes.ResourceDepot); // UniversalRelocPtr<ResourceDepot*>
    return ptr.deref();
  }
}
L.struct(ResourceDepot, 'ResourceDepot', {
  vtable: {
    GetAllocator: null,
    '~ResourceDepot': null,
    RequestResource: null,
    ResourceExists: null
  },
  fields: {
    unk08: ['uint64_t', 0x8],
    groups: ['DynArray<ArchiveGroup>', 0x10],
    unk20: ['DynArray<void*>', 0x20],
    rootPath: ['CString', 0x30],
    hasModArchives: ['bool', 0x50]
  }
});
L.RED4EXT_ASSERT_SIZE(ResourceDepot, 0x58);
L.RED4EXT_ASSERT_OFFSET(ResourceDepot, 'groups', 0x10);
L.RED4EXT_ASSERT_OFFSET(ResourceDepot, 'rootPath', 0x30);
L.RED4EXT_ASSERT_OFFSET(ResourceDepot, 'hasModArchives', 0x50);

module.exports = {ArchiveScope, Archive, ArchiveGroup, ResourceDepot};

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocPtr} = require('./Relocation.js');
