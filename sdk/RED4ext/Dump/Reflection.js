'use strict';
// Translated from RED4ext.SDK include/RED4ext/Dump/Reflection.hpp + Reflection-inl.hpp (src/Dump/Reflection.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// namespace RED4ext::GameReflection: the tool that writes the headers of Scripting/Natives/Generated from the
// reflection data of the running game. Dump() asks the engine for its RTTI system (CRTTISystem::Get()), so
// without an engine it throws a RelocationError, as every engine call does. With an RTTI system behind
// CRTTISystem::Get() it runs here as it does upstream and writes the same text.
//
//   std::function aliases (GetPrefix, NameSantizer, NameTransformer, DescriptorPath, NamespaceTransformer,
//   TypeChecker) are JS functions. NameSantizer takes `bool& modify`: a Ref (runtime/ref.js) that receives it.
//   using FixedTypeMapping = std::unordered_map<CName, std::string, CName>  ->  class FixedTypeMapping (keyed by
//       the hash of the CName): find(aName) returns the string, or undefined for end().
//   std::set / std::map  ->  StdSet / StdMap of runtime/stl.js (sorted; an iterator is an index).
//   std::unordered_map / std::unordered_set  ->  Map / Set (nothing here depends on their order).
//   std::filesystem::path  ->  a path string.       size_t values (sizes, offsets) are numbers.
//   std::ofstream  ->  OfStream below: `o << a << b` is o.out(a, b); std::hex, std::uppercase, std::setw and
//       std::setfill keep the meaning they have on a C++ stream. The text is written when the stream goes out of
//       scope (close()). Written with '\n'; on Windows the file gets "\r\n", as a text-mode ofstream produces.
//       A stream that cannot open its file ignores what is written to it, as in C++ (EmitBulkGenerated relies on
//       the directory "Scripting" being there already); $js.failures() lists those paths.
//   __FILE__  ->  this module: the include path that Dump() falls back to is sdk/RED4ext, two levels above
//       this file. The hand-written headers there are the translated .js modules, so with that fallback an
//       override is found when Scripting/Natives/<name>.js exists; with an include path passed in, only
//       <name>.hpp counts, as upstream.
// The file system comes from Node (fs, path). In a runtime without them call $js.setFileSystem({join, parentPath,
// exists, createDirectories, writeFile}) first; otherwise the functions that touch files throw and say so.
const {Ref, deref} = require('../../runtime/ref.js');
const {StdSet, StdMap, OStream, ios, hex, uppercase, endl, setw, setfill} = require('../../runtime/stl.js');
const {CName} = require('../CName.js');
const {RED4EXT_UNUSED_PARAMETER} = require('../Common.js');
const {rtti: {ERTTIType}} = require('../RTTI/ERTTIType.js');

// ---- JS only: std::filesystem and std::ofstream -------------------------------------------------------------
let fileSystem = null;
let failed = [];

function nodeFileSystem() {
  let fs, path;
  try { fs = require('fs'); path = require('path'); }
  catch (e) {
    throw new Error('RED4ext::GameReflection reads and writes files, and this JS runtime has no file system module. ' +
      'Provide one with $js.setFileSystem({join, parentPath, exists, createDirectories, writeFile}).');
  }
  return {
    join: (...parts) => path.join(...parts),                        // operator/
    parentPath: p => path.dirname(p),                               // path::parent_path()
    exists: p => fs.existsSync(p),                                  // std::filesystem::exists
    createDirectories: p => { fs.mkdirSync(p, {recursive: true}); }, // std::filesystem::create_directories
    // a text-mode stream: '\n' becomes "\r\n" on Windows
    writeFile: (p, text) => { fs.writeFileSync(p, typeof process === 'object' && process.platform === 'win32' ? text.replace(/\n/g, '\r\n') : text); },
  };
}
const io = () => fileSystem || (fileSystem = nodeFileSystem());

/** std::ofstream o(aPath); */
class OfStream extends OStream {
  constructor(aPath) {
    super();
    this.path = aPath;
  }
  /** The destructor of the stream: the buffered text goes to the file. A file that cannot be opened is skipped. */
  close() {
    try { io().writeFile(this.path, this.str()); }
    catch (e) { failed.push({path: this.path, error: e}); }
  }
}

// isupper / isdigit of <cctype> in the "C" locale
const isupper = c => c >= 'A' && c <= 'Z';
const isdigit = c => c >= '0' && c <= '9';
// std::string::find_last_of("::"): the last ':' (npos is -1 here)
const findLastOfColon = s => s.lastIndexOf(':');
// std::accumulate(first, last, std::string(), [](a, b) { return a + (a.length() > 0 ? sep : "") + b; })
const accumulate = (list, sep) => list.reduce((a, b) => a + (a.length > 0 ? sep : '') + b, '');

// ---- Reflection.hpp -----------------------------------------------------------------------------------------
/** using FixedTypeMapping = std::unordered_map<RED4ext::CName, std::string, RED4ext::CName>; */
class FixedTypeMapping {
  constructor(aPairs = []) {
    this.map = new Map(); // CName::hash -> std::string
    for (const [name, value] of aPairs) this.map.set(new CName(name).hash, value);
  }
  /** find(aName): the mapped string, or undefined for end() */
  find(aName) { return this.map.get(new CName(aName).hash); }
  get size() { return this.map.size; }
}

/** static constexpr const char* INVALID_CHARACTERS = R"(-|'|\(|\)|\]|\[|/|\.|\s|:)"; */
const INVALID_CHARACTERS = "-|'|\\(|\\)|\\]|\\[|/|\\.|\\s|:";
// small conflicts with windows macro
// Plane conflicts with itself as a type name
/** static constexpr const char* INVALID_KEYWORDS = R"(...)"; */
const INVALID_KEYWORDS =
  '\\bregister\\b|\\bbool\\b|\\bint\\b|\\btemplate\\b|\\bdefault\\b|\\btrue\\b|\\bfalse\\b|\\bsmall\\b|\\bswitch\\b|\\bPlane\\b';

