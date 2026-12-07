'use strict';
// Translated from RED4ext.SDK include/RED4ext/HashMap.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// template<typename K, typename T, typename Hasher = HashMapHash<K>> struct HashMap: an open hash table with a
// node pool and an index table. Nodes are JS objects in an array, the index table is a Uint32Array.
//   - `T*` results (Get, Emplace, Insert) are pointers to the value slot of a node: use `.value` to read or write.
//   - K, T and Hasher are optional: HashMap.of(K, T[, Hasher]) is HashMap<K, T, Hasher>. Without them the hasher
//     is picked from each key (HashMapHash.forValue) and sizeof(Node) counts as 0x18 (HashMap<uint64_t, void*>).
//   - A HashMap constructed without an allocator cannot allocate (upstream calls through a null vtable there).
// Copy constructor -> clone(), move constructor -> HashMap.movedFrom(aOther), operator= -> assign / moveAssign,
// destructor -> destroy().
const L = require('../runtime/layout.js');
const {u32, MASK64} = require('../runtime/ints.js');
const {bind, addressOf} = require('../runtime/memory.js');
const {ptrTo} = require('../runtime/ref.js');
const {equals, destroy, typeInfo} = require('../runtime/value.js');
const {FNV1a32} = require('./Hashing/FNV1a.js');
require('./Memory/Allocators.js');

// #pragma region HashMapHash
const specializations = new Map(); // class or C++ type spelling -> (aKey) => uint32_t
const le64 = v => { const b = new Uint8Array(8); for (let i = 0; i < 8; i++) b[i] = Number((v >> BigInt(8 * i)) & 0xFFn); return b; };
const hashUint32 = aKey => u32(aKey);                                    // return static_cast<uint32_t>(aKey);
const hashUint64 = aKey => FNV1a32(le64(BigInt(aKey) & MASK64), 8);      // FNV1a32(reinterpret_cast<const uint8_t*>(&aKey), sizeof(uint64_t))
const hashPointer = aKey => FNV1a32(le64(addressOf(aKey)), 8);           // FNV1a32(reinterpret_cast<const uint8_t*>(&aKey), sizeof(void*))

/**
 * template<typename T, typename enabled = void> struct HashMapHash
 * `HashMapHash(T)` is the call operator of HashMapHash<T>: a function (aKey) => uint32_t. T is a translated class
 * or a C++ type spelling. Like the primary template, a type without a specialisation is an error.
 */
function HashMapHash(T) {
  if (specializations.has(T)) return specializations.get(T);
  if (T === 'uint32_t') return hashUint32;
  if (T === 'uint64_t') return hashUint64;
  if (typeof T === 'string' && /\*\s*$/.test(T)) return hashPointer; // std::is_pointer_v<T>
  throw new TypeError('Please define a HashMapHash<T> specialization for your key type (' + (typeof T === 'function' ? T.name : T) + ')');
}
/** template<> struct HashMapHash<T> { uint32_t operator()(const T& aKey) const noexcept; }; */
HashMapHash.specialize = (T, fn) => { specializations.set(T, fn); };
/** JS only: the hasher for a key value when K is not given (number, BigInt, translated class instance, pointer). */
HashMapHash.forValue = aKey => {
  if (typeof aKey === 'number') return hashUint32;
  if (typeof aKey === 'bigint') return hashUint64;
  if (aKey !== null && typeof aKey === 'object') {
    for (let c = aKey.constructor; typeof c === 'function' && c !== Object; c = Object.getPrototypeOf(c)) if (specializations.has(c)) return specializations.get(c);
    return hashPointer;
  }
  throw new TypeError('Please define a HashMapHash<T> specialization for your key type (' + typeof aKey + ')');
};
// #pragma endregion

const INVALID_INDEX = 0xFFFFFFFF; // static_cast<uint32_t>(-1)

class Node {
  constructor(index) {
    this.next = 0;          // 00  uint32_t
    this.hashedKey = 0;     // 04  uint32_t
    this.key = undefined;   // 08  K
    this.value = undefined; // 10  T
    Object.defineProperty(this, 'index', {value: index}); // JS only: `node - nodeList.nodes`
  }
  /** node->~Node() */
  destroy() {
    destroy(this.key);
    destroy(this.value);
    this.key = undefined;
    this.value = undefined;
  }
}

