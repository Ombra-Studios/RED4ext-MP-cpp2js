// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: 32-bit integer multiplication with large literal constants (hash / PRNG mixing in expression form).
#include <cstdint>

uint32_t MuId(uint32_t x) { return x; }
uint32_t MuRet() { uint32_t a = 2654435769u; return a * 2246822507u; }
uint32_t MuInit() { uint32_t a = 2654435769u; uint32_t r = a * 0x85EBCA6B; return r; }
uint32_t MuArg() { uint32_t a = 2654435769u; return MuId(a * 0x85EBCA6B); }
int MuCmp() { uint32_t a = 2654435769u; return a * 0x85EBCA6B == 3238976083u; }
int MuSigned() { int a = 123456789; return a * 987654321; }
uint32_t MuVar() { uint32_t a = 3, k = 5; return a * k; }
uint32_t MuSmall() { uint32_t a = 4000000000u; return a * 3u; }
uint32_t MuMix(uint32_t h) { h ^= h >> 16; h = h * 0x7feb352d; h ^= h >> 15; return h; }
