'use strict';
// Translated from RED4ext.SDK include/RED4ext/Map.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename K, typename T, class Compare = std::less<K>> struct Map: two parallel DynArrays kept sorted by
// key. `T*` results point into `values`: use `.value`. K, T and Compare are optional: Map.of(K, T[, Compare]) is
// Map<K, T, Compare>; without them keys are ordered by lt() / `<` (pointers by address, see value.less).
// Inside this module `Map` is the translated struct; the built-in is globalThis.Map.
const L = require('../runtime/layout.js');
const {Ptr} = require('../runtime/ref.js');
const {equals, less, destroy, typeInfo} = require('../runtime/value.js');
const {DynArray} = require('./Containers/DynArray.js');
require('./Relocation.js');

const typed = new globalThis.Map();

class Map {
  /**
   * Map(Memory::IAllocator* aAllocator = nullptr) : Map(aAllocator, aAllocator)
   * Map(Memory::IAllocator* aKeyAllocator, Memory::IAllocator* aValueAllocator)
   */
  constructor(aKeyAllocator = null, aValueAllocator) {
    if (aValueAllocator === undefined) aValueAllocator = aKeyAllocator;
    this.keys = new (DynArray.of(this.constructor.KeyType))(aKeyAllocator);       // 00  DynArray<K>
    this.values = new (DynArray.of(this.constructor.ValueType))(aValueAllocator); // 10  DynArray<T>
    this.flags = 0;                                                               // 20  int32_t
  }

  /** Map<K, T, Compare>: K and T are translated classes or C++ type spellings, Compare a function (a, b) => bool. */
  static of(K, T, Compare) {
    K = L.canon(K); T = L.canon(T);
    if (typeof Compare === 'string') Compare = undefined; // a Compare type spelled in a C++ type string: the default
    const id = [K, T, Compare].map(x => typeof x === 'function' ? x.name || 'fn' : String(x)).join(', ').replace(/, undefined$/, '');
    let bucket = typed.get(K);
    if (!bucket) typed.set(K, bucket = new globalThis.Map());
    let byT = bucket.get(T);
    if (!byT) bucket.set(T, byT = new globalThis.Map());
    if (!byT.has(Compare)) {
      const name = 'Map<' + id + '>';
      const cls = {[name]: class extends Map {}}[name];
      Object.defineProperties(cls, {KeyType: {value: K, enumerable: true}, ValueType: {value: T, enumerable: true}, Compare: {value: Compare || less, enumerable: true},
        TemplateArgs: {value: Object.freeze([K, T])}});
      byT.set(Compare, cls);
    }
    return byT.get(Compare);
  }

  /** void ForEach(std::function<void(const K&, T&)> aFunctor) const : aFunctor(key, value, valuePointer) */
  ForEach(aFunctor) {
    const size = this.GetSize();
    for (let i = 0; i !== size; ++i) aFunctor(this.keys.get(i), this.values.get(i), new Ptr(this.values.Data(), i));
  }

  /**
   * uint32_t GetCapactiy() const { return keys.capacity; }   (sic)
   * Upstream reads `keys.capacity`, a member DynArray no longer has, so this template member does not compile
   * when it is used. The capacity of `keys` is what it meant.
   */
  GetCapactiy() { return this.keys.Capacity(); }

  GetSize() { return this.keys.Size(); }

  /** T* Get(const K& aKey) */
  Get(aKey) {
    const it = this.LowerBound(aKey);
    if (it.eq(this.keys.end()) || !equals(it.value, aKey)) return null;
    const index = it.sub(this.keys.begin());
    return new Ptr(this.values.Data(), index);
  }

  /** std::pair<T*, bool> Insert(const K& aKey, const T& aValue) / (const K& aKey, T&& aValue) */
  Insert(aKey, aValue) { return this.Emplace(aKey, aValue); }

  /** std::pair<T*, bool> InsertOrAssign(const K& aKey, const T& aValue) / (const K& aKey, T&& aValue) */
  InsertOrAssign(aKey, aValue) {
    const pair = this.Emplace(aKey, aValue);
    if (!pair.second) {
      destroy(pair.first.value);
      pair.first.value = typeInfo(this.constructor.ValueType).copy(aValue);
    }
    return pair;
  }

