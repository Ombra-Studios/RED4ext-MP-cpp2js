'use strict';
// Translated from RED4ext.SDK include/RED4ext/GpuApi/DeviceData.hpp + DeviceData-inl.hpp (src/GpuApi/DeviceData.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The device data is one renderer-owned object of about 28 MB that GetDeviceData() reads from the game image: it
// needs the engine. The structs are translated with their layout; a JS instance is only a model of that layout.
//   ResourceContainer<T, MAX_SIZE> -> ResourceContainer.of(T, MAX_SIZE)
//   assert(...) (debug builds upstream) -> throws an Error when the condition fails
const L = require('../../runtime/layout.js');
require('../Common.js');
require('./Buffer.js');
require('./CommandListContext.js');
require('./D3D12MemAlloc.js');
require('./SwapChain.js');
const {SpinLock} = require('../SpinLock.js');
const V = require('../../runtime/value.js');

const assert = (aCondition, aText) => { if (!aCondition) throw new Error('Assertion failed: ' + aText); };

/** struct ResourceContainer<T, MAX_SIZE>::ResourceHandle */
class ResourceHandle {
  constructor(aValueType = null) {
    this.refCount = 0;                                                             // std::atomic_int32_t
    this.instance = aValueType === null ? null : V.typeInfo(aValueType).construct(); // T
  }

  /** bool IsUsed() const; */
  IsUsed() { return this.refCount >= 0; }
}
L.struct(ResourceHandle, 'GpuApi::ResourceContainer::ResourceHandle', {template: ['T'], fields: {refCount: 'std::atomic_int32_t', instance: 'T'}});

const containers = new Map(); // T -> Map(MAX_SIZE -> ResourceContainer<T, MAX_SIZE>)

/** template<typename T, size_t MAX_SIZE> struct ResourceContainer */
class ResourceContainer {
  // No constructor upstream (the reference member is bound by the game). `aSpinLock` binds spinLockRef.
  constructor(aSpinLock = null) {
    const {ValueType, MAX_SIZE} = this.constructor;
    if (!MAX_SIZE) throw new TypeError('ResourceContainer is a class template: construct ResourceContainer.of(T, MAX_SIZE)');
    this.spinLockRef = aSpinLock;                                                         // 00 - Always points to SDeviceDataBase::resourcesSpinLock.
    this.numUnused = MAX_SIZE;                                                            // 08 - Defaults to MaxSize.
    this.resources = Array.from({length: MAX_SIZE}, () => new ResourceHandle(ValueType));
    this.unusedIndices = new Uint16Array(MAX_SIZE);                                       // These are indices, not IDs!
  }

  static of(T, MAX_SIZE) {
    T = L.canon(T);
    MAX_SIZE = Number(MAX_SIZE);
    let bySize = containers.get(T);
    if (!bySize) containers.set(T, bySize = new Map());
    if (!bySize.has(MAX_SIZE)) {
      const name = 'ResourceContainer<' + (typeof T === 'function' ? L.nameOf(T) || T.name : T) + ', ' + MAX_SIZE + '>';
      const cls = {[name]: class extends ResourceContainer {}}[name];
      Object.defineProperties(cls, {ValueType: {value: T, enumerable: true}, MAX_SIZE: {value: MAX_SIZE, enumerable: true},
        TemplateArgs: {value: Object.freeze([T, MAX_SIZE])}});
      bySize.set(MAX_SIZE, cls);
    }
    return bySize.get(MAX_SIZE);
  }

  /** static constexpr uint32_t IDToIndex(const uint32_t id) */
  static IDToIndex(id) { return (id - 1) >>> 0; }

  /** static constexpr uint32_t IndexToID(const uint32_t index) */
  static IndexToID(index) { return (index + 1) >>> 0; }

  /** static constexpr bool IsValidIndex(const uint32_t index) */
  static IsValidIndex(index) { return index < this.MAX_SIZE; }

  /** static constexpr bool IsValidID(const uint32_t id) */
  static IsValidID(id) { return this.IsValidIndex(this.IDToIndex(id)); }

  /** bool IsUsedID(uint32_t id) const; */
  IsUsedID(id) {
    const C = this.constructor;
    return C.IsValidID(id) && this.resources[C.IDToIndex(id)].IsUsed();
  }

  /** bool IsUnusedID(uint32_t id) const; */
  IsUnusedID(id) {
    const C = this.constructor;
    return C.IsValidID(id) && !this.resources[C.IDToIndex(id)].IsUsed();
  }

  /** bool IsEmpty() const; */
  IsEmpty() {
    assert(this.numUnused <= this.constructor.MAX_SIZE, 'numUnused <= MAX_SIZE');
    return this.numUnused === this.constructor.MAX_SIZE;
  }

  /** bool IsFull() const; */
  IsFull() {
    assert(this.numUnused <= this.constructor.MAX_SIZE, 'numUnused <= MAX_SIZE');
    return this.numUnused === 0;
  }

  /** T& GetData(uint32_t id); / const T& GetData(uint32_t id) const; */
  GetData(id) {
    assert(this.IsUsedID(id), 'IsUsedID(id)');
    return this.resources[this.constructor.IDToIndex(id)].instance;
  }
}
ResourceContainer.ValueType = null;
ResourceContainer.MAX_SIZE = 0;
ResourceContainer.ResourceHandle = ResourceHandle;
L.struct(ResourceContainer, 'GpuApi::ResourceContainer', {template: ['T', 'MAX_SIZE'], fields: {
  spinLockRef: ['SpinLock&', 0x00],
  numUnused: ['std::atomic_int32_t', 0x08],
  resources: 'ResourceHandle<T>[MAX_SIZE]',
  unusedIndices: 'uint16_t[MAX_SIZE]',
}});

