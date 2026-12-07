'use strict';
// Translated from RED4ext.SDK include/RED4ext/IO/BaseStream.hpp + BaseStream-inl.hpp (src/IO/BaseStream.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../runtime/layout.js');
require('../Common.js');

let allocator = null; // `static RED4ext::Memory::EngineAllocator allocator;` of GetAllocator

class BaseStream {
  /** BaseStream(int32_t aFlags = 0) : flags(aFlags), unkC(0xC3), unk10(0), unk18(0) */
  constructor(aFlags = 0) {
    this.flags = aFlags | 0; // 08  int32_t
    this.unkC = 0xC3;        // 0C  int32_t
    this.unk10 = 0n;         // 10  int64_t
    this.unk18 = 0n;         // 18  int64_t
  }

  /** virtual Memory::EngineAllocator* GetAllocator(); // 00 */
  GetAllocator() {
    if (!allocator) allocator = new EngineAllocator();
    return allocator;
  }

  /** virtual ~BaseStream() = default; // 08 */
  destroy() {}

  /** virtual void sub_38(); // 38 */
  sub_38() { this.flags &= ~0x80000; }

  /** virtual const char* GetFileName(); // 40 */
  GetFileName() { return '<unknown file>'; }

  /**
   * template<typename T> inline void* ReadWriteEx(T* aBuffer) { return ReadWrite(aBuffer, sizeof(T)); }
   * T (a translated class or a C++ type spelling) is the second argument.
   */
  ReadWriteEx(aBuffer, T) { return this.ReadWrite(aBuffer, L.sizeOf(T)); }
}
L.struct(BaseStream, 'BaseStream', {
  vtable: {
    GetAllocator: 0x00,
    '~BaseStream': 0x08,
    ReadWrite: 0x10,          // virtual void* ReadWrite(void* aBuffer, uint32_t aLength) = 0;
    GetPointerPosition: 0x18, // virtual size_t GetPointerPosition() = 0;
    GetLength: 0x20,          // virtual size_t GetLength() = 0;
    Seek: 0x28,               // virtual bool Seek(size_t aDistance) = 0;
    Flush: 0x30,              // virtual bool Flush() = 0;
    sub_38: 0x38,
    GetFileName: 0x40,
  },
  fields: {
    flags: ['int32_t', 0x08],
    unkC: ['int32_t', 0x0C],
    unk10: ['int64_t', 0x10],
    unk18: ['int64_t', 0x18],
  },
});
L.RED4EXT_ASSERT_SIZE(BaseStream, 0x20);
L.RED4EXT_ASSERT_OFFSET(BaseStream, 'flags', 0x8);
L.RED4EXT_ASSERT_OFFSET(BaseStream, 'unkC', 0xC);
L.RED4EXT_ASSERT_OFFSET(BaseStream, 'unk10', 0x10);
L.RED4EXT_ASSERT_OFFSET(BaseStream, 'unk18', 0x18);

module.exports = {BaseStream};

// included by the -inl.hpp (after the declarations above)
const {Memory: {EngineAllocator}} = require('../Memory/Allocators.js');
