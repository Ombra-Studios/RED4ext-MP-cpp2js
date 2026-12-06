'use strict';
// Independent behaviour tests for the RED4ext C++ -> RED4ext-MP JS converter (tools/cpp2js) and tools/migrate.cjs.
// Written from the specification only (public API + mapping table), never from the converter implementation.
//
// Public contract exercised here:
//   require('../tools/cpp2js/index.cjs').convert(input, {id}) -> {modules:{client?, server?}, report}
//   input: the C++ sources keyed by relative file name ({'Main.cpp': '...'}). The adapter below also accepts the
//          {files:{...}} and {files:[{path,text}]} spellings so the tests pin behaviour, not the argument shape.
//   modules.*: JS source of one plugin module, a single expression (tools/build.cjs wraps it in parentheses).
//   Untranslated constructs throw a descriptive error naming "<file>:<line>" only when reached, and are listed in
//   the report with file, line, reason and a suggested RED4ext-MP API. The report gives a per-function status
//   (translated / partial / untranslated).
// All fixtures under tests/fixtures/cpp2js are synthetic. Nothing here compiles or executes C++ input.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures', 'cpp2js');
// CPP2JS_INDEX lets a reviewer point the suite at another build of the converter.
const INDEX = process.env.CPP2JS_INDEX ? path.resolve(process.env.CPP2JS_INDEX) : path.join(ROOT, 'tools', 'cpp2js', 'index.cjs');
const MIGRATE = path.join(ROOT, 'tools', 'migrate.cjs');
const TIMEOUT = 60000;

const {runtimeSources} = require('../tools/build.cjs');
const core = vm.runInNewContext(runtimeSources('client').map(n => fs.readFileSync(path.join(ROOT, 'src', n), 'utf8')).join('\n') + '\nRED4extMP',
  {console, setTimeout, clearTimeout});

// ---------------------------------------------------------------------------------------------------------------
// Fixtures and converter adapter
// ---------------------------------------------------------------------------------------------------------------
const SOURCE_EXT = /\.(cpp|cc|cxx|hpp|hh|h|inl)$/i;
function readFixture(name) {
  const dir = path.join(FIXTURES, name), files = {};
  (function walk(d) {
    for (const e of fs.readdirSync(d, {withFileTypes: true}).sort((a, b) => a.name < b.name ? -1 : 1)) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && SOURCE_EXT.test(e.name)) files[path.relative(dir, p).split(path.sep).join('/')] = fs.readFileSync(p, 'utf8');
    }
  })(dir);
  assert.ok(Object.keys(files).length, 'fixture has no C++ sources: ' + name);
  return files;
}
const PLUGIN_FIXTURES = ['minimal', 'logger', 'legacy_unversioned', 'legacy_0x', 'query_variants', 'game_states', 'scripts_add',
  'address_hook', 'named_hook', 'rtti_native', 'execute_function', 'tweakdb', 'containers', 'control_flow', 'soup', 'non_ascii', 'injection'];

function shapeInput(shape, files) {
  if (shape === 'map') return files;
  if (shape === 'filesMap') return {files};
  if (shape === 'filesArray') return {files: Object.keys(files).map(p => ({path: p, text: files[p]}))};
  throw Error('unknown input shape ' + shape);
}
const moduleSource = m => typeof m === 'string' ? m : m && typeof m === 'object' ? (m.source ?? m.code ?? m.text ?? null) : null;
let detectedShape = null;
function convert(files, opts) {
  const {convert: conv} = require(INDEX);
  assert.equal(typeof conv, 'function', 'tools/cpp2js/index.cjs must export convert(input, {id})');
  if (detectedShape) return conv(shapeInput(detectedShape, files), opts);
  let first = null;
  for (const shape of ['map', 'filesMap', 'filesArray']) {
    try {
      const out = conv(shapeInput(shape, files), opts);
      if (out && out.modules && out.report && typeof moduleSource(out.modules.client) === 'string') { detectedShape = shape; return out; }
    } catch (e) { first ??= e; }
  }
  throw first ?? Error('convert() returned no client module for any accepted input spelling');
}
function inputShape() { if (!detectedShape) convert(readFixture('minimal'), {id: 'fixture_minimal'}); return detectedShape; }

const cache = new Map();
function convertFixture(name, {id = 'fixture_' + name, transform = null} = {}) {
  const key = name + '|' + id + '|' + (transform ? transform.name : '');
  if (!cache.has(key)) {
    let files = readFixture(name);
    if (transform) files = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, transform(v)]));
    const out = convert(files, {id});
    assert.ok(out && typeof out === 'object' && out.modules && typeof out.modules === 'object', name + ': convert must return {modules, report}');
    assert.ok(out.report && typeof out.report === 'object', name + ': convert must return a report object');
    const client = moduleSource(out.modules.client);
    assert.equal(typeof client, 'string', name + ': RED4ext C++ runs in the game, so a client module is expected');
    cache.set(key, {id, files, out, src: client, server: moduleSource(out.modules.server), report: out.report});
  }
  return cache.get(key);
}

// ---------------------------------------------------------------------------------------------------------------
// Source helpers
// ---------------------------------------------------------------------------------------------------------------
function lineOf(text, marker, nth = 1) {
  const lines = text.split(/\r\n|\n|\r/);
  let seen = 0;
  for (let i = 0; i < lines.length; i++) if (lines[i].includes(marker) && ++seen === nth) return i + 1;
  throw Error('marker not found in fixture: ' + marker);
}
function rangeOf(text, startMarker, endMarker) {
  const a = lineOf(text, startMarker), b = lineOf(text, endMarker);
  assert.ok(b >= a, `range markers out of order: ${startMarker} .. ${endMarker}`);
  return Array.from({length: b - a + 1}, (_, i) => a + i);
}
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const addBomCrlf = function bomCrlf(text) { return '\uFEFF' + text.replace(/\r?\n/g, '\r\n'); };

