#!/usr/bin/env node
'use strict';
// Build-time translator for RED4ext.SDK include/RED4ext/Scripting/Natives/Generated (10 189 headers generated
// from the game's reflection data). Usage:
//   node tools/sdk1to1/gen-natives.cjs <path-to-RED4ext.SDK> [--out sdk/RED4ext/Scripting/Natives/Generated]
// Reads header text only. Nothing from the SDK is compiled, executed or evaluated.
//
// Every header declares exactly one of:
//   - a struct (namespace, base, NAME / ALIAS constants, fields with their offset comment, RED4EXT_ASSERT_SIZE,
//     `using` aliases);
//   - an enum class (members and values);
//   - an RTTI bitfield: a struct of one-bit members of one integer type (no NAME constant);
//   - an override: `#include <RED4ext/Scripting/Natives/x.hpp>` (a hand-written header) plus the size assert, with
//     the reflection struct kept in a block comment.
// Each becomes one record, structure for structure. Records are grouped in one data module per top-level
// directory (data/<dir>.js, data/_root.js for headers directly in Generated/). sdk/RED4ext/Scripting/Natives/
// Generated/index.js turns records into classes and enum objects on demand.
const fs = require('node:fs');
const path = require('node:path');
const {scan} = require('./scan.cjs');
const enumGen = require('../gen-native-enums.cjs');

const GENERATED = ['include', 'RED4ext', 'Scripting', 'Natives', 'Generated'];
const MAX_FILES = 20000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const enumGen_TYPES = ['int8_t', 'int16_t', 'int32_t', 'int64_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t'];
const NATIVES_INCLUDE = /^RED4ext\/Scripting\/Natives\/(?!Generated\/)([A-Za-z0-9_./-]+)\.hpp$/;

function fail(file, message) {
  const error = Error(file + ': ' + message);
  error.code = 'SDK1TO1_GENERATED_PARSE';
  throw error;
}

const stringConst = (rec, name, file) => {
  const c = rec.constants.find(x => x.name === name);
  if (!c) return null;
  if (c.init === 'NAME' && name === 'ALIAS') return 1;
  try { const v = JSON.parse(c.init); if (typeof v === 'string') return v; } catch (_) { /* not a literal */ }
  fail(file, 'unsupported ' + name + ' constant: ' + c.init);
};

// `off;name;type[;count[;align]]` joined by `|` (none of these characters occurs in a C++ type spelling).
function encodeFields(rec, file) {
  return rec.fields.map(f => {
    if (f.offset === null) fail(file, 'field ' + f.name + ' has no offset comment');
    if (!f.name || /[;|]/.test(f.name + f.type + (f.count || ''))) fail(file, 'unsupported field ' + f.name);
    if (f.bits !== null) fail(file, 'bit-field ' + f.name + ' in a generated header');
    const parts = [f.offset.toString(16).toUpperCase(), f.name, f.type];
    if (f.count !== null || f.align !== null) parts.push(f.count === null ? '' : (f.countValue !== null ? String(f.countValue) : f.count));
    if (f.align !== null) parts.push(String(f.align));
    return parts.join(';');
  }).join('|');
}

// The reflection struct of an override header lives in the last block comment.
function commentedSource(text) {
  const start = text.lastIndexOf('/*'), end = text.lastIndexOf('*/');
  return start >= 0 && end > start ? text.slice(start + 2, end) : null;
}