/** struct ClassFileDescriptor::PropertyDescriptor */
class PropertyDescriptor {
  /** {type, typeQualified, name, offset, size, alignment}: aggregate initialisation, in this order */
  constructor(aType = '', aTypeQualified = '', aName = '', aOffset = 0, aSize = 0, aAlignment = 0) {
    this.type = aType;                   // std::string
    this.typeQualified = aTypeQualified; // std::string
    this.name = aName;                   // std::string
    this.offset = aOffset;               // size_t = 0
    this.size = aSize;                   // size_t = 0
    this.alignment = aAlignment;         // size_t = 0
  }
}

class ClassFileDescriptor {
  constructor() {
    this.includes = new StdSet();        // std::set<std::string>
    this.fwdDeclarations = new StdSet(); // std::set<std::string>

    this.name = '';
    this.nameQualified = '';
    this.trueName = '';
    this.alias = '';
    this.parent = '';
    this.parentQualified = '';
    this.directory = '';
    this.override = '';
    this.usedAsHandle = false; // bool (not initialised upstream)
    this.size = 0;
    this.alignment = 0;
    this.parentSize = 0;

    this.properties = [];       // std::vector<PropertyDescriptor>
    this.holderProperties = []; // std::vector<PropertyDescriptor>
  }

  /** void EmitFile(std::filesystem::path aOutPath, NameSantizer aSanitizer); */
  EmitFile(aOutPath, aSanitizer) {
    const {name, nameQualified, trueName, alias, parent, parentQualified, directory, override, size, alignment, parentSize, includes, fwdDeclarations,
      properties, holderProperties} = this;
    aOutPath = io().join(aOutPath, directory);
    io().createDirectories(aOutPath);
    aOutPath = io().join(aOutPath, name + '.hpp');

    const o = new OfStream(aOutPath);

    o.out('#pragma once', endl, endl);
    o.out('// clang-format off', endl, endl);
    o.out("// This file is generated from the Game's Reflection data", endl, endl);

    if (override !== '') {
      o.out('#include <RED4ext/', override, '>', endl, endl);
      o.out('namespace RED4ext', endl);
      o.out('{', endl);
      o.out('RED4EXT_ASSERT_SIZE(', nameQualified, ', 0x', hex, uppercase, size, ');', endl);

      if (name !== trueName) {
        o.out('using ', trueName, ' = ', nameQualified, ';', endl);
      }

      if (alias !== '' && alias !== trueName) {
        o.out('using ', alias, ' = ', nameQualified, ';', endl);
      }

      o.out('} // namespace RED4ext', endl, endl);
      o.out('/*', endl);
    }

    o.out('#include <cstdint>', endl);
    o.out('#include <RED4ext/Common.hpp>', endl);
    // o << "#include <RED4ext/Hashing/FNV1a.hpp>" << std::endl;

    for (const inc of includes) {
      o.out('#include <RED4ext/', inc, '.hpp>', endl);
    }

    o.out(endl);
    o.out('namespace RED4ext', endl);
    o.out('{', endl);

    if (fwdDeclarations.size()) {
      for (const fwd of fwdDeclarations) {
        if (fwd !== nameQualified) {
          const index = findLastOfColon(fwd);
          if (index !== -1) {
            const ns = fwd.substr(0, index - 1);
            const fwdDecl = fwd.substr(index + 1, fwd.length - index);
            o.out('namespace ', ns, ' { ', 'struct ', fwdDecl, '; }', endl);
          } else {
            o.out('struct ', fwd, ';', endl);
          }
        }
      }
      o.out(endl);
    }

    const nsIndex = findLastOfColon(nameQualified);
    if (nsIndex !== -1) {
      const ns = nameQualified.substr(0, nsIndex - 1);
      o.out('namespace ', ns, endl);
      o.out('{', endl);
    }

    o.out('struct ');

    if (alignment === 0x10) {
      o.out('__declspec(align(0x', hex, uppercase, alignment, ')) ');
    }

    if (nsIndex !== -1) {
      o.out(name);
    } else {
      o.out(nameQualified);
    }

    if (parent !== '') {
      o.out(' : ', parentQualified);
    }

    o.out(endl);
    o.out('{', endl);
    o.out('    static constexpr const char* NAME = "', trueName, '";', endl);

    if (alias !== '') {
      o.out('    static constexpr const char* ALIAS = "', alias, '";', endl);
    } else {
      o.out('    static constexpr const char* ALIAS = NAME;', endl);
    }

    o.out(endl);

    if (holderProperties.length) {
      o.out('    struct PropertyHolder', endl);
      o.out('    {', endl);

      let lastOffset = 0;
      let lastSize = 0;

      for (const prop of holderProperties) {
        // Fix gap between two properties
        const byteGap = prop.offset - (lastOffset + lastSize);
        if (byteGap > 0) {
          const gapStart = lastOffset + lastSize;
          const gapEnd = prop.offset;
          o.out('        uint8_t unk', hex, setw(2), setfill('0'), uppercase, gapStart, '[0x', gapEnd, ' - 0x', gapStart, ']; // ', gapStart, endl);
          o.unsetf(ios.hex | ios.uppercase);
        }

        // Ugly check, but I don't care for now.
        if (prop.alignment >= 8 && prop.type.startsWith('alignas')) { // sizeof(void*)
          o.out('#pragma warning(suppress : 4324)', endl);
        }

        o.out('        ', prop.typeQualified, ' ');

        const isSanitized = new Ref(false);
        const propName = aSanitizer(prop.name, isSanitized);
        const isValid = prop.name !== '';

        // Some properties have C++ invalid names for unknown reasons, we will convert to something valid
        // and then print the original name in the comment
        if (isValid) {
          o.out(propName);
        } else {
          o.out('unk', hex, setw(2), setfill('0'), uppercase, prop.offset);
        }

        o.out('; // ', hex, setw(2), setfill('0'), uppercase, prop.offset);

        if (!isValid || isSanitized.value) {
          o.out(' -- ', prop.name);
        }

        o.out(endl);
        o.unsetf(ios.hex | ios.uppercase);

        lastOffset = prop.offset;
        lastSize = prop.size;
      }

      o.out('    };', endl, endl);
    }

    if (properties.length) {
      let lastOffset = parentSize;
      let lastSize = 0;

      for (const prop of properties) {
        // Fix gap between two properties
        const byteGap = prop.offset - (lastOffset + lastSize);
        if (byteGap > 0) {
          const gapStart = lastOffset + lastSize;
          const gapEnd = prop.offset;
          o.out('    uint8_t unk', hex, setw(2), setfill('0'), uppercase, gapStart, '[0x', gapEnd, ' - 0x', gapStart, ']; // ', gapStart, endl);
          o.unsetf(ios.hex | ios.uppercase);
        }

        // Ugly check, but I don't care for now.
        if (prop.alignment >= 8 && prop.type.startsWith('alignas')) { // sizeof(void*)
          o.out('#pragma warning(suppress : 4324)', endl);
        }

        o.out('    ', prop.typeQualified, ' ');

        const isSanitized = new Ref(false);
        const propName = aSanitizer(prop.name, isSanitized);
        const isValid = prop.name !== '';

        // Some properties have C++ invalid names for unknown reasons, we will convert to something valid
        // and then print the original name in the comment
        if (isValid) {
          o.out(propName);
        } else {
          o.out('unk', hex, setw(2), setfill('0'), uppercase, prop.offset);
        }

        o.out('; // ', hex, setw(2), setfill('0'), uppercase, prop.offset);

        if (!isValid || isSanitized.value) {
          o.out(' -- ', prop.name);
        }

        o.out(endl);
        o.unsetf(ios.hex | ios.uppercase);

        lastOffset = prop.offset;
        lastSize = prop.size;
      }

      const back = properties[properties.length - 1];
      if (back.offset + back.size < size) { // Pad remainder of class based on the last property
        const gapStart = back.offset + back.size;
        const gapEnd = size;
        o.out('    uint8_t unk', hex, setw(2), setfill('0'), uppercase, gapStart, '[0x', gapEnd, ' - 0x', gapStart, ']; // ', gapStart, endl);
        o.unsetf(ios.hex | ios.uppercase);
      }
    } else if (size - parentSize !== 0) { // Pad the whole class.  `size - parentSize > 0` in size_t: the difference wraps, so it is true whenever they differ
      const gapStart = parentSize;
      o.out('    uint8_t unk', hex, setw(2), setfill('0'), uppercase, gapStart, '[0x', size, ' - 0x', gapStart, ']; // ', gapStart, endl);
      o.unsetf(ios.hex | ios.uppercase);
    }

    o.out('};', endl);
    o.out('RED4EXT_ASSERT_SIZE(', name, ', 0x', hex, uppercase, size, ');', endl);

    if (nsIndex !== -1) {
      const ns = nameQualified.substr(0, nsIndex - 1);
      o.out('} // namespace ', ns, endl);
    }

    if (name !== trueName) {
      o.out('using ', trueName, ' = ', nameQualified, ';', endl);
    }

    if (alias !== '' && alias !== trueName) {
      o.out('using ', alias, ' = ', nameQualified, ';', endl);
    }

    o.out('} // namespace RED4ext', endl);

    if (override !== '') {
      o.out('*/', endl);
    }

    o.out(endl);
    o.out('// clang-format on', endl);
    o.close();
  }
}
ClassFileDescriptor.PropertyDescriptor = PropertyDescriptor;

