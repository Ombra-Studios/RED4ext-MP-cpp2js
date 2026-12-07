'use strict';
// Translated from RED4ext.SDK include/RED4ext/GameEngine.hpp + include/RED4ext/GameEngine-inl.hpp (src/GameEngine.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('./../runtime/layout.js');
require('./CString.js');
require('./Common.js');
require('./Containers/DynArray.js');
require('./Handle.js');
require('./HashMap.js');
const Generated = require('./Scripting/Natives/Generated/index.js');
for (const header of ['rend/SingleScreenShotData', 'services/GameServices']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

const EEngineState = L.defineEnum('EEngineState', 'int32_t', {Idle: 0, BaseInitialization: 1, Initialization: 2, Running: 3});

class GameInstance {
  constructor() { L.zeroInit(this, GameInstance); }
}
L.struct(GameInstance, 'GameInstance', {
  vtable: {
    '~GameInstance': 0x0,
    GetSystem: 0x8,
    Unk_10: 0x10,
    Unk_18: 0x18,
    Unk_20: 0x20,
    Unk_28: 0x28,
    Unk_30: 0x30,
    Unk_38: 0x38,
    Unk_40: 0x40,
    Unk_48: 0x48,
    Unk_50: 0x50,
    Unk_58: 0x58,
    Unk_60: 0x60,
    Unk_68: 0x68
  },
  fields: {
    systemMap: ['HashMap<rtti::IType*, Handle<IScriptable>>', 0x8],
    systemInstances: ['DynArray<Handle<IScriptable>>', 0x38],
    systemImplementations: ['HashMap<rtti::IType*, rtti::IType*>', 0x48],
    unk78: ['uintptr_t[(0x138 - 0x78)>>3]', 0x78]
  }
});
L.RED4EXT_ASSERT_SIZE(GameInstance, 0x138);

class CBaseEngine {
  constructor() { L.zeroInit(this, CBaseEngine); }
}
L.struct(CBaseEngine, 'CBaseEngine', {
  vtable: {
    GetNativeType: 0x0,
    GetParentType: 0x8,
    GetAllocator: 0x10,
    '~CBaseEngine': 0x18,
    sub_20: 0x20,
    sub_28: 0x28,
    sub_30: 0x30,
    sub_38: 0x38,
    sub_40: 0x40,
    sub_48: 0x48,
    sub_50: 0x50,
    Terminate: 0x58,
    sub_60: 0x60,
    sub_68: 0x68,
    sub_70: 0x70,
    sub_78: 0x78,
    sub_80: 0x80,
    sub_88: 0x88,
    sub_90: 0x90,
    sub_98: 0x98,
    sub_A0: 0xA0,
    sub_A8: 0xA8,
    sub_B0: 0xB0,
    sub_B8: 0xB8,
    sub_C0: 0xC0,
    sub_C8: 0xC8,
    sub_D0: 0xD0,
    sub_D8: 0xD8,
    TakeScreenshot: 0xE0,
    sub_E8: 0xE8,
    sub_F0: 0xF0,
    sub_F8: 0xF8,
    sub_100: 0x100,
    sub_108: 0x108,
    sub_110: 0x110,
    sub_118: 0x118,
    sub_120: 0x120,
    sub_128: 0x128
  },
  fields: {
    unk8: ['double', 0x8],
    unk10: ['float', 0x10],
    unk14: ['float', 0x14],
    unk18: ['float', 0x18],
    unk1C: ['float', 0x1C],
    unk20: ['float', 0x20],
    unk28: ['int64_t', 0x28],
    unk30: ['int32_t', 0x30],
    unk34: ['int8_t', 0x34],
    scriptsTimestamp: ['uint64_t', 0x38],
    unk40: ['int8_t', 0x40],
    terminationLock: ['SharedSpinLock', 0x41],
    unk44: ['int32_t', 0x44],
    terminating: ['int8_t', 0x48],
    unk49: ['int8_t', 0x49],
    unk4A: ['int8_t', 0x4A],
    unk4B: ['int8_t', 0x4B],
    exitStatus: ['int32_t', 0x4C],
    unk50: ['int32_t', 0x50],
    scriptsLoaded: ['bool', 0x54],
    scriptsSilentCompilation: ['bool', 0x55],
    scriptsSilentValidation: ['bool', 0x56],
    unk57: ['int8_t', 0x57],
    unk58: ['int8_t', 0x58],
    unk5A: ['int16_t', 0x5A],
    interopStartingPort: ['int32_t', 0x5C],
    unk60: ['int64_t', 0x60],
    unk68: ['DynArray<void*>', 0x68],
    unk78: ['int64_t', 0x78],
    unk80: ['int64_t', 0x80],
    unk88: ['int64_t', 0x88],
    scriptsCompilationErrors: ['CString', 0x90],
    scriptsValidationErrors: ['DynArray<CString>', 0xB0],
    unkA0: ['int64_t', 0xC0],
    unkA8: ['int64_t', 0xC8],
    unkB0: ['int64_t', 0xD0],
    unkB8: ['int64_t', 0xD8],
    padC0: ['uint8_t[0x10]', 0xE0],
    unkD0: ['UnkD0*', 0xF0],
    unkD8: ['double', 0xF8],
    unkE0: ['double', 0x100],
    unkE8: ['int32_t', 0x108],
    unkF0: ['int64_t', 0x110],
    unkF8: ['int64_t', 0x118],
    unk100: ['int64_t', 0x120],
    engineState: ['volatile EEngineState', 0x128],
    unk10C: ['int32_t', 0x12C],
    unk110: ['int32_t', 0x130],
    unk118: ['Unk108*', 0x138],
    unk120: ['Unk110', 0x140],
    buildString: ['CString', 0x150],
    scriptsBlobPath: ['CString', 0x170],
    unk170: ['int32_t', 0x190],
    unk174: ['int8_t', 0x194],
    unk178: ['int64_t', 0x198],
    unk180: ['int64_t', 0x1A0],
    unk188: ['int64_t', 0x1A8],
    unk190: ['int64_t', 0x1B0],
    unk198: ['int8_t[178]', 0x1B8],
    unk24C: ['int32_t', 0x26C],
    unk250: ['int8_t[64]', 0x270],
    unk290: ['DynArray<void*>', 0x2B0],
    unk2A0: ['DynArray<void*>', 0x2C0],
    unk2B0: ['int64_t', 0x2D0],
    unk2B8: ['int64_t', 0x2D8],
    unk2C0: ['int64_t', 0x2E0],
    unk2C8: ['int64_t', 0x2E8],
    unk2D0: ['int32_t', 0x2F0],
    isEP1: ['bool', 0x2F4],
    unk2F8Path: ['CString', 0x2F8],
    unk2D8: ['int64_t', 0x318],
    unk2E0: ['int64_t', 0x320]
  }
});
L.RED4EXT_ASSERT_SIZE(CBaseEngine, 0x328);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine, 'scriptsLoaded', 0x54);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine, 'scriptsCompilationErrors', 0x90);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine, 'scriptsValidationErrors', 0xB0);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine, 'unkD0', 0xF0);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine, 'engineState', 0x128);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine, 'scriptsBlobPath', 0x170);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine, 'isEP1', 0x2F4);

