'use strict';
// 1:1 translation of RED4ext.SDK include/RED4ext/Dump/Reflection.hpp (sdk/RED4ext/Dump/Reflection.js) and the
// std helpers it uses (sdk/runtime/stl.js).
//
// GameReflection::Dump() is driven here by an RTTI system made of the translated CClass / CEnum / CBitfield and
// of small rtti::IType subclasses. Four expected files are the text of real headers of RED4ext.SDK (MIT, see
// docs/UPSTREAM-RED4ext-LICENSE.txt): world/StreamingDataGroup.hpp, game/PlayerSpawnParams.hpp,
// anim/MuteAnimEvents.hpp and ent/EntityID.hpp under include/RED4ext/Scripting/Natives/Generated. The dump must
// reproduce them character for character.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const S = p => require('../sdk/RED4ext/' + p);
const engine = require('../sdk/runtime/engine.js');
const {StdSet, StdMap, OStream, ios, hex, uppercase, endl, setw, setfill} = require('../sdk/runtime/stl.js');
const {Ref} = require('../sdk/runtime/ref.js');

const {GameReflection: G, $js} = S('Dump/Reflection.js');
const {CClass, CEnum, CBitfield} = S('RTTITypes.js');
const {CRTTISystem} = S('RTTISystem.js');
const {rtti: {IType}} = S('RTTI/IType.js');
const {rtti: {ERTTIType}} = S('RTTI/ERTTIType.js');
const {CName} = S('CName.js');
const {CNamePool} = S('CNamePool.js');
const {CProperty} = S('Scripting/CProperty.js');
const {HashMap} = S('HashMap.js');
const {Memory: {DefaultAllocator}} = S('Memory/Allocators.js');
const {Detail: {AddressHashes}} = S('Detail/AddressHashes.js');
const {RelocationError} = S('Relocation.js');

// ---- an RTTI system for the tests ---------------------------------------------------------------------------
class FakeRtti extends CRTTISystem {
  constructor() {
    super();
    this.types = new (HashMap.of('CName', 'rtti::IType*'))(DefaultAllocator.Get());
    this.nativeToScript = new (HashMap.of('CName', 'CName'))(DefaultAllocator.Get());
  }
  GetClass(aName) {
    const slot = this.types.Get(aName);
    return slot && slot.value.GetType() === ERTTIType.Class ? slot.value : null;
  }
  add(type) { this.types.Insert(type.GetName(), type); return type; }
}
// a type of the engine that is neither a class, an enum nor a bitfield
class OtherType extends IType {
  constructor(kind, name, size, alignment, extra = {}) {
    super();
    this.kind = kind; this.name = CNamePool.Add(name); this.size = size; this.alignment = alignment;
    Object.assign(this, extra); // innerType / curveType / maxLength
  }
  GetName() { return this.name.clone(); }
  GetSize() { return this.size; }
  GetAlignment() { return this.alignment; }
  GetType() { return this.kind; }
  GetInnerType() { return this.innerType; }
  GetMaxLength() { return this.maxLength; }
}
const nativeClass = (name, size, alignment, parent = null) => {
  const cls = new CClass(CNamePool.Add(name), size, {isNative: true});
  cls.alignment = alignment;
  cls.parent = parent;
  return cls;
};
const addProp = (cls, type, name, offset, flags = {}) => { cls.unk118.PushBack(new CProperty(type, name, cls, offset, null, flags)); };

let current = null; // what CRTTISystem::Get() returns
engine.implement(AddressHashes.CRTTISystem_Get, () => {
  if (!current) throw new Error('no RTTI system in this test');
  return current;
}, 'CRTTISystem::Get', 'tests/sdk1to1-reflection.test.cjs');

