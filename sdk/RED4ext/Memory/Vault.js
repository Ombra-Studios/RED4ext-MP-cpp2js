'use strict';
// Translated from RED4ext.SDK include/RED4ext/Memory/Vault.hpp + Vault-inl.hpp (src/Memory/Vault.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../runtime/layout.js');
const engine = require('../../runtime/engine.js');
const {MemoryBlock, blockOf, copyBytes} = require('../../runtime/memory.js');
const {u64} = require('../../runtime/ints.js');
const {chars} = require('../../runtime/cstr.js');
const {FNV1a32} = require('../Hashing/FNV1a.js');
const {Memory: {PoolRegistry, PoolStorage}} = require('./Pool.js');
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocPtr} = require('../Relocation.js');

class Vault {
  constructor() {
    this.unk0 = new Int8Array(0xD180);       // 00
    this.poolRegistry = new PoolRegistry();  // D180
  }

  /**
   * static UniversalRelocPtr<Vault*> ptr(Detail::AddressHashes::Memory_Vault);
   * return reinterpret_cast<Vault*>(ptr.GetAddr());
   */
  static Get() {
    const ptr = new UniversalRelocPtr(AddressHashes.Memory_Vault);
    return ptr.GetAddr();
  }
}
L.struct(Vault, 'Memory::Vault', {fields: {
  unk0: ['int8_t[0xD180]', 0x00],
  poolRegistry: ['PoolRegistry', 0xD180],
}});
L.RED4EXT_ASSERT_SIZE(Vault, 0x1C188);

// ---------------------------------------------------------------------------------------------------------------
// JS-local engine stand-in (not in the upstream header)
// ---------------------------------------------------------------------------------------------------------------
// The game owns one Vault: the pool registry and the allocator behind every pool. A JS runtime cannot reach it, so
// Memory_Vault and the Memory_Vault_* functions get a JS implementation: a Vault object whose registry holds the
// pools declared in Memory/Pools.js, and allocation functions that hand out MemoryBlock tokens (bookkeeping; the
// bytes of a block are only reserved when code reads or writes them, see sdk/runtime/bytes.js). Memory_Vault_Unk1 and Memory_PoolStorage_OOM are unknown or fatal in the engine and
// stay unimplemented.
const localPoolNames = [];
let localVault = null;
const stats = {allocations: 0, frees: 0, bytesAllocated: 0n, liveBytes: 0n};

function addPool(vault, name) {
  const nodes = vault.poolRegistry.nodes;
  const handle = FNV1a32(name);
  let free = null;
  for (const node of nodes) {
    if (node.handle === handle && node.storage) return node;
    if (!free && !node.storage) free = node;
  }
  if (!free) throw new Error('The local pool registry is full (' + PoolRegistry.MaxPoolCount + ' pools)');
  const text = chars(name);
  if (text.length > 31) throw new Error('Pool name longer than 31 chars: ' + name);
  free.name.fill(0);
  free.name.set(text);
  free.handle = handle;
  free.storage = new PoolStorage();
  free.storage.allocatorStorage = vault; // GetAllocatorStorage<Vault>()
  free.storage.allocatorhandle = handle;
  return free;
}

/** JS only: declares a pool of the local Vault (Memory/Pools.js calls it for every pool it defines). */
function registerLocalPool(name) {
  if (!localPoolNames.includes(name)) localPoolNames.push(name);
  if (localVault) addPool(localVault, name);
}

engine.implementLazy(AddressHashes.Memory_Vault, () => {
  localVault = new Vault();
  for (const name of localPoolNames) addPool(localVault, name);
  return localVault;
}, 'Memory_Vault', 'a JS Vault whose registry holds the pools declared in Memory/Pools.js');

function allocate(aStorage, aResult, aSize, aAlignment) {
  const size = u64(aSize);
  aResult.memory = new MemoryBlock(size, aAlignment, aStorage);
  aResult.size = size;
  stats.allocations++;
  stats.bytesAllocated += size;
  stats.liveBytes += size;
}
function release(aAllocation) {
  const block = blockOf(aAllocation.memory);
  if (!block || block.freed) return;
  block.freed = true;
  stats.frees++;
  stats.liveBytes -= BigInt(block.size);
}
const NOTE = 'returns a MemoryBlock token (size bookkeeping; bytes are reserved on first use)';
// void (*)(Vault*, AllocationResult*, uint64_t)
engine.implement(AddressHashes.Memory_Vault_Alloc, (aStorage, aResult, aSize) => allocate(aStorage, aResult, aSize, 8), 'Memory_Vault_Alloc', NOTE);
// void (*)(Vault*, AllocationResult*, uint64_t, uint32_t)
engine.implement(AddressHashes.Memory_Vault_AllocAligned, (aStorage, aResult, aSize, aAlignment) => allocate(aStorage, aResult, aSize, aAlignment), 'Memory_Vault_AllocAligned', NOTE);
// void (*)(Vault*, AllocationResult*, AllocationResult&, uint64_t) : size 0 frees
function reallocate(aStorage, aResult, aAllocation, aSize, aAlignment) {
  const old = blockOf(aAllocation.memory);
  release(aAllocation);
  if (u64(aSize) === 0n) { aResult.memory = null; aResult.size = 0n; return; }
  allocate(aStorage, aResult, aSize, aAlignment);
  if (old) {
    // the contents move with the allocation: bytes (when the old block has any), cells and the constructed object
    const fresh = aResult.memory;
    if (old.raw) copyBytes(fresh.bytes, 0, old.raw, 0, Math.min(old.size, fresh.size));
    fresh.cells = old.cells;
    fresh.value = old.value;
  }
}
engine.implement(AddressHashes.Memory_Vault_Realloc, (aStorage, aResult, aAllocation, aSize) => reallocate(aStorage, aResult, aAllocation, aSize, 8), 'Memory_Vault_Realloc', NOTE);
engine.implement(AddressHashes.Memory_Vault_ReallocAligned, (aStorage, aResult, aAllocation, aSize, aAlignment) => reallocate(aStorage, aResult, aAllocation, aSize, aAlignment),
  'Memory_Vault_ReallocAligned', NOTE);
// void (*)(Vault*, AllocationResult&)
engine.implement(AddressHashes.Memory_Vault_Free, (aStorage, aAllocation) => release(aAllocation), 'Memory_Vault_Free', 'marks the MemoryBlock token as freed');

// `$js` holds JS-only helpers; RED4ext.js does not merge it into the RED4ext namespace.
module.exports = {Memory: {Vault}, $js: {registerLocalPool, localVaultStats: () => Object.assign({}, stats)}};
