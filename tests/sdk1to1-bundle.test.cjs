'use strict';
// tools/sdk1to1/bundle.cjs: the translated SDK as one script, for a host that has no `require`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const {bundle, requiresOf, NOTICE} = require('../tools/sdk1to1/bundle.cjs');

// The same observations are made on the modules loaded by Node and on the bundle running in an empty context.
// The function is given to the context as text, so it may use only its argument and the language itself.
function probe(sdk) {
  const out = {};
  const R = sdk.RED4ext; // #include <RED4ext/RED4ext.hpp>
  const L = sdk.runtime.layout;
  out.headers = sdk.headers().length;
  out.included = sdk.included().length;
  out.names = Object.keys(R).length;
  out.cname = [new R.CName('Player').hash.toString(16), new R.CName('Jucător').hash.toString(16), new R.CName().ToString()];
  const numbers = new (R.DynArray.of('uint32_t'))();
  for (let i = 0; i < 5; i++) numbers.PushBack(i * 3);
  out.dynArray = [numbers.m_size, numbers.m_capacity, numbers.At(4)];
  out.cstring = [new R.CString('bundle').c_str(), new R.CString('a text longer than the inline buffer').Length()];
  out.tweak = new R.TweakDBID('Items.Thing').value.toString(16);
  out.sizes = ['CName', 'CString', 'Variant', 'CClass', 'ISerializable', 'IScriptable', 'TweakDBID', 'CBaseFunction'].map(n => n + '=' + L.sizeOf(R[n]));
  const G = sdk.Generated;
  const stats = G.stats();
  out.generated = [stats.manifest.headers, stats.manifest.fields, stats.missingChunks.length, G.names().length];
  const gameObject = G.get('gameObject');
  out.gameObject = [typeof gameObject, L.sizeOf(gameObject), G.describe('game::Object').base, L.offsetOf(gameObject, 'persistentState')];
  out.moduleOf = [Object.keys(sdk.moduleOf('CName')).join(), Object.keys(sdk.moduleOf('Dump/Reflection').$js).join(), sdk.declaredBy('GameReflection::Dump')];
  sdk.includeNatives(); // src/Scripting/Natives.cpp
  out.natives = [sdk.included().length, Object.keys(R).length, Object.keys(R.game).length, Object.keys(R.ent).length, sdk.declaredBy('ent::Entity')];
  const entity = new R.ent.Entity();
  out.entity = [entity instanceof R.IScriptable, L.sizeOf(R.ent.Entity), R.ent.Entity === R.entEntity];
  try { R.CGameEngine.Get(); out.engine = 'no error'; } catch (e) { out.engine = e.constructor.name + ': ' + e.message.split('\n')[0]; }
  out.standIns = sdk.runtime.engine.list().map(s => s.name).sort();
  out.printf = sdk.runtime.printf.sprintf('%5.2f|%08X|%s|%lld', 3.14159, 48879, 'ok', -5n);
  const verified = L.verify();
  out.verify = [verified.asserts.total, verified.asserts.failed.length, verified.layouts.total, verified.layouts.issues.length];
  return JSON.stringify(out);
}

let built = null;
const full = () => built || (built = bundle());

// an empty global object: no require, module, process, console, TextEncoder or timers
function run(text, expression) {
  const context = vm.createContext({});
  vm.runInContext(text, context, {filename: 'red4ext-sdk.js'});
  return {context, value: expression === undefined ? undefined : vm.runInContext(expression, context)};
}

test('the bundle of sdk/index.js holds every module of sdk/ and nothing else', () => {
  const result = full();
  const onDisk = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), {withFileTypes: true})) {
      if (entry.isDirectory()) walk(dir + '/' + entry.name);
      else if (entry.name.endsWith('.js')) onDisk.push(dir + '/' + entry.name);
    }
  })('sdk');
  assert.deepEqual(result.modules, onDisk.sort());
  assert.deepEqual(result.unresolved, []);
  assert.equal(result.entry, 'sdk/index.js');
  assert.equal(result.bytes, Buffer.byteLength(result.text));
  // the text is a function of the sources alone
  assert.equal(bundle().sha256, result.sha256);
  // one script: it parses, and no module text is left outside the loader
  assert.doesNotThrow(() => new vm.Script(result.text, {filename: 'red4ext-sdk.js'}));
});

