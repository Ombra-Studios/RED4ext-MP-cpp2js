// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: std::string::size() and CString::Length() on non-ASCII text.
#include <RED4ext/RED4ext.hpp>
#include <string>

int SlStd() { std::string s = "héllo"; return (int)s.size(); }
int SlCStr() { RED4ext::CString c("héllo"); return (int)c.Length(); }