// ---------------------------------------------------------------------------------------------------------------
// Report helpers (key names are not part of the contract; content is)
// ---------------------------------------------------------------------------------------------------------------
const STATUSES = new Set(['translated', 'partial', 'untranslated']);
function* walk(value, depth = 0, seen = new Set()) {
  if (!value || typeof value !== 'object' || depth > 60 || seen.has(value)) return;
  seen.add(value);
  yield value;
  for (const v of Object.values(value)) yield* walk(v, depth + 1, seen);
}
const fileMatches = (v, file) => typeof v === 'string' && (v === file || v.endsWith('/' + file) || v.endsWith('\\' + file));
function locEntries(report, file, line) {
  const re = new RegExp('(?:^|[\\\\/\\s("\'`])' + escapeRe(file) + ':' + line + '(?!\\d)');
  const out = [];
  for (const o of walk(report)) {
    if (Array.isArray(o)) continue;
    const vals = Object.entries(o);
    const strHit = vals.some(([, v]) => typeof v === 'string' && re.test(v));
    const pairHit = vals.some(([, v]) => fileMatches(v, file)) && vals.some(([k, v]) => /line/i.test(k) && String(v) === String(line));
    if (strHit || pairHit) out.push(o);
  }
  return out;
}
function reportedLines(report, file) {
  const set = new Set(), re = new RegExp('(?:^|[\\\\/\\s("\'`])' + escapeRe(file) + ':(\\d+)', 'g');
  for (const o of walk(report)) {
    if (Array.isArray(o)) continue;
    const vals = Object.entries(o);
    for (const [, v] of vals) if (typeof v === 'string') for (const m of v.matchAll(re)) set.add(Number(m[1]));
    if (vals.some(([, v]) => fileMatches(v, file))) for (const [k, v] of vals) if (/^line$/i.test(k) && Number.isInteger(Number(v))) set.add(Number(v));
  }
  return set;
}
const excerpt = report => { try { return JSON.stringify(report).slice(0, 2500); } catch (e) { return String(e); } };
function assertReported(report, file, lines, {mention = null, label = ''} = {}) {
  lines = [].concat(lines);
  const entries = lines.flatMap(l => locEntries(report, file, l));
  assert.ok(entries.length > 0, `${label} expected a report entry for ${file}:${lines.join('|')}; report: ${excerpt(report)}`);
  if (mention) for (const re of [].concat(mention))
    assert.ok(entries.some(e => re.test(JSON.stringify(e))), `${label} report entry for ${file}:${lines.join('|')} must mention ${re}: ${JSON.stringify(entries).slice(0, 1500)}`);
  return entries;
}
function assertNotReported(report, file, line, label = '') {
  assert.equal(locEntries(report, file, line).length, 0, `${label} ${file}:${line} must not be reported: ${JSON.stringify(locEntries(report, file, line)).slice(0, 800)}`);
}
function functionStatuses(report, name) {
  const re = new RegExp('(?:^|::|\\.|\\s)' + escapeRe(name) + '(?:\\s*\\(|$)');
  const isName = v => typeof v === 'string' && re.test(v) && !/\.(cpp|hpp|h|cc)$/i.test(v);
  const out = new Set();
  for (const o of walk(report)) {
    if (Array.isArray(o)) continue;
    for (const [k, v] of Object.entries(o)) {
      if (!isName(k)) continue;
      if (STATUSES.has(v)) out.add(v);
      else if (v && typeof v === 'object') for (const x of Object.values(v)) if (STATUSES.has(x)) out.add(x);
    }
    if (Object.entries(o).some(([k, v]) => /name|function|fn|symbol|signature|qualified/i.test(k) && isName(v)))
      for (const v of Object.values(o)) if (STATUSES.has(v)) out.add(v);
  }
  return out;
}
function assertStatus(report, name, allowed, {only = false} = {}) {
  const got = functionStatuses(report, name);
  assert.ok(got.size > 0, `report must state translated/partial/untranslated for function ${name}; report: ${excerpt(report)}`);
  if (only) assert.ok([...got].every(s => allowed.includes(s)), `${name}: expected only ${allowed}, got ${[...got]}`);
  else assert.ok([...got].some(s => allowed.includes(s)), `${name}: expected one of ${allowed}, got ${[...got]}`);
  return got;
}
function untranslatedCallLocs(src) {
  const out = [];
  for (const m of src.matchAll(/untranslated\w*\s*\(\s*(["'`])([^"'`\n]{1,200}?):(\d+)(?::\d+)?\1/g)) out.push({file: m[2], line: Number(m[3])});
  return out;
}
function locOf(message, file) {
  const m = new RegExp('(?:^|[\\\\/\\s("\'`])' + escapeRe(file) + ':(\\d+)').exec(message);
  return m ? Number(m[1]) : null;
}
function assertUntranslatedError(err, file, lines, label = '') {
  assert.ok(err && typeof err.message === 'string', `${label} expected an Error, got ${String(err)}`);
  assert.match(err.message, /untranslat|not translated|cpp2js/i, `${label} error must say the construct was not translated: ${err.message}`);
  const at = locOf(err.message, file);
  assert.ok(at !== null && lines.includes(at), `${label} error must name ${file}:<${lines[0]}..${lines[lines.length - 1]}>: ${err.message}`);
  return at;
}

// ---------------------------------------------------------------------------------------------------------------
// Module evaluation and a mock CyberMP host
// ---------------------------------------------------------------------------------------------------------------
function assertParses(src, label) {
  assert.equal(typeof src, 'string', label + ': module source must be a string');
  assert.doesNotThrow(() => new vm.Script('(' + src + '\n)', {filename: label}), label + ' must be one JS expression (tools/build.cjs wraps it in parentheses)');
  assert.doesNotThrow(() => new vm.Script('"use strict";(' + src + '\n)', {filename: label}), label + ' must also parse in strict mode (the bundle is strict)');
}
function loadModule(src, sandbox = {}) {
  return vm.runInNewContext('"use strict";(' + src + '\n)', sandbox, {filename: 'converted.js', timeout: 5000});
}
function queryInfo(mod) {
  let info;
  try { info = mod.Query(); } catch (_) { info = undefined; }
  if (info && typeof info === 'object') return info;
  const draft = {};
  mod.Query(draft);
  return draft;
}
function verString(v) {
  if (typeof v === 'string') return v;
  if (!v || typeof v !== 'object') return String(v);
  const pre = v.prerelease && v.prerelease.type ? '-' + ['', 'alpha', 'beta', 'rc'][v.prerelease.type] + '.' + v.prerelease.number : '';
  return `${v.major}.${v.minor}.${v.patch}${pre}`;
}
function mockHost() {
  const stages = {}, ticks = new Map(), calls = [];
  let nextTick = 0;
  const player = {GetHudManager: (...a) => { calls.push(['GetHudManager', ...a]); return {kind: 'hud'}; }, GetEntityID: () => 1};
  const timeSystem = {SetGameTimeBySeconds: (...a) => { calls.push(['SetGameTimeBySeconds', ...a]); return true; }};
  const TweakDB = {};
  for (const m of ['getFlat', 'getRecord', 'getRecords', 'query', 'setFlat', 'setFlats', 'setFlatNoUpdate', 'updateRecord', 'createRecord'])
    TweakDB[m] = (...a) => { calls.push(['TweakDB.' + m, ...a]); return m === 'getFlat' ? 100 : m === 'getRecords' || m === 'query' ? [] : m === 'getRecord' ? {record: a[0]} : true; };
  const hook = mode => (c, m, f) => { calls.push([mode, c, m, f]); };
  const game = {
    onTweak: f => { stages.onTweak = f; }, onInit: f => { stages.onInit = f; }, onGameLoaded: f => { stages.onGameLoaded = f; },
    observeBefore: hook('observeBefore'), observeAfter: hook('observeAfter'), override: hook('override'),
    getSingleton: n => ({singleton: n}), toVariant: (v, t) => ({v, t}), fromVariant: x => x && x.v,
    GetPlayer: () => { calls.push(['GetPlayer']); return player; },
    ScriptGameInstance: {GetTimeSystem: () => timeSystem},
    TweakDB,
    hashes: {toCname: s => s, fromCname: s => s, toResref: s => s, fromResref: s => s, toTweakdbid: s => s, fromTweakdbid: s => s}
  };
  const mp = {game, setTick: f => { const id = ++nextTick; ticks.set(id, f); return id; }, clearTick: id => { ticks.delete(id); }, getLauncherSettingsJSON: () => '{}'};
  return {
    mp, calls, stages,
    dispatch(...names) { for (const n of names) { assert.equal(typeof stages[n], 'function', 'runtime did not subscribe to mp.game.' + n); stages[n](); } },
    tick(n = 1) { for (let i = 0; i < n; i++) for (const f of [...ticks.values()]) f(); }
  };
}
function recordingLog() {
  const entries = [];
  const rec = level => m => entries.push({level, text: String(m).replace(/^\[RED4ext-MP\/client\/[^\]]+\] /, '')});
  return {entries, log: {debug: rec('debug'), info: rec('info'), warn: rec('warn'), error: rec('error'), log: rec('log')}};
}
// Runs a converted module in core.createRuntime (client side) against the mock host. The converted plugin is wrapped
// only to observe what it does: thrown errors, scripts.Add paths and hooking.Attach targets are recorded and then
// forwarded unchanged to the real SDK.
function runConverted(src, {assets = []} = {}) {
  const host = mockHost(), {entries, log} = recordingLog();
  const sandbox = {};
  const mod = loadModule(src, sandbox);
  assert.equal(typeof mod.Main, 'function', 'converted module must expose Main');
  const info = queryInfo(mod);
  const thrown = [], scriptCalls = [], attachCalls = [];
  const wrapSdk = s => {
    const d = Object.getOwnPropertyDescriptors(s);
    d.scripts = {value: Object.freeze({...s.scripts, Add: (h, p, ...rest) => { scriptCalls.push(p); return s.scripts.Add(h, p, ...rest); }}), enumerable: true};
    d.hooking = {value: Object.freeze({...s.hooking, Attach: (h, t, ...rest) => { attachCalls.push(t); return s.hooking.Attach(h, t, ...rest); }}), enumerable: true};
    return Object.freeze(Object.defineProperties({}, d));
  };
  const wrapper = {
    Query: (...a) => mod.Query(...a),
    Main(h, r, s) { try { return mod.Main(h, r, wrapSdk(s)); } catch (e) { thrown.push({reason: r, error: e}); throw e; } }
  };
  if (typeof mod.Supports === 'function') wrapper.Supports = () => mod.Supports();
  let probeSdk = null;
  const probe = {Query: () => ({id: 'cpp2js_probe', version: '1.0.0', side: 'client', dependencies: [info.id]}), Supports: () => 1,
    Main(h, r, s) { if (r === 0) probeSdk = s; return true; }};
  const rt = core.createRuntime({side: 'client', mp: host.mp, log, assets, plugins: [wrapper, probe]});
  return {
    rt, host, sandbox, mod, info, thrown, scriptCalls, attachCalls, entries,
    texts: () => entries.map(e => e.text),
    start() { rt.start(); },
    probe() { assert.ok(probeSdk, 'probe plugin did not load'); return probeSdk; },
    errors: () => rt.diagnostics().errors
  };
}
function runFixture(name, opts = {}) {
  const c = convertFixture(name, opts);
  return {...runConverted(c.src, opts), report: c.report, files: c.files, src: c.src, id: c.id};
}
function assertLines(run, expected, label = '') {
  const texts = run.texts();
  for (const line of expected) assert.ok(texts.includes(line), `${label} missing log line ${JSON.stringify(line)}; got ${JSON.stringify(texts)}`);
}
function assertNoErrors(run, label = '') {
  const errors = run.errors(); // array from the runtime's vm realm: compare by content
  assert.equal(errors.length, 0, label + ' runtime reported plugin errors: ' + JSON.stringify(errors));
}

// A client SDK object with every capability the mock host offers, used to check generated member chains.
let referenceSdk = null;
function getReferenceSdk() {
  if (referenceSdk) return referenceSdk;
  const host = mockHost();
  const rt = core.createRuntime({side: 'client', mp: host.mp, log: recordingLog().log,
    plugins: [{Query: () => ({id: 'reference', version: '1.0.0'}), Supports: () => 1, Main(h, r, s) { if (r === 0) referenceSdk = s; return true; }}]});
  rt.start();
  return referenceSdk;
}
function stripJsStringsAndComments(src) {
  let out = '', i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const j = src.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; out += ' '; continue; }
    if (c === '"' || c === "'" || c === '`') {
      i++;
      while (i < n && src[i] !== c) { if (src[i] === '\\') i++; i++; }
      i++; out += '""'; continue;
    }
    out += c; i++;
  }
  return out;
}
const SDK_TOP = 'logger|gameStates|hooking|scripts|rttiSystem|natives|hashing|values|containers|versions|jobs|nativeEnums|game';
function missingSdkMembers(src, sdk) {
  const code = stripJsStringsAndComments(src), missing = new Set();
  const re = new RegExp('\\.\\s*(' + SDK_TOP + ')\\s*\\.\\s*([A-Z][\\w$]*)(?:\\s*\\.\\s*([A-Z][\\w$]*))?', 'g');
  for (const m of code.matchAll(re)) {
    const [, top, second, third] = m;
    const base = sdk[top];
    if (!base || !(second in base)) { missing.add(top + '.' + second); continue; }
    const next = base[second];
    if (third && next && (typeof next === 'object' || typeof next === 'function') && !(third in next)) missing.add(top + '.' + second + '.' + third);
  }
  return [...missing];
}

// ---------------------------------------------------------------------------------------------------------------
// Contract and invariants over every fixture
// ---------------------------------------------------------------------------------------------------------------
test('convert(input, {id}) returns a client module and a JSON-serializable report', {timeout: TIMEOUT}, () => {
  const c = convertFixture('minimal');
  assert.ok(['map', 'filesMap', 'filesArray'].includes(inputShape()));
  assertParses(c.src, 'minimal client');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(c.report)), 'report must be JSON-serializable (migrate writes it to migration-report.json)');
  const frozen = Object.freeze({...readFixture('minimal')});
  assert.doesNotThrow(() => convert(frozen, {id: 'fixture_frozen'}), 'convert must not mutate its input');
});

