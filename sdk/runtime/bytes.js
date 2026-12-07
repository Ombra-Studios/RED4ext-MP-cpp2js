'use strict';
// Raw bytes for the 1:1 translation of RED4ext.SDK.
//
// Part of the SDK reinterprets raw memory: RawBuffer::data, CurveBuffer<T>, TDataBuffer<T>, the buffer views, the
// flat values of TweakDB. A JS runtime cannot touch game memory, but memory that the translation allocates itself
// can have real bytes: a MemoryBlock reserves a zero-filled Uint8Array on first use, and any typed array is bytes
// too. This module reads and writes C++ values in such bytes (little-endian, MSVC x64 layout):
//   BytePtr          `T* p = reinterpret_cast<T*>(memory + offset)`: a typed pointer into bytes. *p is `value`,
//                    p[i] is at(i) / set(i, v), p + n is add(n), reinterpret_cast<U*>(p) is cast(U).
//   view(T, pointer) `*reinterpret_cast<T*>(pointer)` for a translated struct: an object of that class whose
//                    members read and write the bytes. No constructor runs, as with a cast.
//   bytesOf(pointer) the {bytes, offset} behind a pointer, or an error when the pointer is a plain JS object.
// A pointer value cannot be stored in bytes: pointer members are kept beside the buffer (memory.storePointer),
// so they survive only inside this JS runtime.
const L = require('./layout.js');
const {MemoryBlock, storePointer, loadPointer, copyBytes} = require('./memory.js');
const {SLOT, Ptr} = require('./ref.js');

const BYTES = Symbol('RED4ext.bytes');   // on a struct view: the Uint8Array behind it
const OFFSET = Symbol('RED4ext.offset'); // on a struct view: where the struct starts in those bytes
const LAYOUT = Symbol('RED4ext.layout'); // on the prototype of a struct view: its layout

const dataViews = new WeakMap(); // ArrayBuffer -> DataView
const dv = bytes => {
  let d = dataViews.get(bytes.buffer);
  if (!d) dataViews.set(bytes.buffer, d = new DataView(bytes.buffer));
  return d;
};

// [size, read(dataView, absoluteOffset), write(dataView, absoluteOffset, value)] per primitive kind of layout.js
const big = v => typeof v === 'bigint' ? v : typeof v === 'boolean' ? (v ? 1n : 0n) : BigInt(Math.trunc(Number(v)));
const RW = {
  bool: [1, (d, o) => d.getUint8(o) !== 0, (d, o, v) => d.setUint8(o, v ? 1 : 0)],
  i8: [1, (d, o) => d.getInt8(o), (d, o, v) => d.setInt8(o, Number(v))],
  u8: [1, (d, o) => d.getUint8(o), (d, o, v) => d.setUint8(o, Number(v))],
  i16: [2, (d, o) => d.getInt16(o, true), (d, o, v) => d.setInt16(o, Number(v), true)],
  u16: [2, (d, o) => d.getUint16(o, true), (d, o, v) => d.setUint16(o, Number(v), true)],
  i32: [4, (d, o) => d.getInt32(o, true), (d, o, v) => d.setInt32(o, Number(v), true)],
  u32: [4, (d, o) => d.getUint32(o, true), (d, o, v) => d.setUint32(o, Number(v), true)],
  f32: [4, (d, o) => d.getFloat32(o, true), (d, o, v) => d.setFloat32(o, Number(v), true)],
  f64: [8, (d, o) => d.getFloat64(o, true), (d, o, v) => d.setFloat64(o, Number(v), true)],
  i64: [8, (d, o) => d.getBigInt64(o, true), (d, o, v) => d.setBigInt64(o, BigInt.asIntN(64, big(v)), true)],
  u64: [8, (d, o) => d.getBigUint64(o, true), (d, o, v) => d.setBigUint64(o, BigInt.asUintN(64, big(v)), true)],
};
const TYPED = {u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array, f64: Float64Array,
  u64: BigUint64Array, i64: BigInt64Array};
const UNIT = {1: 'u8', 2: 'u16', 4: 'u32', 8: 'u64'};

