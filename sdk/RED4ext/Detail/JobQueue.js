'use strict';
// Translated from RED4ext.SDK include/RED4ext/Detail/JobQueue.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The concepts ask whether a closure can be called with a given list of argument types. A C++ closure states its
// parameter types; a JS function only has a parameter count. So a JS function counts like a generic lambda
// (`auto` parameters): it satisfies every concept that has its number of parameters. To pin the types and tell
// `(uint32_t, const JobGroup&)` from `(uint32_t, uint32_t)`, give the function a `signature` property with the C++
// parameter types: fn.signature = ['uint32_t', 'const JobGroup&'].
const {Detail: {IsClosure}} = require('./Function.js');

const norm = t => String(t).replace(/\s+/g, '').replace(/^const/, '').replace(/&+$/, '').replace(/^RED4ext::/, '');
const arity = t => typeof t === 'function' ? t.length : t.call.length;
const accepts = (t, ...args) => IsClosure(t) &&
  (Array.isArray(t.signature) ? t.signature.length === args.length && t.signature.every((p, i) => norm(p) === norm(args[i])) : arity(t) === args.length);

/** concept IsJobHandlerWithNoParams = IsClosure<T, void>; */
const IsJobHandlerWithNoParams = t => accepts(t);
/** concept IsJobHandlerWithGroupParam = IsClosure<T, void, const JobGroup&>; */
const IsJobHandlerWithGroupParam = t => accepts(t, 'const JobGroup&');
/** concept IsJobHandlerWithIndexParam = IsClosure<T, void, uint32_t>; */
const IsJobHandlerWithIndexParam = t => accepts(t, 'uint32_t');
/** concept IsJobHandlerWithIndexAndGroupParams = IsClosure<T, void, uint32_t, const JobGroup&>; */
const IsJobHandlerWithIndexAndGroupParams = t => accepts(t, 'uint32_t', 'const JobGroup&');
/** concept IsJobHandlerWithRangeParams = IsClosure<T, void, uint32_t, uint32_t>; */
const IsJobHandlerWithRangeParams = t => accepts(t, 'uint32_t', 'uint32_t');
/** concept IsJobHandlerWithRangeAndGroupParams = IsClosure<T, void, uint32_t, uint32_t, const JobGroup&>; */
const IsJobHandlerWithRangeAndGroupParams = t => accepts(t, 'uint32_t', 'uint32_t', 'const JobGroup&');

/** concept IsAnyRegularJobHandler = IsJobHandlerWithGroupParam<T> || IsJobHandlerWithNoParams<T>; */
const IsAnyRegularJobHandler = t => IsJobHandlerWithGroupParam(t) || IsJobHandlerWithNoParams(t);

/**
 * concept IsAnyParallelJobHandler = IsJobHandlerWithRangeAndGroupParams<T> || IsJobHandlerWithRangeParams<T> ||
 *     IsJobHandlerWithIndexAndGroupParams<T> || IsJobHandlerWithIndexParam<T> || IsJobHandlerWithGroupParam<T> ||
 *     IsJobHandlerWithNoParams<T>;
 */
const IsAnyParallelJobHandler = t => IsJobHandlerWithRangeAndGroupParams(t) || IsJobHandlerWithRangeParams(t) ||
  IsJobHandlerWithIndexAndGroupParams(t) || IsJobHandlerWithIndexParam(t) || IsJobHandlerWithGroupParam(t) || IsJobHandlerWithNoParams(t);

/**
 * concept IsAnyParallelJobFinisher = IsJobHandlerWithIndexAndGroupParams<T> || IsJobHandlerWithIndexParam<T> ||
 *     IsJobHandlerWithGroupParam<T> || IsJobHandlerWithNoParams<T>;
 */
const IsAnyParallelJobFinisher = t => IsJobHandlerWithIndexAndGroupParams(t) || IsJobHandlerWithIndexParam(t) ||
  IsJobHandlerWithGroupParam(t) || IsJobHandlerWithNoParams(t);

module.exports = {Detail: {IsJobHandlerWithNoParams, IsJobHandlerWithGroupParam, IsJobHandlerWithIndexParam, IsJobHandlerWithIndexAndGroupParams,
  IsJobHandlerWithRangeParams, IsJobHandlerWithRangeAndGroupParams, IsAnyRegularJobHandler, IsAnyParallelJobHandler, IsAnyParallelJobFinisher}};