class NodeList {
  constructor(aNodes = null, aCapacity = 0, aStride = 0x18) {
    this.nodes = aNodes;                           // 00  Node*
    this.capacity = aCapacity;                     // 08
    this.stride = aStride;                         // 0C - sizeof(Node)
    this.nextIdx = aNodes ? 0 : INVALID_INDEX;     // 10 - next available node index to write to
    this.size = 0;                                 // 14
  }

  GetNextAvailNode() {
    if (this.nextIdx === INVALID_INDEX) return null;

    if (this.size === this.nextIdx) {
      if (this.size + 1 < this.capacity) {
        ++this.size;
        return this.nodes[this.nextIdx++];
      } else {
        const node = this.nodes[this.nextIdx];
        this.nextIdx = INVALID_INDEX;
        return node;
      }
    } else {
      const node = this.nodes[this.nextIdx];
      this.nextIdx = node.next;
      return node;
    }
  }
}

const typed = new Map();

class HashMap {
  /** HashMap(Memory::IAllocator* aAllocator = nullptr) */
  constructor(aAllocator = null) {
    this.indexTable = null;   // 00  uint32_t*
    this.size = 0;            // 08
    this.capacity = 0;        // 0C
    this.nodeList = new NodeList(null, 0, this.constructor.NodeSize()); // 10
    // allocator = aAllocator ? *reinterpret_cast<uintptr_t*>(aAllocator) : 0;  (the allocator's vtable pointer)
    this.allocator = aAllocator || null; // 28  uintptr_t
  }

  /** HashMap<K, T, Hasher>: K and T are translated classes or C++ type spellings, Hasher a function (aKey) => uint32_t. */
  static of(K, T, Hasher) {
    K = L.canon(K); T = L.canon(T);
    if (typeof Hasher === 'string') Hasher = undefined; // a Hasher type spelled in a C++ type string: the default
    const key = [K, T, Hasher].map(x => typeof x === 'function' ? x.name : String(x)).join(', ');
    let bucket = typed.get(K);
    if (!bucket) typed.set(K, bucket = new Map());
    let byT = bucket.get(T);
    if (!byT) bucket.set(T, byT = new Map());
    if (!byT.has(Hasher)) {
      const name = 'HashMap<' + key.replace(/, undefined$/, '') + '>';
      const cls = {[name]: class extends HashMap {}}[name];
      Object.defineProperties(cls, {KeyType: {value: K, enumerable: true}, ValueType: {value: T, enumerable: true}, Hasher: {value: Hasher || HashMapHash(K), enumerable: true},
        TemplateArgs: {value: Object.freeze([K, T])}});
      byT.set(Hasher, cls);
    }
    return byT.get(Hasher);
  }

  /** sizeof(Node) */
  static NodeSize() {
    if (!this.KeyType || !this.ValueType) return 0x18;
    const k = typeInfo(this.KeyType), v = typeInfo(this.ValueType);
    const align = Math.max(4, k.align, v.align);
    return L.alignUp(L.alignUp(L.alignUp(8, k.align) + k.size, v.align) + v.size, align);
  }

  /** Hasher{}(aKey) */
  Hash(aKey) { return (this.constructor.Hasher || HashMapHash.forValue(aKey))(aKey) >>> 0; }

  /** HashMap(const HashMap& aOther) : HashMap(aOther.GetAllocator()) { CopyFrom(aOther); } */
  clone() {
    const self = new this.constructor(this.allocator);
    self.CopyFrom(this);
    return self;
  }

  /** HashMap(HashMap&& aOther) noexcept { MoveFrom(std::move(aOther)); } */
  static movedFrom(aOther) {
    const self = new this();
    self.MoveFrom(aOther);
    return self;
  }

  /** ~HashMap() */
  destroy() {
    if (this.capacity) {
      this.Clear();
      this.GetAllocator().Free(this.nodeList.nodes);
      this.capacity = 0;
    }
  }

  /** HashMap& operator=(const HashMap& aOther) */
  assign(aOther) {
    if (this !== aOther) {
      this.Clear();
      this.CopyFrom(aOther);
    }
    return this;
  }

  /** HashMap& operator=(HashMap&& aOther) */
  moveAssign(aOther) {
    if (this !== aOther) {
      this.Clear();
      this.MoveFrom(aOther);
    }
    return this;
  }

  for_each(aFunctor) { this.ForEach(aFunctor); }

