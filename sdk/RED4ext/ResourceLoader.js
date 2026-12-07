'use strict';
// Translated from RED4ext.SDK include/RED4ext/ResourceLoader.hpp + ResourceLoader-inl.hpp (src/ResourceLoader.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The resource loader, its tokens and the resource bank belong to the game: every operation here needs the engine.
//   ResourceToken<T = CResource>   -> one JS class (T only types the `resource` handle, which is untyped in JS)
//   ~ResourceToken()               -> destroy()          operator T*() -> toPtr()
//   LoadAsync(ResourcePath) / LoadAsync(const ResourceRequest&) are told apart by the argument.
//   A default-constructed ResourceToken default-constructs its JobHandle, which asks the job dispatcher for an
//   internal handle: like upstream, constructing one needs the engine.
const L = require('../runtime/layout.js');
const {ptrTo} = require('../runtime/ref.js');
const {FlexCallback} = require('./Callback.js');
require('./Common.js');
const {DynArray} = require('./Containers/DynArray.js');
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {Handle} = require('./Handle.js');
const {HashMap} = require('./HashMap.js');
const {JobHandle} = require('./JobQueue.js');
const {Memory: {EngineAllocator}} = require('./Memory/Allocators.js');
const {SharedPtr, WeakPtr} = require('./Memory/SharedPtr.js');
const {UniquePtr} = require('./Memory/UniquePtr.js');
const {UniversalRelocFunc, UniversalRelocPtr} = require('./Relocation.js');
const {ResourcePath} = require('./ResourcePath.js');
const {SharedSpinLock} = require('./SharedSpinLock.js');

/** template<typename T = CResource> struct ResourceToken */
class ResourceToken {
  /** ResourceToken() = default; */
  constructor() {
    this.self = new WeakPtr();                                                  // 00
    this.dependencies = new (DynArray.of('SharedPtr<ResourceToken<CResource>>'))(); // 10
    this.lock = new SharedSpinLock();                                           // 20
    this.resource = new Handle();                                               // 28
    this.unk38 = null;                                                          // 38 - SharedPtr<Unk38>.instance
    this.unk40 = null;                                                          // 40 - SharedPtr<Unk38>.refCount
    this.path = new ResourcePath();                                             // 48
    this.job = new JobHandle();                                                 // 50
    this.finished = 0;                                                          // 58  volatile int32_t
    this.error = 0;                                                             // 5C
    this.unk5D = 0;                                                             // 5D
    this.unk5E = 0;                                                             // 5E
    this.unk5F = 0;                                                             // 5F
  }
  // ResourceToken(const ResourceToken&) = delete; ResourceToken(ResourceToken&&) = delete;

  /** ~ResourceToken() */
  destroy() {
    if (!this.IsFinished()) {
      const CancelUnk38 = UniversalRelocFunc(AddressHashes.ResourceToken_CancelUnk38); // void (*)(void*)
      CancelUnk38(this.unk38);
    }

    const DestructUnk38 = UniversalRelocFunc(AddressHashes.ResourceToken_DestructUnk38); // void (*)(void**)
    DestructUnk38(ptrTo(this, 'unk38'));

    // the members are destroyed after the body, in reverse order of declaration
    this.job.destroy();
    this.resource.destroy();
    this.dependencies.destroy();
    this.self.destroy();
  }

  /** void OnLoaded(LoadedCallback&& aCallback) */
  OnLoaded(aCallback) {
    const func = UniversalRelocFunc(AddressHashes.ResourceToken_OnLoaded); // JobHandle* (*)(ResourceToken*, JobHandle*, LoadedCallback*)
    const handle = new JobHandle();
    func(this, handle, aCallback);
    handle.destroy(); // the local leaves its scope
  }

  /** Handle<T>& Fetch() */
  Fetch() {
    const func = UniversalRelocFunc(AddressHashes.ResourceToken_Fetch); // Handle<T>& (*)(ResourceToken*)
    return func(this);
  }

  /** [[nodiscard]] Handle<T>& Get() noexcept */
  Get() { return this.resource; }

  /** [[nodiscard]] inline bool IsFinished() const noexcept */
  IsFinished() { return this.IsLoaded() || this.IsFailed(); }

  /** [[nodiscard]] inline bool IsLoaded() const noexcept */
  IsLoaded() { return !!this.finished && !this.error; }

  /** [[nodiscard]] inline bool IsFailed() const noexcept */
  IsFailed() { return !!this.error; }

