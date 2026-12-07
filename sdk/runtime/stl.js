'use strict';
// The pieces of the C++ standard library that the translated SDK needs with their exact behaviour.
//
//   StdSet / StdMap  std::set / std::map: kept sorted by key (std::less: `<`), iterated in that order. An
//                    iterator is an index: begin() is 0, end() is size(), and erasing at an index leaves the index
//                    on the next element, as `it = m.erase(it)` does.
//   OStream          the formatting state of a std::ostream: std::hex and std::uppercase stay until unsetf(),
//                    std::setw applies to the next item only, std::setfill stays. Items are written with out(),
//                    one argument per `<<`.
// Unordered containers (std::unordered_map / std::unordered_set) are JS Map / Set in the translation: their C++
// iteration order is unspecified, so code that is correct in C++ cannot depend on it.

const lessDefault = (a, b) => a < b;

// First index whose key is not less than `key`.
function lowerBound(keys, key, less) {
  let lo = 0, hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (less(keys[mid], key)) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** std::set<T, Compare> */
class StdSet {
  constructor(less = lessDefault) {
    this.less = less;
    this.items = [];
  }
  /** emplace / insert: {first: index of the element, second: true when it was inserted} */
  emplace(value) {
    const at = lowerBound(this.items, value, this.less);
    if (at < this.items.length && !this.less(value, this.items[at])) return {first: at, second: false};
    this.items.splice(at, 0, value);
    return {first: at, second: true};
  }
  insert(value) { return this.emplace(value); }
  /** find: the index of the element, or end() */
  find(value) {
    const at = lowerBound(this.items, value, this.less);
    return at < this.items.length && !this.less(value, this.items[at]) ? at : this.items.length;
  }
  count(value) { return this.find(value) === this.items.length ? 0 : 1; }
  contains(value) { return this.count(value) === 1; }
  /** erase(key): the number of elements removed */
  erase(value) {
    const at = this.find(value);
    if (at === this.items.length) return 0;
    this.items.splice(at, 1);
    return 1;
  }
  /** erase(iterator): the index of the element that follows */
  eraseAt(index) { this.items.splice(index, 1); return index; }
  at(index) { return this.items[index]; }
  begin() { return 0; }
  end() { return this.items.length; }
  size() { return this.items.length; }
  empty() { return this.items.length === 0; }
  clear() { this.items.length = 0; }
  [Symbol.iterator]() { return this.items.slice()[Symbol.iterator](); }
}

/** std::map<K, V, Compare> */
class StdMap {
  constructor(less = lessDefault) {
    this.less = less;
    this.keys = [];
    this.values = [];
  }
  /** emplace(key, value): never replaces; {first: index, second: true when it was inserted} */
  emplace(key, value) {
    const at = lowerBound(this.keys, key, this.less);
    if (at < this.keys.length && !this.less(key, this.keys[at])) return {first: at, second: false};
    this.keys.splice(at, 0, key);
    this.values.splice(at, 0, value);
    return {first: at, second: true};
  }
  /** `m[key] = value` */
  set(key, value) {
    const r = this.emplace(key, value);
    if (!r.second) this.values[r.first] = value;
    return this;
  }
  /** `m[key]` read: an element that does not exist is inserted with `defaultValue` first, as operator[] does. */
  subscript(key, defaultValue) { return this.values[this.emplace(key, defaultValue).first]; }
  /** find: the index of the element, or end() */
  find(key) {
    const at = lowerBound(this.keys, key, this.less);
    return at < this.keys.length && !this.less(key, this.keys[at]) ? at : this.keys.length;
  }
  count(key) { return this.find(key) === this.keys.length ? 0 : 1; }
  contains(key) { return this.count(key) === 1; }
  /** at(key): std::out_of_range when there is no such element */
  at(key) {
    const at = this.find(key);
    if (at === this.keys.length) throw new RangeError('invalid map<K, T> key');
    return this.values[at];
  }
  /** it->first / it->second for the iterator `index` */
  keyAt(index) { return this.keys[index]; }
  valueAt(index) { return this.values[index]; }
  /** erase(key): the number of elements removed */
  erase(key) {
    const at = this.find(key);
    if (at === this.keys.length) return 0;
    this.eraseAt(at);
    return 1;
  }
  /** erase(iterator): the index of the element that follows */
  eraseAt(index) { this.keys.splice(index, 1); this.values.splice(index, 1); return index; }
  begin() { return 0; }
  end() { return this.keys.length; }
  size() { return this.keys.length; }
  empty() { return this.keys.length === 0; }
  clear() { this.keys.length = 0; this.values.length = 0; }
  /** [key, value] pairs in key order (a snapshot: the map may change while it is walked) */
  [Symbol.iterator]() { return this.keys.map((k, i) => [k, this.values[i]])[Symbol.iterator](); }
}

// ---------------------------------------------------------------------------------------------------------------
// std::ostream formatting
// ---------------------------------------------------------------------------------------------------------------
/** std::ios flags that the SDK uses */
const ios = Object.freeze({hex: 1, uppercase: 2});
/** std::hex / std::uppercase / std::endl */
const hex = Object.freeze({manipulator: 'hex'});
const uppercase = Object.freeze({manipulator: 'uppercase'});
const endl = Object.freeze({manipulator: 'endl'});
/** std::setw(n) / std::setfill(c) */
const setw = n => Object.freeze({manipulator: 'setw', value: n});
const setfill = c => Object.freeze({manipulator: 'setfill', value: c});

/** std::ostringstream: out(a, b, c) is `o << a << b << c`. */
class OStream {
  constructor() {
    this.text = '';
    this.flags = 0;   // ios.hex | ios.uppercase
    this.width = 0;   // std::setw: used by the next item, then reset
    this.fill = ' ';  // std::setfill
  }
  out(...items) {
    for (const item of items) this.put(item);
    return this;
  }
  put(item) {
    if (item !== null && typeof item === 'object' && item.manipulator) {
      if (item === hex) this.flags |= ios.hex;
      else if (item === uppercase) this.flags |= ios.uppercase;
      else if (item === endl) this.text += '\n';
      else if (item.manipulator === 'setw') this.width = item.value;
      else if (item.manipulator === 'setfill') this.fill = item.value;
      return this;
    }
    let s;
    if (typeof item === 'number' || typeof item === 'bigint') {
      if (typeof item === 'number' && !Number.isInteger(item)) throw new TypeError('OStream.out: only integers are formatted (got ' + item + ')');
      if (this.flags & ios.hex) {
        // a negative value prints the bits of its 64-bit two's complement, as an integer type does in hex
        const v = BigInt(item);
        s = (v < 0n ? BigInt.asUintN(64, v) : v).toString(16);
        if (this.flags & ios.uppercase) s = s.toUpperCase();
      } else s = String(item);
    } else s = String(item);
    if (this.width > s.length) s = this.fill.repeat(this.width - s.length) + s; // right-adjusted, the default
    this.width = 0;
    this.text += s;
    return this;
  }
  /** o.unsetf(std::ios::hex | std::ios::uppercase) */
  unsetf(mask) { this.flags &= ~mask; }
  str() { return this.text; }
}

module.exports = {StdSet, StdMap, OStream, ios, hex, uppercase, endl, setw, setfill};
