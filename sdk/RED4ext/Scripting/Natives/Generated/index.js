'use strict';
// Loader for the translation of RED4ext.SDK include/RED4ext/Scripting/Natives/Generated/** (MIT, see
// docs/UPSTREAM-RED4ext-LICENSE.txt). This file is hand-written; data/*.js, chunks.js, overrides.js and manifest.js
// are produced by tools/sdk1to1/gen-natives.cjs, one record per upstream header.
//
// A generated header declares a struct, an enum, an RTTI bitfield, or it includes the hand-written header that
// replaces the reflection struct (an override). The same happens here:
//   - struct   -> a JS class (NAME / ALIAS statics, base class, value-initialised fields, layout metadata)
//   - enum     -> a frozen {Member: value} object (BigInt values for 64-bit enums)
//   - bitfield -> a JS class with one numeric field per bit and a static BITS table
//   - override -> the class exported by the translated hand-written module (sdk/RED4ext/Scripting/Natives/x.js)
// Classes are built on first use. Instances are plain JS objects: no game memory is read or written.
const L = require('../../../../runtime/layout.js');
const CHUNKS = require('./chunks.js');
const OVERRIDES = require('./overrides.js');
const MANIFEST = require('./manifest.js');

const records = new Map();    // qualified C++ name (ent::Entity) -> record
const aliases = new Map();    // `using` name (entEntity, Entity) -> qualified name
const byFile = new Map();     // header path below Generated/ without .hpp (ent/Entity) -> record
const namespaces = new Set(); // every namespace path that contains a declaration
const missingChunks = [];
let loaded = false;

function decode(row) {
  const kind = row[0], file = row[1];
  const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
  const ns = row[2] === 0 ? dir.split('/').join('::') : row[2];
  const name = row[3];
  const base = {file, ns, name, qualified: ns ? ns + '::' + name : name};
  if (kind === 'S') return Object.assign(base, {kind: 'struct', NAME: row[4], ALIAS: row[5] === 1 ? row[4] : row[5] || null, base: row[6] || null, align: row[7] || null,
    size: row[8], rawFields: row[9], usings: row[10], override: row[11] || null});
  if (kind === 'E') return Object.assign(base, {kind: 'enum', underlying: row[4], rawNames: row[5], rawValues: row[6], usings: row[7], engineName: row[8] || ns.split('::').join('') + name});
  if (kind === 'B') return Object.assign(base, {kind: 'bitfield', underlying: row[4], rawMembers: row[5], size: row[6], usings: row[7]});
  throw Error('Unknown generated record kind ' + kind);
}

function load() {
  if (loaded) return;
  loaded = true;
  for (const [chunk, thunk] of Object.entries(CHUNKS)) {
    let rows;
    try { rows = thunk(); }
    catch (e) { if (e && e.code === 'MODULE_NOT_FOUND') { missingChunks.push(chunk); continue; } throw e; } // a bundle may leave data modules out
    for (const row of rows) {
      const rec = decode(row);
      records.set(rec.qualified, rec);
      byFile.set(rec.file, rec);
      for (let ns = rec.ns; ns; ns = ns.includes('::') ? ns.slice(0, ns.lastIndexOf('::')) : '') namespaces.add(ns);
    }
  }
  for (const rec of records.values()) for (const a of rec.usings) if (a !== rec.qualified && !records.has(a) && !aliases.has(a)) aliases.set(a, rec.qualified);
}

// `off;name;type[;count[;align]]` joined by `|`
function fieldsOf(rec) {
  if (rec.fields) return rec.fields;
  const out = [];
  if (rec.rawFields) for (const part of rec.rawFields.split('|')) {
    const [off, name, type, count, align] = part.split(';');
    const f = {name, type, offset: parseInt(off, 16)};
    if (count) f.count = /^[0-9]+$/.test(count) ? Number(count) : count;
    if (align) f.align = Number(align);
    out.push(Object.freeze(f));
  }
  return rec.fields = Object.freeze(out);
}

function enumMembers(rec) {
  if (rec.members) return rec.members;
  const names = rec.rawNames ? rec.rawNames.split(',') : [];
  const spec = rec.rawValues;
  const wide = rec.underlying === 'int64_t' || rec.underlying === 'uint64_t';
  const members = Object.create(null);
  for (let k = 0, v = 0; k < names.length; k++) {
    if (typeof spec === 'number') v = spec + k;
    else if (spec[0] === 's') v = spec[k + 1];
    else v = k ? v + spec[k] : spec[0];
    members[names[k]] = wide ? BigInt(v) : Number(v);
  }
  return rec.members = Object.freeze(members);
}