// an in-memory std::filesystem
function memoryFs(existing = []) {
  const files = new Map(), dirs = new Set();
  const join = (...parts) => parts.join('/').replace(/\/+/g, '/');
  return {
    files, dirs,
    api: {
      join,
      parentPath: p => p.replace(/\/[^/]*$/, ''),
      exists: p => existing.includes(p) || files.has(p),
      createDirectories: p => { dirs.add(p.replace(/\/$/, '')); },
      writeFile: (p, text) => {
        const dir = p.replace(/\/[^/]*$/, '');
        if (![...dirs].some(d => d === dir || d.startsWith(dir + '/'))) throw new Error('ENOENT: ' + dir);
        files.set(p, text);
      },
    },
  };
}

function buildRtti() {
  const rtti = new FakeRtti();
  const T = {};
  // fundamentals and simple types
  T.Bool = rtti.add(new OtherType(ERTTIType.Fundamental, 'Bool', 1, 1));
  T.Uint64 = rtti.add(new OtherType(ERTTIType.Fundamental, 'Uint64', 8, 8));
  T.Uint32 = rtti.add(new OtherType(ERTTIType.Fundamental, 'Uint32', 4, 4));
  T.CName = rtti.add(new OtherType(ERTTIType.Name, 'CName', 8, 8));
  T.TweakDBID = rtti.add(new OtherType(ERTTIType.Simple, 'TweakDBID', 8, 8));
  T.String = rtti.add(new OtherType(ERTTIType.Simple, 'String', 0x20, 8));
  // the classes the engine code looks up by name
  T.ISerializable = rtti.add(nativeClass('ISerializable', 0x30, 8));
  T.IScriptable = rtti.add(nativeClass('IScriptable', 0x40, 8, T.ISerializable));
  T.redEvent = rtti.add(nativeClass('redEvent', 0x40, 8, T.IScriptable));

  // game/PlayerSpawnParams.hpp
  T.Transform = rtti.add(nativeClass('Transform', 0x20, 0x10));
  T.redTagList = rtti.add(nativeClass('redTagList', 0x10, 8));
  T.PlayerSpawnParams = rtti.add(nativeClass('gamePlayerSpawnParams', 0x70, 0x10));
  addProp(T.PlayerSpawnParams, T.CName, 'gender', 0x28); // out of order: the dump sorts by offset
  addProp(T.PlayerSpawnParams, T.Transform, 'spawnPoint', 0x00);
  addProp(T.PlayerSpawnParams, T.TweakDBID, 'recordId', 0x20);
  addProp(T.PlayerSpawnParams, T.redTagList, 'spawnTags', 0x30);
  addProp(T.PlayerSpawnParams, T.Bool, 'useSpecifiedStartPoint', 0x40);
  addProp(T.PlayerSpawnParams, T.Bool, 'isSpectator', 0x41);
  addProp(T.PlayerSpawnParams, T.String, 'nickname', 0x48);

  // ent/EntityID.hpp (an override: Scripting/Natives/entEntityID.hpp exists)
  T.EntityID = rtti.add(nativeClass('entEntityID', 0x8, 8));
  addProp(T.EntityID, T.Uint64, 'hash', 0x00);
  rtti.nativeToScript.Insert(CNamePool.Add('entEntityID'), CNamePool.Add('EntityID'));

  // world/StreamingDataGroup.hpp
  T.StreamingDataGroup = rtti.add(new CEnum(CNamePool.Add('worldStreamingDataGroup'), 1));
  for (const [name, value] of [['EP1', 1n], ['Base', 0n]]) { T.StreamingDataGroup.hashList.PushBack(CNamePool.Add(name)); T.StreamingDataGroup.valueList.PushBack(value); }

  // anim/MuteAnimEvents.hpp
  T.MuteAnimEvents = rtti.add(new CBitfield(CNamePool.Add('animMuteAnimEvents'), 4));
  T.MuteAnimEvents.validBits = 0b11n;
  T.MuteAnimEvents.bitNames[0] = CNamePool.Add('STANDARD');
  T.MuteAnimEvents.bitNames[1] = CNamePool.Add('FACE_ANIMS');
  return {rtti, T};
}

const HEAD = "#pragma once\n\n// clang-format off\n\n// This file is generated from the Game's Reflection data\n\n";

