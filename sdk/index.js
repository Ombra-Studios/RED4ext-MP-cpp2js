'use strict';
// Entry point of the 1:1 translation of RED4ext.SDK (this file has no upstream counterpart; see docs/SDK-1TO1.md).
//
//   const sdk = require('.../sdk');
//   const RED4ext = sdk.RED4ext;                  // #include <RED4ext/RED4ext.hpp>: namespace RED4ext as an object
//   sdk.include('GpuApi/Buffer');                 // any other header, as in C++: its names join the same object
//   sdk.include('Scripting/Natives/Generated/ent/Entity');
//   sdk.Generated.get('gameObject');              // a generated declaration by name, without including anything
// Every header is also a module of its own (sdk/RED4ext/<header>.js) that exports what that header declares.
const namespace = require('./runtime/namespace.js');

module.exports = {
  /** namespace RED4ext after `#include <RED4ext/RED4ext.hpp>` (loaded on first use). */
  get RED4ext() { return require('./RED4ext/RED4ext.js'); },
  /** `#include <RED4ext/header.hpp>`: returns the RED4ext namespace object. */
  include: namespace.include,
  /** What the module of one header exports (its own declarations and its `$js` helpers), without including it. */
  moduleOf: namespace.moduleOf,
  /** The headers included so far. */
  included: namespace.included,
  /** Every hand-written header that can be included. */
  headers: namespace.headers,
  /** The header that declared a qualified name ('rtti::IType'), or null. */
  declaredBy: namespace.declaredBy,
  /** The translation unit src/Scripting/Natives.cpp: includes every native header it lists. */
  includeNatives() { require('./RED4ext/Scripting/Natives.js'); return namespace.RED4ext; },
  /** The generated natives by name: get(name), has(name), describe(name), header(path), names(), headers(). */
  get Generated() { return require('./RED4ext/Scripting/Natives/Generated/index.js'); },
  /** The JS-only support code of the translation. */
  runtime: {
    get layout() { return require('./runtime/layout.js'); },       // sizeof / offsetof / the translated asserts
    get engine() { return require('./runtime/engine.js'); },       // JS implementations behind engine address hashes
    get bytes() { return require('./runtime/bytes.js'); },         // typed pointers and struct views over real bytes
    get memory() { return require('./runtime/memory.js'); },       // memory blocks and addresses
    get ref() { return require('./runtime/ref.js'); },             // references and pointers to values
    get value() { return require('./runtime/value.js'); },         // copy, assign, compare, placement new
    get ints() { return require('./runtime/ints.js'); },           // fixed-width integer arithmetic
    get cstr() { return require('./runtime/cstr.js'); },           // `char` buffers and C strings
    get stl() { return require('./runtime/stl.js'); },             // std::set, std::map, stream formatting
    get printf() { return require('./runtime/printf.js'); },       // printf-style formatting
    get overload() { return require('./runtime/overload.js'); },   // overload sets that span headers
    get namespace() { return namespace; },
  },
};
