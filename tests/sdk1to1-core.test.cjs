'use strict';
// 1:1 translation of RED4ext.SDK (sdk/RED4ext): Common, Utils, Meta, Version, Api/*, Hashing/*, Detail/*,
// Relocation. Known answers come from the C++ definitions; hashing is also cross-checked with src/hashing.js.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const engine = require('../sdk/runtime/engine.js');

test('Common / Utils / Meta / Version', () => {
  const C = S('Common.js'), U = S('Utils.js'), {Meta} = S('Meta.js'), V = S('Version.js');
  assert.equal(C.RED4EXT_UNUSED_PARAMETER(5), 5);
  assert.throws(() => C.RED4EXT_OFFSET_TO_ADDR(0x22EAD0), /no game module image/);
  assert.deepEqual(C.RED4EXT_DECLARE_TYPE('CClass', 'cls'), {const_cls: 'const CClass*', cls: 'CClass*'});
  assert.equal(U.AlignDown(0x1237, 0x10), 0x1230); assert.equal(U.AlignUp(0x1231, 0x10), 0x1240); assert.equal(U.AlignUp(0x1230, 0x10), 0x1230);
  assert.equal(U.AlignUp(0xFFFFFFFFFFFFFFF1n, 0x10n), 0n, 'wraps like uint64_t'); assert.equal(U.AlignDown(0x1_0000_0007n, 8n), 0x1_0000_0000n);
  assert.throws(() => U.AlignUp(2 ** 40, 8), /32 bits/);
  assert.deepEqual(Meta.GetFunctionArgs((a, b, c) => 0), [undefined, undefined, undefined]);
  const t = [1, 2, 3];
  Meta.ForEach(p => { p.value *= 10; }, t);
  assert.deepEqual(t, [10, 20, 30]);
  assert.equal(V.RED4EXT_VERSION, 10000);
  assert.equal(S('Api/ApiVersion.js').RED4EXT_API_VERSION_1, 1); assert.equal(S('Api/ApiVersion.js').RED4EXT_API_VERSION_1_COMPAT_0, 0);
});

