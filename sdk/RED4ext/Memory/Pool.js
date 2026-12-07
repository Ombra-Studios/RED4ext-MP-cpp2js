'use strict';
// Translated from RED4ext.SDK include/RED4ext/Memory/Pool.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../runtime/layout.js');
const {u32} = require('../../runtime/ints.js');
const {FNV1a32} = require('../Hashing/FNV1a.js');
const {SharedSpinLock} = require('../SharedSpinLock.js');

class PoolStorage {
  constructor() {
    this.allocatorStorage = 0n;  // 00  uint64_t (a pointer with flags in its low 3 bits)
    this.bytesAllocated = 0n;    // 08  uint64_t
    this.maxBytesAllocated = 0n; // 10  uint64_t
    this.oomHandler = null;      // 18  void*
    this.allocatorhandle = 0;    // 20  uint32_t
    this.allocatorId = 0;        // 24  uint32_t
  }

  /**
   * template<typename T = void> T* GetAllocatorStorage() const { return reinterpret_cast<T*>(allocatorStorage & ~7); }
   * A JS object cannot carry flag bits: when allocatorStorage holds an object, that object is the pointer.
   */
  GetAllocatorStorage() {
    if (typeof this.allocatorStorage === 'bigint') return this.allocatorStorage & ~7n;
    return this.allocatorStorage;
  }
}
L.struct(PoolStorage, 'Memory::PoolStorage', {fields: {
  allocatorStorage: ['uint64_t', 0x00],
  bytesAllocated: ['uint64_t', 0x08],
  maxBytesAllocated: ['uint64_t', 0x10],
  oomHandler: ['void*', 0x18],
  allocatorhandle: ['uint32_t', 0x20],
  allocatorId: ['uint32_t', 0x24],
}});
L.RED4EXT_ASSERT_SIZE(PoolStorage, 0x28);

class PoolInfo {
  constructor() {
    this.budget = 0n;                       // 00  uint64_t
    this.childrenBudget = 0n;               // 08  uint64_t
    this.storage = null;                    // 10  PoolStorage*
    this.child = null;                      // 18  PoolInfo*
    this.sibling = null;                    // 20  PoolInfo*
    this.name = new Int8Array(32);          // 28  char name[32]
    this.handle = 0;                        // 48  uint32_t
    this.contributeToParentMetrics = false; // 4C
    this.isMirrored = false;                // 4D
  }
}
L.struct(PoolInfo, 'Memory::PoolInfo', {fields: {
  budget: ['uint64_t', 0x00],
  childrenBudget: ['uint64_t', 0x08],
  storage: ['PoolStorage*', 0x10],
  child: ['PoolInfo*', 0x18],
  sibling: ['PoolInfo*', 0x20],
  name: ['char[32]', 0x28],
  handle: ['uint32_t', 0x48],
  contributeToParentMetrics: ['bool', 0x4C],
  isMirrored: ['bool', 0x4D],
}});
L.RED4EXT_ASSERT_SIZE(PoolInfo, 0x50);

class PoolRegistry {
  constructor() {
    this.nodesLock = new SharedSpinLock();                                           // 00
    this.nodes = Array.from({length: PoolRegistry.MaxPoolCount}, () => new PoolInfo()); // 08
  }

  /**
   * template<typename T = PoolInfo> T* Get(const char* aName) { const auto id = FNV1a32(aName); return Get<T>(id); }
   * template<typename T = PoolInfo> T* Get(uint32_t aHandle)
   * The template argument only casts the result; the node object is returned as it is.
   */
  Get(aNameOrHandle) {
    if (typeof aNameOrHandle === 'string') {
      const id = FNV1a32(aNameOrHandle);
      return this.Get(id);
    }
    const aHandle = u32(aNameOrHandle);
    // std::shared_lock<SharedSpinLock> _(nodesLock);
    this.nodesLock.lock_shared();
    try {
      for (let i = 0; i < PoolRegistry.MaxPoolCount; i++) {
        const node = this.nodes[i];
        if (node.handle === aHandle) return node;
      }
      return null;
    } finally {
      this.nodesLock.unlock_shared();
    }
  }
}
PoolRegistry.MaxPoolCount = 768;
L.struct(PoolRegistry, 'Memory::PoolRegistry', {fields: {
  nodesLock: ['SharedSpinLock', 0x00],
  nodes: ['PoolInfo[768]', 0x08],
}});
L.RED4EXT_ASSERT_SIZE(PoolRegistry, 0xF008);

module.exports = {Memory: {PoolStorage, PoolInfo, PoolRegistry}};
