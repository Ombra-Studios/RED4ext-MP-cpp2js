// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: std::string::size() when every literal of the plugin is ASCII.
#include <string>

int SlAscii() { std::string s = "hello"; return (int)s.size(); }
