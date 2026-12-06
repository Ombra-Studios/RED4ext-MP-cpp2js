// Synthetic regression fixture (cpp2js evaluation round 1): container copy/move construction and value semantics.
#include <map>
#include <set>
#include <utility>
#include <vector>

struct Point { int x; };

std::vector<int> gValues{1, 2, 3};

int CopyCtorLen() { std::vector<int> b(gValues); b.push_back(4); return (int)(gValues.size() + b.size()); }
int CopyTemporary() { auto b = std::vector<int>(gValues); b.push_back(4); return (int)(gValues.size() * 10 + b.size()); }
int MoveIntoNew() { std::vector<int> a{5, 6}; std::vector<int>* p = new std::vector<int>(std::move(a)); return (int)p->size(); }
int SizedCtor() { std::vector<int> v(4); return (int)v.size(); }
int FillCtor() { std::vector<int> v(3, 7); return v[0] + v[1] + v[2]; }
int RangeCtor() { std::vector<int> v(gValues.begin(), gValues.end()); v.push_back(9); return (int)(gValues.size() * 10 + v.size()); }
int CopyInit() { std::vector<int> a{1}; std::vector<int> b = a; b.push_back(2); return (int)a.size(); }
int AssignCopy() { std::vector<int> a{1}; std::vector<int> b; b = a; b.push_back(2); return (int)a.size(); }
int AddByValue(std::vector<int> v) { v.push_back(9); return (int)v.size(); }
int CallerByValue() { std::vector<int> a{1}; AddByValue(a); return (int)a.size(); }
int SizeByConstRef(const std::vector<int>& v) { return (int)v.size(); }
int CallerConstRef() { std::vector<int> a{1, 2}; return SizeByConstRef(a); }
int MapCopy() { std::map<int, int> m{{1, 1}}; std::map<int, int> n = m; n[2] = 2; return (int)m.size(); }
int MapCtorCopy() { std::map<int, int> m{{1, 1}}; std::map<int, int> n(m); n[2] = 2; return (int)(m.size() * 10 + n.size()); }
int SetCopy() { std::set<int> s{1}; std::set<int> t(s); t.insert(2); return (int)s.size(); }
int NestedPush() { std::vector<std::vector<int>> outer; std::vector<int> inner{1}; outer.push_back(inner); inner.push_back(2); return (int)outer[0].size(); }
int StructElements() { std::vector<Point> a; a.push_back(Point{1}); std::vector<Point> b(a); b[0].x = 5; return a[0].x; }
int MapOfVectors() { std::map<int, std::vector<int>> m; std::vector<int> v{1}; m[1] = v; v.push_back(2); return (int)m[1].size(); }

struct Bag {
    std::vector<int> items;
    Bag* next = nullptr;
    const std::vector<int>& Ref() const { return items; }
    std::vector<int> Get() const { return items; }
};
int AutoFromRef() { Bag b; b.items.push_back(1); auto c = b.Get(); c.push_back(2); auto d = b.Ref(); d.push_back(3); return (int)b.items.size(); }
int PointerFieldCopy() { Bag a; Bag b; a.next = &b; Bag c = a; c.items.push_back(1); return (c.next == &b ? 1 : 0) + (int)a.items.size() * 10; }
