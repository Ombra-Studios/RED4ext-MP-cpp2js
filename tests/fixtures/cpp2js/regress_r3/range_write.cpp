// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: by-reference range-for whose body writes the loop variable itself (member calls that reassign, plain
// assignment to a pointer element), and by-value loops that change their copy.
#include <RED4ext/RED4ext.hpp>
#include <memory>
#include <optional>
#include <string>
#include <vector>

struct RwNode { int n = 1; };

static RED4ext::Handle<RED4ext::IScriptable> g_rwSlots[3];
static std::vector<std::string> g_rwLabels{"ab", "cde"};
static std::vector<RwNode*> g_rwNodes;
static std::vector<std::optional<int>> g_rwOpts{1, 2};
static std::vector<std::shared_ptr<RwNode>> g_rwOwned;

void RwDropSlots() { for (auto& s : g_rwSlots) s.Reset(); }
int RwSlotsAfterDrop(RED4ext::Handle<RED4ext::IScriptable> h) {
  for (auto& s : g_rwSlots) s = h;
  RwDropSlots();
  int n = 0;
  for (auto& s : g_rwSlots) { if (!s) n++; }
  return n;
}
int RwClearLabels() { for (auto& s : g_rwLabels) s.clear(); int t = 0; for (const auto& s : g_rwLabels) t += (int)s.size(); return t; }
int RwAppendLabels() { std::vector<std::string> v{"a", "b"}; for (auto& s : v) s.append("xy"); for (auto& s : v) s.push_back('z'); return (int)(v[0].size() + v[1].size()); }
int RwNullNodes() {
  RwNode a, b;
  g_rwNodes.clear();
  g_rwNodes.push_back(&a);
  g_rwNodes.push_back(&b);
  for (auto& p : g_rwNodes) p = nullptr;
  int n = 0;
  for (auto* p : g_rwNodes) { if (p == nullptr) n++; }
  return n;
}
int RwResetOpts() { for (auto& o : g_rwOpts) o.reset(); int n = 0; for (const auto& o : g_rwOpts) { if (!o.has_value()) n++; } return n; }
int RwResetOwned() {
  g_rwOwned.clear();
  g_rwOwned.push_back(std::make_shared<RwNode>());
  for (auto& p : g_rwOwned) p.reset();
  return g_rwOwned[0] == nullptr ? 1 : 0;
}
int RwByValueCopy() { std::vector<std::string> v{"abc"}; int t = 0; for (auto s : v) { s.clear(); t += (int)s.size(); } return t * 10 + (int)v[0].size(); }
int RwMoveOut() { std::vector<std::string> v{"ab", "c"}; std::vector<std::string> out; for (auto& s : v) out.push_back(std::move(s)); return (int)(v[0].size() + out[0].size() * 10); }
void RwBump(std::string& s) { s += "!"; }
int RwRefArg() { std::vector<std::string> v{"a", "b"}; for (auto& s : v) RwBump(s); return (int)(v[0].size() + v[1].size()); }
