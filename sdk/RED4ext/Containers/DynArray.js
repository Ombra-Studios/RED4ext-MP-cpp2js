'use strict';
// Translated from RED4ext.SDK include/RED4ext/Containers/DynArray.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename T> struct DynArray. The entries live in a JS array instead of raw memory:
//   - m_entries is that array while m_capacity > 0. While m_capacity is 0 the slot holds the allocator, as
//     upstream (there it is the allocator's vtable pointer); with a buffer, upstream keeps the allocator right
//     after the last entry, here it is the `allocator` property of the array.
//   - Elements are copied with clone(), compared with eq() and destroyed with destroy() when they have these
//     methods (see sdk/runtime/value.js); a moved-from slot is left undefined.
//   - T is optional: `DynArray.of(T)` is DynArray<T> for a translated class or a C++ type spelling. A plain
//     `new DynArray()` stores what it is given, counts sizeof(T) as 8 and default-constructs undefined.
//   - DynArray<T> of an integer type up to 32 bits, float or double keeps its entries in the matching typed array
//     (Uint8Array for uint8_t, ...): values are stored as C++ stores them, and Data() can be reinterpreted as
//     bytes (sdk/runtime/bytes.js), as the SDK does with DynArray<uint8_t> buffers.
// Overloads that JS cannot tell apart by argument type have their own names:
//   DynArray(SizeType, IAllocator*)              -> DynArray.withSize(aSize, aAllocator)
//   DynArray(list / first,last / range, alloc)   -> DynArray.from(aRangeOrFirst[, aLast], aAllocator)
//   DynArray(const DynArray&) / DynArray(DynArray&&) -> clone() / DynArray.movedFrom(aOther)
//   operator=(const DynArray&) / operator=(DynArray&&) -> assign(aOther) / moveAssign(aOther)
//   operator[]                                    -> get(aIndex) / set(aIndex, aValue)
//   Assign(SizeType, ConstReference)              -> AssignCount(aSize, aValue)
//   Insert(pos, first,last / range / list)        -> InsertRange(aPos, aRangeOrFirst[, aLast])
//   Insert(pos, SizeType, ConstReference)         -> InsertCount(aPos, aCount, aValue)
//   ~DynArray()                                   -> destroy()
const L = require('../../runtime/layout.js');
const engine = require('../../runtime/engine.js');
const {bind} = require('../../runtime/memory.js');
const {Ptr} = require('../../runtime/ref.js');
const {equals, destroy, typeInfo} = require('../../runtime/value.js');
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {Detail: {ArrayIterator}, $js: {ReverseIterator}} = require('../Detail/Containers/ArrayIterator.js');
const {UniversalRelocFunc} = require('../Relocation.js');
require('../Memory/Allocators.js');

const typed = new Map();
const TRIVIAL = /^(?:bool|char|signed char|unsigned char|short|unsigned short|int|unsigned int|unsigned|long|unsigned long|long long|unsigned long long|float|double|u?int(?:8|16|32|64)_t|size_t|uintptr_t|.*\*)$/;

// A range argument: [values, reversed] for two iterators into one array, a snapshot for any iterable, or null for
// a single-pass iterator (std::input_iterator), which the caller appends element by element.
function rangeValues(aFirst, aLast) {
  if (aLast !== undefined) {
    const a = aFirst instanceof ArrayIterator ? aFirst.Base() : aFirst, b = aLast instanceof ArrayIterator ? aLast.Base() : aLast;
    if (!(a instanceof Ptr) || !(b instanceof Ptr) || a.array !== b.array) throw new TypeError('DynArray: an iterator range needs two iterators into the same array');
    const distance = b.index - a.index;
    const values = [];
    for (let i = Math.min(a.index, b.index); i < Math.max(a.index, b.index); i++) values.push(a.array[i]);
    return {values, distance};
  }
  if (aFirst instanceof DynArray) return {values: aFirst.toArray(), distance: aFirst.Size()};
  if (aFirst !== null && typeof aFirst === 'object' && typeof aFirst.next === 'function') return null;
  const values = Array.from(aFirst);
  return {values, distance: values.length};
}

class DynArray {
  /** DynArray(Memory::IAllocator* aAllocator = nullptr) */
  constructor(aAllocator = null) {
    // : m_entries(aAllocator ? *std::bit_cast<Pointer*>(aAllocator) : nullptr), m_size(0), m_capacity(0)
    this.m_entries = aAllocator || null; // 00  T*
    this.m_capacity = 0;                 // 08  uint32_t
    this.m_size = 0;                     // 0C  uint32_t
  }

