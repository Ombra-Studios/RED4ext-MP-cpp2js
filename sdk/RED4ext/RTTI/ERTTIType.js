'use strict';
// Translated from RED4ext.SDK include/RED4ext/RTTI/ERTTIType.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../runtime/layout.js');

const ERTTIType = L.defineEnum('rtti::ERTTIType', 'uint8_t', {Name: 0, Fundamental: 1, Class: 2, Array: 3, Simple: 4, Enum: 5, StaticArray: 6, NativeArray: 7, Pointer: 8, Handle: 9, WeakHandle: 10, ResourceReference: 11, ResourceAsyncReference: 12, BitField: 13, LegacySingleChannelCurve: 14, ScriptReference: 15, FixedArray: 16});

module.exports = {rtti: {ERTTIType}};
