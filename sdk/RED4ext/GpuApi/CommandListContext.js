'use strict';
// Translated from RED4ext.SDK include/RED4ext/GpuApi/CommandListContext.hpp + CommandListContext-inl.hpp
// (src/GpuApi/CommandListContext.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// A command list context wraps Direct3D 12 objects owned by the renderer: every function needs the engine.
//   ~CommandListContext() -> destroy()
const L = require('../../runtime/layout.js');
require('../CString.js');
require('../Common.js');
require('../Containers/DynArray.js');
const {Memory: {CommandListsAllocator}} = require('../Memory/Allocators.js');
const {UniquePtr} = require('../Memory/UniquePtr.js');
const {StringView} = require('../StringView.js');

/** enum class CommandListType */
const CommandListType = L.defineEnum('GpuApi::CommandListType', 'int', {
  Invalid: 0,
  Default: 1,
  CopySync: 2,
  CopyAsync: 3,
  Compute: 4,
  MAX: 5,
});

class CommandListContext {
  // Created by the renderer (see AcquireFreeCommandList); upstream declares no constructor.
  constructor() { L.zeroInit(this, CommandListContext); }

  /** ~CommandListContext(); */
  destroy() {
    const func = UniversalRelocFunc(AddressHashes.CommandListContext_dtor); // void (*)(CommandListContext*)
    func(this);
  }

  /** void AddPendingBarrier(const D3D12_RESOURCE_BARRIER& aBarrier); */
  AddPendingBarrier(aBarrier) {
    const func = UniversalRelocFunc(AddressHashes.CommandListContext_AddPendingBarrier); // void (*)(CommandListContext*, const D3D12_RESOURCE_BARRIER&)
    func(this, aBarrier);
  }

  /** void Close(); */
  Close() {
    const func = UniversalRelocFunc(AddressHashes.CommandListContext_Close); // void (*)(CommandListContext*)
    func(this);
  }

  /** void FlushPendingBarriers(); */
  FlushPendingBarriers() {
    const func = UniversalRelocFunc(AddressHashes.CommandListContext_FlushPendingBarriers); // void (*)(CommandListContext*)
    func(this);
  }
}
/** using AllocatorType = Memory::CommandListsAllocator; */
CommandListContext.AllocatorType = CommandListsAllocator;
L.struct(CommandListContext, 'GpuApi::CommandListContext', {fields: {
  debugName: ['CString', 0x000],
  hash: ['uint64_t', 0x020],
  commandAllocator: ['Microsoft::WRL::ComPtr<ID3D12CommandAllocator>', 0x028],
  commandList: ['Microsoft::WRL::ComPtr<ID3D12GraphicsCommandList>', 0x030],
  unk38: ['uint8_t[0x068 - 0x038]', 0x038],
  type: ['CommandListType', 0x068],
  unk6c: ['uint8_t[0x528 - 0x06c]', 0x06C],
  pendingBarriers: ['DynArray<D3D12_RESOURCE_BARRIER>', 0x528],
  unk538: ['uint8_t[0x650 - 0x538]', 0x538],
}});
L.RED4EXT_ASSERT_SIZE(CommandListContext, 0x650);
L.RED4EXT_ASSERT_OFFSET(CommandListContext, 'debugName', 0x000);
L.RED4EXT_ASSERT_OFFSET(CommandListContext, 'hash', 0x020);
L.RED4EXT_ASSERT_OFFSET(CommandListContext, 'commandAllocator', 0x028);
L.RED4EXT_ASSERT_OFFSET(CommandListContext, 'commandList', 0x030);
L.RED4EXT_ASSERT_OFFSET(CommandListContext, 'type', 0x068);
L.RED4EXT_ASSERT_OFFSET(CommandListContext, 'pendingBarriers', 0x528);

/** UniquePtr<CommandListContext> AcquireFreeCommandList(CommandListType aType, const StringView& aDebugName = "", uint64_t aHash = 0); */
function AcquireFreeCommandList(aType, aDebugName = '', aHash = 0n) {
  const func = UniversalRelocFunc(AddressHashes.GetFreeCommandList); // UniquePtr<CommandListContext>* (*)(UniquePtr<CommandListContext>&, CommandListType, const StringView&, uint64_t)

  const outContext = new UniquePtr();
  func(outContext, aType, aDebugName instanceof StringView ? aDebugName : new StringView(aDebugName), aHash);
  return outContext;
}

module.exports = {GpuApi: {CommandListType, CommandListContext, AcquireFreeCommandList}};

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('../Relocation.js');
