// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: signed/unsigned comparisons and 64-bit unsigned wraparound.
#include <cstdint>
#include <vector>

int SgMix() { int a = -1; unsigned int b = 1; return a < b ? 1 : 0; }
int SgMixEq() { int a = -1; unsigned int b = 4294967295u; return a == b ? 1 : 0; }
int SgMixOk() { int a = 2; unsigned int b = 1; return a > b ? 1 : 0; }
size_t SgSizeSub() { size_t a = 0; return a - 1; }
unsigned long long SgUllDec() { unsigned long long a = 0; a--; return a; }
size_t SgSizeSubOk() { size_t a = 5; return a - 1; }
int SgSizeLoop() { std::vector<int> v{1, 2, 3}; int s = 0; for (size_t i = 0; i < v.size(); i++) s += v[i]; return s; }