test('Api/v1: FileVer and SemVer', () => {
  const {v1: {FileVer, CreateFileVer, CompareFileVer}, RED4EXT_V1_FILEVER, $global: {std}} = S('Api/v1/FileVer.js');
  const a = RED4EXT_V1_FILEVER(3, 0, 78, 57301), b = CreateFileVer(3, 0, 80, 33925);
  assert.ok(a instanceof FileVer); assert.equal(CompareFileVer(a, b), -2); assert.ok(a.lt(b) && b.gt(a) && a.le(a) && a.ge(a) && a.eq(RED4EXT_V1_FILEVER(3, 0, 78, 57301)) && a.ne(b));
  assert.equal(std.to_wstring(a), '3.0.78.57301');
  assert.equal(CreateFileVer(0x10001, -1, 0, 0).major, 1, 'uint16_t parameters truncate'); assert.equal(CreateFileVer(0, -1, 0, 0).minor, 0xFFFF);
  const R = S('Api/v1/Runtime.js');
  assert.equal(std.to_wstring(R.RED4EXT_V1_RUNTIME_VERSION_2_50), '3.0.88.46235'); assert.equal(R.RED4EXT_V1_RUNTIME_VERSION_LATEST, R.RED4EXT_V1_RUNTIME_VERSION_2_50);
  assert.equal(std.to_wstring(R.RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT), '65535.65535.65535.65535'); assert.equal(Object.keys(R).length, 27);
  assert.ok(R.RED4EXT_V1_RUNTIME_VERSION_1_50.lt(R.RED4EXT_V1_RUNTIME_VERSION_1_50_HOTFIX_1));

  const M = S('Api/v1/SemVer.js');
  const {v1: {SemVer, CreateSemVer, CompareSemVer, CompareSemVerPrerelease}} = M;
  const v = M.RED4EXT_V1_SEMVER(1, 2, 3);
  assert.ok(v instanceof SemVer && v.prerelease instanceof SemVer.PrereleaseInfo);
  assert.equal(M.$global.std.to_wstring(v), '1.2.3');
  assert.equal(M.$global.std.to_wstring(M.RED4EXT_V1_SEMVER_EX(1, 0, 0, M.RED4EXT_V1_SEMVER_PRERELEASE_TYPE_RC, 4)), '1.0.0-rc.4');
  assert.equal(M.$global.std.to_wstring(CreateSemVer(1, 0, 0, 1, 0)), '1.0.0-alpha.0'); assert.equal(M.$global.std.to_wstring(CreateSemVer(1, 0, 0, 2, 1)), '1.0.0-beta.1');
  assert.equal(M.$global.std.to_wstring(CreateSemVer(1, 0, 0, 9, 1)), '1.0.0-unknown.1');
  assert.equal(CompareSemVer(M.RED4EXT_V1_SEMVER(1, 0, 0), M.RED4EXT_V1_SEMVER(1, 0, 1)), -1, 'uint32_t difference returned as int32_t');
  assert.equal(CompareSemVer(M.RED4EXT_V1_SEMVER(1, 0, 0), M.RED4EXT_V1_SEMVER(1, 0, 0x80000000)), -0x80000000, 'the wrap-around of upstream is kept');
  assert.equal(CompareSemVerPrerelease(CreateSemVer(1, 0, 0, 0, 0).prerelease, CreateSemVer(1, 0, 0, 3, 0).prerelease), -3);
  assert.ok(M.RED4EXT_V1_SEMVER(0, 5, 0).lt(M.RED4EXT_V1_SEMVER(1, 0, 0)) && v.eq(M.RED4EXT_V1_SEMVER(1, 2, 3)) && v.prerelease.eq(v.prerelease));
  assert.equal(CreateSemVer(257, 65537, -1, 0, 0).major, 1); assert.equal(CreateSemVer(0, 65537, -1, 0, 0).minor, 1); assert.equal(CreateSemVer(0, 0, -1, 0, 0).patch, 0xFFFFFFFF);
  const AV = S('Api/v1/Version.js');
  assert.equal(M.$global.std.to_wstring(AV.RED4EXT_V1_SDK_VERSION_CURRENT), '1.0.0'); assert.equal(M.$global.std.to_wstring(AV.RED4EXT_V1_SDK_VERSION_1_0_0_COMPAT_0_5_0), '0.5.0');
});

test('Api/v1: structs handed to plugins and their layouts', () => {
  const {v1: {EMainReason}} = S('Api/v1/EMainReason.js');
  assert.deepEqual({...EMainReason}, {Load: 0, Unload: 1}); assert.equal(L.sizeOf('v1::EMainReason'), 1);
  const {v1: {PluginInfo}} = S('Api/v1/PluginInfo.js'), {v1: {Sdk}} = S('Api/v1/Sdk.js'), {v1: {Logger}} = S('Api/v1/Logger.js');
  const {v1: {GameState}} = S('Api/v1/GameState.js'), {v1: {GameStates}} = S('Api/v1/GameStates.js'), {v1: {Hooking}} = S('Api/v1/Hooking.js'), {v1: {Scripts}} = S('Api/v1/Scripts.js');
  S('Api/v1/PluginHandle.js');
  assert.equal(L.sizeOf('v1::FileVer'), 8); assert.equal(L.sizeOf('v1::SemVer'), 16); assert.equal(L.offsetOf('v1::SemVer', 'minor'), 2); assert.equal(L.offsetOf('v1::SemVer', 'prerelease'), 8);
  assert.equal(L.sizeOf(PluginInfo), 56); assert.equal(L.offsetOf(PluginInfo, 'runtime'), 48);
  assert.equal(L.sizeOf(Sdk), 40); assert.equal(L.sizeOf(Logger), 24 * 8); assert.equal(L.sizeOf(GameState), 24); assert.equal(L.sizeOf(GameStates), 8);
  assert.equal(L.sizeOf(Hooking), 16); assert.equal(L.sizeOf(Scripts), 24); assert.equal(L.sizeOf('v1::PluginHandle'), 8);
  const log = new Logger();
  assert.deepEqual(Object.keys(log).slice(0, 5), ['Trace', 'TraceF', 'TraceW', 'TraceWF', 'Debug']); assert.equal(Object.keys(log).length, 24); assert.equal(log.CriticalWF, null);
  const info = new PluginInfo();
  assert.equal(info.name, null); assert.equal(info.sdk.major, 0); assert.equal(info.runtime.revision, 0);
  assert.deepEqual(Object.keys(new Sdk()), ['runtime', 'logger', 'hooking', 'gameStates', 'scripts']);
  assert.deepEqual(Object.keys(new GameState()), ['OnEnter', 'OnUpdate', 'OnExit']); assert.deepEqual(Object.keys(new Hooking()), ['Attach', 'Detach']);
  assert.deepEqual(Object.keys(new Scripts()), ['Add', 'RegisterNeverRefType', 'RegisterMixedRefType']); assert.deepEqual(Object.keys(new GameStates()), ['Add']);
});