test('every fixture converts to parseable, deterministic single-expression modules', {timeout: TIMEOUT * 2}, () => {
  for (const name of PLUGIN_FIXTURES) {
    const c = convertFixture(name);
    assertParses(c.src, name + ' client');
    if (c.server !== null && c.server !== undefined) assertParses(c.server, name + ' server');
    const again = convert(readFixture(name), {id: c.id});
    assert.equal(moduleSource(again.modules.client), c.src, name + ': output must be deterministic');
    assert.equal(JSON.stringify(again.report), JSON.stringify(c.report), name + ': report must be deterministic');
    const mod = loadModule(c.src, {});
    assert.equal(typeof mod.Query, 'function', name + ': Query missing');
    assert.equal(queryInfo(mod).id, c.id + '_client', name + ': client module id must be <id>_client');
  }
});

test('every untranslated call site in generated code points at a real line and is listed in the report', {timeout: TIMEOUT * 2}, () => {
  for (const name of PLUGIN_FIXTURES) {
    const c = convertFixture(name);
    for (const {file, line} of untranslatedCallLocs(c.src)) {
      const key = Object.keys(c.files).find(k => fileMatches(k, file) || fileMatches(file, k));
      assert.ok(key, `${name}: untranslated location names unknown file ${file}`);
      assert.ok(line >= 1 && line <= c.files[key].split(/\r\n|\n|\r/).length, `${name}: ${file}:${line} is outside the file`);
      assert.ok(locEntries(c.report, file, line).length || locEntries(c.report, key, line).length,
        `${name}: ${file}:${line} is emitted as untranslated but missing from the report; report: ${excerpt(c.report)}`);
    }
  }
});

