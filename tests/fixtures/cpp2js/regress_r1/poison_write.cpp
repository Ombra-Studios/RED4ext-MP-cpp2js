// Synthetic regression fixture (cpp2js evaluation round 1): writes and stream insertion into poisoned globals.
#include <filesystem>
#include <fstream>
#include <sstream>

static std::filesystem::path gRoot;
void InitRoot(const char* d) { gRoot = d; }
void AppendRoot() { gRoot /= "sub"; }
bool HasRoot() { return !gRoot.empty(); }

std::stringstream gBuffer;
void AddValue(int v) { gBuffer << v << ","; }
int ReadValue() { int x = 0; gBuffer >> x; return x; }

std::ofstream gLogFile("plugin.log");
void LogLine(const char* m) { gLogFile << m << std::endl; }
void Touch() { gLogFile; }