  /** template<class... TArgs> std::pair<T*, bool> Emplace(const K& aKey, TArgs&&... aArgs) : {first, second} */
  Emplace(aKey, ...aArgs) {
    const it = this.LowerBound(aKey);
    const index = it.sub(this.keys.begin());
    if (it.ne(this.keys.end()) && equals(it.value, aKey)) return {first: new Ptr(this.values.Data(), index), second: false};
    this.keys.Emplace(this.keys.Begin().add(index), aKey);
    this.values.Emplace(this.values.Begin().add(index), ...aArgs);
    return {first: new Ptr(this.values.Data(), index), second: true};
  }

  Remove(aKey) {
    const valuePtr = this.Get(aKey);
    if (valuePtr === null) return false;
    const index = valuePtr.index; // valuePtr - values.begin()
    return this.RemoveAt(index);
  }

  RemoveAt(aIndex) {
    if (!(aIndex < this.GetSize()) || aIndex < 0) return false;
    this.keys.RemoveAt(aIndex);
    this.values.RemoveAt(aIndex);
    return true;
  }

  /** Insertion sort over both arrays. */
  Sort() {
    const compare = this.constructor.Compare || less;
    const size = this.GetSize();
    for (let i = 1; i < size; ++i) {
      const tmpKey = this.keys.get(i);     // K tmpKey = std::move(keys[i]);
      const tmpValue = this.values.get(i); // T tmpValue = std::move(values[i]);
      let currentIdx = i;
      while (currentIdx !== 0) {
        if (!compare(tmpKey, this.keys.get(currentIdx - 1))) break;
        this.keys.set(currentIdx, this.keys.get(currentIdx - 1));
        this.values.set(currentIdx, this.values.get(currentIdx - 1));
        --currentIdx;
      }
      this.keys.set(currentIdx, tmpKey);
      this.values.set(currentIdx, tmpValue);
    }
    this.flags &= ~Map.Flags.NotSorted;
  }

  Clear() {
    this.keys.Clear();
    this.values.Clear();
  }

  Reserve(aCount) {
    this.keys.Reserve(aCount);
    this.values.Reserve(aCount);
  }

  /** private: auto LowerBound(const K& aKey) const : std::lower_bound(keys.begin(), keys.end(), aKey, Compare{}) */
  LowerBound(aKey) {
    if ((this.flags & Map.Flags.NotSorted) === Map.Flags.NotSorted) this.Sort();
    const compare = this.constructor.Compare || less;
    let first = 0, count = this.keys.Size();
    while (count > 0) {
      const step = count >> 1;
      if (compare(this.keys.get(first + step), aKey)) { first += step + 1; count -= step + 1; } else count = step;
    }
    return this.keys.begin().add(first);
  }

  // ---- JS only ------------------------------------------------------------------------------------------------
  /** [key, value] pairs in key order. */
  *[Symbol.iterator]() { for (let i = 0, n = this.GetSize(); i < n; i++) yield [this.keys.get(i), this.values.get(i)]; }
}
/** enum class Flags : int32_t { NotSorted = 1 << 0 }; */
Map.Flags = L.defineEnum('Map::Flags', 'int32_t', {NotSorted: 1 << 0});
Map.KeyType = null;
Map.ValueType = null;
Map.Compare = null;
L.struct(Map, 'Map', {template: ['K', 'T', 'Compare'], fields: {
  keys: ['DynArray<K>', 0x00],
  values: ['DynArray<T>', 0x10],
  flags: ['int32_t', 0x20],
}});
// using MapVoid = Map<void*, void*>;
L.alias('MapVoid', 'Map<void*, void*>');
L.RED4EXT_ASSERT_SIZE('MapVoid', 0x28);
L.RED4EXT_ASSERT_OFFSET('MapVoid', 'keys', 0);
L.RED4EXT_ASSERT_OFFSET('MapVoid', 'values', 0x10);
L.RED4EXT_ASSERT_OFFSET('MapVoid', 'flags', 0x20);

module.exports = {Map, MapVoid: Map.of('void*', 'void*')};