class EnumFileDescriptor {
  /**
   * EnumFileDescriptor(const RED4ext::CEnum* pEnum, NameTransformer aNameTransformer,
   *                    NameTransformer aQualifiedTransformer, DescriptorPath aTypeToPath);
   */
  constructor(pEnum, aNameTransformer, aQualifiedTransformer, aTypeToPath) {
    this.name = '';
    this.nameQualified = '';
    this.trueName = '';
    this.alias = '';
    this.directory = '';
    this.size = 0;
    this.enumMap = new StdMap();   // std::map<int64_t, std::string>
    this.enumAlias = new StdMap(); // std::map<std::string, uint64_t>

    const enumName = pEnum.GetName();
    this.name = aNameTransformer(pEnum);
    this.nameQualified = aQualifiedTransformer(pEnum);
    this.trueName = enumName.ToString();
    this.directory = aTypeToPath(pEnum);

    const rtti = CRTTISystem.Get();
    const aliasName = rtti.nativeToScript.Get(enumName);
    if (aliasName && !rtti.types.Get(deref(aliasName))) {
      this.alias = deref(aliasName).ToString();
    }

    this.size = pEnum.GetSize();
    for (let i = 0; i < pEnum.hashList.Size(); ++i) {
      this.enumMap.set(BigInt.asIntN(64, BigInt(pEnum.valueList.get(i))), pEnum.hashList.get(i).ToString());
    }

    for (let i = 0; i < pEnum.aliasList.Size(); ++i) {
      this.enumAlias.set(pEnum.aliasList.get(i).ToString(), BigInt.asUintN(64, BigInt(pEnum.aliasValueList.get(i))));
    }
  }

