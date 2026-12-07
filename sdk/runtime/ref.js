'use strict';
// Pointer and reference stand-ins for the 1:1 translation of RED4ext.SDK.
//
// C++ passes `T*` / `T&` out-parameters, takes addresses of variables and walks arrays with pointers; JS has none
// of that. Two small classes stand in:
//   Ref  - a pointer to one variable: `T x; f(&x);` becomes `const x = new Ref(); f(x); x.value`.
//   Ptr  - a pointer into an array (`T* p = entries + i`): an (array, index) pair with pointer arithmetic.
//
// `void*` that points to a value. The SDK passes values around as `void*` (rtti::IType::Assign,
// CProperty::GetValue, placement new). In JS such a pointer is one of:
//   - the object itself, when the value is a class instance (`IScriptable*` and a `void*` to it are one object);
//   - a slot: Ref, Ptr, ptrTo(obj, key) or a MemoryBlock, whose `value` is the value. Scalars (numbers, BigInt,
//     bool) can only be pointed to through a slot.
// deref(p) reads through either form; isSlot(p) tells them apart.

const SLOT = Symbol('RED4ext.slot');

class Ref {
  constructor(value = null) { this.value = value; }
}
Ref.prototype[SLOT] = true;

/** `&obj.key` : a pointer to a member (or to an array element by index); reads and writes that property. */
class MemberRef {
  constructor(object, key) {
    this.object = object;
    this.key = key;
  }
  get value() { return this.object[this.key]; }
  set value(v) { this.object[this.key] = v; }
}
MemberRef.prototype[SLOT] = true;

const ptrTo = (obj, key) => new MemberRef(obj, key);

class Ptr {
  constructor(array, index = 0) {
    this.array = array;
    this.index = index;
  }
  /** *p */
  get value() { return this.array[this.index]; }
  set value(v) { this.array[this.index] = v; }
  /** p[i] */
  at(i) { return this.array[this.index + i]; }
  set(i, v) { this.array[this.index + i] = v; }
  /** p + n */
  add(n) { return new Ptr(this.array, this.index + n); }
  /** p - n (a pointer) or p - q (the distance, when q is a Ptr into the same array) */
  sub(other) {
    if (typeof other === 'number') return new Ptr(this.array, this.index - other);
    if (!(other instanceof Ptr) || other.array !== this.array) throw TypeError('Pointer difference needs two pointers into the same array');
    return this.index - other.index;
  }
  /** ++p / --p */
  inc() { this.index++; return this; }
  dec() { this.index--; return this; }
  eq(o) { return o instanceof Ptr && o.array === this.array && o.index === this.index; }
  ne(o) { return !this.eq(o); }
  lt(o) { return this.index < o.index; }
  le(o) { return this.index <= o.index; }
  gt(o) { return this.index > o.index; }
  ge(o) { return this.index >= o.index; }
  clone() { return new Ptr(this.array, this.index); }
}
Ptr.prototype[SLOT] = true;

/** `&array[index]` */
const ptrAt = (array, index) => new Ptr(array, index);

const isRef = x => x !== null && typeof x === 'object' && 'value' in x;

/** true for a pointer that designates a slot (variable, array element, member, memory block) and not an object. */
const isSlot = p => p !== null && typeof p === 'object' && p[SLOT] === true;

/**
 * true for a pointer with arithmetic (`p + n`, `p[i]`, `p - q`): a Ptr (array + index) or a bytes.BytePtr (bytes +
 * offset). Both offer value, at(i), set(i, v), add(n), sub(x), inc(), dec(), eq / ne / lt / le / gt / ge and clone().
 */
const isPointer = p => isSlot(p) && typeof p.add === 'function' && typeof p.at === 'function' && typeof p.clone === 'function';

/** `*static_cast<T*>(p)` for a `void*` that points to a value: the content of a slot, or the object itself. */
const deref = p => isSlot(p) ? p.value : p;

/** `*static_cast<T*>(p) = v` for a scalar or a pointer value: p must be a slot. */
function store(p, v) {
  if (!isSlot(p)) throw new TypeError('A value can only be written through a slot (Ref, Ptr, ptrTo, MemoryBlock), not through an object pointer');
  p.value = v;
}

// A pointer whose low bits carry flags (`reinterpret_cast<uintptr_t>(p) | flags`). A JS reference has no bits to
// spare, so the tagged pointer is a small object that holds both.
class TaggedPointer {
  constructor(pointer, bits) {
    this.pointer = pointer;
    this.bits = BigInt(bits);
    Object.freeze(this);
  }
}
/** `uintptr_t(p) | bits` */
const tagPointer = (p, bits) => {
  const all = (p instanceof TaggedPointer ? p.bits : 0n) | BigInt(bits);
  const pointer = p instanceof TaggedPointer ? p.pointer : p;
  return all === 0n ? pointer : new TaggedPointer(pointer, all);
};
/** `uintptr_t(p) & bits` for flag bits: the flags that are set */
const pointerBits = (p, bits) => p instanceof TaggedPointer ? p.bits & BigInt(bits) : 0n;
/** `reinterpret_cast<T*>(uintptr_t(p) & ~flagBits)`: the pointer without its flags */
const untagPointer = p => p instanceof TaggedPointer ? p.pointer : p;

/** Values between two pointers into the same array: [first, last). */
function* range(first, last) {
  if (first.array !== last.array) throw TypeError('Iterator range needs two pointers into the same array');
  for (let i = first.index; i < last.index; i++) yield first.array[i];
}

module.exports = {SLOT, Ref, MemberRef, Ptr, ptrTo, ptrAt, isRef, isSlot, isPointer, deref, store, TaggedPointer, tagPointer, pointerBits, untagPointer, range};
