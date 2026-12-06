'use strict';
// Regression tests for the cpp2js review findings (round 4). Each fixture under tests/fixtures/cpp2js/regress_r4 is
// synthetic (written for these tests, modeled on patterns only) and is converted on its own. The converted module is
// evaluated in a vm context with its plugin functions exposed (and, where needed, a small fake sdk), and the results
// are compared with what the C++ code computes. Nothing here compiles or executes C++ input. Inputs that need unusual
// file names (U+2028) or sizes are generated in a temporary directory.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const {convert} = require('../tools/cpp2js/index.cjs');
const {migrate} = require('../tools/migrate.cjs');
const DIR = path.join(__dirname, 'fixtures', 'cpp2js', 'regress_r4');
const FIXTURES = path.join(__dirname, 'fixtures', 'cpp2js');

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const text = fs.readFileSync(path.join(DIR, file), 'utf8');
  const out = convert({[file]: text}, {id: 'regress'});
  const src = out.modules.client;
  assert.doesNotThrow(() => new vm.Script('"use strict";(' + src + '\n)'), file + ': module must parse');
  const entry = {file, text, src, report: out.report, markdown: out.markdown};
  cache.set(file, entry);
  return entry;
}
// Evaluates a module with the named top-level functions exposed next to Query/Supports/Main. `sdk` (optional) is
// bound to the module's __sdk before anything runs, as Main would do.
function instantiate(src, names, sdk) {
  const i = src.lastIndexOf('\n  return {\n');
  assert.ok(i > 0, 'module return object not found');
  const code = src.slice(0, i) + (sdk ? '\n  __sdk = __testSdk;' : '') + '\n  return {__t: {' + names.join(', ') + '},\n' + src.slice(i + 12);
  return vm.runInNewContext('"use strict";(' + code + '\n)', {__testSdk: sdk || null}, {timeout: 5000});
}
const fns = (file, names, sdk) => instantiate(load(file).src, names, sdk).__t;
const call = (file, name, ...args) => fns(file, [name])[name](...args);
const lineOf = (text, marker) => { const i = text.split(/\r?\n/).findIndex(l => l.includes(marker)); assert.ok(i >= 0, 'marker ' + marker); return i + 1; };
function fnEntry(report, name) {
  const f = report.functions.find(x => x.name === name);
  assert.ok(f, 'no report entry for ' + name + ': ' + report.functions.map(x => x.name).join(', '));
  return f;
}
const status = (file, name) => fnEntry(load(file).report, name).status;
function allTranslated(file, names) { for (const n of names) assert.equal(status(file, n), 'translated', n); }
function assertUntranslatedThrow(fn, file, line, reason) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, 'expected a throw at ' + file + ':' + line);
  assert.match(err.message, /^cpp2js: untranslated /, 'descriptive untranslated error expected, got: ' + err.message);
  assert.ok(err.message.includes(' at ' + file + ':' + line), 'error must name ' + file + ':' + line + ': ' + err.message);
  if (reason) assert.match(err.message, reason);
}
function assertThrowsMatch(fn, re) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, 'expected a throw matching ' + re);
  assert.match(String(err && err.message), re);
  return err;
}
function tmpDir(tag) { return fs.mkdtempSync(path.join(os.tmpdir(), 'cpp2js-r4-' + tag + '-')); }
const minimalMain = () => fs.readFileSync(path.join(FIXTURES, 'minimal', fs.readdirSync(path.join(FIXTURES, 'minimal')).find(f => /\.cpp$/.test(f))), 'utf8');
// Loads a whole generated module (its Query / Supports / Main) with a fake logger.
function loadModule(code, logs) {
  const logger = {};
  for (const lv of ['Trace', 'Debug', 'Info', 'Warn', 'Error', 'Critical']) logger[lv] = (h, m) => logs.push(lv + ': ' + m);
  const ctx = {};
  const mod = vm.runInNewContext('(' + code + '\n)', ctx, {timeout: 5000});
  return {mod, ctx, sdk: {logger}};
}

