'use strict';
// Smoke tests for tools/cpp2js (converter internals and end-to-end runs). The behaviour suite is tests/cpp2js.test.cjs.
// Fixtures under tests/fixtures/cpp2js/{lifecycle,natives,legacy,hooks} are synthetic. No C++ input is executed.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const {convertProject, convert} = require('../tools/cpp2js/index.cjs');
const {lex} = require('../tools/cpp2js/lexer.cjs');
const {Preprocessor} = require('../tools/cpp2js/preprocess.cjs');
const {parse} = require('../tools/cpp2js/parser.cjs');
const {ROWS, RUNTIME_ROWS, createIndex} = require('../tools/cpp2js/mappings.cjs');
const {runtimeSources} = require('../tools/build.cjs');

const src = n => fs.readFileSync(path.join(ROOT, 'src', n), 'utf8');
const core = vm.runInNewContext(runtimeSources('client').map(src).join('\n') + '\nRED4extMP', {console, setTimeout, clearTimeout});

function fixture(name) {
  const dir = path.join(__dirname, 'fixtures', 'cpp2js', name), files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, {withFileTypes: true})) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.(cpp|hpp|h)$/.test(e.name)) files.push({path: path.relative(dir, p).split(path.sep).join('/'), text: fs.readFileSync(p, 'utf8')});
    }
  })(dir);
  return files;
}
function host() {
  const stages = {}, ticks = new Map();
  let next = 0;
  const game = {onTweak: f => { stages.onTweak = f; }, onInit: f => { stages.onInit = f; }, onGameLoaded: f => { stages.onGameLoaded = f; }, observeBefore() {}, observeAfter() {}, override() {}};
  return {stages, ticks, mp: {game, setTick: f => { ticks.set(++next, f); return next; }, clearTick: id => ticks.delete(id)}};
}
function quietLog(lines) {
  const put = level => m => lines.push(level + ' ' + String(m).replace(/^\[RED4ext-MP\/client\/[^\]]+\] /, ''));
  return {debug: put('debug'), info: put('info'), warn: put('warn'), error: put('error'), log: put('log')};
}

test('lexer keeps wide/raw strings and line numbers; preprocessor expands plugin macros only', () => {
  const {tokens} = lex('#define TWICE(x) ((x) * 2)\nint a = TWICE(3);\nconst wchar_t* w = L"\\u0103\\u021B";\nauto r = R"x(a")x";\n', 'm.cpp');
  const pp = new Preprocessor();
  const out = pp.run(tokens);
  assert.ok(out.some(t => t.v === '*'), 'function-like macro expanded');
  const wide = out.find(t => t.t === 'str' && t.pre === 'L');
  assert.equal(wide.s, 'ăț');
  assert.equal(wide.line, 3);
  assert.equal(out.find(t => t.raw).s, 'a"');
  assert.ok(!out.some(t => t.v === 'RED4EXT_V1_SEMVER'), 'no unknown macro invented');
});

test('parser turns unparsable regions into opaque nodes instead of failing', () => {
  const {tokens} = lex('int ok() { return 1; }\nvoid bad() { int x = (1 + ; }\nint after = 2;\n', 'p.cpp');
  const ast = parse(tokens);
  const fn = ast.decls.find(d => d.type === 'FuncDef' && d.name === 'bad');
  assert.ok(fn.body.body.some(s => s.type === 'Opaque'), 'statement-level recovery');
  assert.ok(ast.decls.some(d => d.type === 'VarDecl' && d.declarators[0].name === 'after'), 'parsing continues after the error');
});