  /** DynArray<T> for a translated class or a C++ type spelling. */
  static of(T) {
    if (T === null || T === undefined) return DynArray;
    T = L.canon(T);
    if (!typed.has(T)) {
      const name = 'DynArray<' + (typeof T === 'function' ? T.name : T) + '>';
      const cls = {[name]: class extends DynArray {}}[name];
      Object.defineProperty(cls, 'ValueType', {value: T, enumerable: true});
      Object.defineProperty(cls, 'TemplateArgs', {value: Object.freeze([T])});
      typed.set(T, cls);
    }
    return typed.get(T);
  }

  /** DynArray(SizeType aSize, Memory::IAllocator* aAllocator = nullptr) */
  static withSize(aSize, aAllocator = null) {
    const self = new this(aAllocator);
    self.Resize(aSize);
    return self;
  }

  /**
   * DynArray(std::initializer_list<ValueType> aList, IAllocator*), DynArray(InputIt aFirst, InputIt aLast, IAllocator*),
   * DynArray(TRange&& aRange, IAllocator*)
   */
  static from(aRangeOrFirst, aLast, aAllocator) {
    const twoIterators = aLast instanceof ArrayIterator || aLast instanceof Ptr;
    const self = new this((twoIterators ? aAllocator : aLast) || null);
    if (twoIterators) self.Assign(aRangeOrFirst, aLast); else self.Assign(aRangeOrFirst);
    return self;
  }

  /** DynArray(const DynArray& aOther) : DynArray(aOther.GetAllocator()) { Assign(aOther.Begin(), aOther.End()); } */
  clone() {
    const self = new this.constructor(this.GetAllocator());
    self.Assign(this.Begin(), this.End());
    return self;
  }

  /** DynArray(DynArray&& aOther) noexcept */
  static movedFrom(aOther) {
    const self = new this();
    self.m_entries = aOther.m_entries;
    self.m_size = aOther.m_size;
    self.m_capacity = aOther.m_capacity;
    aOther.m_entries = aOther.GetAllocator(); // *std::bit_cast<Pointer*>(aOther.GetAllocator())
    aOther.m_capacity = 0;
    aOther.m_size = 0;
    return self;
  }

  /** ~DynArray() noexcept */
  destroy() {
    if (this.m_capacity) {
      this.Clear();
      const allocator = this.GetAllocator();
      if (allocator) allocator.Free(this.m_entries);
      this.m_entries = allocator;
      this.m_capacity = 0;
    }
  }

  /** DynArray& operator=(const DynArray& aOther) */
  assign(aOther) {
    if (this !== aOther) this.Assign(aOther.Begin(), aOther.End());
    return this;
  }

  /** DynArray& operator=(DynArray&& aOther) noexcept */
  moveAssign(aOther) {
    this.Clear();
    [this.m_entries, aOther.m_entries] = [aOther.m_entries, this.m_entries];
    [this.m_size, aOther.m_size] = [aOther.m_size, this.m_size];
    [this.m_capacity, aOther.m_capacity] = [aOther.m_capacity, this.m_capacity];
    return this;
  }

  /** Reference operator[](SizeType aIndex) noexcept  (assert(aIndex < m_size) only in debug builds) */
  get(aIndex) { return this.m_entries[aIndex]; }
  set(aIndex, aValue) { this.m_entries[aIndex] = aValue; }

  /**
   * template<std::input_iterator InputIt> void Assign(InputIt aFirst, InputIt aLast)   : appends (std::back_inserter)
   * template<std::bidirectional_iterator InputIt> void Assign(InputIt aFirst, InputIt aLast)
   * template<std::ranges::range TRange> void Assign(TRange&& aRange)
   * void Assign(std::initializer_list<ValueType> aList)
   */
  Assign(aFirst, aLast) {
    const range = rangeValues(aFirst, aLast);
    if (range === null) {
      // std::copy(aFirst, aLast, std::back_inserter(*this));
      for (let step = aFirst.next(); !step.done; step = aFirst.next()) this.push_back(step.value);
      return;
    }
    if (range.distance === 0) {
      this.Clear();
      return;
    }
    const newSize = Math.abs(range.distance);
    if (newSize > this.MaxSize()) throw new RangeError('DynArray::Assign: Iterator range cannot exceed MaxSize');
    this.Resize(newSize);
    // std::copy(aFirst, aLast, m_entries) or std::reverse_copy(aLast, aFirst, m_entries): copy assignment per element
    const info = typeInfo(this.constructor.ValueType);
    for (let i = 0; i < newSize; i++) {
      destroy(this.m_entries[i]);
      this.m_entries[i] = info.copy(range.values[range.distance > 0 ? i : newSize - 1 - i]);
    }
  }

