// Synthetic regression fixture (cpp2js evaluation round 1): one char model (char values are numbers).
#include <cstdint>
#include <string>

int Digit(char c) { return c - '0'; }
int FirstDigit(const std::string& s) { return Digit(s[0]); }
int SumChars(const std::string& s) { int t = 0; for (size_t i = 0; i < s.size(); i++) t += s[i]; return t; }
bool StartsWithA(const std::string& s) { return s[0] == 'a'; }
std::string AppendSecond(const std::string& s) { std::string r = "x"; r += s[1]; return r; }
std::string Twice(char c) { std::string r; r.push_back(c); r += c; return r; }
int CountL(const std::string& s) { int n = 0; for (char c : s) if (c == 'l') n++; return n; }
bool IsLower(const std::string& s) { char c = s[0]; return c >= 'a' && c <= 'z'; }
int Deref(const char* p) { return *p; }
int FrontBack(const std::string& s) { return s.front() + s.back(); }
uint32_t HashChars(const char* p) {
    uint32_t h = 2166136261u;
    while (*p) {
        h ^= (uint8_t)*p++;
        h *= 16777619u;
    }
    return h;
}
std::string Shout(std::string s) {
    for (auto& c : s) c = c - 32;
    return s;
}