/** Parses one generated header. `rel` is the path below Generated/ without `.hpp` (forward slashes). */
function parseGenerated(text, rel) {
  const file = rel + '.hpp';
  const o = scan(text, file);
  if (o.problems.length) fail(file, o.problems[0].message);
  const dirNs = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')).split('/').join('::') : '';
  const strip = s => s.replace(/^RED4ext(?:::|$)/, '');
  const usingsOf = (qualified, shortName) => o.aliases.filter(a => !a.owner && strip(a.scope) === '' &&
    (a.target === qualified || a.target === shortName && !qualified.includes('::'))).map(a => a.name);

  if (o.structs.length === 1 && !o.enums.length) {
    const s = o.structs[0];
    const ns = strip(s.scope);
    const qualified = ns ? ns + '::' + s.name : s.name;
    const sizes = o.asserts.filter(a => a.kind === 'size');
    if (sizes.length !== 1 || sizes[0].value === null) fail(file, 'expected exactly one RED4EXT_ASSERT_SIZE');
    if (sizes[0].type !== s.name && sizes[0].type !== qualified) fail(file, 'size assert names ' + sizes[0].type);
    if (s.bases.length > 1) fail(file, 'multiple bases');
    if (s.methods.length || s.nested.length || s.template) fail(file, 'unexpected members in generated struct ' + s.name);
    const NAME = stringConst(s, 'NAME', file);
    if (typeof NAME !== 'string') {
      // An RTTI bitfield: a struct of bit-fields of one integer type; the comment of a member is its bit index.
      const under = s.fields.length ? s.fields[0].type : null;
      if (!under || !enumGen_TYPES.includes(under) || s.bases.length || s.align) fail(file, 'struct without NAME that is not a bit-field struct');
      let bit = 0;
      const members = s.fields.map(m => {
        const index = /^[0-9]+$/.test(m.comment || '') ? Number(m.comment) : null;
        if (m.type !== under || m.bits === null || m.bits < 1 || index !== bit) fail(file, 'unsupported bit-field member ' + m.name);
        bit += m.bits;
        return m.bits === 1 ? m.name : m.name + ':' + m.bits;
      });
      if (bit > sizes[0].value * 8) fail(file, 'bit-field struct larger than its asserted size');
      return {kind: 'B', file: rel, ns, dirNs, name: s.name, qualified, underlying: under, members: members.join(','), size: sizes[0].value, usings: usingsOf(qualified, s.name)};
    }
    return {kind: 'S', file: rel, ns, dirNs, name: s.name, qualified, NAME, ALIAS: stringConst(s, 'ALIAS', file) || 0, base: s.bases[0] || 0, align: s.align || 0,
      size: sizes[0].value, fields: encodeFields(s, file), usings: usingsOf(qualified, s.name), override: 0};
  }
  if (o.enums.length === 1 && !o.structs.length) {
    const parsed = enumGen.parseHeader(text, 'Generated/' + file);
    if (parsed.length !== 1) fail(file, 'expected one enum');
    const e = o.enums[0], p = parsed[0];
    const ns = strip(e.scope);
    const qualified = ns ? ns + '::' + e.name : e.name;
    return {kind: 'E', file: rel, ns, dirNs, name: e.name, qualified, underlying: p.type, names: p.members.map(m => m[0]).join(','),
      values: enumGen.encodeValues(p.members), usings: usingsOf(qualified, e.name), engineName: p.name};
  }
  if (!o.structs.length && !o.enums.length) {
    const inc = o.includes.map(x => NATIVES_INCLUDE.exec(x)).filter(Boolean);
    if (inc.length !== 1) fail(file, 'expected exactly one hand-written include, found ' + inc.length);
    const sizes = o.asserts.filter(a => a.kind === 'size');
    if (sizes.length !== 1 || sizes[0].value === null) fail(file, 'expected exactly one RED4EXT_ASSERT_SIZE');
    const src = commentedSource(text);
    const c = src ? scan(src, file + '#comment') : null;
    if (!c || c.structs.length !== 1) fail(file, 'override without a commented reflection struct');
    const s = c.structs[0];
    const ns = strip(s.scope);
    const qualified = ns ? ns + '::' + s.name : s.name;
    if (strip(sizes[0].type) !== qualified) fail(file, 'size assert names ' + sizes[0].type + ', the reflection struct is ' + qualified);
    const csize = c.asserts.filter(a => a.kind === 'size');
    if (csize.length !== 1 || csize[0].value !== sizes[0].value) fail(file, 'reflection size differs from the asserted size');
    const NAME = stringConst(s, 'NAME', file);
    if (typeof NAME !== 'string') fail(file, 'struct without NAME');
    return {kind: 'S', file: rel, ns, dirNs, name: s.name, qualified, NAME, ALIAS: stringConst(s, 'ALIAS', file) || 0, base: s.bases[0] || 0, align: s.align || 0,
      size: sizes[0].value, fields: encodeFields(s, file), usings: usingsOf(qualified, s.name), override: inc[0][1]};
  }
  fail(file, 'unsupported generated header shape (' + o.structs.length + ' structs, ' + o.enums.length + ' enums)');
}

