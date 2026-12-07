'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/IScriptable.hpp + IScriptable-inl.hpp (src/Scripting/IScriptable.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   operator const WeakHandle<IScriptable>&() -> toWeakHandle()      operator Handle<IScriptable>() -> toHandle()
//   ~IScriptable()                             -> destroy()
// The value holder is the memory the game allocates for the scripted properties of an object. Nothing creates it
// in a JS runtime (CClass::InitializeProperties is an engine function), so `valueHolder` stays null unless JS code
// sets it; DestructValueHolder goes through a JS-local stand-in (see the end of this file).
const L = require('../../runtime/layout.js');
const engine = require('../../runtime/engine.js');
const V = require('../../runtime/value.js');
const {Handle} = require('../Handle.js');
const {ISerializable} = require('../ISerializable.js');

class IScriptable extends ISerializable {
  /** IScriptable() : valueHolder(nullptr), nativeType(nullptr) */
  constructor() {
    super();
    this.nativeType = null;  // 30  CClass*
    this.valueHolder = null; // 38  void*
  }

  /** ~IScriptable() override; */
  destroy() {
    this.DestructValueHolder();
    super.destroy();
  }

  /** CClass* GetType() override; */
  GetType() {
    if (this.nativeType) return this.nativeType;
    return this.GetNativeType();
  }

  /** virtual void sub_D8(int64_t a1, int64_t a2); // D8 */
  sub_D8(a1, a2) {
    const func = UniversalRelocFunc(AddressHashes.IScriptable_sub_D8); // void (*)(ISerializable*, int64_t, int64_t)
    func(this, a1, a2);
  }

  sub_E0() {}  // E0
  sub_E8() {}  // E8
  sub_F0() {}  // F0
  sub_F8() {}  // F8
  sub_100() {} // 100

  /** operator const WeakHandle<IScriptable>&() const noexcept */
  toWeakHandle() { return this.ref; } // *reinterpret_cast<const WeakHandle<IScriptable>*>(&ref)

  /** operator Handle<IScriptable>() noexcept */
  toHandle() {
    if (this.ref.instance) return new Handle(this.ref);
    else return new Handle(this);
  }

  /** void* GetValueHolder(); */
  GetValueHolder() {
    if (this.valueHolder) return this.valueHolder;

    let type = this.nativeType;
    if (!type) type = this.GetNativeType();

    type.InitializeProperties(this);
    return this.valueHolder;
  }

  /** void DestructValueHolder(); */
  DestructValueHolder() {
    const func = UniversalRelocFunc(AddressHashes.IScriptable_DestructValueHolder); // void* (*)(IScriptable*)
    func(this);
  }
}
L.struct(IScriptable, 'IScriptable', {
  base: 'ISerializable',
  vtable: {
    sub_D8: 0xD8,
    sub_E0: 0xE0,
    sub_E8: 0xE8,
    sub_F0: 0xF0,
    sub_F8: 0xF8,
    sub_100: 0x100,
  },
  fields: {
    nativeType: ['CClass*', 0x30],
    valueHolder: ['void*', 0x38],
  },
});
L.RED4EXT_ASSERT_SIZE(IScriptable, 0x40);

module.exports = {IScriptable};

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
require('../RTTITypes.js');
const {UniversalRelocFunc} = require('../Relocation.js');

// ---------------------------------------------------------------------------------------------------------------
// JS-local engine stand-in (not in the upstream header)
// ---------------------------------------------------------------------------------------------------------------
// IScriptable_DestructValueHolder destroys the scripted property values and frees their memory. The game never
// allocates a value holder for a JS object, so there is normally nothing to do. If JS code stored a memory block
// in `valueHolder`, the values kept in its cells are destroyed (destroy() where they have one) and the reference
// is dropped; the properties' RTTI destructors are not run.
engine.implement(AddressHashes.IScriptable_DestructValueHolder, aThis => {
  const holder = aThis.valueHolder;
  if (holder && holder.cells) for (const k of Object.keys(holder.cells)) V.destroy(holder.cells[k]);
  aThis.valueHolder = null;
  return null;
}, 'IScriptable_DestructValueHolder', 'drops the JS value holder (normally null); RTTI destructors of scripted properties are not run');
