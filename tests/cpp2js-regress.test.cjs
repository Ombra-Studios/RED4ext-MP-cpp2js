'use strict';
// Regression tests for the cpp2js evaluation findings (round 1). Each fixture under tests/fixtures/cpp2js/regress_r1
// is synthetic (written for these tests, modeled on patterns only) and is converted on its own. The converted module is
// evaluated in a vm context with its plugin functions exposed, and the results are compared with what the C++ code
// computes. Nothing here compiles or executes C++ input.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {convert} = require('../tools/cpp2js/index.cjs');
const FIXTURES = path.join(__dirname, 'fixtures', 'cpp2js');
const DIR = path.join(FIXTURES, 'regress_r1');

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const text = fs.readFileSync(path.join(DIR, file), 'utf8');
  const out = convert({[file]: text}, {id: 'regress'});
  const src = out.modules.client;
  assert.doesNotThrow(() => new vm.Script('"use strict";(' + src + '\n)'), file + ': module must parse');
  const entry = {file, text, src, report: out.report, markdown: out.markdown, mods: new Map()};
  cache.set(file, entry);
  return entry;
}
// Evaluates the module with the named top-level functions exposed next to Query/Supports/Main.
function fns(file, names) {
  const c = load(file);
  const key = names.join(',');
  if (!c.mods.has(key)) {
    const i = c.src.lastIndexOf('\n  return {\n');
    assert.ok(i > 0, 'module return object not found');
    const code = c.src.slice(0, i) + '\n  return {__t: {' + names.join(', ') + '},\n' + c.src.slice(i + 12);
    c.mods.set(key, vm.runInNewContext('"use strict";(' + code + '\n)', {}, {timeout: 5000}).__t);
  }
  return c.mods.get(key);
}
const call = (file, name, ...args) => fns(file, [name])[name](...args);
const lineOf = (text, marker) => { const i = text.split(/\r?\n/).findIndex(l => l.includes(marker)); assert.ok(i >= 0, 'marker ' + marker); return i + 1; };
function fnEntry(report, name) {
  const f = report.functions.find(x => x.name === name);
  assert.ok(f, 'no report entry for ' + name + ': ' + report.functions.map(x => x.name).join(', '));
  return f;
}
const status = (file, name) => fnEntry(load(file).report, name).status;
function assertUntranslatedThrow(fn, file, line, reason) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, 'expected a throw at ' + file + ':' + line);
  assert.match(err.message, /^cpp2js: untranslated /, 'descriptive untranslated error expected, got: ' + err.message);
  assert.ok(err.message.includes(' at ' + file + ':' + line), 'error must name ' + file + ':' + line + ': ' + err.message);
  if (reason) assert.match(err.message, reason);
  assert.ok(err.cpp2js && err.cpp2js.where === file + ':' + line);
}
function assertReportedAt(file, marker, reason) {
  const c = load(file);
  const line = lineOf(c.text, marker);
  const hit = c.report.untranslated.filter(u => u.file === file && u.line === line);
  assert.ok(hit.length, file + ':' + line + ' (' + marker + ') must be reported untranslated; got ' + JSON.stringify(c.report.untranslated.map(u => u.line + ' ' + u.reason)));
  if (reason) assert.ok(hit.some(u => reason.test(u.reason)), JSON.stringify(hit));
  return line;
}