test('generated code only uses SDK members that exist in this worktree (v0.2.0)', {timeout: TIMEOUT * 2}, () => {
  const sdk = getReferenceSdk();
  assert.ok(sdk && sdk.natives && sdk.rttiSystem && sdk.hashing, 'reference SDK incomplete');
  for (const name of PLUGIN_FIXTURES) {
    const c = convertFixture(name);
    assert.deepEqual(missingSdkMembers(c.src, sdk), [], name + ': generated code calls SDK members that do not exist (rule 3)');
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Pattern families
// ---------------------------------------------------------------------------------------------------------------
test('minimal plugin: Query/Supports fold to values and Main runs in the runtime', {timeout: TIMEOUT}, () => {
  const c = convertFixture('minimal');
  const mod = loadModule(c.src);
  const info = mod.Query();
  assert.ok(info && typeof info === 'object', 'Query() must work without a draft argument (return-object form)');
  assert.equal(info.id, 'fixture_minimal_client');
  assert.equal(info.side, 'client');
  assert.equal(info.name, 'FixtureMinimal');
  assert.equal(info.author, 'cpp2js tests');
  assert.equal(verString(info.version), '1.2.3', 'version macros from version.h must be expanded');
  assert.equal(info.runtime, 'independent');
  assert.equal(verString(info.sdk), '1.0.0');
  assert.equal(mod.Supports(), 1);
  const run = runFixture('minimal');
  run.start();
  assertLines(run, ['minimal: loaded']);
  assert.ok(!run.texts().includes('minimal: unloaded'), 'Unload branch must not run on Load');
  run.rt.stop();
  assertLines(run, ['minimal: unloaded']);
  assert.equal(run.thrown.length, 0);
  for (const fn of ['Main', 'Query', 'Supports']) assertStatus(c.report, fn, ['translated'], {only: true});
});

test('logger variants: plain/F/W/WF, printf formats, wide strings, saved globals and aliases', {timeout: TIMEOUT}, () => {
  const run = runFixture('logger');
  assert.equal(run.mod.Supports(), 0, 'RED4EXT_API_VERSION_1_COMPAT_0 is 0');
  run.start();
  const byText = new Map(run.entries.map(e => [e.text, e.level]));
  const expect = [
    ['logger: plain info', 'info'], ['logger: plain warn', 'warn'], ['logger: plain error', 'error'],
    ['logger: concat works', 'info'], ['logger: escapes AA "q" back\\slash', 'info'],
    ['logger: int=-7 uint=42 str=abc', 'info'], ['logger: u64=42 hex=000000000000002A', 'info'],
    ['logger: percent=50% pad=[   42] left=[7   ]', 'warn'], ['logger: float=3.14', 'error'],
    ['logger: wide ăîșțâ ✓', 'info'], ['logger: wide fmt Țară #3', 'info'],
    ['logger: alias debug ok', 'debug'], ['helper: value=5', 'info']
  ];
  for (const [text, level] of expect) {
    assert.ok(byText.has(text), `missing log line ${JSON.stringify(text)}; got ${JSON.stringify(run.texts())}`);
    assert.equal(byText.get(text), level, text);
  }
  const ptr = run.texts().find(t => t.startsWith('logger: ptr='));
  assert.ok(ptr && ptr.endsWith(' after=9'), '%p must not shift the following arguments: ' + ptr);
  run.rt.stop();
  assertLines(run, ['logger: bye']);
  assertNoErrors(run);
  assertStatus(run.report, 'LogFromHelper', ['translated'], {only: true});
});

test('early v1 unversioned names and *_LATEST macros are adapted and reported', {timeout: TIMEOUT}, () => {
  const run = runFixture('legacy_unversioned');
  const info = queryInfo(run.mod);
  assert.equal(info.name, 'FixtureUnversioned');
  assert.equal(verString(info.version), '0.4.2');
  assert.equal(info.runtime, 'independent', 'RED4EXT_RUNTIME_LATEST cannot be known from source: independent + report note');
  assert.match(verString(info.sdk), /^\d+\.\d+\.\d+/);
  const [maj, min] = verString(info.sdk).split('.').map(Number);
  assert.ok(maj > 0 || min >= 5, 'sdk must be >= 0.5.0 for the loader');
  assert.ok([0, 1].includes(run.mod.Supports()));
  assert.match(JSON.stringify(run.report), /RED4EXT_RUNTIME_LATEST/, 'the runtime substitution must be noted in the report');
  run.start();
  assertLines(run, ['unversioned: load']);
  run.rt.stop();
  assertLines(run, ['unversioned: unload']);
});

test('pre-1.0 (0.x) Load/PostLoad/Unload/DllMain are reported as legacy, never silently accepted', {timeout: TIMEOUT}, () => {
  const c = convertFixture('legacy_0x');
  const text = c.files['Main.cpp'], json = JSON.stringify(c.report);
  assert.match(json, /DllMain/, 'DllMain must appear in the report');
  assert.match(json, /legacy|0\.x|pre-?1\.0|IRED4ext/i, 'the report must flag the pre-1.0 API');
  const legacy = ['Load', 'DllMain'].map(n => functionStatuses(c.report, n));
  assert.ok(legacy.some(s => s.has('partial') || s.has('untranslated')), 'Load or DllMain must be partial/untranslated: ' + excerpt(c.report));
  for (const marker of ['// aInterface->hooking->Attach', '/* RED4ext::RTTIRegistrator::Add']) {
    const line = lineOf(text, marker);
    assertNotReported(c.report, 'Main.cpp', line, 'commented-out code');
    assert.ok(!untranslatedCallLocs(c.src).some(l => l.line === line), 'commented-out code must not become an untranslated call');
  }
  const mod = loadModule(c.src);
  if (typeof mod.Main === 'function') {
    const run = runConverted(c.src);
    try { run.start(); } catch (e) { assertUntranslatedError(e, 'Main.cpp', Array.from({length: text.split('\n').length}, (_, i) => i + 1), 'legacy Main'); }
    run.rt.stop();
  }
});

test('Query variants: prerelease SemVer, build-specific runtime FileVer, compat SDK version', {timeout: TIMEOUT}, () => {
  const c = convertFixture('query_variants');
  const info = queryInfo(loadModule(c.src));
  assert.equal(info.name, 'FixtureQueryVariants');
  assert.equal(verString(info.version), '2.7.0-beta.2', 'constexpr version variables and SEMVER_EX must fold');
  assert.ok(info.runtime && typeof info.runtime === 'object', 'RED4EXT_V1_RUNTIME_VERSION_2_31 is a FileVer');
  assert.deepEqual([info.runtime.major, info.runtime.minor, info.runtime.build, info.runtime.revision], [3, 0, 80, 51928]);
  assert.equal(verString(info.sdk), '0.5.0');
});

test('game states: member, aggregate and designated-lambda styles map to sdk.gameStates.Add', {timeout: TIMEOUT}, () => {
  const run = runFixture('game_states');
  run.start();
  assertLines(run, ['states: registered']);
  run.host.dispatch('onTweak', 'onInit');
  assertLines(run, ['states: init enter']);
  assert.ok(!run.texts().includes('states: running enter'));
  run.host.dispatch('onGameLoaded');
  assertLines(run, ['states: running enter']);
  run.host.tick(2);
  assertLines(run, ['states: running update 1', 'states: running update 2']);
  assertNoErrors(run);
  run.rt.stop();
  assertLines(run, ['states: running exit', 'states: shutdown enter']);
  for (const fn of ['OnInitEnter', 'OnRunningEnter', 'OnRunningUpdate']) assertStatus(run.report, fn, ['translated'], {only: true});
});

test('scripts->Add: literal path normalized under assets/, computed path untranslated and lazy', {timeout: TIMEOUT}, () => {
  const text = readFixture('scripts_add')['Main.cpp'];
  const first = runFixture('scripts_add', {id: 'fixture_scripts'});
  try { first.start(); } catch (_) { /* undeclared asset: only the path is needed here */ }
  assert.equal(first.scriptCalls.length, 1, 'scripts.Add must be called once on Load');
  const p = first.scriptCalls[0];
  assert.equal(typeof p, 'string');
  assert.ok(!p.includes('\\'), 'path separators must be normalized: ' + p);
  assert.ok(p.startsWith('assets/'), 'scripts must live under assets/: ' + p);
  assert.ok(p.split('/').every(s => s && s !== '.' && s !== '..'), 'no empty, . or .. segments: ' + p);
  assert.ok(!/\.reds$/i.test(p), '.reds must not be passed at runtime: ' + p);
  assert.ok(p.split('/').includes('fixture_scripts'), 'path must be namespaced by plugin id: ' + p);
  assert.match(p, /FixtureMod(\.redscripts?)?$/);
  const asset = /\.redscripts?$/i.test(p) ? p : p + '/Fixture.redscripts';
  const run = runFixture('scripts_add', {id: 'fixture_scripts', assets: [asset]});
  run.start();
  assertLines(run, ['scripts: adding', 'scripts: done']);
  assert.ok(!run.texts().includes('scripts: add failed'));
  const computed = rangeOf(text, 'static void AddFromDllDirectory', 'aSdk->scripts->Add(aHandle, computedScripts)');
  assert.ok(computed.some(l => locEntries(run.report, 'Main.cpp', l).length), 'computed script path must be reported: ' + excerpt(run.report));
  run.rt.stop();
  const unload = run.thrown.find(t => t.reason === 1);
  assert.ok(unload, 'reaching the computed path on Unload must throw');
  assertUntranslatedError(unload.error, 'Main.cpp', computed, 'computed scripts path');
});

test('address hooks stay untranslated: throw when reached, reported with a named-hook suggestion', {timeout: TIMEOUT}, () => {
  const files = readFixture('address_hook'), hooks = files['Hooks.cpp'];
  const run = runFixture('address_hook');
  assert.throws(() => run.start());
  const load = run.thrown.find(t => t.reason === 0);
  assert.ok(load, 'Main(Load) must throw when it reaches the address hook');
  assertUntranslatedError(load.error, 'Hooks.cpp', rangeOf(hooks, 'bool FixtureHooks::Install', 'void FixtureHooks::Uninstall'), 'Install');
  assertLines(run, ['hooks: main load', 'hooks: calls=0']);
  assert.ok(!run.texts().includes('hooks: installed'));
  assertReported(run.report, 'Hooks.cpp', lineOf(hooks, 'RED4ext::UniversalRelocBase::Resolve(kRefreshHash)'), {label: 'Resolve'});
  assertReported(run.report, 'Hooks.cpp', lineOf(hooks, 'aSdk->hooking->Attach('), {mention: [/hooking/, /address|hook/i], label: 'Attach'});
  assertReported(run.report, 'Hooks.cpp', lineOf(hooks, 'aSdk->hooking->Detach('), {label: 'Detach'});
  const install = functionStatuses(run.report, 'Install');
  assert.ok(install.size && !(install.size === 1 && install.has('translated')), 'Install cannot be reported as translated: ' + [...install]);
  assertStatus(run.report, 'Describe', ['translated']);
});

test('named hook hint: literal class/method target maps to a named hook or is reported with that hint', {timeout: TIMEOUT}, () => {
  const text = readFixture('named_hook')['Main.cpp'];
  const run = runFixture('named_hook');
  const attachLine = lineOf(text, 'aSdk->hooking->Attach(aHandle, onDeathFunc'), lookupLine = lineOf(text, 'GetClass("PlayerPuppet")');
  let started = true;
  try { run.start(); } catch (_) { started = false; }
  if (started) {
    assertLines(run, ['named: attached']);
    run.host.dispatch('onTweak', 'onInit');
    const hook = run.host.calls.find(c => ['override', 'observeBefore', 'observeAfter'].includes(c[0]) && c[1] === 'PlayerPuppet' && c[2] === 'OnDeath');
    assert.ok(hook, 'translated named hook must reach mp.game with PlayerPuppet.OnDeath; calls: ' + JSON.stringify(run.host.calls.map(c => c.slice(0, 3))));
    try { hook[3]({}, () => undefined); } catch (_) { /* the original call convention is not under test */ }
    assertLines(run, ['named: player died']);
  } else {
    const load = run.thrown.find(t => t.reason === 0);
    assert.ok(load, 'Main(Load) failed without throwing from the converted code');
    assertUntranslatedError(load.error, 'Main.cpp', [lookupLine, attachLine], 'named hook');
    assertReported(run.report, 'Main.cpp', [lookupLine, attachLine], {mention: [/PlayerPuppet/, /OnDeath/, /hooking/], label: 'named hook'});
  }
  const hint = rangeOf(text, 'static void AttachKbmHint', 'reinterpret_cast<void**>(&g_kbmOriginal));');
  assertReported(run.report, 'Main.cpp', hint, {mention: /hooking/, label: 'address hook with name hint'});
  if (started) {
    run.rt.stop();
    const unload = run.thrown.find(t => t.reason === 1);
    assert.ok(unload, 'the address hook reached on Unload must throw');
    assertUntranslatedError(unload.error, 'Main.cpp', hint, 'AttachKbmHint');
  }
});

test('RTTI registration and native functions run through the mp-local rttiSystem', {timeout: TIMEOUT}, () => {
  const run = runFixture('rtti_native');
  run.start();
  assertLines(run, ['rtti: callbacks queued']);
  assertNoErrors(run, 'register callbacks');
  const sdk = run.probe();
  const cls = sdk.rttiSystem.GetClass('FixturePhases');
  assert.ok(cls, 'class FixturePhases must be registered after the RTTI seal');
  const exec = (fn, ...args) => fn.flags.isStatic ? fn.Execute(...args) : fn.Execute(cls.CreateInstance(), ...args);
  const setFn = cls.GetFunction('SetPhase'), getFn = cls.GetFunction('GetPhase');
  assert.ok(setFn && getFn, 'class natives must be registered');
  assert.equal(exec(setFn, 3), true);
  assert.equal(exec(getFn), 3);
  assert.equal(exec(setFn, 9), false, 'out-pointer result must become the return value');
  assert.equal(exec(getFn), 3);
  const add = sdk.rttiSystem.GetFunction('Fixture_Add');
  assert.ok(add, 'global native must be registered');
  assert.equal(add.Execute(2, 3), 5, 'GetParameter order must become parameter order');
  for (const fn of ['SetPhase', 'GetPhase', 'Fixture_Add', 'RegisterTypes']) assertStatus(run.report, fn, ['translated', 'partial']);
  assertStatus(run.report, 'PostRegisterTypes', ['partial']);
  run.rt.stop();
});

test('ExecuteFunction family: globals and handles translate, static class calls stay untranslated', {timeout: TIMEOUT}, () => {
  const text = readFixture('execute_function')['Main.cpp'];
  const run = runFixture('execute_function');
  run.start();
  assertLines(run, ['exec: registered']);
  run.host.dispatch('onTweak', 'onInit', 'onGameLoaded');
  assertLines(run, ['exec: got player', 'exec: got hud manager']);
  assert.ok(run.host.calls.some(c => c[0] === 'GetPlayer'));
  assert.ok(run.host.calls.some(c => c[0] === 'GetHudManager'));
  const timeLine = lineOf(text, '"gameTimeSystem"');
  const timeCall = run.host.calls.find(c => c[0] === 'SetGameTimeBySeconds');
  if (timeCall) {
    assert.equal(timeCall[1], 3600);
    assertLines(run, ['exec: time set']);
  } else {
    assertReported(run.report, 'Main.cpp', timeLine, {label: 'system class call'});
    assert.ok(run.errors().some(e => locOf(e.message, 'Main.cpp') === timeLine), 'untranslated system call must have thrown when reached');
  }
  const staticLine = lineOf(text, '"FixtureStaticUtils"');
  assertReported(run.report, 'Main.cpp', staticLine, {mention: /ExecuteStaticFunction/, label: 'static class call'});
  assert.ok(!run.errors().some(e => locOf(e.message, 'Main.cpp') === staticLine), 'static call must not throw before it is reached');
  run.rt.stop();
  const unload = run.thrown.find(t => t.reason === 1);
  assert.ok(unload, 'static class call reached on Unload must throw');
  assertUntranslatedError(unload.error, 'Main.cpp', [staticLine], 'static call');
});

test('TweakDB: flats and records use record paths; undocumented ops and binary writers are untranslated', {timeout: TIMEOUT}, () => {
  const text = readFixture('tweakdb')['Main.cpp'];
  const run = runFixture('tweakdb');
  run.start();
  assertLines(run, ['tweak: registered']);
  run.host.dispatch('onTweak');
  const calls = run.host.calls.filter(c => String(c[0]).startsWith('TweakDB.'));
  assert.ok(calls.some(c => c[0] === 'TweakDB.getFlat' && c[1] === 'Items.FixtureJacket.price'), 'TweakDBID literal must become the record path: ' + JSON.stringify(calls));
  assertLines(run, ['tweak: read price']);
  const thrownLine = (run.errors().map(e => locOf(e.message, 'Main.cpp')).find(l => l !== null)) ?? Infinity;
  const translatedOrReported = (line, done, what) => assert.ok(done || locEntries(run.report, 'Main.cpp', line).length || thrownLine < line,
    `${what} (Main.cpp:${line}) was neither performed nor reported`);
  translatedOrReported(lineOf(text, 'tdb->GetFlatValue(quality)'), calls.some(c => c[0] === 'TweakDB.getFlat' && c[1] === 'Items.FixtureJacket.quality'), 'base + suffix TweakDBID');
  translatedOrReported(lineOf(text, 'tdb->CreateRecord('), calls.some(c => c[0] === 'TweakDB.createRecord' && c[1] === 'Items.FixtureClone'), 'CreateRecord');
  translatedOrReported(lineOf(text, 'tdb->UpdateRecord('), calls.some(c => c[0] === 'TweakDB.updateRecord' && c[1] === 'Items.FixtureClone'), 'UpdateRecord');
  const addQueryLine = lineOf(text, 'tdb->AddQuery(');
  assertReported(run.report, 'Main.cpp', addQueryLine, {label: 'TweakDB.AddQuery'});
  const writer = rangeOf(text, 'static void WriteTweakBinary', 'out.write(');
  assert.ok(writer.some(l => locEntries(run.report, 'Main.cpp', l).length), 'binary .tweakdb writer must be reported');
  run.rt.stop();
  const unload = run.thrown.find(t => t.reason === 1);
  assert.ok(unload, 'undocumented TweakDB op reached on Unload must throw');
  assertUntranslatedError(unload.error, 'Main.cpp', rangeOf(text, 'static void UnsupportedTweaks', 'tdb->AddQuery('), 'UnsupportedTweaks');
});

test('Handle, DynArray and CString keep their observable behaviour', {timeout: TIMEOUT}, () => {
  const run = runFixture('containers');
  run.start();
  assertLines(run, ['containers: total=42 size=2 first=20', 'containers: name=Night City len=10 eq=1', 'containers: handle=null',
    'containers: item=Night City', 'containers: item=Watson']);
  assertNoErrors(run);
  run.rt.stop();
  assertStatus(run.report, 'Main', ['translated', 'partial']);
});

test('control flow, integer semantics and lambdas behave like C++', {timeout: TIMEOUT}, () => {
  const run = runFixture('control_flow');
  run.start();
  assertLines(run, [
    'flow: q=3 r=-3 m=1 half=2147483647 big=1099511627776',
    'flow: classify=100,200,300,-1',
    'flow: sum=20 countdown=15',
    'flow: byValue=1 byRef=5 twice=42',
    'flow: counter=7 mode=5',
    'flow: vsize=4 vsum=10 label=abcdef len=6',
    'flow: flag=1'
  ]);
  assertNoErrors(run);
  run.rt.stop();
  for (const fn of ['Classify', 'SumUntil', 'Countdown', 'Main']) assertStatus(run.report, fn, ['translated'], {only: true});
});

test('macros/templates/unsupported soup: nothing is silently dropped', {timeout: TIMEOUT}, () => {
  const text = readFixture('soup')['Main.cpp'];
  const run = runFixture('soup');
  const L = m => lineOf(text, m);
  assert.throws(() => run.start());
  const load = run.thrown.find(t => t.reason === 0);
  assert.ok(load, 'Main(Load) must throw at the first untranslated statement');
  assertUntranslatedError(load.error, 'Main.cpp', [L('SoupTwice<int32_t>(21)'), L('auto* soupBase')], 'soup Load');
  assertLines(run, ['soup: start', 'soup: square=36 mode=2', 'soup: text mentions reinterpret_cast<int*>(p) and VirtualProtect']);
  assert.ok(!run.texts().includes('soup: end'), 'statements after an untranslated one must not run');
  // Constructs with no RED4ext-MP equivalent must be in the report at their line.
  for (const marker of ['auto* soupBase', 'std::memcpy(', 'std::thread soupWorker', 'MessageBoxW(', 'VirtualProtect(soupBase'])
    assertReported(run.report, 'Main.cpp', L(marker), {label: marker});
  assert.ok(rangeOf(text, 'static bool SoupSafeRead', '__except (EXCEPTION_EXECUTE_HANDLER)').some(l => locEntries(run.report, 'Main.cpp', l).length), 'SEH __try/__except must be reported');
  // Every statement of Main(Load) is either emitted (its identifier survives) or reported.
  const statements = [
    ['aSdk->logger->Info(aHandle, SOUP_GREETING)', ['soup: start']], ['SOUP_SQUARE(6)', ['soup: square=']],
    ['soup: text mentions', ['soup: text mentions']], ['SoupTwice<int32_t>(21)', ['soup: twice=', 'SoupTwice']],
    ['auto* soupBase', ['soupBase']], ['void* soupValue', ['soupValue']], ['SoupSafeRead(soupBase', ['SoupSafeRead']],
    ['SoupBits soupBits;', ['soupBits']], ['soupBits.real', ['soupBits']], ['std::memcpy(', ['memcpy']],
    ['std::thread soupWorker', ['soupWorker']], ['soupWorker.detach', ['detach']], ['MessageBoxW(', ['MessageBoxW']],
    ['DWORD soupOld', ['soupOld']], ['VirtualProtect(soupBase', ['soupBase, 16', 'PAGE_EXECUTE_READWRITE']],
    ['SoupVec soupSum', ['soupSum']], ['goto soupEnd', ['soupEnd']], ['"soup: end"', ['soup: end']]
  ];
  for (const [marker, tokens] of statements) {
    const line = L(marker);
    assert.ok(tokens.some(t => run.src.includes(t)) || locEntries(run.report, 'Main.cpp', line).length,
      `Main.cpp:${line} (${marker}) was dropped: neither emitted nor reported`);
  }
  for (const marker of ['// aSdk->hooking->Attach', '/* VirtualProtect(nullptr', 'soup: text mentions']) assertNotReported(run.report, 'Main.cpp', L(marker), marker);
  const main = functionStatuses(run.report, 'Main');
  assert.ok(main.size && !(main.size === 1 && main.has('translated')), 'Main with untranslated statements cannot be "translated": ' + [...main]);
  assertStatus(run.report, 'SoupSafeRead', ['untranslated', 'partial']);
});

test('non-ASCII text survives exactly, also with a UTF-8 BOM and CRLF line endings', {timeout: TIMEOUT}, () => {
  const expected = ['unicode: Bună ziua, ăâîșț ĂÂÎȘȚ', 'unicode: wide „citat” 🚗', 'unicode: u8 literal ș', 'unicode: escape șț', 'unicode: Țepeș|7'];
  for (const transform of [null, addBomCrlf]) {
    const run = runFixture('non_ascii', {transform});
    const info = queryInfo(run.mod);
    assert.equal(info.name, 'FixtureUnicodeȘ');
    assert.equal(info.author, 'Autor Țară');
    run.start();
    assertLines(run, expected, transform ? 'BOM+CRLF' : 'LF');
    assert.ok(!run.texts().some(t => t.includes('\uFEFF') || t.includes('\r')), 'BOM/CR must not leak into strings');
    run.rt.stop();
  }
});

test('BOM and CRLF do not shift reported line numbers', {timeout: TIMEOUT}, () => {
  for (const name of ['soup', 'address_hook', 'tweakdb']) {
    const lf = convertFixture(name), crlf = convertFixture(name, {transform: addBomCrlf});
    for (const file of Object.keys(lf.files)) {
      assert.deepEqual([...reportedLines(crlf.report, file)].sort((a, b) => a - b), [...reportedLines(lf.report, file)].sort((a, b) => a - b), `${name}/${file}`);
    }
    assert.deepEqual(untranslatedCallLocs(crlf.src), untranslatedCallLocs(lf.src), name + ': runtime locations must not shift');
  }
  const run = runFixture('minimal', {transform: addBomCrlf});
  run.start();
  assertLines(run, ['minimal: loaded']);
  run.rt.stop();
});

test('hostile strings, comments and identifiers cannot break out of the generated module', {timeout: TIMEOUT}, () => {
  const run = runFixture('injection');
  assert.equal(queryInfo(run.mod).name, 'Fixture"Injection\'</script>');
  run.start();
  assertLines(run, ['inject: "); globalThis.pwned = 1; ("', 'inject: ${globalThis.pwned = 2} `tick` </script> \\',
    'inject: \'); globalThis.pwned = 4; (\'', 'inject: names=27', 'inject: special=6']);
  assert.equal(run.sandbox.pwned, undefined, 'input text was executed as JS');
  assert.equal(globalThis.pwned, undefined);
  run.rt.stop();
});

// ---------------------------------------------------------------------------------------------------------------
// Hostile and malformed input: bounded work, no hang, no crash, no file access outside the input
// ---------------------------------------------------------------------------------------------------------------
// Self-contained (serialized into a child process): builds the input files for one hostile case.
function hostileInput(name, fixturesDir) {
  const fs = require('node:fs'), path = require('node:path');
  const read = f => fs.readFileSync(path.join(fixturesDir, 'hostile', f), 'utf8');
  const head = 'RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason, const RED4ext::v1::Sdk* aSdk)\n{\n';
  const tail = '    return true;\n}\n';
  const main = body => ({'Main.cpp': head + body + tail});
  let seed = 0x2F6B3A1D;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed; };
  switch (name) {
    case 'unterminated_string': case 'unterminated_comment': case 'unbalanced': case 'macro_bomb':
      return {[name + '.cpp']: read(name + '.cpp')};
    case 'include_cycle':
      return {'include_cycle_main.cpp': read('include_cycle_main.cpp'), 'include_cycle_a.h': read('include_cycle_a.h'), 'include_cycle_b.h': read('include_cycle_b.h')};
    case 'deep_parens': return main('    int x = ' + '('.repeat(100000) + '1' + ')'.repeat(100000) + ';\n');
    case 'deep_parens_unclosed': return main('    int x = ' + '('.repeat(200000) + '\n');
    case 'deep_braces': return main('{'.repeat(50000) + 'aSdk->logger->Info(aHandle, "deep");' + '}'.repeat(50000) + '\n');
    case 'deep_if': return main('    ' + 'if (aReason == 0) '.repeat(20000) + 'aSdk->logger->Info(aHandle, "deep if");\n');
    case 'deep_templates': return main('    ' + 'RED4ext::DynArray<'.repeat(30000) + 'int' + '>'.repeat(30000) + ' values;\n');
    case 'deep_lambdas': return main('    auto f = ' + '[]() { return '.repeat(10000) + '1' + '; }()'.repeat(10000) + ';\n');
    case 'deep_ternary': return main('    int t = ' + '1 ? '.repeat(50000) + '1' + ' : 0'.repeat(50000) + ';\n');
    case 'long_binary_chain': return main('    int s = ' + '1 + '.repeat(200000) + '1;\n');
    case 'deep_namespaces': return {'Main.cpp': 'namespace n { '.repeat(20000) + 'int v = 1;' + ' }'.repeat(20000) + '\n'};
    case 'deep_preprocessor': return {'Main.cpp': '#if 1\n'.repeat(20000) + 'int v = 1;\n' + '#endif\n'.repeat(20000)};
    case 'macro_param_bomb': return {'Main.cpp': '#define F(x) x x\n' + head + '    int v = ' + 'F('.repeat(48) + '1' + ')'.repeat(48) + ';\n' + tail};
    case 'huge_file': {
      const line = '    aSdk->logger->Info(aHandle, "huge file line with some padding padding padding");\n';
      return main(line.repeat(Math.ceil(32 * 1024 * 1024 / line.length)));
    }
    case 'many_files': {
      const files = {};
      for (let i = 0; i < 20000; i++) files['src/f' + i + '.cpp'] = 'static int v' + i + ' = ' + i + ';\n';
      return files;
    }
    case 'many_statements': return main('    aSdk->logger->Info(aHandle, "s");\n'.repeat(60000));
    case 'long_identifier': return main('    int ' + 'a'.repeat(2000000) + ' = 1;\n');
    case 'long_string_literal': return main('    aSdk->logger->Info(aHandle, "' + 'x'.repeat(4000000) + '");\n');
    case 'backslash_continuations': return {'Main.cpp': '#define LONG_MACRO \\\n' + '  1 + \\\n'.repeat(200000) + '  1\n'};
    case 'comment_openers': return {'Main.cpp': '/*'.repeat(200000) + ' x ' + '*'.repeat(200000)};
    case 'slashes': return {'Main.cpp': '/'.repeat(500000)};
    case 'escaped_quotes': return {'Main.cpp': ('"' + '\\'.repeat(3)).repeat(200000)};
    case 'spaces_then_garbage': return {'Main.cpp': ' '.repeat(2000000) + '@#$`'};
    case 'angle_brackets': return main('    ' + '<'.repeat(300000) + '\n');
    case 'scope_operators': return main('    RED4ext' + '::'.repeat(300000) + 'x;\n');
    case 'raw_string_unterminated': return main('    const char* s = R"delim(' + ')"'.repeat(100000) + '\n');
    case 'binary_garbage': {
      let s = '';
      for (let i = 0; i < 200000; i++) s += String.fromCharCode(rnd() & 0xFF);
      return {'Main.cpp': s + '\0\0\0'};
    }
    case 'lone_surrogates': return main('    aSdk->logger->Info(aHandle, "\uD800 lone \uDFFF");\n    // \uDBFF\n');
    case 'cr_only_line_endings': {
      const m = main('    aSdk->logger->Info(aHandle, "cr only");\n');
      m['Main.cpp'] = m['Main.cpp'].replace(/\n/g, '\r');
      return m;
    }
    case 'pragma_and_directives': return {'Main.cpp': '#pragma pack(push, 1)\n#pragma once\n#pragma warning(disable: 4996)\n#line 999999999 "fake.cpp"\n#error stop here\n#include\n#define\n#undef\n#ifdef\n' + head + tail};
    case 'digraphs_trigraphs': return main('    <% %> <: :> %: %:%: ??= ??/ ??( ??)\n');
    case 'empty_input': return {};
    case 'empty_file': return {'Main.cpp': ''};
    case 'not_a_plugin': return {'util.cpp': 'static int Helper(int a)\n{\n    return a * 2;\n}\n'};
    case 'hostile_names': return {'../../evil.cpp': 'int a;\n', 'C:\\Windows\\evil.cpp': 'int b;\n', 'sub/../../x.h': 'int c;\n', 'nul\u0000name.cpp': 'int d;\n', '/etc/passwd': 'int e;\n', ['__proto__']: 'int f;\n'};
    default: throw Error('unknown hostile case ' + name);
  }
}
function childMain() {
  const vm = require('node:vm');
  const result = {ok: false};
  let out;
  const files = hostileInput(process.env.CPP2JS_CASE, process.env.CPP2JS_FIXTURES);
  const t0 = Date.now();
  try {
    out = require(process.env.CPP2JS_INDEX).convert(shapeInput(process.env.CPP2JS_SHAPE, files), {id: 'hostile_case'});
    result.ok = true;
  } catch (e) {
    result.errorName = e && e.constructor ? e.constructor.name : typeof e;
    result.isRangeError = e instanceof RangeError;
    result.message = String(e && e.message !== undefined ? e.message : e).slice(0, 500);
  }
  result.ms = Date.now() - t0;
  const leak = /\[fonts\]|root:x:0:0|CPP2JS_OUTSIDE_SECRET/;
  if (result.ok) {
    result.hasReport = !!(out && out.report && typeof out.report === 'object');
    result.parse = {};
    for (const side of ['client', 'server']) {
      const m = out && out.modules && out.modules[side];
      const src = typeof m === 'string' ? m : m && typeof m === 'object' ? (m.source ?? m.code ?? m.text) : null;
      if (src === null || src === undefined) continue;
      try { new vm.Script('"use strict";(' + src + '\n)'); result.parse[side] = 'ok'; } catch (e) { result.parse[side] = String(e && e.message).slice(0, 200); }
      result.leak = result.leak || leak.test(src);
    }
    let text = '';
    try { text = JSON.stringify(out.report); } catch (e) { result.reportError = String(e && e.message); }
    result.reportMentionsLimit = /limit|too large|too big|too many|too long|size|depth|nest|exceed|skip|truncat/i.test(text);
    result.reportLeak = leak.test(text);
  }
  process.stdout.write(JSON.stringify(result));
}
function runHostile(name, timeout) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'cpp2js-hostile-'));
  try {
    const code = [shapeInput, hostileInput, childMain].map(f => f.toString()).join('\n') + '\nchildMain();\n';
    const res = spawnSync(process.execPath, ['-e', code], {cwd, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024,
      env: {...process.env, CPP2JS_INDEX: INDEX, CPP2JS_CASE: name, CPP2JS_FIXTURES: FIXTURES, CPP2JS_SHAPE: inputShape()}});
    assert.ok(!res.error, `${name}: converter did not finish within ${timeout} ms (${res.error && res.error.code})`);
    assert.equal(res.signal, null, `${name}: converter process killed by ${res.signal}`);
    assert.equal(res.status, 0, `${name}: converter process crashed: ${String(res.stderr).slice(0, 1500)}`);
    assert.deepEqual(fs.readdirSync(cwd), [], `${name}: convert() must not write files`);
    return JSON.parse(res.stdout);
  } finally { fs.rmSync(cwd, {recursive: true, force: true}); }
}
const DESCRIPTIVE = /limit|too |size|depth|nest|exceed|input|invalid|empty|file|unterminated|unexpected|syntax|parse|unsupported|no (?:c\+\+ )?source|path|name/i;
const HOSTILE = {
  unterminated_string: 'any', unterminated_comment: 'any', unbalanced: 'any', macro_bomb: 'any', include_cycle: 'any',
  deep_parens: 'any', deep_parens_unclosed: 'any', deep_braces: 'any', deep_if: 'any', deep_templates: 'any', deep_lambdas: 'any',
  deep_ternary: 'any', long_binary_chain: 'any', deep_namespaces: 'any', deep_preprocessor: 'any', macro_param_bomb: 'any',
  huge_file: 'limit', many_files: 'limit', many_statements: 'any', long_identifier: 'any', long_string_literal: 'any',
  backslash_continuations: 'any', comment_openers: 'any', slashes: 'any', escaped_quotes: 'any', spaces_then_garbage: 'any',
  angle_brackets: 'any', scope_operators: 'any', raw_string_unterminated: 'any', binary_garbage: 'any', lone_surrogates: 'any',
  cr_only_line_endings: 'any', pragma_and_directives: 'any', digraphs_trigraphs: 'any', empty_input: 'any', empty_file: 'any',
  not_a_plugin: 'any', hostile_names: 'any'
};
for (const [name, expectation] of Object.entries(HOSTILE)) {
  test('hostile input never hangs or crashes: ' + name, {timeout: 150000}, () => {
    const r = runHostile(name, name === 'huge_file' || name === 'many_files' ? 120000 : 60000);
    if (r.ok) {
      assert.ok(r.hasReport, name + ': a successful conversion must include a report');
      for (const [side, verdict] of Object.entries(r.parse)) assert.equal(verdict, 'ok', `${name}: ${side} module does not parse`);
      assert.ok(!r.reportError, name + ': report must be JSON-serializable: ' + r.reportError);
      if (expectation === 'limit') assert.ok(r.reportMentionsLimit, name + ': oversized input must be refused or reported as over a limit');
    } else {
      assert.ok(!r.isRangeError && !['TypeError', 'ReferenceError', 'InternalError'].includes(r.errorName),
        `${name}: internal failure instead of a descriptive error: ${r.errorName}: ${r.message}`);
      assert.match(r.message, DESCRIPTIVE, `${name}: error must say what was wrong with the input`);
    }
    assert.ok(!r.leak && !r.reportLeak, name + ': content from outside the input leaked into the output');
  });
}

