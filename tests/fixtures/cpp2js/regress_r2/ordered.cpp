// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: std::map / std::set iterate in sorted key order; unordered containers keep insertion order.
#include <map>
#include <set>
#include <string>
#include <unordered_map>

int OrdMapFirst() { std::map<int, int> m{{2, 20}, {1, 10}}; int first = 0; for (auto& [k, v] : m) { first = k; break; } return first; }
int OrdSetOrder() { std::set<int> s{3, 1, 2}; int r = 0; for (int x : s) r = r * 10 + x; return r; }
std::string OrdMapStrKeys() { std::map<std::string, int> m; m["b"] = 1; m["a"] = 2; m["c"] = 3; std::string out; for (const auto& kv : m) out += kv.first; return out; }
int OrdUnorderedSum() { std::unordered_map<int, int> m{{2, 20}, {1, 10}}; int s = 0; for (auto& [k, v] : m) s += v; return s; }
int OrdSetNegative() { std::set<int> s{5, -3, 0}; int r = 0; for (int x : s) { r = x; break; } return r; }
int OrdPairSet() { std::set<std::pair<int, int>> s; s.insert(std::make_pair(2, 1)); int n = 0; for (const auto& p : s) n += p.first; return n; }