test('1: copy/move construction of containers copies instead of sizing', () => {
  const F = 'containers_copy.cpp';
  assert.equal(call(F, 'CopyCtorLen'), 7);
  assert.equal(call(F, 'CopyTemporary'), 34);
  assert.equal(call(F, 'MoveIntoNew'), 2);
  assert.equal(call(F, 'SizedCtor'), 4);
  assert.equal(call(F, 'FillCtor'), 21);
  assert.equal(call(F, 'RangeCtor'), 34);
  assert.equal(call(F, 'MapCtorCopy'), 12);
  assert.equal(call(F, 'SetCopy'), 1);
  assert.equal(call(F, 'StructElements'), 1);
  const c = load(F);
  assert.ok(!/Array\.from\(\{length: gValues\}/.test(c.src), 'a container argument is never used as a size');
  const moved = lineOf(c.text, 'int MoveIntoNew');
  // Round 3: the move is modelled (the source is emptied by __cpp2js.moveFrom) and reported as an adaptation.
  assert.ok(c.report.adapted.some(w => w.line === moved && w.row === 'lang.move'), 'std::move of a container is reported as an adaptation');
  assert.match(c.src, /__cpp2js\.moveFrom\(a\)/);
  for (const n of ['CopyCtorLen', 'CopyTemporary', 'SizedCtor', 'RangeCtor', 'MapCtorCopy', 'SetCopy']) assert.equal(status(F, n), 'translated', n);
});

test('2: containers keep value semantics on copy-init, assignment, by-value parameters and push_back', () => {
  const F = 'containers_copy.cpp';
  assert.equal(call(F, 'CopyInit'), 1);
  assert.equal(call(F, 'AssignCopy'), 1);
  assert.equal(call(F, 'CallerByValue'), 1);
  assert.equal(call(F, 'CallerConstRef'), 2);
  assert.equal(call(F, 'MapCopy'), 1);
  assert.equal(call(F, 'NestedPush'), 1);
  assert.equal(call(F, 'MapOfVectors'), 1);
  assert.equal(call(F, 'AutoFromRef'), 1, 'auto x = f() copies also when f returns a reference');
  assert.equal(call(F, 'PointerFieldCopy'), 1, 'pointer fields keep their identity, value fields are copied');
  // const& parameters are not copied.
  assert.match(load(F).src, /return SizeByConstRef\(a\);/);
});

test('3: an out-of-line destructor is not merged into the constructor; arity collisions throw', () => {
  const F = 'dtor.cpp';
  assert.equal(call(F, 'UseGuard'), 1);
  const c = load(F);
  assert.ok(!/if \(__args\.length === 0\)/.test(c.src), 'no overload dispatch between constructor and destructor');
  assert.match(c.src, /__destroy\(\) \{\s*gState = 2;/);
  assert.ok(c.report.warnings.some(w => /destructor body is not run automatically/.test(w.reason)));
  assert.ok(!c.report.untranslated.some(u => /Guard/.test(u.reason)), 'Guard has a single constructor');
  // Two constructors with the same arity: construction throws at the use site, the constructor itself throws too.
  assertUntranslatedThrow(() => call(F, 'UseTwin'), F, lineOf(c.text, 'Twin t(1)'), /several constructors with the same arity/);
  const classLine = lineOf(c.text, 'class Twin');
  assert.ok(c.src.includes('constructor(...__args) {\n      __cpp2js.untranslated("' + F + ':' + classLine + '"'), 'the colliding constructor throws instead of running both bodies');
  assert.equal(status(F, 'Twin::<constructor>'), 'untranslated');
  assert.notEqual(status(F, 'UseTwin'), 'translated');
});

test('4: std::atomic<T>& parameters are references', () => {
  const F = 'atomic_ref.cpp';
  assert.equal(call(F, 'UseGlobal'), 2);
  assert.equal(call(F, 'UseLocal'), 5);
  assert.equal(call(F, 'UseReadOnly'), 6);
  assert.match(load(F).src, /Bump\(__cpp2js\.ref\(\(\) => gCount, __v => gCount = __v\)\)/);
});

test('5: writes and stream operators on poisoned globals throw the descriptive error', () => {
  const F = 'poison_write.cpp';
  const c = load(F);
  const cases = [['InitRoot', ['C:/g'], 'gRoot = d'], ['AppendRoot', [], 'gRoot /= "sub"'], ['HasRoot', [], '!gRoot.empty()'],
    ['AddValue', [1], 'gBuffer << v'], ['ReadValue', [], 'gBuffer >> x'], ['LogLine', ['m'], 'gLogFile << m'], ['Touch', [], 'gLogFile;']];
  for (const [name, args, marker] of cases) {
    const line = assertReportedAt(F, marker);
    assertUntranslatedThrow(() => call(F, name, ...args), F, line, /declaration is untranslated \(std file\/stream\/chrono API/);
    assert.notEqual(status(F, name), 'translated', name);
  }
  // HasRoot after InitRoot fails with the untranslated error, never a TypeError.
  const t = fns(F, ['InitRoot', 'HasRoot']);
  assert.throws(() => t.InitRoot('C:/g'), /cpp2js: untranslated/);
  assert.throws(() => t.HasRoot(), /cpp2js: untranslated/);
  assert.ok(!/^\s*gLogFile;\s*$/m.test(c.src) && !/^\s*gBuffer;\s*$/m.test(c.src), 'no statement reduced to a bare identifier');
});

test('6: operators on values of unsupported types are untranslated, not JS arithmetic', () => {
  const F = 'unsupported_ops.cpp';
  const c = load(F);
  for (const [name, args, marker] of [['JoinParam', ['C:/x'], 'base / "x"'], ['JoinReturn', [], 'BasePath() / "r6"'], ['LessPath', ['a', 'b'], 'a < b']]) {
    const line = assertReportedAt(F, marker, /std file\/stream\/chrono API/);
    assertUntranslatedThrow(() => call(F, name, ...args), F, line);
    assert.equal(status(F, name), 'untranslated', name);
  }
  assertReportedAt(F, 'm_dir / "classes"');
  assert.ok(!/ \/ "x"| \/ "r6"| \/ "classes"/.test(c.src), 'no JS division by a string');
});

test('7: casts of addresses to char/byte/void pointers are reinterpret casts', () => {
  const F = 'pointer_cast.cpp';
  const c = load(F);
  assert.ok(!/String\(s\)/.test(c.src), 'a cast to char* never becomes String(obj)');
  for (const [name, marker] of [['CStyleCast', '(char*)&s'], ['StaticCast', 'static_cast<const char*>'], ['ByteCast', '(const std::uint8_t*)&s']]) {
    const line = assertReportedAt(F, marker, /reinterpret_cast/);
    assertUntranslatedThrow(() => call(F, name), F, line);
  }
  assert.equal(call(F, 'LiteralCast'), 195);
  assert.equal(status(F, 'LiteralCast'), 'translated');
});

test('8: one char model: char values are numbers, strings convert at string boundaries', () => {
  const F = 'chars.cpp';
  assert.equal(call(F, 'FirstDigit', '7'), 7);
  assert.equal(call(F, 'SumChars', 'ab'), 195);
  assert.equal(call(F, 'StartsWithA', 'abc'), true);
  assert.equal(call(F, 'StartsWithA', 'xbc'), false);
  assert.equal(call(F, 'AppendSecond', 'ab'), 'xb');
  assert.equal(call(F, 'Twice', 65), 'AA');
  assert.equal(call(F, 'CountL', 'hello'), 2);
  assert.equal(call(F, 'IsLower', 'q'), true);
  assert.equal(call(F, 'Deref', 'A'), 65);
  assert.equal(call(F, 'Deref', ''), 0);
  assert.equal(call(F, 'FrontBack', 'ab'), 195);
  for (const n of ['FirstDigit', 'SumChars', 'StartsWithA', 'AppendSecond', 'Twice', 'CountL', 'IsLower', 'Deref', 'FrontBack']) assert.equal(status(F, n), 'translated', n);
  // Pointer arithmetic on char* and writes through `auto& c : str` are untranslated.
  assertUntranslatedThrow(() => call(F, 'HashChars', 'a'), F, assertReportedAt(F, 'h ^= (uint8_t)*p++', /pointer/));
  assertUntranslatedThrow(() => call(F, 'Shout', 'ab'), F, assertReportedAt(F, 'for (auto& c : s)', /immutable/));
});

test('9: value-initialised SDK structs are mutable zero objects', () => {
  const F = 'sdk_values.cpp';
  assert.equal(call(F, 'UseFileVer'), 88);
  assert.equal(call(F, 'UseSemVer'), 2);
  assert.equal(call(F, 'UseDefault'), 3);
  assert.equal(call(F, 'CopyFileVer'), 1);
  for (const n of ['UseFileVer', 'UseSemVer', 'UseDefault', 'CopyFileVer']) assert.equal(status(F, n), 'translated', n);
  assert.match(load(F).src, /\{major: 0, minor: 0, patch: 0, prerelease: \{type: 0, number: 0\}\}/);
});

test('10: fixed-width integer conversions apply to every store', () => {
  const F = 'int_width.cpp';
  const expected = {CallTrunc: 2, Wrap8: 0, Pre8: -128, Dec16: 65535, PostValue: 255000, Underflow: true, NegativeToUnsigned: 4294967295, FieldStores: 47, ArrayStore: 1};
  for (const [n, v] of Object.entries(expected)) assert.equal(call(F, n), v, n);
  assert.equal(call(F, 'Narrow', 70000), 4464);
  assert.equal(call(F, 'Narrow', -70000), -4464);
  assert.equal(call(F, 'Mask', 511), 255);
  assert.equal(call(F, 'Trunc', 5), 5);
});

test('11: unqualified lookup inside out-of-line namespace members', () => {
  const F = 'ns_lookup.cpp';
  assert.equal(call(F, 'Utils_Use'), 2);
  assert.equal(call(F, 'Utils_Deep_Leaf'), 21);
  const c = load(F);
  assert.equal(c.report.untranslated.length, 0, JSON.stringify(c.report.untranslated));
  assert.match(c.src, /return Utils_Root\(\) \+ 1 \| 0;/);
});

test('12: statement counters count every statement with an untranslated site and are reported', () => {
  const F = 'stmt_counts.cpp';
  const c = load(F);
  const all = fnEntry(c.report, 'AllThrow');
  assert.equal(all.statements, 2);
  assert.equal(all.untranslatedStatements, 2);
  assert.equal(all.status, 'untranslated');
  const mixed = fnEntry(c.report, 'Mixed');
  assert.equal(mixed.statements, 4);
  assert.equal(mixed.untranslatedStatements, 1, 'the if condition counts for the if statement');
  assert.equal(mixed.status, 'partial');
  assert.equal(c.report.summary.statements, c.report.functions.reduce((n, f) => n + f.statements, 0));
  assert.equal(c.report.summary.untranslatedStatements, c.report.functions.reduce((n, f) => n + f.untranslatedStatements, 0));
  assert.match(c.markdown, /Instrucțiuni netraduse/);
  assert.match(c.markdown, /\| AllThrow \| stmt_counts\.cpp:\d+ \| netradusă \| 2 \/ 2 \|/);
});

test('13: 64-bit arithmetic is checked at run time; BigInt literals never meet Number operands silently', () => {
  const F = 'int64.cpp';
  const c = load(F);
  // Round 3: int64 * is exact below 2^53 and throws beyond (it used to be a warning-only JS operator).
  assert.match(c.src, /__cpp2js\.i64\(a \* b, "int64\.cpp:\d+"\)/);
  assert.equal(call(F, 'Mul', 3, 4), 12);
  assert.throws(() => call(F, 'Mul', 3037000500, 3037000500), /signed 64-bit/);
  const big = assertReportedAt(F, 'uint64_t b = a + 1', /BigInt/);
  assertUntranslatedThrow(() => call(F, 'Big'), F, big);
  assert.equal(call(F, 'IsMax', 1), false);
  assert.equal(status(F, 'Small'), 'translated');
});

test('14: every reported untranslated site throws in the generated code (all fixtures)', () => {
  const EXT = /\.(cpp|cc|cxx|hpp|hh|h|inl)$/i;
  const projects = fs.readdirSync(FIXTURES, {withFileTypes: true}).filter(d => d.isDirectory() && d.name !== 'regress_r1').map(d => d.name);
  const check = (label, files) => {
    const out = convert(files, {id: 'regress'});
    const src = out.modules.client;
    for (const u of out.report.untranslated)
      assert.ok(src.includes(JSON.stringify(u.file + ':' + u.line)), label + ': reported ' + u.file + ':' + u.line + ' (' + u.reason + ') has no throwing call in the module');
  };
  for (const p of projects) {
    const files = {};
    (function walk(d, rel) {
      for (const e of fs.readdirSync(d, {withFileTypes: true})) {
        if (e.isDirectory()) walk(path.join(d, e.name), rel + e.name + '/');
        else if (e.isFile() && EXT.test(e.name)) files[rel + e.name] = fs.readFileSync(path.join(d, e.name), 'utf8');
      }
    })(path.join(FIXTURES, p), '');
    if (Object.keys(files).length) check(p, files);
  }
  for (const f of fs.readdirSync(DIR).filter(n => EXT.test(n))) check(f, {[f]: fs.readFileSync(path.join(DIR, f), 'utf8')});
  // The specific class-level entries of the finding.
  const F = 'report_sites.cpp';
  const c = load(F);
  assert.equal(call(F, 'UseDerived'), 4);
  assert.equal(call(F, 'UseBits'), 1);
  assert.equal(call(F, 'UseNoCopy'), 3);
  assertUntranslatedThrow(() => call(F, 'UseUnion'), F, lineOf(c.text, 'b.raw = 0x3F800000u'), /union member/);
  assert.ok(c.report.warnings.some(w => /deleted operator=/.test(w.reason)), 'deleted operators are warnings');
  assert.ok(!c.report.untranslated.some(u => /deleted|union in/.test(u.reason)));
  // Members inherited from an external base throw the untranslated error naming the class line.
  const t = vm.runInNewContext('"use strict";(' + c.src.slice(0, c.src.lastIndexOf('\n  return {\n')) + '\n  return {Derived};\n})()\n)', {});
  const d = new t.Derived();
  assert.equal(d.Own(), 4);
  assert.throws(() => d.Missing, new RegExp('external base class SomeLib::Base of Derived.* at ' + F + ':' + lineOf(c.text, 'struct Derived')));
});

test('15: several catch clauses keep every handler', () => {
  const F = 'catch_clauses.cpp';
  assert.equal(call(F, 'Handle', 0), 3);
  assert.equal(call(F, 'Handle', 1), 1);
  assert.equal(call(F, 'Handle', 2), 2);
  assert.equal(call(F, 'HandleInt', 2), 42);
  assert.equal(call(F, 'HandleInt', 1), -1);
  assert.equal(call(F, 'HandleInt', 0), 0);
  const c = load(F);
  assert.ok(!c.report.warnings.some(w => /merged/.test(w.reason)));
  assert.match(c.src, /__cpp2js\.isBug\(__e\d+\)\) throw __e\d+; \/\/ untranslated code and translator bugs/);
});

test('16: defaulted operator==, smart pointers over plugin classes and enum aliases translate', () => {
  const F = 'false_untranslated.cpp';
  const c = load(F);
  assert.deepEqual(c.report.untranslated, []);
  const t = fns(F, ['Same', 'Differ', 'CompareCount', 'SharedFoo', 'UniqueFoo', 'UseKind', 'Version']);
  assert.equal(t.CompareCount(), 1);
  const v = (a, b) => Object.assign(new t.Version(), {a, b});
  assert.equal(t.Same(v(1, 2), v(1, 2)), true);
  assert.equal(t.Same(v(1, 2), v(2, 2)), false);
  assert.equal(t.Differ(v(1, 2), v(2, 2)), true);
  assert.equal(t.SharedFoo(), 3);
  assert.equal(t.UniqueFoo(), 5);
  assert.equal(t.UseKind(), 21);
  for (const n of ['Same', 'Differ', 'CompareCount', 'SharedFoo', 'UniqueFoo', 'KindCode', 'UseKind']) assert.equal(status(F, n), 'translated', n);
});

test('17: to_string of floats uses 6 decimals; const char* identity comparison warns', () => {
  const F = 'quiet_changes.cpp';
  assert.equal(call(F, 'FloatText'), '1.500000');
  assert.equal(call(F, 'DoubleText'), '2.250000');
  assert.equal(call(F, 'IntText'), '7');
  const c = load(F);
  const line = lineOf(c.text, 'bool SamePointer');
  assert.ok(c.report.warnings.some(w => w.line === line && /by address/.test(w.reason)));
  assert.equal(status(F, 'SamePointer'), 'partial');
});

test('18: report keys are Class::method (#line for overloads) and Markdown escapes <names>', () => {
  const F = 'report_names.cpp';
  const c = load(F);
  const names = c.report.functions.map(f => f.name);
  assert.ok(names.includes('Dumper::Run'), names.join(', '));
  assert.ok(!names.some(n => /Dumper::Dumper::/.test(n)), names.join(', '));
  assert.ok(names.includes('Dumper::Collect#' + lineOf(c.text, 'int Dumper::Collect(int a) {')), names.join(', '));
  assert.ok(names.includes('Dumper::Collect#' + lineOf(c.text, 'int Dumper::Collect(int a, int b)')), names.join(', '));
  assert.match(c.markdown, /\| Dumper::&lt;constructor&gt; \|/);
  assert.ok(!/\| <(constructor|globals)>/.test(c.markdown) && !/\| Dumper::<constructor> \|/.test(c.markdown));
});
