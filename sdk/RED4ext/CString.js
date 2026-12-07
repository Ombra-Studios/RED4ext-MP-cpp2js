'use strict';
// Translated from RED4ext.SDK include/RED4ext/CString.hpp + CString-inl.hpp (src/CString.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// struct CString: a small-string of chars. `text` is the union of the inline buffer (0x14 chars) and the heap
// form {ptr, unk, capacity}; `length` carries the "not inline" flag (0x40000000). Chars are UTF-8 bytes held in
// Int8Array buffers (`char` is signed with MSVC); c_str() gives them back as a JS string.
//   CString(const char*, ...) / CString(const std::string&, ...) -> new CString(text[, aLength][, aAllocator])
//   CString(const std::string_view&, ...)                        -> CString.fromView(text[, aAllocator])
//   CString(const CString&) / CString(CString&&)                 -> new CString(other) or clone() / CString.movedFrom(other)
//   operator=(const CString&) / operator=(CString&&)             -> assign(aRhs) / moveAssign(aRhs)
//   operator== / != / []                                         -> eq / ne / get(aIndex)
//   ~CString()                                                   -> destroy()
const L = require('../runtime/layout.js');
const engine = require('../runtime/engine.js');
const {bind} = require('../runtime/memory.js');
const {Ptr} = require('../runtime/ref.js');
const {chars, cstr, strlen, textZ, strcmp} = require('../runtime/cstr.js');
const {HashMapHash} = require('./HashMap.js');
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('./Relocation.js');

const INLINE_SIZE = 0x14;
const NOT_INLINE = 0x40000000;

const isAllocatorLike = x => x !== null && typeof x === 'object' && typeof x.Alloc === 'function';
const emptyText = () => ({inline_str: new Int8Array(INLINE_SIZE), str: {ptr: null, unk: new Int8Array(8), capacity: 0}});

class CString {
  /**
   * CString(Memory::IAllocator* aAllocator = nullptr);
   * CString(const char* aText, Memory::IAllocator* aAllocator = nullptr);
   * CString(const char* aText, uint32_t aLength, Memory::IAllocator* aAllocator = nullptr);
   * CString(const std::string& aText, Memory::IAllocator* aAllocator = nullptr);
   * CString(const CString& aOther);
   */
  constructor(a1 = null, a2, a3) {
    const isText = typeof a1 === 'string' || a1 instanceof Int8Array || a1 instanceof Uint8Array;
    const aAllocator = isText ? (typeof a2 === 'number' ? a3 : a2) : a1 instanceof CString ? null : a1;
    // : text{}, length(0), allocator(aAllocator ? *reinterpret_cast<Memory::IAllocator**>(aAllocator) : nullptr)
    this.text = emptyText();                                         // 00
    this.length = 0;                                                 // 14  uint32_t
    this.allocator = isAllocatorLike(aAllocator) ? aAllocator : null; // 18  Memory::IAllocator* (its vtable pointer upstream)
    if (isText) {
      if (typeof a2 === 'number') {
        const func = UniversalRelocFunc(AddressHashes.CString_ctor_span); // CString* (*)(CString*, const char*, uint32_t)
        func(this, a1, a2 >>> 0);
      } else {
        const func = UniversalRelocFunc(AddressHashes.CString_ctor_str); // CString* (*)(CString*, const char*)
        func(this, a1);
      }
    } else if (a1 instanceof CString) {
      const func = UniversalRelocFunc(AddressHashes.CString_copy); // CString* (*)(CString*, const CString&)
      func(this, a1);
    }
  }

  /** CString(const std::string_view& aText, Memory::IAllocator* aAllocator = nullptr): every char of the view, NULs included */
  static fromView(aText, aAllocator = null) {
    const data = chars(aText);
    return new CString(data, data.length, aAllocator);
  }

  clone() { return new CString(this); }

  /** CString(CString&& aOther) noexcept */
  static movedFrom(aOther) {
    const self = new CString();
    self.length = aOther.length;
    self.allocator = aOther.allocator;
    self.text = aOther.text;      // std::memmove(&text, &aOther.text, sizeof(text));
    aOther.text = emptyText();    // std::memset(&aOther.text, 0, sizeof(aOther.text));
    aOther.length = 0;
    aOther.allocator = null;
    return self;
  }

  /** ~CString() */
  destroy() {
    const func = UniversalRelocFunc(AddressHashes.CString_dtor); // CString* (*)(CString*)
    func(this);
  }

  /** CString& operator=(const CString& aRhs) */
  assign(aRhs) {
    const func = UniversalRelocFunc(AddressHashes.CString_copy);
    func(this, aRhs);
    return this;
  }

  /** CString& operator=(CString&& aRhs) noexcept */
  moveAssign(aRhs) {
    this.text = aRhs.text;
    this.length = aRhs.length;
    this.allocator = aRhs.allocator;
    aRhs.text = emptyText();
    aRhs.length = 0;
    aRhs.allocator = null;
    return this;
  }

  /** bool operator==(const char* aRhs) const noexcept / bool operator==(const CString& aRhs) const noexcept */
  eq(aRhs) {
    const lhsText = this.buffer();
    if (aRhs instanceof CString) {
      if (!lhsText) return false;
      const rhsText = aRhs.buffer();
      if (!rhsText) return false;
      if (this.Length() !== aRhs.Length()) return false;
      return strcmp(lhsText, rhsText) === 0;
    }
    if (!lhsText || aRhs === null || aRhs === undefined) return false;
    return strcmp(lhsText, cstr(aRhs)) === 0;
  }
  ne(aRhs) { return !this.eq(aRhs); }

