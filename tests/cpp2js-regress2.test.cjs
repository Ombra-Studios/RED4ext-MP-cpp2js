'use strict';
// Regression tests for the cpp2js evaluation findings (round 2). Each fixture under tests/fixtures/cpp2js/regress_r2
// is synthetic (written for these tests, modeled on patterns only) and is converted on its own. The converted module is
// evaluated in a vm context with its plugin functions exposed (and, where needed, a small fake sdk), and the results
// are compared with what the C++ code computes. Nothing here compiles or executes C++ input.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const {convert} = require('../tools/cpp2js/index.cjs');
const {Translator} = require('../tools/cpp2js/translate.cjs');
const {migrate} = require('../tools/migrate.cjs');
const DIR = path.join(__dirname, 'fixtures', 'cpp2js', 'regress_r2');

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
function assertUntranslatedThrow(fn, file, line, reason) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, 'expected a throw at ' + file + ':' + line);
  assert.match(err.message, /^cpp2js: untranslated /, 'descriptive untranslated error expected, got: ' + err.message);
  assert.ok(err.message.includes(' at ' + file + ':' + line), 'error must name ' + file + ':' + line + ': ' + err.message);
  if (reason) assert.match(err.message, reason);
}
function assertReportedAt(file, marker, reason) {
  const c = load(file);
  const line = lineOf(c.text, marker);
  const hit = c.report.untranslated.filter(u => u.file === file && u.line === line);
  assert.ok(hit.length, file + ':' + line + ' (' + marker + ') must be reported untranslated; got ' + JSON.stringify(c.report.untranslated.map(u => u.line + ' ' + u.reason)));
  if (reason) assert.ok(hit.some(u => reason.test(u.reason)), JSON.stringify(hit));
  return line;
}
const warningsAt = (file, marker) => { const c = load(file); const line = lineOf(c.text, marker); return c.report.warnings.filter(w => w.line === line); };
function allTranslated(file, names) { for (const n of names) assert.equal(status(file, n), 'translated', n); }

test('r2-1: a by-value range-for copies struct/container elements; by-reference writes reach the container', () => {
  const F = 'range_copy.cpp';
  assert.equal(call(F, 'RangeCopy'), 3);
  assert.equal(call(F, 'RangeCopyTyped'), 3);
  assert.equal(call(F, 'RangeRefWrites'), 20);
  assert.equal(call(F, 'RangeNested'), 2);
  assert.equal(call(F, 'RangeBindingCopy'), 1);
  assert.equal(call(F, 'RangeBindingRefWrite'), 33);
  allTranslated(F, ['RangeCopy', 'RangeCopyTyped', 'RangeRefWrites', 'RangeNested', 'RangeBindingCopy', 'RangeBindingRefWrite']);
  assert.match(load(F).src, /let p = __cpp2js\.clone\(__e\d+\);/, 'the copy uses the same clone rule as copy-initialisation');
});

