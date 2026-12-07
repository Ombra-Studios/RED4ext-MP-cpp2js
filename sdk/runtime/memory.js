'use strict';
// Memory blocks for the 1:1 translation of RED4ext.SDK.
//
// C++ allocators hand out raw memory that containers then treat as arrays of T. JS has no raw memory: the storage
// of a translated container is a JS array. A MemoryBlock stands for one allocation (its size and alignment, for
// the allocator's bookkeeping); bind() ties the JS storage to its block so that `allocator->Free(pointer)` can be
// called with the storage, as C++ calls it with the pointer.
//
// A MemoryBlock is also a slot (see ref.js): `new (memory) T()` stores the constructed object in `memory.value`,
// and `static_cast<T*>(memory)` is `deref(memory)`.
// It can also be addressed by byte offset: `at(offset)` is the slot of whatever is stored that many bytes into
// the block (`reinterpret_cast<T*>(uintptr_t(memory) + offset)`). An object stored in such a slot is "placed": the
// block remembers where it lives, so that `uintptr_t(object) - uintptr_t(memory)` has an answer (offsetIn).
// BlockAddress is `uintptr_t(memory) + offset` as a value, for code that does arithmetic on addresses.
const {SLOT, MemberRef} = require('./ref.js');

class MemoryBlock {
  constructor(size, alignment, owner) {
    this.size = Number(size);
    this.alignment = alignment || 8;
    this.owner = owner || null; // the allocator storage that produced it
    this.freed = false;
    this.value = undefined;     // the object constructed in this memory, if any
    this.cells = null;          // values stored at byte offsets of this memory (created by at())
    this.raw = null;            // the bytes of this memory (created by the bytes getter)
  }
  /** The bytes of this memory, zero-filled, reserved on first use (see bytes.js). */
  get bytes() {
    if (!this.raw) this.raw = new Uint8Array(this.size);
    return this.raw;
  }
  /** A slot for the value that lives `offset` bytes into this memory. */
  at(offset) {
    if (!this.cells) this.cells = Object.create(null);
    return new BlockSlot(this, Number(offset));
  }
}
MemoryBlock.prototype[SLOT] = true;

const placements = new WeakMap(); // object -> Map(block -> offset)
function place(object, block, offset) {
  if (object === null || (typeof object !== 'object' && typeof object !== 'function')) return;
  let m = placements.get(object);
  if (!m) placements.set(object, m = new Map());
  m.set(block, offset);
}

/** The slot at a byte offset of a memory block. */
class BlockSlot extends MemberRef {
  constructor(block, offset) {
    super(block.cells, offset);
    this.block = block;
  }
  get value() { return this.object[this.key]; }
  set value(v) {
    this.object[this.key] = v;
    place(v, this.block, this.key);
  }
}

/** `uintptr_t(object) - uintptr_t(block)`: where an object placed in a block lives; null when it is not in that block. */
function offsetIn(object, block) {
  const m = object !== null && typeof object === 'object' ? placements.get(object) : null;
  return m && m.has(block) ? m.get(block) : null;
}

/** memcpy between two blocks: `count` bytes, with the values stored at offsets below `count` (they are shared, not cloned). */
function copyBlock(dst, src, count) {
  count = Number(count);
  if (!count || !src) return dst;
  if (src.raw) copyBytes(dst.bytes, 0, src.raw, 0, Math.min(count, src.size, dst.size));
  if (src.cells) {
    if (!dst.cells) dst.cells = Object.create(null);
    for (const k of Object.keys(src.cells)) {
      const offset = Number(k);
      if (offset < count) { dst.cells[offset] = src.cells[k]; place(src.cells[k], dst, offset); }
    }
  }
  return dst;
}

