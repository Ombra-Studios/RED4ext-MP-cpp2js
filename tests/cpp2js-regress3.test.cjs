'use strict';
// Regression tests for the cpp2js evaluation findings (round 3). Each fixture under tests/fixtures/cpp2js/regress_r3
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
const DIR = path.join(__dirname, 'fixtures', 'cpp2js', 'regress_r3');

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
function assertThrowsMatch(fn, re) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, 'expected a throw matching ' + re);
  assert.match(String(err && err.message), re);
  return err;
}

test('r3-1: a by-reference range-for that writes the loop variable (member call or assignment) writes the element', () => {
  const F = 'range_write.cpp';
  const names = ['RwDropSlots', 'RwSlotsAfterDrop', 'RwClearLabels', 'RwAppendLabels', 'RwNullNodes', 'RwResetOpts', 'RwResetOwned', 'RwByValueCopy', 'RwMoveOut', 'RwRefArg'];
  const t = fns(F, names);
  assert.equal(t.RwSlotsAfterDrop({obj: 1}), 3);
  assert.equal(t.RwClearLabels(), 0);
  assert.equal(t.RwAppendLabels(), 8);
  assert.equal(t.RwNullNodes(), 2);
  assert.equal(t.RwResetOpts(), 2);
  assert.equal(t.RwResetOwned(), 1);
  assert.equal(t.RwByValueCopy(), 3);
  assert.equal(t.RwMoveOut(), 20, 'std::move(loop variable) empties the element');
  assert.equal(t.RwRefArg(), 4, 'a T& argument of a plugin function writes the element');
  allTranslated(F, names);
  const c = load(F);
  for (const m of c.src.matchAll(/for \(const (\w+) of [^)]*\) \{([^}]*)\}/g)) assert.ok(!new RegExp('(^|[^.\\w])' + m[1] + ' (\\+)?= ').test(m[2]), 'const loop variable ' + m[1] + ' assigned in: ' + m[2]);
});

test('r3-2: 32-bit multiplication with large literals uses Math.imul in every context', () => {
  const F = 'imul.cpp';
  assert.equal(call(F, 'MuRet'), 3238976083);
  assert.equal(call(F, 'MuInit'), 3238976083);
  assert.equal(call(F, 'MuArg'), 3238976083);
  assert.equal(call(F, 'MuCmp'), 1);
  assert.equal(call(F, 'MuSigned'), -67153019);
  assert.equal(call(F, 'MuVar'), 15);
  assert.equal(call(F, 'MuSmall'), 3410065408);
  assert.equal(call(F, 'MuMix', 12345), 2505469355);
  allTranslated(F, ['MuRet', 'MuInit', 'MuArg', 'MuCmp', 'MuSigned', 'MuVar', 'MuSmall', 'MuMix']);
  const c = load(F);
  assert.ok(!/>>> 0 >>> 0/.test(c.src), 'no redundant double >>> 0');
  assert.ok(!/ \* (2246822507|0x85EBCA6B|987654321)/.test(c.src), 'large literal products never use plain *');
});