// ---------------------------------------------------------------------------------------------------------------
// tools/migrate.cjs
// ---------------------------------------------------------------------------------------------------------------
function snapshot(dir, skip = null) {
  const out = [];
  (function walkDir(d) {
    for (const name of fs.readdirSync(d).sort()) {
      const p = path.join(d, name);
      if (skip && p === skip) continue;
      const st = fs.lstatSync(p);
      const rel = path.relative(dir, p).split(path.sep).join('/');
      if (st.isSymbolicLink()) out.push(rel + ' -> ' + fs.readlinkSync(p));
      else if (st.isDirectory()) { out.push(rel + '/'); walkDir(p); }
      else out.push(rel + ' ' + crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'));
    }
  })(dir);
  return out;
}
function copyFixture(name, dest) {
  for (const [rel, text] of Object.entries(readFixture(name))) {
    const p = path.join(dest, rel);
    fs.mkdirSync(path.dirname(p), {recursive: true});
    fs.writeFileSync(p, text);
  }
}
function readTree(dir) {
  const files = {};
  (function walkDir(d) {
    for (const e of fs.readdirSync(d, {withFileTypes: true})) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walkDir(p); else files[path.relative(dir, p).split(path.sep).join('/')] = fs.readFileSync(p, 'utf8');
    }
  })(dir);
  return files;
}
function withTemp(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cpp2js-migrate-'));
  try { return fn(root); } finally { fs.rmSync(root, {recursive: true, force: true}); }
}
function makeSource(root, fixture = 'minimal') {
  const src = path.join(root, 'source');
  copyFixture(fixture, path.join(src, 'src'));
  fs.writeFileSync(path.join(src, 'plugin.dll'), 'not executable');
  fs.mkdirSync(path.join(src, 'scripts'));
  fs.writeFileSync(path.join(src, 'scripts', 'Fixture.reds'), '// synthetic redscript\npublic func FixtureAnswer() -> Int32 { return 42; }\n');
  return src;
}

