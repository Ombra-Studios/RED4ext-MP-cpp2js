#!/usr/bin/env node
'use strict';
// Keeps the pool and allocator lists of sdk/RED4ext/Memory/Pools.js and Allocators.js in step with RED4ext.SDK
// include/RED4ext/Memory/Pools.hpp and Allocators.hpp. Usage:
//   node tools/sdk1to1/gen-pools.cjs <path-to-RED4ext.SDK>
// Reads header text only. The two headers repeat one shape per engine pool; anything else is an error, so a new
// upstream shape is noticed instead of being dropped.
const fs = require('node:fs');
const path = require('node:path');
const {scan} = require('./scan.cjs');

function pools(text) {
  const o = scan(text, 'Memory/Pools.hpp');
  const names = [];
  for (const s of o.structs) {
    if (s.name === 'TPoolInfo') continue;
    const name = s.constants.find(c => c.name === 'Name');
    const literal = name && JSON.parse(name.init);
    if (s.bases.length !== 1 || s.bases[0] !== 'TPoolInfo<' + s.name + '>' || literal !== s.name || s.fields.length || s.methods.length !== 1 || s.methods[0].name !== 'Get') {
      throw Error('Memory/Pools.hpp: unexpected pool declaration ' + s.name);
    }
    names.push(s.name);
  }
  return names;
}

function allocators(text, poolNames) {
  const o = scan(text, 'Memory/Allocators.hpp');
  const known = new Set(poolNames);
  const pairs = [];
  for (const s of o.structs) {
    if (['AllocationResult', 'IAllocator', 'Allocator'].includes(s.name)) continue;
    const m = s.bases.length === 1 ? /^Allocator<(\w+)>$/.exec(s.bases[0]) : null;
    if (!m || !known.has(m[1]) || s.fields.length || s.methods.length || s.constants.length) throw Error('Memory/Allocators.hpp: unexpected allocator declaration ' + s.name);
    pairs.push([s.name, m[1]]);
  }
  return pairs;
}

function inject(file, tag, body) {
  const text = fs.readFileSync(file, 'utf8');
  const open = '// <generated:' + tag + '> (tools/sdk1to1/gen-pools.cjs)\n', close = '// </generated:' + tag + '>';
  const a = text.indexOf(open), b = text.indexOf(close);
  if (a < 0 || b < a) throw Error(file + ': markers for ' + tag + ' not found');
  fs.writeFileSync(file, text.slice(0, a + open.length) + body + text.slice(b));
}

// One JS array literal, wrapped at ~118 columns.
function wrapList(items, indent) {
  const lines = [];
  let line = indent;
  for (const item of items) {
    if (line.length + item.length + 2 > 118 && line.trim()) { lines.push(line.replace(/\s+$/, '')); line = indent; }
    line += item + ', ';
  }
  if (line.trim()) lines.push(line.replace(/\s+$/, ''));
  return lines.join('\n');
}

function main(argv) {
  const sdk = argv[0];
  if (!sdk) throw Error('usage: node tools/sdk1to1/gen-pools.cjs <path-to-RED4ext.SDK>');
  const dir = path.join(path.resolve(sdk), 'include', 'RED4ext', 'Memory');
  const names = pools(fs.readFileSync(path.join(dir, 'Pools.hpp'), 'utf8'));
  const pairs = allocators(fs.readFileSync(path.join(dir, 'Allocators.hpp'), 'utf8'), names);
  const out = path.join(__dirname, '..', '..', 'sdk', 'RED4ext', 'Memory');
  inject(path.join(out, 'Pools.js'), 'pools', 'const POOL_NAMES = [\n' + wrapList(names.map(n => JSON.stringify(n)), '  ') + '\n];\n');
  inject(path.join(out, 'Allocators.js'), 'allocators', 'const ALLOCATORS = [\n' + wrapList(pairs.map(p => JSON.stringify(p)), '  ') + '\n];\n');
  console.log('pools=' + names.length + ' allocators=' + pairs.length);
  return 0;
}

module.exports = {pools, allocators, main};
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error(String(e && e.message || e)); process.exitCode = 1; }
}
