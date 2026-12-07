#!/usr/bin/env node
'use strict';
// Packs the 1:1 translation of RED4ext.SDK (sdk/) into one script, for a host that has no `require` (a CyberMP
// resource script is one file). Usage:
//   node tools/sdk1to1/bundle.cjs [--out dist/red4ext-sdk.js] [--entry sdk/index.js] [--global RED4extSDK]
// The bundle is the modules themselves, unchanged, each in a function, behind a small module loader. It holds the
// entry and every file the entry reaches through `require('./x.js')` calls with a literal path, so the default
// entry (sdk/index.js) brings every translated header. Loaded as a script it defines one global (--global) whose
// value is what the entry exports; loaded with `require` it exports the same value.
//
// A smaller bundle is a smaller entry, as in C++ where you include what you use: `--entry sdk/RED4ext/CName.js`
// packs that header and the 23 modules it needs. The entry can be any file of this repository, for example one of
// your own that requires the header modules you use and exports what you want to reach. Headers that include
// generated natives (RTTISystem, GameEngine, TweakDB, RED4ext, ...) bring all the generated tables with them.
//
// Modules of the host that a module asks for (`fs` and `path` in Dump/Reflection.js) are not packed: the bundle
// hands such a request to the `require` of the host when there is one and fails with MODULE_NOT_FOUND when there
// is not, which those modules handle (the file functions of GameReflection then throw when they are called).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPO = path.join(__dirname, '..', '..');

// The notice of tools/build.cjs, kept at the top of every built file (LICENSE sections 6 and 7, and the MIT notice
// that the upstream RED4ext code requires in every copy). tests/sdk1to1-bundle.test.cjs compares the two.
const NOTICE = [
  'RED4ext-MP by Ombra-Net. Copyright (c) 2026 Ombra-Net (Ombra Studios).',
  'Licensed under the Ombra-Net Community License 1.0: non-commercial CyberMP use only, no redistribution.',
  'Players who receive this file through CyberMP may use it only to play on the server that sent it.',
  'Full license: https://github.com/Ombra-Studios/RED4ext-MP-cpp2js/blob/main/LICENSE',
  '',
  'Parts of this file are adapted from RED4ext and RED4ext.SDK under the MIT License:',
  '',
  'MIT License',
  '',
  'Copyright (c) 2020 - present Octavian Dima',
  '',
  'Permission is hereby granted, free of charge, to any person obtaining a copy',
  'of this software and associated documentation files (the "Software"), to deal',
  'in the Software without restriction, including without limitation the rights',
  'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
  'copies of the Software, and to permit persons to whom the Software is',
  'furnished to do so, subject to the following conditions:',
  '',
  'The above copyright notice and this permission notice shall be included in all',
  'copies or substantial portions of the Software.',
  '',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
  'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
  'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
  'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
  'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
  'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
  'SOFTWARE.',
].map(l => l ? '// ' + l : '//').join('\n') + '\n';