  /** void EmitFile(std::filesystem::path aOutPath, NameSantizer aSanitizer); */
  EmitFile(aOutPath, aSanitizer) {
    const {name, nameQualified, trueName, alias, directory, size, enumMap, enumAlias} = this;
    aOutPath = io().join(aOutPath, directory);
    io().createDirectories(aOutPath);
    aOutPath = io().join(aOutPath, name + '.hpp');

    const o = new OfStream(aOutPath);

    o.out('#pragma once', endl, endl);
    o.out('// clang-format off', endl, endl);
    o.out("// This file is generated from the Game's Reflection data", endl, endl);

    o.out('#include <cstdint>', endl);

    o.out('namespace RED4ext', endl);
    o.out('{', endl);

    const nsIndex = findLastOfColon(nameQualified);
    if (nsIndex !== -1) {
      const ns = nameQualified.substr(0, nsIndex - 1);
      o.out('namespace ', ns, ' {', endl);
      o.out('enum class ', name);
    } else {
      o.out('enum class ', nameQualified);
    }

    o.out(' : ');

    switch (size) {
      case 1: { // sizeof(int8_t)
        o.out('int8_t');
        break;
      }
      case 2: { // sizeof(int16_t)
        o.out('int16_t');
        break;
      }
      case 4: { // sizeof(int32_t)
        o.out('int32_t');
        break;
      }
      case 8: { // sizeof(int64_t)
        o.out('int64_t');
        break;
      }
      default:
        break;
    }

    o.out(endl);
    o.out('{', endl);

    for (const ev of enumMap) { // {first, second} = [key, value]
      const isModified = new Ref(false);
      o.out('    ', aSanitizer(ev[1], isModified), ' = ');

      switch (size) {
        case 1: { // sizeof(int8_t)
          o.out(BigInt.asIntN(8, ev[0])); // static_cast<int32_t>(static_cast<int8_t>(ev.first))
          break;
        }
        case 2: { // sizeof(int16_t)
          o.out(BigInt.asIntN(16, ev[0])); // static_cast<int16_t>(ev.first)
          break;
        }
        case 4: { // sizeof(int32_t)
          o.out(BigInt.asIntN(32, ev[0])); // static_cast<int32_t>(ev.first)
          break;
        }
        case 8: { // sizeof(int64_t)
          o.out(BigInt.asIntN(64, ev[0])); // static_cast<int64_t>(ev.first)
          break;
        }
        default:
          break;
      }

      o.out(',');

      if (isModified.value) {
        o.out(' // ', ev[1]);
      }

      o.out(endl);
    }

    for (const eAlias of enumAlias) {
      const isLeftModified = new Ref(false);
      const isRightModified = new Ref(false);

      // enumMap[eAlias.second]: operator[] of std::map<int64_t, std::string> (the uint64_t converts to int64_t; a
      // value that is not in the map is inserted with an empty string)
      const key = BigInt.asIntN(64, eAlias[1]);
      o.out('    ', aSanitizer(eAlias[0], isLeftModified), ' = ', aSanitizer(enumMap.subscript(key, ''), isRightModified));
      o.out(',');

      if (isLeftModified.value || isRightModified.value) {
        o.out(' // ', eAlias[0], ' = ', enumMap.subscript(key, ''));
      }

      o.out(endl);
    }

    o.out('};', endl);

    if (nsIndex !== -1) {
      const ns = nameQualified.substr(0, nsIndex - 1);
      o.out('} // namespace ', ns, endl);
    }

    if (name !== trueName) {
      o.out('using ', trueName, ' = ', nameQualified, ';', endl);
    }

    if (alias !== '' && alias !== trueName) {
      o.out('using ', alias, ' = ', nameQualified, ';', endl);
    }

    o.out('} // namespace RED4ext', endl, endl);
    o.out('// clang-format on', endl);
    o.close();
  }
}

class BitfieldFileDescriptor {
  /**
   * BitfieldFileDescriptor(const RED4ext::CBitfield* pEnum, NameTransformer aNameTransformer,
   *                        NameTransformer aQualifiedTransformer, DescriptorPath aTypeToPath);
   */
  constructor(pBitfield, aNameTransformer, aQualifiedTransformer, aTypeToPath) {
    this.name = '';
    this.nameQualified = '';
    this.trueName = '';
    this.alias = '';
    this.directory = '';
    this.size = 0;
    this.bitNames = []; // std::vector<std::string>

    const bitfieldName = pBitfield.GetName();
    this.name = aNameTransformer(pBitfield);
    this.nameQualified = aQualifiedTransformer(pBitfield);
    this.trueName = bitfieldName.ToString();
    this.directory = aTypeToPath(pBitfield);

    const rtti = CRTTISystem.Get();
    const aliasName = rtti.nativeToScript.Get(bitfieldName);
    if (aliasName && !rtti.types.Get(deref(aliasName))) {
      this.alias = deref(aliasName).ToString();
    }

    this.size = pBitfield.GetSize();

    let validBits = BigInt.asUintN(64, BigInt(pBitfield.validBits));
    let i = 0;
    while (i < this.size * 8) {
      if (validBits & 1n) {
        this.bitNames.push(pBitfield.bitNames[i].ToString());
      } else {
        this.bitNames.push('b' + i);
      }
      validBits >>= 1n;
      ++i;
    }
  }

  /** void EmitFile(std::filesystem::path aOutPath, NameSantizer aSanitizer); */
  EmitFile(aOutPath, aSanitizer) {
    const {name, nameQualified, trueName, alias, directory, size, bitNames} = this;
    aOutPath = io().join(aOutPath, directory);
    io().createDirectories(aOutPath);
    aOutPath = io().join(aOutPath, name + '.hpp');

    const o = new OfStream(aOutPath);

    o.out('#pragma once', endl, endl);
    o.out('// clang-format off', endl, endl);
    o.out("// This file is generated from the Game's Reflection data", endl, endl);

    o.out('#include <cstdint>', endl);

    o.out('namespace RED4ext', endl);
    o.out('{', endl);

    const nsIndex = findLastOfColon(nameQualified);
    if (nsIndex !== -1) {
      const ns = nameQualified.substr(0, nsIndex - 1);
      o.out('namespace ', ns, ' {', endl);
      o.out('struct ', name);
    } else {
      o.out('struct ', nameQualified);
    }

    o.out(endl);
    o.out('{', endl);

    let i = 0;
    for (const bitName of bitNames) {
      o.out('    ');
      switch (size) {
        case 1: { // sizeof(uint8_t)
          o.out('uint8_t');
          break;
        }
        case 2: { // sizeof(uint16_t)
          o.out('uint16_t');
          break;
        }
        case 4: { // sizeof(uint32_t)
          o.out('uint32_t');
          break;
        }
        case 8: { // sizeof(uint64_t)
          o.out('uint64_t');
          break;
        }
        default:
          break;
      }

      const isModified = new Ref(false);
      o.out(' ', aSanitizer(bitName, isModified), ' : 1; // ', i++);

      if (isModified.value) {
        o.out(' ', bitName);
      }

      o.out(endl);
    }

    o.out('};', endl);
    o.out('RED4EXT_ASSERT_SIZE(', name, ', 0x', hex, uppercase, size, ');', endl);

    if (nsIndex !== -1) {
      const ns = nameQualified.substr(0, nsIndex - 1);
      o.out('} // namespace ', ns, endl);
    }

    if (alias !== '' && alias !== trueName) {
      o.out('using ', alias, ' = ', nameQualified, ';', endl);
    }

    o.out('} // namespace RED4ext', endl, endl);
    o.out('// clang-format on', endl);
    o.close();
  }
}

