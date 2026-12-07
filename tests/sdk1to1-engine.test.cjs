'use strict';
// Headers whose functions forward to the game: Package, SystemUpdate, LaunchParameters, Scripting/OpcodeHandlers,
// GpuApi/*, Rendering/*, Memory/Pool + Pools + Vault; and the small engine-facing declarations around them
// (GameApplication, GameStates, InstanceType, IO/BaseStream, Scripting/ScriptReport, Scripting/Script).
// What the SDK itself computes is tested directly. What it forwards is tested against functions registered here
// behind the address hashes: each call must arrive with the arguments of the C++ call, in the same order.
const test = require('node:test');
const assert = require('node:assert/strict');

const S = p => require('../sdk/RED4ext/' + p);
const L = require('../sdk/runtime/layout.js');
const engine = require('../sdk/runtime/engine.js');
const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
const {RelocationError} = S('Relocation.js');
const {FNV1a32} = S('Hashing/FNV1a.js');
const {CString} = S('CString.js');
const {DynArray} = S('Containers/DynArray.js');

const NOTE = 'tests/sdk1to1-engine.test.cjs';
const log = [];
// registers a recorder behind a hash; `body` may add what the game function would do
const fake = (name, body) => engine.implement(AddressHashes[name], (...args) => { log.push([name, ...args]); return body ? body(...args) : undefined; }, name, NOTE);
const needsEngine = (call, name) => assert.throws(call, e => e instanceof RelocationError && e.message.includes('Detail::AddressHashes::' + name), name);

test('Package: headers and readers are data; reading and extracting are calls into the game', () => {
  const {PackageHeader, PackageReader, ObjectPackageHeader, ObjectPackageReader, ObjectPackageExtractorParams, ObjectPackageExtractor} = S('Package.js');
  const {RawBuffer, DataBuffer, DeferredDataBuffer} = S('Buffer.js');
  const {JobHandle, JobInternalHandle} = S('JobQueue.js');
  const {ResourceLoader} = S('ResourceLoader.js');

  // the nested structs; Name and Import are bit-fields in one uint32_t
  assert.deepEqual([PackageHeader.Chunk, PackageHeader.Name, PackageHeader.Import, PackageHeader, PackageReader, ObjectPackageHeader, ObjectPackageReader,
    ObjectPackageExtractorParams, ObjectPackageExtractor].map(c => L.sizeOf(c)), [0x8, 0x4, 0x4, 0x58, 0x18, 0x70, 0x88, 0xA0, 0x120]);
  assert.deepEqual(L.layoutOf(PackageHeader.Import).fields.map(f => [f.name, f.offset, f.bits, f.bitOffset]), [['offset', 0, 23, 0], ['size', 0, 8, 23], ['sync', 0, 1, 31]]);
  assert.deepEqual(L.layoutOf(PackageHeader.Name).fields.map(f => [f.name, f.offset, f.bits, f.bitOffset]), [['offset', 0, 24, 0], ['size', 0, 8, 24]]);
  assert.deepEqual({...new PackageHeader.Chunk()}, {typeID: 0, offset: 0});

  const header = new PackageHeader();
  header.version = 4; header.size = 100; header.buffer = new Uint8Array(4);
  const copy = header.clone(); // the implicit copy constructor
  assert.notEqual(copy, header); assert.equal(copy.version, 4); assert.equal(copy.size, 100); assert.equal(copy.buffer, header.buffer, 'a pointer member is copied as a pointer');
  assert.notEqual(copy.root, header.root, 'a Span member is copied by value');

  // PackageReader(void*, uint32_t) / (const RawBuffer&) / (const DataBuffer&) / (const DeferredDataBuffer&)
  const bytes = new Uint8Array(16);
  const raw = new RawBuffer(); raw.data = bytes; raw.size = 16;
  const byPointer = new ObjectPackageReader(bytes, 2 ** 32 + 16);
  assert.deepEqual([byPointer.buffer, byPointer.size, byPointer.IsEmpty()], [bytes, 16, false]);
  assert.deepEqual([new ObjectPackageReader(raw).buffer, new ObjectPackageReader(raw).size], [bytes, 16]);
  const data = new DataBuffer(); data.buffer.data = bytes; data.buffer.size = 8;
  assert.deepEqual([new ObjectPackageReader(data).buffer, new ObjectPackageReader(data).size], [bytes, 8]);
  const deferred = new DeferredDataBuffer(); deferred.raw.instance = raw; // raw->data, raw->size
  assert.deepEqual([new ObjectPackageReader(deferred).buffer, new ObjectPackageReader(deferred).size], [bytes, 16]);
  assert.equal(new ObjectPackageReader(null, 0).IsEmpty(), true);
  const objectHeader = new ObjectPackageHeader();
  assert.equal(objectHeader.rootIndex, -1); assert.equal(objectHeader.IsEmpty(), true, 'no CRUIDs');
  assert.ok(byPointer.header instanceof ObjectPackageHeader);
  // a PackageReader has a pure virtual function: only a subclass that defines it can read
  assert.throws(() => new PackageReader(bytes, 16).OnReadHeader(0n, 0n), /PackageReader::OnReadHeader is an engine virtual function \(vtable \+0x8\)/);

  // everything else needs the game
  needsEngine(() => byPointer.ReadHeader(), 'ObjectPackageReader_ReadHeader');
  needsEngine(() => byPointer.OnReadHeader(1n, 2n), 'ObjectPackageReader_OnReadHeader');
  needsEngine(() => byPointer.ReadPackageHeader(header), 'BasePackageReader_ReadHeader');
  needsEngine(() => new ObjectPackageExtractorParams(header), 'ResourceLoader');

  const loader = Object.create(ResourceLoader.prototype);
  engine.implement(AddressHashes.ResourceLoader, {value: loader}, 'ResourceLoader', NOTE);
  fake('ObjectPackageReader_ReadHeader', (aThis, aOut) => { aOut.rootIndex = 0; });
  fake('ObjectPackageReader_OnReadHeader');
  fake('BasePackageReader_ReadHeader', (aThis, aOut) => { aOut.version = 9; });
  fake('ObjectPackageExtractor_Initialize', (aThis, aParams) => { aThis.loader = aParams.loader; aThis.header = aParams.header.clone(); });
  fake('ObjectPackageExtractor_ExtractSync');
  fake('ObjectPackageExtractor_ExtractAsync');
  fake('JobInternalHandle_Acquire', () => new JobInternalHandle());

  byPointer.ReadHeader(); // ReadHeader(): into the header of the reader
  assert.deepEqual(log.splice(0), [['ObjectPackageReader_ReadHeader', byPointer, byPointer.header]]); assert.equal(byPointer.header.rootIndex, 0);
  byPointer.ReadHeader(objectHeader); // ReadHeader(ObjectPackageHeader& aOut)
  assert.deepEqual(log.splice(0), [['ObjectPackageReader_ReadHeader', byPointer, objectHeader]]);
  byPointer.OnReadHeader(1n, 2n);
  assert.deepEqual(log.splice(0), [['ObjectPackageReader_OnReadHeader', byPointer, 1n, 2n]]);
  byPointer.ReadPackageHeader(header); // PackageReader::ReadHeader(PackageHeader&), hidden by the overloads of the subclass
  assert.deepEqual(log.splice(0), [['BasePackageReader_ReadHeader', byPointer, header]]); assert.equal(header.version, 9);

  // ObjectPackageExtractorParams(const PackageHeader&) / (const ObjectPackageHeader&): a copy of the header, the loader of the game
  const params = new ObjectPackageExtractorParams(header);
  assert.notEqual(params.header, header); assert.equal(params.header.version, 9); assert.equal(params.loader, loader);
  assert.deepEqual([params.disablePostLoad, params.disableImports, params.disablePreInitialization, params.unk63, params.unk64, params.unk78, params.unk68.Size(), params.unk80.size],
    [false, false, false, 0, 0, 0, 0, 0]);
  objectHeader.package.version = 5;
  assert.equal(new ObjectPackageExtractorParams(objectHeader).header.version, 5);

  const extractor = new ObjectPackageExtractor(params);
  assert.deepEqual(log.splice(0), [['ObjectPackageExtractor_Initialize', extractor, params]]);
  assert.equal(extractor.loader, loader); assert.equal(extractor.header.version, 9);
  assert.deepEqual([extractor.results.Size(), extractor.objects.Size(), extractor.resources.Size(), extractor.unkE0.Size(), extractor.unkF0, extractor.unk118, extractor.unkBB], [0, 0, 0, 0, null, null, 0]);
  extractor.ExtractSync();
  assert.deepEqual(log.splice(0), [['ObjectPackageExtractor_ExtractSync', extractor]]);
  const job = extractor.ExtractAsync(); // JobHandle job; func(this, job); return job;
  assert.ok(job instanceof JobHandle);
  assert.deepEqual(log.splice(0), [['JobInternalHandle_Acquire', null, 0n], ['ObjectPackageExtractor_ExtractAsync', extractor, job]]);
});