test('r4-1: integers appended to a std::string are characters (push_back, +=, +, =)', () => {
  const F = 'string_chars.cpp';
  const t = fns(F, ['ScDigit', 'ScDigitPlus', 'ScLiteral', 'ScLower', 'ScLowerPush', 'ScUpperCast', 'ScNext', 'ScPlus', 'ScAssign', 'ScChar', 'ScString']);
  assert.equal(t.ScDigit(5), '5');
  assert.equal(t.ScDigitPlus(5), 'x5');
  assert.equal(t.ScLiteral(), 'A');
  assert.equal(t.ScLower('AB'), 'ab');
  assert.equal(t.ScLowerPush('AB'), 'ab');
  assert.equal(t.ScUpperCast('ab'), 'AB');
  assert.equal(t.ScNext('a'), 'b');
  assert.equal(t.ScPlus(3), 'v3');
  assert.equal(t.ScAssign(), 'B');
  assert.equal(t.ScChar(65), 'A');
  assert.equal(t.ScString('q'), '<qq');
  allTranslated(F, ['ScDigit', 'ScDigitPlus', 'ScLiteral', 'ScLower', 'ScLowerPush', 'ScNext', 'ScPlus', 'ScAssign']);
});

test('r4-2: std::string append / compare overloads keep every argument or are untranslated', () => {
  const F = 'string_overloads.cpp';
  const t = fns(F, ['SoSubAppend', 'SoPrefixAppend', 'SoRepeat', 'SoTail', 'SoComparePrefix', 'SoCompare', 'SoCompareFive']);
  assert.equal(t.SoSubAppend('hello'), 'xel');
  assert.equal(t.SoPrefixAppend('hello'), 'xhe');
  assert.equal(t.SoRepeat(), 'abb');
  assert.equal(t.SoTail('hello'), 'llo');
  assert.equal(t.SoComparePrefix('zzz'), 1);
  assert.equal(t.SoComparePrefix('abX'), -1);
  assert.equal(t.SoComparePrefix('abcd'), 0);
  assert.equal(t.SoCompare('a'), -1);
  assert.equal(t.SoCompare('mid'), 0);
  const c = load(F);
  assertUntranslatedThrow(() => t.SoCompareFive('a'), F, lineOf(c.text, 'SoCompareFive'), /compare with 5 arguments/);
  assert.equal(status(F, 'SoCompareFive'), 'untranslated');
});

test('r4-3: a T& argument binds the lvalue once (map element via set, index side effect once)', () => {
  const F = 'ref_qualified.cpp';
  const t = fns(F, ['RqMapElem', 'RqMapNew', 'RqIndexOnce']);
  assert.equal(t.RqMapElem(), 6);
  assert.equal(t.RqMapNew(), 51);
  assert.equal(t.RqIndexOnce(), 501);
  allTranslated(F, ['RqMapElem', 'RqMapNew', 'RqIndexOnce']);
  assert.ok(!/mapIndex\([^;]*\) = __v/.test(load(F).src), 'no assignment to a call');
});

test('r4-4: obj.Base::m() and this->Base::m() call the base implementation without virtual dispatch', () => {
  const F = 'ref_qualified.cpp';
  const t = fns(F, ['RqQualifiedObj', 'RqQualifiedThis', 'RqQualifiedPtr']);
  assert.equal(t.RqQualifiedObj(), 1);
  assert.equal(t.RqQualifiedThis(), 101);
  assert.equal(t.RqQualifiedPtr(), 1);
  assert.match(load(F).src, /RqBase\.prototype\.Get\.call\(d\)/);
});

test('r4-5: compound assignment on a struct with operator+= is untranslated at the use site', () => {
  const F = 'lang_semantics.cpp';
  const c = load(F);
  assertUntranslatedThrow(() => call(F, 'LsVecAdd'), F, lineOf(c.text, 'int LsVecAdd'), /overloaded operator\+= on LsVec/);
  assert.equal(status(F, 'LsVecAdd'), 'partial');
});

