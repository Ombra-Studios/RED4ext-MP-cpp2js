// Synthetic cpp2js regression fixture (round 4), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: integer values (char arithmetic, tolower/toupper results, literals) appended to a std::string are characters.
#include <string>
#include <cctype>

std::string ScDigit(int d) { std::string s; s.push_back('0' + d); return s; }
std::string ScDigitPlus(int d) { std::string s = "x"; s += '0' + d; return s; }
std::string ScLiteral() { std::string s; s += 65; return s; }
std::string ScLower(const std::string& in) { std::string out; for (char c : in) out += std::tolower(c); return out; }
std::string ScLowerPush(const std::string& in) { std::string out; for (char c : in) out.push_back(std::tolower(c)); return out; }
std::string ScUpperCast(const std::string& in) { std::string out; for (char c : in) out += (char)toupper(c); return out; }
std::string ScNext(const std::string& in) { std::string out; out += in[0] + 1; return out; }
std::string ScPlus(int d) { std::string s = "v"; return s + ('0' + d); }
std::string ScAssign() { std::string s = "abc"; s = 66; return s; }
std::string ScChar(char c) { std::string s; s += c; return s; }
std::string ScString(const std::string& t) { std::string s = "<"; s += t; s.append(t); return s; }
