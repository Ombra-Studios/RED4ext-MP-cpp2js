'use strict';
// Translated from RED4ext.SDK include/RED4ext/Views/BufferView.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename T> struct BufferView: elements of T that lie `m_elementSize` bytes apart in raw memory.
// BufferView.of(T) is BufferView<T>; the data pointer must have bytes behind it (a typed array, a memory block,
// the Data() of a DynArray<uint8_t>).
//   operator* / operator-> -> deref() / ptr()      operator[] -> get(aIndex) / set(aIndex, aValue)
// Upstream quirk kept as it is: End() returns the same iterator as Begin() (`{m_data, m_elementSize}`), so a
// range-for over a BufferView visits nothing. Use Size() and At().
const L = require('../../runtime/layout.js');
const B = require('../../runtime/bytes.js');
const {u64} = require('../../runtime/ints.js');
const {Detail: {BufferIterator}} = require('../Detail/Views/BufferIterator.js');

const typed = new Map(); // T -> BufferView<T>

/** template<typename T> struct BufferView */
class BufferView {
  /** BufferView(void* aData, size_t aDataSize, size_t aElementSize = 0) */
  constructor(aData, aDataSize, aElementSize = 0) {
    const T = this.constructor.ValueType;
    if (T === null || T === undefined) throw new TypeError('BufferView is a class template: construct BufferView.of(T)');
    this.m_data = aData;                                                     // uintptr_t  reinterpret_cast<uintptr_t>(aData)
    this.m_dataSize = u64(aDataSize);                                        // size_t
    this.m_elementSize = u64(aElementSize) > 0n ? u64(aElementSize) : BigInt(L.sizeOf(T)); // size_t  aElementSize > 0 ? aElementSize : sizeof(T)
  }

  static of(T) {
    T = L.canon(T);
    if (!typed.has(T)) {
      const name = 'BufferView<' + (typeof T === 'function' ? L.nameOf(T) || T.name : T) + '>';
      const cls = {[name]: class extends BufferView {}}[name];
      Object.defineProperty(cls, 'ValueType', {value: T, enumerable: true});
      Object.defineProperty(cls, 'TemplateArgs', {value: Object.freeze([T])});
      typed.set(T, cls);
    }
    return typed.get(T);
  }

  // JS only: `reinterpret_cast<T*>(m_data + aByteOffset)`
  pointer(aByteOffset = 0) { return B.ptr(this.m_data, this.constructor.ValueType, aByteOffset); }

  /** T& operator*() */
  deref() { return this.Front(); }
  /** T& operator->() */
  ptr() { return this.Front(); }
  /** T& operator[](uint32_t aIndex) */
  get(aIndex) { return this.At(aIndex); }
  set(aIndex, aValue) { this.pointer(aIndex * Number(this.m_elementSize)).value = aValue; } // At(aIndex) = aValue

  /** [[nodiscard]] T& At(uint32_t aIndex) const */
  At(aIndex) { return this.pointer(aIndex * Number(this.m_elementSize)).value; } // *reinterpret_cast<T*>(m_data + aIndex * m_elementSize)

  /** [[nodiscard]] uint32_t Size() const */
  Size() { return Number(BigInt.asUintN(32, this.m_dataSize / this.m_elementSize)); }

  /** [[nodiscard]] bool IsEmpty() const */
  IsEmpty() { return this.m_dataSize === 0n; }

  /** [[nodiscard]] T& Front() const */
  Front() { return this.At(0); }

  /** [[nodiscard]] T& Back() const */
  Back() { return this.At(this.Size() - 1); }

  /** [[nodiscard]] Iterator Begin() const */
  Begin() { return new BufferIterator(this.pointer(), this.m_elementSize); } // {m_data, m_elementSize}

  /** [[nodiscard]] Iterator End() const */
  End() { return new BufferIterator(this.pointer(), this.m_elementSize); } // {m_data, m_elementSize}  (the same as Begin() upstream)

  // #pragma region STL
  begin() { return this.Begin(); }
  end() { return this.End(); }
  // #pragma endregion
}
BufferView.ValueType = null;
/** using Iterator = Detail::BufferIterator<T>; */
BufferView.Iterator = BufferIterator;
L.struct(BufferView, 'BufferView', {template: ['T'], fields: {m_data: 'uintptr_t', m_dataSize: 'size_t', m_elementSize: 'size_t'}});

module.exports = {BufferView};