class ClassDependencyBuilder {
  constructor() {
    this.pType = null;                     // const RED4ext::CClass*
    this.mDirect = new Set();              // std::unordered_set<const RED4ext::rtti::IType*>
    this.mIndirect = new Set();            // std::unordered_set<const RED4ext::rtti::IType*>
    this.mPropertyMap = new StdMap();       // std::map<uint64_t, const RED4ext::CProperty*>
    this.mHolderPropertyMap = new StdMap(); // std::map<uint64_t, const RED4ext::CProperty*>
  }

  /** void Accumulate(const RED4ext::rtti::IType* type); */
  Accumulate(aType) {
    switch (aType.GetType()) {
      case ERTTIType.WeakHandle: {
        this.mIndirect.add(aType.GetInnerType()); // static_cast<const RED4ext::CRTTIWeakHandleType*>(aType)->GetInnerType()
        this.mDirect.add(aType);
        break;
      }
      case ERTTIType.Handle: {
        // Handles are indirect references to the object they carry
        this.mIndirect.add(aType.GetInnerType()); // static_cast<const RED4ext::CRTTIHandleType*>(aType)->GetInnerType()
        this.mDirect.add(aType);
        break;
      }
      case ERTTIType.ResourceAsyncReference: {
        this.mIndirect.add(aType.innerType); // static_cast<const RED4ext::CRTTIResourceAsyncReferenceType*>(aType)->innerType
        this.mDirect.add(aType);
        break;
      }
      case ERTTIType.ResourceReference: {
        this.mIndirect.add(aType.innerType); // static_cast<const RED4ext::CRTTIResourceReferenceType*>(aType)->innerType
        this.mDirect.add(aType);
        break;
      }
      case ERTTIType.LegacySingleChannelCurve: {
        // Curves usually contain primitives
        this.Accumulate(aType.curveType); // static_cast<const RED4ext::CRTTILegacySingleChannelCurveType*>(aType)->curveType
        this.mDirect.add(aType);
        break;
      }
      case ERTTIType.Array:
      case ERTTIType.NativeArray:
      case ERTTIType.StaticArray: {
        // Arrays may contain Handles or Direct refs to other types
        this.Accumulate(aType.GetInnerType()); // static_cast<const RED4ext::CRTTIBaseArrayType*>(aType)->GetInnerType()
        this.mDirect.add(aType);
        break;
      }
      default: {
        // Promote from indirect to direct dependency
        this.mIndirect.delete(aType);
        this.mDirect.add(aType);
        break;
      }
    }
  }

  /**
   * void ToFileDescriptor(ClassFileDescriptor& aFd, NameTransformer aNameTransformer,
   *                       NameTransformer aQualifiedTransformer, DescriptorPath aTypeToPath,
   *                       DescriptorPath aTypeToOverride, TypeChecker aHandleCompatChecker,
   *                       const FixedTypeMapping& aFixedMapping, bool aVerbose);
   */
  ToFileDescriptor(aFd, aNameTransformer, aQualifiedTransformer, aTypeToPath, aTypeToOverride, aHandleCompatChecker, aFixedMapping, aVerbose) {
    const pType = this.pType;
    const name = pType.GetName();
    aFd.name = aNameTransformer(pType);
    aFd.nameQualified = aQualifiedTransformer(pType);

    const rtti = CRTTISystem.Get();
    const aliasName = rtti.nativeToScript.Get(name);
    if (aliasName && !rtti.types.Get(deref(aliasName))) {
      aFd.alias = deref(aliasName).ToString();
    }

    aFd.trueName = name.ToString();
    aFd.size = pType.GetSize();
    aFd.alignment = pType.GetAlignment();
    aFd.directory = aTypeToPath(pType);
    aFd.override = aTypeToOverride(pType);
    aFd.usedAsHandle = aHandleCompatChecker(pType);

    if (pType.parent) {
      aFd.parent = aNameTransformer(pType.parent);
      aFd.parentQualified = aQualifiedTransformer(pType.parent);
      aFd.parentSize = pType.parent.GetSize();
    }

    for (const dir of this.mDirect) {
      switch (dir.GetType()) {
        case ERTTIType.Enum:
        case ERTTIType.BitField:
        case ERTTIType.Class: {
          const includeName = dir.GetName();

          // Redirect dependencies if they are part of the fixed mappings
          const it = aFixedMapping.find(includeName);
          if (it !== undefined) {
            aFd.includes.emplace(it);
          } else {
            aFd.includes.emplace(aTypeToPath(dir) + aNameTransformer(dir));
          }
          break;
        }
        case ERTTIType.Array: {
          aFd.includes.emplace('Containers/DynArray');
          break;
        }
        case ERTTIType.Name: {
          aFd.includes.emplace('CName');
          break;
        }
        case ERTTIType.WeakHandle:
        case ERTTIType.Handle: {
          aFd.includes.emplace('Handle');
          break;
        }
        case ERTTIType.StaticArray: {
          aFd.includes.emplace('Containers/StaticArray');
          break;
        }
        case ERTTIType.NativeArray:
        case ERTTIType.ResourceReference:
        case ERTTIType.ResourceAsyncReference:
        case ERTTIType.LegacySingleChannelCurve:
        case ERTTIType.Simple: {
          aFd.includes.emplace('NativeTypes');
          break;
        }
        default:
          break;
      }
    }

    for (const ind of this.mIndirect) {
      aFd.fwdDeclarations.emplace(aQualifiedTransformer(ind));
    }

    // std::array<std::tuple<std::map<uint64_t, const CProperty*>*, std::vector<PropertyDescriptor>*>, 2>
    const props = [[this.mPropertyMap, aFd.properties], [this.mHolderPropertyMap, aFd.holderProperties]];

    for (const propList of props) {
      for (const prop of propList[0]) { // {first, second} = [offset, property]
        const propTypeName = TypeToString(prop[1].type, aNameTransformer, aVerbose);
        const propTypeNameQualified = TypeToString(prop[1].type, aQualifiedTransformer, aVerbose);
        const propName = prop[1].name.ToString();

        propList[1].push(new PropertyDescriptor(propTypeName, propTypeNameQualified, propName, prop[0], prop[1].type.GetSize(), prop[1].type.GetAlignment()));
      }
    }
  }
}

