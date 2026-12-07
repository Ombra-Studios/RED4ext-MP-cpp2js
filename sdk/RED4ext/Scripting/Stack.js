'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Stack.hpp + Stack-inl.hpp (src/Scripting/Stack.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The stacks describe a script call to the engine. CBaseStack asks CRTTISystem for the IScriptable class, CStack
// takes the game's vtable (CStack_vtbl) and CStackFrame the vtable of the script pool: none of them can be
// constructed without the engine (the constructors throw a RelocationError).
//   char* code                 -> a Ptr into an Int8Array (a char array decays to a pointer to its first element)
//   using StackArgs_t = std::vector<CStackType>  -> a JS Array of CStackType
//   ~CStackFrame()             -> destroy()
const L = require('../../runtime/layout.js');
const {u32} = require('../../runtime/ints.js');
const {storePointer} = require('../../runtime/memory.js');
const {Ptr} = require('../../runtime/ref.js');
const {RED4EXT_UNUSED_PARAMETER} = require('../Common.js');

class CStackType {
  /** CStackType(rtti::IType* aType = nullptr, void* aValue = nullptr); */
  constructor(aType = null, aValue = null) {
    this.type = aType;   // 00
    this.value = aValue; // 08
  }
}
L.struct(CStackType, 'CStackType', {fields: {type: ['rtti::IType*', 0x00], value: ['void*', 0x08]}});
L.RED4EXT_ASSERT_SIZE(CStackType, 0x10);

// using StackArgs_t = std::vector<CStackType>;
L.alias('StackArgs_t', 'std::vector<CStackType>');
const StackArgs_t = Array;

class IStack {
  /** virtual ~IStack() = default; // 00 */
  destroy() {}

  /** virtual void* GetResultAddr() // 08 */
  GetResultAddr() { return null; }

  /** virtual rtti::IType* GetResultType() // 10 */
  GetResultType() { return null; }

  /** virtual void sub_18(int64_t a2) // 18 */
  sub_18(a2) { RED4EXT_UNUSED_PARAMETER(a2); }
}
L.struct(IStack, 'IStack', {vtable: {'~IStack': 0x00, GetResultAddr: 0x08, GetResultType: 0x10, sub_18: 0x18}});
L.RED4EXT_ASSERT_SIZE(IStack, 0x8);

class CBaseStack extends IStack {
  /** protected: CBaseStack(IScriptable* aContext) noexcept; */
  constructor(aContext) {
    super();
    this.unk08 = 0n;           // 08
    this.unk10 = null;         // 10
    this.context18 = aContext; // 18
    this.context20 = aContext; // 20
    this.unk28 = null;         // 28

    const rtti = CRTTISystem.Get();
    this.unk28 = rtti.GetClass('IScriptable');
  }

  /** virtual void sub_20() // 20 */
  sub_20() {}

  /** virtual void GenerateCode(char* aCode) // 28 */
  GenerateCode(aCode) { RED4EXT_UNUSED_PARAMETER(aCode); }

  /** RED4ext::IScriptable* GetContext() const; */
  GetContext() {
    if (this.context18) return this.context18;

    if (this.unk28) return this.context20; // They also do some weird checks but let's assume it's not required

    return null;
  }
}
L.struct(CBaseStack, 'CBaseStack', {
  base: 'IStack',
  vtable: {sub_20: 0x20, GenerateCode: 0x28},
  fields: {
    unk08: ['int64_t', 0x08],
    unk10: ['void*', 0x10],
    context18: ['IScriptable*', 0x18],
    context20: ['IScriptable*', 0x20],
    unk28: ['CClass*', 0x28],
  },
});
L.RED4EXT_ASSERT_SIZE(CBaseStack, 0x30);

class CStack extends CBaseStack {
  /** CStack(void* aContext = nullptr, CStackType* aArgs = nullptr, uint32_t aArgsCount = 0, CStackType* aResult = nullptr); */
  constructor(aContext = null, aArgs = null, aArgsCount = 0, aResult = null) {
    super(aContext); // CBaseStack(static_cast<IScriptable*>(aContext))
    this.args = aArgs;                 // 30
    this.argsCount = u32(aArgsCount);  // 38
    this.result = aResult;             // 40
    this.pad48 = new Uint8Array(0x10);

    const vtbl = new UniversalRelocVtbl(AddressHashes.CStack_vtbl);
    L.setVtable(this, vtbl.toPointer()); // *reinterpret_cast<uintptr_t**>(this) = vtbl;
  }

  /** ~CStack() = default; */
  destroy() {}
}
L.struct(CStack, 'CStack', {base: 'CBaseStack', fields: {
  args: ['CStackType*', 0x30],
  argsCount: ['uint32_t', 0x38],
  result: ['CStackType*', 0x40],
  pad48: 'uint8_t[0x10]',
}});
L.RED4EXT_ASSERT_SIZE(CStack, 0x58);
L.RED4EXT_ASSERT_OFFSET(CStack, 'args', 0x30);
L.RED4EXT_ASSERT_OFFSET(CStack, 'argsCount', 0x38);
L.RED4EXT_ASSERT_OFFSET(CStack, 'result', 0x40);

class CScriptStack extends CBaseStack {
  // Created by the game; upstream declares no constructor (the base constructor needs a context).
  constructor(aContext = null) {
    super(aContext);
    this.args = null;  // 30  uint8_t*
    this.value = null; // 38
    this.type = null;  // 40
  }