/** An address inside a memory block: `uintptr_t(block) + offset`. The base of a block counts as aligned to anything. */
class BlockAddress {
  constructor(block, offset = 0) {
    if (!(block instanceof MemoryBlock)) throw new TypeError('BlockAddress needs a MemoryBlock');
    this.block = block;
    this.offset = Number(offset);
    Object.freeze(this);
  }
  add(n) { return new BlockAddress(this.block, this.offset + Number(n)); }
  /** address - n (an address) or address - other (the distance in bytes, for two addresses in one block) */
  sub(other) {
    if (other instanceof BlockAddress) {
      if (other.block !== this.block) throw new TypeError('Address difference needs two addresses in the same block');
      return this.offset - other.offset;
    }
    return new BlockAddress(this.block, this.offset - Number(other));
  }
  alignUp(alignment) { const a = Number(alignment); return new BlockAddress(this.block, Math.ceil(this.offset / a) * a); }
  eq(o) { return o instanceof BlockAddress && o.block === this.block && o.offset === this.offset; }
  ne(o) { return !this.eq(o); }
  lt(o) { return this.sub(o) < 0; }
  le(o) { return this.sub(o) <= 0; }
  gt(o) { return this.sub(o) > 0; }
  ge(o) { return this.sub(o) >= 0; }
  /** reinterpret_cast<T*>(address): the slot of what lives there */
  slot() { return this.block.at(this.offset); }
}

const blocks = new WeakMap(); // JS storage -> MemoryBlock
// what can stand for a C++ object in memory: a JS object, or a function (a closure object)
const isStorage = v => v !== null && (typeof v === 'object' || typeof v === 'function');

/** `T* p = static_cast<T*>(result.memory)` : remembers which block backs a JS storage object. */
function bind(storage, block) {
  if (isStorage(storage) && block instanceof MemoryBlock) blocks.set(storage, block);
  return storage;
}

/** The block behind a pointer: the block itself, or the block bound to a JS storage object. null when unknown. */
function blockOf(pointer) {
  if (pointer instanceof MemoryBlock) return pointer;
  return isStorage(pointer) && blocks.get(pointer) || null;
}

// Pointers written into byte buffers (`*reinterpret_cast<void**>(&bytes[n]) = p`): bytes cannot hold a JS object,
// so the pointer is kept beside the buffer, by offset.
const pointersIn = new WeakMap(); // ArrayBuffer -> Map(absolute offset -> pointer)
function storePointer(view, offset, pointer) {
  const at = view.byteOffset + Number(offset);
  let m = pointersIn.get(view.buffer);
  if (!m) pointersIn.set(view.buffer, m = new Map());
  if (pointer === null || pointer === undefined) m.delete(at); else m.set(at, pointer);
}
function loadPointer(view, offset) {
  const m = pointersIn.get(view.buffer);
  const at = view.byteOffset + Number(offset);
  return m && m.has(at) ? m.get(at) : null;
}
/** memcpy / realloc of bytes that may hold pointers: copies `count` bytes and the pointers stored among them. */
function copyBytes(dst, dstOffset, src, srcOffset, count) {
  const m = pointersIn.get(src.buffer);
  const moved = [];
  if (m) for (const [at, p] of m) { const rel = at - src.byteOffset - srcOffset; if (rel >= 0 && rel < count) moved.push([rel, p]); }
  dst.set(src.subarray(srcOffset, srcOffset + count), dstOffset); // TypedArray.set copies through a temporary when the ranges overlap
  // pointers that lived in the overwritten range are gone, like their bytes
  const d = pointersIn.get(dst.buffer);
  if (d) for (const at of [...d.keys()]) { const rel = at - dst.byteOffset - dstOffset; if (rel >= 0 && rel < count) d.delete(at); }
  for (const [rel, p] of moved) storePointer(dst, dstOffset + rel, p);
}

// Identity of a JS object as a 64-bit "address", for code that hashes or orders pointers (HashMapHash<T*>,
// std::less<T*>). Addresses are handed out in creation order of first use, 16 bytes apart; null is 0.
const addresses = new WeakMap();
let nextAddress = 0x10000n;
function addressOf(object) {
  if (object === null || object === undefined) return 0n;
  if (typeof object !== 'object' && typeof object !== 'function') throw TypeError('addressOf expects an object');
  let a = addresses.get(object);
  if (a === undefined) { a = nextAddress; nextAddress += 0x10n; addresses.set(object, a); }
  return a;
}

/** memset over bytes that may hold pointers: the pointers stored in the range are dropped with their bytes. */
function fillBytes(dst, dstOffset, count, value = 0) {
  dst.fill(value & 0xFF, dstOffset, dstOffset + count);
  const d = pointersIn.get(dst.buffer);
  if (d) for (const at of [...d.keys()]) { const rel = at - dst.byteOffset - dstOffset; if (rel >= 0 && rel < count) d.delete(at); }
}

module.exports = {MemoryBlock, BlockSlot, BlockAddress, bind, blockOf, addressOf, offsetIn, copyBlock, storePointer, loadPointer, copyBytes, fillBytes};
