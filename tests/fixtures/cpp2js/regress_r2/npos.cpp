// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: std::string::npos passed as a length or position.
#include <string>

std::string NposSub() { std::string s = "abcdef"; return s.substr(2, std::string::npos); }
std::string NposSubVar() { std::string s = "abcdef"; size_t n = std::string::npos; return s.substr(3, n); }
std::string NposSubLen(size_t n) { std::string s = "abcdef"; return s.substr(1, n); }
int NposRfind() { std::string s = "a.b.c"; return (int)s.rfind('.', std::string::npos); }
std::string NposAfterDot(const std::string& s) { auto p = s.find('.'); if (p == std::string::npos) return s; return s.substr(p + 1); }
int NposFindCount() { std::string s = "abcabc"; return (int)s.find("cab", 0, 2); }
