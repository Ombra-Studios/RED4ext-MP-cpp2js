'use strict';
// The hand-written natives that tests/sdk1to1-natives.test.cjs does not reach, and a pass over every class of the
// hand-written headers: Vector2, EngineTime, the systems and listeners with default bodies, the interfaces the
// game implements, the animation and session structs, and the cooked world nodes over raw bytes.
const test = require('node:test');
const assert = require('node:assert/strict');

const S = p => require('../sdk/RED4ext/' + p);
const N = p => S('Scripting/Natives/' + p + '.js');
const L = require('../sdk/runtime/layout.js');
const f = Math.fround;

test('every class of the hand-written headers constructs without arguments, except the ones that cannot', () => {
  const HEADERS = require('../sdk/RED4ext/headers.js');
  const seen = new Set();
  const failed = {};
  let constructed = 0;
  (function visitAll() {
    const visit = (exported, scope, depth) => {
      if (!exported || typeof exported !== 'object' || depth > 5) return;
      for (const key of Object.keys(exported)) {
        if (key[0] === '$') continue;
        const v = exported[key];
        if (v && typeof v === 'object' && !Object.isFrozen(v) && Object.getPrototypeOf(v) === Object.prototype) { visit(v, scope + key + '::', depth + 1); continue; }
        if (typeof v !== 'function' || !v.prototype || seen.has(v) || !/^class\b/.test(Function.prototype.toString.call(v))) continue;
        seen.add(v);
        try { new v(); constructed++; } catch (e) { failed[scope + key] = e.name + ': ' + String(e.message).split('\n')[0]; }
      }
    };
    for (const header of Object.keys(HEADERS)) visit(HEADERS[header].load(), '', 0);
  })();
  const expected = {
    // their constructor calls the game
    DeferredDataBufferToken: /^RelocationError: Failed to find the address/, JobHandle: /^RelocationError/, JobQueue: /^RelocationError/,
    ObjectPackageExtractorParams: /^RelocationError/, ObjectPackageExtractor: /^RelocationError/, ResourceToken: /^RelocationError/, ScriptGameInstance: /^RelocationError/,
    CBaseStack: /^RelocationError/, CStack: /^RelocationError/, CScriptStack: /^RelocationError/, CStackFrame: /^RelocationError/,
    // a relocation needs an offset or a hash, and the image of the game
    UniversalRelocPtr: /^RelocationError/, UniversalRelocVtbl: /^RelocationError/,
    RelocFunc: /^RelocationError: RelocBase::GetImageBase/, RelocPtr: /^RelocationError: RelocBase::GetImageBase/, RelocVtbl: /^RelocationError: RelocBase::GetImageBase/,
    // class templates: only an instantiation can be constructed
    'GpuApi::ResourceContainer': /is a class template: construct ResourceContainer\.of\(/, TTypedClass: /is a class template: construct TTypedClass\.of\(T\)/,
    BufferView: /is a class template: construct BufferView\.of\(T\)/,
    // no default constructor upstream
    JobGroup: /its constructors are deleted upstream/, JobClosure: /requires Detail::IsAnyRegularJobHandler/, ParallelJobClosure: /requires Detail::IsAnyParallelJobHandler/,
    'GameReflection::EnumFileDescriptor': /^TypeError/, 'GameReflection::BitfieldFileDescriptor': /^TypeError/, CProperty: /^TypeError/, 'world::CollisionDataView': /^TypeError/,
  };
  assert.deepEqual(Object.keys(failed).sort(), Object.keys(expected).sort());
  for (const [name, reason] of Object.entries(expected)) assert.match(failed[name], reason, name);
  assert.ok(seen.size > 1600, seen.size + ' classes'); assert.equal(constructed, seen.size - Object.keys(expected).length);
});

test('Vector2 and EngineTime', () => {
  const {Vector2} = N('Vector2');
  const {EngineTime} = N('EngineTime');
  assert.deepEqual([Vector2.NAME, Vector2.ALIAS, L.sizeOf(Vector2), L.offsetOf(Vector2, 'Y')], ['Vector2', 'Vector2', 8, 4]);
  assert.deepEqual({...new Vector2()}, {X: 0, Y: 0});
  const a = new Vector2(1.1, -2.5), b = new Vector2(3, 0.25);
  assert.deepEqual([a.X, a.Y], [f(1.1), -2.5], 'float members');
  const c = a.clone(); assert.notEqual(c, a); assert.ok(c.eq(a)); assert.ok(!c.ne(a));
  assert.equal(c.assign(b), c); assert.ok(c.eq(b)); assert.ok(c.ne(a)); assert.equal(c.assign(c), c);
  assert.deepEqual({...a.add(b)}, {X: f(f(1.1) + 3), Y: -2.25});
  assert.deepEqual({...a.sub(b)}, {X: f(f(1.1) - 3), Y: -2.75});
  assert.deepEqual({...a.neg()}, {X: -f(1.1), Y: 2.5});
  assert.deepEqual({...a.mul(2)}, {X: f(f(1.1) * 2), Y: -5}); assert.deepEqual({...a.mul(0.1)}, {X: f(f(1.1) * f(0.1)), Y: f(-2.5 * f(0.1))}, 'the scalar is a float');
  assert.deepEqual({...a.mul(b)}, {X: f(f(1.1) * 3), Y: -0.625}, 'component-wise');
  assert.ok(a.add(b) instanceof Vector2); assert.deepEqual({...a}, {X: f(1.1), Y: -2.5}, 'the operators return new values');
  assert.equal(new Vector2(3, 4).Magnitude(), 5); assert.equal(new Vector2(1, 1).Magnitude(), f(Math.sqrt(2)));
  assert.equal(new Vector2(3, 4).Dot(new Vector2(-2, 0.5)), -4); assert.equal(new Vector2(3, 4).Cross(new Vector2(-2, 0.5)), 9.5);
  const n = new Vector2(3, 4); n.Normalize();
  assert.deepEqual([n.X, n.Y], [f(3 * f(1 / 5)), f(4 * f(1 / 5))], 'multiplied by the inverted magnitude, in single precision');
  const zero = new Vector2(); zero.Normalize(); assert.deepEqual({...zero}, {X: 0, Y: 0}, 'no division by zero');
  // float comparisons: NaN is not equal to itself, -0 equals 0
  assert.ok(new Vector2(NaN, 0).ne(new Vector2(NaN, 0))); assert.ok(new Vector2(-0, 0).eq(new Vector2(0, -0)));

  assert.deepEqual([EngineTime.NAME, EngineTime.ALIAS, L.sizeOf(EngineTime)], ['EngineTime', 'EngineTime', 8]);
  assert.equal(new EngineTime().ticks, 0n);
});

test('systems and listeners: the default bodies of the SDK, and the interfaces the game implements', () => {
  const {IScriptable} = S('Scripting/IScriptable.js');
  const {IUpdatableSystem} = N('IUpdatableSystem');
  const {game: {PersistentState}} = N('gamePersistentState');
  const listener = N('gameIAttachmentSlotsListener');
  const {game: {IAttachmentSlotsListener}} = listener;
  const {ink: {WidgetReference}} = N('inkWidgetReference');
  const population = N('gameIPopulationSystem');
  const {game: {IEntitySpawnerEventsBroadcaster, EntitySpawnerCallback}} = N('gameIEntitySpawnerEventsBroadcaster');
  const {Callback} = S('Callback.js');
  const {WeakHandle} = S('Handle.js');
  const {game: {IGameSystem}} = N('gameIGameSystem');

  // IUpdatableSystem::OnRegisterUpdates does nothing by default
  const system = new IUpdatableSystem();
  assert.ok(system instanceof IScriptable); assert.deepEqual([IUpdatableSystem.NAME, IUpdatableSystem.ALIAS, L.sizeOf(IUpdatableSystem)], ['IUpdatableSystem', 'IUpdatableSystem', 0x40]);
  assert.equal(system.OnRegisterUpdates({}), undefined);
  // game::PersistentState: four empty virtuals after the IScriptable ones
  const state = new PersistentState();
  assert.ok(state instanceof IScriptable); assert.deepEqual([PersistentState.NAME, PersistentState.ALIAS, L.sizeOf(PersistentState), state.unk40.length], ['gamePersistentState', 'PersistentState', 0x68, 0x28]);
  assert.deepEqual([state.OnInitialize(), state.sub_118(), state.sub_120({}), state.sub_128({})], [undefined, undefined, undefined, undefined]);
  // game::IAttachmentSlotsListener: thirteen notifications, all empty until a listener overrides them
  const notifications = ['OnItemEquippingStarted', 'OnItemEquippingCanceled', 'OnItemEquipped', 'OnItemEquippedComplete', 'OnItemEquippedVisual', 'OnItemUnequippingStarted',
    'OnItemUnequippingCanceled', 'OnItemUnequipped', 'OnItemUnequippedComplete', 'OnAttachmentPreRefreshed', 'OnAttachmentRefreshed', 'OnChangeAppearanceComplete', 'OnChangeAppearanceCanceled'];
  assert.deepEqual(Object.getOwnPropertyNames(IAttachmentSlotsListener.prototype).filter(n => n !== 'constructor'), notifications, 'in the order of the vtable');
  const plain = new IAttachmentSlotsListener();
  for (const name of notifications) { assert.equal(plain[name]({}, {}), undefined, name); assert.equal(plain[name].engineVirtual, undefined, name + ' has a body'); }
  assert.deepEqual([IAttachmentSlotsListener.NAME, IAttachmentSlotsListener.ALIAS, L.sizeOf(IAttachmentSlotsListener)], ['gameIAttachmentSlotsListener', 'AttachmentSlotsListener', 0x40]);
  assert.equal(listener.gameIAttachmentSlotsListener, IAttachmentSlotsListener); assert.equal(listener.AttachmentSlotsListener, IAttachmentSlotsListener);
  const equipped = [];
  class Mine extends IAttachmentSlotsListener { OnItemEquipped(aItemID, aSlotID) { equipped.push([aItemID, aSlotID]); } }
  const mine = new Mine(), item = {}, slot = {};
  mine.OnItemEquipped(item, slot); mine.OnItemUnequipped(item, slot);
  assert.deepEqual(equipped, [[item, slot]]);

  // ink::WidgetReference: both virtuals have an empty body upstream
  const reference = new WidgetReference();
  assert.deepEqual([WidgetReference.NAME, WidgetReference.ALIAS, L.sizeOf(WidgetReference), L.offsetOf(WidgetReference, 'widget')], ['inkWidgetReference', 'inkWidgetRef', 0x18, 0x8]);
  assert.ok(reference.widget instanceof WeakHandle); assert.equal(reference.GetNativeType(), undefined); assert.equal(reference.GetType(), undefined);

  // game::IPopulationSystem: an interface of the game, 46 pure virtuals after game::IGameSystem
  const {PopulationEntityPriority, PopulationEntityRegisterRequest, game: {IPopulationSystem}} = population;
  assert.equal(population.IPopulationSystem, IPopulationSystem);
  assert.deepEqual({...PopulationEntityPriority}, {Quest: 0, Community: 1, Crowd: 2});
  assert.deepEqual([L.sizeOf(PopulationEntityRegisterRequest), ...['entityID', 'appearanceName', 'priority', 'alwaysSpawned', 'spawnInView', 'prefetchAppearance', 'unk18', 'unk20'].map(m => L.offsetOf(PopulationEntityRegisterRequest, m))],
    [0x28, 0, 0x8, 0x10, 0x12, 0x13, 0x14, 0x18, 0x20]);
  const request = new PopulationEntityRegisterRequest();
  assert.deepEqual([request.entityID.hash, request.appearanceName.hash, request.priority, request.alwaysSpawned, request.unk18], [0n, 0n, 0, false, null]);
  const populationSystem = new IPopulationSystem();
  assert.ok(populationSystem instanceof IGameSystem); assert.deepEqual([IPopulationSystem.NAME, L.sizeOf(IPopulationSystem)], ['gameIPopulationSystem', 0x48]);
  for (const [name, offset] of [['FindEntity', '1A8'], ['IsSpawning', '1C8'], ['RegisterEntity', '1E8'], ['RemoveEntity', '1F0'], ['sub_1B0', '1B0'], ['sub_310', '310']]) {
    assert.throws(() => populationSystem[name](), new RegExp('game::IPopulationSystem::' + name + ' is an engine virtual function \\(vtable \\+0x' + offset + '\\)'));
  }
  // game::IEntitySpawnerEventsBroadcaster: the callback type holds 32 bytes of closure
  assert.equal(EntitySpawnerCallback, Callback.of(32)); assert.equal(L.sizeOf(EntitySpawnerCallback), 0x28);
  const broadcaster = new IEntitySpawnerEventsBroadcaster();
  assert.deepEqual([IEntitySpawnerEventsBroadcaster.NAME, IEntitySpawnerEventsBroadcaster.ALIAS, L.sizeOf(IEntitySpawnerEventsBroadcaster)],
    ['gameIEntitySpawnerEventsBroadcaster', 'IEntitySpawnerEventsBroadcaster', 0x48]);
  assert.throws(() => broadcaster.RegisterListener(new EntitySpawnerCallback(() => {}), 'mine'), /RegisterListener is an engine virtual function \(vtable \+0x1A8\)/);
  assert.throws(() => broadcaster.UnregisterListener(1), /UnregisterListener is an engine virtual function \(vtable \+0x1B0\)/);
});

test('animation and session structs: layouts, nested types and the values their constructors set', () => {
  const {anim} = N('animKeyFrames');
  const {anim: {MetaRig, MetaRigReference, MetaRigInfo}} = N('animMetaRig');
  const {ent: {IKTargetController, LookAtController, AnimationControllerComponent}} = N('entAnimationControllerComponent');
  const session = N('gameGameSessionDesc');
  const {game: {MainQuestData, GameSessionDesc}} = session;
  const {world: {AnimatedEntitiesBucket, RagdollEntitiesBucket, AnimationSystem}} = N('worldAnimationSystem');
  const {CString} = S('CString.js');

  // key frames: bit-fields of one uint16_t, and packed floats after them
  assert.deepEqual({...anim.KeyFrameChannel}, {Translation: 0, Rotation: 1, Scale: 2});
  assert.deepEqual(['KeyFrameHeader', 'KeyFrameCompressed', 'KeyFrameRaw', 'KeyFrameConst', 'TrackKey', 'TrackKeyConst'].map(n => L.sizeOf(anim[n])), [0x4, 0xA, 0x10, 0x10, 0x8, 0x8]);
  assert.deepEqual(L.layoutOf(anim.KeyFrameHeader).fields.map(m => [m.name, m.offset, m.bits || null, m.bits ? m.bitOffset : null]),
    [['timeNormalized', 0, null, null], ['boneIndex', 2, 13, 0], ['channel', 2, 2, 13], ['rotationWSign', 2, 1, 15]]);
  assert.deepEqual(['x', 'y', 'z'].map(m => L.offsetOf(anim.KeyFrameCompressed, m)), [4, 6, 8]);
  assert.deepEqual(['x', 'y', 'z'].map(m => L.offsetOf(anim.KeyFrameRaw, m)), [4, 8, 12]);
  assert.deepEqual(['x', 'y', 'z'].map(m => L.offsetOf(anim.KeyFrameConst, m)), [4, 8, 12]);
  assert.deepEqual([L.offsetOf(anim.TrackKey, 'value'), L.offsetOf(anim.TrackKeyConst, 'value')], [4, 4]);
  const raw = new anim.KeyFrameRaw();
  assert.ok(raw instanceof anim.KeyFrameHeader); assert.deepEqual({...raw}, {timeNormalized: 0, boneIndex: 0, channel: 0, rotationWSign: 0, x: 0, y: 0, z: 0});

  assert.deepEqual([MetaRig, MetaRigReference, MetaRigInfo].map(c => L.sizeOf(c)), [0x78, 0x18, 0x18]);
  assert.deepEqual(['boneTransforms', 'parentIndeces', 'boneNames', 'unk30', 'referenceTracks', 'trackNames', 'hash', 'unk68'].map(m => L.offsetOf(MetaRig, m)), [0, 0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x68]);
  const rig = new MetaRig();
  assert.deepEqual([rig.boneTransforms.Size(), rig.parentIndeces.Size(), rig.boneNames.Size(), rig.hash], [0, 0, 0, 0n]);
  rig.parentIndeces.PushBack(-1); assert.equal(rig.parentIndeces.get(0), -1, 'DynArray<int16_t>');
  assert.deepEqual({...new MetaRigReference()}, {metaRigID: 0, unk04: 0, metaRig: null, unk10: false, unk11: false});
  assert.equal(new MetaRigInfo().metaRigReferences.Size(), 0);

  // ent::AnimationControllerComponent and the controllers nested in it
  assert.deepEqual([IKTargetController.IKTargetData, IKTargetController, LookAtController.LookAtData, LookAtController.AdditionalLookAtData, LookAtController, AnimationControllerComponent].map(c => L.sizeOf(c)),
    [0x30, 0x30, 0x28, 0x18, 0x88, 0x1F0]);
  assert.deepEqual(['actionAnimDatabaseRef', 'animDatabaseCollection', 'lookAtController', 'ikTargetController', 'unk1D8', 'controlBinding'].map(m => L.offsetOf(AnimationControllerComponent, m)),
    [0xF8, 0x110, 0x120, 0x1A8, 0x1D8, 0x1E0]);
  assert.deepEqual(['animationControllerComponent', 'usingTPPCamera', 'lookAtData', 'additionalLookAtData', 'lookAtParams'].map(m => L.offsetOf(LookAtController, m)), [0, 0x18, 0x20, 0x30, 0x40]);
  assert.deepEqual([AnimationControllerComponent.NAME, AnimationControllerComponent.ALIAS], ['entAnimationControllerComponent', 'AnimationControllerComponent']);
  const component = new AnimationControllerComponent();
  assert.ok(component.lookAtController instanceof LookAtController && component.ikTargetController instanceof IKTargetController);
  assert.deepEqual([component.lookAtController.lookAtData.Size(), component.ikTargetController.targetData.Size(), component.unk1D8, component.unk90.length], [0, 0, false, 0x68]);

  // game::GameSessionDesc(): the values the constructor of the game sets
  assert.deepEqual([L.sizeOf(MainQuestData), L.offsetOf(MainQuestData, 'questPathValid'), L.offsetOf(MainQuestData, 'additionalContentId'), L.sizeOf(GameSessionDesc)], [0x18, 0x8, 0x10, 0x1D0]);
  assert.deepEqual(['saveName', 'playerSpawnParams', 'mainQuests', 'questsFromMainGameDefinitions', 'characterCustomizationState', 'saveMetadataRelativePath'].map(m => L.offsetOf(GameSessionDesc, m)),
    [0x70, 0xE0, 0x160, 0x170, 0x198, 0x1B0]);
  const desc = new GameSessionDesc();
  assert.deepEqual([desc.unk38, desc.unk3C, desc.unk40, desc.unk44, desc.unk48, desc.unk50, desc.unk68], [true, 0, 7, 257, false, 0n, -1]);
  assert.equal(desc.playerSpawnParams.spawnPoint.orientation.r, 1); assert.deepEqual([desc.playerSpawnParams.spawnPoint.orientation.i, desc.playerSpawnParams.spawnPoint.orientation.j], [0, 0]);
  assert.ok(desc.saveName instanceof CString); assert.equal(desc.saveName.c_str(), ''); assert.equal(desc.mainQuests.Size(), 0); assert.equal(desc.unk1A8, false);
  assert.deepEqual([GameSessionDesc.NAME, GameSessionDesc.ALIAS], ['gameGameSessionDesc', 'gameGameSessionDesc']); assert.equal(session.gameGameSessionDesc, GameSessionDesc);
  const quest = new MainQuestData(); quest.questPathValid = true;
  desc.mainQuests.PushBack(quest);
  const copy = desc.clone();
  assert.notEqual(copy.mainQuests, desc.mainQuests); assert.equal(copy.mainQuests.Size(), 1); assert.notEqual(copy.mainQuests.get(0), desc.mainQuests.get(0));
  assert.equal(copy.mainQuests.get(0).questPathValid, true); assert.notEqual(copy.saveName, desc.saveName); assert.equal(copy.unk44, 257);

  // world::AnimationSystem: three buckets of 2048 entries; the asserted sizes hold with the computed offsets
  assert.deepEqual([AnimatedEntitiesBucket.MaxEntries, L.sizeOf(AnimatedEntitiesBucket), L.sizeOf(RagdollEntitiesBucket), L.sizeOf(AnimationSystem)], [2048, 0x2E170, 0x8010, 0xB2B90]);
  assert.deepEqual(['entityIDs', 'animatedObjects', 'animationBounds', 'animatedComponents', 'entities', 'componentBindings'].map(m => L.offsetOf(AnimatedEntitiesBucket, m)), [0, 0x30, 0x4040, 0x14050, 0x18058, 0x20060]);
  assert.deepEqual(['rigs', 'ragdollComponents'].map(m => L.offsetOf(RagdollEntitiesBucket, m)), [0, 0x4008]);
  assert.deepEqual(['entitityBuckets', 'animatedComponents', 'ragdollEntities', 'globalTimeMS', 'renderingSystem', 'metaRigInfo', 'scriptInterface'].map(m => L.offsetOf(AnimationSystem, m)),
    [0x50, 0x8A5A0, 0xA2948, 0xAAA00, 0xB2AE8, 0xB2AF0, 0xB2B08]);
  const animation = new AnimationSystem();
  assert.equal(animation.entitityBuckets.length, 3); assert.ok(animation.entitityBuckets[2] instanceof AnimatedEntitiesBucket); assert.notEqual(animation.entitityBuckets[0], animation.entitityBuckets[1]);
  assert.equal(animation.entitityBuckets[0].animatedObjects.MaxSize(), 2048); assert.equal(animation.entitityBuckets[0].animatedObjects.Size(), 0);
  assert.ok(animation.ragdollEntities instanceof RagdollEntitiesBucket); assert.equal(animation.ragdollEntities.rigs.MaxSize(), 2048);
});

test('cooked world nodes: GetInnerNodes() views cookedData in steps of cookedElementSize', () => {
  const cases = [['worldCookedAcousticSectorNode', 'CookedAcousticSectorNode', 'CookedAcousticSectorInnerNode', 0x15, 0x60],
    ['worldCookedBendedMeshNode', 'CookedBendedMeshNode', 'CookedBendedMeshInnerNode', 0x1E, 0x78],
    ['worldCookedCableMeshNode', 'CookedCableMeshNode', 'CookedCableMeshInnerNode', 0x2E, 0x78],
    ['worldCookedFoliageDestructionNode', 'CookedFoliageDestructionNode', 'CookedFoliageDestructionInnerNode', 0x50, 0x98],
    ['worldCookedGenericProxyMeshNode', 'CookedGenericProxyMeshNode', 'CookedGenericProxyMeshInnerNode', 0x29, 0x58],
    ['worldCookedStaticDecalNode', 'CookedStaticDecalNode', 'CookedStaticDecalInnerNode', 0x24, 0x68]];
  const scalars = {uint8_t: [1, 'Uint8', 0xA5], uint16_t: [2, 'Uint16', 0xBEEF], uint32_t: [4, 'Uint32', 0xDEADBEEF], float: [4, 'Float32', 1.5], uint64_t: [8, 'BigUint64', 0x1122334455667788n]};
  const fieldsOf = cls => { const out = []; (function walk(l) { l.bases.forEach(b => b && walk(b)); for (const m of l.fields) if (m.name && scalars[m.type]) out.push(m); })(L.layoutOf(cls)); return out; };
  for (const [file, nodeName, innerName, innerSize, nodeSize] of cases) {
    const exported = N(file);
    const Node = exported.world[nodeName], Inner = exported.world[innerName];
    assert.equal(L.sizeOf(Inner), innerSize, innerName); assert.equal(L.sizeOf(Node), nodeSize, nodeName);
    assert.equal(Node.NAME, file); assert.equal(exported[file], Node, 'the `using` name of the header'); assert.equal(exported[file.replace(/Node$/, 'InnerNode')], Inner);
    assert.deepEqual([L.offsetOf(Node, 'cookedData'), L.offsetOf(Node, 'cookedElementSize')], [0x40, 0x50], nodeName);
    const members = fieldsOf(Inner);
    assert.ok(members.length >= 2, innerName + ' has scalar members to read');
    const stride = innerSize + 3; // the cooked data may hold more per element than the struct declares
    const node = new Node();
    node.cookedData.Resize(stride * 3); node.cookedElementSize = stride;
    const bytes = node.cookedData.Data();
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const view = node.GetInnerNodes();
    assert.equal(view.Size(), 3, nodeName + ': uint32_t Size()');
    assert.ok(view.At(0) instanceof Inner, innerName);
    for (const m of members) {
      const [, kind, value] = scalars[m.type];
      // a value written into the bytes of element 2 is what the member of element 2 reads
      data['set' + kind](stride * 2 + m.offset, value, true);
      assert.equal(view.At(2)[m.name], value, innerName + '::' + m.name + ' reads its bytes');
      assert.equal(view.At(1)[m.name], kind === 'BigUint64' ? 0n : 0, innerName + '::' + m.name + ' of another element');
      // and a member written through the view lands in the bytes of its element
      view.At(1)[m.name] = value;
      assert.equal(data['get' + kind](stride + m.offset, true), value, innerName + '::' + m.name + ' writes its bytes');
      view.At(1)[m.name] = kind === 'BigUint64' ? 0n : 0;
    }
    // cookedElementSize 0: the elements lie sizeof(T) apart
    node.cookedData.Resize(innerSize * 2); node.cookedElementSize = 0;
    assert.equal(node.GetInnerNodes().Size(), 2, nodeName + ' with the default element size');
  }
  // world::InstancedMeshNode has no view of its own: its instances are a DynArray
  const instanced = N('worldInstancedMeshNode');
  const {world: {InstancedMeshInnerNode, InstancedMeshNodeTranformRange, InstancedMeshNode}} = instanced;
  assert.deepEqual([InstancedMeshInnerNode, InstancedMeshNodeTranformRange, InstancedMeshNode].map(c => L.sizeOf(c)), [0x40, 0x4, 0x98]);
  assert.deepEqual(['cookedWorldTransformsBuffer', 'unk60', 'cookedInstances', 'transformRanges', 'version'].map(m => L.offsetOf(InstancedMeshNode, m)), [0x38, 0x60, 0x70, 0x80, 0x90]);
  assert.deepEqual(['groupWorldBoundingBox', 'mesh', 'meshAppearance', 'forceAutoHideDistance', 'lodLevelScales', 'castShadows', 'renderSceneLayerMask', 'occluderType', 'removeFromRainMap'].map(m => L.offsetOf(InstancedMeshInnerNode, m)),
    [0, 0x20, 0x28, 0x30, 0x34, 0x38, 0x3A, 0x3B, 0x3D]);
  const node = new InstancedMeshNode();
  node.cookedInstances.EmplaceBack(); node.transformRanges.EmplaceBack();
  assert.ok(node.cookedInstances.get(0) instanceof InstancedMeshInnerNode); assert.deepEqual({...node.transformRanges.get(0)}, {transformStartIndex: 0, numTransforms: 0});
  assert.equal(instanced.worldInstancedMeshNode, InstancedMeshNode); assert.equal(instanced.worldInstancedMeshInnerNode, InstancedMeshInnerNode);
  assert.equal(instanced.worldInstancedMeshNodeTranformRange, InstancedMeshNodeTranformRange);
});
