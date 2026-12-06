// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: references bound to container elements (index, front/back/at, map subscript).
#include <map>
#include <string>
#include <vector>

struct RfPt { int x; int y; };

int RefIdxChange() { std::vector<int> v{1, 2, 3}; int i = 0; int& r = v[i]; i = 2; r = 9; return v[0] * 10 + v[2]; }
int RefAutoFront() { std::vector<int> v{1, 2}; auto& f = v.front(); f = 8; return v[0]; }
int RefAutoBack() { std::vector<int> v{1, 2}; auto& b = v.back(); v.push_back(5); b = 7; return v[1] * 10 + v[2]; }
int RefAt() { std::vector<int> v{1, 2, 3}; int k = 1; int& r = v.at(k); k = 0; r += 5; return v[1]; }
int RefMapIns() { std::map<std::string, int> m; int& c = m["k"]; c = 3; c += 1; return m["k"]; }
int RefMapInsertOnly() { std::map<int, int> m; int& c = m[5]; (void)c; return (int)m.size(); }
int RefPlain() { int a = 1; int& r = a; r = 4; return a; }
int RefMemberIdx() { std::vector<RfPt> v{{1, 1}, {2, 2}}; int i = 0; int& r = v[i].y; i = 1; r = 9; return v[0].y * 10 + v[1].y; }
