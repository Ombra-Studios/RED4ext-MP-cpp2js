'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/ScriptGameInstance.hpp + ScriptGameInstance-inl.hpp
// (src/Scripting/Natives/ScriptGameInstance.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The constructor talks to the engine, as upstream: the first time it runs it asks the RTTI system for the native
// size of ScriptGameInstance (CRTTISystem::Get()), and with no instance given it reads the game instance of the
// engine (CGameEngine::Get()). Without an engine both throw a RelocationError, as every engine call does.
// Upstream a size mismatch shows a message box and calls std::abort(); here it throws an Error with the same text
// (`title` holds the caption).
//   implicit copy constructor -> clone()
const L = require('../../../runtime/layout.js');
require('../../Common.js');

let flag = false; // static std::once_flag flag;  (std::call_once leaves the flag unset when the callable throws)

class ScriptGameInstance {
  /** ScriptGameInstance(GameInstance* aInstance = nullptr); */
  constructor(aInstance = null) {
    this.instance = aInstance; // GameInstance*
    this.unk8 = 1;             // int8_t
    this.unk10 = 0n;           // int64_t

    if (!flag) {
      (() => {
        const rtti = CRTTISystem.Get();
        const gameInstanceType = rtti.GetClass(new CName('ScriptGameInstance'));

        const compiledSize = L.sizeOf(ScriptGameInstance); // sizeof(ScriptGameInstance)
        const nativeSize = gameInstanceType.GetSize();

        if (compiledSize !== nativeSize) {
          // MessageBox(nullptr, TEXT(...), TEXT("RED4ext.SDK"), MB_ICONWARNING | MB_OK); std::abort();
          const error = new Error('The compiled size do not match the native size of ScriptGameInstance.\nCheck the game ' +
            'executable for the native size.');
          error.title = 'RED4ext.SDK';
          throw error;
        }
      })();
      flag = true;
    }

    if (!aInstance) {
      const engine = CGameEngine.Get();
      if (engine) {
        const framework = engine.framework;
        if (framework) {
          this.instance = framework.gameInstance;
        }
      }
    }
  }
  clone() { return L.cloneOf(this); }
}
L.struct(ScriptGameInstance, 'ScriptGameInstance', {
  fields: {
    instance: 'GameInstance*',
    unk8: 'int8_t',
    unk10: 'int64_t'
  }
});
L.RED4EXT_ASSERT_SIZE(ScriptGameInstance, 0x18);

module.exports = {ScriptGameInstance};

// included by the -inl.hpp (after the declarations above)
const {CName} = require('../../CName.js'); // through RTTISystem.hpp
const {CGameEngine} = require('../../GameEngine.js');
const {CRTTISystem} = require('../../RTTISystem.js');
