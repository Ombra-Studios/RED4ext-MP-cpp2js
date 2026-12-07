'use strict';
// Translated from RED4ext.SDK include/RED4ext/GameStates.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('./../runtime/layout.js');
require('./CName.js');

const EGameStateType = L.defineEnum('EGameStateType', 'uint32_t', {BaseInitialization: 0, Initialization: 1, Running: 2, Shutdown: 3});

class IGameState {
  constructor() { L.zeroInit(this, IGameState); }
}
L.struct(IGameState, 'IGameState', {
  vtable: {
    '~IGameState': 0x0,
    GetName: 0x8,
    GetType: 0x10,
    OnEnter: 0x18,
    OnUpdate: 0x20,
    OnExit: 0x28
  }
});

class CBaseInitializationState extends L.baseClass('IGameState', '') {
  constructor() { super(); L.zeroInit(this, CBaseInitializationState); }
}
L.struct(CBaseInitializationState, 'CBaseInitializationState', {
  base: 'IGameState',
  vtable: {
    ReadOptions: 0x30,
    GetEngineName: 0x38,
    sub_40: 0x40
  }
});

class CInitializationState extends L.baseClass('IGameState', '') {
  constructor() { super(); L.zeroInit(this, CInitializationState); }
}
L.struct(CInitializationState, 'CInitializationState', {
  base: 'IGameState'
});

class CRunningState extends L.baseClass('IGameState', '') {
  constructor() { super(); L.zeroInit(this, CRunningState); }
}
L.struct(CRunningState, 'CRunningState', {
  base: 'IGameState'
});

class CShutdownState extends L.baseClass('IGameState', '') {
  constructor() { super(); L.zeroInit(this, CShutdownState); }
}
L.struct(CShutdownState, 'CShutdownState', {
  base: 'IGameState'
});

module.exports = {EGameStateType, IGameState, CBaseInitializationState, CInitializationState, CRunningState, CShutdownState};
