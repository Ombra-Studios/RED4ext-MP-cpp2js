// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: size() results are unsigned 64-bit: signed comparisons, differences and size()-1 stored in locals.
#include <cstdint>
#include <string>
#include <vector>

int SuCmp() { std::vector<int> v{1}; int k = -1; return k < v.size() ? 1 : 0; }
int SuCmpStr() { std::string s = "ab"; int k = -1; return s.size() > k ? 1 : 0; }
int SuDiff() { std::vector<int> a{1}, b{1, 2}; return a.size() - b.size() > 0 ? 1 : 0; }
int SuAuto() { std::vector<int> v; auto n = v.size() - 1; return n > 100 ? 1 : 0; }
int SuSizeT() { std::vector<int> v; size_t n = v.size() - 1; return (int)(n > 5); }
int SuLoop() { std::vector<int> v{4, 5, 6}; int t = 0; for (int i = 0; i < v.size(); ++i) t += v[i]; return t; }
int SuOk() { std::vector<int> v{1, 2, 3}; size_t n = v.size() - 1; return (int)n; }
int SuMax() { size_t best = SIZE_MAX; std::vector<int> v{3}; if (v.size() < best) best = v.size(); return (int)best; }
int SuLastIndex() { std::vector<int> v; int last = v.size() - 1; return last; }
int SuCastDiff() { std::vector<int> a{1}, b{1, 2, 3}; return (int)(a.size() - b.size()); }
