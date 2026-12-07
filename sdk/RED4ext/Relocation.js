'use strict';
// Translated from RED4ext.SDK include/RED4ext/Relocation.hpp + Relocation-inl.hpp (src/Relocation.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// In C++ these classes turn an offset or an address hash into a pointer inside the game executable. A JS runtime
// has no game image, so:
//   - RelocFunc / RelocPtr / RelocVtbl (offset + image base) always throw: there is no image base;
//   - UniversalReloc* resolve a hash through Detail::AddressResolverOverride<uint32_t>, when the user specialised
//     it, otherwise through the RED4ext_ResolveAddress export of the RED4ext module. Here that module is
//     sdk/runtime/engine.js, which only knows the engine functions that a translated module implements in JS.
//     An unknown hash ends in ShowErrorAndTerminateProcess, which throws a RelocationError (a JS module cannot
//     show a message box or terminate the process).
// A resolved "address" is the JS value standing at that address: a function, an object, or a {value} cell.
const L = require('../runtime/layout.js');
const engine = require('../runtime/engine.js');
const {isRef} = require('../runtime/ref.js');
const {Detail: {AddressResolverOverride}} = require('./Detail/Memory.js');
const {Detail: {AddressHashNameOf}} = require('./Detail/AddressHashes.js');
const {v1: {PluginInfo}} = require('./Api/v1/PluginInfo.js');
const {$global: {std: {to_wstring}}} = require('./Api/v1/SemVer.js');

class RelocationError extends Error {
  constructor(message, title, lastError) {
    super(message);
    this.name = 'RelocationError';
    this.title = title || null;         // MessageBoxW caption
    this.lastError = lastError || 0;    // Win32 error code shown in the message
  }
}

// The plugin module that owns the code calling Resolve (GetModuleHandleExW(... FROM_ADDRESS ...) upstream).
// JS has no module handles: a plugin loader may register {path, Query} here; it is only used for error messages.
let currentModule = null;

class RelocBase {
  /** static const auto base = std::bit_cast<uintptr_t>(GetModuleHandle(nullptr)); */
  static GetImageBase() {
    throw new RelocationError('RelocBase::GetImageBase: a JS runtime has no game executable image (GetModuleHandle(nullptr))');
  }
}

/** Represent a native function, use this to relocate its address at runtime. */
class RelocFunc extends RelocBase {
  constructor(aOffset) {
    super();
    this.m_address = Number(aOffset) + RelocBase.GetImageBase();
  }
  /** inline operator T() const */
  toFunction() { return this.m_address; }
}

/** Represent a native pointer, use this to relocate its address at runtime. */
class RelocPtr extends RelocBase {
  constructor(aOffset) {
    super();
    this.m_address = Number(aOffset) + RelocBase.GetImageBase();
  }
  /** inline operator T() const { return *m_address; } */
  deref() { return this.m_address.value; }
  GetAddr() { return this.m_address; }
}

/** Represent a native virtual table, use this to relocate its address at runtime. */
class RelocVtbl extends RelocBase {
  constructor(aOffset) {
    super();
    this.m_address = Number(aOffset) + RelocBase.GetImageBase();
  }
  /** inline operator uintptr_t*() const */
  toPointer() { return this.m_address; }
}

class UniversalRelocBase {
  static Resolve(aHash) {
    aHash = aHash >>> 0;
    if (AddressResolverOverride.value('uint32_t')) {
      return AddressResolverOverride.get('uint32_t').Resolve(aHash);
    } else {
      const resolveFunc = UniversalRelocBase.GetAddressResolverFunction();
      const address = resolveFunc(aHash);
      if (address === 0 || address === null || address === undefined) {
        const name = AddressHashNameOf(aHash);
        UniversalRelocBase.ShowErrorAndTerminateProcess(
          'Failed to find the address for the hash (' + aHash + ') provided by the plugin.\n' +
          'This issue is likely caused by the mod using an incorrect or outdated hash.' +
          (name ? '\nThe hash is Detail::AddressHashes::' + name + ': an engine address that has no JS implementation (a JS runtime cannot call into the game executable).' : ''), 0);
      }
      return address;
    }
  }

