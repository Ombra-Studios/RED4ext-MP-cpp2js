'use strict';
// Translated from RED4ext.SDK include/RED4ext/Common.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../runtime/layout.js');

// #define RED4EXT_HEADER_ONLY / RED4EXT_INLINE: a JS module always carries its implementation.
const RED4EXT_HEADER_ONLY = true;

/** #define RED4EXT_ASSERT_ESCAPE(...) __VA_ARGS__ */
const RED4EXT_ASSERT_ESCAPE = (...args) => args.length === 1 ? args[0] : args;

/**
 * static_assert(sizeof(cls) == size). JS has no compile time: the assert is recorded and evaluated by
 * layout.verify() (tests run it for every translated struct).
 */
const RED4EXT_ASSERT_SIZE = L.RED4EXT_ASSERT_SIZE;

/** static_assert(offsetof(cls, mbr) == offset), recorded the same way. */
const RED4EXT_ASSERT_OFFSET = L.RED4EXT_ASSERT_OFFSET;

/** Avoids compiler warnings about unused parameters; the value of the expression is the parameter. */
const RED4EXT_UNUSED_PARAMETER = param => param;

/**
 * #define RED4EXT_DECLARE_TYPE(type, name)  const type* const_##name; type* name;
 * Returns the two layout fields the macro declares.
 */
const RED4EXT_DECLARE_TYPE = (type, name) => ({['const_' + name]: 'const ' + type + '*', [name]: type + '*'});

// extern "C" __declspec(dllexport) / __fastcall : calling conventions and exports do not exist in JS.
const RED4EXT_C_EXPORT = fn => fn;
const RED4EXT_CALL = fn => fn;

/**
 * Compute the runtime address of an offset: GetModuleHandle(nullptr) + offset.
 * There is no game module image in a JS runtime, so this always throws.
 */
function RED4EXT_OFFSET_TO_ADDR(offset) {
  throw new Error('RED4EXT_OFFSET_TO_ADDR(0x' + Number(offset).toString(16) + '): a JS runtime has no game module image to add the offset to');
}

module.exports = {RED4EXT_HEADER_ONLY, RED4EXT_ASSERT_ESCAPE, RED4EXT_ASSERT_SIZE, RED4EXT_ASSERT_OFFSET, RED4EXT_UNUSED_PARAMETER, RED4EXT_DECLARE_TYPE,
  RED4EXT_C_EXPORT, RED4EXT_CALL, RED4EXT_OFFSET_TO_ADDR};