  /** void Assign(SizeType aSize, ConstReference aValue) */
  AssignCount(aSize, aValue) {
    this.Resize(aSize);
    const info = typeInfo(this.constructor.ValueType);
    for (let i = 0; i < this.m_size; i++) { destroy(this.m_entries[i]); this.m_entries[i] = info.copy(aValue); } // std::fill
  }

  /** [[nodiscard]] Reference At(SizeType aIndex) */
  At(aIndex) {
    if (!(aIndex < this.m_size) || aIndex < 0) throw new RangeError('DynArray::At: Position out of range');
    return this.m_entries[aIndex];
  }

  /** [[nodiscard]] Iterator Find(ConstReference aValue) */
  Find(aValue) {
    for (let i = 0; i < this.m_size; i++) if (equals(this.m_entries[i], aValue)) return this.Begin().add(i);
    return this.End();
  }

  Contains(aValue) { return this.Find(aValue).ne(this.End()); }

  /** void PushBack(ConstReference aItem) / void PushBack(ValueType&& aItem) */
  PushBack(aItem) { this.EmplaceBack(aItem); }

  /** template<class... TArgs> Iterator EmplaceBack(TArgs&&... aArgs) */
  EmplaceBack(...aArgs) { return this.Emplace(this.End(), ...aArgs); }

  /** template<class... TArgs> Iterator Emplace(ConstIterator aPos, TArgs&&... aArgs) */
  Emplace(aPos, ...aArgs) {
    const posIdx = aPos.sub(this.Begin());
    const newSize = this.m_size + 1;
    this.Reserve(newSize);

    const tailSize = this.m_size - posIdx;
    if (tailSize > 0) {
      this.ShiftEntries(posIdx, posIdx + 1, tailSize);
      destroy(this.m_entries[posIdx]); // the moved-from element left in the slot
    }
    this.m_entries[posIdx] = typeInfo(this.constructor.ValueType).construct(...aArgs); // new (&m_entries[posIdx]) ValueType(...)
    this.m_size = newSize;
    return this.Begin().add(posIdx);
  }

  /** Iterator Insert(ConstIterator aPos, ConstReference aValue) */
  Insert(aPos, aValue) { return this.Emplace(aPos, aValue); }

  /**
   * template<std::bidirectional_iterator InputIt> Iterator Insert(ConstIterator aPos, InputIt aFirst, InputIt aLast)
   * template<std::ranges::range TRange> Iterator Insert(ConstIterator aPos, TRange&& aRange)
   * Iterator Insert(ConstIterator aPos, std::initializer_list<ValueType> aList)
   */
  InsertRange(aPos, aFirst, aLast) {
    const range = rangeValues(aFirst, aLast);
    if (range === null) throw new TypeError('DynArray::Insert needs a bidirectional range (an array, a DynArray or two iterators)');
    const distance = range.distance;
    // Upstream calls std::reverse_copy(aFirst, aLast, insertPos) for a reversed range, which never terminates.
    if (distance < 0) throw new RangeError('DynArray::Insert: a reversed iterator range is undefined behaviour upstream');
    const insertSize = Math.abs(distance);
    const insertIdx = aPos.sub(this.Begin());
    const newSize = this.m_size + insertSize;
    this.Reserve(newSize);

    const tailSize = this.m_size - insertIdx;
    if (tailSize > 0) this.ShiftEntries(insertIdx, insertIdx + insertSize, tailSize);
    // copy_n over the moved-from slots, uninitialized_copy into the fresh ones: both store a copy
    const info = typeInfo(this.constructor.ValueType);
    for (let i = 0; i < insertSize; i++) {
      destroy(this.m_entries[insertIdx + i]);
      this.m_entries[insertIdx + i] = info.copy(range.values[i]);
    }
    this.m_size = newSize;
    return this.Begin().add(insertIdx);
  }

