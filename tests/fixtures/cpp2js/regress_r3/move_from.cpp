// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: moved-from containers, strings and smart pointers are left empty (intentional leak at shutdown).
#include <map>
#include <memory>
#include <string>
#include <utility>
#include <vector>

struct MfBag { std::vector<int> items; int count = 0; std::string name; };

static std::vector<int> g_mfList{1, 2};
static std::map<int, int> g_mfMap{{1, 2}};

void MfAbandon() { new std::vector<int>(std::move(g_mfList)); }
int MfAbandonSize() { MfAbandon(); return (int)g_mfList.size(); }
int MfMapAbandon() { new std::map<int, int>(std::move(g_mfMap)); return (int)g_mfMap.size(); }
int MfMoveInit() { std::vector<int> a{1, 2}; std::vector<int> b = std::move(a); return (int)a.size() * 10 + (int)b.size(); }
int MfMoveAssign() { std::vector<int> a{1, 2, 3}; std::vector<int> b; b = std::move(a); return (int)a.size() * 10 + (int)b.size(); }
int MfMoveStr() { std::string a = "abc"; std::string b = std::move(a); return (int)a.size() * 10 + (int)b.size(); }
int MfMoveSmart() { auto a = std::make_shared<MfBag>(); std::shared_ptr<MfBag> b = std::move(a); return (a == nullptr ? 1 : 0) + (b != nullptr ? 10 : 0); }
int MfMoveStruct() { MfBag a; a.items.push_back(4); a.count = 3; a.name = "n"; MfBag b = std::move(a); return (int)a.items.size() * 100 + b.count * 10 + (int)b.items.size(); }
int MfPush() { std::vector<std::vector<int>> all; std::vector<int> x{1}; all.push_back(std::move(x)); return (int)x.size() * 10 + (int)all[0].size(); }
struct MfOwner { std::string label; MfOwner(std::string s) : label(std::move(s)) {} };
int MfMemberInit() { MfOwner o("abcd"); return (int)o.label.size(); }
std::vector<int> MfReturnLocal() { std::vector<int> r{1, 2}; return std::move(r); }
int MfConstMove() { const std::vector<int> a{1, 2}; std::vector<int> b = std::move(a); return (int)(a.size() * 10 + b.size()); }