test('SystemUpdate: enums, frame structs, and the two RegisterUpdate overloads', () => {
  const {UpdateTickGroup, UpdateBucketEnum, UpdateBucketMask, UpdateBucketStage, FrameDetailedInfo, FrameInfo, GroupUpdateCallback, BucketUpdateCallback, UpdateRegistrar} = S('SystemUpdate.js');
  const {Callback} = S('Callback.js');
  assert.deepEqual([UpdateTickGroup.FrameBegin, UpdateTickGroup.Buckets, UpdateTickGroup.PreRenderUpdate, UpdateTickGroup.Unknown], [0, 4, 11, 13]);
  assert.deepEqual({...UpdateBucketEnum}, {Vehicle: 0, Character: 1, AttachedObject: 2, BucketCount: 3});
  assert.deepEqual({...UpdateBucketMask}, {Vehicle: 1, Character: 2, AttachedObject: 4, Everything: 7});
  assert.deepEqual([UpdateBucketStage.Entities_PreTick, UpdateBucketStage.AnimationUpdate, UpdateBucketStage.Unknown], [0, 8, 12]);
  assert.deepEqual([L.sizeOf(FrameDetailedInfo), L.sizeOf(FrameInfo), L.offsetOf(FrameInfo, 'details'), L.offsetOf(FrameDetailedInfo, 'unk10')], [0x18, 0x18, 0x8, 0x10]);
  const info = new FrameInfo({deltaTime: 0.1});
  assert.equal(info.deltaTime, Math.fround(0.1), 'float'); assert.equal(info.details, null);
  assert.equal(GroupUpdateCallback, Callback); assert.equal(BucketUpdateCallback, Callback);

  const registrar = new UpdateRegistrar();
  const nativeType = {name: 'the native class'};
  const system = {GetNativeType: () => nativeType};
  const onGroup = () => {}, onBucket = () => {};
  needsEngine(() => registrar.RegisterUpdate(UpdateTickGroup.FrameBegin, system, 'Mine', onGroup), 'UpdateRegistrar_RegisterGroupUpdate');
  needsEngine(() => registrar.RegisterUpdate(UpdateBucketMask.Vehicle, UpdateBucketStage.PrePhysicsTick, system, 'Mine', onBucket), 'UpdateRegistrar_RegisterBucketUpdate');
  fake('UpdateRegistrar_RegisterGroupUpdate'); fake('UpdateRegistrar_RegisterBucketUpdate');
  registrar.RegisterUpdate(UpdateTickGroup.PreBuckets, system, 'Mine/Group', onGroup);
  assert.deepEqual(log.splice(0), [['UpdateRegistrar_RegisterGroupUpdate', registrar, 3, nativeType, 'Mine/Group', onGroup, 0]], 'the class of the system is passed, not the system');
  registrar.RegisterUpdate(UpdateBucketMask.Everything, UpdateBucketStage.PostPhysicsTick, system, 'Mine/Bucket', onBucket);
  assert.deepEqual(log.splice(0), [['UpdateRegistrar_RegisterBucketUpdate', registrar, 7, 9, nativeType, 'Mine/Bucket', onBucket, 0]]);
});

