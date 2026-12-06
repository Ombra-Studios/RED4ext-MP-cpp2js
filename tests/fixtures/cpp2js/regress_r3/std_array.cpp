// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: std::array<T, N> keeps its fixed size and value-initialised elements.
#include <array>
#include <string>

constexpr int kSaSlots = 4;
struct SaCell { int x = 3; };

int SaZero() { std::array<int, 3> a{}; return a[2]; }
int SaPad() { std::array<int, 3> a{1}; return a[0] * 10 + a[2]; }
int SaSize() { std::array<int, 3> a{}; return (int)a.size(); }
std::string SaStr() { std::array<std::string, 2> a{}; return a[1]; }
int SaRange() { std::array<int, 3> a{}; int n = 0; for (int x : a) n += x + 1; return n; }
int SaFill() { std::array<int, 4> a{}; a.fill(7); return a[0] + a[3]; }
int SaConstSize() { std::array<int, kSaSlots> a{}; return (int)a.size(); }
int SaStructs() { std::array<SaCell, 2> a{}; a.fill(SaCell{5}); a[0].x = 1; return a[0].x * 10 + a[1].x; }
int SaNoInit() { std::array<int, 2> a; a[0] = 4; return (int)a.size() + a[0]; }
int SaExtSize() { std::array<int, ExtConfig::kSlots> a{}; return (int)a.size(); }