  /** void ForEach(std::function<void(const K&, T&)> aFunctor) const : aFunctor(key, value, valuePointer) */
  ForEach(aFunctor) {
    if (this.size === 0) return;

    for (let index = 0; index !== this.capacity; ++index) {
      let idx = this.indexTable[index];
      while (idx !== INVALID_INDEX) {
        const node = this.nodeList.nodes[idx];
        aFunctor(node.key, node.value, ptrTo(node, 'value'));
        idx = node.next;
      }
    }
  }

  /** T* Get(const K& aKey) const */
  Get(aKey) {
    if (this.size === 0) return null;

    const hashedKey = this.Hash(aKey);
    let idx = this.indexTable[hashedKey % this.capacity];
    while (idx !== INVALID_INDEX) {
      const node = this.nodeList.nodes[idx];
      if (node.hashedKey === hashedKey && equals(node.key, aKey)) return ptrTo(node, 'value');
      idx = node.next;
    }
    return null;
  }

  Contains(aKey) { return this.Get(aKey) !== null; }

  Remove(aKey) {
    if (this.size === 0) return false;

    const hashedKey = this.Hash(aKey);
    // uint32_t* idx = &indexTable[hashedKey % capacity];  -- then idx = &node->next
    let slot = ptrTo(this.indexTable, hashedKey % this.capacity);
    while (slot.value !== INVALID_INDEX) {
      const node = this.nodeList.nodes[slot.value];
      if (node.hashedKey === hashedKey && equals(node.key, aKey)) {
        slot.value = node.next;
        node.destroy();
        node.next = this.nodeList.nextIdx;
        this.nodeList.nextIdx = node.index;
        --this.size;
        return true;
      }
      slot = ptrTo(node, 'next');
    }
    return false;
  }

  /** std::pair<T*, bool> Insert(const K& aKey, const T& aValue) / (const K& aKey, T&& aValue) */
  Insert(aKey, aValue) { return this.Emplace(aKey, aValue); }

  /** std::pair<T*, bool> InsertOrAssign(const K& aKey, const T& aValue) / (const K& aKey, T&& aValue) */
  InsertOrAssign(aKey, aValue) {
    const pair = this.Emplace(aKey, aValue);
    if (!pair.second) {
      destroy(pair.first.value);
      pair.first.value = typeInfo(this.constructor.ValueType).copy(aValue);
    }
    return pair;
  }

  /** template<class... TArgs> std::pair<T*, bool> Emplace(const K& aKey, TArgs&&... aArgs) : {first, second} */
  Emplace(aKey, ...aArgs) {
    const hashedKey = this.Hash(aKey);
    if (this.size !== 0 && this.indexTable[hashedKey % this.capacity] !== INVALID_INDEX) {
      let idx = this.indexTable[hashedKey % this.capacity];
      while (idx !== INVALID_INDEX) {
        const node = this.nodeList.nodes[idx];
        if (node.hashedKey === hashedKey && equals(node.key, aKey)) return {first: ptrTo(node, 'value'), second: false};
        idx = node.next;
      }
    }

    if (this.size + 1 > this.capacity) {
      let newCapacity = this.size + Math.floor(this.size / 2);
      if (newCapacity < 4) newCapacity = 4;
      this.Reserve(newCapacity);
    }

    const node = this.nodeList.GetNextAvailNode();
    node.hashedKey = hashedKey;
    node.key = typeInfo(this.constructor.KeyType).copy(aKey);                    // new (&node->key) K(aKey);
    node.value = typeInfo(this.constructor.ValueType).construct(...aArgs);       // new (&node->value) T(std::forward<TArgs>(aArgs)...);
    node.next = this.indexTable[hashedKey % this.capacity];
    this.indexTable[hashedKey % this.capacity] = node.index;
    ++this.size;
    return {first: ptrTo(node, 'value'), second: true};
  }

  Clear() {
    for (let i = 0; i !== this.capacity; ++i) {
      let idx = this.indexTable[i];
      while (idx !== INVALID_INDEX) {
        const node = this.nodeList.nodes[idx];
        idx = node.next;
        node.destroy();
      }
      this.indexTable[i] = INVALID_INDEX;
    }
    this.size = 0;
    this.nodeList.nextIdx = 0;
    this.nodeList.size = 0;
  }