// Handle some simple type conversions and fundamentals
// static std::unordered_map<std::string, std::string> s_typeMap  (a static local of TypeToString upstream)
const s_typeMap = new Map([
  ['Int8', 'int8_t'], ['Int16', 'int16_t'], ['Int32', 'int32_t'], ['Int64', 'int64_t'],
  ['Uint8', 'uint8_t'], ['Uint16', 'uint16_t'], ['Uint32', 'uint32_t'], ['Uint64', 'uint64_t'],
  ['Float', 'float'], ['Bool', 'bool'], ['String', 'CString'], ['gameItemID', 'ItemID'],
  ['Double', 'double']]);

/** std::string TypeToString(const RED4ext::rtti::IType* aType, NameTransformer aNameTransformer, bool aVerbose = false); */
function TypeToString(aType, aNameTransformer, aVerbose = false) {
  let typeName = '';

  switch (aType.GetType()) {
    case ERTTIType.WeakHandle: {
      typeName = 'WeakHandle<' + TypeToString(aType.GetInnerType(), aNameTransformer, aVerbose) + '>';
      break;
    }
    case ERTTIType.Handle: {
      typeName = 'Handle<' + TypeToString(aType.GetInnerType(), aNameTransformer, aVerbose) + '>';
      break;
    }
    case ERTTIType.Array: {
      typeName = 'DynArray<' + TypeToString(aType.GetInnerType(), aNameTransformer, aVerbose) + '>';
      break;
    }
    case ERTTIType.ResourceAsyncReference: {
      typeName = 'RaRef<' + TypeToString(aType.innerType, aNameTransformer, aVerbose) + '>';
      break;
    }
    case ERTTIType.ResourceReference: {
      typeName = 'Ref<' + TypeToString(aType.innerType, aNameTransformer, aVerbose) + '>';
      break;
    }
    case ERTTIType.LegacySingleChannelCurve: {
      typeName = 'CurveData<' + TypeToString(aType.curveType, aNameTransformer, aVerbose) + '>';
      break;
    }
    case ERTTIType.StaticArray: {
      if (aType.GetAlignment() >= 8) { // sizeof(void*)
        typeName = 'alignas(' + aType.GetAlignment() + ') ';
      }
      const staticArray = aType; // static_cast<const RED4ext::CRTTIStaticArrayType*>(aType)
      typeName += 'StaticArray<' + TypeToString(staticArray.GetInnerType(), aNameTransformer, aVerbose) + ', ' + staticArray.GetMaxLength() + '>';
      break;
    }
    case ERTTIType.NativeArray: {
      const nativeArray = aType; // static_cast<const RED4ext::CRTTINativeArrayType*>(aType)
      typeName = 'NativeArray<' + TypeToString(nativeArray.GetInnerType(), aNameTransformer, aVerbose) + ', ' + nativeArray.GetMaxLength() + '>';
      break;
    }
    case ERTTIType.Name:
    case ERTTIType.Fundamental:
    case ERTTIType.Class:
    case ERTTIType.Simple:
    case ERTTIType.Enum:
    case ERTTIType.BitField: {
      const trueName = aType.GetName();
      const it = s_typeMap.get(trueName.ToString());
      if (it !== undefined) {
        typeName = it;
      } else {
        typeName = aNameTransformer(aType);
      }
    }
    // (no break upstream: the case falls into the default label)
    // case RED4ext::rtti::ERTTIType::Pointer:
    // case RED4ext::rtti::ERTTIType::ScriptReference:
    // eslint-disable-next-line no-fallthrough
    default: {
      break;
    }
  }

  if (typeName === '') {
    const trueName = aType.GetName();
    const size = aType.GetSize();
    const tName = aType.GetTypeName();

    // We don't have this type supported yet but we can put some bytes in as placeholder as we know its size
    typeName = 'std::array<uint8_t, ' + size + '>/* UNHANDLED: ' + trueName.ToString() + ' (' + tName.c_str() + ') */';
  }

  if (aVerbose) {
    typeName += ' /* align(' + aType.GetAlignment() + ') size(' + aType.GetSize() + ') */';
  }

  return typeName;
}

/** void EmitBulkGenerated(std::filesystem::path aOutPath, const std::set<std::string>& aIncludes); */
function EmitBulkGenerated(aOutPath, aIncludes) {
  io().createDirectories(aOutPath);
  aOutPath = io().join(aOutPath, 'Scripting', 'Natives.cpp');

  const o = new OfStream(aOutPath);

  o.out('#ifndef RED4EXT_STATIC_LIB', endl);
  o.out("#error Please define 'RED4EXT_STATIC_LIB' to compile this file.", endl);
  o.out('#endif', endl);
  o.out(endl);

  for (const inc of aIncludes) {
    o.out('#include <RED4ext/', inc, '.hpp>', endl);
  }
  o.close();
}

/**
 * void Dump(std::filesystem::path aOutPath, std::filesystem::path aIncludePath = "", bool aVerbose = false,
 *           bool aExtendedPath = false, bool aPropertyHolders = false);
 */