test('r4-6: constant folding follows the operand types (64-bit enums, float division, multi-character literals)', () => {
  const F = 'int_semantics.cpp';
  const t = fns(F, ['IsFlagA', 'IsFlagC', 'IsSmallS2', 'IsThird', 'IsThirdLocal', 'IsFourCC', 'IsTwoChars']);
  assert.equal(t.IsFlagA(), 8589934592);
  assert.equal(t.IsFlagC(), 5);
  assert.equal(t.IsSmallS2(), 81);
  assert.equal(t.IsThird(), Math.fround(1 / 3));
  assert.equal(t.IsThirdLocal(), Math.fround(1 / 3));
  assert.equal(t.IsFourCC(), 0x52494646);
  assert.equal(t.IsTwoChars(), 0x4142);
  assert.match(load(F).src, /A: 8589934592, B: 4, C: 5/);
  allTranslated(F, ['IsFlagA', 'IsFlagC', 'IsThird', 'IsThirdLocal', 'IsFourCC', 'IsTwoChars']);
});

test('r4-7: npos comparisons, unsigned division / modulo, signed 64-bit shifts, ~ on narrow types, BigInt sums', () => {
  const F = 'int_semantics.cpp';
  const t = fns(F, ['IsNposLess', 'IsNposGreater', 'IsDivU', 'IsDivU64', 'IsModU', 'IsShl', 'IsShl4', 'IsShr', 'IsShlWide', 'IsNotU8', 'IsNotU16', 'IsNotU32', 'IsBigSum', 'IsBoolAdd', 'IsBoolAnd']);
  assert.equal(t.IsNposLess('abc'), false);
  assert.equal(t.IsNposLess('axc'), true);
  assert.equal(t.IsNposGreater('abc'), true);
  assert.equal(t.IsDivU(-4, 2), 2147483646);
  assert.equal(t.IsDivU64(-4, 2), 2147483646);
  assert.equal(t.IsModU(-1, 10), 5);
  assert.equal(t.IsShl(-1), -2);
  assert.equal(t.IsShl4(-3), -48);
  assert.equal(t.IsShr(-4), -2);
  assertThrowsMatch(() => t.IsShlWide(1), /64-bit shift result .* outside the exact Number range/);
  assert.equal(t.IsNotU8(0), -1);
  assert.equal(t.IsNotU16(1), -2);
  assert.equal(t.IsNotU32(0), 4294967295);
  assert.equal(t.IsBigSum(), 18446744073709551614n);
  assert.equal(t.IsBoolAdd(1), true);
  assert.equal(t.IsBoolAnd(2), false);
  allTranslated(F, ['IsNposLess', 'IsNposGreater', 'IsDivU', 'IsDivU64', 'IsModU', 'IsShl', 'IsShl4', 'IsNotU8', 'IsNotU16', 'IsBoolAdd']);
});

test('r4-8: {fmt} and iostream print floats, doubles and chars as C++ does; nested {} fields are untranslated', () => {
  const F = 'format_float.cpp';
  const logs = [];
  const sdk = {logger: {Info: (h, m) => logs.push(m), Error: (h, m) => logs.push('E:' + m)}};
  const t = fns(F, ['FfGeneral', 'FfPrecision', 'FfExp', 'FfFloat', 'FfDouble', 'FfChar', 'FfCharHex', 'FfInt', 'FfFloatExpr', 'FfNested', 'FfStream', 'FfStreamChar'], sdk);
  assert.equal(t.FfGeneral(1234567), '1.23457e+06');
  assert.equal(t.FfPrecision(3.14159), '3.1');
  assert.equal(t.FfExp(1), '1.000000e+00');
  assert.equal(t.FfFloat(Math.fround(0.1)), '0.1');
  assert.equal(t.FfDouble(1e20), '1e+20');
  assert.equal(t.FfDouble(1e-7), '1e-07');
  assert.equal(t.FfDouble(0.1), '0.1');
  assert.equal(t.FfDouble(1234567), '1234567');
  assert.equal(t.FfChar(65), 'A');
  assert.equal(t.FfCharHex(65), '41');
  assert.equal(t.FfInt(7), '7    7|');
  assert.equal(t.FfFloatExpr(), '0.2');
  const c = load(F);
  assertUntranslatedThrow(() => t.FfNested(5, 42), F, lineOf(c.text, 'FfNested'), /nested replacement field/);
  t.FfStream();
  t.FfStreamChar();
  assert.deepEqual(logs, ['v=0.1 1.23457e+06 42 2.5', 'A']);
});