test('LaunchParameters and OpcodeHandlers read tables of the game', () => {
  const {GetLaunchParameters} = S('LaunchParameters.js');
  const {OpcodeHandlers} = S('Scripting/OpcodeHandlers.js');
  needsEngine(() => GetLaunchParameters(), 'LaunchParameters');
  needsEngine(() => OpcodeHandlers.Get(1), 'OpcodeHandlers');
  const launch = {the: 'HashMap<CString, DynArray<CString>> of the game'};
  engine.implement(AddressHashes.LaunchParameters, launch, 'LaunchParameters', NOTE);
  assert.equal(GetLaunchParameters(), launch); assert.equal(GetLaunchParameters(), launch, 'the reference is resolved once');
  const calls = [];
  const table = Array.from({length: 256}, (_, opcode) => (...args) => { calls.push([opcode, ...args]); });
  engine.implement(AddressHashes.OpcodeHandlers, table, 'OpcodeHandlers', NOTE);
  assert.equal(OpcodeHandlers.Get(0x25), table[0x25]);
  const scriptable = {}, frame = {}, result = {}, a4 = {};
  assert.equal(OpcodeHandlers.Run(0x1C, scriptable, frame, result, a4), undefined);
  assert.deepEqual(calls, [[0x1C, scriptable, frame, result, a4]]);
});

test('GameApplication, GameStates, InstanceType, Script: declarations with their layouts', () => {
  const {EGameStateStatus, CGameOptions, CBaseGameApplication, CGameApplication} = S('GameApplication.js');
  const {EGameStateType, IGameState, CBaseInitializationState, CInitializationState, CRunningState, CShutdownState} = S('GameStates.js');
  const {ScriptInstanceUnion} = S('InstanceType.js');
  const {CCompiledCode} = S('Scripting/Script.js');
  assert.deepEqual({...EGameStateStatus}, {Uninitialized: 0, Initialized: 1, Ran: 2, Done: 3});
  assert.deepEqual({...EGameStateType}, {BaseInitialization: 0, Initialization: 1, Running: 2, Shutdown: 3});
  assert.deepEqual([CGameOptions, CBaseGameApplication.Unk8, CBaseGameApplication, CGameApplication].map(c => L.sizeOf(c)), [0xB8, 0x188, 0x1B0, 0x2B8]);
  assert.deepEqual(['options', 'statesTypes', 'states', 'currState', 'nextState', 'status', 'name', 'retCode'].map(f => L.offsetOf(CGameApplication, f)),
    [0x1B0, 0x268, 0x278, 0x290, 0x298, 0x2A0, 0x2A8, 0x2B0]);
  assert.deepEqual(['scriptVersion', 'scriptProfiling', 'scriptsBlobPath', 'tweakdbBlobPath', 'forceRawTweakDB', 'automator', 'windowCaption', 'nochroma'].map(f => L.offsetOf(CGameOptions, f)),
    [0x14, 0x16, 0x18, 0x38, 0x5B, 0x70, 0x90, 0xB2]);
  const app = new CGameApplication();
  assert.ok(app instanceof CBaseGameApplication); assert.ok(app.options instanceof CGameOptions); assert.ok(app.options.scriptsBlobPath instanceof CString);
  assert.ok(app.unk8 instanceof CBaseGameApplication.Unk8); assert.equal(app.states.Size(), 0); assert.equal(app.currState, null); assert.equal(app.unk190, 0n);
  // the application and the states are implemented by the game: every virtual is the engine's
  assert.throws(() => app.sub_78(), /CGameApplication::sub_78 is an engine virtual function \(vtable \+0x78\)/);
  assert.throws(() => app.sub_8(), /sub_8 is an engine virtual function \(vtable \+0x8\)/);
  const state = new CBaseInitializationState();
  assert.ok(state instanceof IGameState);
  assert.throws(() => state.GetName(), /GetName is an engine virtual function \(vtable \+0x8\)/);
  assert.throws(() => state.ReadOptions(0n, app.options), /CBaseInitializationState::ReadOptions is an engine virtual function \(vtable \+0x30\)/);
  for (const C of [CInitializationState, CRunningState, CShutdownState]) { assert.ok(new C() instanceof IGameState); assert.equal(L.sizeOf(C), 8); }
  // a plugin may implement a state: a subclass that defines the virtuals
  class MyState extends IGameState { GetName() { return 'Mine'; } GetType() { return EGameStateType.Running; } OnEnter() { return true; } }
  const mine = new MyState();
  assert.deepEqual([mine.GetName(), mine.GetType(), mine.OnEnter(app)], ['Mine', 2, true]);
  assert.throws(() => mine.OnUpdate(app), /OnUpdate is an engine virtual function/);

  // union ScriptInstanceUnion: one pointer under 36 names
  assert.equal(L.sizeOf(ScriptInstanceUnion), 8);
  const union = new ScriptInstanceUnion();
  assert.equal(union.ptr, null);
  const target = new CString('value');
  union.str = target;
  for (const member of ['ptr', 'const_ptr', 'u8', 'const_i64', 'str', 'const_str', 'tdbid', 'itemid', 'serializable', 'scriptable', 'ref', 'wref', 'array', 'const_array_ref']) assert.equal(union[member], target, member);
  assert.equal(Object.keys(Object.getOwnPropertyDescriptors(ScriptInstanceUnion.prototype)).filter(k => k !== 'constructor').length, 36);
  assert.equal(new ScriptInstanceUnion(target).scriptable, target);

  assert.equal(L.sizeOf(CCompiledCode), 0x30); assert.equal(L.offsetOf(CCompiledCode, 'bytecode'), 0x8);
  const code = new CCompiledCode();
  assert.deepEqual([code.unk00, code.unk04, code.bytecode.buffer.size], [0, 0, 0]);
});

