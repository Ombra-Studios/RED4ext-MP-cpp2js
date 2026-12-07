#!/usr/bin/env node
'use strict';
// Applies hand-written translations to files produced by scaffold.cjs.
//
// scaffold.cjs leaves every C++ function body as a `/* TODO(1to1) ... */` comment followed by a stub that
// throws. A fill spec replaces those stubs with the translation written by hand:
//   node tools/sdk1to1/fill.cjs <spec.cjs>
// where the spec module exports an array of
//   {file,                       path of the scaffolded module, relative to the repository
//    fill:    {'Class::Method': code},   replaces the stub of that function (and removes its TODO comment)
//    ctor:    {'Class': code},           replaces the scaffolded constructor of that class (and its TODO comment)
//    replace: [[oldText, newText], ...], exact text replacements, each must match once
//    append:  text}                      added at the end of the file
// Every key must match exactly once: a spec that no longer fits the file is an error, nothing is written.
const fs = require('fs');
const path = require('path');

function removeTodoBefore(lines, index) {
  // the comment block that ends on the line before `index` and starts with `/* TODO(1to1)`
  let end = index - 1;
  if (end < 0 || !/\*\/\s*$/.test(lines[end])) return index;
  let start = end;
  while (start >= 0 && !/\/\*/.test(lines[start])) start--;
  if (start < 0 || !/\/\* TODO\(1to1\)/.test(lines[start])) return index;
  lines.splice(start, end - start + 1);
  return start;
}

function apply(repo, spec) {
  const file = path.join(repo, spec.file);
  let text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const errors = [];
  for (const [oldText, newText] of spec.replace || []) {
    const count = text.split(oldText).length - 1;
    if (count !== 1) { errors.push('replace matches ' + count + ' times: ' + JSON.stringify(oldText.slice(0, 60))); continue; }
    text = text.replace(oldText, () => newText);
  }
  let lines = text.split('\n');
  for (const [key, code] of Object.entries(spec.fill || {})) {
    const marker = "'TODO(1to1): " + key + " is not translated yet'";
    const hits = lines.map((l, i) => l.includes(marker) ? i : -1).filter(i => i >= 0);
    if (hits.length !== 1) { errors.push('fill ' + key + ' matches ' + hits.length + ' stubs'); continue; }
    const at = removeTodoBefore(lines, hits[0]);
    lines.splice(at, 1, ...code.replace(/\n$/, '').split('\n'));
  }
  for (const [cls, code] of Object.entries(spec.ctor || {})) {
    const start = lines.findIndex(l => new RegExp('^class ' + cls.replace(/[$]/g, '\\$&') + '( |$)').test(l));
    if (start < 0) { errors.push('ctor ' + cls + ': class not found'); continue; }
    let at = -1;
    for (let i = start + 1; i < lines.length && !/^}/.test(lines[i]); i++) if (/^  constructor\(/.test(lines[i])) { at = i; break; }
    if (at < 0) { errors.push('ctor ' + cls + ': no scaffolded constructor'); continue; }
    at = removeTodoBefore(lines, at);
    lines.splice(at, 1, ...code.replace(/\n$/, '').split('\n'));
  }
  text = lines.join('\n');
  if (spec.append) text = text.replace(/\n*$/, '\n') + spec.append.replace(/\n*$/, '\n');
  if (errors.length) throw new Error(spec.file + ':\n  ' + errors.join('\n  '));
  return [file, text];
}

function main(argv) {
  const specPath = argv[2];
  if (!specPath) { process.stderr.write('usage: node tools/sdk1to1/fill.cjs <spec.cjs>\n'); return 2; }
  const repo = path.resolve(__dirname, '..', '..');
  const specs = require(path.resolve(specPath));
  const out = specs.map(s => apply(repo, s)); // every spec is checked before anything is written
  for (const [file, text] of out) fs.writeFileSync(file, text);
  process.stdout.write('filled ' + out.length + ' file(s)\n');
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv); }
  catch (e) { process.stderr.write(String(e.message) + '\n'); process.exitCode = 1; }
}
module.exports = {apply};