test('migrate converts C++ sources into a disabled client module and keeps the report contract', {timeout: TIMEOUT}, () => withTemp(root => {
  const {migrate} = require(MIGRATE);
  const src = makeSource(root), out = path.join(root, 'out');
  const before = snapshot(root);
  const result = migrate(src, 'fixture_mig', out);
  assert.equal(result.summary.blockers, 1);
  assert.equal(result.summary.sourceScripts, 1);
  assert.equal(result.summary.assetCandidates, 0);
  assert.equal(typeof result.summary.issues, 'number');
  assert.deepEqual(snapshot(root, out), before, 'migrate must not write outside the new output directory or change the source');
  const report = JSON.parse(fs.readFileSync(path.join(out, 'migration-report.json'), 'utf8'));
  for (const key of ['blockers', 'sourceScripts', 'assetCandidates', 'issues']) assert.ok(Array.isArray(report[key]), 'report key kept: ' + key);
  const fragment = JSON.parse(fs.readFileSync(path.join(out, 'plugins.fragment.json'), 'utf8'));
  for (const side of ['client', 'server']) {
    assert.equal(fragment[side].length, 1);
    assert.equal(fragment[side][0].enabled, false, side + ' module must stay disabled');
    assert.equal(fragment[side][0].path, `plugins/fixture_mig/${side}.js`);
  }
  const client = fs.readFileSync(path.join(out, 'plugins/fixture_mig/client.js'), 'utf8');
  assertParses(client, 'migrated client.js');
  const run = runConverted(client);
  assert.equal(run.info.id, 'fixture_mig_client');
  run.start();
  assertLines(run, ['minimal: loaded'], 'migrated client.js');
  run.rt.stop();
  const server = vm.runInNewContext('(' + fs.readFileSync(path.join(out, 'plugins/fixture_mig/server.js'), 'utf8') + '\n)');
  assert.equal(server.Query().id, 'fixture_mig_server');
  assert.throws(() => server.Main('fixture_mig_server', 0, {}), 'server scaffold must still refuse to load');
  assertStatus(report, 'Main', ['translated']);
}));

