#!/usr/bin/env node
'use strict';
// Build-time index of the hand-written headers of RED4ext.SDK and of src/Scripting/Natives.cpp. Usage:
//   node tools/sdk1to1/gen-headers.cjs <path-to-RED4ext.SDK> [--out sdk/RED4ext] [--check]
// Reads the `#include <RED4ext/...>` lines of the SDK; nothing from the SDK is compiled, executed or evaluated.
//
// It writes two modules:
//   sdk/RED4ext/headers.js            one entry per hand-written header (all of include/RED4ext except
//                                     Scripting/Natives/Generated and RED4ext.hpp itself): the module that
//                                     translates it and the headers it includes. runtime/namespace.js uses it to
//                                     give `#include` its C++ meaning (the names of included headers come along).
//   sdk/RED4ext/Scripting/Natives.js  the translation of src/Scripting/Natives.cpp, a file that only includes
//                                     headers.
// Every hand-written header must have its translated module (X.hpp -> X.js): a missing one is an error.
// With --check nothing is written: the exit code says whether the two modules on disk are up to date.
const fs = require('node:fs');
const path = require('node:path');
const enumGen = require('../gen-native-enums.cjs');

const GENERATED = 'Scripting/Natives/Generated/';
const MAX_FILES = 20000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

function listHeaders(includeRoot) {
  const headers = [];
  (function visit(dir, rel) {
    for (const entry of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, entry);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) visit(full, rel ? rel + '/' + entry : entry);
      else if (st.isFile() && entry.endsWith('.hpp') && !entry.endsWith('-inl.hpp')) {
        if (headers.length >= MAX_FILES) throw Error('more than ' + MAX_FILES + ' headers under ' + includeRoot);
        headers.push((rel ? rel + '/' : '') + entry.slice(0, -4));
      }
    }
  })(includeRoot, '');
  return headers;
}

function readText(file) {
  const st = fs.statSync(file);
  if (st.size > MAX_FILE_BYTES) throw Error(file + ': larger than 4 MiB');
  return fs.readFileSync(file, 'utf8');
}