class SDeviceDataBase {
  constructor() {
    this.unk00 = new Uint8Array(0x02f180);                                                               // 000000
    this.resourcesSpinLock = new SpinLock();                                                             // 02F180
    this.unk2f180 = new Uint8Array(0x5c0ae0 - 0x02f181);                                                 // 02F181
    this.buffers = new (ResourceContainer.of('GpuApi::SBufferData', 32768))(this.resourcesSpinLock);     // 5C0AE0
    this.unkb40af8 = new Uint8Array(0xcebf30 - 0xb50af0);                                                // B50AF0
    this.swapChains = new (ResourceContainer.of('GpuApi::SSwapChainData', 32))(this.resourcesSpinLock);  // CEBF30
    this.unkc99678 = new Uint8Array(0xd6ed90 - 0xced580);                                                // CED580
    this.commandLists = new (ResourceContainer.of('UniquePtr<GpuApi::CommandListContext>', 128))(this.resourcesSpinLock); // D6ED90
    this.unkd1b598 = new Uint8Array(0x1410250 - 0xd6f6a0);                                               // D6F6A0
  }
}
L.struct(SDeviceDataBase, 'GpuApi::SDeviceDataBase', {fields: {
  unk00: ['uint8_t[0x02f180]', 0x000000],
  resourcesSpinLock: ['SpinLock', 0x02F180],
  unk2f180: ['uint8_t[0x5c0ae0 - 0x02f181]', 0x02F181],
  buffers: ['ResourceContainer<SBufferData, 32768>', 0x5C0AE0],
  unkb40af8: ['uint8_t[0xcebf30 - 0xb50af0]', 0xB50AF0],
  swapChains: ['ResourceContainer<SSwapChainData, 32>', 0xCEBF30],
  unkc99678: ['uint8_t[0xd6ed90 - 0xced580]', 0xCED580],
  commandLists: ['ResourceContainer<UniquePtr<CommandListContext>, 128>', 0xD6ED90],
  unkd1b598: ['uint8_t[0x1410250 - 0xd6f6a0]', 0xD6F6A0],
}});
L.RED4EXT_ASSERT_SIZE(SDeviceDataBase, 0x1410250);
L.RED4EXT_ASSERT_OFFSET(SDeviceDataBase, 'buffers', 0x5c0ae0);
L.RED4EXT_ASSERT_OFFSET(SDeviceDataBase, 'swapChains', 0xcebf30);
L.RED4EXT_ASSERT_OFFSET(SDeviceDataBase, 'commandLists', 0xd6ed90);

class SDeviceData extends SDeviceDataBase {
  constructor() {
    super();
    this.unk13bc240 = new Uint8Array(0x14104a8 - 0x1410250); // 1410250
    this.device = null;                                      // 14104A8 - Should be 14 but refuses to compile.
    this.unk13bc4b0 = new Uint8Array(0x14104d0 - 0x14104b0); // 14104B0
    this.directCommandQueue = null;                          // 14104D0
    this.computeCommandQueue = null;                         // 14104D8
    this.unk13bc4e0 = new Uint8Array(0x1410540 - 0x14104e0); // 14104E0
    this.memoryAllocator = null;                             // 1410540
    this.unk13bc4b8 = new Uint8Array(0x1ae3b40 - 0x1410548); // 1410548
  }
}
L.struct(SDeviceData, 'GpuApi::SDeviceData', {base: 'SDeviceDataBase', fields: {
  unk13bc240: ['uint8_t[0x14104a8 - 0x1410250]', 0x1410250],
  device: ['Microsoft::WRL::ComPtr<ID3D12Device>', 0x14104A8],
  unk13bc4b0: ['uint8_t[0x14104d0 - 0x14104b0]', 0x14104B0],
  directCommandQueue: ['Microsoft::WRL::ComPtr<ID3D12CommandQueue>', 0x14104D0],
  computeCommandQueue: ['Microsoft::WRL::ComPtr<ID3D12CommandQueue>', 0x14104D8],
  unk13bc4e0: ['uint8_t[0x1410540 - 0x14104e0]', 0x14104E0],
  memoryAllocator: ['Microsoft::WRL::ComPtr<D3D12MA::Allocator>', 0x1410540],
  unk13bc4b8: ['uint8_t[0x1ae3b40 - 0x1410548]', 0x1410548],
}});
L.RED4EXT_ASSERT_SIZE(SDeviceData, 0x1ae3b40);
L.RED4EXT_ASSERT_OFFSET(SDeviceData, 'device', 0x14104a8);
L.RED4EXT_ASSERT_OFFSET(SDeviceData, 'directCommandQueue', 0x14104d0);
L.RED4EXT_ASSERT_OFFSET(SDeviceData, 'memoryAllocator', 0x1410540);

/** SDeviceData* GetDeviceData(); */
function GetDeviceData() {
  const dd = new UniversalRelocPtr(AddressHashes.g_DeviceData); // UniversalRelocPtr<SDeviceData*>
  return dd.deref();
}

module.exports = {GpuApi: {ResourceContainer, SDeviceDataBase, SDeviceData, GetDeviceData}};

// the -inl.hpp reaches these through the headers above
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocPtr} = require('../Relocation.js');
