'use strict';
// Translated from RED4ext.SDK include/RED4ext/Memory/Utils.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// The C++ functions are templates selected by their template arguments and constraints. A JS function has no
// template arguments, so the type arguments come first as ordinary arguments:
//   GetAllocator<T>()            -> GetAllocator(T)
//   GetAllocator(T* aInstance)   -> GetAllocator(aInstance)
//   New<T>(args...)              -> New(T, ...args)
//   New<A, T>(args...)           -> New(A, T, ...args)          (A is an allocator class)
//   New<T>(IAllocator*, args...) -> New(T, aAllocator, ...args)
//   Delete(T* aInstance)         -> Delete(aInstance)
//   Delete<A, T>(T* aInstance)   -> Delete(A, aInstance)
//   Delete(IAllocator*, T*)      -> Delete(aAllocator, aInstance)
// "Memory" is a MemoryBlock token: New accounts sizeof(T) with the allocator and then constructs a JS object.
const L = require('../../runtime/layout.js');
const {destroy} = require('../../runtime/value.js');
const {bind} = require('../../runtime/memory.js');
const {Detail} = require('../Detail/Memory.js');
const {Memory: {IAllocator}} = require('./Allocators.js');

/** concept IsNewCompatible = Detail::HasStaticAllocatorOrHook<T>; */
const IsNewCompatible = T => Detail.HasStaticAllocatorOrHook(T);
/** concept IsDeleteCompatible = Detail::HasAnyAllocatorOrHook<T> && Detail::IsSafeDestructible<T>; */
const IsDeleteCompatible = T => Detail.HasAnyAllocatorOrHook(T) && Detail.IsSafeDestructible(T);

const isAllocatorInstance = x => x instanceof IAllocator;

/**
 * GetAllocator<T>() requires IsAllocator<T>          : return T::Get();
 * GetAllocator<T>() requires HasStaticAllocatorOrHook : AllocatorHook<T>::Get() or GetAllocator<ResolveAllocatorType<T>>()
 * GetAllocator(T* aInstance) requires HasAnyAllocatorOrHook : aInstance->GetAllocator() or GetAllocator<T>()
 */
function GetAllocator(T) {
  if (typeof T === 'function') {
    if (Detail.IsAllocator(T)) return T.Get();
    if (!Detail.HasStaticAllocatorOrHook(T)) throw new TypeError('GetAllocator<' + T.name + '>: the type has no static allocator and no AllocatorHook');
    if (Detail.AllocatorHook.value(T)) return Detail.AllocatorHook.get(T).Get();
    return GetAllocator(Detail.ResolveAllocatorType(T));
  }
  const aInstance = T;
  const cls = aInstance && aInstance.constructor;
  if (!cls || !Detail.HasAnyAllocatorOrHook(cls)) throw new TypeError('GetAllocator(instance): the type has no allocator and no AllocatorHook');
  if (Detail.HasDynamicAllocator(cls)) return aInstance.GetAllocator();
  return GetAllocator(cls);
}

/** template<typename T, typename... Args> inline T* New(IAllocator* aAllocator, Args&&... aArgs) */
function NewWith(T, aAllocator, aArgs) {
  // auto instance = aAllocator->template Alloc<T>();  (sizeof(T) counts as 8 when T has no translated layout)
  const memory = L.nameOf(T) !== null ? aAllocator.Alloc(T) : aAllocator.Alloc(8).memory;
  let instance;
  if (Detail.ConstructorHook.value(T)) {
    // ConstructorHook<T>::Apply(instance) constructs in the raw memory; in JS it receives a bare object of T.
    instance = Object.create(T.prototype);
    Detail.ConstructorHook.get(T).Apply(instance);
  } else {
    instance = new T(...aArgs); // new (instance) T(std::forward<Args>(aArgs)...)
  }
  bind(instance, memory);
  if (memory && typeof memory === 'object') memory.value = instance; // the object now lives in that memory
  if (Detail.AfterConstructedHook.value(T)) Detail.AfterConstructedHook.get(T).Apply(instance);
  return instance;
}

function New(a1, a2, ...rest) {
  if (typeof a1 !== 'function') throw new TypeError('New expects a class as its first argument');
  // New<A, T>(args...) requires Detail::IsAllocator<A>
  if (Detail.IsAllocator(a1)) {
    if (typeof a2 !== 'function') throw new TypeError('New<A, T>: the second argument must be the class to construct');
    return NewWith(a2, GetAllocator(a1), rest);
  }
  // New<T>(IAllocator* aAllocator, args...)
  if (isAllocatorInstance(a2)) return NewWith(a1, a2, rest);
  // New<T>(args...) requires IsNewCompatible<T>
  if (!IsNewCompatible(a1)) throw new TypeError('New<' + a1.name + '>: the type is not new-compatible (no static allocator and no AllocatorHook)');
  return NewWith(a1, GetAllocator(a1), a2 === undefined && !rest.length ? [] : [a2, ...rest]);
}

/** template<typename T> requires Detail::IsSafeDestructible<T> inline void Delete(IAllocator* aAllocator, T* aInstance) */
function DeleteWith(aAllocator, aInstance) {
  const T = aInstance.constructor;
  if (Detail.BeforeDestructedHook.value(T)) Detail.BeforeDestructedHook.get(T).Apply(aInstance);
  destroy(aInstance);          // aInstance->~T();
  aAllocator.Free(aInstance);  // aAllocator->Free(aInstance);
}

function Delete(a1, a2) {
  if (a2 === undefined) {
    // Delete(T* aInstance) requires IsDeleteCompatible<T>
    const aInstance = a1;
    if (!aInstance || !IsDeleteCompatible(aInstance.constructor)) throw new TypeError('Delete(instance): the type is not delete-compatible (no allocator and no AllocatorHook)');
    return DeleteWith(GetAllocator(aInstance), aInstance);
  }
  // Delete<A, T>(T* aInstance) requires Detail::IsAllocator<A>
  if (typeof a1 === 'function') {
    if (!Detail.IsAllocator(a1)) throw new TypeError('Delete<A, T>: the first argument must be an allocator class');
    return DeleteWith(GetAllocator(a1), a2);
  }
  // Delete(IAllocator* aAllocator, T* aInstance)
  return DeleteWith(a1, a2);
}

module.exports = {Memory: {IsNewCompatible, IsDeleteCompatible, GetAllocator, New, Delete}};
