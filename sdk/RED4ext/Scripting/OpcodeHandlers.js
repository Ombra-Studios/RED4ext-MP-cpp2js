'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/OpcodeHandlers.hpp + OpcodeHandlers-inl.hpp
// (src/Scripting/OpcodeHandlers.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The handlers live in a table inside the game executable: both functions need the engine.
const L = require('../../runtime/layout.js');

class OpcodeHandlers {
  /** static Handler_t Get(uint8_t aOpcode); */
  static Get(aOpcode) {
    const opcodes = new UniversalRelocPtr(AddressHashes.OpcodeHandlers); // UniversalRelocPtr<Handler_t>
    return opcodes.GetAddr()[aOpcode];
  }

  /** static void Run(uint8_t aOpcode, RED4ext::IScriptable*, RED4ext::CStackFrame*, void*, void*); */
  static Run(aOpcode, aScriptable, aFrame, aReturn, a4) {
    OpcodeHandlers.Get(aOpcode)(aScriptable, aFrame, aReturn, a4);
  }
}
// using Handler_t = void (*)(RED4ext::IScriptable*, RED4ext::CStackFrame*, void*, void*);
L.alias('OpcodeHandlers::Handler_t', 'void (*)(IScriptable*, CStackFrame*, void*, void*)');
L.struct(OpcodeHandlers, 'OpcodeHandlers', {});

module.exports = {OpcodeHandlers};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('../CName.js');
require('../InstanceType.js');
require('./Stack.js');

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocPtr} = require('../Relocation.js');
