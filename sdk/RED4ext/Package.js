'use strict';
// Translated from RED4ext.SDK include/RED4ext/Package.hpp + Package-inl.hpp (src/Package.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Package headers are parsed and extracted by the game: the readers and the extractor need the engine.
//   PackageReader(void*, uint32_t) / (const DeferredDataBuffer&) / (const DataBuffer&) / (const RawBuffer&) are told
//       apart by the argument; so are ObjectPackageReader::ReadHeader() / ReadHeader(ObjectPackageHeader&) and the
//       two ObjectPackageExtractorParams constructors.
//   ObjectPackageReader hides PackageReader::ReadHeader(PackageHeader&) upstream; it is kept as ReadPackageHeader.
const L = require('../runtime/layout.js');
const {u32} = require('../runtime/ints.js');
require('./Common.js');
const {Span} = require('./Containers/Span.js');
const {DynArray} = require('./Containers/DynArray.js');
const {RawBuffer, DataBuffer, DeferredDataBuffer} = require('./Buffer.js');
const {JobHandle} = require('./JobQueue.js');
const {Memory: {EngineAllocator}} = require('./Memory/Allocators.js');
const {WeakPtr} = require('./Memory/SharedPtr.js');

/** struct PackageHeader::Chunk */
class PackageHeader_Chunk {
  constructor(aInit) { L.init(this, PackageHeader_Chunk, aInit); }
}
L.struct(PackageHeader_Chunk, 'PackageHeader::Chunk', {fields: {typeID: 'uint32_t', offset: 'uint32_t'}});
L.RED4EXT_ASSERT_SIZE(PackageHeader_Chunk, 0x8);

/** struct PackageHeader::Name */
class PackageHeader_Name {
  constructor(aInit) { L.init(this, PackageHeader_Name, aInit); }
}
L.struct(PackageHeader_Name, 'PackageHeader::Name', {fields: {offset: 'uint32_t:24', size: 'uint32_t:8'}});
L.RED4EXT_ASSERT_SIZE(PackageHeader_Name, 0x4);

/** struct PackageHeader::Import */
class PackageHeader_Import {
  constructor(aInit) { L.init(this, PackageHeader_Import, aInit); }
}
L.struct(PackageHeader_Import, 'PackageHeader::Import', {fields: {offset: 'uint32_t:23', size: 'uint32_t:8', sync: 'uint32_t:1'}});
L.RED4EXT_ASSERT_SIZE(PackageHeader_Import, 0x4);

class PackageHeader {
  constructor(aOther) {
    this.version = 0;          // 00
    this.unk01 = 0;            // 01
    this.unk02 = 0;            // 02
    this.root = new Span();    // 08  Span<Chunk>
    this.chunks = new Span();  // 18  Span<Chunk>
    this.names = new Span();   // 28  Span<Name>
    this.imports = new Span(); // 38  Span<Import>
    this.buffer = null;        // 48
    this.size = 0;             // 50
    if (aOther instanceof PackageHeader) L.copyFields(this, aOther, PackageHeader); // implicit copy constructor
  }
  clone() { return new PackageHeader(this); }
}
PackageHeader.Chunk = PackageHeader_Chunk;
PackageHeader.Name = PackageHeader_Name;
PackageHeader.Import = PackageHeader_Import;
L.struct(PackageHeader, 'PackageHeader', {fields: {
  version: ['uint8_t', 0x00],
  unk01: ['uint8_t', 0x01],
  unk02: ['uint16_t', 0x02],
  root: ['Span<Chunk>', 0x08],
  chunks: ['Span<Chunk>', 0x18],
  names: ['Span<Name>', 0x28],
  imports: ['Span<Import>', 0x38],
  buffer: ['void*', 0x48],
  size: ['uint32_t', 0x50],
}});
L.RED4EXT_ASSERT_SIZE(PackageHeader, 0x58);
L.RED4EXT_ASSERT_OFFSET(PackageHeader, 'unk02', 0x02);
L.RED4EXT_ASSERT_OFFSET(PackageHeader, 'root', 0x08);
L.RED4EXT_ASSERT_OFFSET(PackageHeader, 'buffer', 0x48);

class PackageReader {
  /**
   * PackageReader(void* aBuffer, uint32_t aSize);
   * PackageReader(const DeferredDataBuffer& aBuffer);   : buffer(aBuffer.raw->data), size(aBuffer.raw->size)
   * PackageReader(const DataBuffer& aBuffer);           : buffer(aBuffer.buffer.data), size(aBuffer.buffer.size)
   * PackageReader(const RawBuffer& aBuffer);            : buffer(aBuffer.data), size(aBuffer.size)
   */
  constructor(aBuffer, aSize) {
    if (aBuffer instanceof DeferredDataBuffer) { aSize = aBuffer.raw.ptr().size; aBuffer = aBuffer.raw.ptr().data; }
    else if (aBuffer instanceof DataBuffer) { aSize = aBuffer.buffer.size; aBuffer = aBuffer.buffer.data; }
    else if (aBuffer instanceof RawBuffer) { aSize = aBuffer.size; aBuffer = aBuffer.data; }
    this.buffer = aBuffer;   // 08
    this.size = u32(aSize);  // 10
  }

