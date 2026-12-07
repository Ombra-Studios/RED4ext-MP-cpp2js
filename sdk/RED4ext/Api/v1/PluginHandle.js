'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/PluginHandle.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');

/** The identifier of the plugin: `using PluginHandle = HMODULE;` (any JS value that identifies the plugin). */
L.alias('v1::PluginHandle', 'HMODULE');

module.exports = {v1: {PluginHandle: 'HMODULE'}};