test('mapping table is data-driven and v0.3.0 rows stay disabled for v0.2.0', () => {
  const ids = new Set();
  for (const r of ROWS) { assert.ok(!ids.has(r.id), 'duplicate row id ' + r.id); ids.add(r.id); assert.match(r.status, /^(direct|adapted|dropped|unavailable)$/); }
  const v2 = createIndex('0.2.0'), v3 = createIndex('0.3.0');
  for (const id of ['natives.GetClass', 'natives.New', 'natives.ExecuteStaticFunction']) {
    assert.equal(v2.enabled(id), false, id);
    assert.equal(v3.enabled(id), true, id);
    assert.match(v2.future(id), /0\.3\.0/);
  }
  // The capabilities these rows require are the ones the 0.3.x runtime reports for the class catalog (src/core.js).
  const coreSource = src('core.js');
  for (const [id, cap] of [['natives.GetClass', 'classCatalog'], ['natives.ExecuteStaticFunction', 'staticCalls'], ['natives.New', 'constructors']]) {
    assert.ok(ROWS.find(r => r.id === id).caps.includes(cap), id + ' requires ' + cap);
    assert.ok(coreSource.includes(cap + ':live('), cap + ' is a capability of the runtime');
  }
});

test('runtime version table matches src/sdk-values.js', () => {
  const createSdkValues = vm.runInNewContext(src('sdk-values.js') + '\ncreateSdkValues', {});
  const table = createSdkValues(core.versions).RuntimeVersions;
  for (const [key, build, revision] of RUNTIME_ROWS) assert.deepEqual({...table[key]}, {major: 3, minor: 0, build, revision}, key);
});

test('lifecycle fixture runs in core.createRuntime: Main, RTTI callbacks, natives, ticks and shutdown', () => {
  const r = convertProject(fixture('lifecycle'), {pluginId: 'garden'});
  assert.equal(r.report.summary.untranslatedSites, 0, JSON.stringify(r.report.untranslated));
  const mod = vm.runInNewContext('"use strict";(' + r.code + '\n)', {});
  assert.deepEqual(JSON.parse(JSON.stringify(mod.Query())), {id: 'garden_client', side: 'client', name: 'Garden', author: 'cpp2js tests', version: '1.4.2', runtime: 'independent',
    sdk: '1.0.0', minRuntimeVersion: '0.2.0', requiresCapabilities: ['gameLifecycle', 'hashing', 'rttiSystem', 'runningTicks']});
  let sdk;
  const main = mod.Main;
  mod.Main = function (h, reason, s) { sdk = s; return main.call(this, h, reason, s); };
  const lines = [], h = host();
  const rt = core.createRuntime({side: 'client', mp: h.mp, log: quietLog(lines), plugins: [mod]});
  rt.start();
  h.stages.onTweak(); h.stages.onInit(); h.stages.onGameLoaded();
  for (let i = 0; i < 100; i++) for (const f of [...h.ticks.values()]) f();
  const cls = sdk.rttiSystem.GetClass('Garden');
  const bloom = cls.GetStaticFunctions().find(f => f.GetShortName() === 'GetBloomCount');
  assert.equal(bloom.Execute(5), 10);
  assert.equal(bloom.Execute(1), 8);
  assert.equal(sdk.rttiSystem.GetFunction('Garden_Describe').Execute('hi'), 'hi!');
  rt.stop();
  assert.deepEqual(lines, ['info Garden loading', 'info history total 45, half 22', 'info running tick 100 (history 3)', 'warn Garden shutting down', 'info Garden unloaded']);
  assert.equal(rt.diagnostics().errors.length, 0);
});

