'use strict';
// Value semantics for the 1:1 translation of RED4ext.SDK.
//
// C++ containers copy, compare and destroy their elements through the element type (copy constructor,
// operator==, destructor). JS variables hold references, so the translation uses these conventions:
//   - copy constructor  T(const T&)  ->  instance method clone()
//   - destructor        ~T()         ->  instance method destroy()   (explicit; JS never calls it by itself)
//   - operator== / operator<         ->  instance methods eq(other) / lt(other)
//   - operator=                      ->  instance method assign(other)
// A value without these methods (numbers, BigInt, strings, pointers to engine objects) is copied and compared as
// JS does it: by value for primitives, by identity for objects.
const L = require('./layout.js');
const {MemoryBlock, bind, addressOf} = require('./memory.js');
const {Ref, MemberRef, Ptr, isSlot, deref} = require('./ref.js');

const isObject = v => v !== null && (typeof v === 'object' || typeof v === 'function');

/** a == b */
const equals = (a, b) => isObject(a) && typeof a.eq === 'function' ? a.eq(b) : isObject(b) && typeof b.eq === 'function' ? b.eq(a) : a === b;
// The integer a class converts to implicitly (CName: `operator uint64_t`), or undefined.
const asInteger = v => !isObject(v) ? v : typeof v.toUint64 === 'function' ? v.toUint64() : typeof v.toUint32 === 'function' ? v.toUint32() : undefined;
/**
 * std::less: a < b. A class with operator< (lt) uses it. A class without one that converts to an integer compares
 * through that conversion, as `a < b` does in C++ (CName, ResourcePath, NodeRef). Any other object is a pointer
 * and orders by its address (see memory.addressOf).
 */
const less = (a, b) => {
  if (isObject(a) && typeof a.lt === 'function') return a.lt(b);
  if (isObject(a) || isObject(b)) {
    const x = asInteger(a), y = asInteger(b);
    if (x !== undefined && y !== undefined && !isObject(x) && !isObject(y)) return x < y;
    return addressOf(a) < addressOf(b);
  }
  return a < b;
};
/** T(const T&) */
const copy = v => isObject(v) && typeof v.clone === 'function' ? v.clone() : v;
/** v.~T() */
const destroy = v => { if (isObject(v) && typeof v.destroy === 'function') v.destroy(); };

/**
 * `*static_cast<T*>(aLhs) = *static_cast<const T*>(aRhs)` through two `void*` that point to values (see ref.js).
 * An object with assign() (the translated operator=) is assigned in place; a slot receives a copy of the value;
 * an object without assign() gets the implicit copy assignment (member by member along its layout).
 */
function assign(aLhs, aRhs) {
  const rhs = deref(aRhs), lhs = deref(aLhs);
  if (isObject(lhs) && isObject(rhs) && typeof lhs.assign === 'function') { lhs.assign(rhs); return; }
  if (isSlot(aLhs)) {
    aLhs.value = isObject(rhs) && typeof rhs.clone !== 'function' && L.nameOf(rhs.constructor) !== null ? L.cloneOf(rhs) : copy(rhs);
    return;
  }
  if (!isObject(lhs) || !isObject(rhs)) throw new TypeError('Cannot assign through a pointer that is not a slot and not an object');
  L.copyFields(lhs, rhs);
}

/**
 * Placement new, `new (aMemory) T(args...)`. A slot receives the new object (a MemoryBlock is also bound to it);
 * an object pointer is constructed in place: it takes the prototype and the fields of a new T.
 */
function construct(aMemory, T, ...args) {
  if (typeof T !== 'function') throw new TypeError('Placement new needs a class');
  return place(aMemory, new T(...args));
}