test('r2-2: std::map / std::set iterate in sorted key order, unordered containers in insertion order', () => {
  const F = 'ordered.cpp';
  assert.equal(call(F, 'OrdMapFirst'), 1);
  assert.equal(call(F, 'OrdSetOrder'), 123);
  assert.equal(call(F, 'OrdMapStrKeys'), 'abc');
  assert.equal(call(F, 'OrdSetNegative'), -3);
  assert.equal(call(F, 'OrdUnorderedSum'), 30);
  allTranslated(F, ['OrdMapFirst', 'OrdSetOrder', 'OrdMapStrKeys', 'OrdSetNegative', 'OrdUnorderedSum']);
  const c = load(F);
  assert.match(c.src, /__cpp2js\.sortedEntries\(m, "num"\)/);
  assert.match(c.src, /__cpp2js\.sortedValues\(s, "num"\)/);
  assert.match(c.src, /__cpp2js\.sortedEntries\(m, "str"\)/);
  assert.match(c.src, /for \(const \[k, v\] of m\) \{\n\s*s = s \+ v/, 'unordered_map keeps plain Map iteration');
  // Keys without a translated operator< (pairs): the iteration is untranslated, never insertion order.
  const line = assertReportedAt(F, 'for (const auto& p : s)', /ordered std::set/);
  assertUntranslatedThrow(() => call(F, 'OrdPairSet'), F, line);
});

test('r2-3: std::string::npos as a length or position means "to the end"', () => {
  const F = 'npos.cpp';
  assert.equal(call(F, 'NposSub'), 'cdef');
  assert.equal(call(F, 'NposSubVar'), 'def');
  assert.equal(call(F, 'NposSubLen', -1), 'bcdef', 'a size_t parameter holding npos (-1 in JS)');
  assert.equal(call(F, 'NposSubLen', 2), 'bc');
  assert.equal(call(F, 'NposRfind'), 3);
  assert.equal(call(F, 'NposAfterDot', 'x.yz'), 'yz');
  assert.equal(call(F, 'NposAfterDot', 'xyz'), 'xyz');
  allTranslated(F, ['NposSub', 'NposSubVar', 'NposSubLen', 'NposRfind', 'NposAfterDot']);
  const c = load(F);
  assert.ok(!/substr\(\d+, -1\)|lastIndexOf\("\.", -1\)/.test(c.src), 'npos is never passed as -1');
  // find with a character count has no String.prototype equivalent.
  assertUntranslatedThrow(() => call(F, 'NposFindCount'), F, assertReportedAt(F, 's.find("cab", 0, 2)', /character count/));
});

test('r2-4: references to container elements bind once (index, front/back/at) and write through', () => {
  const F = 'refs.cpp';
  assert.equal(call(F, 'RefIdxChange'), 93);
  assert.equal(call(F, 'RefAutoFront'), 8);
  assert.equal(call(F, 'RefAutoBack'), 75);
  assert.equal(call(F, 'RefAt'), 7);
  assert.equal(call(F, 'RefPlain'), 4);
  assert.equal(call(F, 'RefMemberIdx'), 92);
  allTranslated(F, ['RefIdxChange', 'RefAutoFront', 'RefAutoBack', 'RefAt', 'RefPlain', 'RefMemberIdx']);
  assert.ok(!/r is a reference to v\[i\]/.test(load(F).src), 'the index is captured, not substituted');
});

test('r2-11: int& bound to a map subscript inserts once, then reads m.get and writes m.set', () => {
  const F = 'refs.cpp';
  assert.equal(call(F, 'RefMapIns'), 4);
  assert.equal(call(F, 'RefMapInsertOnly'), 1);
  allTranslated(F, ['RefMapIns', 'RefMapInsertOnly']);
  assert.ok(!/__cpp2js\.mapIndex\([^;]*\) = /.test(load(F).src), 'no assignment to a call expression');
});

test('r2-5/6/20: CName comparisons hash the string side; GetType/GetClass get names; GetClass null checks warn', () => {
  const F = 'cname.cpp';
  const sdk = {
    hashing: {CName: {Hash: s => 'h:' + s}, namePool: {Get: h => (h === 'h:Int32' ? 'Int32' : null)}},
    rttiSystem: {GetType: n => (n === 'Int32' ? {name: n} : null)}
  };
  const t = fns(F, ['CnEqStr', 'CnNeStr', 'CnEqStd', 'CnTypeByString', 'CnTypeByVar', 'CnClassByVar', 'CnClassGuard'], sdk);
  assert.equal(t.CnEqStr(), true);
  assert.equal(t.CnNeStr(), true);
  assert.equal(t.CnEqStd('Hello'), true);
  assert.equal(t.CnEqStd('Other'), false);
  allTranslated(F, ['CnEqStr', 'CnNeStr', 'CnEqStd']);
  // CName(str.c_str()) passes the string; a CName variable is resolved through the name pool.
  assert.equal(t.CnTypeByString('Int32'), true);
  assert.equal(t.CnTypeByString('Nope'), false);
  const c = load(F);
  assert.ok(!/GetType\(__sdk\.hashing\.CName\.Hash\(/.test(c.src), 'a hash is never passed where a type name is expected');
  assert.equal(t.CnTypeByVar(), true);
  assertUntranslatedThrow(() => t.CnClassByVar(), F, lineOf(c.text, 'bool CnClassByVar'), /not in the local name pool/);
  assert.notEqual(status(F, 'CnClassByVar'), 'translated');
  // The engine class facade is never null: the guard is dead code and the function is partial with that reason.
  assert.ok(warningsAt(F, 'bool CnClassGuard').some(w => /never null/.test(w.reason)));
  assert.equal(status(F, 'CnClassGuard'), 'partial');
});

test('r2-7: Base::m() inside an override calls the base implementation on this', () => {
  const F = 'base_call.cpp';
  assert.equal(call(F, 'BcPoly'), 1);
  assert.equal(call(F, 'BcLegs'), 15);
  assert.equal(call(F, 'BcGrand'), 1001);
  allTranslated(F, ['BcPoly', 'BcLegs', 'BcGrand', 'BcDog::Sound', 'BcPuppy::DogSound']);
  const c = load(F);
  assert.match(c.src, /BcAnimal\.prototype\.Sound\.call\(this\) \+ 1/);
  assert.match(c.src, /static Kind\(\)/, 'static member functions stay static');
  assert.match(c.src, /return BcAnimal\.Kind\(\);/);
});

test('r2-8: emplace_back constructs the element from all arguments', () => {
  const F = 'emplace.cpp';
  assert.equal(call(F, 'EmPair'), 12);
  assert.equal(call(F, 'EmStr'), 3);
  assert.equal(call(F, 'EmClass'), 9);
  assert.equal(call(F, 'EmOneArg'), 6);
  assert.equal(call(F, 'EmEmpty'), 10);
  allTranslated(F, ['EmPair', 'EmStr', 'EmClass', 'EmOneArg', 'EmEmpty']);
  assertUntranslatedThrow(() => call(F, 'EmUnknown', []), F, assertReportedAt(F, 'v.emplace_back(1, 2); }', /unknown type/));
});

test('r2-9: std::min / std::max over an initializer list spread the values; comparators are untranslated', () => {
  const F = 'minmax.cpp';
  assert.equal(call(F, 'MmMinInit'), 2);
  assert.equal(call(F, 'MmMaxInit'), 9);
  allTranslated(F, ['MmMinInit', 'MmMaxInit']);
  assertUntranslatedThrow(() => call(F, 'MmMinCmp'), F, assertReportedAt(F, 'int MmMinCmp', /comparator/));
});

test('r2-10: lambdas return captured containers and structs by value', () => {
  const F = 'lambda_ret.cpp';
  assert.equal(call(F, 'LrRetVec'), 1);
  assert.equal(call(F, 'LrRetStruct'), 1);
  assert.equal(call(F, 'LrRetLocal'), 1);
  allTranslated(F, ['LrRetVec', 'LrRetStruct', 'LrRetLocal']);
  assert.match(load(F).src, /let t = \[1\];\n\s*return t;/, 'a lambda local is returned without a copy');
});

test('r2-12: signed/unsigned comparisons apply the usual arithmetic conversions', () => {
  const F = 'signed.cpp';
  assert.equal(call(F, 'SgMix'), 0);
  assert.equal(call(F, 'SgMixEq'), 1);
  assert.equal(call(F, 'SgMixOk'), 1);
  assert.equal(call(F, 'SgSizeLoop'), 6);
  allTranslated(F, ['SgMix', 'SgMixEq', 'SgMixOk', 'SgSizeLoop']);
});

test('r2-13: unsigned 64-bit wraparound throws a descriptive error and the function is partial', () => {
  const F = 'signed.cpp';
  const c = load(F);
  for (const [name, marker] of [['SgSizeSub', 'size_t SgSizeSub'], ['SgUllDec', 'unsigned long long SgUllDec']]) {
    let err = null;
    try { call(F, name); } catch (e) { err = e; }
    assert.ok(err, name + ' must throw instead of returning -1');
    assert.match(err.message, /^cpp2js: unsigned 64-bit result -1 is outside \[0, 2\^53\)/);
    assert.equal(err.cpp2js.where, F + ':' + lineOf(c.text, marker));
    assert.equal(status(F, name), 'partial', name);
    assert.ok(warningsAt(F, marker).some(w => w.row === 'lang.int64'), name + ' has a 64-bit warning');
  }
  assert.equal(call(F, 'SgSizeSubOk'), 4);
});

test('r2-14: a conditional lvalue is untranslated; invalid JS from one function never aborts the conversion', () => {
  const F = 'cond_lvalue.cpp';
  assertUntranslatedThrow(() => call(F, 'ClCondAssign'), F, assertReportedAt(F, '(true ? a : b) = 5', /conditional expression/));
  assert.equal(call(F, 'ClOk'), 1);
  // Fallback: force one function body to be invalid JavaScript (simulated converter bug).
  const original = Translator.prototype.stmtInner;
  let out;
  try {
    Translator.prototype.stmtInner = function (node, level, ind) {
      if (this.current && this.current.key === 'Broken' && node.type === 'Return') return ind + 'return let = ;';
      return original.call(this, node, level, ind);
    };
    out = convert({'Main.cpp': 'int Broken() { int x = 1; return x; }\nint Fine() { return 2; }\n'}, {id: 'regress'});
  } finally { Translator.prototype.stmtInner = original; }
  const b = fnEntry(out.report, 'Broken');
  assert.equal(b.status, 'untranslated');
  assert.ok(out.report.untranslated.some(u => u.line === 1 && /could not be emitted as valid JavaScript/.test(u.reason)));
  const t = instantiate(out.modules.client, ['Broken', 'Fine']).__t;
  assert.equal(t.Fine(), 2);
  assertUntranslatedThrow(() => t.Broken(), 'Main.cpp', 1, /valid JavaScript/);
});

test('r2-15: line splices inside literals lex; a file that cannot be parsed is a blocker, never silent', () => {
  const splice = 'const char* kMsg = "first part \\\nsecond part";\nint Ok() { return 1; }\n';
  const s = convert({'Main.cpp': splice}, {id: 'regress'});
  assert.deepEqual(s.report.parseErrors, []);
  assert.equal(instantiate(s.modules.client, ['Ok', 'kMsg']).__t.Ok(), 1);
  assert.equal(instantiate(s.modules.client, ['Ok', 'kMsg']).__t.kMsg, 'first part second part');
  assert.equal(fnEntry(s.report, 'Ok').status, 'translated');

  const bad = 'int Bad() {\n  return 1` ;\n}\nint Bad2() { return 2; }\n';
  const files = {'Good.cpp': 'int Good() { return 1; }\n', 'Bad.cpp': bad};
  const out = convert(files, {id: 'regress'});
  assert.equal(out.report.parseErrors.length, 1);
  const u = fnEntry(out.report, '<unparsed file Bad.cpp>');
  assert.equal(u.status, 'untranslated');
  assert.equal(u.untranslatedStatements, bad.split('\n').length);
  assert.ok(out.report.summary.untranslated >= 1 && out.report.summary.complete === false && out.report.summary.parseErrors === 1);
  assert.ok(out.report.untranslated.some(x => x.file === 'Bad.cpp' && x.line === 2 && /could not be parsed/.test(x.reason)));
  // Loading the module fails loudly (Main throws the untranslated error naming the file).
  const mod = instantiate(out.modules.client, ['Good']);
  assert.equal(mod.__t.Good(), 1);
  assertUntranslatedThrow(() => mod.Main('regress', 0, {}), 'Bad.cpp', 2, /could not be parsed/);

  // tools/migrate.cjs: the dropped file is a blocker and the conversion is reported as incomplete.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cpp2js-r2-'));
  try {
    const src = path.join(tmp, 'src');
    fs.mkdirSync(src);
    for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(src, k), v);
    const r = migrate(src, 'p_splice', path.join(tmp, 'out'));
    assert.equal(r.summary.blockers, 1);
    assert.equal(r.conversion.complete, false);
    const json = JSON.parse(fs.readFileSync(path.join(tmp, 'out', 'migration-report.json'), 'utf8'));
    assert.ok(json.blockers.some(b => b.path === 'Bad.cpp' && b.status === 'parse-error'));
    for (const k of ['blockers', 'sourceScripts', 'assetCandidates', 'issues']) assert.ok(k in json, k);
  } finally { fs.rmSync(tmp, {recursive: true, force: true}); }
});

test('r2-16: <algorithm> over std::string iterators uses the char codes', () => {
  const F = 'str_algo.cpp';
  assert.equal(call(F, 'SaCount'), 2);
  assert.equal(call(F, 'SaHasDigit', 'ab1'), true);
  assert.equal(call(F, 'SaHasDigit', 'ab'), false);
  assert.equal(call(F, 'SaFind', 'axb'), true);
  assert.equal(call(F, 'SaFind', 'ab'), false);
  assert.equal(call(F, 'SaCountIf'), 2);
  allTranslated(F, ['SaCount', 'SaHasDigit', 'SaFind', 'SaCountIf']);
  assertUntranslatedThrow(() => call(F, 'SaSort', {value: 'ba'}), F, assertReportedAt(F, 'std::sort(s.begin(), s.end())', /immutable/));
});

test('r2-17: a legacy DllMain returning FALSE stops the load (falsiness, not === false)', () => {
  const F = 'legacy_refuse.cpp';
  const c = load(F);
  assert.match(c.src, /if \(!DllMain\(null, 1 \/\* DLL_PROCESS_ATTACH \*\/, null\)\) return false;/);
  assert.match(c.src, /if \(!Load\(handle, /);
  assert.ok(!/=== false\) return false/.test(c.src));
  const mod = instantiate(c.src, ['LrLoaded']);
  assert.equal(mod.Main('regress', 0, {}), false);
  assert.equal(mod.__t.LrLoaded(), 0, 'Load must not run');
});

test('r2-18: std::string sizes are UTF-16 code units: non-ASCII plugins get a warning, CString::Length counts UTF-8', () => {
  assert.equal(call('strlen_utf8.cpp', 'SlStd'), 5);
  assert.ok(warningsAt('strlen_utf8.cpp', 'int SlStd').some(w => w.row === 'lang.utf16'));
  assert.equal(status('strlen_utf8.cpp', 'SlStd'), 'partial');
  assert.equal(call('strlen_utf8.cpp', 'SlCStr'), 6);
  assert.equal(status('strlen_utf8.cpp', 'SlCStr'), 'translated');
  assert.equal(call('strlen_ascii.cpp', 'SlAscii'), 5);
  assert.equal(status('strlen_ascii.cpp', 'SlAscii'), 'translated');
});

test('r2-19: sizeof(a) / sizeof(a[0]), sizeof(a) / sizeof(*a) and std::size(a) are a.length', () => {
  const F = 'sizeof_arr.cpp';
  assert.equal(call(F, 'SzCount'), 3);
  assert.equal(call(F, 'SzCountDeref'), 3);
  assert.equal(call(F, 'SzStdSize'), 3);
  assert.equal(call(F, 'SzLocal'), 4, 'int a[4] = {0} has four elements');
  const c = load(F);
  assert.deepEqual(c.report.untranslated, []);
  assert.match(c.src, /const kSzN = kSzArr\.length;/);
  allTranslated(F, ['SzCount', 'SzCountDeref', 'SzStdSize', 'SzLocal']);
});

test('r2: every reported untranslated site of the round-2 fixtures throws in the generated code', () => {
  for (const f of fs.readdirSync(DIR).filter(n => /\.cpp$/.test(n))) {
    const c = load(f);
    for (const u of c.report.untranslated) assert.ok(c.src.includes(JSON.stringify(u.file + ':' + u.line)), f + ': reported ' + u.line + ' (' + u.reason + ') has no throwing call');
  }
});
