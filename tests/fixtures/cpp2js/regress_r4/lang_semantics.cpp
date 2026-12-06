// Synthetic cpp2js regression fixture (round 4), written for the RED4ext-MP tests; not copied from any plugin.
// Patterns: compound assignment on a struct with operator+=, destructors (scope end, delete, returned object),
// bit-fields, a switch whose body is one labelled statement, variables shared between case labels.
#include <cstdint>

struct LsVec { int x; int y; LsVec& operator+=(const LsVec& o) { x += o.x; y += o.y; return *this; } };
int LsVecAdd() { LsVec a{1, 2}; a += LsVec{1, 1}; return a.x * 10 + a.y; }

int g_lsLog = 0;
struct LsGuard {
  int id;
  LsGuard(int aId) : id(aId) {}
  ~LsGuard() { g_lsLog += id; }
};
int LsScope() { g_lsLog = 0; { LsGuard g(7); } return g_lsLog; }
int LsReturnBefore() { g_lsLog = 0; LsGuard g(3); return g_lsLog; }
int LsAfterReturn() { LsReturnBefore(); return g_lsLog; }
int LsDelete() { g_lsLog = 0; LsGuard* p = new LsGuard(5); delete p; return g_lsLog; }
LsGuard LsMake() { LsGuard g(9); return g; }

struct LsBits { uint8_t lo : 4, hi : 4; int s : 3; uint64_t wide : 40; };
int LsBitStore() { LsBits b{}; b.lo = 17; return b.lo; }
int LsBitSigned() { LsBits b{}; b.s = 5; return b.s; }
int LsBitInc() { LsBits b{}; b.hi = 15; b.hi++; return b.hi; }
int LsBitCompound() { LsBits b{}; b.lo = 3; b.lo += 14; return b.lo; }
int LsBitWide() { LsBits b{}; b.wide = 1; return (int)b.wide; }

int LsSwitchOne(int s) { int r = 0; switch (s) case 1: r = 5; return r; }
int LsSwitchShared(int s) { switch (s) { case 1: int a; a = 1; return a; case 2: a = 2; return a; } return 0; }