test('Hashing: FNV1a, CRC32, Murmur3 known answers', () => {
  const {FNV1a32, FNV1a64} = S('Hashing/FNV1a.js'), {CRC32, CRC32Table} = S('Hashing/CRC.js'), {Murmur3_32} = S('Hashing/Murmur3.js');
  assert.equal(FNV1a32(''), 0x811C9DC5); assert.equal(FNV1a32('a'), 0xE40C292C); assert.equal(FNV1a32('foobar'), 0xBF9CF968);
  assert.equal(FNV1a64(''), 0xCBF29CE484222325n); assert.equal(FNV1a64('a'), 0xAF63DC4C8601EC8Cn); assert.equal(FNV1a64('foobar'), 0x85944171F73967E8n);
  assert.equal(FNV1a64('None'), 0x669B18C6D2D9C95Bn); assert.equal(FNV1a64([78, 111, 110, 101], 4), 0x669B18C6D2D9C95Bn);
  assert.equal(FNV1a32(null), 0x811C9DC5); assert.equal(FNV1a64(null, 5n), 5n); assert.equal(FNV1a32('ab\0cd'), FNV1a32('ab'), 'a C string ends at the first NUL');
  assert.equal(FNV1a32([0x61], 1), 0xE40C292C); assert.equal(FNV1a64(Uint8Array.from([0x66, 0x6F, 0x6F]), 3), FNV1a64('foo'));
  // signed char: the text overload sign-extends bytes >= 0x80, the byte overload does not
  const e9 = Uint8Array.from([0xC3, 0xA9]);
  assert.notEqual(FNV1a32('é'), FNV1a32(e9, 2)); assert.notEqual(FNV1a64('é'), FNV1a64(e9, 2));
  let h = 0x811C9DC5;
  for (const b of e9) h = Number((BigInt((h ^ (0xFFFFFF00 | b)) >>> 0) * 0x01000193n) & 0xFFFFFFFFn);
  assert.equal(FNV1a32('é'), h);
  let h64 = 0xCBF29CE484222325n;
  for (const b of e9) h64 = ((h64 ^ (0xFFFFFFFFFFFFFF00n | BigInt(b))) * 0x100000001b3n) & 0xFFFFFFFFFFFFFFFFn;
  assert.equal(FNV1a64('é'), h64);
  assert.equal(FNV1a32('a', 0), (0x61 * 0x01000193) >>> 0); assert.throws(() => FNV1a32([1, 2], 3), /outside/);

  assert.equal(CRC32Table.length, 256); assert.equal(CRC32('', 0), 0); assert.equal(CRC32('123456789', 0), 0xCBF43926); assert.equal(CRC32('The quick brown fox jumps over the lazy dog', 0), 0x414FA339);
  assert.equal(CRC32([0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39], 9, 0), 0xCBF43926);
  assert.equal(CRC32('6789', CRC32('12345', 0)), 0xCBF43926, 'the seed chains'); assert.equal(CRC32(null, 7), 7);
  assert.throws(() => CRC32('é', 0), /undefined behaviour/); assert.equal(CRC32(Uint8Array.from([0xC3, 0xA9]), 2, 0), 0x0E048D3E, 'the byte overload hashes bytes >= 0x80 (reference: zlib crc32)');
  assert.throws(() => CRC32('abc'), /seed is required/);

  // MurmurHash3_x86_32 reference vectors
  assert.equal(Murmur3_32([], 0, 0), 0); assert.equal(Murmur3_32([], 0, 1), 0x514E28B7); assert.equal(Murmur3_32([], 0, 0xFFFFFFFF), 0x81F16F39);
  assert.equal(Murmur3_32([0x21, 0x43, 0x65, 0x87], 4, 0), 0xF55B516B); assert.equal(Murmur3_32([0x21, 0x43, 0x65, 0x87], 4, 0x5082EDEE), 0x2362F9DE);
  assert.equal(Murmur3_32([0, 0, 0, 0], 4, 0), 0x2362F9DE);
  assert.equal(Murmur3_32('Hello, world!', 0x9747B28C), Murmur3_32([...Buffer.from('Hello, world!')], 13, 0x9747B28C));
  assert.equal(Murmur3_32('abc'), Murmur3_32([0x61, 0x62, 0x63], 3, 0x5EEDBA5E), 'default seed 0x5EEDBA5E');
  assert.throws(() => Murmur3_32(null), /strlen/);
});

