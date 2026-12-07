'use strict';
// Translated from RED4ext.SDK include/RED4ext/Detail/Containers/ArrayIterator.hpp (designed and created by @wopss).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The C++ iterator wraps a pointer into the buffer of a container. Here the pointer is a Ptr (array + index) or,
// over raw memory, a BytePtr (bytes + offset): see ref.isPointer.
// Operators become methods: *it -> it.value, it-> -> it.ptr(), ++it -> inc(), it++ -> postInc(), --it -> dec(),
// it-- -> postDec(), it[n] -> get(n) / set(n, v), it += n -> iadd(n), it + n -> add(n), it -= n -> isub(n),
// it - n and it - other -> sub(x), == -> eq, <=> -> cmp (with lt / le / gt / ge / ne derived from it),
// copy constructor -> clone(), operator= -> assign(other) / moveAssign(other).
const L = require('../../../runtime/layout.js');
const {Ptr, isPointer} = require('../../../runtime/ref.js');

/** template<typename T, typename Container> class ArrayIterator */
class ArrayIterator {
  /**
   * constexpr ArrayIterator() noexcept : m_ptr(nullptr)
   * constexpr ArrayIterator(Container::Pointer aPtr) noexcept : m_ptr(aPtr)
   * constexpr ArrayIterator(const ArrayIterator<U, Container>& aOther) noexcept : m_ptr(aOther.Base())
   */
  constructor(aPtr = null, aIndex) {
    if (aPtr instanceof ArrayIterator) this.m_ptr = aPtr.Base() ? aPtr.Base().clone() : null;
    else if (isPointer(aPtr)) this.m_ptr = aPtr.clone();
    else if (aPtr === null || aPtr === undefined) this.m_ptr = null;
    else this.m_ptr = new Ptr(aPtr, aIndex || 0); // JS convenience: (array, index)
  }
  clone() { return new ArrayIterator(this); }
  /** constexpr ArrayIterator& operator=(const ArrayIterator&) noexcept = default; */
  assign(aRhs) { this.m_ptr = aRhs.m_ptr ? aRhs.m_ptr.clone() : null; return this; }
  /** constexpr ArrayIterator& operator=(ArrayIterator&&) noexcept = default;  (a defaulted move copies the pointer) */
  moveAssign(aRhs) { return this.assign(aRhs); }

  /** constexpr reference operator*() const noexcept */
  get value() { return this.m_ptr.value; }
  set value(v) { this.m_ptr.value = v; }
  /** constexpr pointer operator->() const noexcept */
  ptr() { return this.m_ptr; }

  /** ++it */
  inc() { this.m_ptr.inc(); return this; }
  /** it++ */
  postInc() { const tmp = this.clone(); this.inc(); return tmp; }
  /** --it */
  dec() { this.m_ptr.dec(); return this; }
  /** it-- */
  postDec() { const tmp = this.clone(); this.dec(); return tmp; }

  /** constexpr reference operator[](const difference_type aOffset) const noexcept */
  get(aOffset) { return this.m_ptr.at(aOffset); }
  set(aOffset, v) { this.m_ptr.set(aOffset, v); }

  iadd(aOffset) { this.m_ptr = this.m_ptr.add(aOffset); return this; }
  add(aOffset) { return new ArrayIterator(this.m_ptr.add(aOffset)); }
  isub(aOffset) { this.m_ptr = this.m_ptr.sub(aOffset); return this; }
  /** operator-(difference_type) -> an iterator ; operator-(const ArrayIterator&) -> the distance */
  sub(aRhs) {
    if (aRhs instanceof ArrayIterator) return this.m_ptr.sub(aRhs.m_ptr);
    return new ArrayIterator(this.m_ptr.sub(aRhs));
  }

  eq(aRhs) {
    if (this.m_ptr === null || aRhs.m_ptr === null) return this.m_ptr === aRhs.m_ptr;
    return this.m_ptr.eq(aRhs.m_ptr);
  }
  ne(aRhs) { return !this.eq(aRhs); }
  /** constexpr auto operator<=>(const ArrayIterator& aRhs) const noexcept : -1, 0 or 1 */
  cmp(aRhs) { return this.m_ptr.lt(aRhs.m_ptr) ? -1 : this.m_ptr.gt(aRhs.m_ptr) ? 1 : 0; }
  lt(aRhs) { return this.cmp(aRhs) < 0; }
  le(aRhs) { return this.cmp(aRhs) <= 0; }
  gt(aRhs) { return this.cmp(aRhs) > 0; }
  ge(aRhs) { return this.cmp(aRhs) >= 0; }

  /** constexpr Container::Pointer Base() const noexcept */
  Base() { return this.m_ptr; }
}

/** std::reverse_iterator<Iterator> (used by RBegin / REnd of the containers): *r is *(base - 1). */
class ReverseIterator {
  constructor(aBase) { this.current = aBase.clone(); }
  clone() { return new ReverseIterator(this.current); }
  base() { return this.current.clone(); }
  get value() { return this.current.get(-1); }
  set value(v) { this.current.set(-1, v); }
  inc() { this.current.dec(); return this; }
  postInc() { const tmp = this.clone(); this.inc(); return tmp; }
  dec() { this.current.inc(); return this; }
  postDec() { const tmp = this.clone(); this.dec(); return tmp; }
  get(aOffset) { return this.current.get(-aOffset - 1); }
  add(aOffset) { return new ReverseIterator(this.current.sub(aOffset)); }
  sub(aRhs) { return aRhs instanceof ReverseIterator ? aRhs.current.sub(this.current) : new ReverseIterator(this.current.add(aRhs)); }
  eq(aRhs) { return this.current.eq(aRhs.current); }
  ne(aRhs) { return !this.eq(aRhs); }
}

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('Detail::ArrayIterator::iterator_concept', 'std::contiguous_iterator_tag', 'Detail::ArrayIterator', ['T', 'Container']);
L.alias('Detail::ArrayIterator::iterator_category', 'std::random_access_iterator_tag', 'Detail::ArrayIterator', ['T', 'Container']);
L.alias('Detail::ArrayIterator::value_type', 'T', 'Detail::ArrayIterator', ['T', 'Container']);
L.alias('Detail::ArrayIterator::reference', 'value_type&', 'Detail::ArrayIterator', ['T', 'Container']);
L.alias('Detail::ArrayIterator::pointer', 'value_type*', 'Detail::ArrayIterator', ['T', 'Container']);
L.alias('Detail::ArrayIterator::difference_type', 'std::ptrdiff_t', 'Detail::ArrayIterator', ['T', 'Container']);

module.exports = {Detail: {ArrayIterator}, $js: {ReverseIterator}};
