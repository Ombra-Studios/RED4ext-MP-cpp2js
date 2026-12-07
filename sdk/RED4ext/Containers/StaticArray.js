'use strict';
// Translated from RED4ext.SDK include/RED4ext/Containers/StaticArray.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename T, uint32_t N> struct StaticArray { T m_entries[N]; uint32_t m_size; }. N is a template
// argument, so the class to construct is StaticArray.of(T, N) (T may be null: elements are then stored as given).
//   StaticArray(std::initializer_list<T>) / StaticArray(InputIt, InputIt) -> new (StaticArray.of(T, N))(aListOrFirst[, aLast])
//   operator[] -> get(aIndex) / set(aIndex, aValue)      Assign(SizeType, ConstReference) -> AssignCount(aSize, aValue)
//   ~StaticArray() -> destroy()
const L = require('../../runtime/layout.js');
const {Ptr} = require('../../runtime/ref.js');
const {equals, destroy, typeInfo} = require('../../runtime/value.js');
const {Detail: {ArrayIterator}, $js: {ReverseIterator}} = require('../Detail/Containers/ArrayIterator.js');

const typed = new Map();

function rangeValues(aFirst, aLast) {
  if (aLast === undefined) return Array.from(aFirst);
  const a = aFirst instanceof ArrayIterator ? aFirst.Base() : aFirst, b = aLast instanceof ArrayIterator ? aLast.Base() : aLast;
  if (!(a instanceof Ptr) || !(b instanceof Ptr) || a.array !== b.array) throw new TypeError('StaticArray: an iterator range needs two iterators into the same array');
  return a.array.slice(a.index, Math.max(a.index, b.index));
}

class StaticArray {
  /**
   * StaticArray() : m_size(0)
   * StaticArray(std::initializer_list<T> aList) { Assign(aList); }
   * template<std::input_iterator InputIt> StaticArray(InputIt aFirst, InputIt aLast)
   */
  constructor(aFirst, aLast) {
    this.m_entries = new Array(this.MaxSize()).fill(undefined); // 00  T m_entries[N]
    this.m_size = 0;                                            //     uint32_t
    if (aFirst !== undefined && aLast !== undefined) {
      if (rangeValues(aFirst, aLast).length > this.MaxSize()) throw new RangeError('StaticArray::StaticArray: Iterator range cannot exceed MaxSize');
      this.Assign(aFirst, aLast);
    } else if (aFirst !== undefined) this.Assign(aFirst);
  }

  /** StaticArray<T, N> */
  static of(T, N) {
    if (!Number.isInteger(N) || N < 0) throw new TypeError('StaticArray.of(T, N): N must be a non-negative integer');
    if (T === undefined) T = null;
    T = L.canon(T);
    let byT = typed.get(T);
    if (!byT) typed.set(T, byT = new Map());
    if (!byT.has(N)) {
      const name = 'StaticArray<' + (typeof T === 'function' ? T.name : String(T)) + ', ' + N + '>';
      const cls = {[name]: class extends StaticArray {}}[name];
      Object.defineProperties(cls, {ValueType: {value: T, enumerable: true}, N: {value: N, enumerable: true},
        TemplateArgs: {value: Object.freeze([T === null ? 'void*' : T, N])}});
      byT.set(N, cls);
    }
    return byT.get(N);
  }

  /** ~StaticArray() { Clear(); } */
  destroy() { this.Clear(); }

  /** Reference operator[](SizeType aIndex) */
  get(aIndex) { return this.m_entries[aIndex]; }
  set(aIndex, aValue) { this.m_entries[aIndex] = aValue; }

  /**
   * template<std::input_iterator InputIt> void Assign(InputIt aFirst, InputIt aLast)
   * void Assign(std::initializer_list<ValueType> aList)
   */
  Assign(aFirst, aLast) {
    const values = rangeValues(aFirst, aLast);
    if (aLast === undefined && values.length > this.MaxSize()) throw new RangeError('StaticArray: Initializer list size cannot exceed MaxSize');
    if (values.length === 0) {
      this.Clear();
      return;
    }
    const newSize = values.length;
    if (newSize > this.MaxSize()) throw new RangeError('StaticArray::Assign: Iterator range cannot exceed MaxSize');
    this.Resize(newSize);
    const info = typeInfo(this.constructor.ValueType);
    for (let i = 0; i < newSize; i++) { destroy(this.m_entries[i]); this.m_entries[i] = info.copy(values[i]); } // std::copy
  }

  /** void Assign(SizeType aSize, ConstReference aValue) */
  AssignCount(aSize, aValue) {
    this.Resize(aSize);
    const info = typeInfo(this.constructor.ValueType);
    for (let i = 0; i < this.m_size; i++) { destroy(this.m_entries[i]); this.m_entries[i] = info.copy(aValue); } // std::fill
  }

