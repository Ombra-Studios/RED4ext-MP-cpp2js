'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/ApiVersion.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
// The SDK uses one API version; it is increased only for incompatible ABI changes.
const RED4EXT_API_VERSION_1 = 1;

/**
 * Compatibility macro for API version 0.
 * @deprecated Use RED4EXT_API_VERSION_1. API v0 and v1 are fully compatible; this lets a plugin report API v0 so
 * that older loaders, which do not recognise v1, still load it.
 */
const RED4EXT_API_VERSION_1_COMPAT_0 = 0;

module.exports = {RED4EXT_API_VERSION_1, RED4EXT_API_VERSION_1_COMPAT_0};
