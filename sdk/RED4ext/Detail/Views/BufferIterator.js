'use strict';
// Translated from RED4ext.SDK include/RED4ext/Detail/Views/BufferIterator.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// An iterator over elements of T that lie `m_step` bytes apart in raw memory. `m_ptr` is a typed pointer into
// bytes (sdk/runtime/bytes.js). Operators become methods, as for ArrayIterator:
//   *it -> it.value, it-> -> ptr(), ++it / it++ -> inc() / postInc(), --it / it-- -> dec() / postDec(),
//   it[n] -> get(n) / set(n, v), it += n / it -= n -> iadd(n) / isub(n), it - other -> sub(other),
//   == -> eq, <=> -> cmp (lt / le / gt / ge / ne derived).
// Upstream quirks kept as they are:
//   - `it - other` is the distance in bytes, not in elements;
//   - `it + n` and `it - n` call a one-argument constructor that does not exist (the header only compiles because
//     these member templates are never instantiated): add(n) and sub(n) throw.
const L = require('../../../runtime/layout.js');
const B = require('../../../runtime/bytes.js');

/** template<typename T> class BufferIterator */
class BufferIterator {
  /**
   * constexpr BufferIterator() noexcept : m_ptr(0), m_step(0)
   * constexpr BufferIterator(T* aPtr, size_t aStep) noexcept : m_ptr(aPtr), m_step(aStep)
   * constexpr BufferIterator(const BufferIterator&) noexcept = default;
   */
  constructor(aPtr = null, aStep = 0) {
    if (aPtr instanceof BufferIterator) {
      this.m_ptr = aPtr.m_ptr ? aPtr.m_ptr.clone() : null;
      this.m_step = aPtr.m_step;
      return;
    }
    if (aPtr !== null && !(aPtr instanceof B.BytePtr)) throw new TypeError('BufferIterator needs a typed pointer into bytes (B.ptr(memory, T))');
    this.m_ptr = aPtr === null ? null : aPtr.clone(); // uintptr_t
    this.m_step = Number(aStep);                      // size_t
  }
  clone() { return new BufferIterator(this); }

  /** constexpr BufferIterator& operator=(const BufferIterator&) noexcept = default; */
  assign(aOther) {
    this.m_ptr = aOther.m_ptr ? aOther.m_ptr.clone() : null;
    this.m_step = aOther.m_step;
    return this;
  }

  /** [[nodiscard]] constexpr reference operator*() const noexcept */
  get value() { return this.m_ptr.value; } // *reinterpret_cast<T*>(m_ptr)
  set value(v) { this.m_ptr.value = v; }

  /** [[nodiscard]] constexpr pointer operator->() const noexcept */
  ptr() { return this.m_ptr; }

  /** constexpr BufferIterator& operator++() noexcept */
  inc() {
    this.m_ptr = this.m_ptr.addBytes(this.m_step);
    return this;
  }

  /** constexpr BufferIterator operator++(int) noexcept */
  postInc() {
    const tmp = this.clone();
    this.inc();
    return tmp;
  }

  /** constexpr BufferIterator& operator--() noexcept */
  dec() {
    this.m_ptr = this.m_ptr.addBytes(-this.m_step);
    return this;
  }

  /** constexpr BufferIterator operator--(int) noexcept */
  postDec() {
    const tmp = this.clone();
    this.dec();
    return tmp;
  }

  /** [[nodiscard]] constexpr reference operator[](const difference_type aOffset) const noexcept */
  get(aOffset) { return this.m_ptr.addBytes(aOffset * this.m_step).value; } // *static_cast<T*>(m_ptr + aOffset * m_step)
  set(aOffset, v) { this.m_ptr.addBytes(aOffset * this.m_step).value = v; }

  /** constexpr BufferIterator& operator+=(const difference_type aOffset) noexcept */
  iadd(aOffset) {
    this.m_ptr = this.m_ptr.addBytes(aOffset * this.m_step);
    return this;
  }

  /** [[nodiscard]] constexpr BufferIterator operator+(const difference_type aOffset) const noexcept */
  add(aOffset) {
    // return BufferIterator(m_ptr + aOffset * m_step);
    throw new TypeError('BufferIterator::operator+ calls BufferIterator(uintptr_t), a constructor the class does not have (it does not compile upstream when used): use iadd() on a clone');
  }

  /** constexpr BufferIterator& operator-=(const difference_type aOffset) noexcept */
  isub(aOffset) {
    this.m_ptr = this.m_ptr.addBytes(-aOffset * this.m_step);
    return this;
  }

  /**
   * [[nodiscard]] constexpr BufferIterator operator-(const difference_type aOffset) const noexcept
   * [[nodiscard]] constexpr difference_type operator-(const BufferIterator& aRhs) const noexcept
   */
  sub(aRhs) {
    if (aRhs instanceof BufferIterator) return this.m_ptr.address() - aRhs.m_ptr.address(); // m_ptr - aRhs.m_ptr (bytes)
    // return BufferIterator(m_ptr - aOffset * m_step);
    throw new TypeError('BufferIterator::operator-(difference_type) calls BufferIterator(uintptr_t), a constructor the class does not have (it does not compile upstream when used): use isub() on a clone');
  }

  /** [[nodiscard]] constexpr bool operator==(const BufferIterator& aRhs) const noexcept */
  eq(aRhs) {
    if (this.m_ptr === null || aRhs.m_ptr === null) return this.m_ptr === aRhs.m_ptr;
    return this.m_ptr.eq(aRhs.m_ptr);
  }
  ne(aRhs) { return !this.eq(aRhs); }

  /** [[nodiscard]] constexpr auto operator<=>(const BufferIterator& aRhs) const noexcept : -1, 0 or 1 */
  cmp(aRhs) {
    const d = this.m_ptr.address() - aRhs.m_ptr.address();
    return d < 0 ? -1 : d > 0 ? 1 : 0;
  }
  lt(aRhs) { return this.cmp(aRhs) < 0; }
  le(aRhs) { return this.cmp(aRhs) <= 0; }
  gt(aRhs) { return this.cmp(aRhs) > 0; }
  ge(aRhs) { return this.cmp(aRhs) >= 0; }

  /** [[nodiscard]] constexpr T* Base() const noexcept */
  Base() { return this.m_ptr; }
}

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('Detail::BufferIterator::iterator_concept', 'std::contiguous_iterator_tag', 'Detail::BufferIterator', ['T']);
L.alias('Detail::BufferIterator::iterator_category', 'std::random_access_iterator_tag', 'Detail::BufferIterator', ['T']);
L.alias('Detail::BufferIterator::value_type', 'T', 'Detail::BufferIterator', ['T']);
L.alias('Detail::BufferIterator::reference', 'value_type&', 'Detail::BufferIterator', ['T']);
L.alias('Detail::BufferIterator::pointer', 'value_type*', 'Detail::BufferIterator', ['T']);
L.alias('Detail::BufferIterator::difference_type', 'std::ptrdiff_t', 'Detail::BufferIterator', ['T']);

module.exports = {Detail: {BufferIterator}};
