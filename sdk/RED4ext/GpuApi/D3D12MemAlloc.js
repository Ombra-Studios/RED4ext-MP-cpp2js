'use strict';
// Translated from RED4ext.SDK include/RED4ext/GpuApi/D3D12MemAlloc.hpp + D3D12MemAlloc-inl.hpp
// (src/GpuApi/D3D12MemAlloc.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The header includes the third-party D3D12MemAlloc.h (the D3D12 Memory Allocator library, not part of the SDK and
// not translated) and defines one member of its class D3D12MA::Allocator by forwarding to the copy of the library
// that is linked into the game. Only that member exists here; D3D12MA is a namespace outside RED4ext, exported
// under `$global`.

class Allocator {
  /**
   * HRESULT D3D12MA::Allocator::CreateResource(const ALLOCATION_DESC* pAllocDesc, const D3D12_RESOURCE_DESC* pResourceDesc,
   *     D3D12_RESOURCE_STATES InitialResourceState, const D3D12_CLEAR_VALUE* pOptimizedClearValue,
   *     Allocation** ppAllocation, REFIID riidResource, void** ppvResource)
   */
  CreateResource(pAllocDesc, pResourceDesc, InitialResourceState, pOptimizedClearValue, ppAllocation, riidResource, ppvResource) {
    // HRESULT (*)(Allocator*, const ALLOCATION_DESC*, const D3D12_RESOURCE_DESC*, D3D12_RESOURCE_STATES, const D3D12_CLEAR_VALUE*, Allocation**, REFIID, void**)
    const func = UniversalRelocFunc(AddressHashes.Allocator_CreateResource);
    return func(this, pAllocDesc, pResourceDesc, InitialResourceState, pOptimizedClearValue, ppAllocation, riidResource, ppvResource);
  }
}

module.exports = {$global: {D3D12MA: {Allocator}}};

// included by the -inl.hpp (after the declarations above)
require('../Common.js');
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('../Relocation.js');