const EXPECTED = {
  'out/Scripting/Natives/Generated/world/StreamingDataGroup.hpp': HEAD +
    '#include <cstdint>\nnamespace RED4ext\n{\nnamespace world {\nenum class StreamingDataGroup : int8_t\n{\n    Base = 0,\n    EP1 = 1,\n};\n' +
    '} // namespace world\nusing worldStreamingDataGroup = world::StreamingDataGroup;\n} // namespace RED4ext\n\n// clang-format on\n',
  'out/Scripting/Natives/Generated/game/PlayerSpawnParams.hpp': HEAD +
    '#include <cstdint>\n#include <RED4ext/Common.hpp>\n#include <RED4ext/CName.hpp>\n#include <RED4ext/NativeTypes.hpp>\n' +
    '#include <RED4ext/Scripting/Natives/Generated/Transform.hpp>\n#include <RED4ext/Scripting/Natives/Generated/red/TagList.hpp>\n\n' +
    'namespace RED4ext\n{\nnamespace game\n{\nstruct __declspec(align(0x10)) PlayerSpawnParams\n{\n' +
    '    static constexpr const char* NAME = "gamePlayerSpawnParams";\n    static constexpr const char* ALIAS = NAME;\n\n' +
    '    Transform spawnPoint; // 00\n    TweakDBID recordId; // 20\n    CName gender; // 28\n    red::TagList spawnTags; // 30\n' +
    '    bool useSpecifiedStartPoint; // 40\n    bool isSpectator; // 41\n    uint8_t unk42[0x48 - 0x42]; // 42\n    CString nickname; // 48\n' +
    '    uint8_t unk68[0x70 - 0x68]; // 68\n};\nRED4EXT_ASSERT_SIZE(PlayerSpawnParams, 0x70);\n} // namespace game\n' +
    'using gamePlayerSpawnParams = game::PlayerSpawnParams;\n} // namespace RED4ext\n\n// clang-format on\n',
  'out/Scripting/Natives/Generated/anim/MuteAnimEvents.hpp': HEAD +
    '#include <cstdint>\nnamespace RED4ext\n{\nnamespace anim {\nstruct MuteAnimEvents\n{\n    uint32_t STANDARD : 1; // 0\n    uint32_t FACE_ANIMS : 1; // 1\n' +
    Array.from({length: 30}, (_, k) => '    uint32_t b' + (k + 2) + ' : 1; // ' + (k + 2) + '\n').join('') +
    '};\nRED4EXT_ASSERT_SIZE(MuteAnimEvents, 0x4);\n} // namespace anim\n} // namespace RED4ext\n\n// clang-format on\n',
  'out/Scripting/Natives/Generated/ent/EntityID.hpp': HEAD +
    '#include <RED4ext/Scripting/Natives/entEntityID.hpp>\n\nnamespace RED4ext\n{\nRED4EXT_ASSERT_SIZE(ent::EntityID, 0x8);\n' +
    'using entEntityID = ent::EntityID;\nusing EntityID = ent::EntityID;\n} // namespace RED4ext\n\n/*\n' +
    '#include <cstdint>\n#include <RED4ext/Common.hpp>\n\nnamespace RED4ext\n{\nnamespace ent\n{\nstruct EntityID\n{\n' +
    '    static constexpr const char* NAME = "entEntityID";\n    static constexpr const char* ALIAS = "EntityID";\n\n    uint64_t hash; // 00\n};\n' +
    'RED4EXT_ASSERT_SIZE(EntityID, 0x8);\n} // namespace ent\nusing entEntityID = ent::EntityID;\nusing EntityID = ent::EntityID;\n} // namespace RED4ext\n*/\n\n' +
    '// clang-format on\n',
};