class CBaseEngine_UnkD0 {
  constructor() { L.zeroInit(this, CBaseEngine_UnkD0); }
}
L.struct(CBaseEngine_UnkD0, 'CBaseEngine::UnkD0', {
  fields: {
    pad0: 'uint8_t[0x140]',
    unk140: 'uint32_t',
    pad144: 'uint8_t[0x164 - 0x144]',
    unk164: 'uint32_t',
    pad158: 'uint8_t[0x164 - 0x158]',
    unk174: 'uint32_t',
    hWnd: 'void*',
    pad180: 'uint8_t[0x9]',
    isClipped: 'uint8_t'
  }
});
L.RED4EXT_ASSERT_OFFSET(CBaseEngine_UnkD0, 'unk164', 0x164);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine_UnkD0, 'unk174', 0x174);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine_UnkD0, 'hWnd', 0x178);
L.RED4EXT_ASSERT_OFFSET(CBaseEngine_UnkD0, 'isClipped', 0x189);
CBaseEngine.UnkD0 = CBaseEngine_UnkD0;

class CBaseEngine_Unk108 {
  constructor() { L.zeroInit(this, CBaseEngine_Unk108); }
}
L.struct(CBaseEngine_Unk108, 'CBaseEngine::Unk108', {
  fields: {
    unk0: 'int64_t',
    unk8: 'int64_t',
    unk10: 'int64_t',
    unk18: 'int32_t',
    unk1C: 'int32_t'
  }
});
L.RED4EXT_ASSERT_SIZE(CBaseEngine_Unk108, 0x20);
CBaseEngine.Unk108 = CBaseEngine_Unk108;