  /** [[nodiscard]] inline operator T*() noexcept */
  toPtr() { return this.resource.GetPtr(); }
}
/** using AllocatorType = Memory::EngineAllocator; */
ResourceToken.AllocatorType = EngineAllocator;
/** using LoadedCallback = FlexCallback<void (*)(RED4ext::Handle<T>&)>; */
ResourceToken.LoadedCallback = FlexCallback;
L.alias('ResourceToken::LoadedCallback', 'FlexCallback<void (*)(Handle<CResource>&)>');
L.struct(ResourceToken, 'ResourceToken', {template: ['T'], templateDefaults: {T: 'CResource'}, fields: {
  self: ['WeakPtr<ResourceToken<T>>', 0x00],
  dependencies: ['DynArray<SharedPtr<ResourceToken<CResource>>>', 0x10],
  lock: ['SharedSpinLock', 0x20],
  resource: ['Handle<T>', 0x28],
  unk38: ['void*', 0x38],
  unk40: ['void*', 0x40],
  path: ['ResourcePath', 0x48],
  job: ['JobHandle', 0x50],
  finished: ['int32_t', 0x58],
  error: ['uint8_t', 0x5C],
  unk5D: ['uint8_t', 0x5D],
  unk5E: ['uint8_t', 0x5E],
  unk5F: ['uint8_t', 0x5F],
}});
L.RED4EXT_ASSERT_SIZE('ResourceToken<>', 0x60);
L.RED4EXT_ASSERT_OFFSET('ResourceToken<>', 'resource', 0x28);
L.RED4EXT_ASSERT_OFFSET('ResourceToken<>', 'unk38', 0x38);
L.RED4EXT_ASSERT_OFFSET('ResourceToken<>', 'finished', 0x58);
L.RED4EXT_ASSERT_OFFSET('ResourceToken<>', 'error', 0x5C);

class ResourceRequest {
  /** aggregate with default member initialisers: ResourceRequest{} / ResourceRequest{.path = p, ...} */
  constructor(aInit) {
    L.init(this, ResourceRequest, Object.assign({unk19: true, archiveHandle: -1}, aInit instanceof ResourceRequest ? null : aInit));
    if (aInit instanceof ResourceRequest) L.copyFields(this, aInit, ResourceRequest);
  }
  clone() { return new ResourceRequest(this); }
}
L.struct(ResourceRequest, 'ResourceRequest', {fields: {
  path: ['ResourcePath', 0x00],
  unk08: ['uint64_t', 0x08],
  unk10: ['bool', 0x10],
  disablePreInitialization: ['bool', 0x11],
  unk12: ['bool', 0x12],
  disableImports: ['bool', 0x13],
  disablePostLoad: ['bool', 0x14],
  unk15: ['bool', 0x15],
  unk16: ['bool', 0x16],
  updateCache: ['bool', 0x17], // Puts loaded resource into cache and updates expiration time
  unk18: ['bool', 0x18],
  unk19: ['bool', 0x19],
  unk1A: ['uint8_t[0x20 - 0x1A]', 0x1A],
  archiveHandle: ['int32_t', 0x20],
  unk24: ['int32_t', 0x24],
  unk28: ['uint64_t', 0x28],
}});
L.RED4EXT_ASSERT_SIZE(ResourceRequest, 0x30);
L.RED4EXT_ASSERT_OFFSET(ResourceRequest, 'path', 0x0);
L.RED4EXT_ASSERT_OFFSET(ResourceRequest, 'disablePreInitialization', 0x11);
L.RED4EXT_ASSERT_OFFSET(ResourceRequest, 'disableImports', 0x13);
L.RED4EXT_ASSERT_OFFSET(ResourceRequest, 'disablePostLoad', 0x14);
L.RED4EXT_ASSERT_OFFSET(ResourceRequest, 'archiveHandle', 0x20);

class ResourceBankEntry {
  constructor() { L.zeroInit(this, ResourceBankEntry); }
}
L.struct(ResourceBankEntry, 'ResourceBankEntry', {fields: {
  resourceWeak: ['WeakHandle<CResource>', 0x00],
  accessTime: ['EngineTime', 0x10],
}});
L.RED4EXT_ASSERT_SIZE(ResourceBankEntry, 0x18);
L.RED4EXT_ASSERT_OFFSET(ResourceBankEntry, 'resourceWeak', 0x0);
L.RED4EXT_ASSERT_OFFSET(ResourceBankEntry, 'accessTime', 0x10);

class ResourceCacheEntry {
  constructor() { L.zeroInit(this, ResourceCacheEntry); }
}
L.struct(ResourceCacheEntry, 'ResourceCacheEntry', {fields: {
  resource: ['Handle<CResource>', 0x00],
  expirationTime: ['EngineTime', 0x10],
}});
L.RED4EXT_ASSERT_SIZE(ResourceCacheEntry, 0x18);
L.RED4EXT_ASSERT_OFFSET(ResourceCacheEntry, 'resource', 0x0);
L.RED4EXT_ASSERT_OFFSET(ResourceCacheEntry, 'expirationTime', 0x10);

class ResourceBank {
  constructor() { L.zeroInit(this, ResourceBank); }