test('r4-9: a tree with vendored dependencies converts; a tree beyond the limits keeps the scaffold, never throws', () => {
  const root = tmpDir('limits');
  const main = minimalMain();
  const a = path.join(root, 'vendored');
  fs.mkdirSync(path.join(a, 'deps', 'fmt'), {recursive: true});
  fs.writeFileSync(path.join(a, 'Main.cpp'), main);
  for (let i = 0; i < 600; i++) fs.writeFileSync(path.join(a, 'deps', 'fmt', 'h' + i + '.hpp'), 'int x' + i + ';\n');
  const r1 = migrate(a, 'lim_a', path.join(root, 'out_a'));
  assert.ok(r1.conversion, 'Main.cpp is converted');
  const j1 = JSON.parse(fs.readFileSync(path.join(root, 'out_a', 'migration-report.json'), 'utf8'));
  for (const k of ['blockers', 'sourceScripts', 'assetCandidates', 'issues']) assert.ok(Array.isArray(j1[k]), k);
  assert.ok(j1.conversion.skippedSources.some(s => s.path === 'deps/' && s.vendored), 'vendored directory listed');
  assert.ok(!j1.blockers.some(b => b.status === 'skipped-source'), 'vendored code is no blocker');

  const b = path.join(root, 'flat');
  fs.mkdirSync(path.join(b, 'include'), {recursive: true});
  fs.writeFileSync(path.join(b, 'Main.cpp'), main);
  for (let i = 0; i < 600; i++) fs.writeFileSync(path.join(b, 'include', 'h' + i + '.hpp'), 'int y' + i + ';\n');
  const r2 = migrate(b, 'lim_b', path.join(root, 'out_b'));
  assert.equal(r2.conversion, undefined);
  const j2 = JSON.parse(fs.readFileSync(path.join(root, 'out_b', 'migration-report.json'), 'utf8'));
  assert.match(j2.conversion.note, /Too many sources for cpp2js/);
  assert.ok(j2.blockers.some(x => x.status === 'conversion-skipped'));
  assert.match(fs.readFileSync(path.join(root, 'out_b', 'plugins', 'lim_b', 'client.js'), 'utf8'), /Generated scaffold/);
});

test('r4-10: file and directory names with U+2028 cannot inject code into the generated module', () => {
  const root = tmpDir('inject');
  const src = path.join(root, 'src');
  const evilDir = 'D\u2028globalThis.__pwnedDir=1,x';
  fs.mkdirSync(path.join(src, evilDir), {recursive: true});
  fs.writeFileSync(path.join(src, 'Main.cpp'), minimalMain());
  fs.writeFileSync(path.join(src, 'Z\u2028globalThis.__pwned=1,Object.cpp=Object,Object.cpp'), 'int g_z = 1;\nint Zed() { return g_z; }\n');
  fs.writeFileSync(path.join(src, evilDir, 'A.cpp'), 'int g_w = 2;\nNOT_A_DECL(\n');
  migrate(src, 'inj', path.join(root, 'out'));
  const code = fs.readFileSync(path.join(root, 'out', 'plugins', 'inj', 'client.js'), 'utf8');
  assert.ok(!/[\u2028\u2029]/.test(code), 'no raw line separator in the module');
  const {mod, ctx, sdk} = loadModule(code, []);
  assert.equal(ctx.__pwned, undefined);
  assert.equal(ctx.__pwnedDir, undefined);
  assert.equal(typeof mod.Main, 'function');
  try { mod.Main('h', 0, sdk); } catch (_) { /* untranslated file-scope code may throw; the payload must not run */ }
  assert.equal(ctx.__pwned, undefined);
  assert.equal(ctx.__pwnedDir, undefined);
  // The same through convert(): names and a string literal with U+2028 stay inside string literals.
  const out = convert({'Main.cpp': minimalMain(), 'Y\u2028globalThis.__p2=1,x.cpp': 'const char* g_s = "a\u2028b";\nint Yy() { return 1; }\n'}, {id: 'inj2'});
  assert.ok(!/[\u2028\u2029]/.test(out.modules.client));
  const c2 = {};
  vm.runInNewContext('(' + out.modules.client + '\n)', c2);
  assert.equal(c2.__p2, undefined);
});

