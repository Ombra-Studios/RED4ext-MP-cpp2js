'use strict';
// Translated from RED4ext.SDK include/RED4ext/LaunchParameters.hpp + LaunchParameters-inl.hpp (src/LaunchParameters.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The launch parameters are a HashMap inside the game executable: reading them needs the engine.
require('./CString.js');
require('./Common.js');
require('./Containers/DynArray.js');
require('./HashMap.js');

let params = null; // static const auto& params (resolved once, on the first call)
let resolved = false;

/** const HashMap<CString, DynArray<CString>>& GetLaunchParameters() noexcept; */
function GetLaunchParameters() {
  if (!resolved) {
    // *UniversalRelocPtr<HashMap<CString, DynArray<CString>>>(Detail::AddressHashes::LaunchParameters).GetAddr()
    params = new UniversalRelocPtr(AddressHashes.LaunchParameters).GetAddr();
    resolved = true;
  }

  return params;
}

module.exports = {GetLaunchParameters};

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocPtr} = require('./Relocation.js');
