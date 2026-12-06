// Synthetic cpp2js regression fixture (round 4), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: {fmt} / std::format and iostream formatting of floating-point and char values.
#include <format>
#include <iostream>
#include <string>

std::string FfGeneral(double d) { return std::format("{:g}", d); }
std::string FfPrecision(double d) { return std::format("{:.2}", d); }
std::string FfExp(double d) { return std::format("{:e}", d); }
std::string FfFloat(float f) { return std::format("{}", f); }
std::string FfDouble(double d) { return std::format("{}", d); }
std::string FfChar(char c) { return std::format("{}", c); }
std::string FfCharHex(char c) { return std::format("{:x}", c); }
std::string FfInt(int i) { return std::format("{} {:>4}|", i, i); }
std::string FfFloatExpr() { float f = 0.1f; return std::format("{}", f * 2); }
std::string FfNested(int w, int v) { return std::format("[{:>{}}]", v, w); }
void FfStream() { std::cout << "v=" << 0.1f << " " << 1234567.0 << " " << 42 << " " << 2.5 << std::endl; }
void FfStreamChar() { char c = 'A'; std::cout << c << std::endl; }