function bitMembers(rec) {
  if (rec.bits) return rec.bits;
  const bits = [];
  let at = 0;
  for (const m of rec.rawMembers ? rec.rawMembers.split(',') : []) {
    const [name, width] = m.split(':');
    bits.push(Object.freeze({name, bit: at, width: width ? Number(width) : 1}));
    at += width ? Number(width) : 1;
  }
  return rec.bits = Object.freeze(bits);
}

const PRIM_SIZE = {int8_t: 1, uint8_t: 1, int16_t: 2, uint16_t: 2, int32_t: 4, uint32_t: 4, int64_t: 8, uint64_t: 8};

// Base classes that generated headers take from hand-written headers outside Natives/
// (#include <RED4ext/ISerializable.hpp>, <RED4ext/Scripting/IScriptable.hpp>, <RED4ext/GameEngine.hpp>).
const HAND_WRITTEN_BASES = {
  ISerializable: () => require('../../../ISerializable.js'),
  IScriptable: () => require('../../IScriptable.js'),
  CGameEngine: () => require('../../../GameEngine.js'),
  BaseGameEngine: () => require('../../../GameEngine.js'),
};

// What the generated struct headers include from outside Natives/ besides those base classes (CName.hpp,
// NativeTypes.hpp, Handle.hpp, Containers/DynArray.hpp, Containers/StaticArray.hpp, SystemUpdate.hpp). The records
// do not keep the include list of each header, so these load together, with the first struct that is asked for.
const INCLUDED = [
  () => require('../../../CName.js'),
  () => require('../../../NativeTypes.js'),
  () => require('../../../Handle.js'),
  () => require('../../../Containers/DynArray.js'),
  () => require('../../../Containers/StaticArray.js'),
  () => require('../../../SystemUpdate.js'),
];
let included = false;
function include() {
  if (included) return;
  included = true;
  for (const thunk of INCLUDED) { try { thunk(); } catch (e) { if (!e || e.code !== 'MODULE_NOT_FOUND') throw e; } } // a bundle may leave a module out
}

function buildClass(rec, entry) {
  let Base = null;
  if (rec.kind === 'struct' && rec.base) {
    let be = L.resolve(rec.base, rec.ns);
    if (!be && HAND_WRITTEN_BASES[rec.base]) {
      try { HAND_WRITTEN_BASES[rec.base](); } catch (e) { if (!e || e.code !== 'MODULE_NOT_FOUND') throw e; } // a bundle may leave the module out
      be = L.resolve(rec.base, rec.ns);
    }
    if (!be || be.kind !== 'struct' || !be.cls) throw new L.LayoutError(rec.qualified + ': base class ' + rec.base + ' is not available (its module is not loaded)');
    Base = be.cls;
  }
  // A struct without a base class is a value type: it gets clone(), the implicit copy constructor (derived structs
  // inherit it). Classes that derive from ISerializable are held through handles and pointers and have none.
  const holder = Base
    ? {[rec.name]: class extends Base { constructor() { super(); L.zeroInit(this, holder[rec.name]); } }}
    : {[rec.name]: class { constructor() { L.zeroInit(this, holder[rec.name]); } clone() { return L.cloneOf(this); } }};
  const cls = holder[rec.name];
  if (rec.kind === 'struct') {
    Object.defineProperty(cls, 'NAME', {value: rec.NAME, enumerable: true});
    Object.defineProperty(cls, 'ALIAS', {value: rec.ALIAS, enumerable: true});
  } else Object.defineProperty(cls, 'BITS', {value: Object.freeze(Object.fromEntries(bitMembers(rec).map(b => [b.name, b.bit]))), enumerable: true});
  L.bindClass(cls, entry);
  return cls;
}

function structEntry(rec, spec) {
  const entry = {kind: 'struct', name: rec.qualified, scope: rec.ns, params: null, generated: true, spec};
  let cls = null;
  Object.defineProperty(entry, 'cls', {enumerable: true, configurable: true, get() { return cls || (cls = buildClass(rec, entry)); }});
  return entry;
}