  /** inline const char& operator[](size_t aIndex) const { return c_str()[aIndex]; } : the (signed) char at a byte index */
  get(aIndex) { return this.buffer()[aIndex]; }

  /** [[nodiscard]] bool IsInline() const noexcept */
  IsInline() { return this.length < NOT_INLINE; }

  /** [[nodiscard]] const char* c_str() const noexcept : the text up to the first NUL, as a JS string */
  c_str() {
    const b = this.buffer();
    return b ? textZ(b) : null;
  }

  /** [[nodiscard]] uint32_t Length() const noexcept */
  Length() { return this.length & 0x3FFFFFFF; }

  /** [[nodiscard]] const char* begin() const / end() const : pointers into the char buffer */
  begin() { return new Ptr(this.buffer(), 0); }
  end() { return new Ptr(this.buffer(), this.Length()); }

  // ---- JS only ------------------------------------------------------------------------------------------------
  /** The char buffer c_str() points to: text.inline_str or text.str.ptr. */
  buffer() { return this.IsInline() ? this.text.inline_str : this.text.str.ptr; }
  /** for (const auto i : aString) : the chars, as signed values */
  *[Symbol.iterator]() { const b = this.buffer(); for (let i = 0, n = this.Length(); i < n; i++) yield b[i]; }
  toString() { return this.c_str() || ''; }
}
L.struct(CString, 'CString', {fields: {
  // #pragma pack(push, 4)
  text: {union: {inline_str: 'char[0x14]', str: {struct: {ptr: 'char*', unk: 'int8_t[8]', capacity: 'int32_t'}}}, pack: 4, offset: 0x00},
  // #pragma pack(pop)
  length: ['uint32_t', 0x14],
  allocator: ['Memory::IAllocator*', 0x18],
}});
L.RED4EXT_ASSERT_SIZE(CString, 0x20);
L.RED4EXT_ASSERT_OFFSET(CString, 'text', 0x00);
L.RED4EXT_ASSERT_OFFSET(CString, 'length', 0x14);
L.RED4EXT_ASSERT_OFFSET(CString, 'allocator', 0x18);

/** struct HashMapHash<CString>: for (const auto i : aKey) hash = static_cast<std::uint32_t>(i) + 31u * hash; */
HashMapHash.specialize(CString, aKey => {
  let hash = 0;
  for (const i of aKey) hash = ((i >>> 0) + Math.imul(31, hash)) >>> 0; // `i` is a signed char: the cast sign-extends
  return hash;
});
HashMapHash.specialize('CString', HashMapHash(CString));

// ---------------------------------------------------------------------------------------------------------------
// JS-local engine stand-ins (not in the upstream header)
// ---------------------------------------------------------------------------------------------------------------
// The constructors, the copy and the destructor of CString are engine functions. They only manage the string's
// own storage, so they get a JS implementation: a text shorter than the inline buffer is stored inline, a longer
// one in a heap buffer with the flag set in `length`; the heap buffer is accounted with the string's allocator
// when it has one. The engine's exact capacity policy is not known; here capacity = length + 1.
function setChars(aThis, data, count) {
  release(aThis);
  if (count < INLINE_SIZE) {
    aThis.text.inline_str.fill(0);
    aThis.text.inline_str.set(data.subarray(0, count));
    aThis.length = count;
  } else {
    const ptr = new Int8Array(count + 1);
    ptr.set(data.subarray(0, count));
    if (aThis.allocator) bind(ptr, aThis.allocator.Alloc(count + 1).memory);
    aThis.text.str.ptr = ptr;
    aThis.text.str.capacity = count + 1;
    aThis.length = (count | NOT_INLINE) >>> 0;
  }
  return aThis;
}
function release(aThis) {
  if (!aThis.IsInline() && aThis.text.str.ptr) {
    if (aThis.allocator) aThis.allocator.Free(aThis.text.str.ptr);
    aThis.text.str.ptr = null;
    aThis.text.str.capacity = 0;
  }
  aThis.length = 0;
}
const NOTE = 'manages the JS char buffer of the string';
engine.implement(AddressHashes.CString_ctor_str, (aThis, aText) => {
  const data = aText === null || aText === undefined ? new Int8Array(0) : chars(aText);
  return setChars(aThis, data, strlen(data));
}, 'CString_ctor_str', NOTE);
engine.implement(AddressHashes.CString_ctor_span, (aThis, aText, aLength) => {
  const data = aText === null || aText === undefined ? new Int8Array(0) : chars(aText);
  if (aLength > data.length) throw new RangeError('CString: aLength (' + aLength + ') is larger than the text (' + data.length + ' chars)');
  return setChars(aThis, data, aLength);
}, 'CString_ctor_span', NOTE);
engine.implement(AddressHashes.CString_copy, (aThis, aOther) => {
  if (aThis === aOther) return aThis;
  const data = aOther.buffer();
  return setChars(aThis, data ? Int8Array.from(data.subarray(0, aOther.Length())) : new Int8Array(0), data ? aOther.Length() : 0);
}, 'CString_copy', NOTE);
engine.implement(AddressHashes.CString_dtor, aThis => { release(aThis); aThis.text.inline_str.fill(0); return aThis; }, 'CString_dtor', NOTE);

module.exports = {CString};