  Reserve(aSize) {
    if (aSize <= this.capacity) return;

    const stride = this.constructor.NodeSize();
    const requiredBytes = aSize * (stride + 4 /* sizeof(Node) + sizeof(index) */);
    const allocResult = this.GetAllocator().AllocAligned(requiredBytes, 8);
    // memset(allocResult.memory, 0, allocResult.size);
    const nodes = Array.from({length: aSize}, (_, i) => new Node(i));
    bind(nodes, allocResult.memory);
    const newNodeList = new NodeList(nodes, aSize, stride);
    const newIndexTable = new Uint32Array(aSize).fill(INVALID_INDEX);

    if (this.capacity !== 0) {
      if (this.size !== 0) {
        for (let i = 0; i !== this.capacity; ++i) {
          let idx = this.indexTable[i];
          while (idx !== INVALID_INDEX) {
            const oldNode = this.nodeList.nodes[idx];
            const hashedKey = oldNode.hashedKey;
            const node = newNodeList.GetNextAvailNode();
            node.hashedKey = hashedKey;
            node.key = oldNode.key;     // new (&node->key) K(std::move(oldNode->key));
            node.value = oldNode.value; // new (&node->value) T(std::move(oldNode->value));
            node.next = newIndexTable[hashedKey % aSize];
            newIndexTable[hashedKey % aSize] = node.index;
            idx = oldNode.next;
            oldNode.key = undefined;    // oldNode->~Node() on the moved-from node
            oldNode.value = undefined;
          }
          this.indexTable[i] = INVALID_INDEX;
        }
      }
      this.GetAllocator().Free(this.nodeList.nodes);
    }

    this.capacity = aSize;
    this.indexTable = newIndexTable;
    this.nodeList = newNodeList;
  }

  /** const Memory::IAllocator* GetAllocator() const { return reinterpret_cast<const Memory::IAllocator*>(&allocator); } */
  GetAllocator() {
    if (!this.allocator) {
      throw new TypeError('HashMap has no allocator (it was constructed with nullptr): upstream calls through a null vtable here. Pass an allocator, e.g. Memory::DefaultAllocator::Get()');
    }
    return this.allocator;
  }

  CopyFrom(aOther) {
    if (aOther.size !== 0) {
      this.Reserve(aOther.capacity);
      for (let index = 0; index !== aOther.capacity; ++index) {
        let idx = aOther.indexTable[index];
        while (idx !== INVALID_INDEX) {
          const node = aOther.nodeList.nodes[idx];
          this.Insert(node.key, node.value);
          idx = node.next;
        }
      }
    }
  }

  MoveFrom(aOther) {
    this.indexTable = aOther.indexTable;
    this.size = aOther.size;
    this.capacity = aOther.capacity;
    this.nodeList = aOther.nodeList;
    this.allocator = aOther.allocator;
    if (aOther.capacity) {
      aOther.indexTable = null;
      aOther.size = 0;
      aOther.capacity = 0;
      aOther.nodeList = new NodeList();
    }
  }

  // ---- JS only ------------------------------------------------------------------------------------------------
  /** [key, value] pairs in table order (the order ForEach visits them). */
  *[Symbol.iterator]() {
    for (let index = 0; index !== this.capacity; ++index) {
      for (let idx = this.indexTable[index]; idx !== INVALID_INDEX; idx = this.nodeList.nodes[idx].next) {
        yield [this.nodeList.nodes[idx].key, this.nodeList.nodes[idx].value];
      }
    }
  }
}
HashMap.INVALID_INDEX = INVALID_INDEX;
HashMap.Node = Node;
HashMap.NodeList = NodeList;
HashMap.KeyType = null;
HashMap.ValueType = null;
HashMap.Hasher = null;

L.struct(Node, 'HashMap::Node', {template: ['K', 'T'], fields: {next: ['uint32_t', 0x00], hashedKey: ['uint32_t', 0x04], key: ['K', 0x08], value: 'T'}});
L.struct(NodeList, 'HashMap::NodeList', {fields: {
  nodes: ['void*', 0x00],
  capacity: ['uint32_t', 0x08],
  stride: ['uint32_t', 0x0C],
  nextIdx: ['uint32_t', 0x10],
  size: ['uint32_t', 0x14],
}});
L.struct(HashMap, 'HashMap', {template: ['K', 'T', 'Hasher'], fields: {
  indexTable: ['uint32_t*', 0x00],
  size: ['uint32_t', 0x08],
  capacity: ['uint32_t', 0x0C],
  nodeList: ['HashMap::NodeList', 0x10],
  allocator: ['uintptr_t', 0x28],
}});
L.RED4EXT_ASSERT_SIZE('HashMap<uint64_t, void*>', 0x30);

module.exports = {HashMapHash, HashMap};
