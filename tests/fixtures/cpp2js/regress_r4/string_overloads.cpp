// Synthetic cpp2js regression fixture (round 4), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: std::string append / compare overloads with several arguments.
#include <string>

std::string SoSubAppend(const std::string& s) { std::string r = "x"; r.append(s, 1, 2); return r; }
std::string SoPrefixAppend(const std::string& s) { std::string r = "x"; r.append(s.c_str(), 2); return r; }
std::string SoRepeat() { std::string s = "a"; s.append(2, 'b'); return s; }
std::string SoTail(const std::string& s) { std::string r; r.append(s, 2, std::string::npos); return r; }
int SoComparePrefix(const std::string& s) { return s.compare(0, 3, "abc"); }
int SoCompare(const std::string& s) { return s.compare("mid"); }
int SoCompareFive(const std::string& s) { return s.compare(0, 1, "abc", 0, 1); }