test('IO/BaseStream: the defaults of the base class; reading belongs to the subclass', () => {
  const {BaseStream} = S('IO/BaseStream.js');
  const {Memory: {EngineAllocator, IAllocator}} = S('Memory/Allocators.js');
  const stream = new BaseStream();
  assert.deepEqual({...stream}, {flags: 0, unkC: 0xC3, unk10: 0n, unk18: 0n});
  assert.equal(new BaseStream(0x80001).flags, 0x80001); assert.equal(new BaseStream(2 ** 31).flags, -(2 ** 31), 'int32_t');
  const flagged = new BaseStream(0x8F0003);
  flagged.sub_38(); assert.equal(flagged.flags, 0x870003, 'flags &= ~0x80000');
  flagged.sub_38(); assert.equal(flagged.flags, 0x870003);
  assert.equal(stream.GetFileName(), '<unknown file>');
  const allocator = stream.GetAllocator();
  assert.ok(allocator instanceof EngineAllocator && allocator instanceof IAllocator); assert.equal(new BaseStream().GetAllocator(), allocator, 'one static allocator');
  assert.throws(() => stream.ReadWrite(null, 4), /BaseStream::ReadWrite is an engine virtual function \(vtable \+0x10\)/);
  assert.throws(() => stream.Seek(0n), /BaseStream::Seek is an engine virtual function \(vtable \+0x28\)/);
  // ReadWriteEx<T>(T* aBuffer) is ReadWrite(aBuffer, sizeof(T))
  const calls = [];
  class MemoryStream extends BaseStream { ReadWrite(aBuffer, aLength) { calls.push([aBuffer, aLength]); return aBuffer; } GetLength() { return 4n; } }
  const mine = new MemoryStream(1), buffer = {};
  assert.equal(mine.ReadWriteEx(buffer, 'uint32_t'), buffer); assert.equal(mine.ReadWriteEx(buffer, CString), buffer); assert.equal(mine.ReadWriteEx(buffer, 'Vector4'), buffer);
  assert.deepEqual(calls, [[buffer, 4], [buffer, 0x20], [buffer, 0x10]]);
  assert.equal(mine.GetLength(), 4n); assert.equal(mine.GetFileName(), '<unknown file>');
  assert.deepEqual([L.sizeOf(BaseStream), L.offsetOf(BaseStream, 'flags'), L.offsetOf(BaseStream, 'unk18')], [0x20, 0x8, 0x18]);
});

test('Scripting/ScriptReport collects formatted errors', () => {
  const {ScriptReport} = S('Scripting/ScriptReport.js');
  const report = new ScriptReport();
  assert.equal(report.errors, report.unk10, 'errors(&unk10)'); assert.deepEqual([report.fillErrors, report.maxErrors, report.HasErrors()], [true, 0, false]);
  assert.equal(report.ToString().c_str(), ''); assert.ok(report.ToString() instanceof CString);
  report.AddValidationError('Function %s has %d parameters, expected %d', 'OnAttach', 2, 1);
  report.AddBindingError('Missing native: %s::%s (0x%08X)', 'gameObject', 'GetName', 0xBEEF);
  assert.equal(report.HasErrors(), true); assert.equal(report.errors.Size(), 2); assert.ok(report.errors.get(0) instanceof CString);
  assert.equal(report.ToString().c_str(), 'Function OnAttach has 2 parameters, expected 1\nMissing native: gameObject::GetName (0x0000BEEF)');
  // ScriptReport(DynArray<CString>& aErrors, uint32_t aMaxErrors = 0): errors go to the array of the caller
  const errors = new (DynArray.of('CString'))();
  const into = new ScriptReport(errors, 5);
  assert.equal(into.errors, errors); assert.equal(into.maxErrors, 5); assert.equal(into.unk10.Size(), 0);
  into.AddValidationError('plain text, 100%% literal');
  assert.equal(errors.Size(), 1); assert.equal(errors.get(0).c_str(), 'plain text, 100% literal'); assert.equal(into.unk10.Size(), 0);
  for (let i = 0; i < 7; i++) into.AddBindingError('%d', i);
  assert.equal(errors.Size(), 8, 'maxErrors is a member of the game; the SDK does not apply it');
  // nothing is recorded without a target or when filling is off
  into.fillErrors = false; into.AddValidationError('dropped'); assert.equal(errors.Size(), 8);
  into.fillErrors = true; into.errors = null; into.AddBindingError('dropped'); assert.equal(into.HasErrors(), false); assert.equal(into.ToString().c_str(), '');
  // Format writes through a 4096-char buffer: longer text is cut at 4095 chars
  assert.equal(ScriptReport.Format('%s=%d', ['x', 3]).c_str(), 'x=3'); assert.equal(ScriptReport.Format('no arguments').c_str(), 'no arguments');
  assert.equal(ScriptReport.Format('%s', ['a'.repeat(5000)]).Length(), 4095);
  assert.deepEqual([L.sizeOf(ScriptReport), L.offsetOf(ScriptReport, 'fillErrors'), L.offsetOf(ScriptReport, 'errors'), L.offsetOf(ScriptReport, 'maxErrors')], [0x30, 0x8, 0x20, 0x28]);
});

