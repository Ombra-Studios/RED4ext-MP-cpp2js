// Synthetic regression fixture (cpp2js evaluation round 1): 64-bit integer arithmetic.
#include <cstdint>

int64_t Mul(int64_t a, int64_t b) { return a * b; }
uint64_t Big() { uint64_t a = 0xFFFFFFFFFFFFFFFFull; uint64_t b = a + 1; return b; }
bool IsMax(uint64_t v) { return v == 0xFFFFFFFFFFFFFFFFull; }
int Small(int a, int b) { return a * b; }
