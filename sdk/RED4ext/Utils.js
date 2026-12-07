'use strict';
// Translated from RED4ext.SDK include/RED4ext/Utils.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
// The C++ templates accept any integral type: numbers (up to 32 bits) and BigInt (64 bits) are both accepted here.

/** constexpr T AlignDown(T number, T alignment) { return number & ~(alignment - 1); } */
function AlignDown(number, alignment) {
  if (typeof number === 'bigint' || typeof alignment === 'bigint') {
    const n = BigInt(number), a = BigInt(alignment);
    return BigInt.asUintN(64, n & ~(a - 1n));
  }
  if (!Number.isInteger(number) || !Number.isInteger(alignment)) throw TypeError('AlignDown expects integers');
  if (number < 0 || number > 0xFFFFFFFF || alignment < 0 || alignment > 0xFFFFFFFF) throw RangeError('AlignDown with numbers is limited to 32 bits: pass BigInt for 64-bit values');
  return (number & ~(alignment - 1)) >>> 0;
}

/** constexpr T AlignUp(T number, T alignment) { return AlignDown(number + (alignment - 1), alignment); } */
function AlignUp(number, alignment) {
  if (typeof number === 'bigint' || typeof alignment === 'bigint') {
    const n = BigInt(number), a = BigInt(alignment);
    return AlignDown(BigInt.asUintN(64, n + (a - 1n)), a);
  }
  if (!Number.isInteger(number) || !Number.isInteger(alignment)) throw TypeError('AlignUp expects integers');
  if (number < 0 || number > 0xFFFFFFFF || alignment < 0 || alignment > 0xFFFFFFFF) throw RangeError('AlignUp with numbers is limited to 32 bits: pass BigInt for 64-bit values');
  return AlignDown((number + (alignment - 1)) >>> 0, alignment); // uint32_t addition wraps
}

module.exports = {AlignDown, AlignUp};