test('Hashing agrees with the v0.2.0 module (src/hashing.js) on ASCII and UTF-8 input', () => {
  const H = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'hashing.js'), 'utf8') + '\nRED4extMPHashing', {});
  const {FNV1a32, FNV1a64} = S('Hashing/FNV1a.js'), {CRC32} = S('Hashing/CRC.js'), {Murmur3_32} = S('Hashing/Murmur3.js');
  const names = Object.keys(H);
  for (const text of ['', 'a', 'None', 'Player', 'Items.Preset_Yukimura_Default', 'base\\characters\\main_npc\\judy.ent', 'gameObject', 'ș-é-€-😀']) {
    // v0.2.0 hashes unsigned bytes by default and reproduces the `const char*` overload with {signedChar: true};
    // the 1:1 translation picks the overload from the argument type, as C++ does.
    const bytes = [...Buffer.from(text, 'utf8')];
    assert.equal(BigInt(H.FNV1a64(text, undefined, {signedChar: true})), FNV1a64(text), 'FNV1a64 const char* ' + text);
    assert.equal(BigInt(H.FNV1a64(text)), FNV1a64(bytes, bytes.length), 'FNV1a64 uint8_t* ' + text);
    assert.equal(Number(H.FNV1a32(text, undefined, {signedChar: true})), FNV1a32(text), 'FNV1a32 const char* ' + text);
    assert.equal(Number(H.FNV1a32(text)), FNV1a32(bytes, bytes.length), 'FNV1a32 uint8_t* ' + text);
    if (typeof H.Murmur3_32 === 'function') assert.equal(Number(H.Murmur3_32(text)), Murmur3_32(text), 'Murmur3 ' + text);
    if (typeof H.CRC32 === 'function' && /^[\x00-\x7F]*$/.test(text)) assert.equal(Number(H.CRC32(text)), CRC32(text, 0), 'CRC32 ' + text);
  }
  assert.ok(names.includes('FNV1a64'), 'src/hashing.js exposes FNV1a64: ' + names.join(','));
});

test('Detail: AddressHashes and customisation points', () => {
  const {Detail: {AddressHashes, AddressHashNameOf}} = S('Detail/AddressHashes.js');
  assert.equal(Object.keys(AddressHashes).length, 131); assert.ok(Object.isFrozen(AddressHashes));
  assert.equal(AddressHashes.CBaseFunction_Handlers, 0x5A7D28A9); assert.equal(AddressHashes.CClass_ToString, 409015031); assert.equal(AddressHashes.CNamePool_AddCstr, 0xA00C9B);
  assert.equal(AddressHashNameOf(0x5A7D28A9), 'CBaseFunction_Handlers'); assert.equal(AddressHashNameOf(1), null);
  const {Detail: D} = S('Detail/Memory.js');
  class A {} class B { GetAllocator() { return null; } } class C {} C.AllocatorType = {Get: () => 'alloc'};
  assert.equal(D.AllocatorHook.value(A), false); assert.equal(D.HasAnyAllocatorOrHook(A), false);
  assert.equal(D.HasDynamicAllocator(B), true); assert.equal(D.HasStaticAllocator(C), true); assert.equal(D.ResolveAllocatorType(C).Get(), 'alloc');
  assert.throws(() => D.ResolveAllocatorType(A), /no static allocator/); assert.equal(D.StaticAllocatorTypeResolver(A).value, false);
  D.AllocatorHook.specialize(A, {Get: () => 'hooked'});
  assert.equal(D.HasAllocatorHook(A), true); assert.equal(D.AllocatorHook.get(A).Get(), 'hooked'); assert.equal(D.HasStaticAllocatorOrHook(A), true);
  D.AllocatorHook.unspecialize(A);
  assert.equal(D.AddressResolverOverride.get('uint32_t').Resolve(5), 0, 'the primary template resolves nothing'); assert.equal(D.IsSafeDestructible(A), true);
});