test('in a context with no require the bundle defines one global and behaves like the modules', () => {
  const {context, value} = run(full().text, '(' + probe.toString() + ')(RED4extSDK)');
  assert.deepEqual(Object.keys(context), ['RED4extSDK']);
  const inNode = JSON.parse(probe(require('../sdk/index.js')));
  const inBundle = JSON.parse(value);
  assert.deepEqual(inBundle, inNode);
  // and the observations are the expected ones, not two equal failures
  assert.equal(inNode.headers, 182);
  assert.equal(inNode.cname[0], new (require('../sdk/RED4ext/CName.js').CName)('Player').hash.toString(16));
  assert.equal(inNode.cname[2], 'None');
  assert.deepEqual(inNode.dynArray.slice(0, 1).concat(inNode.dynArray[2]), [5, 12]);
  assert.deepEqual(inNode.generated, [10189, 26281, 0, inNode.generated[3]]);
  assert.equal(inNode.gameObject[0], 'function'); assert.equal(inNode.gameObject[2], 'ent::GameEntity');
  assert.deepEqual(inNode.entity, [true, inNode.entity[1], true]);
  assert.match(inNode.engine, /^RelocationError: Failed to find the address for the hash/);
  assert.ok(inNode.standIns.includes('Memory_Vault'));
  assert.equal(inNode.printf, ' 3.14|0000BEEF|ok|-5');
  assert.ok(inNode.verify[0] > 500 && inNode.verify[2] > 1500); assert.equal(inNode.verify[1], 0); assert.equal(inNode.verify[3], 0);
  assert.equal(inNode.natives[4], 'Scripting/Natives/entEntity');
});

test('without a file system GameReflection says so; with one of the host it writes through it', () => {
  // no require in the context: the file functions throw when they are called, loading the header does not
  const {value} = run(full().text, [
    '(function (sdk) {',
    "  var R = sdk.include('Dump/Reflection'), out = {};",
    "  out.declared = typeof R.GameReflection.Dump;",
    "  var stream = new (sdk.moduleOf('Dump/Reflection').$js.OfStream)('out/a.txt');",
    "  stream.out('text'); stream.close();",
    "  out.failures = sdk.moduleOf('Dump/Reflection').$js.failures().map(function (f) { return f.path + ': ' + f.error.message; });",
    // the host gives its own file system
    '  var written = {};',
    "  sdk.moduleOf('Dump/Reflection').$js.setFileSystem({join: function () { return Array.prototype.join.call(arguments, '/'); }, parentPath: function (p) { return p.slice(0, p.lastIndexOf('/')); },",
    '    exists: function () { return true; }, createDirectories: function () {}, writeFile: function (p, text) { written[p] = text; }});',
    "  stream = new (sdk.moduleOf('Dump/Reflection').$js.OfStream)('out/b.txt'); stream.out('line', 1); stream.close();",
    '  out.written = written;',
    '  return JSON.stringify(out);',
    '})(RED4extSDK)',
  ].join('\n'));
  const out = JSON.parse(value);
  assert.equal(out.declared, 'function');
  assert.equal(out.failures.length, 1);
  assert.match(out.failures[0], /^out\/a\.txt: RED4ext::GameReflection reads and writes files, and this JS runtime has no file system module/);
  assert.deepEqual(out.written, {'out/b.txt': 'line1'});
});

