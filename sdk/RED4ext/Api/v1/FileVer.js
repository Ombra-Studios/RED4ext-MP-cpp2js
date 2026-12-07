'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/FileVer.hpp + FileVer-inl.hpp (src/Api/v1/FileVer.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
const {u16} = require('../../../runtime/ints.js');
const {overloadSet} = require('../../../runtime/overload.js');

class FileVer {
  constructor() {
    this.major = 0;    // uint16_t
    this.minor = 0;    // uint16_t
    this.build = 0;    // uint16_t
    this.revision = 0; // uint16_t
  }
  // inline bool operator<(const FileVer&, const FileVer&) and friends
  lt(aRhs) { return CompareFileVer(this, aRhs) < 0; }
  le(aRhs) { return CompareFileVer(this, aRhs) <= 0; }
  gt(aRhs) { return CompareFileVer(this, aRhs) > 0; }
  ge(aRhs) { return CompareFileVer(this, aRhs) >= 0; }
  eq(aRhs) { return CompareFileVer(this, aRhs) === 0; }
  ne(aRhs) { return CompareFileVer(this, aRhs) !== 0; }
}
L.struct(FileVer, 'v1::FileVer', {fields: {major: 'uint16_t', minor: 'uint16_t', build: 'uint16_t', revision: 'uint16_t'}});

function CreateFileVer(aMajor, aMinor, aBuild, aRevision) {
  const version = new FileVer();
  version.major = u16(aMajor);
  version.minor = u16(aMinor);
  version.build = u16(aBuild);
  version.revision = u16(aRevision);
  return version;
}

/**
 * Compare two file versions.
 * @return < 0 if lhs is lower than rhs, 0 if they are equal, > 0 if lhs is greater than rhs.
 */
function CompareFileVer(aLhs, aRhs) {
  if (aLhs.major !== aRhs.major) return aLhs.major - aRhs.major;
  else if (aLhs.minor !== aRhs.minor) return aLhs.minor - aRhs.minor;
  else if (aLhs.build !== aRhs.build) return aLhs.build - aRhs.build;
  else if (aLhs.revision !== aRhs.revision) return aLhs.revision - aRhs.revision;
  return 0;
}

/** #define RED4EXT_V1_FILEVER(major, minor, build, revision) */
const RED4EXT_V1_FILEVER = (major, minor, build, revision) => CreateFileVer(major, minor, build, revision);

/** std::wstring std::to_wstring(const RED4ext::v1::FileVer& aVersion)  (SemVer.hpp adds the overload for v1::SemVer) */
const to_wstring = overloadSet('std::to_wstring');
to_wstring.add(FileVer, aVersion => aVersion.major + '.' + aVersion.minor + '.' + aVersion.build + '.' + aVersion.revision);

module.exports = {v1: {FileVer, CreateFileVer, CompareFileVer}, RED4EXT_V1_FILEVER, $global: {std: {to_wstring}}};
