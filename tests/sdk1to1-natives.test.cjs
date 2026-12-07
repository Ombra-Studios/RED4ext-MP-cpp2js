'use strict';
// 1:1 translation of RED4ext.SDK (sdk/RED4ext/Scripting/Natives): the hand-written natives. Arithmetic types
// (Box, Transform, WorldPosition, GameTime, EntityID, PersistentID, TagList), game systems, the entity stub
// requests, the compiled node setup info (a union of two layouts) and the collision views over raw bytes.
const {test} = require('node:test');
const path = require('node:path');

test("natives with arithmetic: Box, Transform, WorldPosition, GameTime, EntityID, PersistentID, TagList", () => {
  const assert = require('node:assert');
  const repo = path.join(__dirname, '..');
  const R = p => require(path.join(repo, 'sdk/RED4ext', p));
  const f = Math.fround;

  const {Vector3} = R('Scripting/Natives/Vector3.js');
  const {Vector4} = R('Scripting/Natives/Vector4.js');
  const {Quaternion} = R('Scripting/Natives/Quaternion.js');
  const {Box} = R('Scripting/Natives/Box.js');
  const {Transform} = R('Scripting/Natives/Transform.js');
  const {WorldPosition} = R('Scripting/Natives/WorldPosition.js');
  const {GameTime} = R('Scripting/Natives/GameTime.js');
  const {ent: {EntityID}} = R('Scripting/Natives/entEntityID.js');
  const {game: {PersistentID}} = R('Scripting/Natives/gamePersistentID.js');
  const {red: {TagList}, TagList: TagListAlias} = R('Scripting/Natives/redTagList.js');
  const {CName} = R('CName.js');
  const {DynArray} = R('Containers/DynArray.js');
  const L = require(path.join(repo, 'sdk/runtime/layout.js'));

  const t = (name, fn) => fn();

  t('GameTime', () => {
    const g = new GameTime(1, 2, 3, 4);
    assert.strictEqual(g.ToSeconds(), 86400 + 7200 + 180 + 4);
    assert.strictEqual(g.GetDay(), 1); assert.strictEqual(g.GetHour(), 2); assert.strictEqual(g.GetMinute(), 3); assert.strictEqual(g.GetSecond(), 4);
    assert.strictEqual(g.ToString(), '1 02:03:04');
    const h = new GameTime(5, 6, 7);
    assert.strictEqual(h.ToSeconds(), 5 * 3600 + 6 * 60 + 7);
    h.SetDay(2); assert.strictEqual(h.GetDay(), 2); assert.strictEqual(h.GetHour(), 5);
    h.SetHour(23); h.SetMinute(59); h.SetSecond(59);
    assert.strictEqual(h.ToString(), '2 23:59:59');
    const w = new GameTime(0xFFFFFFFF); w.AddSeconds(2); assert.strictEqual(w.ToSeconds(), 1); // uint32_t wraps
    assert.strictEqual(new GameTime().ToSeconds(), 0);
    assert.strictEqual(new GameTime(g).ToSeconds(), g.ToSeconds());
    assert.strictEqual(L.sizeOf(GameTime), 4);
  });

  t('EntityID', () => {
    const a = new EntityID(5n), b = new EntityID(9000001n), z = new EntityID();
    assert.ok(a.IsDefined() && a.IsDynamic() && !a.IsStatic() && !a.IsPersistable() && a.IsTransient());
    assert.ok(b.IsPersistable() && !b.IsTransient() && !b.IsStatic() && b.IsDynamic());
    assert.ok(!z.IsDefined() && !z.toBool() && !z.IsDynamic() && !z.IsStatic() && !z.IsTransient());
    assert.ok(new EntityID(0x1000000n).IsStatic());
    assert.ok(a.lt(b) && b.gt(a) && a.le(a) && a.ge(a) && a.eq(5n) && a.ne(b));
    assert.strictEqual(a.cmp(b), -1); assert.strictEqual(b.cmp(a), 1); assert.strictEqual(a.cmp(a.clone()), 0);
    assert.strictEqual(new EntityID(0x1FFFFFFFFn).toUint32(), 0xFFFFFFFF);
    assert.strictEqual(new EntityID(7).toUint64(), 7n);
  });

  t('PersistentID', () => {
    const e = new PersistentID(new EntityID(42n));
    assert.ok(e.IsEntity() && !e.IsComponent() && e.IsDefined() && e.toBool());
    assert.strictEqual(e.GetHash(), 42n);
    assert.strictEqual(new PersistentID(42n).toUint64(), 42n);
    const c = new PersistentID(new EntityID(42n), new CName(0x1234n));
    assert.ok(c.IsComponent() && !c.IsEntity());
    // reference: magic * (e ^ (magic * ((magic * c) ^ ((magic * c) >> 47)))) mod 2^64
    const M = 0xC6A4A7935BD1E995n, mask = (1n << 64n) - 1n;
    const mc = (M * 0x1234n) & mask;
    const expected = (M * (42n ^ ((M * (mc ^ (mc >> 47n))) & mask))) & mask;
    assert.strictEqual(c.GetHash(), expected);
    assert.strictEqual(c.clone().GetHash(), expected);
    assert.ok(!new PersistentID().IsDefined());
    assert.strictEqual(L.sizeOf(PersistentID), 0x10);
  });

  t('TagList', () => {
    assert.strictEqual(TagList, TagListAlias);
    const l = new TagList();
    assert.ok(l.IsEmpty() && !l.toBool());
    l.Add('A'); l.Add(new CName('B')); l.Add('A');
    assert.strictEqual(l.tags.Size(), 2);
    assert.ok(l.Contains('A') && l.Contains(new CName('B')) && !l.Contains('C'));
    const arr = new (DynArray.of('CName'))();
    arr.PushBack(new CName('B')); arr.PushBack(new CName('C'));
    assert.ok(!l.Contains(arr));
    l.Add(arr);
    assert.strictEqual(l.tags.Size(), 3);
    assert.ok(l.Contains(arr));
    const other = new TagList(); other.Add('A'); other.Add('C');
    assert.ok(l.Contains(other));
    l.Remove(other);
    assert.strictEqual(l.tags.Size(), 1);
    assert.ok(l.Contains('B') && !l.Contains('A'));
    l.Remove('B'); assert.ok(l.IsEmpty());
    l.Add(other); assert.strictEqual(l.tags.Size(), 2);
    l.Clear(); assert.ok(l.IsEmpty());
  });

  t('WorldPosition', () => {
    const p = new WorldPosition(new Vector3(1, -2.5, 0.25));
    assert.strictEqual(p.x.Bits, 131072); assert.strictEqual(p.y.Bits, -327680); assert.strictEqual(p.z.Bits, 32768);
    const v = p.AsVector3();
    assert.strictEqual(v.X, 1); assert.strictEqual(v.Y, -2.5); assert.strictEqual(v.Z, 0.25);
    const v4 = new WorldPosition(new Vector4(3, 4, 5, 9)).AsVector4();
    assert.strictEqual(v4.X, 3); assert.strictEqual(v4.Y, 4); assert.strictEqual(v4.Z, 5); assert.strictEqual(v4.W, 0);
    assert.strictEqual(new WorldPosition().x.Bits, 0);
    const c = p.clone(); c.x.Bits = 7; assert.strictEqual(p.x.Bits, 131072);
    assert.strictEqual(new WorldPosition(new Vector3(1e9, 0, 0)).x.Bits, -2147483648);
    assert.strictEqual(L.sizeOf(WorldPosition), 0xC);
  });

  t('Box', () => {
    const b = new Box(new Vector4(0, 0, 0, 1), new Vector4(1, 2, 3, 1));
    assert.strictEqual(L.sizeOf(Box), 0x20);
    const moved = b.add(new Vector4(1, 1, 1, 0));
    assert.strictEqual(moved.Min.X, 1); assert.strictEqual(moved.Max.Z, 4);
    assert.ok(b.eq(b.clone()) && b.ne(moved));
    const u = b.or(new Box(new Vector4(-1, 0, 0, 1), new Vector4(0.5, 5, 1, 1)));
    assert.strictEqual(u.Min.X, -1); assert.strictEqual(u.Max.Y, 5); assert.strictEqual(u.Max.Z, 3);
    const s = b.mul(2);
    assert.strictEqual(s.Max.X, 2); assert.strictEqual(s.Max.Y, 4); assert.strictEqual(s.Max.Z, 6);
    const id = b.mul(new Quaternion(0, 0, 0, 1));
    assert.ok(Math.abs(id.Max.X - 1) < 1e-6 && Math.abs(id.Max.Y - 2) < 1e-6 && Math.abs(id.Max.Z - 3) < 1e-6);
    const c = b.clone(); c.iadd(new Vector4(1, 0, 0, 0)); assert.strictEqual(b.Min.X, 0); assert.strictEqual(c.Min.X, 1);
  });

  t('Transform', () => {
    assert.strictEqual(L.sizeOf(Transform), 0x20);
    const a = new Transform(new Vector4(1, 2, 3, 0), new Quaternion(0, 0, 0, 1));
    const b = new Transform(new Vector4(10, 0, 0, 0), new Quaternion(0, 0, 0, 1));
    const m = a.mul(b);
    assert.ok(Math.abs(m.position.X - 11) < 1e-6 && Math.abs(m.position.Y - 2) < 1e-6 && Math.abs(m.position.Z - 3) < 1e-6, JSON.stringify(m.position));
    const inv = a.Inverse();
    assert.ok(Math.abs(inv.position.X + 1) < 1e-6 && Math.abs(inv.position.Y + 2) < 1e-6 && Math.abs(inv.position.Z + 3) < 1e-6, JSON.stringify(inv.position));
    // 90 degrees around Z
    const h = f(Math.SQRT1_2);
    const r = new Transform(new Vector4(0, 0, 0, 0), new Quaternion(0, 0, h, h));
    const rr = new Transform(new Vector4(1, 0, 0, 0), new Quaternion(0, 0, 0, 1)).mul(r); // (aOther.orientation * position) + aOther.position
    assert.ok(Math.abs(rr.position.X) < 1e-5 && Math.abs(rr.position.Y - 1) < 1e-5 && Math.abs(rr.position.Z) < 1e-5, JSON.stringify(rr.position));
    const im = r.clone(); const ret = im.imul(r); assert.ok(ret !== im); assert.ok(Math.abs(im.orientation.k - 1) < 1e-5 && Math.abs(im.orientation.r) < 1e-5, JSON.stringify(im.orientation));
  });
});