  /** template<typename T = CResource> Handle<T> GetResource(ResourcePath aPath) */
  GetResource(aPath) {
    const func = UniversalRelocFunc(AddressHashes.ResourceBank_GetResource); // uintptr_t (*)(ResourceBank*, Handle<T>&, ResourcePath)

    const resource = new Handle();
    func(this, resource, aPath);

    return resource;
  }
}
L.struct(ResourceBank, 'ResourceBank', {fields: {
  resourceMap: ['HashMap<ResourcePath, ResourceBankEntry>', 0x00],
  resolvedPathMap: ['HashMap<ResourcePath, ResourcePath>', 0x30],
  resourceCache1: ['DynArray<ResourceCacheEntry>', 0x60],
  resourceCache2: ['DynArray<ResourceCacheEntry>', 0x70],
  unk80: ['uint8_t[0x84 - 0x80]', 0x80],
  resourceCacheShutdown: ['bool', 0x84],
  resourceCacheLock: ['SharedSpinLock', 0x85],
  unk86: ['uint8_t[0x90 - 0x86]', 0x86],
  resourceSwapList: ['void*', 0x90],
  resourceMapLock: ['SharedSpinLock', 0x98],
  resolvedPathMapLock: ['SharedSpinLock', 0x99],
  unk9A: ['uint8_t', 0x9A],
  resourceSwapListLock: ['SharedSpinLock', 0x9B],
  unk9C: ['uint8_t[0xA0 - 0x9C]', 0x9C],
}});
L.RED4EXT_ASSERT_SIZE(ResourceBank, 0xA0);
L.RED4EXT_ASSERT_OFFSET(ResourceBank, 'resourceMap', 0x0);

class ResourceLoader {
  constructor() { L.zeroInit(this, ResourceLoader); }

  /** static ResourceLoader* Get(); */
  static Get() {
    const ptr = new UniversalRelocPtr(AddressHashes.ResourceLoader); // UniversalRelocPtr<ResourceLoader*>
    return ptr.deref();
  }

  /**
   * template<typename T = CResource> SharedPtr<ResourceToken<T>> LoadAsync(ResourcePath aPath)
   * template<typename T = CResource> SharedPtr<ResourceToken<T>> LoadAsync(const ResourceRequest& aRequest)
   */
  LoadAsync(aPath) {
    if (aPath instanceof ResourceRequest) {
      const aRequest = aPath;
      const func = UniversalRelocFunc(AddressHashes.ResourceLoader_IssueLoadingRequest); // uintptr_t (*)(ResourceLoader*, SharedPtr<ResourceToken<T>>&, const ResourceRequest&)

      const token = new SharedPtr();
      func(this, token, aRequest);

      return token;
    }
    const func = UniversalRelocFunc(AddressHashes.ResourceLoader_IssueLoadingRequestByPath); // uintptr_t (*)(ResourceLoader*, SharedPtr<ResourceToken<T>>&, ResourcePath)

    const token = new SharedPtr();
    func(this, token, new ResourcePath(aPath));

    return token;
  }

  /** template<typename T = CResource> SharedPtr<ResourceToken<T>> FindToken(ResourcePath aPath) */
  FindToken(aPath) {
    const func = UniversalRelocFunc(AddressHashes.ResourceLoader_FindTokenFast); // uintptr_t (*)(ResourceLoader*, SharedPtr<ResourceToken<T>>*, ResourcePath)

    this.tokenLock.lock_shared(); // std::shared_lock<SharedSpinLock> _(tokenLock);
    try {
      const token = new SharedPtr();
      func(this, token, new ResourcePath(aPath));

      return token;
    } finally {
      this.tokenLock.unlock_shared();
    }
  }
}
L.struct(ResourceLoader, 'ResourceLoader', {fields: {
  tokens: ['HashMap<ResourcePath, WeakPtr<ResourceToken<CResource>>>', 0x00],
  failed: ['DynArray<SharedPtr<ResourceToken<CResource>>>', 0x30],
  tokenLock: ['SharedSpinLock', 0x40],
  bank: ['UniquePtr<ResourceBank>', 0x48],
  unk50: ['uintptr_t', 0x50],
  unk58: ['uintptr_t', 0x58],
  unk60: ['uint8_t', 0x60],
  unk68: ['DynArray<void*>', 0x68],
  unk70: ['uint8_t', 0x78], // the upstream name and comment say 70; unk68 ends at 0x78
}});
L.RED4EXT_ASSERT_SIZE(ResourceLoader, 0x80);
L.RED4EXT_ASSERT_OFFSET(ResourceLoader, 'tokens', 0x00);
L.RED4EXT_ASSERT_OFFSET(ResourceLoader, 'failed', 0x30);
L.RED4EXT_ASSERT_OFFSET(ResourceLoader, 'tokenLock', 0x40);

module.exports = {ResourceToken, ResourceRequest, ResourceBankEntry, ResourceCacheEntry, ResourceBank, ResourceLoader};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
const Generated = require('./Scripting/Natives/Generated/index.js');
for (const header of ['CResource', 'EngineTime']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>