  /** [[nodiscard]] constexpr Reference At(SizeType aIndex) */
  At(aIndex) {
    if (!(aIndex < this.Size()) || aIndex < 0) throw new RangeError('StaticArray::At: Position out of range');
    return this.m_entries[aIndex];
  }

  /** [[nodiscard]] Iterator Find(ConstReference aValue) */
  Find(aValue) {
    for (let i = 0; i < this.m_size; i++) if (equals(this.m_entries[i], aValue)) return this.Begin().add(i);
    return this.End();
  }

  /**
   * [[nodiscard]] bool IsInRange(ConstReference aValue) const { return Find(aValue) != End(); }
   * private: bool IsInRange(ConstIterator aPos) const / bool IsInRange(ConstIterator aFirst, ConstIterator aLast) const
   * The private overloads take iterators: an ArrayIterator argument selects them.
   */
  IsInRange(aValue, aLast) {
    if (aValue instanceof ArrayIterator && aLast instanceof ArrayIterator) {
      const a = aValue.sub(this.Begin()), b = aLast.sub(this.Begin());
      return 0 <= Math.min(a, b) && Math.max(a, b) <= this.m_size;
    }
    if (aValue instanceof ArrayIterator) { const i = aValue.sub(this.Begin()); return 0 <= i && i <= this.m_size; }
    return this.Find(aValue).ne(this.End());
  }

  Resize(aNewSize) {
    if (aNewSize === this.m_size) return;
    if (aNewSize < this.m_size) {
      for (let i = aNewSize; i < this.m_size; i++) { destroy(this.m_entries[i]); this.m_entries[i] = undefined; } // std::destroy
    } else {
      if (aNewSize > this.MaxSize()) throw new RangeError('StaticArray::Resize: New size cannot exceed MaxSize');
      const info = typeInfo(this.constructor.ValueType);
      for (let i = this.m_size; i < aNewSize; i++) this.m_entries[i] = info.construct(); // std::uninitialized_default_construct
    }
    this.m_size = aNewSize;
  }

  Clear() { this.Resize(0); }

  Begin() { return new ArrayIterator(this.m_entries, 0); }
  End() { return new ArrayIterator(this.m_entries, this.m_size); }
  RBegin() { return new ReverseIterator(this.End()); }
  REnd() { return new ReverseIterator(this.Begin()); }

  Front() { return this.m_entries[0]; }
  Back() { return this.m_entries[this.m_size - 1]; }

  Capacity() { return this.MaxSize(); }
  Data() { return this.m_entries; }
  IsEmpty() { return this.m_size === 0; }
  /** constexpr SizeType MaxSize() const noexcept { return N; } */
  MaxSize() { return this.constructor.N; }
  Size() { return this.m_size; }

  // #pragma region STL
  size() { return this.Size(); }
  begin() { return this.Begin(); }
  end() { return this.End(); }

  // ---- JS only ------------------------------------------------------------------------------------------------
  *[Symbol.iterator]() { for (let i = 0; i < this.m_size; i++) yield this.m_entries[i]; }
  toArray() { return this.m_entries.slice(0, this.m_size); }
}
StaticArray.ValueType = null;
StaticArray.N = 0; // the plain class is StaticArray<T, 0>; use StaticArray.of(T, N)
L.struct(StaticArray, 'StaticArray', {template: ['T', 'N'], fields: {m_entries: ['T[N]', 0x00], m_size: 'uint32_t'}});
// static_assert(sizeof(StaticArray<std::array<uint8_t, 5>, 32>) == 0xA4); // StaticArray<GpuWrapApi::VertexPacking::PackingElement, 32>
L.RED4EXT_ASSERT_SIZE('StaticArray<std::array<uint8_t, 5>, 32>', 0xA4);

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('StaticArray::Reference', 'ValueType&', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::ConstReference', 'const ValueType&', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::Pointer', 'ValueType*', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::ConstPointer', 'const ValueType*', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::SizeType', 'std::uint32_t', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::DifferenceType', 'std::ptrdiff_t', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::Iterator', 'Detail::ArrayIterator<ValueType, StaticArray>', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::ConstIterator', 'Detail::ArrayIterator<const ValueType, StaticArray>', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::ReverseIterator', 'std::reverse_iterator<Iterator>', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::ConstReverseIterator', 'std::reverse_iterator<ConstIterator>', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::value_type', 'ValueType', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::reference', 'Reference', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::const_reference', 'ConstReference', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::pointer', 'Pointer', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::const_pointer', 'ConstPointer', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::size_type', 'SizeType', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::difference_type', 'DifferenceType', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::iterator', 'Iterator', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::const_iterator', 'ConstIterator', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::reverse_iterator', 'ReverseIterator', 'StaticArray', ['T', 'N']);
L.alias('StaticArray::const_reverse_iterator', 'ConstReverseIterator', 'StaticArray', ['T', 'N']);

module.exports = {StaticArray};
