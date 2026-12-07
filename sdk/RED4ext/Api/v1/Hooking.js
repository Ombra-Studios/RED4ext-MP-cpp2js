'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/Hooking.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');
require('./PluginHandle.js');

class Hooking {
  constructor() {
    /**
     * Attach a hook. bool (*Attach)(PluginHandle aHandle, void* aTarget, void* aDetour, void** aOriginal)
     * aTarget is the address of the function that will be hooked, aDetour the callback, aOriginal receives the
     * trampoline used to call the original function (can be null). Returns true if the hook is attached.
     */
    this.Attach = null;
    /**
     * Detach all hooks at target. bool (*Detach)(PluginHandle aHandle, void* aTarget)
     * Returns true if all hooks were detached.
     */
    this.Detach = null;
  }
}
L.struct(Hooking, 'v1::Hooking', {fields: {
  Attach: 'bool (*)(PluginHandle aHandle, void* aTarget, void* aDetour, void** aOriginal)',
  Detach: 'bool (*)(PluginHandle aHandle, void* aTarget)',
}});

module.exports = {v1: {Hooking}};