  /** virtual ~PackageReader() = default; // 00 */
  destroy() {}

  /** void ReadHeader(PackageHeader& aOut); */
  ReadHeader(aOut) {
    const func = UniversalRelocFunc(AddressHashes.BasePackageReader_ReadHeader); // void (*)(PackageReader*, PackageHeader&)
    func(this, aOut);
  }

  /** [[nodiscard]] bool IsEmpty() const; */
  IsEmpty() { return !this.buffer; }
}
L.struct(PackageReader, 'PackageReader', {
  vtable: {
    '~PackageReader': 0x00,
    OnReadHeader: 0x08, // virtual void OnReadHeader(uint64_t a1, uint64_t a2) = 0;
  },
  fields: {buffer: ['void*', 0x08], size: ['uint32_t', 0x10]},
});
L.RED4EXT_ASSERT_SIZE(PackageReader, 0x18);
L.RED4EXT_ASSERT_OFFSET(PackageReader, 'buffer', 0x08);
L.RED4EXT_ASSERT_OFFSET(PackageReader, 'size', 0x10);

class ObjectPackageHeader {
  /** ObjectPackageHeader(); : rootIndex(-1) */
  constructor() {
    this.rootIndex = -1;                // 00 - Set to 0 if package contains root Entity, otherwise -1
    this.cruids = new Span();           // 08  Span<CRUID>
    this.package = new PackageHeader(); // 18
  }

  /** [[nodiscard]] bool IsEmpty() const; */
  IsEmpty() { return this.cruids.IsEmpty(); }
}
L.struct(ObjectPackageHeader, 'ObjectPackageHeader', {fields: {
  rootIndex: ['int16_t', 0x00],
  cruids: ['Span<CRUID>', 0x08],
  package: ['PackageHeader', 0x18],
}});
L.RED4EXT_ASSERT_SIZE(ObjectPackageHeader, 0x70);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageHeader, 'rootIndex', 0x0);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageHeader, 'cruids', 0x08);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageHeader, 'package', 0x18);

class ObjectPackageReader extends PackageReader {
  /** using PackageReader::PackageReader; */
  constructor(aBuffer, aSize) {
    super(aBuffer, aSize);
    this.header = new ObjectPackageHeader(); // 18
  }

  /** ~ObjectPackageReader() override = default; // 00 */
  destroy() {}

  /** void OnReadHeader(uint64_t a1, uint64_t a2) override; // 08 */
  OnReadHeader(a1, a2) {
    const func = UniversalRelocFunc(AddressHashes.ObjectPackageReader_OnReadHeader); // void (*)(ObjectPackageReader*, uint64_t, uint64_t)
    func(this, a1, a2);
  }

  /**
   * void ReadHeader();
   * void ReadHeader(ObjectPackageHeader& aOut);
   */
  ReadHeader(aOut = this.header) {
    const func = UniversalRelocFunc(AddressHashes.ObjectPackageReader_ReadHeader); // void (*)(ObjectPackageReader*, ObjectPackageHeader&)
    func(this, aOut);
  }

  /** PackageReader::ReadHeader(PackageHeader& aOut), hidden by the two overloads above */
  ReadPackageHeader(aOut) { super.ReadHeader(aOut); }
}
L.struct(ObjectPackageReader, 'ObjectPackageReader', {base: 'PackageReader', fields: {header: ['ObjectPackageHeader', 0x18]}});
L.RED4EXT_ASSERT_SIZE(ObjectPackageReader, 0x88);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageReader, 'header', 0x18);

class ObjectPackageExtractorParams {
  /**
   * ObjectPackageExtractorParams(const ObjectPackageHeader& aHeader);  : ObjectPackageExtractorParams(aHeader.package)
   * ObjectPackageExtractorParams(const PackageHeader& aHeader);
   */
  constructor(aHeader) {
    if (aHeader instanceof ObjectPackageHeader) aHeader = aHeader.package;
    this.header = new PackageHeader(aHeader);       // 00
    this.loader = ResourceLoader.Get();             // 58
    this.disablePostLoad = false;                   // 60 - See ObjectPackageExtractor
    this.disableImports = false;                    // 61 - See ObjectPackageExtractor
    this.disablePreInitialization = false;          // 62 - See ObjectPackageExtractor
    this.unk63 = 0;                                 // 63
    this.unk64 = 0;                                 // 64
    this.unk68 = new (DynArray.of('uint32_t'))();   // 68
    this.unk78 = 0;                                 // 78
    this.unk80 = new RawBuffer();                   // 80 - Moved to ObjectPackageExtractor in ctor
  }
}
L.struct(ObjectPackageExtractorParams, 'ObjectPackageExtractorParams', {fields: {
  header: ['PackageHeader', 0x00],
  loader: ['ResourceLoader*', 0x58],
  disablePostLoad: ['bool', 0x60],
  disableImports: ['bool', 0x61],
  disablePreInitialization: ['bool', 0x62],
  unk63: ['uint8_t', 0x63],
  unk64: ['uint8_t', 0x64],
  unk68: ['DynArray<uint32_t>', 0x68],
  unk78: ['uint32_t', 0x78],
  unk80: ['RawBuffer', 0x80],
}});
L.RED4EXT_ASSERT_SIZE(ObjectPackageExtractorParams, 0xA0);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractorParams, 'loader', 0x58);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractorParams, 'disablePostLoad', 0x60);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractorParams, 'disableImports', 0x61);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractorParams, 'disablePreInitialization', 0x62);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractorParams, 'unk80', 0x80);

