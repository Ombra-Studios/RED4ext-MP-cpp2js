// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: element count of arrays with sizeof(a) / sizeof(a[0]) and std::size.
#include <cstddef>
#include <iterator>

const int kSzArr[] = {1, 2, 3};
constexpr size_t kSzN = sizeof(kSzArr) / sizeof(kSzArr[0]);

int SzCount() { return (int)kSzN; }
int SzCountDeref() { return (int)(sizeof(kSzArr) / sizeof(*kSzArr)); }
int SzStdSize() { return (int)std::size(kSzArr); }
int SzLocal() { int a[4] = {0}; return (int)(sizeof a / sizeof a[0]); }
