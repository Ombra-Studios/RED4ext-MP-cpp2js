// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: removed locks are reported once per declaration.
#include <mutex>

static std::mutex g_loMutex;
void LoGuard() { std::lock_guard<std::mutex> l(g_loMutex); }