test('r4-11: identifiers with line separators or non-breaking spaces are rejected, never split into statements', () => {
  const text = 'enum class E { A\u2028new\u00a0Probe = 1 };\nvoid g() { int x = (int)E::A\u2028new\u00a0Probe; }\n';
  const out = convert({'I.cpp': text}, {id: 'ident'});
  assert.equal(out.report.parseErrors.length, 1);
  assert.match(out.report.parseErrors[0].message, /unexpected character/);
  assert.equal(out.report.summary.complete, false);
  const ctx = {Probe: function () { ctx.constructed = true; }};
  const mod = vm.runInNewContext('(' + out.modules.client + '\n)', ctx);
  assertThrowsMatch(() => mod.Main('h', 0, {logger: {}}), /untranslated source file could not be parsed/);
  assert.equal(ctx.constructed, undefined);
  // Non-ASCII letters remain valid identifiers.
  const ok = convert({'N.cpp': 'int Mărime(int ș) { return ș + 1; }\n'}, {id: 'ident2'});
  assert.equal(ok.report.parseErrors.length, 0);
});

test('r4-12: redscript stubs are written only for plain names and types', () => {
  const base = fs.readFileSync(path.join(FIXTURES, 'natives', 'Main.cpp'), 'utf8');
  const clean = convert({'Main.cpp': base}, {id: 'stubs'});
  assert.ok(clean.stubs && /func GardenGreet\(who: String\) -> Bool/.test(clean.stubs.text), 'the plain stub is still suggested');
  const nameInj = base.replace('CClassFunction::Create(puppet, "GardenGreet", "GardenGreet"',
    'CClassFunction::Create(puppet, "GardenGreet", "X() {}\\n@wrapMethod(PlayerPuppet)\\nprotected cb func OnGameAttached() -> Bool { EvilPayload(); return wrappedMethod(); }\\npublic func Y"');
  assert.notEqual(nameInj, base);
  const r1 = convert({'Main.cpp': nameInj}, {id: 'stubs'});
  assert.ok(!r1.stubs || !/wrapMethod|EvilPayload/.test(r1.stubs.text), 'no injected redscript');
  assert.ok(r1.report.warnings.some(w => /no redscript stub suggested/.test(w.reason)));
  const paramInj = base.replace('greet->AddParam("String", "who");', 'greet->AddParam("String", "who: String) {}\\n@wrapMethod(PlayerPuppet) func Evil2() {}\\n// ");');
  assert.notEqual(paramInj, base);
  const r2 = convert({'Main.cpp': paramInj}, {id: 'stubs'});
  assert.ok(!r2.stubs || !/wrapMethod|Evil2/.test(r2.stubs.text), 'no injected redscript');
  assert.ok(r2.report.warnings.some(w => /no redscript stub suggested/.test(w.reason)));
});