/** The second half of a placement new: puts an already constructed object where `aMemory` points. */
function place(aMemory, fresh) {
  if (isSlot(aMemory)) {
    aMemory.value = fresh;
    if (aMemory instanceof MemoryBlock) bind(fresh, aMemory);
    return fresh;
  }
  if (!isObject(aMemory)) throw new TypeError('Placement new needs a pointer: a slot (Ref, Ptr, MemoryBlock) or an object to construct in place');
  for (const k of Reflect.ownKeys(aMemory)) delete aMemory[k];
  Object.setPrototypeOf(aMemory, Object.getPrototypeOf(fresh));
  for (const k of Reflect.ownKeys(fresh)) Object.defineProperty(aMemory, k, Object.getOwnPropertyDescriptor(fresh, k));
  return aMemory;
}

/** T(T&&): the translated move constructor (a static movedFrom on the class) when there is one, otherwise a copy. */
const moveFrom = v => isObject(v) && typeof v.constructor.movedFrom === 'function' ? v.constructor.movedFrom(v) : copy(v);

/** `&obj.member` as a `void*` to a value: the member itself when it is an object, otherwise a slot on it. */
const memberPtr = (obj, key) => isObject(obj[key]) ? obj[key] : new MemberRef(obj, key);

/**
 * `&aValue` for a value passed by value: an object is its own pointer, a scalar gets a temporary slot.
 */
const pointerTo = aValue => isSlot(aValue) || (aValue !== null && typeof aValue === 'object') ? aValue : new Ref(aValue);

/**
 * `reinterpret_cast<T*>(reinterpret_cast<uintptr_t>(aBase) + aOffset)`: a pointer to what lives aOffset bytes into
 * something. For a translated struct the layout names the member (a slot on that member); a memory block has a
 * cell per offset. Offset 0 of an object without a member there is the object itself.
 */
function offsetPtr(aBase, aOffset) {
  const offset = Number(aOffset);
  if (aBase instanceof MemoryBlock) return aBase.at(offset);
  const base = deref(aBase);
  if (ArrayBuffer.isView(base) || Array.isArray(base)) return new Ptr(base, offset);
  if (!isObject(base)) throw new TypeError('Pointer arithmetic needs an object, a memory block or an array');
  const m = L.memberAt(base, offset);
  if (m) return new MemberRef(m.object, m.key);
  if (offset === 0) return aBase;
  throw new L.LayoutError('Nothing is declared ' + offset + ' (0x' + offset.toString(16).toUpperCase() + ') bytes into ' + (L.nameOf(base.constructor) || base.constructor.name) +
    ': a JS object can only be addressed at the offsets of its declared members');
}

/**
 * std::memset(aDest, aValue, aCount) for what JS can clear: the bytes of a typed array, or (with value 0) a whole
 * translated struct, whose members are value-initialised. Anything else has no bytes to set.
 */
function memset(aDest, aValue, aCount) {
  const count = Number(aCount);
  const target = aDest instanceof Ptr ? aDest.array : aDest;
  if (ArrayBuffer.isView(target)) {
    const start = aDest instanceof Ptr ? aDest.index * target.BYTES_PER_ELEMENT : 0;
    if (start + count > target.byteLength) throw new RangeError('memset writes ' + count + ' bytes past a buffer of ' + (target.byteLength - start));
    new Uint8Array(target.buffer, target.byteOffset + start, count).fill(Number(aValue) & 0xFF);
    return aDest;
  }
  const obj = deref(aDest);
  if (isObject(obj) && (Number(aValue) & 0xFF) === 0 && L.nameOf(obj.constructor) !== null && L.sizeOf(obj.constructor) === count) {
    (function walk(l) {
      for (const b of l.bases) if (b && b.entry.cls) walk(b);
      if (l.entry.cls) L.zeroInit(obj, l.entry.cls);
    })(L.layoutOf(obj.constructor));
    return aDest;
  }
  throw new TypeError('memset: only a typed array or a whole translated struct (with 0) can be cleared from JS');
}

