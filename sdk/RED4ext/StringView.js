'use strict';
// Translated from RED4ext.SDK include/RED4ext/StringView.hpp + StringView-inl.hpp (src/StringView.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// struct StringView { const char* ptr; std::uint32_t length; } under #pragma pack(4). `ptr` is an Int8Array of
// chars (UTF-8 bytes) or null; Data() returns the viewed chars as a JS string.
//   operator bool -> toBool()   operator== / != -> eq / ne (StringView, string or CString)   operator[] -> get(aIndex)
const L = require('../runtime/layout.js');
const {Ptr} = require('../runtime/ref.js');
const {chars, strlen, text, compare} = require('../runtime/cstr.js');

class StringView {
  /**
   * constexpr StringView() noexcept;
   * constexpr StringView(const char* aStr) noexcept;                    length = strlen(aStr)
   * constexpr StringView(const char* aStr, uint32_t aSize) noexcept;
   * constexpr StringView(std::string_view aView) noexcept;              (a JS string is taken as `const char*`)
   * StringView(const RED4ext::CString& aStr) noexcept;
   */
  constructor(aStr, aSize) {
    if (aStr === undefined) {
      this.ptr = null;  // 00
      this.length = 0;  // 08
    } else if (aStr instanceof StringView) {
      this.ptr = aStr.ptr;
      this.length = aStr.length;
    } else if (aStr !== null && typeof aStr === 'object' && typeof aStr.c_str === 'function' && typeof aStr.Length === 'function') {
      this.ptr = aStr.buffer();       // ptr(aStr.c_str())
      this.length = aStr.Length();
    } else {
      if (aStr === null && aSize === undefined) throw new TypeError('StringView(const char*): std::char_traits<char>::length(nullptr) is undefined behaviour upstream');
      this.ptr = chars(aStr);
      this.length = aSize === undefined ? strlen(this.ptr) : aSize >>> 0;
    }
  }
  clone() { return new StringView(this); }

  /** constexpr bool IsEmpty() const noexcept */
  IsEmpty() { return !this.ptr || this.length === 0; }

  /** constexpr operator bool() const noexcept */
  toBool() { return !this.IsEmpty(); }

  /**
   * constexpr bool operator==(const StringView& aRhs) const noexcept;
   * operator==(const char*), operator==(std::string_view), operator==(const RED4ext::CString&)
   */
  eq(aRhs) {
    const rhs = aRhs instanceof StringView ? aRhs : new StringView(aRhs);
    return this.Length() === rhs.Length() && (this.Length() === 0 || compare(this.ptr, rhs.ptr, this.Length()) === 0);
  }
  ne(aRhs) { return !this.eq(aRhs); }

  /** constexpr char operator[](std::size_t aIndex) const noexcept : the (signed) char at a byte index */
  get(aIndex) { return this.ptr[aIndex]; }

  /** constexpr const char* Data() const noexcept : the viewed chars as a JS string (null for a null view) */
  Data() { return this.ptr === null ? null : text(this.ptr, 0, Math.min(this.length, this.ptr.length)); }

  /** constexpr std::uint32_t Length() const noexcept */
  Length() { return this.length; }

  /** constexpr const char* begin() const noexcept / end() const noexcept */
  begin() { return new Ptr(this.ptr, 0); }
  end() { return new Ptr(this.ptr, this.Length()); }

  // ---- JS only ------------------------------------------------------------------------------------------------
  *[Symbol.iterator]() { for (let i = 0; i < this.length; i++) yield this.ptr[i]; }
  toString() { return this.Data() || ''; }
}
// #pragma pack(push, 4) ... #pragma pack(pop)
L.struct(StringView, 'StringView', {pack: 4, fields: {ptr: 'const char*', length: 'std::uint32_t'}});
L.RED4EXT_ASSERT_SIZE(StringView, 0xC);
L.RED4EXT_ASSERT_OFFSET(StringView, 'ptr', 0x0);
L.RED4EXT_ASSERT_OFFSET(StringView, 'length', 0x8);

module.exports = {StringView};
