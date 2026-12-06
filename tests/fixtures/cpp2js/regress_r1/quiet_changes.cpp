// Synthetic regression fixture (cpp2js evaluation round 1): small semantic changes must be exact or warned.
#include <string>

std::string FloatText() { return std::to_string(1.5f); }
std::string DoubleText() { double d = 2.25; return std::to_string(d); }
std::string IntText() { return std::to_string(7); }
bool SamePointer(const char* a, const char* b) { return a == b; }