  // ---- private in C++ ---------------------------------------------------------------------------------------
  /** GetModuleHandleW(L"RED4ext.dll") */
  static GetRED4extModule() {
    const handle = engine.module();
    if (!handle) {
      const msg =
        'The mod you are using could not locate the necessary module (i.e. RED4ext.dll) in the ' +
        'loaded modules, which is required by the mod to resolve addresses correctly.\n' +
        'This may occur if RED4ext is not properly loaded into the current process.\n' +
        '\n' +
        'Please ensure that RED4ext is correctly installed.\n' +
        '\n' +
        "If you are the mod's developer, verify that your mod was loaded by RED4ext. " +
        'Alternatively, you may need to provide your own address resolver.';
      UniversalRelocBase.ShowErrorAndTerminateProcess(msg, 0);
    }
    return handle;
  }

  /** GetProcAddress(handle, "RED4ext_ResolveAddress") */
  static InitializeAddressResolverFunction() {
    const procName = 'RED4ext_ResolveAddress';
    const handle = UniversalRelocBase.GetRED4extModule();
    const func = handle[procName];
    if (func === null || func === undefined) {
      const msg =
        'The mod you are using is unable to find the required address resolver function from RED4ext.\n' +
        'This may occur if RED4ext is not properly loaded, OR if the mod is incompatible with the current ' +
        'version of RED4ext.\n' +
        '\n' +
        'Please ensure that RED4ext is correctly installed AND that both RED4ext and the mod are ' +
        'up-to-date.';
      UniversalRelocBase.ShowErrorAndTerminateProcess(msg, 0);
    }
    return func;
  }

  /** `static const ResolveFunc_t func = InitializeAddressResolverFunction();` (not cached: strict mode can be toggled) */
  static GetAddressResolverFunction() {
    return UniversalRelocBase.InitializeAddressResolverFunction();
  }

  /** GetModuleHandleExW(FROM_ADDRESS, &UniversalRelocBase::Resolve): the plugin module, here the registered one. */
  static GetCurrentModuleHandle() {
    if (!currentModule) {
      const msg =
        'Unable to retrieve the handle for a plugin.\n' +
        'Normally, this issue should not happen.\n' +
        '\n' +
        'What you can do:\n' +
        '    1. Disable all mods.\n' +
        '    2. Enable them one by one.\n' +
        '    3. Start the game after each change to see if the issue happens again.\n' +
        '\n' +
        'For more detailed instructions on identifying the mod causing the issue, visit the following link:\n' +
        '    ' +
        'https://wiki.redmodding.org/cyberpunk-2077-modding/for-mod-users/' +
        'user-guide-troubleshooting#finding-the-broken-mod-bisecting\n' +
        '\n' +
        'By following these instructions, you can identify the mod causing the issue and report it to the mod ' +
        'author for further assistance.';
      throw new RelocationError(msg, 'RED4ext.SDK', 0);
    }
    return currentModule;
  }

  /** GetModuleFileNameW(handle, ...) */
  static GetCurrentModulePath() {
    const handle = UniversalRelocBase.GetCurrentModuleHandle();
    return typeof handle.path === 'string' ? handle.path : '';
  }

  /** GetProcAddress(handle, "Query") */
  static GetCurrentPluginQueryFunction() {
    const procName = 'Query';
    const handle = UniversalRelocBase.GetCurrentModuleHandle();
    const func = handle[procName];
    if (func === null || func === undefined) {
      const msg = "Could not get the 'Query' function for the current mod.\n" +
        'Normally, this issue should not happen.\n' +
        '\n' +
        "If you are the mod's developer, verify that your mod was loaded by RED4ext and " +
        "that it exports the 'Query' function needed for the mod to interact with " +
        'RED4ext. Alternatively, you may need to provide your own address resolver.';
      UniversalRelocBase.ShowErrorAndTerminateProcess(msg, 0, false);
    }
    return func;
  }

  static QueryCurrentPlugin(aPluginInfo) {
    const queryFunc = UniversalRelocBase.GetCurrentPluginQueryFunction();
    if (!queryFunc) return false;
    try {
      queryFunc(aPluginInfo);
    } catch (_) {
      return false;
    }
    return true;
  }