test('Relocation: nothing resolves without an implementation; overrides and JS implementations do', () => {
  const R = S('Relocation.js'), {Detail: {AddressHashes}} = S('Detail/AddressHashes.js'), {Detail: D} = S('Detail/Memory.js');
  assert.throws(() => R.RelocBase.GetImageBase(), R.RelocationError); assert.throws(() => new R.RelocFunc(0x1000), /no game executable image/);
  assert.throws(() => new R.RelocPtr(8), R.RelocationError); assert.throws(() => new R.RelocVtbl(8), R.RelocationError);
  const hash = AddressHashes.CGameEngine;
  let err = null;
  try { R.UniversalRelocFunc(hash); } catch (e) { err = e; }
  assert.ok(err instanceof R.RelocationError);
  assert.match(err.message, /Failed to find the address for the hash \(\d+\) provided by the plugin\./); assert.match(err.message, /Detail::AddressHashes::CGameEngine/);
  assert.match(err.message, /Error Code \(Win32\): 0/); assert.equal(err.title, 'Unknown plugin: Address Resolver');
  // a registered plugin module is queried for its name and version
  R.UniversalRelocBase.SetCurrentModule({path: 'C:\\game\\red4ext\\plugins\\demo\\demo.dll', Query: info => { info.name = 'Demo'; info.version.major = 2; }});
  try { new R.UniversalRelocPtr(hash); } catch (e) { err = e; }
  assert.equal(err.title, 'Demo: Address Resolver'); assert.match(err.message, /- Version: 2\.0\.0/); assert.match(err.message, /- Path: C:\\game\\red4ext\\plugins\\demo\\demo\.dll/);
  R.UniversalRelocBase.SetCurrentModule({path: '/mods/broken.dll', Query: () => { throw Error('boom'); }});
  try { new R.UniversalRelocVtbl(hash); } catch (e) { err = e; }
  assert.equal(err.title, 'broken: Address Resolver'); assert.match(err.message, /Not available \(Query failed\)/);
  R.UniversalRelocBase.SetCurrentModule(null);

  // JS implementation registered under a hash
  const fake = 0x7E570001;
  engine.implement(fake, (a, b) => a + b, 'Test_Add');
  assert.equal(R.UniversalRelocFunc(fake)(2, 3), 5); assert.equal(new R.UniversalRelocFunc(fake).m_address(1, 1), 2);
  engine.implement(0x7E570002, {value: 42}, 'Test_Cell'); engine.implement(0x7E570003, {vault: true}, 'Test_Object');
  assert.equal(new R.UniversalRelocPtr(0x7E570002).deref(), 42); assert.deepEqual(new R.UniversalRelocPtr(0x7E570003).GetAddr(), {vault: true});
  assert.throws(() => R.UniversalRelocFunc(0x7E570002), /did not resolve to a function/);
  assert.ok(engine.list().some(e => e.name === 'Test_Add'));
  // strict mode: the RED4ext module is gone
  engine.setEnabled(false);
  assert.throws(() => R.UniversalRelocFunc(fake), /could not locate the necessary module \(i\.e\. RED4ext\.dll\)/);
  engine.setEnabled(true);
  // Detail::AddressResolverOverride<uint32_t> wins over everything
  D.AddressResolverOverride.specialize('uint32_t', {Resolve: h => h === hash ? (() => 'engine') : 0});
  try { assert.equal(R.UniversalRelocFunc(hash)(), 'engine'); assert.equal(R.UniversalRelocBase.Resolve(fake), 0); }
  finally { D.AddressResolverOverride.unspecialize('uint32_t'); }
});