test("game::IEntityStubSystem: requests, tokens, the default bodies of IGameSystem", () => {
  const assert = require('node:assert');
  const L = require('../sdk/runtime/layout.js');
  const M = require('../sdk/RED4ext/Scripting/Natives/gameIEntityStubSystem.js');
  const {Vector4} = require('../sdk/RED4ext/Scripting/Natives/Vector4.js');
  const {Quaternion} = require('../sdk/RED4ext/Scripting/Natives/Quaternion.js');
  const {UniquePtr} = require('../sdk/RED4ext/Memory/UniquePtr.js');
  const G = require('../sdk/RED4ext/Scripting/Natives/Generated/index.js');
  const {TweakDBID} = require('../sdk/RED4ext/NativeTypes.js');
  const r = new M.EntityStubCreateRequest(77n, new Vector4(1, -2, 0.5, 0), new Quaternion(0, 0, 1, 0), new TweakDBID('Items.Thing'));
  assert.strictEqual(r.entityID.hash, 77n);
  assert.strictEqual(r.transform.Position.x.Bits, 131072);
  assert.strictEqual(r.transform.Position.y.Bits, -262144);
  assert.strictEqual(r.transform.Position.z.Bits, 65536);
  assert.strictEqual(r.transform.Orientation.k, 1);
  assert.strictEqual(r.recordID.value, new TweakDBID('Items.Thing').value);
  const WT = G.get('WorldTransform');
  const wt = new WT(); wt.Position.x.Bits = 5; wt.Orientation.i = 0.5;
  const r2 = new M.EntityStubCreateRequest(new M.EntityStubCreateRequest().entityID, wt, 123n);
  assert.strictEqual(r2.transform.Position.x.Bits, 5); assert.notStrictEqual(r2.transform, wt); assert.notStrictEqual(r2.transform.Position, wt.Position);
  assert.strictEqual(r2.transform.Orientation.i, 0.5); assert.strictEqual(r2.recordID.value, 123n);
  const d = new M.EntityStubCreateRequest(); assert.strictEqual(d.entityID.hash, 0n); assert.strictEqual(d.unk08, null);
  const rr = new M.EntityStubRestoreRequest(5n, 9n); assert.strictEqual(rr.entityID.hash, 5n); assert.strictEqual(rr.recordID.value, 9n);
  const tok = new M.EntityStubToken();
  assert.ok(tok.stub instanceof UniquePtr, 'stub: ' + (tok.stub && tok.stub.constructor.name));
  const stub = new M.EntityStub(); tok.stub.Reset(stub);
  const ex = tok.ExtractStub(); assert.strictEqual(ex.GetPtr(), stub); assert.strictEqual(tok.stub.GetPtr(), null);
  assert.strictEqual(M.EntityStubCallback.InlineSize, 128);
  assert.strictEqual(L.sizeOf('EntityStubCallback'), 136);
  assert.strictEqual(M.EntityStub.AllocatorType.name, 'GMPL_PSAllocator');
  const s = new M.game.IEntityStubSystem();
  assert.throws(() => s.CreateStub(r, null), e => e instanceof L.LayoutError && e.message.includes('game::IEntityStubSystem::CreateStub is an engine virtual function (vtable +0x1B0)'));
  assert.strictEqual(s.OnGameRestored(), true);
  const {game: {SaveLock}} = require('../sdk/RED4ext/Scripting/Natives/gameSaveLock.js');
  const lock = new SaveLock(); lock.reason = 4; lock.description.assign ? null : null;
  assert.strictEqual(s.IsSavingLocked(lock, false), lock); assert.strictEqual(lock.reason, 0);
});

