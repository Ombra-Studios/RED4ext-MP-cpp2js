// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: 64-bit bitwise combine of hi/lo words and int64 arithmetic that overflows.
#include <cstdint>

uint64_t I6Combine() { uint32_t hi = 1, lo = 1; return (static_cast<uint64_t>(hi) << 32) | lo; }
uint64_t I6Mask() { uint64_t v = 4294967297ull; return v & 0xFFFFFFFFull; }
uint64_t I6Xor() { uint64_t a = 4294967296ull, b = 4294967297ull; return a ^ b; }
uint64_t I6Wide() { uint64_t v = 1; return (v << 60) | 1; }
int64_t I6Mul() { int64_t a = 3037000500; return a * a; }
int64_t I6Add() { int64_t a = 9007199254740000; a += 10000; return a; }
int64_t I6Small() { int64_t a = 40000; int64_t b = 30000; return a * b + 1; }
