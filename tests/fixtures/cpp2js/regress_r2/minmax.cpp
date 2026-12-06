// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: std::min / std::max over an initializer list.
#include <algorithm>

int MmMinInit() { return std::min({4, 2, 8}); }
int MmMaxInit() { int a = 3, b = 9; return std::max({a, b, 1}); }
int MmMinCmp() { return std::min({4, 2, 8}, [](int x, int y) { return x > y; }); }
