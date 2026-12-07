'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/SemVer.hpp + SemVer-inl.hpp (src/Api/v1/SemVer.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
const {u8, u16, u32, i32} = require('../../../runtime/ints.js');
const {overloadSet} = require('../../../runtime/overload.js');

const RED4EXT_V1_SEMVER_PRERELEASE_TYPE_NONE = 0;
const RED4EXT_V1_SEMVER_PRERELEASE_TYPE_ALPHA = 1;
const RED4EXT_V1_SEMVER_PRERELEASE_TYPE_BETA = 2;
const RED4EXT_V1_SEMVER_PRERELEASE_TYPE_RC = 3;

class PrereleaseInfo {
  constructor() {
    this.type = 0;   // uint32_t
    this.number = 0; // uint32_t
  }
  lt(aRhs) { return CompareSemVerPrerelease(this, aRhs) < 0; }
  le(aRhs) { return CompareSemVerPrerelease(this, aRhs) <= 0; }
  gt(aRhs) { return CompareSemVerPrerelease(this, aRhs) > 0; }
  ge(aRhs) { return CompareSemVerPrerelease(this, aRhs) >= 0; }
  eq(aRhs) { return CompareSemVerPrerelease(this, aRhs) === 0; }
  ne(aRhs) { return CompareSemVerPrerelease(this, aRhs) !== 0; }
}
L.struct(PrereleaseInfo, 'v1::SemVer::PrereleaseInfo', {fields: {type: 'uint32_t', number: 'uint32_t'}});

class SemVer {
  constructor() {
    this.major = 0; // uint8_t
    this.minor = 0; // uint16_t
    this.patch = 0; // uint32_t
    this.prerelease = new PrereleaseInfo();
  }
  lt(aRhs) { return CompareSemVer(this, aRhs) < 0; }
  le(aRhs) { return CompareSemVer(this, aRhs) <= 0; }
  gt(aRhs) { return CompareSemVer(this, aRhs) > 0; }
  ge(aRhs) { return CompareSemVer(this, aRhs) >= 0; }
  eq(aRhs) { return CompareSemVer(this, aRhs) === 0; }
  ne(aRhs) { return CompareSemVer(this, aRhs) !== 0; }
}
SemVer.PrereleaseInfo = PrereleaseInfo;
L.struct(SemVer, 'v1::SemVer', {fields: {major: 'uint8_t', minor: 'uint16_t', patch: 'uint32_t', prerelease: 'PrereleaseInfo'}});

function CreateSemVer(aMajor, aMinor, aPatch, aPrereleaseType, aPrereleaseNumber) {
  const version = new SemVer();
  version.major = u8(aMajor);
  version.minor = u16(aMinor);
  version.patch = u32(aPatch);
  version.prerelease.type = u32(aPrereleaseType);
  version.prerelease.number = u32(aPrereleaseNumber);
  return version;
}

/**
 * @return < 0 if lhs is lower than rhs, 0 if they are equal, > 0 if lhs is greater than rhs.
 * `patch` is uint32_t: the difference wraps and is returned as int32_t, exactly as upstream.
 */
function CompareSemVer(aLhs, aRhs) {
  if (aLhs.major !== aRhs.major) return aLhs.major - aRhs.major;
  else if (aLhs.minor !== aRhs.minor) return aLhs.minor - aRhs.minor;
  else if (aLhs.patch !== aRhs.patch) return i32(aLhs.patch - aRhs.patch);
  return CompareSemVerPrerelease(aLhs.prerelease, aRhs.prerelease);
}

function CompareSemVerPrerelease(aLhs, aRhs) {
  if (aLhs.type !== aRhs.type) return i32(aLhs.type - aRhs.type);
  else if (aLhs.number !== aRhs.number) return i32(aLhs.number - aRhs.number);
  return 0;
}

const RED4EXT_V1_SEMVER_EX = (major, minor, patch, prereleaseType, prereleaseNumber) => CreateSemVer(major, minor, patch, prereleaseType, prereleaseNumber);
const RED4EXT_V1_SEMVER = (major, minor, patch) => RED4EXT_V1_SEMVER_EX(major, minor, patch, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_NONE, 0);

/** std::wstring std::to_wstring(const RED4ext::v1::SemVer& aVersion)  (FileVer.hpp adds the overload for v1::FileVer) */
const to_wstring = overloadSet('std::to_wstring');
to_wstring.add(SemVer, function to_wstring(aVersion) {
  let stream = aVersion.major + '.' + aVersion.minor + '.' + aVersion.patch;
  if (aVersion.prerelease.type !== RED4EXT_V1_SEMVER_PRERELEASE_TYPE_NONE) {
    stream += '-';
    switch (aVersion.prerelease.type) {
      case RED4EXT_V1_SEMVER_PRERELEASE_TYPE_ALPHA: stream += 'alpha'; break;
      case RED4EXT_V1_SEMVER_PRERELEASE_TYPE_BETA: stream += 'beta'; break;
      case RED4EXT_V1_SEMVER_PRERELEASE_TYPE_RC: stream += 'rc'; break;
      default: stream += 'unknown'; break;
    }
    stream += '.' + aVersion.prerelease.number;
  }
  return stream;
});

module.exports = {v1: {SemVer, CreateSemVer, CompareSemVer, CompareSemVerPrerelease},
  RED4EXT_V1_SEMVER_PRERELEASE_TYPE_NONE, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_ALPHA, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_BETA, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_RC,
  RED4EXT_V1_SEMVER_EX, RED4EXT_V1_SEMVER, $global: {std: {to_wstring}}};
