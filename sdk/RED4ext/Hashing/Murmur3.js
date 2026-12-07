'use strict';
// Translated from RED4ext.SDK include/RED4ext/Hashing/Murmur3.hpp + Murmur3-inl.hpp (src/Hashing/Murmur3.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const {charBytes, u32, mul32} = require('../../runtime/ints.js');

/**
 * uint32_t Murmur3_32(const char* aText, const uint32_t aSeed = 0X5EEDBA5E)                       -> string
 * uint32_t Murmur3_32(const uint8_t* aKey, const size_t aLength, const uint32_t aSeed = 0X5EEDBA5E) -> bytes, length
 */
function Murmur3_32(aKey, a2, a3) {
  let aLength, aSeed;
  if (aKey instanceof Uint8Array || Array.isArray(aKey)) {
    aLength = Number(a2);
    if (!Number.isInteger(aLength) || aLength < 0 || aLength > aKey.length) throw RangeError('Murmur3_32: aLength is outside the key');
    aSeed = a3 === undefined ? 0x5EEDBA5E : u32(a3);
  } else {
    // return Murmur3_32(reinterpret_cast<const uint8_t*>(aText), strlen(aText), aSeed);
    if (typeof aKey !== 'string' && !(aKey instanceof Int8Array)) throw TypeError('Murmur3_32 expects a string or bytes (strlen(nullptr) is undefined behaviour upstream)');
    const all = charBytes(aKey);
    const nul = all.indexOf(0);
    aLength = nul < 0 ? all.length : nul; // strlen
    aKey = all;
    aSeed = a2 === undefined ? 0x5EEDBA5E : u32(a2);
  }

  const rotl = (x, r) => ((x << r) | (x >>> (32 - r))) >>> 0;
  const c1 = 0xCC9E2D51;
  const c2 = 0x1B873593;
  const r1 = 15;
  const r2 = 13;
  const m = 5;
  const n = 0xE6546B64;

  let hash = aSeed;
  let p = 0; // aKey advances by sizeof(uint32_t) per block
  for (let i = aLength >>> 2; i; i--) {
    // memcpy(&k, aKey, sizeof(uint32_t)) : little-endian
    let k = (aKey[p] | (aKey[p + 1] << 8) | (aKey[p + 2] << 16) | (aKey[p + 3] << 24)) >>> 0;
    p += 4;
    k = mul32(k, c1);
    k = rotl(k, r1);
    k = mul32(k, c2);
    hash = (hash ^ k) >>> 0;
    hash = rotl(hash, r2);
    hash = (mul32(hash, m) + n) >>> 0;
  }

  let k = 0;
  for (let i = aLength & 3; i; i--) {
    k = (k << 8) >>> 0;
    k = (k | (aKey[p + i - 1] & 0xFF)) >>> 0;
  }
  k = mul32(k, c1);
  k = rotl(k, r1);
  k = mul32(k, c2);
  hash = (hash ^ k) >>> 0;
  hash = (hash ^ (aLength >>> 0)) >>> 0;
  hash = (hash ^ (hash >>> 16)) >>> 0;
  hash = mul32(hash, 0x85EBCA6B);
  hash = (hash ^ (hash >>> 13)) >>> 0;
  hash = mul32(hash, 0xC2B2AE35);
  hash = (hash ^ (hash >>> 16)) >>> 0;
  return hash;
}

module.exports = {Murmur3_32};