  /** Iterator Insert(ConstIterator aPos, SizeType aCount, ConstReference aValue) */
  InsertCount(aPos, aCount, aValue) {
    const insertIdx = aPos.sub(this.Begin());
    const newSize = this.m_size + aCount;
    this.Reserve(newSize);

    const tailSize = this.m_size - insertIdx;
    if (tailSize > 0) this.ShiftEntries(insertIdx, insertIdx + aCount, tailSize);
    const info = typeInfo(this.constructor.ValueType);
    for (let i = 0; i < aCount; i++) { // std::fill_n + std::uninitialized_fill
      destroy(this.m_entries[insertIdx + i]);
      this.m_entries[insertIdx + i] = info.copy(aValue);
    }
    this.m_size = newSize;
    return this.Begin().add(insertIdx);
  }

  Resize(aNewSize) {
    if (aNewSize === this.m_size) return;
    if (aNewSize < this.m_size) {
      for (let i = aNewSize; i < this.m_size; i++) { destroy(this.m_entries[i]); this.m_entries[i] = undefined; } // std::destroy
    } else {
      this.Reserve(aNewSize);
      const info = typeInfo(this.constructor.ValueType);
      for (let i = this.m_size; i < aNewSize; i++) this.m_entries[i] = info.construct(); // std::uninitialized_default_construct
    }
    this.m_size = aNewSize;
  }

  /** Iterator Erase(Iterator aPos) / Iterator Erase(Iterator aFirst, Iterator aLast) */
  Erase(aFirst, aLast) {
    if (aLast === undefined) {
      const pos = aFirst.sub(this.Begin());
      const tailSize = this.m_size - pos - 1;
      if (tailSize > 0) this.ShiftEntries(pos + 1, pos, tailSize);
      else { destroy(this.m_entries[pos]); this.m_entries[pos] = undefined; }
      --this.m_size;
      return tailSize === 0 ? this.End() : this.Begin().add(pos);
    }
    if (aFirst.eq(aLast)) return aFirst;
    const first = Math.min(aFirst.sub(this.Begin()), aLast.sub(this.Begin()));
    const last = Math.max(aFirst.sub(this.Begin()), aLast.sub(this.Begin()));
    const rangeSize = last - first;
    const tailSize = this.m_size - last;
    if (tailSize > 0) this.ShiftEntries(last, first, tailSize);
    if (rangeSize > tailSize) {
      for (let i = first + tailSize; i < last; i++) { destroy(this.m_entries[i]); this.m_entries[i] = undefined; } // std::destroy(first + tailSize, last)
    }
    this.m_size -= rangeSize;
    return tailSize === 0 ? this.End() : this.Begin().add(first);
  }

  Remove(aItem) {
    const it = this.Find(aItem);
    if (it.eq(this.End())) return false;
    this.Erase(it);
    return true;
  }

  RemoveAt(aIndex) {
    if (!(aIndex < this.m_size) || aIndex < 0) return false;
    this.Erase(this.Begin().add(aIndex));
    return true;
  }

  Clear() {
    for (let i = 0; i < this.m_size; i++) { destroy(this.m_entries[i]); this.m_entries[i] = undefined; } // std::destroy(Begin(), End())
    this.m_size = 0;
  }

  Reserve(aCapacity) {
    if (aCapacity > this.MaxSize()) throw new RangeError('DynArray::Reserve: Capacity cannot exceed MaxSize');
    if (this.m_capacity >= aCapacity) return;
    const newCapacity = this.CalculateGrowth(aCapacity);
    this.SetCapacity(newCapacity);
  }

  ShrinkToFit() {
    if (this.m_capacity > this.m_size) this.SetCapacity(this.m_size);
  }

  /**
   * [[nodiscard]] Memory::IAllocator* GetAllocator() const
   * m_capacity == 0: the m_entries slot itself; otherwise the pointer stored after the buffer.
   */
  GetAllocator() {
    if (this.m_capacity === 0) return this.m_entries;
    return this.m_entries.allocator || null;
  }

  Front() { return this.m_entries[0]; }
  Back() { return this.m_entries[this.m_size - 1]; }

  Begin() { return new ArrayIterator(this.m_capacity ? this.m_entries : EMPTY, 0); }
  End() { return new ArrayIterator(this.m_capacity ? this.m_entries : EMPTY, this.m_size); }
  RBegin() { return new ReverseIterator(this.End()); }
  REnd() { return new ReverseIterator(this.Begin()); }

  IsEmpty() { return this.m_size === 0; }
  /** [[nodiscard]] Pointer Data() noexcept : the entries array (null while there is no buffer) */
  Data() { return this.m_capacity ? this.m_entries : null; }
  Capacity() { return this.m_capacity; }

  /** (std::min)(max(SizeType), static_cast<SizeType>(max(uint32_t) / sizeof(ValueType))) */
  MaxSize() { return Math.min(0xFFFFFFFF, Math.floor(0xFFFFFFFF / typeInfo(this.constructor.ValueType).size)); }
  Size() { return this.m_size; }

