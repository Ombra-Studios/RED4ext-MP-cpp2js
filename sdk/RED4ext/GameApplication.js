'use strict';
// Translated from RED4ext.SDK include/RED4ext/GameApplication.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('./../runtime/layout.js');
require('./Common.js');
require('./Containers/DynArray.js');

const EGameStateStatus = L.defineEnum('EGameStateStatus', 'int32_t', {Uninitialized: 0, Initialized: 1, Ran: 2, Done: 3});

class CGameOptions {
  constructor() { L.zeroInit(this, CGameOptions); }
}
L.struct(CGameOptions, 'CGameOptions', {
  fields: {
    interopstartingport: ['uint16_t', 0x0],
    renderPreset: ['bool', 0x2],
    unk3: ['uint8_t', 0x3],
    lowSettingsOptions: ['uint32_t', 0x4],
    texQualityLevel: ['uint32_t', 0x8],
    meshQualityLevel: ['uint32_t', 0xC],
    watchdogTimeout: ['uint32_t', 0x10],
    scriptVersion: ['int8_t', 0x14],
    scriptProfiling: ['int16_t', 0x16],
    scriptsBlobPath: ['CString', 0x18],
    tweakdbBlobPath: ['CString', 0x38],
    unattended58: ['uint8_t', 0x58],
    unattended59: ['uint8_t', 0x59],
    unattended5A: ['uint8_t', 0x5A],
    forceRawTweakDB: ['bool', 0x5B],
    pvdDumpToFile: ['bool', 0x5C],
    profiler: ['bool', 0x5D],
    unk5E: ['uint8_t', 0x5E],
    unk5F: ['uint8_t', 0x5F],
    unattended60: ['uint8_t', 0x60],
    unk68: ['int64_t', 0x68],
    automator: ['CString', 0x70],
    windowCaption: ['CString', 0x90],
    isBackendGameEngine: ['bool', 0xB0],
    unkB1: ['uint8_t', 0xB1],
    nochroma: ['bool', 0xB2]
  }
});
L.RED4EXT_ASSERT_SIZE(CGameOptions, 0xB8);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'interopstartingport', 0x0);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'renderPreset', 0x2);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'lowSettingsOptions', 0x4);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'texQualityLevel', 0x8);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'meshQualityLevel', 0xC);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'watchdogTimeout', 0x10);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'scriptVersion', 0x14);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'scriptProfiling', 0x16);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'scriptsBlobPath', 0x18);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'tweakdbBlobPath', 0x38);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'unattended58', 0x58);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'unattended59', 0x59);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'unattended5A', 0x5A);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'forceRawTweakDB', 0x5B);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'profiler', 0x5D);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'pvdDumpToFile', 0x5C);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'unattended60', 0x60);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'automator', 0x70);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'windowCaption', 0x90);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'isBackendGameEngine', 0xB0);
L.RED4EXT_ASSERT_OFFSET(CGameOptions, 'nochroma', 0xB2);

class CBaseGameApplication {
  constructor() { L.zeroInit(this, CBaseGameApplication); }
}
L.struct(CBaseGameApplication, 'CBaseGameApplication', {
  vtable: {
    '~CBaseGameApplication': 0x0,
    sub_8: 0x8,
    sub_10: 0x10,
    sub_18: 0x18,
    sub_20: 0x20,
    sub_28: 0x28,
    sub_30: 0x30,
    sub_38: 0x38,
    sub_40: 0x40,
    sub_48: 0x48,
    sub_50: 0x50,
    sub_58: 0x58,
    sub_60: 0x60,
    sub_68: 0x68,
    sub_70: 0x70
  },
  fields: {
    unk8: ['Unk8', 0x8],
    unk190: ['int64_t', 0x190],
    unk198: ['int64_t', 0x198],
    unk1A0: ['int64_t', 0x1A0],
    unk1A8: ['int64_t', 0x1A8]
  }
});
L.RED4EXT_ASSERT_SIZE(CBaseGameApplication, 0x1B0);
L.RED4EXT_ASSERT_OFFSET(CBaseGameApplication, 'unk8', 0x8);