test('natives fixture maps game calls, variants, TweakDB and script paths; static calls stay untranslated', () => {
  const r = convertProject(fixture('natives'), {pluginId: 'garden'});
  for (const needle of ['__sdk.natives.ExecuteGlobalFunction("GetPlayer")', '__sdk.natives.ScriptGameInstance.GetSystem("UISystem")',
    '__sdk.natives.TweakDB.SetFlat("Items.Garden.price", price * 2.0)', 'tdb.CreateRecord("Items.Garden2", "gamedataItem_Record")',
    '__sdk.natives.Variant.Local("String", "Nova")', '"assets/garden/scripts/Garden.redscripts"', 'puppet.RegisterFunction(greet)'])
    assert.ok(r.code.includes(needle), 'missing ' + needle);
  const reasons = r.report.untranslated.map(u => u.file + ':' + u.line + ' ' + u.reason);
  assert.ok(reasons.some(x => /Main\.cpp:78 static class call gameDebugHelpers\.Dump/.test(x)), reasons.join('\n'));
  assert.ok(reasons.some(x => /Main\.cpp:89 TweakDB write API/.test(x)), reasons.join('\n'));
  assert.equal(r.stubs.path, 'redscript-stubs/garden.reds');
  assert.match(r.stubs.text, /@addMethod\(PlayerPuppet\)\npublic func GardenGreet\(who: String\) -> Bool/);
  const q = vm.runInNewContext('(' + r.code + '\n)', {}).Query();
  assert.equal(q.version, '2.0.1-beta.3');
  assert.deepEqual({...q.runtime}, {major: 3, minor: 0, build: 88, revision: 46235});
  assert.equal(q.sdk, '0.5.0');
  // With the v0.3.0 rows enabled the static call becomes ExecuteStaticFunction (data-driven extension).
  const v3 = convertProject(fixture('natives'), {pluginId: 'garden', target: '0.3.0'});
  assert.ok(v3.code.includes('__sdk.natives.ExecuteStaticFunction("gameDebugHelpers", "Dump", 1)'));
  // A static class call needs the packaged MpClasses catalog: the module requires the capability, so a loader
  // without the catalog refuses it, and the report says what the call needs.
  assert.ok(v3.report.requiresCapabilities.includes('staticCalls')); assert.ok(!r.report.requiresCapabilities.includes('staticCalls'));
  const staticSite = v3.report.adapted.find(a => a.row === 'natives.ExecuteStaticFunction');
  assert.ok(staticSite && /MpClasses catalog/.test(staticSite.reason), 'the adapted call is listed with its note');
  assert.equal(v3.report.summary.untranslatedSites, r.report.summary.untranslatedSites - 1, 'one site less is untranslated');
});

test('the default target of tools/migrate.cjs is the runtime version of this repository', () => {
  const version = require('../package.json').version;
  assert.match(fs.readFileSync(path.join(ROOT, 'tools', 'migrate.cjs'), 'utf8'), /runtimeVersion:version,target:options\.target\|\|version/);
  const out = convertProject(fixture('natives'), {pluginId: 'garden', runtimeVersion: version, target: version});
  // 0.3.0 and later: the rows of the class API are enabled without --target
  assert.ok(out.code.includes('__sdk.natives.ExecuteStaticFunction("gameDebugHelpers", "Dump", 1)'));
  assert.ok(out.report.requiresCapabilities.includes('staticCalls'));
  assert.ok(out.code.includes('minRuntimeVersion: ' + JSON.stringify(version)) || out.code.includes('minRuntimeVersion = ' + JSON.stringify(version)));
  // an older target leaves the call untranslated but the module still needs this runtime (its helpers are this version's)
  const older = convertProject(fixture('natives'), {pluginId: 'garden', runtimeVersion: version, target: '0.2.0'});
  assert.ok(!older.code.includes('ExecuteStaticFunction("gameDebugHelpers"')); assert.ok(!older.report.requiresCapabilities.includes('staticCalls'));
  assert.ok(older.code.includes('minRuntimeVersion: ' + JSON.stringify(version)) || older.code.includes('minRuntimeVersion = ' + JSON.stringify(version)));
});