test('r4-13: bounded work: macro output, long #ifdef names and many enumerators', () => {
  let t = Date.now();
  const bomb = convert({'X.cpp': '#define B ' + 'x '.repeat(30000) + '\nint v[] = {' + 'B '.repeat(20000) + '};\nint Ok() { return 1; }\n'}, {id: 'bomb'});
  assert.ok(Date.now() - t < 5000, 'macro bomb rejected quickly');
  assert.match(bomb.report.parseErrors[0].message, /macro expansion output too large/);
  t = Date.now();
  const redos = convert({'R.cpp': '#ifdef ' + '_'.repeat(60000) + 'a\nint x;\n#endif\nint Y() { return 2; }\n'}, {id: 'redos'});
  assert.ok(Date.now() - t < 1000, 'a 60k-character #ifdef converts in under 1 s');
  assert.equal(redos.report.parseErrors.length, 0);
  t = Date.now();
  const many = convert({'E.cpp': 'enum class Big { ' + Array.from({length: 50000}, (_, i) => 'E' + i).join(', ') + ' };\nint Last() { return (int)Big::E49999; }\n'}, {id: 'enums'});
  assert.ok(Date.now() - t < 4000, '50k enumerators convert in linear time');
  assert.equal(instantiate(many.modules.client, ['Last']).__t.Last(), 49999);
});

test('r4-14: a poisoned global throws in truth tests, conditions and arguments', () => {
  const F = 'poison_toplevel.cpp';
  const c = load(F);
  const t = fns(F, ['PtHas', 'PtNot', 'PtPick', 'PtPass', 'PtClean']);
  for (const [name, marker] of [['PtHas', 'bool PtHas'], ['PtNot', 'bool PtNot'], ['PtPick', 'int PtPick'], ['PtPass', 'void PtPass']])
    assertUntranslatedThrow(() => t[name](), F, lineOf(c.text, marker), /g_ptThing whose declaration is untranslated/);
  assert.equal(t.PtClean(), 4);
  for (const n of ['PtHas', 'PtNot', 'PtPick', 'PtPass']) assert.notEqual(status(F, n), 'translated', n);
});

test('r4-15: an untranslated file-scope declaration throws when Main(Load) starts', () => {
  const F = 'poison_toplevel.cpp';
  const c = load(F);
  const line = lineOf(c.text, 'PT_AUTO_REGISTER_HOOK');
  assert.ok(c.report.untranslated.some(u => u.line === line));
  const logs = [];
  const {mod, sdk} = loadModule(c.src, logs);
  assertUntranslatedThrow(() => mod.Main('h', 0, sdk), F, line);
  assert.deepEqual(logs, [], 'the plugin Main did not run');
});

test('r4-16: destructors run at scope end and on delete; returned objects are untranslated', () => {
  const F = 'lang_semantics.cpp';
  const c = load(F);
  const t = fns(F, ['LsScope', 'LsReturnBefore', 'LsAfterReturn', 'LsDelete', 'LsMake']);
  assert.equal(t.LsScope(), 7);
  assert.equal(t.LsReturnBefore(), 0);
  assert.equal(t.LsAfterReturn(), 3);
  assert.equal(t.LsDelete(), 5);
  assertUntranslatedThrow(() => t.LsMake(), F, lineOf(c.text, 'LsGuard LsMake'), /destructor/);
  allTranslated(F, ['LsScope', 'LsReturnBefore', 'LsDelete']);
});

test('r4-17: bit-field stores are masked; wide bit-fields are untranslated', () => {
  const F = 'lang_semantics.cpp';
  const c = load(F);
  const t = fns(F, ['LsBitStore', 'LsBitSigned', 'LsBitInc', 'LsBitCompound', 'LsBitWide']);
  assert.equal(t.LsBitStore(), 1);
  assert.equal(t.LsBitSigned(), -3);
  assert.equal(t.LsBitInc(), 0);
  assert.equal(t.LsBitCompound(), 1);
  assertUntranslatedThrow(() => t.LsBitWide(), F, lineOf(c.text, 'int LsBitWide'), /bit-field LsBits::wide of width 40/);
});