// Record rows. Struct: ['S', file, ns|0, name, NAME, ALIAS|1|0, base|0, align, size, fields, usings, override|0]
//              Enum:   ['E', file, ns|0, name, underlying, names, values, usings, engineName|0]
//              Bits:   ['B', file, ns|0, name, underlying, members, size, usings]   (members: `name` or `name:width`)
// ns is 0 when it equals the directory of the file (AI/behavior/X.hpp -> AI::behavior), which is the rule.
function encodeRecord(r) {
  const ns = r.ns === r.dirNs ? 0 : r.ns;
  if (r.kind === 'S') return ['S', r.file, ns, r.name, r.NAME, r.ALIAS, r.base, r.align, r.size, r.fields, r.usings, r.override];
  if (r.kind === 'B') return ['B', r.file, ns, r.name, r.underlying, r.members, r.size, r.usings];
  const rule = r.ns.split('::').join('') + r.name;
  return ['E', r.file, ns, r.name, r.underlying, r.names, r.values, r.usings, r.engineName === rule ? 0 : r.engineName];
}

function walk(root) {
  const files = [];
  (function visit(dir, rel) {
    for (const entry of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, entry);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) visit(full, rel ? rel + '/' + entry : entry);
      else if (st.isFile() && entry.endsWith('.hpp')) {
        if (files.length >= MAX_FILES) throw Error('more than ' + MAX_FILES + ' headers under ' + root);
        if (st.size > MAX_FILE_BYTES) throw Error(full + ': header larger than 2 MiB');
        files.push([full, (rel ? rel + '/' : '') + entry.slice(0, -4)]);
      }
    }
  })(root, '');
  return files;
}

const HEADER = commit => '// Generated by tools/sdk1to1/gen-natives.cjs from RED4ext.SDK include/RED4ext/Scripting/Natives/Generated\n' +
  '// (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt). Do not edit.\n// Upstream commit: ' + (commit || 'unknown') + '\n\'use strict\';\n';

