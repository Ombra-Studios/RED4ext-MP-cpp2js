'use strict';
// Translated from RED4ext.SDK include/RED4ext/Meta.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
// The header includes CName.hpp, InstanceType.hpp and Scripting/Stack.hpp but uses nothing from them.
// std::tuple<T...> is a JS array here.
const {ptrAt} = require('../runtime/ref.js');

/**
 * template<typename R, typename... T> std::tuple<T...> GetFunctionArgs(R (*)(T...))
 * C++ deduces the parameter types and returns a value-initialised tuple of them. A JS function only knows how many
 * parameters it declares, so the result is an array of that length filled with undefined.
 */
function GetFunctionArgs(fn) {
  if (typeof fn !== 'function') throw TypeError('GetFunctionArgs expects a function');
  return new Array(fn.length).fill(undefined);
}

/** Calls f(&std::get<I>(t)) for every index in `indices`, in order, and returns f. */
function ForEachImpl(t, f, indices) {
  for (const i of indices) f(ptrAt(t, i));
  return f;
}

/** constexpr F ForEach(F&& f, Tuple&& t) : f receives a pointer (Ref) to each element. */
function ForEach(f, t) {
  return ForEachImpl(t, f, Array.from({length: t.length}, (_, i) => i));
}

module.exports = {Meta: {GetFunctionArgs, ForEachImpl, ForEach}};
