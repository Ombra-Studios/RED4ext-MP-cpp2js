'use strict';
// Maps RED4ext.SDK source files to translation units of the 1:1 JS translation (sdk/RED4ext).
// One unit = X.hpp + X-inl.hpp + src/X.cpp (the .cpp only includes the -inl.hpp) -> sdk/RED4ext/X.js.
// Scripting/Natives/Generated/** is one generated unit (tools/sdk1to1/gen-natives.cjs).
const fs = require('node:fs');
const path = require('node:path');

const GENERATED = 'Scripting/Natives/Generated';

function walk(root) {
  const out = [];
  (function visit(dir, rel) {
    for (const entry of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, entry), r = rel ? rel + '/' + entry : entry;
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { if (r !== GENERATED) visit(full, r); }
      else if (st.isFile()) out.push(r);
    }
  })(root, '');
  return out;
}

/**
 * Returns [{unit, js, headers: [...], inl: [...], sources: [...]}] for every hand-written unit of the SDK at
 * `sdkRoot`; `unit` is the path below include/RED4ext without extension (e.g. "Api/v1/SemVer").
 */
function listUnits(sdkRoot) {
  const include = path.join(sdkRoot, 'include', 'RED4ext');
  const units = new Map();
  const unit = name => {
    if (!units.has(name)) units.set(name, {unit: name, js: 'sdk/RED4ext/' + name + '.js', headers: [], inl: [], sources: []});
    return units.get(name);
  };
  for (const rel of walk(include)) {
    if (!rel.endsWith('.hpp')) continue;
    const base = rel.slice(0, -4);
    if (base.endsWith('-inl')) unit(base.slice(0, -4)).inl.push('include/RED4ext/' + rel);
    else unit(base).headers.push('include/RED4ext/' + rel);
  }
  const src = path.join(sdkRoot, 'src');
  if (fs.existsSync(src)) for (const rel of walk(src)) {
    if (!rel.endsWith('.cpp')) continue;
    const name = rel.slice(0, -4);
    // src/Scripting/Natives.cpp includes every Scripting/Natives/*-inl.hpp; it has no unit of its own.
    if (units.has(name)) units.get(name).sources.push('src/' + rel);
    else unit(name).sources.push('src/' + rel);
  }
  return [...units.values()].sort((a, b) => a.unit < b.unit ? -1 : a.unit > b.unit ? 1 : 0);
}

module.exports = {listUnits, GENERATED};

if (require.main === module) {
  const sdk = process.argv[2];
  if (!sdk) { console.error('usage: node tools/sdk1to1/units.cjs <path-to-RED4ext.SDK> [--missing]'); process.exit(1); }
  const repo = path.join(__dirname, '..', '..');
  const units = listUnits(path.resolve(sdk));
  const missing = units.filter(u => !fs.existsSync(path.join(repo, ...u.js.split('/'))));
  if (process.argv.includes('--missing')) for (const u of missing) console.log(u.unit);
  console.log('units=' + units.length + ' translated=' + (units.length - missing.length) + ' missing=' + missing.length);
}
