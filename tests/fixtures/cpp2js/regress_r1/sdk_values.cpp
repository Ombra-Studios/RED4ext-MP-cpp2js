// Synthetic regression fixture (cpp2js evaluation round 1): value-initialised SDK POD structs.
#include <RED4ext/RED4ext.hpp>

bool FillVersion(RED4ext::v1::FileVer& o) { o.build = 88; return true; }
int UseFileVer() { RED4ext::v1::FileVer v{}; FillVersion(v); return v.build; }
int UseSemVer() { RED4ext::v1::SemVer s{}; s.major = 2; return s.major + s.prerelease.number; }
int UseDefault() { RED4ext::FileVer v; v.revision = 3; return v.revision + v.major; }
int CopyFileVer() { RED4ext::FileVer a{}; a.build = 1; RED4ext::FileVer b = a; b.build = 5; return a.build; }