class CBaseEngine_Unk110 {
  constructor() { L.zeroInit(this, CBaseEngine_Unk110); }
}
L.struct(CBaseEngine_Unk110, 'CBaseEngine::Unk110', {
  fields: {
    unk0: 'int8_t',
    unk4: 'int32_t',
    unk8: 'int32_t',
    unkC: 'int32_t'
  }
});
L.RED4EXT_ASSERT_SIZE(CBaseEngine_Unk110, 0x10);
CBaseEngine.Unk110 = CBaseEngine_Unk110;

class BaseGameEngine extends L.baseClass('CBaseEngine', '') {
  constructor() { super(); L.zeroInit(this, BaseGameEngine); }
}
L.struct(BaseGameEngine, 'BaseGameEngine', {
  base: 'CBaseEngine',
  fields: {
    unk2E8: ['int64_t', 0x328]
  }
});
L.RED4EXT_ASSERT_SIZE(BaseGameEngine, 0x330);

class CGameEngine extends L.baseClass('BaseGameEngine', '') {
  constructor() { super(); L.zeroInit(this, CGameEngine); }
  /** static CGameEngine* Get(); */
  static Get() {
    const ptr = new UniversalRelocPtr(AddressHashes.CGameEngine); // UniversalRelocPtr<CGameEngine*>
    return ptr.deref();
  }
}
L.struct(CGameEngine, 'CGameEngine', {
  base: 'BaseGameEngine',
  fields: {
    unk2F0: ['int64_t', 0x330],
    unk2F8: ['int64_t', 0x338],
    unk300: ['int32_t', 0x340],
    unk304: ['int32_t', 0x344],
    framework: ['CGameFramework*', 0x348],
    gameServices: ['services::GameServices*', 0x350],
    unk318: ['int64_t', 0x358],
    unk320: ['int64_t', 0x360],
    unk328: ['int64_t', 0x368],
    unk330: ['int64_t', 0x370],
    unk338: ['int64_t', 0x378],
    unk340: ['int32_t', 0x380],
    unk348: ['int64_t', 0x388]
  }
});
L.RED4EXT_ASSERT_SIZE(CGameEngine, 0x390);
L.RED4EXT_ASSERT_OFFSET(CGameEngine, 'framework', 0x348);

class CGameEngine_CGameFramework {
  constructor() { L.zeroInit(this, CGameEngine_CGameFramework); }
}
L.struct(CGameEngine_CGameFramework, 'CGameEngine::CGameFramework', {
  fields: {
    unk00: ['uintptr_t', 0x0],
    unk08: ['uintptr_t', 0x8],
    gameInstance: ['GameInstance*', 0x10],
    unk18: ['uintptr_t', 0x18],
    unk20: ['uintptr_t', 0x20]
  }
});
L.RED4EXT_ASSERT_SIZE(CGameEngine_CGameFramework, 0x28);
L.RED4EXT_ASSERT_OFFSET(CGameEngine_CGameFramework, 'gameInstance', 0x10);
CGameEngine.CGameFramework = CGameEngine_CGameFramework;

module.exports = {EEngineState, GameInstance, CBaseEngine, BaseGameEngine, CGameEngine};

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocPtr} = require('./Relocation.js');
