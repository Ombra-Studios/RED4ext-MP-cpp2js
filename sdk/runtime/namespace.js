'use strict';
// namespace RED4ext as one JS object, filled the way `#include` fills it.
//
// Every translated module exports the declarations of its own header ({CName}, {rtti: {IType}}, ...). In C++ a
// header also brings the declarations of the headers it includes, all in one namespace. include(header) does that
// here: it loads the module of the header and of every header it includes (sdk/RED4ext/headers.js keeps the
// include lines of the SDK) and merges their exports into the object `RED4ext`:
//   include('CName')                                    RED4ext.CName
//   include('<RED4ext/RTTI/IType.hpp>')                 RED4ext.rtti.IType
//   include('Scripting/Natives/Generated/ent/Entity')   RED4ext.ent.Entity and its `using` names RED4ext.entEntity
// Nested namespaces (rtti, Memory, Detail, game, ...) are nested objects. A header is included once (#pragma once).
// Keys that start with `$` are not C++ names of namespace RED4ext and stay with their module, except `$global`:
// declarations of the global namespace are collected in RED4ext.$global.
// Two headers that give one name two different values are an error at include time, never a silent overwrite.
//
// A generated header declares its own struct, enum or bitfield (and loads the hand-written module when it is an
// override). The headers a generated header includes upstream are followed when it is reached from a hand-written
// header (headers.js lists them); including a generated header directly declares that header alone.
const HEADERS = require('../RED4ext/headers.js');

const GENERATED = 'Scripting/Natives/Generated/';
const RED4ext = {};
const included = new Set();
const origin = new Map(); // qualified name -> the header that declared it
const lower = new Map(Object.keys(HEADERS).map(h => [h.toLowerCase(), h]));

let generatedIndex = null;
const Generated = () => generatedIndex || (generatedIndex = require('../RED4ext/Scripting/Natives/Generated/index.js'));

// A nested namespace is a plain object that is not frozen; enums and other constant tables are frozen.
const isNamespace = v => v !== null && typeof v === 'object' && !Object.isFrozen(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

function declare(target, key, value, scope, header) {
  const name = scope + key;
  if (isNamespace(value)) {
    if (!Object.prototype.hasOwnProperty.call(target, key)) target[key] = {};
    else if (!isNamespace(target[key])) throw new Error('RED4ext::' + name + ' is a namespace in ' + header + ' and a declaration in ' + origin.get(name));
    for (const k of Object.keys(value)) if (k[0] !== '$') declare(target[key], k, value[k], name + '::', header);
    return;
  }
  if (Object.prototype.hasOwnProperty.call(target, key)) {
    if (target[key] === value) return;
    throw new Error('RED4ext::' + name + ' is declared by ' + (origin.get(name) || 'a namespace') + ' and, with another value, by ' + header);
  }
  target[key] = value;
  origin.set(name, header);
}

function merge(exported, header) {
  if (exported === null || typeof exported !== 'object') throw new Error('The module of ' + header + ' does not export an object');
  for (const key of Object.keys(exported)) {
    if (key === '$global') { declare(RED4ext, '$global', Object.assign({}, exported.$global), '', header); continue; }
    if (key[0] === '$') continue;
    declare(RED4ext, key, exported[key], '', header);
  }
}

/** 'CName', 'RED4ext/CName.hpp', '<RED4ext/CName.hpp>' -> 'CName' (with the spelling of the SDK directory names) */
function headerName(aHeader) {
  let h = String(aHeader).trim().replace(/^<|>$/g, '').replace(/\\/g, '/').replace(/^RED4ext\//, '').replace(/\.hpp$/, '').replace(/-inl$/, '');
  if (h === 'RED4ext') return h;
  if (h.toLowerCase().startsWith(GENERATED.toLowerCase())) return GENERATED + h.slice(GENERATED.length);
  return lower.get(h.toLowerCase()) || h;
}

/**
 * `#include <RED4ext/aHeader.hpp>`: declares what the header declares, and what the headers it includes declare,
 * in the RED4ext object. Returns that object. An unknown header is an error.
 */
function include(aHeader) {
  const header = headerName(aHeader);
  if (included.has(header)) return RED4ext;
  if (header === 'RED4ext') {
    included.add(header);
    try { require('../RED4ext/RED4ext.js'); } catch (e) { included.delete(header); throw e; }
    return RED4ext;
  }
  if (header.startsWith(GENERATED)) {
    const declared = Generated().header(header.slice(GENERATED.length));
    if (!declared) throw new Error('RED4ext.SDK has no header <RED4ext/' + header + '.hpp>');
    included.add(header);
    const [qualified] = Object.keys(declared);
    const info = Generated().describe(qualified);
    if (info && info.override) include(info.override); // the generated header is `#include <RED4ext/Scripting/Natives/x.hpp>`
    for (const [name, value] of Object.entries(declared)) {
      const path = name.split('::');
      let target = RED4ext, scope = '';
      for (const ns of path.slice(0, -1)) {
        if (!Object.prototype.hasOwnProperty.call(target, ns)) target[ns] = {};
        else if (!isNamespace(target[ns])) throw new Error('RED4ext::' + scope + ns + ' is a namespace in ' + header + ' and a declaration in ' + origin.get(scope + ns));
        target = target[ns]; scope += ns + '::';
      }
      declare(target, path[path.length - 1], value, scope, header);
    }
    return RED4ext;
  }
  const entry = HEADERS[header];
  if (!entry) throw new Error('RED4ext.SDK has no header <RED4ext/' + header + '.hpp>');
  included.add(header);
  const exported = entry.load();
  for (const dependency of entry.includes) include(dependency);
  for (const dependency of entry.generated) include(GENERATED + dependency);
  merge(exported, header);
  return RED4ext;
}

/**
 * What the module of a header exports: the declarations of that header alone and its JS-only helpers (`$js`),
 * the value `require('sdk/RED4ext/<header>.js')` gives. Nothing is declared in the RED4ext object.
 */
function moduleOf(aHeader) {
  const header = headerName(aHeader);
  if (header === 'RED4ext') return require('../RED4ext/RED4ext.js');
  if (header.startsWith(GENERATED)) {
    const declared = Generated().header(header.slice(GENERATED.length));
    if (!declared) throw new Error('RED4ext.SDK has no header <RED4ext/' + header + '.hpp>');
    return declared;
  }
  const entry = HEADERS[header];
  if (!entry) throw new Error('RED4ext.SDK has no header <RED4ext/' + header + '.hpp>');
  return entry.load();
}

module.exports = {
  /** namespace RED4ext: the declarations of every header included so far */
  RED4ext,
  include,
  moduleOf,
  /** The headers included so far, in the order they were first reached. */
  included: () => [...included],
  isIncluded: aHeader => included.has(headerName(aHeader)),
  /** Every hand-written header of the SDK that include() knows (generated headers: see Generated.headers()). */
  headers: () => Object.keys(HEADERS),
  /** The header that declared RED4ext::<qualified name>, or null. */
  declaredBy: aName => origin.get(String(aName).replace(/^::/, '').replace(/^RED4ext::/, '')) || null,
};