// `#include <RED4ext/X.hpp>` lines of a source text, block comments removed (override headers keep the reflection
// struct, with its includes, in a comment). X-inl.hpp counts as X.
function includeLines(text) {
  const out = [];
  for (const m of text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^[ \t]*#[ \t]*include[ \t]*<RED4ext\/([^>\r\n]+)\.hpp>/gm)) out.push(m[1].replace(/-inl$/, ''));
  return out;
}

/** Returns {files: Map(path relative to the output directory -> text), stats}. */
function generate(sdkRoot, jsRoot) {
  const includeRoot = path.join(sdkRoot, 'include', 'RED4ext');
  if (!fs.existsSync(includeRoot)) throw Error('SDK headers not found: ' + includeRoot);
  const commit = enumGen.readCommit(sdkRoot);
  const all = listHeaders(includeRoot);
  // the SDK spells one directory in two cases (<RED4ext/rtti/IType.hpp> for RTTI/IType.hpp): Windows does not care
  const byLower = new Map(all.map(h => [h.toLowerCase(), h]));
  const cache = new Map();
  const includesOf = header => {
    if (cache.has(header)) return cache.get(header);
    const out = [];
    for (const suffix of ['.hpp', '-inl.hpp']) {
      const file = path.join(includeRoot, header + suffix);
      if (!fs.existsSync(file)) continue;
      for (const inc of includeLines(readText(file))) {
        const real = byLower.get(inc.toLowerCase());
        if (!real) throw Error(header + suffix + ' includes <RED4ext/' + inc + '.hpp>, which is not a header of the SDK');
        if (real !== header && !out.includes(real)) out.push(real);
      }
    }
    cache.set(header, out);
    return out;
  };

  const hand = all.filter(h => !h.startsWith(GENERATED) && h !== 'RED4ext').sort();
  const missing = hand.filter(h => !fs.existsSync(path.join(jsRoot, h + '.js')));
  if (missing.length) throw Error('hand-written headers without a translated module: ' + missing.join(', '));
  const extra = [];
  (function visit(dir, rel) {
    for (const entry of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, entry);
      if (fs.statSync(full).isDirectory()) { if (rel + entry !== 'Scripting/Natives/Generated') visit(full, rel + entry + '/'); }
      else if (entry.endsWith('.js') && !hand.includes(rel + entry.slice(0, -3)) && !['headers', 'RED4ext', 'Scripting/Natives'].includes(rel + entry.slice(0, -3))) extra.push(rel + entry);
    }
  })(jsRoot, '');
  if (extra.length) throw Error('modules without a header in the SDK: ' + extra.join(', '));

  const rows = [];
  let edges = 0, generatedEdges = 0;
  for (const header of hand) {
    const includes = [], generated = [];
    // generated headers are followed here, so that an entry lists everything reached without leaving them
    (function follow(list) {
      for (const inc of list) {
        if (!inc.startsWith(GENERATED)) { if (inc !== header && !includes.includes(inc)) includes.push(inc); continue; }
        const g = inc.slice(GENERATED.length);
        if (generated.includes(g)) continue;
        generated.push(g);
        follow(includesOf(inc));
      }
    })(includesOf(header));
    edges += includes.length; generatedEdges += generated.length;
    rows.push('  ' + JSON.stringify(header) + ': {load: () => require(' + JSON.stringify('./' + header + '.js') + '), includes: ' + JSON.stringify(includes) +
      ', generated: ' + JSON.stringify(generated) + '}');
  }
  const umbrella = includesOf('RED4ext');

  const head = source => '// Generated by tools/sdk1to1/gen-headers.cjs from ' + source + '\n// (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt). Do not edit.\n' +
    '// Upstream commit: ' + (commit || 'unknown') + '\n\'use strict\';\n';
  const files = new Map();
  files.set('headers.js', head('the #include lines of RED4ext.SDK include/RED4ext') +
    '// One entry per hand-written header (everything outside Scripting/Natives/Generated; RED4ext.hpp is RED4ext.js):\n' +
    '//   load       the module that translates the header (a static require, so a bundler can follow it)\n' +
    '//   includes   the hand-written headers it includes, directly or through generated headers\n' +
    '//   generated  the generated headers it includes, directly or through other generated headers\n' +
    '//              (paths below Scripting/Natives/Generated/)\n' +
    'module.exports = {\n' + rows.join(',\n') + '\n};\n');

  // ---- src/Scripting/Natives.cpp ------------------------------------------------------------------------------
  const cppFile = path.join(sdkRoot, 'src', 'Scripting', 'Natives.cpp');
  if (!fs.existsSync(cppFile)) throw Error('not found: ' + cppFile);
  const core = [], byDir = new Map();
  let generatedCount = 0;
  for (const inc of includeLines(readText(cppFile))) {
    const real = byLower.get(inc.toLowerCase());
    if (!real) throw Error('Natives.cpp includes <RED4ext/' + inc + '.hpp>, which is not a header of the SDK');
    if (!real.startsWith(GENERATED)) { core.push(real); continue; }
    const rel = real.slice(GENERATED.length);
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    const name = rel.slice(dir ? dir.length + 1 : 0);
    if (/[,"\\]/.test(name + dir)) throw Error('unsupported header name ' + rel);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(name);
    generatedCount++;
  }
  files.set('Scripting/Natives.js', head('RED4ext.SDK src/Scripting/Natives.cpp') +
    '// Natives.cpp is the translation unit that compiles the native headers into the static library\n' +
    "// (`#error Please define 'RED4EXT_STATIC_LIB' to compile this file.`). It has no code of its own, only\n" +
    '// ' + core.length + ' + ' + generatedCount + ' #include lines. Loading this module includes the same headers, in the same order: their\n' +
    '// modules are loaded and their declarations join the RED4ext namespace object (runtime/namespace.js). A\n' +
    '// generated header that only includes a hand-written one loads that module.\n' +
    "const {include} = require('../../runtime/namespace.js');\n\n" +
    'const HEADERS = ' + JSON.stringify(core) + ';\n' +
    '// below Scripting/Natives/Generated/: directory -> header names\n' +
    'const GENERATED = {\n' + [...byDir].map(([dir, names]) => '  ' + JSON.stringify(dir) + ': ' + JSON.stringify(names.join(','))).join(',\n') + '\n};\n\n' +
    'for (const header of HEADERS) include(header);\n' +
    "for (const [dir, names] of Object.entries(GENERATED)) for (const name of names.split(',')) include('" + GENERATED + "' + (dir ? dir + '/' : '') + name);\n\n" +
    "module.exports = {$js: {headers: HEADERS, generated: GENERATED}};\n");

  const stats = {commit, headers: all.length, handWritten: hand.length, includeEdges: edges, generatedEdges, umbrella: umbrella.length, nativesCore: core.length, nativesGenerated: generatedCount};
  return {files, stats, umbrella};
}

function main(argv) {
  const args = argv.slice();
  let out = path.join(__dirname, '..', '..', 'sdk', 'RED4ext'), sdk = null, check = false;
  while (args.length) {
    const a = args.shift();
    if (a === '--out') { out = args.shift(); if (!out) throw Error('--out needs a path'); }
    else if (a === '--check') check = true;
    else if (!sdk) sdk = a;
    else throw Error('unexpected argument ' + a);
  }
  if (!sdk) throw Error('usage: node tools/sdk1to1/gen-headers.cjs <path-to-RED4ext.SDK> [--out sdk/RED4ext] [--check]');
  const {files, stats} = generate(sdk, out);
  let stale = 0;
  for (const [rel, text] of files) {
    const file = path.join(out, rel);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current === text) continue;
    stale++;
    if (!check) { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, text); }
  }
  console.log(Object.entries(stats).map(([k, v]) => k + '=' + v).join(' ') + (check ? ' stale=' + stale : ' written=' + stale));
  if (check && stale) process.exitCode = 1;
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (e) { console.error('gen-headers: ' + e.message); process.exitCode = 1; }
}

module.exports = {generate, includeLines};
