// Synthetic regression fixture (cpp2js evaluation round 1): class-level report entries must throw or be warnings.
#include <cstdint>

namespace SomeLib { class Base; }

struct Derived : SomeLib::Base {
    int value = 4;
    int Own() { return value; }
    int Inherited() { return Missing(); }
};

struct Bits {
    union {
        float real;
        std::uint32_t raw;
    };
    int tag = 0;
};

class NoCopy {
public:
    NoCopy() = default;
    NoCopy(const NoCopy&) = delete;
    NoCopy& operator=(const NoCopy&) = delete;
    int n = 3;
};

struct Adder {
    int v;
    Adder operator+(const Adder& o) const { return Adder{v + o.v}; }
};

int UseDerived() { Derived d; return d.Own(); }
int UseBits() { Bits b; b.tag = 1; return b.tag; }
float UseUnion() { Bits b; b.raw = 0x3F800000u; return b.real; }
int UseNoCopy() { NoCopy c; return c.n; }
