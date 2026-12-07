'use strict';
// JS-local stand-in for the address resolver of the RED4ext loader (RED4ext.dll exports RED4ext_ResolveAddress).
//
// The SDK reaches engine code and data through address hashes (Detail/AddressHashes). In C++ the loader turns a
// hash into an address inside the game executable. A JS runtime has no game memory, so by default nothing
// resolves and a translated function that needs the engine throws.
//
// A few engine functions only manage data that the translation keeps in JS anyway (the CName pool, CString and
// allocator bookkeeping). Translated modules give those a JS implementation and register it here under the same
// hash; UniversalRelocBase.Resolve then returns that implementation as the "address". Every such entry is listed
// by list() and in docs/SDK-1TO1.md. setEnabled(false) turns all of them off (strict mode: everything that needs
// the engine throws).
//
// A resolved "address" is the JS value that stands at that address: a function for an engine function, an object
// for engine data, a {value} cell for an engine pointer variable.

const table = new Map(); // hash -> {value, name, note}
let enabled = true;

/** Registers the JS implementation of the engine function / data behind `hash`. */
function implement(hash, value, name, note) {
  hash = hash >>> 0;
  if (table.has(hash) && table.get(hash).value !== value) throw Error('Engine address 0x' + hash.toString(16) + ' already has a JS implementation');
  table.set(hash, {value, factory: null, name: name || null, note: note || null});
}

/** Like implement(), for engine data that is built on first use: `factory()` runs once. */
function implementLazy(hash, factory, name, note) {
  hash = hash >>> 0;
  if (table.has(hash)) throw Error('Engine address 0x' + hash.toString(16) + ' already has a JS implementation');
  table.set(hash, {value: undefined, factory, name: name || null, note: note || null});
}

/** std::uintptr_t RED4ext_ResolveAddress(std::uint32_t aHash) : 0 when the hash has no JS implementation. */
function RED4ext_ResolveAddress(aHash) {
  if (!enabled) return 0;
  const e = table.get(aHash >>> 0);
  if (!e) return 0;
  if (e.factory) { const f = e.factory; e.factory = null; e.value = f(); }
  return e.value;
}

const module_ = Object.freeze({name: 'RED4ext.dll', local: true, RED4ext_ResolveAddress});

module.exports = {
  implement,
  implementLazy,
  RED4ext_ResolveAddress,
  /** The stand-in for the loaded RED4ext.dll module, or null in strict mode. */
  module: () => enabled ? module_ : null,
  setEnabled(on) { enabled = !!on; },
  isEnabled: () => enabled,
  has: hash => table.has(hash >>> 0),
  /** [{hash, name, note}] of every engine address that has a JS implementation. */
  list: () => [...table].map(([hash, e]) => ({hash, name: e.name, note: e.note})),
};