// The `require('./x.js')` / `require("../y.js")` calls with a literal relative path: [{request, commented}]. The
// text is searched, not parsed: a call quoted in a comment is found too (its file is packed and never loaded),
// which costs little, while a call that is missed would break the bundle. `commented` says the call stands on a
// comment line, where a file that does not exist is not an error.
function requiresOf(source) {
  const out = [];
  for (const m of source.matchAll(/\brequire\(\s*(['"])(\.{1,2}\/[^'"\n]+)\1\s*\)/g)) {
    const lineStart = source.lastIndexOf('\n', m.index) + 1;
    out.push({request: m[2], commented: /^\s*(\/\/|\/\*|\*)/.test(source.slice(lineStart, m.index))});
  }
  return out;
}

const isFile = id => { const file = path.join(REPO, id); return fs.existsSync(file) && fs.statSync(file).isFile(); };
// the file a request names, the way `require` finds it
const resolveFile = target => [target, target + '.js', target + '.json', target + '/index.js'].find(isFile) || null;

// The module loader of the bundle. `definitions` maps a module id to its function, `entry` is the id to return.
const LOADER = [
  '  var cache = {};',
  '  var has = function (object, key) { return Object.prototype.hasOwnProperty.call(object, key); };',
  '  function normalize(segments) {',
  '    var out = [];',
  "    for (var i = 0; i < segments.length; i++) { if (segments[i] === '..') out.pop(); else if (segments[i] !== '.' && segments[i] !== '') out.push(segments[i]); }",
  "    return out.join('/');",
  '  }',
  '  function notFound(request, from) {',
  "    var error = new Error(\"Cannot find module '\" + request + \"' (required by \" + from + ' in the RED4ext.SDK bundle)');",
  "    error.code = 'MODULE_NOT_FOUND';",
  '    return error;',
  '  }',
  '  function load(id) {',
  '    if (has(cache, id)) return cache[id].exports;',
  '    var module = cache[id] = {exports: {}};',
  "    var dir = id.slice(0, id.lastIndexOf('/'));",
  '    var localRequire = function (request) {',
  "      if (request.charAt(0) !== '.') {",
  '        // a module of the host (fs, path): not part of the bundle',
  '        if (hostRequire) return hostRequire(request);',
  '        throw notFound(request, id);',
  '      }',
  "      var target = normalize((dir + '/' + request).split('/'));",
  '      if (!has(definitions, target)) {',
  "        if (has(definitions, target + '.js')) target += '.js';",
  "        else if (has(definitions, target + '.json')) target += '.json';",
  "        else if (has(definitions, target + '/index.js')) target += '/index.js';",
  '        else throw notFound(request, id);',
  '      }',
  '      return load(target);',
  '    };',
  '    try { definitions[id].call(module.exports, module, module.exports, localRequire, id, dir); }',
  '    catch (error) { delete cache[id]; throw error; }',
  '    return module.exports;',
  '  }',
];

/**
 * Returns {text, entry, modules, unresolved, bytes, sha256}. Ids are paths relative to the repository, with forward
 * slashes. `unresolved` lists the calls whose file does not exist ({from, request}): in the bundle, as in Node,
 * such a call throws MODULE_NOT_FOUND when it runs.
 */
function bundle(options = {}) {
  const entry = path.posix.normalize(String(options.entry || 'sdk/index.js').replace(/\\/g, '/'));
  const globalName = options.global || 'RED4extSDK';
  if (!/^[A-Za-z_$][\w$]*$/.test(globalName)) throw Error('--global must be an identifier');
  if (entry.startsWith('..') || path.posix.isAbsolute(entry) || !isFile(entry)) throw Error('entry not found in the repository: ' + entry);
  const modules = new Map(); // id -> source
  const unresolved = [];
  (function visit(id) {
    if (modules.has(id)) return;
    let source = fs.readFileSync(path.join(REPO, id), 'utf8');
    if (source.charCodeAt(0) === 0xFEFF) source = source.slice(1); // byte order mark
    source = source.replace(/\r\n/g, '\n').replace(/^#![^\n]*\n/, '');
    modules.set(id, source);
    for (const {request, commented} of requiresOf(source)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(id), request));
      const resolved = target.startsWith('..') ? null : resolveFile(target);
      if (resolved) visit(resolved);
      else if (!commented) unresolved.push({from: id, request});
    }
  })(entry);

  const ids = [...modules.keys()].sort();
  const parts = [];
  parts.push('// Generated by tools/sdk1to1/bundle.cjs: RED4ext.SDK translated 1:1 to JavaScript, ' + ids.length + ' modules, entry ' + entry + '.');
  parts.push('// Do not edit: change the modules under sdk/ and build again.');
  parts.push(NOTICE + '(function (root, factory) {');
  parts.push("  var hostRequire = typeof require === 'function' ? require : null;");
  parts.push("  if (typeof module === 'object' && module && typeof module.exports === 'object') module.exports = factory(hostRequire);");
  parts.push('  else root[' + JSON.stringify(globalName) + '] = factory(hostRequire);');
  parts.push("})(typeof globalThis !== 'undefined' ? globalThis : this, function (hostRequire) {");
  parts.push("  'use strict';");
  parts.push('  var definitions = {};');
  for (const id of ids) {
    const source = modules.get(id);
    if (id.endsWith('.json')) parts.push('  definitions[' + JSON.stringify(id) + '] = function (module) { module.exports = ' + source.trim() + '; };');
    else parts.push('  definitions[' + JSON.stringify(id) + '] = function (module, exports, require, __filename, __dirname) {\n' + source + '\n  };');
  }
  parts.push(...LOADER);
  parts.push('  return load(' + JSON.stringify(entry) + ');');
  parts.push('});');
  const text = parts.join('\n') + '\n';
  return {text, entry, modules: ids, unresolved, bytes: Buffer.byteLength(text), sha256: crypto.createHash('sha256').update(text).digest('hex')};
}

function main(argv) {
  const args = argv.slice();
  const options = {};
  let out = path.join(REPO, 'dist', 'red4ext-sdk.js');
  const value = flag => { const v = args.shift(); if (v === undefined || v.startsWith('--')) throw Error(flag + ' needs a value'); return v; };
  while (args.length) {
    const a = args.shift();
    if (a === '--out') out = path.resolve(value(a));
    else if (a === '--entry') options.entry = value(a);
    else if (a === '--global') options.global = value(a);
    else if (a === '--help' || a === '-h') { console.log('node tools/sdk1to1/bundle.cjs [--out dist/red4ext-sdk.js] [--entry sdk/index.js] [--global RED4extSDK]'); return; }
    else throw Error('unexpected argument ' + a);
  }
  const result = bundle(options);
  fs.mkdirSync(path.dirname(out), {recursive: true});
  fs.writeFileSync(out, result.text);
  console.log(path.relative(process.cwd(), out).replace(/\\/g, '/') + ': ' + result.modules.length + ' modules, ' + result.bytes + ' bytes, sha256 ' + result.sha256);
  for (const u of result.unresolved) console.warn('warning: ' + u.from + ' requires ' + u.request + ', which does not exist');
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (e) { console.error('bundle: ' + e.message); process.exitCode = 1; }
}

module.exports = {bundle, requiresOf, NOTICE};