  // #pragma region STL
  size() { return this.Size(); }
  begin() { return this.Begin(); }
  end() { return this.End(); }
  push_back(aItem) { this.EmplaceBack(aItem); }

  // ---- private in C++ (positions are indices into m_entries here) ----------------------------------------------
  IsInRange(aPos) { const i = aPos.sub(this.Begin()); return 0 <= i && i <= this.m_size; }
  Includes(aFirst, aLast) {
    const a = aFirst.sub(this.Begin()), b = aLast.sub(this.Begin());
    return 0 <= Math.min(a, b) && Math.max(a, b) <= this.m_size;
  }

  /** void ShiftEntries(InputIt aSrc, InputIt aDst, SizeType aCount) noexcept */
  ShiftEntries(aSrc, aDst, aCount) {
    if (aCount === 0 || aSrc === aDst) return;
    const e = this.m_entries;
    const moveAssign = (dst, src) => { destroy(e[dst]); e[dst] = e[src]; e[src] = undefined; };
    if (aSrc > aDst) {
      for (let i = 0; i < aCount; i++) moveAssign(aDst + i, aSrc + i); // std::move(aSrc, aSrc + aCount, aDst)
    } else {
      const end = aSrc + aCount;
      const shift = aDst - aSrc;
      const constructCount = Math.min(shift, aCount);
      // std::uninitialized_move(end - constructCount, end, end - constructCount + shift)
      for (let i = 0; i < constructCount; i++) { e[end - constructCount + shift + i] = e[end - constructCount + i]; e[end - constructCount + i] = undefined; }
      // std::move_backward(aSrc, end - constructCount, end - constructCount + shift)
      for (let i = end - constructCount - 1; i >= aSrc; i--) moveAssign(i + shift, i);
    }
  }

  /** static void MoveEntries(Pointer aDstBuffer, Pointer aSrcBuffer, uint32_t aSrcSizeInBytes, DynArray* aSrcArray) */
  static MoveEntries(aDstBuffer, aSrcBuffer, aSrcSizeInBytes, aSrcArray) {
    if (aSrcSizeInBytes === 0) return;
    // std::uninitialized_move + std::destroy over [aSrcBuffer, aSrcBuffer + aSrcArray->Size())
    for (let i = 0; i < aSrcArray.Size(); i++) { aDstBuffer[i] = aSrcBuffer[i]; aSrcBuffer[i] = undefined; }
  }

  CalculateGrowth(aNewSize) {
    const geometric = (this.m_capacity + Math.floor(this.m_capacity / 2)) >>> 0;
    return Math.max(aNewSize, geometric);
  }

  SetCapacity(aNewCapacity) {
    if (aNewCapacity < this.m_size) return;
    const T = this.constructor.ValueType;
    const info = typeInfo(T);
    const alignment = info.align;
    const func = UniversalRelocFunc(AddressHashes.DynArray_Realloc);
    // std::is_trivially_move_constructible_v<ValueType> && std::is_trivially_destructible_v<ValueType>
    const isTrivialRealloc = typeof T === 'string' && TRIVIAL.test(T);
    func(this, aNewCapacity, info.size, alignment >= 8 ? alignment : 8, isTrivialRealloc ? null : DynArray.MoveEntries);
  }

  // ---- JS only ------------------------------------------------------------------------------------------------
  *[Symbol.iterator]() { for (let i = 0; i < this.m_size; i++) yield this.m_entries[i]; }
  toArray() { return this.m_capacity ? Array.from(this.m_entries.subarray ? this.m_entries.subarray(0, this.m_size) : this.m_entries.slice(0, this.m_size)) : []; }
}
const EMPTY = Object.freeze([]);
DynArray.ValueType = null;
L.struct(DynArray, 'DynArray', {template: ['T'], fields: {
  m_entries: ['T*', 0x00],
  m_capacity: ['uint32_t', 0x08],
  m_size: ['uint32_t', 0x0C],
}});
L.RED4EXT_ASSERT_SIZE('DynArray<void*>', 0x10);

