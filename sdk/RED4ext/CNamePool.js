'use strict';
// Translated from RED4ext.SDK include/RED4ext/CNamePool.hpp + CNamePool-inl.hpp (src/CNamePool.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const engine = require('../runtime/engine.js');
const {cstr, textZ} = require('../runtime/cstr.js');
const {CName} = require('./CName.js');
const {CString} = require('./CString.js');
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('./Relocation.js');

class CNamePool {
  /**
   * static CName Add(const char* aText);
   * static CName Add(const CString& aText);
   * static void Add(const CName& aName, const char* aText);
   * static void Add(const CName& aName, const CString& aText);
   */
  static Add(a1, a2) {
    if (a1 instanceof CName) {
      const aName = a1;
      if (a2 instanceof CString) return CNamePool.Add(aName, a2.c_str());
      const func = UniversalRelocFunc(AddressHashes.CNamePool_AddPair); // uint8_t (*)(const CName&, const char*)
      func(aName, a2);
      return undefined;
    }
    const result = new CName();
    if (a1 instanceof CString) {
      const func = UniversalRelocFunc(AddressHashes.CNamePool_AddCString); // CName* (*)(CName&, const CString&)
      func(result, a1);
    } else {
      const func = UniversalRelocFunc(AddressHashes.CNamePool_AddCstr); // CName* (*)(CName&, const char*)
      func(result, a1);
    }
    return result;
  }

  /** static const char* Get(const CName& aName); */
  static Get(aName) {
    const func = UniversalRelocFunc(AddressHashes.CNamePool_Get); // const char* (*)(const CName&)
    const result = func(aName);
    if (result) return result;
    return '';
  }
}

// ---------------------------------------------------------------------------------------------------------------
// JS-local engine stand-in (not in the upstream header)
// ---------------------------------------------------------------------------------------------------------------
// The game keeps one global pool that maps a CName hash to its text. That pool cannot be reached from JS, so the
// four CNamePool_* functions get a JS implementation backed by a Map. It only knows names that were added through
// this module in the current JS runtime: names that exist only in the game's pool read back as "".
const pool = new Map(); // hash (BigInt) -> text
function store(hash, text) {
  if (hash !== 0n && typeof text === 'string' && !pool.has(hash)) pool.set(hash, text);
}
const textOf = aText => aText === null || aText === undefined ? null : textZ(cstr(aText));

engine.implement(AddressHashes.CNamePool_AddCstr, (aResult, aText) => {
  const text = textOf(aText);
  aResult.hash = new CName(text).hash;
  store(aResult.hash, text);
  return aResult;
}, 'CNamePool_AddCstr', 'JS Map of the names added in this runtime');
engine.implement(AddressHashes.CNamePool_AddCString, (aResult, aText) => {
  const text = aText.c_str();
  aResult.hash = new CName(text).hash;
  store(aResult.hash, text);
  return aResult;
}, 'CNamePool_AddCString', 'JS Map of the names added in this runtime');
engine.implement(AddressHashes.CNamePool_AddPair, (aName, aText) => {
  const known = pool.has(aName.hash);
  store(aName.hash, textOf(aText));
  return known ? 0 : 1;
}, 'CNamePool_AddPair', 'JS Map of the names added in this runtime');
engine.implement(AddressHashes.CNamePool_Get, aName => aName.hash === 0n ? 'None' : pool.has(aName.hash) ? pool.get(aName.hash) : null,
  'CNamePool_Get', 'reads the JS Map; the empty CName reads "None"');

module.exports = {CNamePool, $js: {localPoolSize: () => pool.size}};
