'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/Scripts.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');
require('./PluginHandle.js');

class Scripts {
  constructor() {
    /**
     * Add a script path to the redscript compilation. bool (*Add)(PluginHandle aHandle, const wchar_t* aPath)
     * The path can be a folder or a .reds file. Returns true if the path was added, false otherwise.
     */
    this.Add = null;
    /**
     * Register a type as being @neverRef, i.e. a type that shouldn't be stored behind a reference in scripts.
     * bool (*RegisterNeverRefType)(const char* aType). Returns true if the type was registered successfully.
     */
    this.RegisterNeverRefType = null;
    /**
     * Register a type as being @mixedRef, i.e. a type that can be stored behind a reference in scripts, but also
     * can be used as a value. bool (*RegisterMixedRefType)(const char* aType). Returns true if registered.
     */
    this.RegisterMixedRefType = null;
  }
}
L.struct(Scripts, 'v1::Scripts', {fields: {
  Add: 'bool (*)(PluginHandle aHandle, const wchar_t* aPath)',
  RegisterNeverRefType: 'bool (*)(const char* aType)',
  RegisterMixedRefType: 'bool (*)(const char* aType)',
}});

module.exports = {v1: {Scripts}};