test('Dump() writes the text of the upstream generated headers', () => {
  const {rtti} = buildRtti();
  current = rtti;
  const mem = memoryFs(['inc/Scripting/Natives/entEntityID.hpp']);
  $js.setFileSystem(mem.api);
  try {
    G.Dump('out', 'inc');
    for (const [file, text] of Object.entries(EXPECTED)) {
      assert.ok(mem.files.has(file), 'missing ' + file + ' in ' + [...mem.files.keys()].join(', '));
      assert.equal(mem.files.get(file), text, file);
    }
    // classes without properties are padded as a whole; the fixed mappings (ISerializable, IScriptable) get no file
    assert.match(mem.files.get('out/Scripting/Natives/Generated/Transform.hpp'), /struct __declspec\(align\(0x10\)\) Transform\n\{\n(.*\n){3}    uint8_t unk00\[0x20 - 0x0\]; \/\/ 0\n\};\nRED4EXT_ASSERT_SIZE\(Transform, 0x20\);\n\} \/\/ namespace RED4ext\n/);
    assert.match(mem.files.get('out/Scripting/Natives/Generated/red/Event.hpp'), /namespace red\n\{\nstruct Event : IScriptable\n\{\n.*NAME = "redEvent";\n.*\n\n\};\nRED4EXT_ASSERT_SIZE\(Event, 0x40\);/);
    assert.ok(!mem.files.has('out/Scripting/Natives/Generated/ISerializable.hpp') && !mem.files.has('out/Scripting/Natives/Generated/IScriptable.hpp'));
    // the bulk file lists every include that a class file used, sorted
    assert.equal(mem.files.get('out/Scripting/Natives.cpp'),
      "#ifndef RED4EXT_STATIC_LIB\n#error Please define 'RED4EXT_STATIC_LIB' to compile this file.\n#endif\n\n" +
      '#include <RED4ext/CName.hpp>\n#include <RED4ext/NativeTypes.hpp>\n#include <RED4ext/Scripting/IScriptable.hpp>\n' +
      '#include <RED4ext/Scripting/Natives/Generated/Transform.hpp>\n#include <RED4ext/Scripting/Natives/Generated/red/TagList.hpp>\n');
    assert.equal(mem.files.size, 8);
    assert.deepEqual($js.failures(), []);
  } finally { $js.setFileSystem(null); current = null; }
});

