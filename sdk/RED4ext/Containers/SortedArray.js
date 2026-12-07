'use strict';
// Translated from RED4ext.SDK include/RED4ext/Containers/SortedArray.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename T, class Compare = std::less<T>, bool Unique = false> struct SortedArray. The entries live in a
// JS array; `T*` results (Find, Insert, begin, end) are Ptr objects into it. T, Compare and Unique are optional:
// SortedArray.of(T[, Compare[, Unique]]) is SortedArray<T, Compare, Unique>.
//   copy / move constructors -> clone() / SortedArray.movedFrom(aOther)     operator= -> assign / moveAssign
//   operator[] -> get(aIndex) / set(aIndex, aValue)                          ~SortedArray() -> destroy()
//   Insert(const SortedArray&) / InsertOrAssign(const SortedArray&) -> the same methods, told apart by the argument
// Two members do not compile upstream when they are used and are kept as they are written: see CopyFrom.
const L = require('../../runtime/layout.js');
const {Ptr} = require('../../runtime/ref.js');
const {equals, less, destroy, typeInfo} = require('../../runtime/value.js');
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('../Relocation.js');
require('./DynArray.js'); // the JS implementation of DynArray_Realloc lives there

const typed = new Map();
const EMPTY = Object.freeze([]);

class SortedArray {
  /** SortedArray(Memory::IAllocator* aAllocator = nullptr) */
  constructor(aAllocator = null) {
    // : entries(aAllocator ? *reinterpret_cast<T**>(aAllocator) : nullptr), size(0), capacity(0), flags(0)
    this.entries = aAllocator || null; // 00  T*  (the allocator while capacity is 0, as in DynArray)
    this.capacity = 0;                 // 08
    this.size = 0;                     // 0C
    this.flags = 0;                    // 10  int32_t
  }

  /** SortedArray<T, Compare, Unique> */
  static of(T, Compare, Unique = false) {
    T = L.canon(T);
    if (typeof Compare === 'string') Compare = undefined; // a Compare type spelled in a C++ type string: the default
    let byT = typed.get(T);
    if (!byT) typed.set(T, byT = new Map());
    let byC = byT.get(Compare);
    if (!byC) byT.set(Compare, byC = new Map());
    if (!byC.has(!!Unique)) {
      const name = (Unique ? 'SortedUniqueArray<' : 'SortedArray<') + (typeof T === 'function' ? T.name : String(T)) + '>';
      const cls = {[name]: class extends SortedArray {}}[name];
      Object.defineProperties(cls, {ValueType: {value: T === undefined ? null : T, enumerable: true}, Compare: {value: Compare || less, enumerable: true}, Unique: {value: !!Unique, enumerable: true},
        TemplateArgs: {value: Object.freeze([T === undefined || T === null ? 'void*' : T])}});
      byC.set(!!Unique, cls);
    }
    return byC.get(!!Unique);
  }

  /** SortedArray(const SortedArray& aOther) : SortedArray(aOther.GetAllocator()) { CopyFrom(aOther); } */
  clone() {
    const self = new this.constructor(this.GetAllocator());
    self.CopyFrom(this);
    return self;
  }

  /** SortedArray(SortedArray&& aOther) noexcept { MoveFrom(std::move(aOther)); } */
  static movedFrom(aOther) {
    const self = new this();
    self.MoveFrom(aOther);
    return self;
  }

  /** ~SortedArray() */
  destroy() {
    if (this.capacity) {
      this.Clear();
      const allocator = this.GetAllocator();
      if (allocator) allocator.Free(this.entries);
      this.entries = allocator;
      this.capacity = 0;
    }
  }

  assign(aOther) {
    if (this !== aOther) {
      this.Clear();
      this.CopyFrom(aOther);
    }
    return this;
  }

  moveAssign(aOther) {
    if (this !== aOther) {
      this.Clear();
      this.MoveFrom(aOther);
    }
    return this;
  }

  /** T& operator[](uint32_t aIndex) */
  get(aIndex) { return this.entries[aIndex]; }
  set(aIndex, aValue) { this.entries[aIndex] = aValue; }

  /**
   * std::pair<T*, bool> Insert(const T& aItem) / Insert(T&& aItem)
   * uint32_t Insert(const SortedArray& aOther) { return Merge(false, aOther); }
   */
  Insert(aItem) {
    if (aItem instanceof SortedArray) return this.Merge(false, aItem);
    return this.Emplace(aItem);
  }

  /**
   * std::pair<T*, bool> InsertOrAssign(const T& aItem) / InsertOrAssign(T&& aItem)
   * uint32_t InsertOrAssign(const SortedArray& aOther) { return Merge(true, aOther); }
   */
  InsertOrAssign(aItem) {
    if (aItem instanceof SortedArray) return this.Merge(true, aItem);
    return this.Emplace_INTERNAL(true, aItem);
  }

