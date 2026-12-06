// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: float (32-bit) storage rounds to single precision.
struct FlHolder { float f = 0.1f; };

bool FlEq() { float f = 0.1f; return f == 0.1; }
float FlAcc() { float f = 16777216.0f; f += 1.0f; return f; }
float FlRet(double d) { return d; }
bool FlField() { FlHolder h; return h.f == 0.1; }
float FlAssign() { float f; f = 16777217; return f; }
double FlDouble() { double d = 0.1; return d; }