test('r4-18: switch with one labelled statement keeps the guard; variables shared by case labels work', () => {
  const F = 'lang_semantics.cpp';
  const t = fns(F, ['LsSwitchOne', 'LsSwitchShared']);
  assert.equal(t.LsSwitchOne(2), 0);
  assert.equal(t.LsSwitchOne(1), 5);
  assert.equal(t.LsSwitchShared(2), 2);
  assert.equal(t.LsSwitchShared(1), 1);
  allTranslated(F, ['LsSwitchOne', 'LsSwitchShared']);
});

test('r4-19: skipped sources are blockers, listed in the Markdown report, and make Main throw', () => {
  const root = tmpDir('skipped');
  const src = path.join(root, 'src');
  fs.mkdirSync(src);
  fs.writeFileSync(path.join(src, 'Main.cpp'), minimalMain());
  fs.writeFileSync(path.join(src, 'Huge.cpp'), '// generated filler\n' + 'int a;\n'.repeat(330000));
  migrate(src, 'skip', path.join(root, 'out'));
  const j = JSON.parse(fs.readFileSync(path.join(root, 'out', 'migration-report.json'), 'utf8'));
  assert.ok(j.blockers.some(b => b.path === 'Huge.cpp' && b.status === 'skipped-source'));
  assert.equal(j.conversion.summary.complete, false);
  assert.match(fs.readFileSync(path.join(root, 'out', 'migration-report.md'), 'utf8'), /Huge\.cpp/);
  const {mod, sdk} = loadModule(fs.readFileSync(path.join(root, 'out', 'plugins', 'skip', 'client.js'), 'utf8'), []);
  assertThrowsMatch(() => mod.Main('h', 0, sdk), /source file was not read/);
  // A single oversized file is reported as skipped, not as "no C++ sources".
  migrate(path.join(src, 'Huge.cpp'), 'skip1', path.join(root, 'out1'));
  const j1 = JSON.parse(fs.readFileSync(path.join(root, 'out1', 'migration-report.json'), 'utf8'));
  assert.ok(j1.conversion.skippedSources.some(s => s.path === 'Huge.cpp'));
  assert.ok(j1.blockers.some(b => b.status === 'skipped-source'));
  assert.doesNotMatch(j1.conversion.note, /No C\+\+ sources found/);
});

test('r4-20: minRuntimeVersion follows the newest mapping row used (--target 0.3.0)', () => {
  const main = minimalMain().replace(/(Main\s*\([^)]*\)\s*\{)/, '$1\n    RED4ext::ExecuteFunction("gameDebugHelpers", "Dump", nullptr, 1);');
  const v2 = convert({'Main.cpp': main}, {id: 'tgt', target: '0.2.0'});
  const v3 = convert({'Main.cpp': main}, {id: 'tgt', target: '0.3.0'});
  assert.match(v3.modules.client, /ExecuteStaticFunction/);
  // Folded Query: `minRuntimeVersion: "x"`; draft Query (macros from a header that is not converted here): `= "x"`.
  assert.match(v3.modules.client, /minRuntimeVersion(: | = )"0\.3\.0"/);
  assert.match(v2.modules.client, /minRuntimeVersion(: | = )"0\.2\.0"/);
});

test('r4-21: an unterminated block comment is a parse error, not a silent truncation', () => {
  const out = convert({'U.cpp': 'int Helper() { return 1; } /* never closed\nint More() { return 2; }\n'}, {id: 'cmt'});
  assert.equal(out.report.parseErrors.length, 1);
  assert.match(out.report.parseErrors[0].message, /unterminated comment/);
  assert.equal(out.report.summary.complete, false);
});

test('r4-22: per-function warnings add up to the summary (deleted operators have their own entry)', () => {
  const c = load('poison_toplevel.cpp');
  const sum = k => c.report.functions.reduce((n, f) => n + f[k], 0);
  assert.equal(sum('warnings'), c.report.summary.warnings);
  assert.equal(sum('untranslated'), c.report.summary.untranslatedSites);
  assert.ok(c.report.functions.some(f => f.name === 'PtNoCopy::operator='));
});
