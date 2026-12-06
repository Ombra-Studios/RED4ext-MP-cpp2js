// Synthetic regression fixture (cpp2js evaluation round 1): casts of addresses to char/byte/void pointers.
#include <cstdint>

struct Blob { int a; };

int SumBytes(const char* p, int n) { int t = 0; for (int i = 0; i < n; i++) t += p[i]; return t; }
int CStyleCast() { Blob s{}; s.a = 7; return SumBytes((char*)&s, 4); }
int StaticCast() { Blob s{}; return SumBytes(static_cast<const char*>(static_cast<const void*>(&s)), 4); }
int ByteCast() { Blob s{}; const std::uint8_t* b = (const std::uint8_t*)&s; return b[0]; }
int LiteralCast() { return SumBytes((const char*)"ab", 2); }