  /** ~CScriptStack() override = default; */
  destroy() {}
}
L.struct(CScriptStack, 'CScriptStack', {base: 'CBaseStack', fields: {
  args: ['uint8_t*', 0x30],
  value: ['void*', 0x38],
  type: ['rtti::IType*', 0x40],
}});
L.RED4EXT_ASSERT_SIZE(CScriptStack, 0x48);
L.RED4EXT_ASSERT_OFFSET(CScriptStack, 'args', 0x30);
L.RED4EXT_ASSERT_OFFSET(CScriptStack, 'value', 0x38);
L.RED4EXT_ASSERT_OFFSET(CScriptStack, 'type', 0x40);

class CStackFrame {
  /** CStackFrame(IScriptable* aContext, char* aCode, void* aUnk = nullptr); */
  constructor(aContext, aCode, aUnk = null) {
    L.zeroInit(this, CStackFrame);
    this.code = ArrayBuffer.isView(aCode) || Array.isArray(aCode) ? new Ptr(aCode, 0) : aCode; // 00
    this.func = null;          // 08 - For scripted functions
    this.localVars = null;     // 10 - For scripted functions
    this.params = null;        // 18 - For scripted functions
    this.unk20 = 0n;           // 20
    // unk28 = std::bit_cast<int64_t>(aUnk);  -- a JS pointer has no integer value: the field keeps the pointer (0 for null)
    this.unk28 = aUnk === null || aUnk === undefined ? 0n : aUnk; // 28
    this.data = null;          // 30 - The result of the opcode, points to the original instance (local, param, etc.)
    this.dataType = null;      // 38 - The type of the result
    this.context = aContext;   // 40
    this.parent = null;        // 48
    this.unk50 = 0;            // 50
    this.unk58 = 0n;           // 58
    this.paramFlags = 0;       // 60
    this.currentParam = 0;     // 62
    this.useDirectData = false; // 63 - If set the result param is not used, preventing an extra copy of the result
    this.isRoot = true;        // 64 - Set when the frame has no parent

    const poolScriptVtbl = new UniversalRelocVtbl(AddressHashes.Memory_PoolScript_vtbl);

    this.unk68.fill(0);                                                        // std::memset(unk68, 0, sizeof(unk68));
    new DataView(this.unk68.buffer, this.unk68.byteOffset).setUint32(0x20, 0xFFFFFFFF, true); // *reinterpret_cast<uint32_t*>(&unk68[0x20]) = 0xFFFFFFFF;
    storePointer(this.unk68, 0x28, poolScriptVtbl.toPointer());                // *reinterpret_cast<uintptr_t*>(&unk68[0x28]) = poolScriptVtbl;
    this.unk98 = this.unk68;   // 98 - Points to unk68 of the root frame, inherited by child frames
    this.unkA0 = 0;            // A0
  }

  /** ~CStackFrame(); */
  destroy() {
    const dtor = UniversalRelocFunc(AddressHashes.CStackFrame_dtor); // void (*)(CStackFrame*)
    dtor(this);
  }

  // CStackFrame(const CStackFrame&) = delete; CStackFrame& operator=(const CStackFrame&) = delete;

  /** void Step() { this->code++; } */
  Step() { this.code = this.code.add(1); }

  /** bool IsCurrentParamSet() const */
  IsCurrentParamSet() { return (this.paramFlags & (1 << this.currentParam)) !== 0; }
}
L.struct(CStackFrame, 'CStackFrame', {fields: {
  code: ['char*', 0x00],
  func: ['CBaseFunction*', 0x08],
  localVars: ['void*', 0x10],
  params: ['void*', 0x18],
  unk20: ['int64_t', 0x20],
  unk28: ['int64_t', 0x28],
  data: ['void*', 0x30],
  dataType: ['rtti::IType*', 0x38],
  context: ['IScriptable*', 0x40],
  parent: ['CStackFrame*', 0x48],
  unk50: ['int16_t', 0x50],
  unk58: ['int64_t', 0x58],
  paramFlags: ['uint16_t', 0x60],
  currentParam: ['uint8_t', 0x62],
  useDirectData: ['bool', 0x63],
  isRoot: ['bool', 0x64],
  unk65: ['uint8_t[3]', 0x65],
  unk68: ['uint8_t[0x30]', 0x68], // HashMap (PoolScript), owned by the root frame
  unk98: ['void*', 0x98],
  unkA0: ['uint8_t', 0xA0],
}});
L.RED4EXT_ASSERT_SIZE(CStackFrame, 0xA8);
L.RED4EXT_ASSERT_OFFSET(CStackFrame, 'isRoot', 0x64);
L.RED4EXT_ASSERT_OFFSET(CStackFrame, 'unk68', 0x68);
L.RED4EXT_ASSERT_OFFSET(CStackFrame, 'unk98', 0x98);
L.RED4EXT_ASSERT_OFFSET(CStackFrame, 'unkA0', 0xA0);

module.exports = {CStackType, StackArgs_t, IStack, CBaseStack, CStack, CScriptStack, CStackFrame};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
require('../InstanceType.js');
require('./Functions.js');

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {CRTTISystem} = require('../RTTISystem.js');
const {UniversalRelocFunc, UniversalRelocVtbl} = require('../Relocation.js');