function entryFor(rec) {
  if (rec.entry) return rec.entry;
  if (rec.kind === 'enum') {
    const size = PRIM_SIZE[rec.underlying];
    return rec.entry = {kind: 'enum', name: rec.qualified, scope: rec.ns, size, align: size, zero: size === 8 ? 'i64' : 'i32', underlying: rec.underlying,
      members: enumMembers(rec), engineName: rec.engineName, generated: true};
  }
  if (rec.kind === 'bitfield') {
    const fields = {};
    for (const b of bitMembers(rec)) fields[b.name] = rec.underlying + ':' + b.width;
    return rec.entry = structEntry(rec, {size: rec.size, fields});
  }
  include();
  if (rec.override && rec.overrideState === undefined) {
    // The generated header is `#include <RED4ext/Scripting/Natives/x.hpp>` + RED4EXT_ASSERT_SIZE(T, size).
    rec.overrideState = 'loading';
    const thunk = OVERRIDES[rec.override];
    if (thunk) { try { thunk(); } catch (e) { if (!e || e.code !== 'MODULE_NOT_FOUND') throw e; } }
    const hand = L.registry.get(rec.qualified);
    if (hand && !hand.generated) {
      rec.overrideState = 'loaded';
      rec.entry = hand;
      L.RED4EXT_ASSERT_SIZE(hand.cls || rec.qualified, rec.size);
      return hand;
    }
    rec.overrideState = 'missing'; // not translated or left out of a bundle: fall back to the reflection struct
  }
  const fields = {};
  for (const f of fieldsOf(rec)) fields[f.name] = f;
  const entry = structEntry(rec, {base: rec.base || undefined, align: rec.align || undefined, size: rec.size, fields});
  if (rec.override) entry.reflectionOnly = true;
  if (rec.overrideState !== 'loading') rec.entry = entry;
  return entry;
}

L.provider(name => {
  load();
  const rec = records.get(name);
  if (rec) return entryFor(rec);
  const target = aliases.get(name);
  return target ? {kind: 'alias', name, scope: '', target, params: null, generated: true} : undefined;
});

const recordOf = name => {
  load();
  const n = String(name).replace(/^::/, '').replace(/^RED4ext::/, '');
  return records.get(n) || records.get(aliases.get(n)) || null;
};

/**
 * The declaration with this C++ name (`ent::Entity`), `using` name (`entEntity`, `Entity`) or, for enums, engine
 * name: a class for structs and bitfields, a frozen members object for enums. null when the SDK has no such name.
 */
function get(name) {
  const rec = recordOf(name);
  if (!rec) return null;
  const e = entryFor(rec);
  return e.kind === 'enum' ? e.members : e.cls;
}
const has = name => !!recordOf(name);

/** Plain data of one declaration, as the upstream header states it. */
function describe(name) {
  const rec = recordOf(name);
  if (!rec) return null;
  const out = {kind: rec.kind, header: 'RED4ext/Scripting/Natives/Generated/' + rec.file + '.hpp', namespace: rec.ns, name: rec.name, qualified: rec.qualified, usings: rec.usings.slice()};
  if (rec.kind === 'struct') Object.assign(out, {NAME: rec.NAME, ALIAS: rec.ALIAS, base: rec.base, align: rec.align, size: rec.size,
    override: rec.override ? 'RED4ext/Scripting/Natives/' + rec.override + '.hpp' : null, fields: fieldsOf(rec).map(f => Object.assign({}, f))});
  else if (rec.kind === 'enum') Object.assign(out, {underlying: rec.underlying, engineName: rec.engineName, members: Object.assign({}, enumMembers(rec))});
  else Object.assign(out, {underlying: rec.underlying, size: rec.size, bits: bitMembers(rec).map(b => Object.assign({}, b))});
  return out;
}

/** What `#include <RED4ext/Scripting/Natives/Generated/<path>.hpp>` declares: {qualifiedName: value, ...usings}. */
function header(path) {
  load();
  const rec = byFile.get(String(path).replace(/\\/g, '/').replace(/^RED4ext\/Scripting\/Natives\/Generated\//, '').replace(/\.hpp$/, ''));
  if (!rec) return null;
  const value = get(rec.qualified);
  const out = {[rec.qualified]: value};
  for (const a of rec.usings) out[a] = value;
  return out;
}

const names = () => { load(); return [...records.keys()]; };
const headers = () => { load(); return [...byFile.keys()]; };
const hasNamespace = ns => { load(); return namespaces.has(ns); };
const stats = () => { load(); return {manifest: MANIFEST, loaded: records.size, aliases: aliases.size, namespaces: namespaces.size, missingChunks: missingChunks.slice()}; };

module.exports = {get, has, describe, header, names, headers, hasNamespace, stats, manifest: MANIFEST};