test('Dump(): nested prefixes, handles, arrays, holders, sanitised names, extended paths', () => {
  const {rtti, T} = buildRtti();
  current = rtti;
  // game + gameui -> namespace game::ui, directory game/ui/
  T.Object = rtti.add(nativeClass('gameObject', 0x50, 8, T.IScriptable));
  T.Widget = rtti.add(nativeClass('gameuiHudWidget', 0xB0, 8, T.Object));
  const handle = new OtherType(ERTTIType.Handle, 'handle:gameObject', 0x10, 8, {innerType: T.Object});
  const weak = new OtherType(ERTTIType.WeakHandle, 'whandle:gameuiHudWidget', 0x10, 8, {innerType: T.Widget});
  const array = new OtherType(ERTTIType.Array, 'array:handle:gameObject', 0x10, 8, {innerType: handle});
  const fixed = new OtherType(ERTTIType.StaticArray, '[4]Uint64', 0x28, 8, {innerType: T.Uint64, maxLength: 4});
  const native = new OtherType(ERTTIType.NativeArray, '[2]Uint32', 8, 4, {innerType: T.Uint32, maxLength: 2});
  const raRef = new OtherType(ERTTIType.ResourceAsyncReference, 'raRef:gameObject', 8, 8, {innerType: T.Object});
  const rRef = new OtherType(ERTTIType.ResourceReference, 'rRef:gameObject', 8, 8, {innerType: T.Object});
  const curve = new OtherType(ERTTIType.LegacySingleChannelCurve, 'curveData:Float', 0x38, 8, {curveType: rtti.add(new OtherType(ERTTIType.Fundamental, 'Float', 4, 4))});
  const pointer = new OtherType(ERTTIType.Pointer, 'ptr:gameObject', 8, 8);
  // a property that lies inside the parent class moves to the parent (offset 0x48 < sizeof(gameObject))
  addProp(T.Widget, T.Uint32, 'inParent', 0x48);
  addProp(T.Widget, handle, 'owner', 0x50);
  addProp(T.Widget, weak, 'self', 0x60);
  addProp(T.Widget, array, 'children', 0x70);
  addProp(T.Widget, fixed, 'slots', 0x80);
  addProp(T.Widget, native, 'default', 0xA8);
  addProp(T.Widget, pointer, 'placeholder', 0x40, {inValueHolder: true});
  T.Widget.unk118.Back().name = new CName(0x1234n); // a name that is not in the pool: ToString() is empty
  addProp(T.Widget, T.Bool, 'held.flag', 0x08, {inValueHolder: true});
  const misc = rtti.add(nativeClass('gameMisc', 0x60, 8));
  addProp(misc, raRef, 'a', 0x00); addProp(misc, rRef, 'b', 0x08); addProp(misc, curve, 'c', 0x10); addProp(misc, pointer, 'd', 0x48);
  const e = rtti.add(new CEnum(CNamePool.Add('gameuiEMode'), 4));
  for (const [name, value] of [['default', 0n], ['2Fast', -2n], ['a-b.c', 0x7FFFFFFFn]]) { e.hashList.PushBack(CNamePool.Add(name)); e.valueList.PushBack(value); }
  e.aliasList.PushBack(CNamePool.Add('Fast')); e.aliasValueList.PushBack(-2n);
  rtti.nativeToScript.Insert(CNamePool.Add('gameuiEMode'), CNamePool.Add('EMode'));
  const scripted = rtti.add(new CEnum(CNamePool.Add('gameScripted'), 4, {isScripted: true}));
  scripted.hashList.PushBack(CNamePool.Add('X')); scripted.valueList.PushBack(1n);

  const mem = memoryFs();
  $js.setFileSystem(mem.api);
  try {
    G.Dump('out', 'inc', false, false, true);
    const widget = mem.files.get('out/Scripting/Natives/Generated/game/ui/HudWidget.hpp');
    assert.equal(widget, HEAD +
      '#include <cstdint>\n#include <RED4ext/Common.hpp>\n#include <RED4ext/Containers/DynArray.hpp>\n#include <RED4ext/Containers/StaticArray.hpp>\n' +
      '#include <RED4ext/Handle.hpp>\n#include <RED4ext/NativeTypes.hpp>\n#include <RED4ext/Scripting/Natives/Generated/game/Object.hpp>\n\n' +
      // the parent is included and, because a handle also refers to it, forward declared as well
      'namespace RED4ext\n{\nnamespace game { struct Object; }\n\nnamespace game::ui\n{\nstruct HudWidget : game::Object\n{\n' +
      '    static constexpr const char* NAME = "gameuiHudWidget";\n    static constexpr const char* ALIAS = NAME;\n\n' +
      '    struct PropertyHolder\n    {\n        uint8_t unk00[0x8 - 0x0]; // 0\n        bool held_flag; // 08 -- held.flag\n' +
      '        uint8_t unk09[0x40 - 0x9]; // 9\n        std::array<uint8_t, 8>/* UNHANDLED: ptr:gameObject (RT_Pointer) */ unk40; // 40 -- \n    };\n\n' +
      '    Handle<game::Object> owner; // 50\n    WeakHandle<game::ui::HudWidget> self; // 60\n    DynArray<Handle<game::Object>> children; // 70\n' +
      '#pragma warning(suppress : 4324)\n    alignas(8) StaticArray<uint64_t, 4> slots; // 80\n    NativeArray<uint32_t, 2> default_; // A8 -- default\n};\n' +
      'RED4EXT_ASSERT_SIZE(HudWidget, 0xB0);\n} // namespace game::ui\nusing gameuiHudWidget = game::ui::HudWidget;\n} // namespace RED4ext\n\n// clang-format on\n');
    const object = mem.files.get('out/Scripting/Natives/Generated/game/Object.hpp');
    assert.match(object, /#include <RED4ext\/Scripting\/IScriptable.hpp>\n\nnamespace RED4ext\n\{\nnamespace game\n\{\nstruct Object : IScriptable\n/);
    assert.match(object, /\n    uint8_t unk40\[0x48 - 0x40\]; \/\/ 40\n    uint32_t inParent; \/\/ 48\n    uint8_t unk4C\[0x50 - 0x4C\]; \/\/ 4C\n\};\n/);
    const m = mem.files.get('out/Scripting/Natives/Generated/game/Misc.hpp');
    assert.match(m, /\nnamespace RED4ext\n\{\nnamespace game \{ struct Object; \}\n\nnamespace game\n\{\nstruct Misc\n/);
    assert.match(m, /    RaRef<game::Object> a; \/\/ 00\n    Ref<game::Object> b; \/\/ 08\n    CurveData<float> c; \/\/ 10\n    std::array<uint8_t, 8>\/\* UNHANDLED: ptr:gameObject \(RT_Pointer\) \*\/ d; \/\/ 48\n    uint8_t unk50\[0x60 - 0x50\]; \/\/ 50\n/);
    assert.equal(mem.files.get('out/Scripting/Natives/Generated/game/ui/EMode.hpp'), HEAD +
      '#include <cstdint>\nnamespace RED4ext\n{\nnamespace game::ui {\nenum class EMode : int32_t\n{\n    _2Fast = -2, // 2Fast\n    default_ = 0, // default\n' +
      '    a_b_c = 2147483647, // a-b.c\n    Fast = _2Fast, // Fast = 2Fast\n};\n} // namespace game::ui\nusing gameuiEMode = game::ui::EMode;\n' +
      'using EMode = game::ui::EMode;\n} // namespace RED4ext\n\n// clang-format on\n');
    assert.ok(![...mem.files.keys()].some(f => f.includes('Scripted')), 'scripted enums are not dumped');
    assert.deepEqual($js.failures(), []);

    // extended paths: no "Scripting" directory is created, so the bulk file cannot be opened. C++ ignores that.
    const ext = memoryFs();
    $js.setFileSystem(ext.api);
    G.Dump('out', 'inc', true, true);
    assert.ok(ext.files.has('out/game/ui/scriptable/HudWidget.hpp') && ext.files.has('out/red/event/Event.hpp') && ext.files.has('out/game/types/Misc.hpp'));
    assert.ok(ext.files.has('out/game/ui/enum/EMode.hpp') && ext.files.has('out/anim/bitfield/MuteAnimEvents.hpp') && ext.files.has('out/types/Transform.hpp'));
    assert.match(ext.files.get('out/game/ui/scriptable/HudWidget.hpp'), /    Handle<game::Object \/\* align\(8\) size\(80\) \*\/> \/\* align\(8\) size\(16\) \*\/ owner; \/\/ 50\n/);
    const failures = $js.failures();
    assert.equal(failures.length, 1); assert.equal(failures[0].path, 'out/Scripting/Natives.cpp');
    assert.deepEqual($js.failures(), [], 'the list is cleared when it is read');
  } finally { $js.setFileSystem(null); current = null; }
});

test('TypeToString, FixedTypeMapping and the descriptors used on their own', () => {
  const {rtti, T} = buildRtti();
  current = rtti;
  try {
    const plain = t => t.GetName().ToString();
    assert.equal(G.TypeToString(T.Bool, plain), 'bool'); assert.equal(G.TypeToString(T.String, plain), 'CString');
    assert.equal(G.TypeToString(T.PlayerSpawnParams, plain), 'gamePlayerSpawnParams');
    assert.equal(G.TypeToString(T.Uint64, plain, true), 'uint64_t /* align(8) size(8) */');
    assert.equal(G.TypeToString(rtti.add(new OtherType(ERTTIType.Simple, 'gameItemID', 0x10, 8)), plain), 'ItemID');
    assert.equal(G.TypeToString(new OtherType(ERTTIType.ScriptReference, 'script_ref:Bool', 0x30, 8), plain), 'std::array<uint8_t, 48>/* UNHANDLED: script_ref:Bool (RT_ScriptReference) */');
    assert.equal(G.TypeToString(new OtherType(ERTTIType.StaticArray, '[3]Bool', 4, 1, {innerType: T.Bool, maxLength: 3}), plain), 'StaticArray<bool, 3>');

    const fixedMap = new G.FixedTypeMapping([['IScriptable', 'Scripting/IScriptable']]);
    assert.equal(fixedMap.find(new CName('IScriptable')), 'Scripting/IScriptable'); assert.equal(fixedMap.find(new CName('Other')), undefined);
    assert.equal(fixedMap.size, 1); assert.equal(new G.FixedTypeMapping().size, 0);
    assert.equal(G.INVALID_CHARACTERS, String.raw`-|'|\(|\)|\]|\[|/|\.|\s|:`);
    assert.ok(new RegExp(G.INVALID_KEYWORDS).test('a small b') && !new RegExp(G.INVALID_KEYWORDS).test('smaller'));

    const builder = new G.ClassDependencyBuilder();
    builder.pType = T.PlayerSpawnParams;
    const handle = new OtherType(ERTTIType.Handle, 'handle:redTagList', 0x10, 8, {innerType: T.redTagList});
    builder.Accumulate(handle);
    assert.ok(builder.mIndirect.has(T.redTagList) && builder.mDirect.has(handle));
    builder.Accumulate(T.redTagList); // promoted from an indirect to a direct dependency
    assert.ok(!builder.mIndirect.has(T.redTagList) && builder.mDirect.has(T.redTagList));

    const fd = new G.ClassFileDescriptor();
    assert.ok(fd.includes instanceof StdSet && fd.properties.length === 0 && fd.size === 0);
    const p = new G.ClassFileDescriptor.PropertyDescriptor('bool', 'bool', 'x', 4, 1, 1);
    assert.deepEqual({...p}, {type: 'bool', typeQualified: 'bool', name: 'x', offset: 4, size: 1, alignment: 1});

    const enumFd = new G.EnumFileDescriptor(T.StreamingDataGroup, plain, plain, () => 'dir/');
    assert.deepEqual([...enumFd.enumMap], [[0n, 'Base'], [1n, 'EP1']]); assert.equal(enumFd.size, 1); assert.equal(enumFd.alias, '');
    const bitFd = new G.BitfieldFileDescriptor(T.MuteAnimEvents, plain, plain, () => 'dir/');
    assert.equal(bitFd.bitNames.length, 32); assert.deepEqual(bitFd.bitNames.slice(0, 3), ['STANDARD', 'FACE_ANIMS', 'b2']);
  } finally { current = null; }
});

test('files go through Node fs with the line ends of a text-mode stream; no engine, no dump', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'red4ext-reflection-'));
  try {
    G.EmitBulkGenerated(path.join(dir, 'missing'), new StdSet()); // "missing/Scripting" does not exist: nothing is written
    const failures = $js.failures();
    assert.equal(failures.length, 1); assert.ok(!fs.existsSync(path.join(dir, 'missing', 'Scripting', 'Natives.cpp')));
    fs.mkdirSync(path.join(dir, 'Scripting'));
    const includes = new StdSet(); includes.emplace('b'); includes.emplace('a'); includes.emplace('b');
    G.EmitBulkGenerated(dir, includes);
    const eol = process.platform === 'win32' ? '\r\n' : '\n';
    assert.equal(fs.readFileSync(path.join(dir, 'Scripting', 'Natives.cpp'), 'utf8'),
      ['#ifndef RED4EXT_STATIC_LIB', "#error Please define 'RED4EXT_STATIC_LIB' to compile this file.", '#endif', '', '#include <RED4ext/a.hpp>', '#include <RED4ext/b.hpp>', ''].join(eol));
    assert.deepEqual($js.failures(), []);

    // Dump(aOutPath) alone: the include path falls back to the SDK this code was built from (__FILE__/../..), which
    // here is sdk/RED4ext. A hand-written header is then found as Scripting/Natives/<name>.js.
    const out = path.join(dir, 'dump');
    current = buildRtti().rtti;
    try { G.Dump(out); } finally { current = null; }
    assert.deepEqual($js.failures(), []);
    for (const [file, text] of Object.entries(EXPECTED)) {
      assert.equal(fs.readFileSync(path.join(out, file.slice('out/'.length)), 'utf8'), text.replace(/\n/g, eol), file);
    }
    // Transform has a hand-written header in sdk/RED4ext too (in the dump above "inc" only had entEntityID.hpp)
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'sdk', 'RED4ext', 'Scripting', 'Natives', 'Transform.js')));
    assert.ok(fs.readFileSync(path.join(out, 'Scripting', 'Natives', 'Generated', 'Transform.hpp'), 'utf8')
      .includes('#include <RED4ext/Scripting/Natives/Transform.hpp>' + eol + eol + 'namespace RED4ext' + eol + '{' + eol + 'RED4EXT_ASSERT_SIZE(Transform, 0x20);'));
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }

  // CRTTISystem::Get() is an engine function: with nothing behind it the dump cannot start
  engine.setEnabled(false);
  try { assert.throws(() => G.Dump('out', 'inc'), RelocationError); } finally { engine.setEnabled(true); }
  assert.throws(() => G.Dump('out', 'inc'), /no RTTI system in this test/);
});

