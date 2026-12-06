// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: lambdas returning captured containers / structs by value.
#include <vector>

struct LrP { int x; };

int LrRetVec() { std::vector<int> a{1, 2}; auto f = [&]() { return a; }; auto c = f(); c[0] = 9; return a[0]; }
int LrRetStruct() { LrP p{1}; auto f = [&]() -> LrP { return p; }; LrP q = f(); q.x = 5; return p.x; }
int LrRetLocal() { auto f = []() { std::vector<int> t{1}; return t; }; auto c = f(); return (int)c.size(); }
