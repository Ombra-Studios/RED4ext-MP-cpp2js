'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/PluginInfo.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');
const {v1: {FileVer}} = require('./FileVer.js');
const {v1: {SemVer}} = require('./SemVer.js');

class PluginInfo {
  constructor() {
    /** The SDK version. */
    this.sdk = new SemVer();
    /** The name of the plugin. const wchar_t* */
    this.name = null;
    /** The author(s) of the plugin. const wchar_t* */
    this.author = null;
    /** The version of the plugin. */
    this.version = new SemVer();
    /**
     * The supported game's version of the plugin.
     * If you are using RED4ext only as a loader, use RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT.
     */
    this.runtime = new FileVer();
  }
}
L.struct(PluginInfo, 'v1::PluginInfo', {fields: {sdk: 'SemVer', name: 'const wchar_t*', author: 'const wchar_t*', version: 'SemVer', runtime: 'FileVer'}});

module.exports = {v1: {PluginInfo}};