class ObjectPackageExtractor {
  /** ObjectPackageExtractor(const ObjectPackageExtractorParams& aParams); */
  constructor(aParams) {
    this.self = new WeakPtr();                                                  // 00
    this.header = new PackageHeader();                                          // 10
    this.unk68 = new BitSetDynamic();                                       // 68
    this.unk80 = new RawBuffer();                                               // 80
    this.loader = null;                                                         // A0
    this.results = new (DynArray.of('Handle<ISerializable>'))();                // A8
    this.disablePostLoad = false;                                               // B8 - Don't call serializable->PostLoad()
    this.disableImports = false;                                                // B9 - Don't load resource references
    this.disablePreInitialization = false;                                      // BA - Don't call pre-initilization during PostLoad()
    this.unkBB = 0;                                                             // BB
    this.unkBC = 0;                                                             // BC
    this.objects = new (DynArray.of('Handle<ISerializable>'))();                // C0
    this.resources = new (DynArray.of('SharedPtr<ResourceToken<CResource>>'))(); // D0
    this.unkE0 = new (DynArray.of('uint32_t'))();                               // E0
    this.unkF0 = null;                                                          // F0
    this.unkF8 = null;                                                          // F8
    this.unk100 = null;                                                         // 100
    this.unk108 = null;                                                         // 108
    this.unk110 = null;                                                         // 110
    this.unk118 = null;                                                         // 118

    const func = UniversalRelocFunc(AddressHashes.ObjectPackageExtractor_Initialize); // void (*)(ObjectPackageExtractor*, const ObjectPackageExtractorParams&)
    func(this, aParams);
  }

  /** void ExtractSync(); */
  ExtractSync() {
    const func = UniversalRelocFunc(AddressHashes.ObjectPackageExtractor_ExtractSync); // void (*)(ObjectPackageExtractor*)
    func(this);
  }

  /** JobHandle ExtractAsync(); */
  ExtractAsync() {
    const func = UniversalRelocFunc(AddressHashes.ObjectPackageExtractor_ExtractAsync); // void (*)(ObjectPackageExtractor*, JobHandle&)
    const job = new JobHandle();
    func(this, job);
    return job;
  }
}
/** using AllocatorType = Memory::EngineAllocator; */
ObjectPackageExtractor.AllocatorType = EngineAllocator;
L.struct(ObjectPackageExtractor, 'ObjectPackageExtractor', {fields: {
  self: ['WeakPtr<ObjectPackageExtractor>', 0x00],
  header: ['PackageHeader', 0x10],
  unk68: ['BitSetDynamic', 0x68],
  unk80: ['RawBuffer', 0x80],
  loader: ['ResourceLoader*', 0xA0],
  results: ['DynArray<Handle<ISerializable>>', 0xA8],
  disablePostLoad: ['bool', 0xB8],
  disableImports: ['bool', 0xB9],
  disablePreInitialization: ['bool', 0xBA],
  unkBB: ['uint8_t', 0xBB],
  unkBC: ['uint8_t', 0xBC],
  objects: ['DynArray<Handle<ISerializable>>', 0xC0],
  resources: ['DynArray<SharedPtr<ResourceToken<CResource>>>', 0xD0],
  unkE0: ['DynArray<uint32_t>', 0xE0],
  unkF0: ['void*', 0xF0],
  unkF8: ['void*', 0xF8],
  unk100: ['void*', 0x100],
  unk108: ['void*', 0x108],
  unk110: ['void*', 0x110],
  unk118: ['void*', 0x118],
}});
L.RED4EXT_ASSERT_SIZE(ObjectPackageExtractor, 0x120);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'header', 0x10);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'unk68', 0x68);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'unk80', 0x80);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'results', 0xA8);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'disablePostLoad', 0xB8);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'disableImports', 0xB9);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'disablePreInitialization', 0xBA);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'objects', 0xC0);
L.RED4EXT_ASSERT_OFFSET(ObjectPackageExtractor, 'resources', 0xD0);

module.exports = {PackageHeader, PackageReader, ObjectPackageHeader, ObjectPackageReader, ObjectPackageExtractorParams, ObjectPackageExtractor};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
const {BitSetDynamic} = require('./NativeTypes.js');
const {ResourceLoader} = require('./ResourceLoader.js');

// included by the -inl.hpp (after the declarations above)
const {Detail: {AddressHashes}} = require('./Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('./Relocation.js');