test('r3-3: emplace_back into vectors of pointers / smart pointers pushes the pointer itself', () => {
  const F = 'emplace_ptr.cpp';
  assert.equal(call(F, 'EpSmart'), 21);
  assert.equal(call(F, 'EpRaw'), 99);
  assert.equal(call(F, 'EpNoCtor'), 7);
  assert.equal(call(F, 'EpMakeShared'), 41);
  assert.equal(call(F, 'EpValue'), 5);
  allTranslated(F, ['EpSmart', 'EpRaw', 'EpNoCtor', 'EpMakeShared', 'EpValue']);
  const c = load(F);
  assert.ok(!/new EpBase\(new EpDerived|clone\(new EpFileSink/.test(c.src), JSON.stringify(c.src.match(/v\.push\([^\n]*/g)));
});

test('r3-4: std::array<T, N> keeps its size and value-initialises its elements', () => {
  const F = 'std_array.cpp';
  assert.equal(call(F, 'SaZero'), 0);
  assert.equal(call(F, 'SaPad'), 10);
  assert.equal(call(F, 'SaSize'), 3);
  assert.equal(call(F, 'SaStr'), '');
  assert.equal(call(F, 'SaRange'), 3);
  assert.equal(call(F, 'SaFill'), 14);
  assert.equal(call(F, 'SaConstSize'), 4);
  assert.equal(call(F, 'SaStructs'), 15);
  assert.equal(call(F, 'SaNoInit'), 6);
  allTranslated(F, ['SaZero', 'SaPad', 'SaSize', 'SaStr', 'SaRange', 'SaFill', 'SaConstSize', 'SaStructs', 'SaNoInit']);
  // A size the converter cannot evaluate is never an empty array: the declaration is untranslated.
  assertUntranslatedThrow(() => call(F, 'SaExtSize'), F, assertReportedAt(F, 'int SaExtSize', /not a constant/));
});

test('r3-5: size() results are unsigned 64-bit in comparisons, differences and size_t / auto locals', () => {
  const F = 'size_unsigned.cpp';
  assert.equal(call(F, 'SuCmp'), 0);
  assert.equal(call(F, 'SuCmpStr'), 0);
  // A wrapping difference never yields a silently different value: the run-time check throws.
  assertThrowsMatch(() => call(F, 'SuDiff'), /unsigned 64-bit/);
  assertThrowsMatch(() => call(F, 'SuAuto'), /unsigned 64-bit/);
  assertThrowsMatch(() => call(F, 'SuSizeT'), /unsigned 64-bit/);
  assert.equal(call(F, 'SuLoop'), 15);
  assert.equal(call(F, 'SuOk'), 2);
  assert.equal(call(F, 'SuMax'), 1);
  // Stored into (or cast to) a 32-bit int, the wrapped difference truncates exactly as in C++: no check, no warning.
  assert.equal(call(F, 'SuLastIndex'), -1);
  assert.equal(call(F, 'SuCastDiff'), -2);
  assert.equal(status(F, 'SuLastIndex'), 'translated');
  assert.equal(status(F, 'SuCastDiff'), 'translated');
  assert.equal(status(F, 'SuCmp'), 'translated');
  assert.equal(status(F, 'SuLoop'), 'translated');
  assert.match(load(F).src, /for \(let i = 0; i < v\.length; \+\+i\)/, 'a counter that only counts up from 0 needs no conversion');
});

test('r3-6: typed catch clauses select by std exception type; stoi / substr / at throw the standard types', () => {
  const F = 'typed_catch.cpp';
  assert.equal(call(F, 'TcNested'), 2);
  assert.equal(call(F, 'TcChain'), 2);
  assert.equal(call(F, 'TcStoiRange'), -1);
  assert.equal(call(F, 'TcStoiInvalid'), -2);
  assert.equal(call(F, 'TcSubstr'), -1);
  assert.equal(call(F, 'TcSubstrEnd'), 0);
  assert.equal(call(F, 'TcAt'), 5);
  assert.equal(call(F, 'TcWhat'), 'boom');
  assert.equal(call(F, 'TcRethrow'), 4);
  assert.equal(call(F, 'TcCatchAll'), 6);
  allTranslated(F, ['TcNested', 'TcChain', 'TcStoiRange', 'TcStoiInvalid', 'TcSubstr', 'TcSubstrEnd', 'TcAt', 'TcWhat', 'TcRethrow', 'TcCatchAll']);
  // Translator bugs (TypeError / ReferenceError) are never swallowed by a C++ handler.
  const src = load(F).src;
  assert.match(src, /__cpp2js\.isA\(__e\d*, "out_of_range"\)/);
  assert.ok((src.match(/instanceof TypeError/g) || []).length >= 1 || /__cpp2js\.rethrowBug\(/.test(src));
});

test('r3-6b: a catch-all never swallows a TypeError raised by translated code', () => {
  const text = 'struct BgS { int v = 1; };\nint BgRead(BgS* s) { try { return s->v; } catch (...) { return -1; } }\n' +
    'int BgTyped(BgS* s) { try { return s->v; } catch (const std::exception&) { return -1; } }\nint BgOk() { try { throw 1; } catch (...) { return 2; } }\n';
  const out = convert({'bug.cpp': text}, {id: 'bug'});
  const t = instantiate(out.modules.client, ['BgRead', 'BgTyped', 'BgOk']).__t;
  assert.equal(t.BgOk(), 2);
  assert.equal(t.BgRead({v: 3}), 3);
  // The module runs in its own vm context: compare the error name, not the host TypeError prototype.
  assert.throws(() => t.BgRead(null), e => e.name === 'TypeError');
  assert.throws(() => t.BgTyped(null), e => e.name === 'TypeError');
});

test('r3-7: virtual calls in a base constructor / destructor bind to the base version', () => {
  const F = 'virt_ctor.cpp';
  assert.equal(call(F, 'VcCtor'), 1);
  assert.equal(call(F, 'VcCtorThis'), 10);
  assert.equal(call(F, 'VcAfter'), 14);
  allTranslated(F, ['VcCtor', 'VcCtorThis', 'VcAfter']);
  assert.match(load(F).src, /VcBase\.prototype\.Kind\.call\(this\)/);
});

test('r3-8: 64-bit bitwise operators and int64 overflow are exact or throw, never silently wrong', () => {
  const F = 'int64_ops.cpp';
  assert.equal(call(F, 'I6Combine'), 4294967297);
  assert.equal(call(F, 'I6Mask'), 1);
  assert.equal(call(F, 'I6Xor'), 1);
  assertThrowsMatch(() => call(F, 'I6Wide'), /64-bit/);
  assertThrowsMatch(() => call(F, 'I6Mul'), /64-bit/);
  assertThrowsMatch(() => call(F, 'I6Add'), /64-bit/);
  assert.equal(call(F, 'I6Small'), 1200000001);
  const c = load(F);
  assert.ok(!/\) \| lo\b/.test(c.src), 'no 32-bit JS | on a 64-bit operand');
});

test('r3-9: moved-from containers, strings and smart pointers are left empty', () => {
  const F = 'move_from.cpp';
  assert.equal(call(F, 'MfAbandonSize'), 0);
  assert.equal(call(F, 'MfMapAbandon'), 0);
  assert.equal(call(F, 'MfMoveInit'), 2);
  assert.equal(call(F, 'MfMoveAssign'), 3);
  assert.equal(call(F, 'MfMoveStr'), 3);
  assert.equal(call(F, 'MfMoveSmart'), 11);
  assert.equal(call(F, 'MfMoveStruct'), 31);
  assert.equal(call(F, 'MfPush'), 1);
  assert.equal(call(F, 'MfMemberInit'), 4);
  assert.equal(call(F, 'MfConstMove'), 22, 'std::move of a const object copies');
  assert.deepEqual([...call(F, 'MfReturnLocal')], [1, 2]);
  assert.match(load(F).src, /let r = \[1, 2\];\n\s*return r;/, 'returning a moved local needs no transfer');
  const c = load(F);
  assert.ok(!c.report.dropped.some(d => d.row === 'lang.noop'), 'a construction from std::move is never dropped as a no-op');
  allTranslated(F, ['MfAbandon', 'MfAbandonSize', 'MfMapAbandon', 'MfMoveInit', 'MfMoveAssign', 'MfMoveStr', 'MfMoveSmart', 'MfMoveStruct', 'MfPush']);
});

test('r3-10: float storage rounds to single precision', () => {
  const F = 'float32.cpp';
  assert.equal(call(F, 'FlEq'), false);
  assert.equal(call(F, 'FlAcc'), 16777216);
  assert.equal(call(F, 'FlRet', 0.1), Math.fround(0.1));
  assert.equal(call(F, 'FlField'), false);
  assert.equal(call(F, 'FlAssign'), 16777216);
  assert.equal(call(F, 'FlDouble'), 0.1);
});

test('r3-11: a removed lock is reported once per declaration', () => {
  const F = 'lock_once.cpp';
  const c = load(F);
  const by = new Map();
  for (const d of c.report.dropped) { const k = d.file + ':' + d.line + ':' + d.row; by.set(k, (by.get(k) || 0) + 1); }
  for (const [k, n] of by) assert.equal(n, 1, 'dropped twice: ' + k);
  assert.ok(c.report.dropped.some(d => d.line === lineOf(c.text, 'static std::mutex')));
  assert.ok(c.report.dropped.some(d => d.line === lineOf(c.text, 'std::lock_guard')));
});
