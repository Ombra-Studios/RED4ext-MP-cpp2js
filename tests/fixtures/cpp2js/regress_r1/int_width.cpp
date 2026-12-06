// Synthetic regression fixture (cpp2js evaluation round 1): fixed-width integer conversions on every store.
#include <cstdint>

struct Packed { int x; uint8_t b; };

int Trunc(int x) { return x; }
int CallTrunc() { return Trunc(2.7f); }
int Wrap8() { uint8_t c = 255; c++; return c; }
int Pre8() { int8_t c = 127; ++c; return c; }
int Dec16() { uint16_t c = 0; c--; return c; }
int PostValue() { uint8_t c = 255; int old = c++; return old * 1000 + c; }
bool Underflow() { uint32_t a = 0; return a - 1 > 5; }
uint32_t NegativeToUnsigned() { uint32_t a = -1; return a; }
int FieldStores() { Packed s{}; s.x = 2.9f; s.b = 300; s.b++; return s.x + s.b; }
int16_t Narrow(int v) { return v; }
int ArrayStore() { uint8_t a[2] = {0, 0}; a[0] = 257; return a[0]; }
uint8_t Mask(uint32_t v) { return v; }