class CBaseGameApplication_Unk8 {
  constructor() { L.zeroInit(this, CBaseGameApplication_Unk8); }
}
L.struct(CBaseGameApplication_Unk8, 'CBaseGameApplication::Unk8', {
  fields: {
    unk00: 'int8_t',
    unk08: 'int64_t',
    unk10: 'int32_t',
    unk14: 'int32_t',
    unk18: 'int64_t',
    unk20: 'int8_t',
    unk28: 'int64_t',
    unk30: 'int32_t',
    unk34: 'int32_t',
    unk38: 'int64_t',
    unk40: 'int8_t',
    unk48: 'int64_t',
    unk50: 'int32_t',
    unk54: 'int32_t',
    unk58: 'int64_t',
    unk60: 'int8_t',
    unk68: 'int64_t',
    unk70: 'int32_t',
    unk74: 'int32_t',
    unk78: 'int64_t',
    unk80: 'int8_t',
    unk88: 'int64_t',
    unk90: 'int32_t',
    unk94: 'int32_t',
    unk98: 'int64_t',
    unkA0: 'int8_t',
    unkA8: 'int64_t',
    unkB0: 'int32_t',
    unkB4: 'int32_t',
    unkB8: 'int64_t',
    unkC0: 'int8_t',
    unkC8: 'int64_t',
    unkD0: 'int32_t',
    unkD4: 'int32_t',
    unkD8: 'int64_t',
    unkE0: 'int8_t',
    unkE8: 'int64_t',
    unkF0: 'int32_t',
    unkF4: 'int32_t',
    unkF8: 'int64_t',
    unk100: 'int8_t',
    unk108: 'int64_t',
    unk110: 'int32_t',
    unk114: 'int32_t',
    unk118: 'int64_t',
    unk120: 'int8_t',
    unk128: 'int64_t',
    unk130: 'int32_t',
    unk134: 'int32_t',
    unk138: 'int64_t',
    unk140: 'int8_t',
    unk148: 'int64_t',
    unk150: 'int32_t',
    unk154: 'int32_t',
    unk158: 'int64_t',
    unk160: 'int8_t',
    unk168: 'int64_t',
    unk170: 'int32_t',
    unk174: 'int32_t',
    unk178: 'int64_t',
    unk180: 'int16_t',
    unk182: 'int8_t'
  }
});
L.RED4EXT_ASSERT_SIZE(CBaseGameApplication_Unk8, 0x188);
CBaseGameApplication.Unk8 = CBaseGameApplication_Unk8;

class CGameApplication extends L.baseClass('CBaseGameApplication', '') {
  constructor() { super(); L.zeroInit(this, CGameApplication); }
}
L.struct(CGameApplication, 'CGameApplication', {
  base: 'CBaseGameApplication',
  vtable: {
    sub_78: 0x78
  },
  fields: {
    options: ['CGameOptions', 0x1B0],
    statesTypes: ['DynArray<EGameStateType>', 0x268],
    states: ['DynArray<IGameState*>', 0x278],
    unk288: ['int32_t', 0x288],
    currState: ['IGameState*', 0x290],
    nextState: ['IGameState*', 0x298],
    status: ['EGameStateStatus', 0x2A0],
    unk2A4: ['int32_t', 0x2A4],
    name: ['const char*', 0x2A8],
    retCode: ['int32_t', 0x2B0]
  }
});
L.RED4EXT_ASSERT_SIZE(CGameApplication, 0x2B8);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'options', 0x1B0);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'statesTypes', 0x268);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'states', 0x278);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'currState', 0x290);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'nextState', 0x298);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'status', 0x2A0);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'name', 0x2A8);
L.RED4EXT_ASSERT_OFFSET(CGameApplication, 'retCode', 0x2B0);

module.exports = {EGameStateStatus, CGameOptions, CBaseGameApplication, CGameApplication};
