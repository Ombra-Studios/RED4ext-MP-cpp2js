// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: by-value range-for over containers of structs / containers, structured bindings over maps.
#include <map>
#include <vector>

struct RcPt { int x; int y; };

int RangeCopy() { std::vector<RcPt> v{{1, 1}, {2, 2}}; for (auto p : v) p.x = 0; int s = 0; for (auto& p : v) s += p.x; return s; }
int RangeCopyTyped() { std::vector<RcPt> v{{1, 1}, {2, 2}}; for (RcPt p : v) { p.y = 5; } int s = 0; for (const auto& p : v) s += p.y; return s; }
int RangeRefWrites() { std::vector<RcPt> v{{1, 1}, {2, 2}}; for (auto& p : v) p.x = 10; return v[0].x + v[1].x; }
int RangeNested() { std::vector<std::vector<int>> v{{1}, {2}}; for (auto inner : v) inner.push_back(9); return (int)(v[0].size() + v[1].size()); }
int RangeBindingCopy() { std::map<int, RcPt> m; m[1] = RcPt{1, 2}; for (auto [k, p] : m) p.x = 7; return m[1].x; }
int RangeBindingRefWrite() { std::map<int, int> m{{1, 10}, {2, 20}}; for (auto& [k, v] : m) v += k; return m[1] + m[2]; }