  static ShowErrorAndTerminateProcess(aMsg, aLastError, aQueryPluginInfo = true) {
    // Upstream asks Windows for the plugin module. Without a registered module there is nothing to query.
    const known = currentModule !== null;
    const path = known ? UniversalRelocBase.GetCurrentModulePath() : '';
    let pluginName = known ? stem(path) : 'Unknown plugin';
    let pluginVersion = 'Not available (Query was intentionally disabled)';
    if (aQueryPluginInfo && known) {
      const pluginInfo = new PluginInfo();
      const isQuerySuccessful = UniversalRelocBase.QueryCurrentPlugin(pluginInfo);
      if (isQuerySuccessful) {
        if (pluginInfo.name) pluginName = pluginInfo.name;
        pluginVersion = to_wstring(pluginInfo.version);
      } else {
        pluginVersion = 'Not available (Query failed)';
      }
    } else if (aQueryPluginInfo) pluginVersion = 'Not available (no plugin module registered)';

    const title = pluginName + ': Address Resolver';
    const msg = aMsg + '\n' +
      '-----------------------------\n' +
      'The mod has encountered a critical error while trying to resolve an address hash and needs to terminate ' +
      "the game's process to prevent unexpected behavior in the game.\n" +
      '-----------------------------\n' +
      'Here is some debug information that may help resolve or report the issue:\n' +
      '    - Error Code (Win32): ' + aLastError + '\n' +
      '    - Plugin: ' + pluginName + '\n' +
      '    - Version: ' + pluginVersion + '\n' +
      '    - Path: ' + path;
    // MessageBoxW(nullptr, msg, title, MB_ICONERROR | MB_OK); TerminateProcess(GetCurrentProcess(), 1);
    throw new RelocationError(msg, title, aLastError);
  }

  // ---- JS only ----------------------------------------------------------------------------------------------
  /** Registers the plugin module ({path, Query}) named in error messages; null clears it. */
  static SetCurrentModule(module) { currentModule = module || null; }
}

// std::filesystem::path::stem()
function stem(path) {
  const file = String(path).split(/[\\/]/).pop();
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(0, dot) : file;
}

/**
 * Represent a native function, use this to relocate its address at runtime.
 * `UniversalRelocFunc<T> func(hash); func(args...)` : the result is callable; `m_address` is the resolved function.
 */
function UniversalRelocFunc(aHash) {
  const m_address = UniversalRelocBase.Resolve(aHash);
  if (typeof m_address !== 'function') {
    throw new RelocationError('Address hash ' + (aHash >>> 0) + ' (' + (AddressHashNameOf(aHash) || 'unknown') + ') did not resolve to a function');
  }
  const func = (...args) => m_address(...args);
  func.m_address = m_address;
  return func;
}

/** Represent a native pointer, use this to relocate its address at runtime. */
class UniversalRelocPtr {
  constructor(aHash) {
    this.m_address = UniversalRelocBase.Resolve(aHash);
  }
  /** inline operator T() const { return *m_address; } : the value stored at the address */
  deref() { return isRef(this.m_address) ? this.m_address.value : this.m_address; }
  /** inline T* GetAddr() const */
  GetAddr() { return this.m_address; }
}

/** Represent a native virtual table, use this to relocate its address at runtime. */
class UniversalRelocVtbl {
  constructor(aHash) {
    this.m_address = UniversalRelocBase.Resolve(aHash);
  }
  /** inline operator uintptr_t*() const */
  toPointer() { return this.m_address; }
}

// member type aliases (`using` inside a class): type names of the layout registry
L.alias('UniversalRelocBase::QueryFunc_t', 'void(*)(v1::PluginInfo*)', 'UniversalRelocBase');
L.alias('UniversalRelocBase::ResolveFunc_t', 'std::uintptr_t(*)(std::uint32_t)', 'UniversalRelocBase');

module.exports = {RelocationError, RelocBase, RelocFunc, RelocPtr, RelocVtbl, UniversalRelocBase, UniversalRelocFunc, UniversalRelocPtr, UniversalRelocVtbl};
