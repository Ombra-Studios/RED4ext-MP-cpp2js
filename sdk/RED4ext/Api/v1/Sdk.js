'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/Sdk.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');
require('./GameStates.js');
require('./Hooking.js');
require('./Logger.js');
require('./Scripts.js');
require('./SemVer.js');

class Sdk {
  constructor() {
    /**
     * The game's version. SemVer*
     * This is the product version of the executable, NOT the file version: several releases (Patch 1.5, 1.5
     * Hotfix 1, 1.5 Hotfix 2, ...) share one product version, i.e. 1.5.0.
     */
    this.runtime = null;
    this.logger = null;     // Logger*
    this.hooking = null;    // Hooking*
    this.gameStates = null; // GameStates*
    this.scripts = null;    // Scripts*
  }
}
L.struct(Sdk, 'v1::Sdk', {fields: {runtime: 'SemVer*', logger: 'Logger*', hooking: 'Hooking*', gameStates: 'GameStates*', scripts: 'Scripts*'}});

module.exports = {v1: {Sdk}};
