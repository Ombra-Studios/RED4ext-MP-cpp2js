// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: emplace_back with constructor arguments for pairs, strings and plugin classes.
#include <string>
#include <utility>
#include <vector>

struct EmItem { int a; int b; EmItem(int x, int y) : a(x), b(y) {} };
struct EmWrap { int w; explicit EmWrap(int x) : w(x * 2) {} };

int EmPair() { std::vector<std::pair<int, int>> v; v.emplace_back(1, 2); return v[0].first * 10 + v[0].second; }
int EmStr() { std::vector<std::string> v; v.emplace_back(3, 'x'); return (int)v[0].size(); }
int EmClass() { std::vector<EmItem> v; v.emplace_back(4, 5); return v[0].a + v[0].b; }
int EmOneArg() { std::vector<EmWrap> v; v.emplace_back(3); return v[0].w; }
int EmEmpty() { std::vector<int> v; v.emplace_back(); return (int)v.size() * 10 + v[0]; }
void EmUnknown(std::vector<Ext::Thing>& v) { v.emplace_back(1, 2); }