/** The bytes behind a `void*`: {bytes: Uint8Array, offset}. Throws when the pointer has no bytes. */
function bytesOf(pointer) {
  if (pointer instanceof MemoryBlock) return {bytes: pointer.bytes, offset: 0};
  if (pointer instanceof BytePtr) return {bytes: pointer.bytes, offset: pointer.offset};
  if (pointer instanceof Uint8Array) return {bytes: pointer, offset: 0};
  if (ArrayBuffer.isView(pointer)) return {bytes: new Uint8Array(pointer.buffer, pointer.byteOffset, pointer.byteLength), offset: 0};
  if (pointer instanceof ArrayBuffer) return {bytes: new Uint8Array(pointer), offset: 0};
  if (pointer instanceof Ptr && ArrayBuffer.isView(pointer.array)) {
    const a = pointer.array;
    return {bytes: new Uint8Array(a.buffer, a.byteOffset, a.byteLength), offset: pointer.index * a.BYTES_PER_ELEMENT};
  }
  if (pointer !== null && typeof pointer === 'object' && pointer[BYTES]) return {bytes: pointer[BYTES], offset: pointer[OFFSET]};
  throw new TypeError('This pointer has no bytes behind it: only a MemoryBlock, a typed array, a BytePtr or a struct view can be reinterpreted');
}
const hasBytes = pointer => { try { bytesOf(pointer); return true; } catch (e) { if (e instanceof TypeError) return false; throw e; } };

// ---------------------------------------------------------------------------------------------------------------
// Typed values
// ---------------------------------------------------------------------------------------------------------------
const typeCache = new Map();
// What a C++ type is for reading: {kind: 'prim'|'ptr'|'struct'|'opaque', size, zero?, layout?}
function typeOf(T) {
  if (T !== null && typeof T === 'object' && T.kind) return T;
  const hit = typeCache.get(T);
  if (hit) return hit;
  let t;
  if (typeof T === 'function') t = {kind: 'struct', layout: L.layoutOf(T), size: L.sizeOf(T), cls: T};
  else {
    const node = L.parseType(String(T));
    if (node.ptr || node.ref || node.fnptr) t = {kind: 'ptr', size: 8};
    else if (node.name === 'void') t = {kind: 'prim', zero: 'u8', size: 1}; // void* arithmetic counts bytes (as the SDK does through uint8_t*)
    else {
      const e = L.resolve(node.name);
      if (!e) throw new L.LayoutError('Unknown type ' + T);
      if (e.kind === 'prim') t = e.zero === 'ptr' ? {kind: 'ptr', size: 8} : {kind: 'prim', zero: e.zero, size: e.size};
      else if (e.kind === 'enum') t = {kind: 'prim', zero: enumKind(e), size: e.size};
      else if (e.kind === 'struct') { const lay = L.layoutOf(String(T)); t = {kind: 'struct', layout: lay, size: lay.size, cls: L.instantiate(e.cls, node) || null}; }
      else t = {kind: 'opaque', size: L.sizeOf(String(T))};
    }
  }
  if (!(t.layout && t.layout.provisional)) typeCache.set(T, t); // a layout with undeclared members is looked up again later
  return t;
}
function enumKind(e) {
  const u = e.underlying ? L.resolve(e.underlying) : null;
  if (u && u.kind === 'prim' && RW[u.zero]) return u.zero;
  return {1: 'i8', 2: 'i16', 4: 'i32', 8: 'i64'}[e.size] || 'i32';
}

/** `*reinterpret_cast<T*>(bytes + offset)` as an rvalue for scalars and as a view (a reference) for structs. */
function read(T, bytes, offset) {
  const t = typeOf(T);
  if (offset < 0 || offset + t.size > bytes.byteLength) throw new RangeError('Read of ' + t.size + ' bytes at ' + offset + ' is outside a buffer of ' + bytes.byteLength + ' bytes');
  if (t.kind === 'prim') return RW[t.zero][1](dv(bytes), bytes.byteOffset + offset);
  if (t.kind === 'ptr') return loadPointer(bytes, offset);
  if (t.kind === 'struct') return viewOfLayout(t.layout, bytes, offset, t.cls);
  return bytes.subarray(offset, offset + t.size);
}

