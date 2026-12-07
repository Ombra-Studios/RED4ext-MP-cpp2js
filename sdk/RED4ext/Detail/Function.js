'use strict';
// Translated from RED4ext.SDK include/RED4ext/Detail/Function.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
// The header declares two alias templates and one concept; in JS a function type is just `function`.

/** template<typename R, typename... Args> using UnboundFunctionPtr = R (*)(Args...); */
const UnboundFunctionPtr = 'R (*)(Args...)';
/** template<typename C, typename R, typename... Args> using MemberFunctionPtr = R (C::*)(Args...); */
const MemberFunctionPtr = 'R (C::*)(Args...)';

/**
 * concept IsClosure = std::is_class_v<T> && requires(T& t, Args&&... args) { { t(args...) } -> std::convertible_to<R>; };
 * A C++ closure is an object with a call operator. In JS that is a function, or an object with a call() method.
 */
const IsClosure = t => typeof t === 'function' || (t !== null && typeof t === 'object' && typeof t.call === 'function');

module.exports = {Detail: {UnboundFunctionPtr, MemberFunctionPtr, IsClosure}};
