'use strict';
// 1:1 translation of RED4ext.SDK as a whole: the umbrella header (sdk/RED4ext/RED4ext.js), `#include` over the
// namespace object (sdk/runtime/namespace.js), the translation unit Scripting/Natives.js, the invariants that hold
// for every translated module, and the functions that live in the engine.
//
// With RED4EXT_SDK=<path to a RED4ext.SDK checkout> the last test also runs tools/sdk1to1/check.cjs: every
// declaration of every hand-written header against the exports of its module.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {spawnSync} = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const run = code => {
  const r = spawnSync(process.execPath, ['-e', code], {cwd: ROOT, encoding: 'utf8'});
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return JSON.parse(r.stdout);
};

test('RED4ext.js is RED4ext.hpp: the same includes, one namespace object', () => {
  // in a process of its own, so that nothing else has been included
  const r = run(`
    const sdk = require('./sdk');
    const R = sdk.RED4ext;
    const out = {included: sdk.included().length, top: Object.keys(R).length, headers: sdk.headers().length,
      types: [typeof R.CName, typeof R.CString, typeof R.DynArray, typeof R.HashMap, typeof R.Handle, typeof R.CClass, typeof R.TweakDBID, typeof R.CRTTISystem,
        typeof R.rtti.IType, typeof R.Memory.DefaultAllocator, typeof R.v1.SemVer, typeof R.Detail.AddressHashes, typeof R.ExecuteFunction, typeof R.Vector4, typeof R.WorldTransform],
      enumValue: R.rtti.ERTTIType.Class, macro: typeof R.RED4EXT_ASSERT_SIZE, version: R.RED4EXT_VERSION,
      global: Object.keys(R.$global).sort(), notReached: [R.GpuApi === undefined, R.Span === undefined, R.GameReflection === undefined, R.ent === undefined],
      declared: [sdk.declaredBy('CName'), sdk.declaredBy('rtti::IType'), sdk.declaredBy('Vector4'), sdk.declaredBy('Nope')],
      same: R === require('./sdk/RED4ext/RED4ext.js') && R === sdk.runtime.namespace.RED4ext,
      hash: new R.CName('Player').hash.toString(16), text: R.$global.std.to_wstring(R.RED4EXT_V1_RUNTIME_VERSION_LATEST)};
    sdk.include('<RED4ext/GpuApi/Buffer.hpp>'); sdk.include('RED4ext/Containers/Span.hpp'); sdk.include('rtti/IType');
    out.after = [Object.keys(R.GpuApi), typeof R.Span, sdk.included().length];
    sdk.include('Scripting/Natives/Generated/ent/Entity');
    out.generated = [typeof R.ent.Entity, R.entEntity === R.ent.Entity, R.Entity === R.ent.Entity, sdk.declaredBy('ent::Entity'), sdk.Generated.get('entEntity') === R.ent.Entity];
    sdk.include('Scripting/Natives/Generated/world/StreamingDataGroup');
    out.enum = [R.world.StreamingDataGroup.EP1, R.worldStreamingDataGroup === R.world.StreamingDataGroup];
    try { sdk.include('Nope/Missing'); } catch (e) { out.missing = e.message; }
    try { sdk.include('Scripting/Natives/Generated/nope/Missing'); } catch (e) { out.missingGenerated = e.message; }
    console.log(JSON.stringify(out));`);
  assert.equal(r.included, 103, '45 headers of RED4ext.hpp and the 58 they include in turn');
  assert.equal(r.headers, 182);
  assert.deepEqual(r.types, Array(15).fill('function').map((t, i) => (i === 11 ? 'object' : t)));
  assert.equal(r.enumValue, 2); assert.equal(r.macro, 'function'); assert.equal(typeof r.version, 'number');
  assert.deepEqual(r.global, ['GetAddressFromInstruction', 'std']);
  assert.deepEqual(r.notReached, [true, true, true, true], 'RED4ext.hpp does not include these headers');
  assert.deepEqual(r.declared, ['CName', 'RTTI/IType', 'Scripting/Natives/Vector4', null]);
  assert.ok(r.same); assert.equal(r.hash, '333dc56ddffd8ea0'); assert.match(r.text, /^\d+\.\d+\.\d+\.\d+$/);
  assert.deepEqual(r.after[0], ['SBufferData']); assert.equal(r.after[1], 'function'); assert.ok(r.after[2] > 103);
  assert.deepEqual(r.generated, ['function', true, true, 'Scripting/Natives/entEntity', true]);
  assert.deepEqual(r.enum, [1, true]);
  assert.equal(r.missing, 'RED4ext.SDK has no header <RED4ext/Nope/Missing.hpp>');
  assert.match(r.missingGenerated, /no header <RED4ext\/Scripting\/Natives\/Generated\/nope\/Missing\.hpp>/);
  // the include list of the module is in the order of the header
  const source = fs.readFileSync(path.join(ROOT, 'sdk/RED4ext/RED4ext.js'), 'utf8');
  const includes = [...source.matchAll(/^include\('([^']+)'\);/gm)].map(m => m[1]);
  assert.equal(includes.length, 45); assert.equal(includes[0], 'Common'); assert.equal(includes[44], 'Api/v1/Version');
});

test('Scripting/Natives.js includes what Natives.cpp includes; nothing collides', () => {
  const r = run(`
    const sdk = require('./sdk');
    const R = sdk.includeNatives();
    const L = sdk.runtime.layout;
    console.log(JSON.stringify({included: sdk.included().length, top: Object.keys(R).length,
      types: [typeof R.game.Object, typeof R.ent.Entity, typeof R.vehicle.BaseObject, typeof R.ScriptGameInstance, typeof R.IScriptable, typeof R.world.CollisionNode],
      aliases: [R.gameObject === R.game.Object, R.worldCollisionNode === R.world.CollisionNode, R.VehicleObject === R.vehicle.BaseObject],
      sizes: [L.sizeOf(R.ent.Entity), L.sizeOf(R.game.Object), L.sizeOf('vehicle::BaseObject')],
      chain: Object.getPrototypeOf(R.game.Object) === R.ent.GameEntity && Object.getPrototypeOf(R.ent.GameEntity) === R.ent.Entity && R.ent.Entity.prototype instanceof R.IScriptable,
      lists: [require('./sdk/RED4ext/Scripting/Natives.js').$js.headers.length, Object.values(require('./sdk/RED4ext/Scripting/Natives.js').$js.generated).reduce((n, s) => n + s.split(',').length, 0)]}));`);
  assert.deepEqual(r.lists, [9, 3135]);
  assert.ok(r.included >= 9 + 3135 && r.top > 3000);
  assert.deepEqual(r.types, Array(6).fill('function')); assert.deepEqual(r.aliases, [true, true, true]); assert.ok(r.chain);
  assert.deepEqual(r.sizes, [0x160, 0x240, 0xBC0], 'the sizes the generated headers assert for ent::Entity, game::Object and vehicle::BaseObject');
});

test('invariants of every translated module', () => {
  const L = require('../sdk/runtime/layout.js');
  const HEADERS = require('../sdk/RED4ext/headers.js');
  const Generated = require('../sdk/RED4ext/Scripting/Natives/Generated/index.js');
  const {KNOWN_LAYOUT} = require('../tools/sdk1to1/check.cjs');
  // every module loads and exports an object; no function body is left untranslated
  for (const [header, entry] of Object.entries(HEADERS)) {
    const exported = entry.load();
    assert.ok(exported !== null && typeof exported === 'object', header);
    const source = fs.readFileSync(path.join(ROOT, 'sdk/RED4ext', header + '.js'), 'utf8');
    assert.ok(!/TODO\(1to1\)/.test(source), header + ' has an untranslated body');
    assert.match(source, /^'use strict';\n\/\/ Translated from RED4ext\.SDK /, header + ' names its upstream source');
    for (const dep of entry.includes) assert.ok(HEADERS[dep], header + ' includes ' + dep);
    for (const dep of entry.generated) assert.ok(Generated.header(dep), header + ' includes Generated/' + dep);
  }
  assert.equal(Object.keys(HEADERS).length, 182);
  assert.deepEqual(Generated.stats().missingChunks, []);
  assert.deepEqual([Generated.manifest.headers, Generated.manifest.structs, Generated.manifest.enums, Generated.manifest.bitfields, Generated.manifest.overrides], [10189, 9066, 1098, 25, 82]);

  // every translated static_assert holds; the layout engine and the upstream comments disagree only where the SDK
  // itself is inconsistent (docs/SDK-1TO1.md lists these)
  const v = L.verify({names: [...new Set([...L.registry.keys(), ...Generated.names()])]});
  assert.ok(v.asserts.total > 700); assert.deepEqual(v.asserts.failed, []);
  assert.ok(v.layouts.total > 10000);
  const key = i => i.type + '|' + i.kind + '|' + (i.kind === 'unresolved' ? i.what : i.field || '');
  assert.deepEqual(v.layouts.issues.map(key).sort(), [...KNOWN_LAYOUT].sort());
  // a struct value of the generated natives is a value: clone() copies it; classes held by handle have none
  const WorldTransform = Generated.get('WorldTransform');
  const w = new WorldTransform(); w.Position.x.Bits = 7;
  const c = w.clone(); assert.ok(c instanceof WorldTransform && c.Position !== w.Position && c.Position.x.Bits === 7);
  assert.equal(typeof Generated.get('gameObject').prototype.clone, 'undefined');
  assert.ok(w.unk0C instanceof Uint8Array && w.unk0C.length === 4, 'array members are arrays');
});

test('functions of the engine throw a RelocationError that names them; a JS implementation answers instead', () => {
  const S = p => require('../sdk/RED4ext/' + p);
  const engine = require('../sdk/runtime/engine.js');
  const {RelocationError} = S('Relocation.js');
  const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
  const {CGameEngine} = S('GameEngine.js');
  const {CRTTISystem} = S('RTTISystem.js');
  const {ResourceDepot} = S('ResourceDepot.js');
  const {ResourceLoader} = S('ResourceLoader.js');
  const {TweakDB} = S('TweakDB.js');
  const {TLS} = S('TLS.js');
  const {ScriptGameInstance} = S('Scripting/Natives/ScriptGameInstance.js');
  const {game: {IGameSystem}} = S('Scripting/Natives/gameIGameSystem.js');
  const {physics: {FilterData}} = S('Scripting/Natives/physicsFilterData.js');

  for (const [what, call, name] of [['CGameEngine::Get', () => CGameEngine.Get(), 'CGameEngine'], ['CRTTISystem::Get', () => CRTTISystem.Get(), 'CRTTISystem_Get'],
    ['ResourceDepot::Get', () => ResourceDepot.Get(), 'ResourceDepot'], ['ResourceLoader::Get', () => ResourceLoader.Get(), 'ResourceLoader'], ['TweakDB::Get', () => TweakDB.Get(), 'TweakDB_Get'],
    ['ScriptGameInstance()', () => new ScriptGameInstance(), 'CRTTISystem_Get'], ['RED4EXT_IMPL_NATIVE_TYPE', () => new FilterData().GetNativeType(), 'CRTTISystem_Get']]) {
    assert.throws(call, e => e instanceof RelocationError && e.message.includes('Detail::AddressHashes::' + name), what);
  }
  assert.throws(() => TLS.Get(), /thread environment block/);
  // an engine virtual of a JS object: there is no vtable to call through
  assert.throws(() => new CRTTISystem().GetClass('x'), /IRTTISystem::GetClass is an engine virtual function \(vtable \+0x/);
  // the default bodies of the game systems are code of the SDK and run
  const system = new IGameSystem();
  assert.equal(system.OnBeforeGameSave(null, null), 0); assert.equal(system.OnGameRestored(), true); assert.equal(system.OnRegisterUpdates(null), undefined);

  // with something behind the hashes the same calls go through
  const fakeEngine = {framework: {gameInstance: {name: 'game instance'}}};
  const fakeRtti = {GetClass: name => ({GetSize: () => 0x18, name})};
  engine.implement(AddressHashes.CGameEngine, {value: fakeEngine}, 'CGameEngine', 'tests/sdk1to1-umbrella.test.cjs');
  engine.implement(AddressHashes.CRTTISystem_Get, () => fakeRtti, 'CRTTISystem::Get', 'tests/sdk1to1-umbrella.test.cjs');
  assert.equal(CGameEngine.Get(), fakeEngine); assert.equal(CRTTISystem.Get(), fakeRtti);
  const instance = new ScriptGameInstance();
  assert.equal(instance.instance, fakeEngine.framework.gameInstance); assert.equal(instance.unk8, 1); assert.equal(instance.unk10, 0n);
  const given = {}; assert.equal(new ScriptGameInstance(given).instance, given);
  const instanceCopy = instance.clone(); // the implicit copy constructor: the pointer is copied, not the game instance
  assert.notEqual(instanceCopy, instance); assert.ok(instanceCopy instanceof ScriptGameInstance);
  assert.deepEqual([instanceCopy.instance === instance.instance, instanceCopy.unk8, instanceCopy.unk10], [true, 1, 0n]);
  assert.ok(new FilterData().GetNativeType().name.eq === undefined ? new FilterData().GetNativeType().name === 'physicsFilterData' : true);
  assert.ok(engine.list().some(e => e.name === 'CGameEngine' && e.note === 'tests/sdk1to1-umbrella.test.cjs'), 'engine.list() shows what is implemented in JS and by whom');
});

test('overload sets that span headers', () => {
  const {overloadSet} = require('../sdk/runtime/overload.js');
  const F = require('../sdk/RED4ext/Api/v1/FileVer.js'), V = require('../sdk/RED4ext/Api/v1/SemVer.js');
  assert.equal(F.$global.std.to_wstring, V.$global.std.to_wstring, 'one function for both headers');
  assert.equal(F.$global.std.to_wstring(F.v1.CreateFileVer(1, 2, 3, 4)), '1.2.3.4'); assert.equal(F.$global.std.to_wstring(V.v1.CreateSemVer(1, 2, 3, 0, 0)), '1.2.3');
  assert.throws(() => F.$global.std.to_wstring({}), /No overload of std::to_wstring takes Object/);
  class A {} class B extends A {}
  const f = overloadSet('test::f'); f.add(A, a => 'A');
  assert.equal(f(new B()), 'A', 'a derived object binds to the overload of its base'); f.add(B, b => 'B'); assert.equal(f(new B()), 'B');
  assert.equal(overloadSet('test::f'), f); assert.throws(() => f.add(A, () => 'other'), /already has an overload/);
});

test('parity with a RED4ext.SDK checkout (set RED4EXT_SDK to run)', {skip: !process.env.RED4EXT_SDK}, () => {
  const {run: check} = require('../tools/sdk1to1/check.cjs');
  const report = check(process.env.RED4EXT_SDK);
  const missing = Object.entries(report.declarations).flatMap(([kind, c]) => c.missing.map(m => kind + ' ' + m));
  assert.deepEqual(missing, []); assert.deepEqual(report.untranslated, []); assert.deepEqual(report.problems, []);
  assert.deepEqual(report.files.stale, []); assert.deepEqual(report.generated.stale, []); assert.ok(report.files.umbrellaMatches);
  assert.equal(report.stubs.total, 0); assert.deepEqual(report.layout.failedAsserts, []); assert.deepEqual(report.layout.unexpected, []);
  assert.ok(report.ok);
});