function Dump(aOutPath, aIncludePath = '', aVerbose = false, aExtendedPath = false, aPropertyHolders = false) {
  let translatedHeaders = false; // JS only: the include path is the directory of the translated modules
  if (aIncludePath === '') {
    // Use SDK path that was used to build this binary as a fallback
    aIncludePath = io().parentPath(io().parentPath(__filename)); // std::filesystem::path(__FILE__).parent_path().parent_path()
    translatedHeaders = true;
  }

  const rttiSystem = CRTTISystem.Get();
  const scriptable = rttiSystem.GetClass(new CName('IScriptable'));
  const serializable = rttiSystem.GetClass(new CName('ISerializable'));
  const redEvent = rttiSystem.GetClass(new CName('redEvent'));

  const descriptorMap = new Map(); // std::unordered_map<const RED4ext::CClass*, ClassDependencyBuilder>

  // Collect all the prefixes so we can determine nesting
  const prefixHierarchy = new Map(); // std::unordered_map<std::string, std::vector<std::string>>

  // Trim the preceeding lower-case suffix, this seems to be either a namespace or directory, or both
  const GetPrefix = aInput => {
    let i = 0;

    const uniqueNamespaces = [['AI', false], ['GpuApi', true], ['GpuWrapApiVertexPacking', true], ['GpuWrapApi', true]];

    for (const [name, isSpecialCase] of uniqueNamespaces) {
      if (aInput.length >= name.length && aInput.startsWith(name)) {
        i = name.length;
        if (isSpecialCase) {
          return aInput.substr(0, i);
        }
      }
    }

    // Special case of "in", this will break directory layout for "ink", "interop", etc..
    if (aInput.startsWith('inGame')) {
      return '';
    }

    for (; i < aInput.length; ++i) {
      if (isupper(aInput[i])) {
        break;
      }
    }

    if (i === 0) return '';

    return aInput.substr(0, i);
  };

  // First pass gather all properties and descriptors
  rttiSystem.types.for_each((aName, aType) => {
    if (aType.GetType() === ERTTIType.Class) {
      const classType = aType; // static_cast<const RED4ext::CClass*>(aType)
      if (classType.flags.isNative) {
        const builder = new ClassDependencyBuilder();
        builder.pType = classType;

        for (let i = 0; i < classType.unk118.Size(); ++i) {
          const prop = classType.unk118.get(i);
          if (!prop.flags.inValueHolder) {
            builder.mPropertyMap.emplace(prop.valueOffset, prop);
          } else if (aPropertyHolders) {
            builder.mHolderPropertyMap.emplace(prop.valueOffset, prop);
          }
        }

        if (!descriptorMap.has(classType)) descriptorMap.set(classType, builder); // descriptorMap.emplace(classType, builder);
      }
    }

    switch (aType.GetType()) {
      case ERTTIType.Class:
      case ERTTIType.Enum:
      case ERTTIType.BitField: {
        const prefix = GetPrefix(aName.ToString());
        if (prefix !== '') {
          prefixHierarchy.set(prefix, []); // prefixHierarchy[prefix] = std::vector<std::string>();
        }
        break;
      }
      default:
        break;
    }
  });

  // Build a mapped list of nested prefixes
  for (const [prefix, children] of prefixHierarchy) {
    // Special case for localization (prevents loc::alization and rend::er namespaces)
    if (prefix !== 'localization' && prefix !== 'render') {
      for (let i = 0; i < prefix.length; ++i) {
        const testPrefix = prefix.substr(0, i + 1);

        // Find a substring of ourselves somewhere else in the list
        if (prefixHierarchy.has(testPrefix)) {
          children.push(testPrefix);
        }
      }
    } else {
      children.push(prefix);
    }

    // for (auto it = children.rbegin(); it != children.rend(); ++it): `next` is the element before `it` in the vector
    for (let it = children.length - 1; it >= 0; --it) {
      const next = it - 1;
      if (next >= 0) {
        children[it] = children[it].substr(children[next].length, children[it].length - children[next].length);
      }
    }
  }

  // Second pass traverse parents to move properties into parent class if it happened to be abstract
  for (const [classType, builder] of descriptorMap) {
    const stack = []; // std::stack<const RED4ext::CClass*>

    let parent = classType.parent;
    while (parent) {
      stack.push(parent);
      parent = parent.parent;
    }

    let it = builder.mPropertyMap.begin();
    while (it !== builder.mPropertyMap.end() && stack.length !== 0) {
      const parentClass = stack[stack.length - 1]; // stack.top()

      if (builder.mPropertyMap.keyAt(it) < parentClass.GetSize()) { // Property offset fits within this parent class
        const pit = descriptorMap.get(parentClass);
        if (pit !== undefined) {
          pit.mPropertyMap.set(builder.mPropertyMap.keyAt(it), builder.mPropertyMap.valueAt(it));
          it = builder.mPropertyMap.eraseAt(it);
          continue;
        }
      } else {
        it = builder.mPropertyMap.begin();
        stack.pop();
        continue;
      }
      ++it;
    }
  }

  const GetGeneratedPath = aType => {
    const name = aType.GetName();
    let pathPrefix = GetPrefix(name.ToString());
    if (pathPrefix !== '') {
      const it = prefixHierarchy.get(pathPrefix);
      if (it !== undefined) {
        pathPrefix = accumulate(it, '/');
      }

      pathPrefix += '/';
    }

    // Additional categorization
    if (aExtendedPath) {
      if (aType.GetType() === ERTTIType.Class) {
        const pClass = aType; // static_cast<const RED4ext::CClass*>(aType)
        if (pClass.IsA(redEvent)) {
          return pathPrefix + 'event/';
        } else if (pClass.IsA(scriptable)) {
          return pathPrefix + 'scriptable/';
        } else if (pClass.IsA(serializable)) {
          return pathPrefix + 'serializable/';
        } else {
          return pathPrefix + 'types/';
        }
      } else if (aType.GetType() === ERTTIType.Enum) {
        return pathPrefix + 'enum/';
      } else if (aType.GetType() === ERTTIType.BitField) {
        return pathPrefix + 'bitfield/';
      }
    }

    return 'Scripting/Natives/Generated/' + pathPrefix;
  };

  const GetOverridePath = aType => {
    const name = aType.GetName().ToString();
    const path = 'Scripting/Natives/' + name + '.hpp';
    if (io().exists(io().join(aIncludePath, path))) {
      return path;
    }
    // JS only: next to this module the hand-written headers are their translations (see the top of the file)
    if (translatedHeaders && io().exists(io().join(aIncludePath, 'Scripting/Natives/' + name + '.js'))) {
      return path;
    }
    return '';
  };

  // Remove the prefix from the class
  const SanitizeType = aType => {
    const name = aType.GetName();
    const fullName = name.ToString();
    const prefix = GetPrefix(fullName);
    return fullName.substr(prefix.length, fullName.length - prefix.length);
  };

  // Convert the prefixes into a namespace
  const GetNamespace = aPrefix => {
    let ns = '';
    if (aPrefix !== '') {
      const it = prefixHierarchy.get(aPrefix);
      if (it !== undefined) {
        ns = accumulate(it, '::');
      }
    }
    return ns;
  };

  // Combine the namespace and sanitized name
  const QualifiedType = aType => {
    const name = aType.GetName();
    const fullName = name.ToString();
    const prefix = GetPrefix(fullName);
    const stripped = fullName.substr(prefix.length, fullName.length - prefix.length);
    const ns = GetNamespace(prefix);
    return ns === '' ? stripped : ns + '::' + stripped;
  };

  const IsHandleCompatible = aType => {
    if (aType.GetType() === ERTTIType.Class) {
      return aType.IsA(serializable); // reinterpret_cast<const CClass*>(aType)->IsA(serializable)
    }
    return false;
  };

  const fixedMapping = new FixedTypeMapping([['ISerializable', 'ISerializable'],
    ['IScriptable', 'Scripting/IScriptable'],
    ['ScriptGameInstance', 'Scripting/Natives/ScriptGameInstance'],
    ['gameItemID', 'NativeTypes'],
    ['CBaseEngine', 'GameEngine'],
    ['BaseGameEngine', 'GameEngine'],
    ['CGameEngine', 'GameEngine'],
    ['UpdateBucketEnum', 'SystemUpdate'],
    ['worldGlobalNodeRef', 'NativeTypes']]);

  // std::regex is ECMAScript by default: the patterns are the same in JS
  const invalidChars = new RegExp(INVALID_CHARACTERS);     // std::regex invalidChars(INVALID_CHARACTERS);
  const invalidKeywords = new RegExp(INVALID_KEYWORDS);    // std::regex invalidKeywords(INVALID_KEYWORDS);
  const everyInvalidChar = new RegExp(INVALID_CHARACTERS, 'g');   // std::regex_replace replaces every match
  const everyInvalidKeyword = new RegExp(INVALID_KEYWORDS, 'g');

  /** NameSantizer: (const std::string& input, bool& modify) -> std::string */
  const nameSanitizer = (input, modify) => {
    modify.value = invalidChars.test(input) || invalidKeywords.test(input);
    let output = input.replace(everyInvalidChar, '_').replace(everyInvalidKeyword, '$&_');

    if (input !== '' && isdigit(input[0])) { // Starting with a number is invalid, prefix it
      output = '_' + output;
      modify.value = true;
    }
    return output;
  };

  // Third pass crawl dependencies, then build the File Descriptor to dump out
  const includeCollector = new StdSet(); // std::set<std::string>
  for (const [classType, builder] of descriptorMap) {
    if (builder.pType.parent) {
      builder.Accumulate(builder.pType.parent);
    }

    for (const [hash, prop] of builder.mPropertyMap) {
      RED4EXT_UNUSED_PARAMETER(hash);
      builder.Accumulate(prop.type);
    }

    if (aPropertyHolders) {
      for (const [hash, prop] of builder.mHolderPropertyMap) {
        RED4EXT_UNUSED_PARAMETER(hash);
        builder.Accumulate(prop.type);
      }
    }

    // Don't emit files for the fixed mappings
    const className = classType.GetName();
    const it = fixedMapping.find(className);
    if (it !== undefined) {
      continue;
    }

    const fileDescriptor = new ClassFileDescriptor();
    builder.ToFileDescriptor(fileDescriptor, SanitizeType, QualifiedType, GetGeneratedPath, GetOverridePath, IsHandleCompatible, fixedMapping, aVerbose);

    for (const inc of fileDescriptor.includes) {
      includeCollector.emplace(inc);
    }

    fileDescriptor.EmitFile(aOutPath, nameSanitizer);
  }

  rttiSystem.types.for_each((aName, aType) => {
    RED4EXT_UNUSED_PARAMETER(aName);

    switch (aType.GetType()) {
      case ERTTIType.Enum: {
        const pEnum = aType; // static_cast<const RED4ext::CEnum*>(aType)
        if (!pEnum.flags.isScripted) {
          const enumFd = new EnumFileDescriptor(pEnum, SanitizeType, QualifiedType, GetGeneratedPath);
          enumFd.EmitFile(aOutPath, nameSanitizer);
        }
        break;
      }
      case ERTTIType.BitField: {
        const pEnum = aType; // static_cast<const RED4ext::CBitfield*>(aType)
        if (!pEnum.flags.isScripted) {
          const bfFd = new BitfieldFileDescriptor(pEnum, SanitizeType, QualifiedType, GetGeneratedPath);
          bfFd.EmitFile(aOutPath, nameSanitizer);
        }
        break;
      }
    }
  });

  EmitBulkGenerated(aOutPath, includeCollector);
}