test('migrate report lists untranslated constructs with file and line', {timeout: TIMEOUT}, () => withTemp(root => {
  const {migrate} = require(MIGRATE);
  const src = makeSource(root, 'address_hook'), out = path.join(root, 'out');
  migrate(src, 'fixture_hooks', out);
  const report = JSON.parse(fs.readFileSync(path.join(out, 'migration-report.json'), 'utf8'));
  const hooks = readFixture('address_hook')['Hooks.cpp'];
  assertReported(report, 'Hooks.cpp', lineOf(hooks, 'aSdk->hooking->Attach('), {mention: /hooking/, label: 'migrate report'});
  const fragment = JSON.parse(fs.readFileSync(path.join(out, 'plugins.fragment.json'), 'utf8'));
  assert.equal(fragment.client[0].enabled, false);
  const client = fs.readFileSync(path.join(out, 'plugins/fixture_hooks/client.js'), 'utf8');
  const run = runConverted(client);
  assert.throws(() => run.start(), err => assertUntranslatedError(err, 'Hooks.cpp', rangeOf(hooks, 'bool FixtureHooks::Install', 'void FixtureHooks::Uninstall')) !== null);
}));

test('migrate CLI keeps working; --scaffold-only restores the old scaffold', {timeout: TIMEOUT}, () => withTemp(root => {
  const src = makeSource(root);
  const cli = (...args) => spawnSync(process.execPath, [MIGRATE, ...args], {cwd: root, encoding: 'utf8', timeout: TIMEOUT});
  const converted = cli(src, 'fixture_cli', path.join(root, 'converted'));
  assert.equal(converted.status, 0, converted.stderr);
  const summary = JSON.parse(converted.stdout).summary;
  for (const key of ['blockers', 'sourceScripts', 'assetCandidates', 'issues']) assert.equal(typeof summary[key], 'number', key);
  const scaffold = cli(src, 'fixture_old', path.join(root, 'scaffold'), '--scaffold-only');
  assert.equal(scaffold.status, 0, scaffold.stderr);
  const client = vm.runInNewContext('(' + fs.readFileSync(path.join(root, 'scaffold/plugins/fixture_old/client.js'), 'utf8') + '\n)');
  assert.equal(client.Query().id, 'fixture_old_client');
  assert.throws(() => client.Main('fixture_old_client', 0, {}), /Manual port incomplete/);
  const oldReport = JSON.parse(fs.readFileSync(path.join(root, 'scaffold/migration-report.json'), 'utf8'));
  for (const key of ['blockers', 'sourceScripts', 'assetCandidates', 'issues']) assert.ok(Array.isArray(oldReport[key]), key);
  const usage = cli();
  assert.notEqual(usage.status, 0);
  assert.match(usage.stderr, /Usage/);
  const existing = cli(src, 'fixture_cli', path.join(root, 'converted'));
  assert.notEqual(existing.status, 0, 'existing output directories must be refused');
}));

