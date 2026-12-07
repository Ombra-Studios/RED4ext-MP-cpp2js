'use strict';
// Translated from RED4ext.SDK include/RED4ext/Rendering/RenderProxy.hpp + RenderProxy-inl.hpp (src/Rendering/RenderProxy.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Render proxies are renderer objects. The virtual functions that upstream implements itself are translated; those
// it forwards to the game (IRenderProxy_sub_XX) need the engine.
const L = require('../../runtime/layout.js');
require('../Common.js');
const {Memory: {RenderProxyAllocator}} = require('../Memory/Allocators.js');
require('./RenderResource.js');

class IRenderProxy {
  constructor() {
    this.unk08 = new Uint8Array(0x48 - 0x08); // 08
    this.customData = null;                   // 48  IRenderProxyCustomData*
    this.unk50 = new Uint8Array(0x98 - 0x50); // 50
  }

  /** virtual void sub_00(); // 00 */
  sub_00() {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_00); // void (*)(void)
    func();
  }

  /** virtual void sub_08(); // 08 */
  sub_08() {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_08); // void (*)(IRenderProxy*)
    func(this);
  }

  /** virtual ~IRenderProxy() = default; // 10 */
  destroy() {}

  /** virtual uint8_t sub_18(); // 18 */
  sub_18() {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_18); // uint8_t (*)(IRenderProxy*)
    return func(this);
  }

  sub_20() {}                // 20
  sub_28() {}                // 28
  sub_30() {}                // 30
  sub_38() { return false; } // 38
  sub_40() { return true; }  // 40
  sub_48() {}                // 48
  sub_50() {}                // 50

  /** virtual uint32_t sub_58(); // 58 */
  sub_58() {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_58); // uint32_t (*)(IRenderProxy*)
    return func(this);
  }

  /** virtual float sub_60(); // 60 */
  sub_60() {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_60); // float (*)(IRenderProxy*)
    return func(this);
  }

  sub_68() { return 0; } // 68
  sub_70() { return 0; } // 70

  /** virtual void sub_78(void* a1); // 78 */
  sub_78(a1) {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_78); // void (*)(IRenderProxy*, void*)
    func(this, a1);
  }

  /** virtual void sub_80(void* a1, void* a2); // 80 */
  sub_80(a1, a2) {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_80); // void (*)(IRenderProxy*, void*, void*)
    func(this, a1, a2);
  }

  /** virtual bool sub_88(void* a1, void* a2); // 88 */
  sub_88(a1, a2) {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_88); // bool (*)(IRenderProxy*, void*, void*)
    return func(this, a1, a2);
  }

  /** virtual void sub_90(void* a1); // 90 */
  sub_90(a1) {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_90); // void (*)(IRenderProxy*, void*)
    func(this, a1);
  }

  /** virtual void sub_98(void* a1); // 98 */
  sub_98(a1) {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_98); // void (*)(IRenderProxy*, void*)
    func(this, a1);
  }

  sub_A0() {} // A0

  /** virtual uint8_t sub_A8(void* a1); // A8 */
  sub_A8(a1) {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_A8); // uint8_t (*)(IRenderProxy*, void*)
    return func(this, a1);
  }

  /** virtual void sub_B0(void* a1); // B0 */
  sub_B0(a1) {
    const func = UniversalRelocFunc(AddressHashes.IRenderProxy_sub_B0); // void (*)(IRenderProxy*, void*)
    func(this, a1);
  }

  sub_B8() { return false; } // B8
  sub_C0() { return false; } // C0
  sub_C8() { return 0; }     // C8
  sub_D0() { return 0; }     // D0
  sub_D8() { return 0; }     // D8
  sub_E0() { return 0; }     // E0
  sub_E8() {}                // E8
  sub_F0() {}                // F0
}
/** using AllocatorType = Memory::RenderProxyAllocator; */
IRenderProxy.AllocatorType = RenderProxyAllocator;
L.struct(IRenderProxy, 'IRenderProxy', {
  vtable: {
    sub_00: 0x00, sub_08: 0x08, '~IRenderProxy': 0x10, sub_18: 0x18, sub_20: 0x20, sub_28: 0x28, sub_30: 0x30, sub_38: 0x38, sub_40: 0x40,
    sub_48: 0x48, sub_50: 0x50, sub_58: 0x58, sub_60: 0x60, sub_68: 0x68, sub_70: 0x70, sub_78: 0x78, sub_80: 0x80, sub_88: 0x88, sub_90: 0x90,
    sub_98: 0x98, sub_A0: 0xA0, sub_A8: 0xA8, sub_B0: 0xB0, sub_B8: 0xB8, sub_C0: 0xC0, sub_C8: 0xC8, sub_D0: 0xD0, sub_D8: 0xD8, sub_E0: 0xE0,
    sub_E8: 0xE8, sub_F0: 0xF0,
  },
  fields: {
    unk08: ['uint8_t[0x48 - 0x08]', 0x08],
    customData: ['IRenderProxyCustomData*', 0x48],
    unk50: ['uint8_t[0x98 - 0x50]', 0x50],
  },
});
L.RED4EXT_ASSERT_SIZE(IRenderProxy, 0x98);
L.RED4EXT_ASSERT_OFFSET(IRenderProxy, 'customData', 0x48);