  /** T* Find(const T& aItem) : end() when the item is absent */
  Find(aItem) {
    const it = this.LowerBound(aItem);
    return it.eq(this.end()) || !equals(it.value, aItem) ? this.end() : it;
  }

  /** template<class... TArgs> std::pair<T*, bool> Emplace(TArgs&&... aArgs) */
  Emplace(...aArgs) { return this.Emplace_INTERNAL(false, ...aArgs); }

  Remove(aItem) {
    const it = this.Find(aItem);
    if (it.eq(this.end())) return false;
    return this.RemoveAt(it.sub(this.Begin()));
  }

  RemoveAt(aIndex) {
    if (!(aIndex < this.size) || aIndex < 0) return false;

    destroy(this.entries[aIndex]); // entries[aIndex].~T();
    this.entries[aIndex] = undefined;
    if ((aIndex + 1) !== this.size) { // If not at the end
      const entriesCount = this.size - (aIndex + 1);
      this.MoveEntries(aIndex + 1, aIndex, entriesCount);
    }
    --this.size;
    return true;
  }

  /** std::sort(&entries[0], &entries[size], Compare{}); */
  Sort() {
    if (this.size !== 0) { // an empty range sorts nothing (and without a buffer `entries` is not an array here)
      const compare = this.constructor.Compare || less;
      const sorted = this.entries.slice(0, this.size).sort((a, b) => compare(a, b) ? -1 : compare(b, a) ? 1 : 0);
      for (let i = 0; i < this.size; i++) this.entries[i] = sorted[i];
    }
    this.flags &= ~SortedArray.Flags.NotSorted;
  }

  Clear() {
    for (let i = 0; i !== this.size; ++i) { destroy(this.entries[i]); this.entries[i] = undefined; }
    this.size = 0;
  }

  /** Reallocates to CalculateGrowth(aCount) through the engine's DynArray_Realloc (upstream does it unconditionally). */
  Reserve(aCount) {
    const alignment = 8;
    const newCapacity = this.CalculateGrowth(aCount);
    const func = UniversalRelocFunc(AddressHashes.DynArray_Realloc);
    func(this, newCapacity, typeInfo(this.constructor.ValueType).size, alignment, null);
  }

  /** capacity == 0: the `entries` slot itself; otherwise the pointer stored at &entries[capacity]. */
  GetAllocator() {
    if (this.capacity === 0) return this.entries;
    return this.entries.allocator || null;
  }

  // #pragma region Iterator  (T* pointers)
  Begin() { return new Ptr(this.capacity ? this.entries : EMPTY, 0); }
  begin() { return this.Begin(); }
  End() { return new Ptr(this.capacity ? this.entries : EMPTY, this.size); }
  end() { return this.End(); }
  // #pragma endregion

  // ---- private in C++ -------------------------------------------------------------------------------------------
  /** template<class... TArgs> std::pair<T*, bool> Emplace_INTERNAL(bool insertOrAssign, TArgs&&... aArgs) */
  Emplace_INTERNAL(insertOrAssign, ...aArgs) {
    const newSize = this.size + 1;
    if (newSize > this.capacity) this.Reserve(newSize);

    const tmp = typeInfo(this.constructor.ValueType).construct(...aArgs); // T tmp(std::forward<TArgs>(aArgs)...);
    const it = this.LowerBound(tmp);
    if (it.ne(this.end())) {
      if (this.constructor.Unique && equals(it.value, tmp)) {
        if (insertOrAssign) { destroy(it.value); it.value = tmp; } // *it = std::move(tmp);
        return {first: it, second: false};
      }
      const entriesCount = this.end().sub(it);
      this.MoveEntries(it.index, it.index + 1, entriesCount);
    }
    it.value = tmp; // *it = std::move(tmp);
    this.size = newSize;
    return {first: it, second: true};
  }

  /** uint32_t Merge(bool insertOrAssign, const SortedArray& aOther) */
  Merge(insertOrAssign, aOther) {
    const insertions = []; // std::vector<std::pair<size_t, const T&>>
    for (let i = 0; i < aOther.size; i++) {
      const item = aOther.entries[i];
      const it = this.LowerBound(item);
      if (this.constructor.Unique && it.ne(this.end()) && equals(it.value, item)) {
        if (insertOrAssign) { destroy(it.value); it.value = typeInfo(this.constructor.ValueType).copy(item); } // *it = item;
        continue;
      }
      insertions.push({first: it.sub(this.begin()), second: item});
    }
    let diff = insertions.length;
    if (diff === 0) return 0;

    const newSize = this.size + diff;
    if (newSize > this.capacity) this.Reserve(newSize);
    let upperBound = this.size; // end()
    while (--diff >= 0) {
      const lowerBound = insertions[diff].first;
      const finalPostition = lowerBound + diff;
      const movableSpan = upperBound - lowerBound;
      if (movableSpan > 0) this.MoveEntries(lowerBound, finalPostition + 1, movableSpan);
      this.entries[finalPostition] = typeInfo(this.constructor.ValueType).copy(insertions[diff].second); // *finalPostition = insertions[diff].second;
      upperBound = lowerBound;
    }
    this.size = newSize;
    return insertions.length;
  }

