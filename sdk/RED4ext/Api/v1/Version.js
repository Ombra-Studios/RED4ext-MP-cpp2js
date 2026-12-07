'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/Version.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const {RED4EXT_V1_SEMVER} = require('./SemVer.js');
const {RED4EXT_VER_MAJOR, RED4EXT_VER_MINOR, RED4EXT_VER_PATCH} = require('../../Version.js');

// RED4EXT_V1_SEMVER(RED4EXT_VER_MAJOR, RED4EXT_VER_MINOR, RED4EXT_VER_PATCH); frozen: copy it to modify it.
const RED4EXT_V1_SDK_VERSION_CURRENT = Object.freeze(RED4EXT_V1_SEMVER(RED4EXT_VER_MAJOR, RED4EXT_VER_MINOR, RED4EXT_VER_PATCH));

/**
 * Defines the legacy SDK version v0.5.0 for backward compatibility.
 * @deprecated Use RED4EXT_V1_SDK_VERSION_CURRENT. Maintained for compatibility with older loaders.
 */
const RED4EXT_V1_SDK_VERSION_1_0_0_COMPAT_0_5_0 = Object.freeze(RED4EXT_V1_SEMVER(0, 5, 0));

module.exports = {RED4EXT_V1_SDK_VERSION_CURRENT, RED4EXT_V1_SDK_VERSION_1_0_0_COMPAT_0_5_0};