module.exports = {
  GameReflection: {FixedTypeMapping, INVALID_CHARACTERS, INVALID_KEYWORDS, ClassFileDescriptor, EnumFileDescriptor, BitfieldFileDescriptor, ClassDependencyBuilder,
    TypeToString, EmitBulkGenerated, Dump},
  $js: {
    OfStream,
    /** Replaces the file system: {join(...parts), parentPath(path), exists(path), createDirectories(path), writeFile(path, text)}; null restores Node's. */
    setFileSystem(aFileSystem) { fileSystem = aFileSystem || null; },
    /** Streams that could not write their file since the last call: [{path, error}]. C++ ignores these silently. */
    failures() { const list = failed; failed = []; return list; },
  },
};

// `using` names of the header
module.exports.GameReflection.GetPrefix = Function; // using GetPrefix = std::function<std::string(const std::string&)>;
module.exports.GameReflection.NameSantizer = Function; // using NameSantizer = std::function<std::string(const std::string&, bool&)>;
module.exports.GameReflection.NameTransformer = Function; // using NameTransformer = std::function<std::string(const RED4ext::rtti::IType*)>;
module.exports.GameReflection.DescriptorPath = Function; // using DescriptorPath = std::function<std::string(const RED4ext::rtti::IType*)>;
module.exports.GameReflection.NamespaceTransformer = Function; // using NamespaceTransformer = std::function<std::vector<std::string>(const RED4ext::rtti::IType*)>;
module.exports.GameReflection.TypeChecker = Function; // using TypeChecker = std::function<bool(const RED4ext::rtti::IType*)>;

// included by the -inl.hpp (after the declarations above)
const {CRTTISystem} = require('../RTTISystem.js');
require('../Scripting/CProperty.js');
