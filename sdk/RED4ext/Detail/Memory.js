'use strict';
// Translated from RED4ext.SDK include/RED4ext/Detail/Memory.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// The C++ header declares class templates that default to std::false_type and that user code specialises for a
// type (customisation points), plus concepts built on them. Here a customisation point is an object with
// specialize(T, impl); `X<T>::value` is X.value(T) and the members of a specialisation are X.get(T).<member>.
// Concepts are predicates over JS classes.

class CustomizationPoint {
  constructor(name, defaults) {
    this.name = name;
    this.defaults = Object.freeze(Object.assign({value: false}, defaults));
    this.specializations = new Map();
  }
  /** template<> struct X<T> : std::true_type { ...impl }; */
  specialize(T, impl) {
    this.specializations.set(T, Object.freeze(Object.assign({value: true}, impl)));
    return this;
  }
  unspecialize(T) { return this.specializations.delete(T); }
  /** The specialisation for T, or the primary template (value === false). */
  get(T) { return this.specializations.get(T) || this.defaults; }
  /** X<T>::value */
  value(T) { return this.specializations.has(T); }
}

/**
 * template<typename T> struct AddressResolverOverride : std::false_type { static uintptr_t Resolve(T aHash) { return 0; } };
 * Specialise it for 'uint32_t' with {Resolve(aHash)} to resolve address hashes yourself (see Relocation.js).
 */
const AddressResolverOverride = new CustomizationPoint('AddressResolverOverride', {Resolve: () => 0});
/** struct AllocatorHook<T> : specialise with {Get(): IAllocator} to give T an allocator. */
const AllocatorHook = new CustomizationPoint('AllocatorHook');
/** struct ConstructorHook<T> : specialise with {Apply(instance)} to construct T in place of its constructor. */
const ConstructorHook = new CustomizationPoint('ConstructorHook');
/** struct AfterConstructedHook<T> : specialise with {Apply(instance)}. */
const AfterConstructedHook = new CustomizationPoint('AfterConstructedHook');
/** struct BeforeDestructedHook<T> : specialise with {Apply(instance)}. */
const BeforeDestructedHook = new CustomizationPoint('BeforeDestructedHook');

/** concept HasAllocatorHook = AllocatorHook<T>::value; */
const HasAllocatorHook = T => AllocatorHook.value(T);

/** concept HasStaticAllocator = requires(T*) { { T::AllocatorType::Get() } -> std::convertible_to<Memory::IAllocator*>; }; */
const HasStaticAllocator = T => typeof T === 'function' && !!T.AllocatorType && typeof T.AllocatorType.Get === 'function';

const HasStaticAllocatorOrHook = T => HasStaticAllocator(T) || HasAllocatorHook(T);

/** concept HasDynamicAllocator = requires(T* t) { { t->GetAllocator() } -> std::convertible_to<Memory::IAllocator*>; }; */
const HasDynamicAllocator = T => typeof T === 'function' && !!T.prototype && typeof T.prototype.GetAllocator === 'function';

const HasAnyAllocator = T => HasDynamicAllocator(T) || HasStaticAllocator(T);
const HasAnyAllocatorOrHook = T => HasAnyAllocator(T) || HasAllocatorHook(T);

/**
 * struct StaticAllocatorTypeResolver<T> : std::false_type / (HasStaticAllocator<T>) std::true_type { using type = T::AllocatorType; }
 * Returns {value, type}.
 */
const StaticAllocatorTypeResolver = T => HasStaticAllocator(T) ? {value: true, type: T.AllocatorType} : {value: false};

/** template<typename T> using ResolveAllocatorType = typename StaticAllocatorTypeResolver<T>::type; */
function ResolveAllocatorType(T) {
  const r = StaticAllocatorTypeResolver(T);
  if (!r.value) throw TypeError((T && T.name || 'type') + ' has no static allocator (T::AllocatorType::Get())');
  return r.type;
}

/**
 * concept IsSafeDestructible = std::is_destructible_v<T> && (!std::is_polymorphic_v<T> || std::has_virtual_destructor_v<T>);
 * Every JS class can be destroyed through a base reference, so this holds for any class.
 */
const IsSafeDestructible = T => typeof T === 'function';

/** concept IsAllocator = std::is_base_of_v<Memory::IAllocator, T>; */
function IsAllocator(T) {
  const {Memory: {IAllocator}} = require('../Memory/Allocators.js'); // Memory::IAllocator is only forward-declared in this header
  return typeof T === 'function' && (T === IAllocator || T.prototype instanceof IAllocator);
}

module.exports = {Detail: {CustomizationPoint, AddressResolverOverride, AllocatorHook, ConstructorHook, AfterConstructedHook, BeforeDestructedHook,
  HasAllocatorHook, HasStaticAllocator, HasStaticAllocatorOrHook, HasDynamicAllocator, HasAnyAllocator, HasAnyAllocatorOrHook,
  StaticAllocatorTypeResolver, ResolveAllocatorType, IsSafeDestructible, IsAllocator}};