test('Memory: the pool registry, the pools, and the Vault behind them', () => {
  const {Memory: {PoolStorage, PoolInfo, PoolRegistry}} = S('Memory/Pool.js');
  const Pools = S('Memory/Pools.js');
  const {Memory: {Vault}, $js: {registerLocalPool, localVaultStats}} = S('Memory/Vault.js');
  const {Memory: {EngineAllocator, IAllocator}, $js: {ALLOCATORS}} = S('Memory/Allocators.js');
  const {textZ} = require('../sdk/runtime/cstr.js');
  assert.deepEqual([PoolStorage, PoolInfo, PoolRegistry, Vault].map(c => L.sizeOf(c)), [0x28, 0x50, 0xF008, 0x1C188]);
  assert.equal(PoolRegistry.MaxPoolCount, 768); assert.equal(L.offsetOf(Vault, 'poolRegistry'), 0xD180); assert.equal(L.offsetOf(PoolInfo, 'handle'), 0x48);

  // GetAllocatorStorage(): the pointer without its three flag bits
  const storage = new PoolStorage();
  storage.allocatorStorage = 0x7FF6_1234_5677n; assert.equal(storage.GetAllocatorStorage(), 0x7FF6_1234_5670n);
  const object = {}; storage.allocatorStorage = object; assert.equal(storage.GetAllocatorStorage(), object);

  // PoolRegistry::Get(const char*) is Get(FNV1a32(name)); Get(uint32_t) is a linear search under the shared lock
  const registry = new PoolRegistry();
  assert.equal(registry.nodes.length, 768); assert.ok(registry.nodes[767] instanceof PoolInfo);
  assert.equal(registry.Get('PoolMine'), null);
  registry.nodes[5].handle = FNV1a32('PoolMine'); registry.nodes[700].handle = 12345;
  assert.equal(registry.Get('PoolMine'), registry.nodes[5]); assert.equal(registry.Get(FNV1a32('PoolMine')), registry.nodes[5]);
  assert.equal(registry.Get(12345), registry.nodes[700]); assert.equal(registry.Get(2 ** 32 + 12345), registry.nodes[700], 'uint32_t');
  assert.equal(registry.Get(0), registry.nodes[0], 'an unused node has handle 0');
  assert.equal(registry.nodesLock.state, 0, 'the shared lock is released');

  // the pools: one class per engine pool, `Name` and Get() through the registry of the Vault
  const {Memory: {TPoolInfo, PoolEngine, PoolDefault, PoolRTTI}, $js: {POOL_NAMES}} = Pools;
  assert.ok(POOL_NAMES.length > 300); assert.equal(new Set(POOL_NAMES).size, POOL_NAMES.length);
  assert.equal(PoolEngine.Name, 'PoolEngine'); assert.ok(PoolEngine.prototype instanceof TPoolInfo && PoolEngine.prototype instanceof PoolInfo);
  for (const name of POOL_NAMES) assert.equal(Pools.Memory[name].Name, name);
  const vault = Vault.Get(); // the JS Vault registered behind Memory_Vault
  assert.ok(vault instanceof Vault); assert.equal(Vault.Get(), vault); assert.equal(vault.unk0.length, 0xD180);
  const engineNode = PoolEngine.Get();
  assert.ok(engineNode instanceof PoolInfo); assert.equal(engineNode, vault.poolRegistry.Get('PoolEngine')); assert.equal(PoolEngine.Get(), engineNode);
  assert.equal(engineNode.handle, FNV1a32('PoolEngine')); assert.equal(textZ(engineNode.name), 'PoolEngine');
  assert.ok(engineNode.storage instanceof PoolStorage); assert.equal(engineNode.storage.GetAllocatorStorage(), vault); assert.equal(engineNode.storage.allocatorhandle, engineNode.handle);
  assert.notEqual(PoolDefault.Get(), engineNode); assert.notEqual(PoolRTTI.Get(), PoolDefault.Get());
  // every allocator names a pool that exists
  assert.ok(ALLOCATORS.length > 300);
  for (const [allocator, pool] of ALLOCATORS) { assert.ok(S('Memory/Allocators.js').Memory[allocator].Get() instanceof IAllocator, allocator); assert.ok(POOL_NAMES.includes(pool), allocator + ' -> ' + pool); }
  // an allocation goes Allocator<PoolEngine> -> PoolEngine::Get()->storage -> Memory_Vault_Alloc
  const before = localVaultStats();
  const result = EngineAllocator.Get().Alloc(48);
  assert.equal(result.size, 48n); assert.equal(result.memory.size, 48);
  assert.deepEqual([localVaultStats().allocations - before.allocations, localVaultStats().liveBytes - before.liveBytes], [1, 48n]);
  EngineAllocator.Get().Free(result);
  assert.equal(localVaultStats().liveBytes, before.liveBytes); assert.equal(result.memory.freed, true);
  // a pool the game would add later: known to the local Vault once declared
  registerLocalPool('PoolOfThisTest');
  const added = vault.poolRegistry.Get('PoolOfThisTest');
  assert.ok(added && added.storage); assert.equal(textZ(added.name), 'PoolOfThisTest');
  assert.throws(() => registerLocalPool('PoolWithANameLongerThanThirtyOneChars'), /Pool name longer than 31 chars/);
});