test('legacy 0.x fixture: DllMain/Load/PostLoad/Unload are wired into Main and marked partial', () => {
  const r = convertProject(fixture('legacy'), {pluginId: 'lantern'});
  const status = name => r.report.functions.find(f => f.name === name).status;
  assert.equal(status('Load'), 'partial');
  assert.equal(status('DllMain'), 'partial');
  assert.equal(status('Brightness'), 'translated', 'function from the #included .cpp is translated once');
  assert.equal((r.code.match(/function Brightness\(/g) || []).length, 1);
  assert.ok(!/NotCounted/.test(r.code.replace(/\/\/.*$/gm, '')), 'commented-out calls are ignored');
  const mod = vm.runInNewContext('(' + r.code + '\n)', {});
  assert.equal(mod.Query().runtime, 'independent');
  const lines = [], h = host();
  let sdk;
  const main = mod.Main;
  mod.Main = function (hd, reason, s) { sdk = s; return main.call(this, hd, reason, s); };
  const rt = core.createRuntime({side: 'client', mp: h.mp, log: quietLog(lines), plugins: [mod]});
  rt.start();
  const glow = sdk.rttiSystem.GetClass('Lantern').GetFunction('GetGlow');
  assert.equal(glow.Execute(sdk.rttiSystem.GetClass('Lantern').CreateInstance()), 2); // Brightness(3) = 12 / 3 = 4, * 0.5
  rt.stop();
});

test('hooks fixture: every native construct is untranslated, listed, and throws only when reached', () => {
  const r = convertProject(fixture('hooks'), {pluginId: 'hooky'});
  const lines = r.report.untranslated.map(u => u.line);
  for (const l of [34, 42, 56, 58, 63, 64, 75, 103]) assert.ok(lines.includes(l), 'line ' + l + ' reported: ' + lines);
  assert.ok(r.report.untranslated.every(u => u.file && u.line && u.reason));
  assert.equal(r.report.functions.find(f => f.name === 'SafeRead').status, 'untranslated');
  const mod = vm.runInNewContext('(' + r.code + '\n)', {});
  const h = host();
  const rt = core.createRuntime({side: 'client', mp: h.mp, log: quietLog([]), plugins: [mod]});
  assert.throws(() => rt.start(), /untranslated reinterpret_cast \(raw memory\) at main\.cpp:63/);
});

test('convert(input, {id}) accepts a file map and keeps the module a single strict expression', () => {
  const out = convert({'Main.cpp': 'RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle h, RED4ext::v1::EMainReason r, const RED4ext::v1::Sdk* s) { s->logger->InfoF(h, "%d%%", 5); return true; }'}, {id: 'tiny'});
  new vm.Script('"use strict";(' + out.modules.client + '\n)');
  assert.ok(out.modules.client.includes('s.logger.InfoF(h, "%d%%", 5)'));
  assert.throws(() => convert({'a.cpp': ''}, {id: 'Bad-Id'}), /Plugin id/);
});

test('migrate: converted client module, scaffold server, Markdown report; --scaffold-only keeps the old output', () => {
  const {migrate} = require('../tools/migrate.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cpp2js-smoke-'));
  try {
    const source = path.join(root, 'src');
    fs.mkdirSync(source);
    for (const f of fixture('natives')) fs.writeFileSync(path.join(source, f.path), f.text);
    fs.writeFileSync(path.join(source, 'Garden.reds'), '// synthetic\n');
    const res = migrate(source, 'garden', path.join(root, 'out'));
    assert.equal(res.summary.sourceScripts, 1);
    const report = JSON.parse(fs.readFileSync(path.join(root, 'out', 'migration-report.json'), 'utf8'));
    for (const k of ['blockers', 'sourceScripts', 'assetCandidates', 'issues']) assert.ok(Array.isArray(report[k]), k);
    assert.ok(report.conversion.functions.length > 0);
    assert.match(fs.readFileSync(path.join(root, 'out', 'migration-report.md'), 'utf8'), /## Locuri netraduse/);
    assert.ok(fs.existsSync(path.join(root, 'out', 'redscript-stubs', 'garden.reds')));
    const fragment = JSON.parse(fs.readFileSync(path.join(root, 'out', 'plugins.fragment.json'), 'utf8'));
    assert.equal(fragment.client[0].enabled, false);
    const server = vm.runInNewContext('(' + fs.readFileSync(path.join(root, 'out', 'plugins/garden/server.js'), 'utf8') + '\n)');
    assert.throws(() => server.Main('garden_server', 0, {}), /Manual port incomplete/);
    migrate(source, 'garden', path.join(root, 'old'), {scaffoldOnly: true});
    const client = vm.runInNewContext('(' + fs.readFileSync(path.join(root, 'old', 'plugins/garden/client.js'), 'utf8') + '\n)');
    assert.throws(() => client.Main('garden_client', 0, {}), /Manual port incomplete/);
    assert.ok(!fs.existsSync(path.join(root, 'old', 'migration-report.md')));
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});