/** `*reinterpret_cast<T*>(bytes + offset) = value` */
function write(T, bytes, offset, value) {
  const t = typeOf(T);
  if (offset < 0 || offset + t.size > bytes.byteLength) throw new RangeError('Write of ' + t.size + ' bytes at ' + offset + ' is outside a buffer of ' + bytes.byteLength + ' bytes');
  if (t.kind === 'prim') RW[t.zero][2](dv(bytes), bytes.byteOffset + offset, value);
  else if (t.kind === 'ptr') storePointer(bytes, offset, value);
  else if (t.kind === 'struct') assignFields(viewOfLayout(t.layout, bytes, offset, t.cls), value);
  else {
    const src = bytesOf(value);
    copyBytes(bytes, offset, src.bytes, src.offset, t.size);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Struct views
// ---------------------------------------------------------------------------------------------------------------
const protos = new WeakMap(); // layout -> Map(class -> prototype with one accessor per member)

// Every member of a layout with its offset from the start of the object, base classes first.
function flatten(lay, base, out) {
  lay.bases.forEach((b, k) => { if (b && !b.empty) flatten(b, base + (lay.baseOffsets[k] || 0), out); });
  for (const f of lay.fields) if (f.name) out.push([f, base]);
  return out;
}

function accessor(f, base) {
  const at = base + f.offset;
  if (f.fields) {
    // anonymous struct / union: an object with accessors for its members (their offsets are already absolute)
    const proto = {};
    for (const s of f.fields) if (s.name) Object.defineProperty(proto, s.name, Object.assign(accessor(s, base), {enumerable: true}));
    return {
      get() { const o = Object.create(proto); o[BYTES] = this[BYTES]; o[OFFSET] = this[OFFSET]; return o; },
      set(v) { const o = Object.create(proto); o[BYTES] = this[BYTES]; o[OFFSET] = this[OFFSET]; for (const s of f.fields) if (s.name && v && s.name in v) o[s.name] = v[s.name]; },
    };
  }
  let node = null;
  try { node = L.parseType(f.type); } catch (_) { /* opaque below */ }
  const e = f.entry;
  const pointer = node && (node.ptr || node.ref || node.fnptr) || (e && e.kind === 'prim' && e.zero === 'ptr');
  const count = node && node.count !== null ? Math.max(1, Math.round(f.size / elementSize(f, e, pointer))) : null;
  if (f.unresolved || !node || !e) {
    return {get() { return this[BYTES].subarray(this[OFFSET] + at, this[OFFSET] + at + f.size); }, set(v) { this[BYTES].set(bytesOf(v).bytes.subarray(0, f.size), this[OFFSET] + at); }};
  }
  // bit-field: read the unit, pick the bits
  if (f.bits !== null && f.bits !== undefined && (e.kind === 'prim' || e.kind === 'enum')) {
    const unit = UNIT[f.size], bits = f.bits, shift = f.bitOffset || 0;
    const isBool = e.zero === 'bool';
    if (f.size === 8) {
      const mask = (1n << BigInt(bits)) - 1n;
      return {
        get() { const v = (RW.u64[1](dv(this[BYTES]), this[BYTES].byteOffset + this[OFFSET] + at) >> BigInt(shift)) & mask; return bits <= 32 ? Number(v) : v; },
        set(v) {
          const d = dv(this[BYTES]), o = this[BYTES].byteOffset + this[OFFSET] + at;
          const cur = RW.u64[1](d, o);
          RW.u64[2](d, o, (cur & ~(mask << BigInt(shift))) | ((big(v) & mask) << BigInt(shift)));
        },
      };
    }
    const mask = bits >= 32 ? 0xFFFFFFFF : (1 << bits) - 1;
    return {
      get() { const v = (RW[unit][1](dv(this[BYTES]), this[BYTES].byteOffset + this[OFFSET] + at) >>> shift) & mask; return isBool ? v !== 0 : v >>> 0; },
      set(v) {
        const d = dv(this[BYTES]), o = this[BYTES].byteOffset + this[OFFSET] + at;
        const cur = RW[unit][1](d, o);
        const n = typeof v === 'boolean' ? (v ? 1 : 0) : Number(v);
        RW[unit][2](d, o, ((cur & ~(mask << shift)) | ((n & mask) << shift)) >>> 0);
      },
    };
  }
  const elem = pointer ? {kind: 'ptr', size: 8}
    : e.kind === 'prim' ? {kind: 'prim', zero: e.zero, size: e.size}
    : e.kind === 'enum' ? {kind: 'prim', zero: enumKind(e), size: e.size}
    : e.kind === 'struct' && f.layout ? {kind: 'struct', layout: f.layout, size: f.layout.size}
    : {kind: 'opaque', size: count ? f.size / count : f.size};
  if (count === null) {
    return {get() { return read(elem, this[BYTES], this[OFFSET] + at); }, set(v) { write(elem, this[BYTES], this[OFFSET] + at, v); }};
  }
  // array member: a typed array over the bytes when the elements are aligned scalars, otherwise a typed pointer
  return {
    get() {
      const bytes = this[BYTES], o = this[OFFSET] + at;
      const C = elem.kind === 'prim' ? TYPED[elem.zero] : null;
      if (C && (bytes.byteOffset + o) % C.BYTES_PER_ELEMENT === 0) return new C(bytes.buffer, bytes.byteOffset + o, count);
      return new BytePtr(bytes, elem, o, count);
    },
    set(v) {
      const p = new BytePtr(this[BYTES], elem, this[OFFSET] + at, count);
      for (let i = 0; i < count; i++) p.set(i, typeof v.at === 'function' && !Array.isArray(v) && !ArrayBuffer.isView(v) ? v.at(i) : v[i]);
    },
  };
}
function elementSize(f, e, pointer) {
  if (pointer) return 8;
  if (e && (e.kind === 'prim' || e.kind === 'enum' || e.kind === 'opaque')) return e.size;
  if (f.layout) return f.layout.size;
  return f.size;
}

function protoOf(lay, cls) {
  cls = cls || lay.entry.cls || null;
  let byCls = protos.get(lay);
  if (!byCls) protos.set(lay, byCls = new Map());
  let proto = byCls.get(cls);
  if (!proto) {
    proto = Object.create(cls ? cls.prototype : Object.prototype);
    for (const [f, base] of flatten(lay, 0, [])) Object.defineProperty(proto, f.name, Object.assign(accessor(f, base), {enumerable: true, configurable: true}));
    proto[LAYOUT] = lay;
    byCls.set(cls, proto);
  }
  return proto;
}

function viewOfLayout(lay, bytes, offset, cls) {
  const v = Object.create(protoOf(lay, cls));
  v[BYTES] = bytes;
  v[OFFSET] = offset;
  return v;
}

/** `*reinterpret_cast<T*>(pointer + byteOffset)`: T is a translated class or a C++ type spelling of a struct. */
function view(T, pointer, byteOffset = 0) {
  const t = typeOf(T);
  if (t.kind !== 'struct') throw new TypeError('view() is for structs; read a scalar through a BytePtr');
  const {bytes, offset} = bytesOf(pointer);
  if (offset + byteOffset + t.size > bytes.byteLength) throw new RangeError('A ' + t.layout.name + ' (' + t.size + ' bytes) does not fit at ' + (offset + byteOffset) + ' in a buffer of ' + bytes.byteLength + ' bytes');
  return viewOfLayout(t.layout, bytes, offset + byteOffset, t.cls);
}

/** Member-wise `dst = src` between two objects of one struct (either may be a view). */
function assignFields(dst, src) {
  const lay = dst[LAYOUT] || L.layoutOf(dst.constructor);
  for (const [f] of flatten(lay, 0, [])) dst[f.name] = src[f.name];
  return dst;
}

/** A copy of a struct that no longer refers to the bytes (`T value = *p;`): clone() or the implicit copy. */
const detach = v => v === null || typeof v !== 'object' ? v : typeof v.clone === 'function' ? v.clone() : L.cloneOf(v);

// ---------------------------------------------------------------------------------------------------------------
// Typed pointers
// ---------------------------------------------------------------------------------------------------------------
class BytePtr {
  /**
   * `reinterpret_cast<T*>(pointer) + byteOffset bytes`. `type` is a C++ spelling ('float', 'CName', 'void') or a
   * translated class; `count` (optional) is the number of elements, for iteration and toArray().
   */
  constructor(pointer, type = 'uint8_t', byteOffset = 0, count = null) {
    const b = pointer instanceof Uint8Array ? {bytes: pointer, offset: 0} : bytesOf(pointer);
    this.bytes = b.bytes;
    this.offset = b.offset + byteOffset;
    this.type = typeOf(type);
    this.length = count;
  }
  /** *p */
  get value() { return read(this.type, this.bytes, this.offset); }
  set value(v) { write(this.type, this.bytes, this.offset, v); }
  /** p[i] */
  at(i) { return read(this.type, this.bytes, this.offset + i * this.type.size); }
  set(i, v) { write(this.type, this.bytes, this.offset + i * this.type.size, v); }
  /** p + n */
  add(n) { return new BytePtr(this.bytes, this.type, this.offset + n * this.type.size); }
  /** p - n (a pointer) or p - q (the distance in elements) */
  sub(other) {
    if (typeof other === 'number') return this.add(-other);
    if (!(other instanceof BytePtr) || other.bytes.buffer !== this.bytes.buffer) throw new TypeError('Pointer difference needs two pointers into the same buffer');
    return ((this.bytes.byteOffset + this.offset) - (other.bytes.byteOffset + other.offset)) / this.type.size;
  }
  inc() { this.offset += this.type.size; return this; }
  dec() { this.offset -= this.type.size; return this; }
  /** reinterpret_cast<U*>(p) */
  cast(type) { return new BytePtr(this.bytes, type, this.offset); }
  /** reinterpret_cast<U*>(reinterpret_cast<uintptr_t>(p) + n) */
  addBytes(n, type) { return new BytePtr(this.bytes, type === undefined ? this.type : type, this.offset + Number(n)); }
  address() { return this.bytes.byteOffset + this.offset; }
  eq(o) { return o instanceof BytePtr && o.bytes.buffer === this.bytes.buffer && o.address() === this.address(); }
  ne(o) { return !this.eq(o); }
  lt(o) { return this.address() < o.address(); }
  le(o) { return this.address() <= o.address(); }
  gt(o) { return this.address() > o.address(); }
  ge(o) { return this.address() >= o.address(); }
  clone() { return new BytePtr(this.bytes, this.type, this.offset, this.length); }
  /** The first `count` elements (scalars by value, structs as views). */
  toArray(count = this.length) {
    if (count === null || count === undefined) throw new TypeError('BytePtr.toArray needs a count');
    return Array.from({length: count}, (_, i) => this.at(i));
  }
  *[Symbol.iterator]() { if (this.length === null) throw new TypeError('This pointer has no element count'); for (let i = 0; i < this.length; i++) yield this.at(i); }
}
BytePtr.prototype[SLOT] = true;

/** `reinterpret_cast<T*>(reinterpret_cast<uintptr_t>(pointer) + byteOffset)` */
const ptr = (pointer, type, byteOffset = 0, count = null) => new BytePtr(pointer, type, byteOffset, count);

/** std::copy(first, first + count, dest) between typed pointers of one element type (memmove semantics for scalars). */
function copy(first, count, dest) {
  if (first.type.kind === 'struct') {
    const values = Array.from({length: count}, (_, i) => detach(first.at(i)));
    values.forEach((v, i) => dest.set(i, v));
    return dest.add(count);
  }
  copyBytes(dest.bytes, dest.offset, first.bytes, first.offset, count * first.type.size);
  return dest.add(count);
}

/** std::copy_backward(first, first + count, destEnd): the copy ends at destEnd */
const copyBackward = (first, count, destEnd) => { copy(first, count, destEnd.sub(count)); return destEnd.sub(count); };

/**
 * A `void*` seen as a `T*`: a pointer into bytes (a BytePtr of any type, a typed array, a memory block that has
 * bytes) becomes a BytePtr of T; any other pointer (an object, a slot) is returned as it is.
 */
function typed(pointer, T) {
  if (pointer instanceof BytePtr) return pointer.cast(T);
  if (ArrayBuffer.isView(pointer)) return new BytePtr(pointer, T);
  return pointer;
}

/** std::fill(first, first + count, value) */
function fill(first, count, value) {
  for (let i = 0; i < count; i++) first.set(i, value);
}

module.exports = {BYTES, OFFSET, BytePtr, ptr, typed, bytesOf, hasBytes, read, write, view, assignFields, detach, copy, copyBackward, fill};