test("world::CompiledNodeInstanceSetupInfo as an object and over bytes", () => {
  const assert = require('node:assert');
  const R = p => require('../sdk/' + p);
  const L = R('runtime/layout.js');
  const B = R('runtime/bytes.js');
  const {world: {NodeFlag, CompiledNodeInstanceSetupInfo: Info, CompiledNodeInstanceSetupInfoBuffer: Buf}} = R('RED4ext/Scripting/Natives/worldCompiledNodeInstanceSetupInfoBuffer.js');
  const lay = L.layoutOf(Info);
  const flat = [];
  (function walk(list) { for (const f of list) { flat.push(f.path + '@' + f.offset.toString(16) + (f.bits != null ? ':' + f.bitOffset + '+' + f.bits : '')); if (f.fields) walk(f.fields); } })(lay.fields);
  const o = new Info();
  o.SetNodeIndex(68, 0x12345); assert.strictEqual(o.GetNodeIndex(68), 0x2345); assert.strictEqual(o.GetNodeIndex(62), 0);
  o.SetNodeIndex(62, 7); assert.strictEqual(o.GetNodeIndex(62), 7); assert.strictEqual(o.GetNodeIndex(68), 0x2345);
  assert.strictEqual(o.GetInnerNodeIndex(62), 0xFFFF); o.SetInnerNodeIndex(62, 5); assert.strictEqual(o.innerNodeIndex, 0); o.SetInnerNodeIndex(68, 5); assert.strictEqual(o.GetInnerNodeIndex(68), 5);
  o.SetFlags(68, 0xFFFFFFFF); assert.strictEqual(o.GetFlags(68), 0x1FFFFF); o.SetFlags(62, 0xFFFFFFFF); assert.strictEqual(o.GetFlags(62), 0xFFFFF);
  o.SetFlags(68, 0); o.SetFlag(68, NodeFlag.Quest); o.SetFlag(68, NodeFlag.Road); assert.ok(o.HasFlag(68, NodeFlag.Quest) && o.HasFlag(68, NodeFlag.Road) && !o.HasFlag(68, NodeFlag.Terrain));
  o.ClearFlag(68, NodeFlag.Quest); assert.ok(!o.HasFlag(68, NodeFlag.Quest)); assert.strictEqual(o.GetFlags(68), NodeFlag.Road);
  o.SetStreamingPriority(68, 0x1FF); assert.strictEqual(o.GetStreamingPriority(68), 0xFF);
  o.SetTimeOfDayVisibilityMask(62, 0x1ABCD); assert.strictEqual(o.GetTimeOfDayVisibilityMask(62), 0xABCD);
  o.SetStreamingDistance(68, 0.1); assert.strictEqual(o.GetStreamingDistance(68), Math.fround(0.1));
  o.SetSecondaryRefPointDistance(62, 2.5); assert.strictEqual(o.GetSecondaryRefPointDistance(62), 2.5);
  o.SetDataGroup(68, 1); assert.strictEqual(o.GetDataGroup(68), 1);
  const c = o.clone(); assert.ok(c.v62 !== o.v62 && c.GetNodeIndex(62) === 7 && c.transform !== o.transform && c.GetFlags(68) === NodeFlag.Road);
  // over bytes the two layouts overlap
  const mem = new Uint8Array(0x90 * 2);
  const v = B.view(Info, B.ptr(mem, Info, 0x90));
  v.SetNodeIndex(68, 0x1234); v.SetFlags(68, 0x155555); v.SetStreamingPriority(68, 0xAB); v.SetTimeOfDayVisibilityMask(68, 0xBEEF);
  const unit = new DataView(mem.buffer).getBigUint64(0x90 + 0x70, true);
  assert.strictEqual(unit, 0x1234n | (0x155555n << 19n) | (0xABn << 40n) | (0xBEEFn << 48n));
  v.SetStreamingDistance(68, 1.5); assert.strictEqual(new DataView(mem.buffer).getFloat32(0x90 + 0x7C, true), 1.5);
  assert.strictEqual(v.GetSecondaryRefPointDistance(62), new DataView(mem.buffer).getFloat32(0x90 + 0x70, true));
  v.SetNodeIndex(62, 0x4321); assert.strictEqual(new DataView(mem.buffer).getBigUint64(0x90 + 0x78, true) & 0xFFFFFn, 0x4321n);
  assert.strictEqual(v.GetStreamingDistance(68), new DataView(mem.buffer).getFloat32(0x90 + 0x7C, true));
  v.SetInnerNodeIndex(68, 0xDEADBEEF); assert.strictEqual(new DataView(mem.buffer).getUint32(0x90 + 0x80, true), 0xDEADBEEF);
  assert.strictEqual(v.GetDataGroup(62), -17); // v62.dataGroup (an int8_t enum) is the low byte of innerNodeIndex: 0xEF
  for (let i = 0; i < 0x90; i++) assert.strictEqual(mem[i], 0, 'wrote before the object at ' + i);
  const b = new Buf(); assert.strictEqual(b.nodeSetups.constructor.name, 'TDataBuffer<world::CompiledNodeInstanceSetupInfo>'); assert.strictEqual(L.sizeOf(Buf), 0x30);
});