test('GpuApi: resource containers and device data are layouts; the calls go to the renderer', () => {
  const {GpuApi: {SBufferData}} = S('GpuApi/Buffer.js');
  const {GpuApi: {CommandListType, CommandListContext, AcquireFreeCommandList}} = S('GpuApi/CommandListContext.js');
  const {$global: {D3D12MA}} = S('GpuApi/D3D12MemAlloc.js');
  const {GpuApi: {ResourceContainer, SDeviceDataBase, SDeviceData, GetDeviceData}} = S('GpuApi/DeviceData.js');
  const {GpuApi: {HDRMode, SSwapChainData}} = S('GpuApi/SwapChain.js');
  const {SpinLock} = S('SpinLock.js');
  const {UniquePtr} = S('Memory/UniquePtr.js');
  const {StringView} = S('StringView.js');
  const {Memory: {CommandListsAllocator}} = S('Memory/Allocators.js');

  assert.deepEqual({...CommandListType}, {Invalid: 0, Default: 1, CopySync: 2, CopyAsync: 3, Compute: 4, MAX: 5});
  assert.deepEqual({...HDRMode}, {Disabled: 0, PQ: 1, scRGB: 2});
  assert.deepEqual([SBufferData, CommandListContext, SSwapChainData, SDeviceDataBase, SDeviceData].map(c => L.sizeOf(c)), [0xA8, 0x650, 0xA8, 0x1410250, 0x1AE3B40]);
  assert.deepEqual(['buffers', 'swapChains', 'commandLists'].map(f => L.offsetOf(SDeviceDataBase, f)), [0x5C0AE0, 0xCEBF30, 0xD6ED90]);
  assert.deepEqual(['device', 'directCommandQueue', 'computeCommandQueue', 'memoryAllocator'].map(f => L.offsetOf(SDeviceData, f)), [0x14104A8, 0x14104D0, 0x14104D8, 0x1410540]);
  assert.deepEqual(['debugName', 'hash', 'commandAllocator', 'commandList', 'type', 'pendingBarriers'].map(f => L.offsetOf(CommandListContext, f)), [0, 0x20, 0x28, 0x30, 0x68, 0x528]);
  assert.deepEqual(['backBufferTextureId', 'backBufferIndex', 'fullScreen', 'startupHdrMode', 'windowHandle', 'presentFence', 'presentFenceCompletionFrames', 'presentFenceNextCompletionFrame',
    'backBufferRtvs', 'backBufferUavs', 'presentFenceEvent'].map(f => L.offsetOf(SSwapChainData, f)), [0x28, 0x2C, 0x31, 0x32, 0x38, 0x40, 0x48, 0x60, 0x68, 0x80, 0x98]);
  assert.equal(SSwapChainData.MaxBackBuffers, 3); assert.equal(CommandListContext.AllocatorType, CommandListsAllocator);
  assert.equal(L.offsetOf(SBufferData, 'bufferResource'), 0x10);

  // ResourceContainer<T, MAX_SIZE>: ids are indices + 1
  const Small = ResourceContainer.of('GpuApi::SBufferData', 4);
  assert.equal(Small, ResourceContainer.of('GpuApi::SBufferData', 4)); assert.notEqual(Small, ResourceContainer.of('GpuApi::SBufferData', 8));
  assert.deepEqual([Small.IDToIndex(1), Small.IDToIndex(0), Small.IndexToID(0), Small.IndexToID(3)], [0, 0xFFFFFFFF, 1, 4]);
  assert.deepEqual([Small.IsValidIndex(3), Small.IsValidIndex(4), Small.IsValidID(0), Small.IsValidID(1), Small.IsValidID(4), Small.IsValidID(5)], [true, false, false, true, true, false]);
  const lock = new SpinLock();
  const container = new Small(lock);
  assert.equal(container.spinLockRef, lock); assert.equal(container.numUnused, 4); assert.equal(container.resources.length, 4); assert.equal(container.unusedIndices.length, 4);
  assert.ok(container.resources[0].instance instanceof SBufferData); assert.notEqual(container.resources[0].instance, container.resources[1].instance);
  assert.deepEqual([container.IsEmpty(), container.IsFull()], [true, false]);
  for (const handle of container.resources) handle.refCount = -1; // what the renderer writes for a free slot
  assert.deepEqual([container.IsUsedID(1), container.IsUnusedID(1), container.IsUsedID(0), container.IsUnusedID(0), container.IsUnusedID(5)], [false, true, false, false, false]);
  container.resources[2].refCount = 1; container.numUnused = 3;
  assert.deepEqual([container.IsUsedID(3), container.IsUnusedID(3), container.IsEmpty(), container.IsFull()], [true, false, false, false]);
  assert.equal(container.GetData(3), container.resources[2].instance);
  assert.throws(() => container.GetData(1), /Assertion failed: IsUsedID\(id\)/); assert.throws(() => container.GetData(9), /Assertion failed: IsUsedID\(id\)/);
  container.numUnused = 0; assert.equal(container.IsFull(), true);
  container.numUnused = 5; assert.throws(() => container.IsEmpty(), /Assertion failed: numUnused <= MAX_SIZE/); assert.throws(() => container.IsFull(), /Assertion failed/);
  assert.throws(() => new ResourceContainer(), /ResourceContainer is a class template/);
  // the containers of the device data, by type (the object itself is about 28 MB of renderer state: not built here)
  assert.equal(L.sizeOf('GpuApi::ResourceContainer<GpuApi::SSwapChainData, 32>'), 0xCED580 - 0xCEBF30);
  assert.equal(L.sizeOf('GpuApi::ResourceContainer<GpuApi::SBufferData, 32768>'), 0xB50AF0 - 0x5C0AE0);
  assert.equal(L.sizeOf('GpuApi::ResourceContainer<UniquePtr<GpuApi::CommandListContext>, 128>'), 0xD6F6A0 - 0xD6ED90);

  // calls into the renderer
  const context = new CommandListContext();
  assert.ok(context.debugName instanceof CString); assert.equal(context.type, CommandListType.Invalid); assert.equal(context.pendingBarriers.Size(), 0);
  needsEngine(() => context.Close(), 'CommandListContext_Close');
  needsEngine(() => context.destroy(), 'CommandListContext_dtor');
  needsEngine(() => AcquireFreeCommandList(CommandListType.Default), 'GetFreeCommandList');
  needsEngine(() => GetDeviceData(), 'g_DeviceData');
  needsEngine(() => new D3D12MA.Allocator().CreateResource(), 'Allocator_CreateResource');
  for (const name of ['CommandListContext_dtor', 'CommandListContext_AddPendingBarrier', 'CommandListContext_Close', 'CommandListContext_FlushPendingBarriers']) fake(name);
  fake('GetFreeCommandList', (aOut, aType, aName, aHash) => { const made = new CommandListContext(); made.type = aType; made.hash = aHash; aOut.instance = made; return aOut; });
  fake('Allocator_CreateResource', () => 0);
  const barrier = {Type: 0};
  context.AddPendingBarrier(barrier); context.FlushPendingBarriers(); context.Close(); context.destroy();
  assert.deepEqual(log.splice(0), [['CommandListContext_AddPendingBarrier', context, barrier], ['CommandListContext_FlushPendingBarriers', context], ['CommandListContext_Close', context],
    ['CommandListContext_dtor', context]]);
  const acquired = AcquireFreeCommandList(CommandListType.Compute, 'Mine', 77n);
  assert.ok(acquired instanceof UniquePtr); assert.equal(acquired.GetPtr().type, CommandListType.Compute); assert.equal(acquired.GetPtr().hash, 77n);
  const call = log.splice(0)[0];
  assert.deepEqual([call[0], call[1], call[2], call[4]], ['GetFreeCommandList', acquired, 4, 77n]); assert.ok(call[3] instanceof StringView); assert.equal(call[3].Length(), 4);
  const byDefault = AcquireFreeCommandList(CommandListType.Default); // aDebugName = "", aHash = 0
  assert.deepEqual([log[0][2], log[0][3].Length(), log[0][4]], [1, 0, 0n]); assert.ok(byDefault instanceof UniquePtr); log.length = 0;
  const view = new StringView('given');
  AcquireFreeCommandList(CommandListType.CopySync, view); assert.equal(log.splice(0)[0][3], view);
  const device = {the: 'device data of the renderer'};
  engine.implement(AddressHashes.g_DeviceData, {value: device}, 'g_DeviceData', NOTE);
  assert.equal(GetDeviceData(), device);
  const allocator = new D3D12MA.Allocator(), args = [{}, {}, 4, null, {}, 'IID', {}];
  assert.equal(allocator.CreateResource(...args), 0);
  assert.deepEqual(log.splice(0), [['Allocator_CreateResource', allocator, ...args]]);
});

