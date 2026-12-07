'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/EMainReason.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');

/** The reason plugin's main function is called. */
const EMainReason = L.defineEnum('v1::EMainReason', 'uint8_t', {Load: 0, Unload: 1});

module.exports = {v1: {EMainReason}};