test('migrate never follows includes or symlinks outside the source and refuses unsafe targets', {timeout: TIMEOUT}, () => withTemp(root => {
  const {migrate} = require(MIGRATE);
  const secretDir = path.join(root, 'outside');
  fs.mkdirSync(secretDir);
  const secret = '#define CPP2JS_LEAK "CPP2JS_OUTSIDE_SECRET"\nstatic const char* kLeak = "CPP2JS_OUTSIDE_SECRET";\n';
  fs.writeFileSync(path.join(secretDir, 'outside_secret.h'), secret);
  fs.writeFileSync(path.join(secretDir, 'outside_code.cpp'), 'static const char* kLeak2 = "CPP2JS_OUTSIDE_SECRET";\n');
  const src = path.join(root, 'source');
  fs.mkdirSync(path.join(src, 'src'), {recursive: true});
  const abs = path.join(secretDir, 'outside_secret.h').split(path.sep).join('/');
  fs.writeFileSync(path.join(src, 'src', 'Main.cpp'), [
    '// Synthetic: includes that point outside the source tree.',
    '#include "../../outside/outside_secret.h"',
    '#include "../outside/outside_secret.h"',
    `#include "${abs}"`,
    '#include "linked_secret.h"',
    'RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason, const RED4ext::v1::Sdk* aSdk)',
    '{',
    '    aSdk->logger->Info(aHandle, CPP2JS_LEAK);',
    '    return true;',
    '}', ''].join('\n'));
  let linked = true;
  try {
    fs.symlinkSync(path.join(secretDir, 'outside_secret.h'), path.join(src, 'src', 'linked_secret.h'), 'file');
    fs.symlinkSync(secretDir, path.join(src, 'linked_dir'), 'dir');
  } catch (_) { linked = false; /* symlinks need extra rights on some Windows setups */ }
  const before = snapshot(root);
  const out = path.join(root, 'out');
  migrate(src, 'fixture_safe', out);
  assert.deepEqual(snapshot(root, out), before, 'nothing outside the output directory may change' + (linked ? '' : ' (symlinks unavailable)'));
  for (const [rel, text] of Object.entries(readTree(out))) assert.ok(!text.includes('CPP2JS_OUTSIDE_SECRET'), rel + ' contains content from outside the source tree');
  assert.throws(() => migrate(src, 'fixture_safe', out), /new directory/);
  assert.throws(() => migrate(src, '../escape', path.join(root, 'other')), /Plugin id/);
  assert.ok(!fs.existsSync(path.join(root, 'other')));
  if (linked) {
    assert.throws(() => migrate(path.join(src, 'linked_dir'), 'fixture_link', path.join(root, 'link_out')), /symlink/i);
    assert.ok(!fs.existsSync(path.join(root, 'link_out')));
  }
}));

// ---------------------------------------------------------------------------------------------------------------
// Documentation language (rule 6): Romanian with comma-below ș/ț, never the cedilla look-alikes
// ---------------------------------------------------------------------------------------------------------------
test('converter docs are Romanian with correct diacritics', () => {
  for (const rel of ['docs/CPP2JS.md', 'docs/MIGRATION.md']) {
    const file = path.join(ROOT, rel);
    assert.ok(fs.existsSync(file), rel + ' missing');
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text, /[ăâîșțĂÂÎȘȚ]/, rel + ' must be written in Romanian with diacritics');
    assert.doesNotMatch(text, /[şţŞŢ]/, rel + ' uses cedilla ş/ţ instead of comma-below ș/ț');
    assert.match(text, /cpp2js|--scaffold-only/i, rel + ' must describe the converter');
  }
});