test('Rendering: render objects count their references; render proxies forward to the renderer', () => {
  const {IRenderObject, TRenderPtr} = S('Rendering/RenderObject.js');
  const {IRenderResource, CRenderMesh, CRenderMorphTargetMesh} = S('Rendering/RenderResource.js');
  const {IRenderProxy, RenderProxyBase, CRenderProxy, CRenderProxy_Mesh, CRenderProxyHandle} = S('Rendering/RenderProxy.js');
  const {Memory: {RenderDataAllocator, RenderResourcesAllocator, RenderProxyAllocator}} = S('Memory/Allocators.js');
  const {Memory} = S('Memory/Utils.js');
  const {$js: {localVaultStats}} = S('Memory/Vault.js');
  const {Vector4} = S('Scripting/Natives/Vector4.js');

  assert.deepEqual([IRenderObject, IRenderResource, CRenderMesh, CRenderMorphTargetMesh, IRenderProxy, RenderProxyBase, CRenderProxy, CRenderProxy_Mesh, CRenderProxyHandle].map(c => L.sizeOf(c)),
    [0x10, 0x10, 0x158, 0x168, 0x98, 0x98, 0xB8, 0x1C0, 0x28]);
  assert.equal(L.sizeOf('TRenderPtr<>'), 8); assert.equal(L.sizeOf('TRenderPtr<CRenderMesh>'), 8);
  assert.deepEqual(['quantizationScale', 'quantizationBias', 'vertexBufferID', 'indexBufferID', 'chunks'].map(f => L.offsetOf(CRenderMesh, f)), [0x10, 0x20, 0x30, 0x34, 0xA0]);
  assert.deepEqual([L.offsetOf(CRenderMorphTargetMesh, 'baseVertexBufferID'), L.offsetOf(IRenderProxy, 'customData'), L.offsetOf(CRenderProxy_Mesh, 'renderMesh'), L.offsetOf(CRenderProxyHandle, 'renderProxy')],
    [0x160, 0x48, 0xD8, 0x10]);

  // the allocator is the one of the class that defines GetAllocator()
  class Thing extends IRenderObject { constructor() { super(); this.destroyed = 0; } destroy() { this.destroyed++; } }
  Thing.AllocatorType = RenderProxyAllocator; // not what IRenderObject::GetAllocator returns
  assert.equal(new IRenderObject().GetAllocator(), RenderDataAllocator.Get()); assert.equal(new Thing().GetAllocator(), RenderDataAllocator.Get());
  const mesh = new CRenderMesh();
  assert.equal(mesh.GetAllocator(), RenderResourcesAllocator.Get()); assert.equal(mesh.m_refCount, 1); assert.ok(mesh.quantizationScale instanceof Vector4); assert.equal(mesh.chunks.Size(), 0);
  assert.throws(() => mesh.GetResourceName(), /GetResourceName is an engine virtual function/);
  assert.ok(new CRenderMorphTargetMesh() instanceof CRenderMesh); assert.equal(IRenderProxy.AllocatorType, RenderProxyAllocator);

  // TRenderPtr: the copy adds a reference, the destructor releases one, the last release destroys and frees
  const live = localVaultStats().liveBytes;
  const thing = Memory.New(RenderDataAllocator, Thing);
  assert.ok(localVaultStats().liveBytes > live); assert.equal(thing.m_refCount, 1);
  const a = new TRenderPtr(thing); // explicit TRenderPtr(T*): adopts the first reference
  assert.equal(thing.m_refCount, 1); assert.equal(a.toBool(), true); assert.equal(a.GetPtr(), thing); assert.equal(a.ptr(), thing); assert.equal(a.deref(), thing);
  const b = a.clone();
  assert.equal(thing.m_refCount, 2); assert.equal(b.GetPtr(), thing);
  const c = TRenderPtr.movedFrom(b); // the move takes the pointer, the count stays
  assert.deepEqual([thing.m_refCount, b.GetPtr(), b.toBool(), c.GetPtr()], [2, null, false, thing]);
  b.destroy(); assert.equal(thing.m_refCount, 2, 'an empty pointer releases nothing');
  const empty = new TRenderPtr(); assert.deepEqual([empty.toBool(), empty.GetPtr()], [false, null]);
  assert.equal(new TRenderPtr(null).GetPtr(), null);
  empty.assign(a); // operator=(const TRenderPtr&): copy and swap
  assert.equal(thing.m_refCount, 3); assert.equal(empty.GetPtr(), thing);
  const other = Memory.New(RenderDataAllocator, Thing);
  const d = new TRenderPtr(other);
  d.assign(a); // the old object loses its only reference
  assert.equal(other.destroyed, 1, 'Destroy(): Memory::Delete(this)'); assert.equal(other.m_refCount, 0); assert.equal(thing.m_refCount, 4);
  const e = new TRenderPtr();
  e.moveAssign(d); // operator=(TRenderPtr&&): swap
  assert.deepEqual([e.GetPtr(), d.GetPtr(), thing.m_refCount], [thing, null, 4]);
  a.Swap(empty); assert.deepEqual([a.GetPtr(), empty.GetPtr()], [thing, thing]);
  for (const p of [a, c, empty, e]) p.destroy();
  assert.equal(thing.m_refCount, 0); assert.equal(thing.destroyed, 1); assert.equal(localVaultStats().liveBytes, live, 'both objects were freed');

  // IRenderProxy: the bodies the SDK defines return constants; the rest forward to the renderer
  const proxy = new CRenderProxy_Mesh();
  assert.ok(proxy instanceof CRenderProxy && proxy instanceof RenderProxyBase && proxy instanceof IRenderProxy);
  assert.deepEqual([proxy.unk08.length, proxy.unk50.length, proxy.unk98.length, proxy.unkB8.length, proxy.unkE0.length, proxy.customData, proxy.renderMesh], [0x40, 0x48, 0x20, 0x20, 0xE0, null, null]);
  assert.deepEqual(['sub_20', 'sub_28', 'sub_30', 'sub_48', 'sub_50', 'sub_A0', 'sub_E8', 'sub_F0'].map(f => proxy[f]()), Array(8).fill(undefined));
  assert.deepEqual(['sub_38', 'sub_40', 'sub_B8', 'sub_C0'].map(f => proxy[f]()), [false, true, false, false]);
  assert.deepEqual(['sub_68', 'sub_70', 'sub_C8', 'sub_D0', 'sub_D8', 'sub_E0'].map(f => proxy[f]()), [0, 0, 0, 0, 0, 0]);
  assert.throws(() => proxy.sub_F8(), /RenderProxyBase::sub_F8 is an engine virtual function \(vtable \+0xF8\)/);
  const forwarded = {sub_00: [], sub_08: [], sub_18: [], sub_58: [], sub_60: [], sub_78: [1], sub_80: [1, 2], sub_88: [1, 2], sub_90: [1], sub_98: [1], sub_A8: [1], sub_B0: [1]};
  for (const [name, args] of Object.entries(forwarded)) needsEngine(() => proxy[name](...args), 'IRenderProxy_' + name);
  const results = {sub_18: 7, sub_58: 0xABCD, sub_60: 0.5, sub_88: true, sub_90: true, sub_A8: 3};
  for (const name of Object.keys(forwarded)) fake('IRenderProxy_' + name, () => results[name]);
  const a1 = {}, a2 = {};
  for (const [name, args] of Object.entries(forwarded)) {
    const given = args.map(n => n === 1 ? a1 : a2);
    const returned = proxy[name](...given);
    // sub_00 is a free function upstream (void (*)(void)); the others receive the proxy first
    assert.deepEqual(log.splice(0), [['IRenderProxy_' + name, ...(name === 'sub_00' ? [] : [proxy]), ...given]], name);
    // void functions return nothing even when the game function does (sub_90 is declared void and calls a bool function)
    assert.equal(returned, ['sub_18', 'sub_58', 'sub_60', 'sub_88', 'sub_A8'].includes(name) ? results[name] : undefined, name);
  }
});