class RenderProxyBase extends IRenderProxy {}
L.struct(RenderProxyBase, 'RenderProxyBase', {base: 'IRenderProxy', vtable: {
  sub_F8: 0xF8, // virtual void sub_F8() = 0;
}});
L.RED4EXT_ASSERT_SIZE(RenderProxyBase, 0x98);

class CRenderProxy extends RenderProxyBase {
  constructor() {
    super();
    this.unk98 = new Uint8Array(0xb8 - 0x98); // 98
  }
}
L.struct(CRenderProxy, 'CRenderProxy', {base: 'RenderProxyBase', fields: {unk98: ['uint8_t[0xb8 - 0x98]', 0x98]}});
L.RED4EXT_ASSERT_SIZE(CRenderProxy, 0xb8);

class CRenderProxy_Mesh extends CRenderProxy {
  constructor() {
    super();
    this.unkB8 = new Uint8Array(0xd8 - 0xb8);  // B8
    this.renderMesh = null;                    // D8  CRenderMesh*
    this.unkE0 = new Uint8Array(0x1c0 - 0xe0); // E0
  }
}
L.struct(CRenderProxy_Mesh, 'CRenderProxy_Mesh', {base: 'CRenderProxy', fields: {
  unkB8: ['uint8_t[0xd8 - 0xb8]', 0xB8],
  renderMesh: ['CRenderMesh*', 0xD8],
  unkE0: ['uint8_t[0x1c0 - 0xe0]', 0xE0],
}});
L.RED4EXT_ASSERT_SIZE(CRenderProxy_Mesh, 0x1c0);
L.RED4EXT_ASSERT_OFFSET(CRenderProxy_Mesh, 'renderMesh', 0xD8);

class CRenderProxyHandle {
  constructor() {
    this.unk08 = new Uint8Array(0x10 - 0x08); // 08
    this.renderProxy = null;                  // 10  IRenderProxy*
    this.unk18 = new Uint8Array(0x28 - 0x18); // 18
  }

  /** virtual ~CRenderProxyHandle() = default; // 00 */
  destroy() {}
}
L.struct(CRenderProxyHandle, 'CRenderProxyHandle', {
  vtable: {'~CRenderProxyHandle': 0x00},
  fields: {
    unk08: ['uint8_t[0x10 - 0x08]', 0x08],
    renderProxy: ['IRenderProxy*', 0x10],
    unk18: ['uint8_t[0x28 - 0x18]', 0x18],
  },
});
L.RED4EXT_ASSERT_SIZE(CRenderProxyHandle, 0x28);
L.RED4EXT_ASSERT_OFFSET(CRenderProxyHandle, 'renderProxy', 0x10);

module.exports = {IRenderProxy, RenderProxyBase, CRenderProxy, CRenderProxy_Mesh, CRenderProxyHandle};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
const Generated = require('../Scripting/Natives/Generated/index.js');
for (const header of ['IRenderProxyCustomData']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('../Relocation.js');