// JS-local stand-in for the engine function behind DynArray_Realloc:
//   void (*)(DynArray* aThis, uint32_t aCapacity, uint32_t aElementSize, uint32_t aAlignment, void (*aMoveFunc)(...))
// It replaces the buffer with one of aCapacity entries: the bytes (capacity * element size, plus the allocator
// pointer kept after the buffer) are accounted with the array's allocator when it has one, the entries are moved
// with aMoveFunc (or copied, the trivial case) and the old buffer is freed.
// The engine function works on the layout {T* entries; uint32_t capacity; uint32_t size;}, which DynArray and
// SortedArray share; the two name those members differently, hence the two sets of names.
const TYPED_ENTRIES = {'uint8_t': Uint8Array, 'unsigned char': Uint8Array, 'std::byte': Uint8Array, 'int8_t': Int8Array, 'char': Int8Array, 'signed char': Int8Array,
  'uint16_t': Uint16Array, 'int16_t': Int16Array, 'uint32_t': Uint32Array, 'int32_t': Int32Array, 'float': Float32Array, 'double': Float64Array};
engine.implement(AddressHashes.DynArray_Realloc, (aThis, aCapacity, aElementSize, aAlignment, aMoveFunc) => {
  const [ENTRIES, CAPACITY, SIZE] = 'm_entries' in aThis ? ['m_entries', 'm_capacity', 'm_size'] : ['entries', 'capacity', 'size'];
  const allocator = aThis.GetAllocator();
  const oldEntries = aThis[CAPACITY] ? aThis[ENTRIES] : null;
  let newEntries = null;
  if (aCapacity) {
    const T = aThis.constructor.ValueType;
    const Typed = typeof T === 'string' && Object.prototype.hasOwnProperty.call(TYPED_ENTRIES, T) ? TYPED_ENTRIES[T] : null;
    newEntries = Typed ? new Typed(aCapacity) : new Array(aCapacity).fill(undefined);
    Object.defineProperty(newEntries, 'allocator', {value: allocator, writable: true});
    if (allocator) bind(newEntries, allocator.AllocAligned(aCapacity * aElementSize + 8, aAlignment).memory);
    if (oldEntries) {
      if (aMoveFunc) aMoveFunc(newEntries, oldEntries, aThis[SIZE] * aElementSize, aThis);
      else for (let i = 0; i < aThis[SIZE]; i++) newEntries[i] = oldEntries[i];
    }
  }
  if (oldEntries && allocator) allocator.Free(oldEntries);
  aThis[ENTRIES] = aCapacity ? newEntries : allocator;
  aThis[CAPACITY] = aCapacity;
}, 'DynArray_Realloc', 'reallocates the JS entries array and accounts the bytes with the array allocator');

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('DynArray::Reference', 'ValueType&', 'DynArray', ['T']);
L.alias('DynArray::ConstReference', 'const ValueType&', 'DynArray', ['T']);
L.alias('DynArray::Pointer', 'ValueType*', 'DynArray', ['T']);
L.alias('DynArray::ConstPointer', 'const ValueType*', 'DynArray', ['T']);
L.alias('DynArray::SizeType', 'std::uint32_t', 'DynArray', ['T']);
L.alias('DynArray::DifferenceType', 'std::ptrdiff_t', 'DynArray', ['T']);
L.alias('DynArray::Iterator', 'Detail::ArrayIterator<ValueType, DynArray>', 'DynArray', ['T']);
L.alias('DynArray::ConstIterator', 'Detail::ArrayIterator<const ValueType, DynArray>', 'DynArray', ['T']);
L.alias('DynArray::ReverseIterator', 'std::reverse_iterator<Iterator>', 'DynArray', ['T']);
L.alias('DynArray::ConstReverseIterator', 'std::reverse_iterator<ConstIterator>', 'DynArray', ['T']);
L.alias('DynArray::value_type', 'ValueType', 'DynArray', ['T']);
L.alias('DynArray::reference', 'Reference', 'DynArray', ['T']);
L.alias('DynArray::const_reference', 'ConstReference', 'DynArray', ['T']);
L.alias('DynArray::pointer', 'Pointer', 'DynArray', ['T']);
L.alias('DynArray::const_pointer', 'ConstPointer', 'DynArray', ['T']);
L.alias('DynArray::size_type', 'SizeType', 'DynArray', ['T']);
L.alias('DynArray::difference_type', 'DifferenceType', 'DynArray', ['T']);
L.alias('DynArray::iterator', 'Iterator', 'DynArray', ['T']);
L.alias('DynArray::const_iterator', 'ConstIterator', 'DynArray', ['T']);
L.alias('DynArray::reverse_iterator', 'ReverseIterator', 'DynArray', ['T']);
L.alias('DynArray::const_reverse_iterator', 'ConstReverseIterator', 'DynArray', ['T']);

module.exports = {DynArray};