/** Returns {files: Map(relative output path -> text), stats}. */
function generate(sdkRoot) {
  const root = path.join(sdkRoot, ...GENERATED);
  if (!fs.existsSync(root)) throw Error('Generated headers not found: ' + root);
  const commit = enumGen.readCommit(sdkRoot);
  const records = walk(root).map(([full, rel]) => parseGenerated(fs.readFileSync(full, 'utf8'), rel));
  const chunks = new Map();
  const qualified = new Map(), collisions = [];
  let structs = 0, enums = 0, bitfields = 0, overrides = 0, fields = 0, nsExceptions = 0;
  for (const r of records) {
    if (qualified.has(r.qualified)) throw Error('duplicate declaration ' + r.qualified + ' in ' + qualified.get(r.qualified) + ' and ' + r.file);
    qualified.set(r.qualified, r.file);
    const chunk = r.file.includes('/') ? r.file.slice(0, r.file.indexOf('/')) : '_root';
    if (!/^[A-Za-z0-9_]+$/.test(chunk)) throw Error('unsupported directory name ' + chunk);
    if (!chunks.has(chunk)) chunks.set(chunk, []);
    chunks.get(chunk).push(r);
    if (r.kind === 'S') { structs++; if (r.override) overrides++; fields += r.fields ? r.fields.split('|').length : 0; } else if (r.kind === 'B') bitfields++; else enums++;
    if (r.ns !== r.dirNs) nsExceptions++;
  }
  // `using` names are declared in namespace RED4ext; two headers may declare the same one (never included together).
  const aliasOwner = new Map();
  for (const r of records) for (const a of r.usings) {
    if (qualified.has(a) && a !== r.qualified) collisions.push(a + ': alias of ' + r.qualified + ' and declaration in ' + qualified.get(a));
    else if (aliasOwner.has(a) && aliasOwner.get(a) !== r.qualified) collisions.push(a + ': ' + aliasOwner.get(a) + ' and ' + r.qualified);
    else aliasOwner.set(a, r.qualified);
  }
  const files = new Map();
  const names = [...chunks.keys()].sort();
  for (const name of names) {
    const rows = chunks.get(name).map(r => JSON.stringify(encodeRecord(r)));
    files.set('data/' + name + '.js', HEADER(commit) + 'module.exports = [\n' + rows.join(',\n') + '\n];\n');
  }
  files.set('chunks.js', HEADER(commit) + '// One lazy loader per data module (static require strings, so a bundler can include or drop each one).\n' +
    'module.exports = {\n' + names.map(n => '  ' + JSON.stringify(n) + ': () => require(' + JSON.stringify('./data/' + n + '.js') + ')').join(',\n') + '\n};\n');
  const overrideNames = [...new Set(records.filter(r => r.kind === 'S' && r.override).map(r => r.override))].sort();
  files.set('overrides.js', HEADER(commit) + '// Hand-written headers that replace a generated struct (the generated header only includes them).\n' +
    'module.exports = {\n' + overrideNames.map(n => '  ' + JSON.stringify(n) + ': () => require(' + JSON.stringify('../' + n + '.js') + ')').join(',\n') + '\n};\n');
  const stats = {headers: records.length, structs, enums, bitfields, overrides, fields, chunks: names.length, nsExceptions, aliasCollisions: collisions.length, commit};
  files.set('manifest.js', HEADER(commit) + 'module.exports = Object.freeze(' + JSON.stringify({sdk: 'RED4ext.SDK', license: 'MIT', commit, generator: 'tools/sdk1to1/gen-natives.cjs',
    headers: records.length, structs, enums, bitfields, overrides, fields, chunks: names}) + ');\n');
  stats.bytes = [...files.values()].reduce((n, t) => n + Buffer.byteLength(t), 0);
  return {files, stats, collisions};
}

function main(argv) {
  const args = argv.slice();
  let out = path.join(__dirname, '..', '..', 'sdk', 'RED4ext', 'Scripting', 'Natives', 'Generated'), sdk = null;
  while (args.length) {
    const a = args.shift();
    if (a === '--out') { out = args.shift(); if (!out) throw Error('--out needs a path'); }
    else if (!sdk) sdk = a;
    else throw Error('unexpected argument ' + a);
  }
  if (!sdk) throw Error('usage: node tools/sdk1to1/gen-natives.cjs <path-to-RED4ext.SDK> [--out sdk/RED4ext/Scripting/Natives/Generated]');
  const {files, stats} = generate(path.resolve(sdk));
  out = path.resolve(out);
  fs.mkdirSync(path.join(out, 'data'), {recursive: true});
  // Remove data modules of directories that no longer exist upstream; other files in the folder are left alone.
  for (const f of fs.readdirSync(path.join(out, 'data'))) if (f.endsWith('.js') && !files.has('data/' + f)) fs.unlinkSync(path.join(out, 'data', f));
  for (const [rel, text] of files) enumGen.writeAtomic(path.join(out, ...rel.split('/')), text);
  console.log(Object.entries(stats).map(([k, v]) => k + '=' + (v === null ? 'unknown' : v)).join(' '));
  return 0;
}

module.exports = {parseGenerated, encodeRecord, generate, main};
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error(String(e && e.message || e)); process.exitCode = 1; }
}
