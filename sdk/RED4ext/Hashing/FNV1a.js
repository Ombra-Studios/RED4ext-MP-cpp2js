'use strict';
// Translated from RED4ext.SDK include/RED4ext/Hashing/FNV1a.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// Each C++ function has two overloads, told apart here by the first argument:
//   (const char* aText, seed)                 -> a JS string (its UTF-8 bytes, up to the first NUL), an Int8Array
//                                                 char buffer, or null
//   (const uint8_t* aData, size_t aLen, seed) -> a Uint8Array / array of bytes and a length
// `const char` is signed with MSVC: the text overload sign-extends bytes >= 0x80 before the XOR, the byte overload
// does not. Both behaviours are kept. 32-bit results are numbers, 64-bit results are BigInt.
const {charBytes, u32, u64, mul32, MASK64} = require('../../runtime/ints.js');

const isBytes = x => x instanceof Uint8Array || Array.isArray(x);

function FNV1a32(aText, a2, a3) {
  const prime = 0x01000193;
  if (isBytes(aText)) {
    // constexpr uint32_t FNV1a32(const uint8_t* aData, const size_t aLen, uint32_t aSeed = 0x811C9DC5)
    const aLen = Number(a2);
    if (!Number.isInteger(aLen) || aLen < 0 || aLen > aText.length) throw RangeError('FNV1a32: aLen is outside the data');
    let hash = a3 === undefined ? 0x811C9DC5 : u32(a3);
    for (let i = 0; i !== aLen; ++i) {
      hash = (hash ^ (aText[i] & 0xFF)) >>> 0;
      hash = mul32(hash, prime);
    }
    return hash;
  }
  // constexpr uint32_t FNV1a32(const char* aText, uint32_t aSeed = 0x811C9DC5)
  let hash = a2 === undefined ? 0x811C9DC5 : u32(a2);
  if (aText === null || aText === undefined) return hash;
  const bytes = charBytes(aText);
  for (let i = 0; i < bytes.length && bytes[i]; i++) {
    const c = bytes[i] >= 0x80 ? (0xFFFFFF00 | bytes[i]) >>> 0 : bytes[i];
    hash = (hash ^ c) >>> 0;
    hash = mul32(hash, prime);
  }
  return hash;
}

function FNV1a64(aText, a2, a3) {
  const prime = 0x100000001b3n;
  if (isBytes(aText)) {
    // constexpr uint64_t FNV1a64(const uint8_t* aData, const size_t aLen, uint64_t aSeed = 0xCBF29CE484222325)
    const aLen = Number(a2);
    if (!Number.isInteger(aLen) || aLen < 0 || aLen > aText.length) throw RangeError('FNV1a64: aLen is outside the data');
    let hash = a3 === undefined ? 0xCBF29CE484222325n : u64(a3);
    for (let i = 0; i !== aLen; ++i) {
      hash ^= BigInt(aText[i] & 0xFF);
      hash = (hash * prime) & MASK64;
    }
    return hash;
  }
  // constexpr uint64_t FNV1a64(const char* aText, uint64_t aSeed = 0xCBF29CE484222325)
  let hash = a2 === undefined ? 0xCBF29CE484222325n : u64(a2);
  if (aText === null || aText === undefined) return hash;
  const bytes = charBytes(aText);
  for (let i = 0; i < bytes.length && bytes[i]; i++) {
    hash ^= bytes[i] >= 0x80 ? 0xFFFFFFFFFFFFFF00n | BigInt(bytes[i]) : BigInt(bytes[i]);
    hash = (hash * prime) & MASK64;
  }
  return hash;
}

module.exports = {FNV1a32, FNV1a64};