test("world::CollisionDataView and the cooked nodes over raw bytes", () => {
  const assert = require('node:assert');
  const R = p => require('../sdk/' + p);
  const L = R('runtime/layout.js');
  const B = R('runtime/bytes.js');
  const {world: {CollisionActor, CollisionShape, CollisionDataView, CollisionNode}} = R('RED4ext/Scripting/Natives/worldCollisionNode.js');
  const {world: {CookedCollisionNode, CookedCollisionInnerNode}} = R('RED4ext/Scripting/Natives/worldCookedCollisionNode.js');
  const {world: {CookedMeshNode, CookedMeshInnerNode}} = R('RED4ext/Scripting/Natives/worldCookedMeshNode.js');
  const {DataBuffer} = R('RED4ext/Buffer.js');
  const {CName} = R('RED4ext/CName.js');

  // compiled data: 2 actors, 1 shape, 1 position, 1 rotation, 1 scale, 2 materials, 1 preset, 3 shape indices, 2 material indices
  const sizes = [2 * 0x30, 1 * 0x20, 12, 16, 12, 16, 8, 12, 2];
  const total = sizes.reduce((a, b) => a + b, 0);
  const bytes = new Uint8Array(total + 8);
  const d = new DataView(bytes.buffer);
  let off = 8; // dataOffset
  const at = sizes.map(s => { const o = off; off += s; return o; });
  d.setUint16(at[0] + 0x30 + 0x22, 7, true);          // actors[1].numShapes
  d.setUint16(at[1] + 0x12, 3, true);                 // shapes[0].numMaterials
  d.setFloat32(at[2] + 4, 2.5, true);                 // shapePositions[0].Y
  d.setFloat32(at[3] + 12, 1, true);                  // shapeRotations[0].r
  d.setFloat32(at[4], 9, true);                       // scales[0].X
  d.setBigUint64(at[5] + 8, 0xABCDEFn, true);         // materials[1].hash
  d.setBigUint64(at[6], 0x1234n, true);               // presets[0].hash
  d.setUint32(at[7] + 8, 0xDEADBEEF, true);           // shapeIndices[2]
  bytes[at[8] + 1] = 0x7F;                            // materialIndices[1]

  const buf = new DataBuffer();
  buf.buffer.data = bytes; buf.buffer.size = bytes.length;
  const view = new CollisionDataView(buf, 8, 2, 1, 1, 1, 1, 2, 1, 3, 2);
  assert.strictEqual(view.actors.Size(), 2); assert.strictEqual(view.actors.At(1).numShapes, 7);
  assert.ok(view.actors.At(1) instanceof CollisionActor);
  assert.strictEqual(view.shapes.Size(), 1); assert.strictEqual(view.shapes.At(0).numMaterials, 3);
  assert.strictEqual(view.shapePositions.get(0).Y, 2.5);
  assert.strictEqual(view.shapeRotations.get(0).r, 1);
  assert.strictEqual(view.scales.get(0).X, 9);
  assert.strictEqual(view.materials.Size(), 2); assert.strictEqual(view.materials.get(1).hash, 0xABCDEFn);
  assert.ok(view.materials.get(1) instanceof CName);
  assert.strictEqual(view.presets.get(0).hash, 0x1234n);
  assert.strictEqual(view.shapeIndices.Size(), 3); assert.strictEqual(view.shapeIndices.get(2), 0xDEADBEEF);
  assert.strictEqual(view.materialIndices.Size(), 2); assert.strictEqual(view.materialIndices.Back(), 0x7F);
  assert.throws(() => view.actors.At(2), RangeError);
  // writes go to the buffer
  view.actors.At(0).shapeStartIndex = 0x4242; assert.strictEqual(d.getUint16(at[0] + 0x20, true), 0x4242);
  view.shapeIndices.set(0, 5); assert.strictEqual(d.getUint32(at[7], true), 5);
  // iteration through iterators and the JS iterator
  let n = 0; for (let it = view.shapeIndices.Begin(); it.ne(view.shapeIndices.End()); it.inc()) n += it.value >>> 0 ? 1 : 0;
  assert.strictEqual(n, 2);
  assert.deepStrictEqual([...view.materialIndices], [0, 0x7F]);
  const it = view.actors.Begin(); it.iadd(1); assert.strictEqual(it.value.numShapes, 7); it.isub(1); assert.ok(it.eq(view.actors.Begin())); assert.strictEqual(view.actors.End().cmp(view.actors.Begin()), 1);
  // an empty buffer: spans exist, elements cannot be read
  const empty = new CollisionDataView(new DataBuffer(), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  assert.strictEqual(empty.actors.Size(), 0); assert.ok(empty.materialIndices.IsEmpty());
  assert.throws(() => new CollisionDataView(new DataBuffer(), 0, 1, 0, 0, 0, 0, 0, 0, 0, 0).actors.get(0).numShapes, RangeError);

  // world::CollisionNode
  const node = new CollisionNode();
  node.compiledData.buffer.data = bytes.subarray(8); node.numActors = 2; node.numShapeInfos = 1; node.numShapePositions = 1; node.numShapeRotations = 1; node.numScales = 1;
  node.numMaterials = 2; node.numPresets = 1; node.numShapeIndices = 3; node.numMaterialIndices = 2;
  const nv = node.GetCollisionDataView();
  assert.strictEqual(nv.actors.At(1).numShapes, 7); assert.strictEqual(nv.materialIndices.Back(), 0x7F);

  // cooked collision node: inner nodes over cookedData
  const cooked = new CookedCollisionNode();
  assert.strictEqual(L.sizeOf(CookedCollisionInnerNode), 0x30);
  cooked.cookedData.Resize(0x30 * 2); cooked.cookedElementSize = 0x30;
  const cd = cooked.cookedData.Data(); assert.ok(cd instanceof Uint8Array, 'Data() is ' + (cd && cd.constructor.name));
  const cdv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  cdv.setUint32(0x30 + 0x18, 8, true); // inner[1].dataOffset
  [2, 1, 1, 1, 1, 2, 1, 3, 2].forEach((v, k) => cdv.setUint16(0x30 + 0x1C + 2 * k, v, true));
  const inner = cooked.GetInnerNodes();
  assert.strictEqual(inner.Size(), 2); assert.strictEqual(inner.At(1).dataOffset, 8); assert.strictEqual(inner.At(1).numMaterials, 2);
  cooked.compiledData.buffer.data = bytes;
  const cv = cooked.GetCollisionDataView(1);
  assert.strictEqual(cv.actors.At(1).numShapes, 7); assert.strictEqual(cv.shapeIndices.get(2), 0xDEADBEEF);

  // cooked mesh node: packed inner node (0x21 bytes)
  assert.strictEqual(L.sizeOf(CookedMeshInnerNode), 0x21);
  const mesh = new CookedMeshNode();
  mesh.cookedData.Resize(0x21 * 3); mesh.cookedElementSize = 0x21;
  const mv = mesh.GetInnerNodes(); assert.strictEqual(mv.Size(), 3);
  mv.At(2).forceAutoHideDistance = 12.5; mv.At(2).removeFromRainMap = true;
  const md = mesh.cookedData.Data();
  assert.strictEqual(new DataView(md.buffer, md.byteOffset).getFloat32(0x21 * 2 + 0x10, true), 12.5); assert.strictEqual(md[0x21 * 2 + 0x20], 1);
});