test('loaded with require the bundle exports the entry and reaches the modules of the host', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'red4ext-sdk-bundle-'));
  try {
    const file = path.join(dir, 'red4ext-sdk.js');
    fs.writeFileSync(file, full().text);
    const sdk = require(file);
    assert.deepEqual(Object.keys(sdk), Object.keys(require('../sdk/index.js')));
    assert.equal(typeof globalThis.RED4extSDK, 'undefined');
    assert.equal(new sdk.RED4ext.CName('Player').hash, new (require('../sdk/RED4ext/CName.js').CName)('Player').hash);
    // the bundle has its own module instances: a class of the bundle is not the class of the module on disk
    assert.notEqual(sdk.RED4ext.CName, require('../sdk/RED4ext/CName.js').CName);
    // `fs` and `path` come from the host
    const {OfStream, failures} = sdk.moduleOf('Dump/Reflection').$js;
    const stream = new OfStream(path.join(dir, 'written.txt'));
    stream.out('through the host'); stream.close();
    assert.deepEqual(failures(), []);
    assert.equal(fs.readFileSync(path.join(dir, 'written.txt'), 'utf8'), 'through the host');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('a smaller entry gives a smaller bundle, as including one header does', () => {
  const small = bundle({entry: 'sdk/RED4ext/CName.js', global: 'CNameHeader'});
  assert.ok(small.modules.includes('sdk/RED4ext/CName.js') && small.modules.includes('sdk/RED4ext/Hashing/FNV1a.js'));
  assert.ok(small.modules.length < 40, 'CName needs ' + small.modules.length + ' modules');
  assert.ok(!small.modules.some(m => m.includes('/Generated/')) && !small.modules.includes('sdk/runtime/namespace.js'));
  assert.ok(small.bytes < full().bytes / 10);
  const {context, value} = run(small.text, "JSON.stringify([Object.keys(CNameHeader).sort(), new CNameHeader.CName('Player').hash.toString(16), typeof RED4extSDK])");
  assert.deepEqual(Object.keys(context), ['CNameHeader']);
  const [names, hash, other] = JSON.parse(value);
  assert.deepEqual(names, Object.keys(require('../sdk/RED4ext/CName.js')).sort());
  assert.equal(hash, new (require('../sdk/RED4ext/CName.js').CName)('Player').hash.toString(16));
  assert.equal(other, 'undefined');
  // a header that includes generated natives brings their tables
  const rtti = bundle({entry: 'sdk/RED4ext/RTTISystem.js'});
  assert.equal(rtti.modules.filter(m => m.includes('/Generated/data/')).length, 65);
});

test('requiresOf finds the literal relative requires, bundle() refuses what it cannot pack', () => {
  const source = [
    "// tables: data/*.js, chunks.js (a comment that opens what looks like a block comment)",
    "const a = require('./a.js'), b = require(\"../b\");",
    "const lazy = () => require( './lazy/index.js' );",
    "const host = require('fs'), named = require('node:path');",
    "/** closes the block comment that never opened: */",
    "// const old = require('./removed.js');",
    " * see require('./in-a-block-comment.js')",
    "const dynamic = require('./' + name);",
  ].join('\n');
  assert.deepEqual(requiresOf(source), [
    {request: './a.js', commented: false}, {request: '../b', commented: false}, {request: './lazy/index.js', commented: false},
    {request: './removed.js', commented: true}, {request: './in-a-block-comment.js', commented: true},
  ]);
  assert.throws(() => bundle({entry: 'sdk/no-such-file.js'}), /entry not found in the repository: sdk\/no-such-file\.js/);
  assert.throws(() => bundle({entry: '../outside.js'}), /entry not found in the repository/);
  assert.throws(() => bundle({global: 'not an identifier'}), /--global must be an identifier/);
});

test('the loader of the bundle gives a module what require gives it', () => {
  // tests/fixtures/sdk1to1-bundle: extension-less and directory requests, JSON, a cycle, a missing file, a module
  // of the host, a module that throws, `this`, __filename and __dirname
  const entry = 'tests/fixtures/sdk1to1-bundle/entry.js';
  const packed = bundle({entry, global: 'Fixture'});
  assert.deepEqual(packed.modules, ['cycle-a.js', 'cycle-b.js', 'data.json', 'dir/index.js', 'entry.js', 'present.js', 'throws.js'].map(f => 'tests/fixtures/sdk1to1-bundle/' + f));
  assert.deepEqual(packed.unresolved, [{from: entry, request: './missing.js'}]);
  const inNode = JSON.parse(JSON.stringify(require('./fixtures/sdk1to1-bundle/entry.js')));
  assert.deepEqual(inNode, {present: {name: 'present', attempts: 2}, dir: 'dir/index.js sees present', data: {answer: 42, list: [1, 2, 3]},
    cycle: {a: 'a', b: 'b', whatBSawOfA: 'name'}, missing: 'MODULE_NOT_FOUND', host: 'function', attempts: ['attempt 1', 'attempt 2'],
    thisIsExports: true, again: true, name: 'entry.js', inDirectory: 'sdk1to1-bundle'});
  // in an empty context the only difference is the module of the host
  const inContext = JSON.parse(run(packed.text, 'JSON.stringify(Fixture)').value);
  assert.deepEqual(inContext, Object.assign({}, inNode, {host: 'MODULE_NOT_FOUND'}));
  // with a `require` in the context the request for `fs` goes to it
  const context = vm.createContext({require: name => { assert.equal(name, 'fs'); return {readFileSync() {}}; }});
  vm.runInContext(packed.text, context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(Fixture)', context)), inNode);
});

test('the bundle starts with the license notice of the built resource files', () => {
  // tools/build.cjs keeps the notice in an array literal; the bundle carries the same lines
  const buildSource = fs.readFileSync(path.join(ROOT, 'tools', 'build.cjs'), 'utf8');
  const literal = /const NOTICE=(\[[\s\S]*?\])\.map\(/.exec(buildSource);
  assert.ok(literal, 'tools/build.cjs no longer declares NOTICE as an array literal');
  const lines = vm.runInNewContext(literal[1]);
  assert.equal(NOTICE, lines.map(l => l ? '// ' + l : '//').join('\n') + '\n');
  const head = full().text.split('\n');
  assert.match(head[0], /^\/\/ Generated by tools\/sdk1to1\/bundle\.cjs: RED4ext\.SDK translated 1:1 to JavaScript, \d+ modules, entry sdk\/index\.js\.$/);
  assert.equal(head.slice(2, 2 + lines.length).join('\n') + '\n', NOTICE);
  assert.ok(NOTICE.includes('MIT License') && NOTICE.includes('Ombra-Net Community License 1.0'));
});
