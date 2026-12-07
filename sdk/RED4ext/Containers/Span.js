'use strict';
// Translated from RED4ext.SDK include/RED4ext/Containers/Span.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename T> struct Span { T* beginPtr; T* endPtr; }: a view over part of an array. The two pointers
// are Ptr objects (array + index) or, over raw memory, BytePtr objects (bytes + offset): see ref.isPointer.
// operator[] -> get(aIndex) / set(aIndex, aValue).
const L = require('../../runtime/layout.js');
const {Ptr, isPointer} = require('../../runtime/ref.js');
const {equals} = require('../../runtime/value.js');
const {Detail: {ArrayIterator}, $js: {ReverseIterator}} = require('../Detail/Containers/ArrayIterator.js');

const toPtr = p => isPointer(p) ? p.clone() : p instanceof ArrayIterator ? p.Base().clone() : new Ptr(p, 0);

class Span {
  /**
   * Span() : beginPtr(nullptr), endPtr(nullptr)
   * Span(Pointer aBegin, Pointer aEnd)
   * Span(Pointer aBegin, SizeType aCount) : endPtr(aBegin + aCount)
   * aBegin is a pointer (Ptr, BytePtr), an iterator, or an array (a pointer to its first element).
   */
  constructor(aBegin = null, aEnd = null) {
    if (aBegin === null) {
      this.beginPtr = null; // 00
      this.endPtr = null;   // 08
    } else {
      this.beginPtr = toPtr(aBegin);
      this.endPtr = typeof aEnd === 'number' ? this.beginPtr.add(aEnd) : toPtr(aEnd);
    }
  }

  /** constexpr Reference operator[](SizeType aIndex)  (assert(aIndex < Size()) only in debug builds) */
  get(aIndex) { return this.beginPtr.at(aIndex); }
  set(aIndex, aValue) { this.beginPtr.set(aIndex, aValue); }

  /** [[nodiscard]] constexpr Reference At(SizeType aIndex) */
  At(aIndex) {
    if (!(aIndex < this.Size())) throw new RangeError('Span::At: Position out of range');
    return this.beginPtr.at(aIndex);
  }

  /** [[nodiscard]] constexpr Iterator Find(ConstReference aValue) */
  Find(aValue) {
    for (let i = 0, n = this.Size(); i < n; i++) if (equals(this.beginPtr.at(i), aValue)) return this.Begin().add(i);
    return this.End();
  }

  Front() { return this.beginPtr.at(0); }
  Back() { return this.beginPtr.at(this.Size() - 1); }

  Begin() { return new ArrayIterator(this.beginPtr); }
  End() { return new ArrayIterator(this.endPtr); }
  RBegin() { return new ReverseIterator(this.End()); }
  REnd() { return new ReverseIterator(this.Begin()); }

  IsEmpty() { return this.Size() === 0; }
  /** [[nodiscard]] constexpr Pointer Data() noexcept */
  Data() { return this.beginPtr; }
  /** return End() - Begin(); */
  Size() { return this.beginPtr === null ? 0 : this.endPtr.sub(this.beginPtr); }

  // #pragma region STL
  size() { return this.Size(); }
  begin() { return this.Begin(); }
  end() { return this.End(); }

  // ---- JS only ------------------------------------------------------------------------------------------------
  *[Symbol.iterator]() { for (let i = 0, n = this.Size(); i < n; i++) yield this.beginPtr.at(i); }
}
L.struct(Span, 'Span', {template: ['T'], fields: {beginPtr: ['T*', 0x00], endPtr: ['T*', 0x08]}});
L.RED4EXT_ASSERT_SIZE('Span<int32_t>', 0x10);
L.RED4EXT_ASSERT_OFFSET('Span<int32_t>', 'beginPtr', 0x0);
L.RED4EXT_ASSERT_OFFSET('Span<int32_t>', 'endPtr', 0x8);

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('Span::ValueType', 'T', 'Span', ['T']);
L.alias('Span::Reference', 'ValueType&', 'Span', ['T']);
L.alias('Span::ConstReference', 'const Reference', 'Span', ['T']);
L.alias('Span::Pointer', 'ValueType*', 'Span', ['T']);
L.alias('Span::ConstPointer', 'const Pointer', 'Span', ['T']);
L.alias('Span::DifferenceType', 'std::ptrdiff_t', 'Span', ['T']);
L.alias('Span::SizeType', 'DifferenceType', 'Span', ['T']);
L.alias('Span::Iterator', 'Detail::ArrayIterator<ValueType, Span>', 'Span', ['T']);
L.alias('Span::ConstIterator', 'Detail::ArrayIterator<const ValueType, Span>', 'Span', ['T']);
L.alias('Span::ReverseIterator', 'std::reverse_iterator<Iterator>', 'Span', ['T']);
L.alias('Span::ConstReverseIterator', 'std::reverse_iterator<ConstIterator>', 'Span', ['T']);
L.alias('Span::value_type', 'ValueType', 'Span', ['T']);
L.alias('Span::reference', 'Reference', 'Span', ['T']);
L.alias('Span::const_reference', 'ConstReference', 'Span', ['T']);
L.alias('Span::pointer', 'Pointer', 'Span', ['T']);
L.alias('Span::const_pointer', 'ConstPointer', 'Span', ['T']);
L.alias('Span::size_type', 'SizeType', 'Span', ['T']);
L.alias('Span::difference_type', 'DifferenceType', 'Span', ['T']);
L.alias('Span::iterator', 'Iterator', 'Span', ['T']);
L.alias('Span::const_iterator', 'ConstIterator', 'Span', ['T']);
L.alias('Span::reverse_iterator', 'ReverseIterator', 'Span', ['T']);
L.alias('Span::const_reverse_iterator', 'ConstReverseIterator', 'Span', ['T']);

module.exports = {Span};