  /** T* LowerBound(const T& aItem) : std::lower_bound(begin(), end(), aItem, Compare{}) */
  LowerBound(aItem) {
    if ((this.flags & SortedArray.Flags.NotSorted) === SortedArray.Flags.NotSorted) this.Sort();
    const compare = this.constructor.Compare || less;
    let first = 0, count = this.size;
    while (count > 0) {
      const step = count >> 1;
      if (compare(this.entries[first + step], aItem)) { first += step + 1; count -= step + 1; } else count = step;
    }
    return this.begin().add(first);
  }

  /** void MoveEntries(T* aSrc, T* aDst, uint32_t aCount) : positions are indices into `entries` */
  MoveEntries(aSrc, aDst, aCount) {
    if (aCount === 0 || aSrc === aDst) return;
    const e = this.entries;
    if (aSrc < aDst) {
      for (; aCount !== 0; --aCount) { e[aDst + aCount - 1] = e[aSrc + aCount - 1]; e[aSrc + aCount - 1] = undefined; }
    } else {
      for (let i = 0; i !== aCount; ++i) { e[aDst + i] = e[aSrc + i]; e[aSrc + i] = undefined; }
    }
  }

  CalculateGrowth(aNewSize) {
    const geometric = (this.capacity + Math.floor(this.capacity / 2)) >>> 0;
    if (geometric < aNewSize) return aNewSize;
    return geometric;
  }

  /**
   * void CopyFrom(const SortedArray& aOther) { for (...) PushBack(aOther[i]); }
   * SortedArray declares no PushBack: upstream this member (and so the copy constructor and copy assignment) does
   * not compile once it is used. It is kept as written and fails here in the same place.
   */
  CopyFrom(aOther) {
    for (let i = 0; i !== aOther.size; ++i) {
      if (typeof this.PushBack !== 'function') throw new TypeError('SortedArray::CopyFrom calls PushBack, which SortedArray does not declare (copying a non-empty SortedArray does not compile upstream)');
      this.PushBack(aOther.get(i));
    }
  }

  MoveFrom(aOther) {
    this.entries = aOther.entries;
    this.capacity = aOther.capacity;
    this.size = aOther.size;
    this.flags = aOther.flags;
    if (aOther.capacity) {
      aOther.entries = aOther.entries.allocator || null; // *reinterpret_cast<T**>(aOther.GetAllocator())
      aOther.capacity = 0;
      aOther.size = 0;
      aOther.flags = 0;
    }
  }

  // ---- JS only ------------------------------------------------------------------------------------------------
  *[Symbol.iterator]() { for (let i = 0; i < this.size; i++) yield this.entries[i]; }
  toArray() { return this.capacity ? Array.from(this.entries.subarray ? this.entries.subarray(0, this.size) : this.entries.slice(0, this.size)) : []; }
}
/** enum class Flags : int32_t { NotSorted = 1 << 0 }; */
SortedArray.Flags = L.defineEnum('SortedArray::Flags', 'int32_t', {NotSorted: 1 << 0});
SortedArray.ValueType = null;
SortedArray.Compare = null;
SortedArray.Unique = false;
L.struct(SortedArray, 'SortedArray', {template: ['T', 'Compare', 'Unique'], fields: {
  entries: ['T*', 0x00],
  capacity: ['uint32_t', 0x08],
  size: ['uint32_t', 0x0C],
  flags: ['int32_t', 0x10],
}});
L.RED4EXT_ASSERT_SIZE('SortedArray<void*>', 0x18);
L.RED4EXT_ASSERT_OFFSET('SortedArray<void*>', 'capacity', 0x8);
L.RED4EXT_ASSERT_OFFSET('SortedArray<void*>', 'size', 0xC);
L.RED4EXT_ASSERT_OFFSET('SortedArray<void*>', 'flags', 0x10);

/** template<typename T, class Compare = std::less<T>> using SortedUniqueArray = SortedArray<T, Compare, true>; */
const SortedUniqueArray = SortedArray.of(undefined, undefined, true);
SortedUniqueArray.of = (T, Compare) => SortedArray.of(T, Compare, true);
L.alias('SortedUniqueArray', 'SortedArray<T, Compare, true>', '', ['T', 'Compare']);

module.exports = {SortedArray, SortedUniqueArray};