const toBig = v => typeof v === 'bigint' ? v : typeof v === 'boolean' ? (v ? 1n : 0n) : BigInt(Math.trunc(Number(v)));
const CONVERT = {
  bool: v => !!v,
  i8: v => (Number(v) << 24) >> 24, u8: v => Number(v) & 0xFF, i16: v => (Number(v) << 16) >> 16, u16: v => Number(v) & 0xFFFF,
  i32: v => (typeof v === 'bigint' ? Number(BigInt.asIntN(32, v)) : Number(v) | 0), u32: v => (typeof v === 'bigint' ? Number(BigInt.asUintN(32, v)) : Number(v) >>> 0),
  i64: v => BigInt.asIntN(64, toBig(v)), u64: v => BigInt.asUintN(64, toBig(v)),
  f32: v => Math.fround(Number(v)), f64: v => Number(v),
};

const untyped = Object.freeze({type: null, size: 8, align: 8, known: false, pointer: false,
  construct: (...args) => args.length ? copy(args[0]) : undefined, copy});
const infoCache = new Map();

/**
 * What a container needs to know about its element type T (the template argument in C++). T is a translated
 * class, a C++ type spelling such as 'uint32_t' or 'CName', or null when the JS code does not say (elements are
 * then stored as given, sizeof(T) counts as 8 and a default-constructed element is undefined).
 * A pointer type ('CProperty*') stores the pointer itself: the object is never copied.
 *   info.construct(...args)  new (ptr) T(args...)
 *   info.copy(v)             T(const T&): the same pointer for a pointer type; for a class value its clone(), or the
 *                            implicit copy constructor (member by member along the layout) when it has none; a scalar
 *                            converted to T
 */
function typeInfo(T) {
  if (T === null || T === undefined) return untyped;
  const hit = infoCache.get(T);
  // a type that was not declared yet is looked up again once more declarations exist
  if (hit && (hit.known || hit.declarations === L.declarations())) return hit;
  let size = 8, align = 8, known = false, cls = typeof T === 'function' ? T : null, zero, pointer = false, convert = null;
  try {
    if (typeof T === 'string') {
      const node = L.parseType(T);
      pointer = !!(node.ptr || node.ref || node.fnptr);
    }
    size = L.sizeOf(T); align = L.alignOf(T); known = true;
    if (typeof T === 'string') {
      const node = L.parseType(T);
      const e = pointer ? null : L.resolve(node.name);
      if (e && e.kind === 'struct') {
        cls = L.instantiate(e.cls || null, node); // 'DynArray<CName>' -> DynArray.of('CName')
      }
      zero = !e || pointer ? null : e.kind === 'prim' ? (e.zero === 'bool' ? false : e.zero === 'ptr' ? null : e.zero === 'u64' || e.zero === 'i64' ? 0n : 0)
        : e.kind === 'enum' ? (e.zero === 'u64' || e.zero === 'i64' ? 0n : 0) : undefined;
      if (e && !pointer && e.kind === 'prim' && CONVERT[e.zero]) convert = CONVERT[e.zero];
    }
  } catch (e) { if (!(e instanceof L.LayoutError)) throw e; if (pointer) zero = null; }
  // T(const T&)
  const copyValue = v => {
    if (pointer) return v;
    // a scalar is converted to T as an initialisation in C++ does (uint8_t wraps, float rounds, 64-bit is a BigInt)
    if (!isObject(v)) return convert && v !== null && v !== undefined ? convert(v) : v;
    if (typeof v.clone === 'function') return v.clone();
    return L.nameOf(v.constructor) !== null ? L.cloneOf(v) : v;
  };
  const info = Object.freeze({type: T, size, align, known, pointer, declarations: L.declarations(),
    // new (ptr) T(args...)
    construct: (...args) => {
      if (pointer) return args.length ? args[0] : null;
      if (cls) return args.length === 1 && args[0] instanceof cls ? copyValue(args[0]) : new cls(...args);
      if (!args.length) return zero;
      return copyValue(args[0]);
    },
    copy: copyValue});
  infoCache.set(T, info);
  return info;
}

module.exports = {equals, less, copy, destroy, moveFrom, assign, construct, place, pointerTo, memberPtr, offsetPtr, memset, typeInfo};
