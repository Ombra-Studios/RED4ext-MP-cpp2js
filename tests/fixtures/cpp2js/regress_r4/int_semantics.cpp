// Synthetic cpp2js regression fixture (round 4), written for the RED4ext-MP tests; not copied from any plugin.
// Patterns: 64-bit flag enums, npos comparisons, unsigned division, signed 64-bit shifts, ~ on narrow types,
// BigInt 64-bit sums, constant float division, bool compound assignment, multi-character literals.
#include <cstdint>
#include <string>

enum class IsFlag : uint64_t { A = 1ull << 33, B = 1ull << 2, C };
uint64_t IsFlagA() { return static_cast<uint64_t>(IsFlag::A); }
uint64_t IsFlagC() { return static_cast<uint64_t>(IsFlag::C); }
enum IsSmall { S0 = 1 << 3, S1, S2 = S0 | 64 };
int IsSmallS2() { return S2 + S1; }

bool IsNposLess(const std::string& s) { size_t p = s.find('x'); return p < s.size(); }
bool IsNposGreater(const std::string& s) { auto p = s.find('x'); return p > 3; }

uint32_t IsDivU(int a, uint32_t b) { return a / b; }
int64_t IsDivU64(int a, uint32_t b) { int64_t r = a / b; return r; }
int IsModU(int a, uint32_t b) { return a % b; }

int64_t IsShl(int64_t a) { return a << 1; }
int64_t IsShl4(int64_t a) { return a << 4; }
int64_t IsShr(int64_t a) { return a >> 1; }
uint64_t IsShlWide(uint64_t a) { return a << 63; }
int IsNotU8(uint8_t a) { return ~a; }
int IsNotU16(uint16_t a) { return ~a; }
uint32_t IsNotU32(uint32_t a) { return ~a; }

uint64_t IsBigSum() { uint64_t a = 0xFFFFFFFFFFFFFFFF; uint64_t b = a + a; return b; }

float IsThird() { return 1.0f / 3; }
float IsThirdLocal() { float x = 1.0f / 3.0f; return x; }

bool IsBoolAdd(int a) { bool b = a; b += 1; return b; }
bool IsBoolAnd(int a) { bool b = true; b &= a; return b; }

int IsFourCC() { return 'RIFF'; }
int IsTwoChars() { return 'AB'; }
