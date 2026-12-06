// Synthetic cpp2js regression fixture (round 4), written for the RED4ext-MP tests; not copied from any plugin.
// Patterns: T& arguments bound to map elements and side-effecting subscripts; explicitly qualified member calls.
#include <map>

void RqBump(int& r) { r += 5; }
int RqMapElem() { std::map<int, int> m; m[1] = 1; RqBump(m[1]); return m[1]; }
int RqMapNew() { std::map<int, int> m; RqBump(m[7]); return m[7] * 10 + (int)m.size(); }
int RqIndexOnce() { int i = 0; int a[3] = {0, 0, 0}; RqBump(a[i++]); return a[0] * 100 + a[1] * 10 + i; }

struct RqBase {
  int v = 1;
  virtual int Get() { return v; }
};
struct RqDer : RqBase {
  int Get() override { return this->RqBase::Get() + 100; }
};
int RqQualifiedObj() { RqDer d; return d.RqBase::Get(); }
int RqQualifiedThis() { RqDer d; return d.Get(); }
int RqQualifiedPtr() { RqDer d; RqDer* p = &d; return p->RqBase::Get(); }
