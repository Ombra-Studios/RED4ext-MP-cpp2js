'use strict';
// Translated from RED4ext.SDK include/RED4ext/GpuApi/SwapChain.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The Direct3D / DXGI / WRL members (swapChain, presentFence, the descriptor handles, presentFenceEvent) are
// third-party types: they are modelled by their size only and start as null / zero.
const L = require('../../runtime/layout.js');

/** enum class HDRMode : uint8_t */
const HDRMode = L.defineEnum('GpuApi::HDRMode', 'uint8_t', {
  Disabled: 0,
  PQ: 1,
  scRGB: 2,
});

class SSwapChainData {
  /** static constexpr uint32_t MaxBackBuffers = 3u; */
  static MaxBackBuffers = 3;

  constructor() { L.zeroInit(this, SSwapChainData); }
}
L.struct(SSwapChainData, 'GpuApi::SSwapChainData', {constants: {MaxBackBuffers: 3}, fields: {
  swapChain: ['Microsoft::WRL::ComPtr<IDXGISwapChain4>', 0x00],
  unk8: ['uint8_t[0x28 - 0x08]', 0x08],             // Always seems to be filled with zeroes.
  backBufferTextureId: ['uint32_t', 0x28],          // Reference to back buffer texture data.
  backBufferIndex: ['uint32_t', 0x2C],
  unk30: ['uint8_t', 0x30],                         // Always seems to be zero.
  fullScreen: ['bool', 0x31],                       // True when in fullscreen.
  startupHdrMode: ['HDRMode', 0x32],                // Seems to be set only during startup and stay at the same value during runtime.
  unk33: ['uint8_t[0x38 - 0x33]', 0x33],            // Always seems to be filled with zeroes.
  windowHandle: ['HWND', 0x38],
  presentFence: ['Microsoft::WRL::ComPtr<ID3D12Fence1>', 0x40],
  presentFenceCompletionFrames: ['uint64_t[MaxBackBuffers]', 0x48], // Compared against completion value in presentFence
  presentFenceNextCompletionFrame: ['uint64_t', 0x60],              // Gets assigned to presentFenceCompletionFrames[backBufferIndex]
  backBufferRtvs: ['D3D12_CPU_DESCRIPTOR_HANDLE[MaxBackBuffers]', 0x68],
  backBufferUavs: ['D3D12_CPU_DESCRIPTOR_HANDLE[MaxBackBuffers]', 0x80],
  presentFenceEvent: ['Microsoft::WRL::Wrappers::Event', 0x98],     // Event signaled on presentFence completion.
}});
L.RED4EXT_ASSERT_SIZE(SSwapChainData, 0xa8);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'swapChain', 0x00);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'backBufferTextureId', 0x28);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'backBufferIndex', 0x2c);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'fullScreen', 0x31);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'startupHdrMode', 0x32);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'windowHandle', 0x38);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'presentFence', 0x40);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'presentFenceCompletionFrames', 0x48);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'presentFenceNextCompletionFrame', 0x60);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'backBufferRtvs', 0x68);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'backBufferUavs', 0x80);
L.RED4EXT_ASSERT_OFFSET(SSwapChainData, 'presentFenceEvent', 0x98);

module.exports = {GpuApi: {HDRMode, SSwapChainData}};