test('runtime/stl: StdSet, StdMap and the stream formatting state', () => {
  const s = new StdSet();
  for (const v of ['b', 'a', 'c', 'a']) s.emplace(v);
  assert.deepEqual([...s], ['a', 'b', 'c']); assert.equal(s.size(), 3); assert.equal(s.count('b'), 1); assert.equal(s.find('zz'), s.end());
  assert.deepEqual(s.emplace('b'), {first: 1, second: false}); assert.equal(s.erase('b'), 1); assert.equal(s.erase('b'), 0); assert.deepEqual([...s], ['a', 'c']);

  const m = new StdMap();
  m.emplace(5, 'five'); m.emplace(1, 'one'); m.emplace(3, 'three');
  assert.deepEqual(m.emplace(3, 'again'), {first: 1, second: false}, 'emplace never replaces');
  assert.deepEqual([...m], [[1, 'one'], [3, 'three'], [5, 'five']]);
  m.set(3, 'THREE'); assert.equal(m.at(3), 'THREE'); assert.throws(() => m.at(4), RangeError);
  assert.equal(m.subscript(4, ''), '', 'operator[] inserts a default element'); assert.equal(m.size(), 4); assert.ok(m.contains(4));
  // `it = m.erase(it)` while walking
  let it = m.begin(); const seen = [];
  while (it !== m.end()) { if (m.keyAt(it) % 2) { seen.push(m.valueAt(it)); it = m.eraseAt(it); continue; } ++it; }
  assert.deepEqual(seen, ['one', 'THREE', 'five']); assert.deepEqual([...m], [[4, '']]);
  const big = new StdMap(); big.set(5n, 'a'); big.set(-7n, 'b'); big.set(0n, 'c');
  assert.deepEqual([...big].map(x => x[0]), [-7n, 0n, 5n], 'int64_t keys order as signed numbers');

  const o = new OStream();
  o.out('unk', hex, setw(2), setfill('0'), uppercase, 10, '[0x', 255, ' - 0x', 10, ']', endl);
  assert.equal(o.str(), 'unk0A[0xFF - 0xA]\n', 'setw applies to one item, hex and uppercase stay');
  o.unsetf(ios.hex | ios.uppercase);
  o.out(255, ' ', setw(4), 7, ' ', setw(3), 'ab', ' ', -5n);
  assert.equal(o.str(), 'unk0A[0xFF - 0xA]\n255 0007 0ab -5', 'the fill character stays after unsetf');
  const h = new OStream(); h.out(hex, 255, ' ', -1); assert.equal(h.str(), 'ff ffffffffffffffff');
  assert.throws(() => new OStream().out(1.5), TypeError);
  const r = new Ref(false); r.value = true; assert.equal(r.value, true);
});
