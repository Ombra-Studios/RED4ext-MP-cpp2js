// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: <algorithm> calls over the iterators of a std::string.
#include <algorithm>
#include <string>

int SaCount() { std::string s = "a,b,c"; return (int)std::count(s.begin(), s.end(), ','); }
bool SaHasDigit(const std::string& s) { return std::any_of(s.begin(), s.end(), [](char c) { return c >= '0' && c <= '9'; }); }
bool SaFind(const std::string& s) { return std::find(s.begin(), s.end(), 'x') != s.end(); }
int SaCountIf() { std::string s = "aXbXc"; return (int)std::count_if(s.begin(), s.end(), [](char c) { return c == 'X'; }); }
void SaSort(std::string& s) { std::sort(s.begin(), s.end()); }
