// Synthetic regression fixture (cpp2js evaluation round 1): std::atomic<T>& parameters.
#include <atomic>
#include <cstdint>

std::atomic<std::uint64_t> gCount{0};

void Bump(std::atomic<std::uint64_t>& c) { ++c; }
int UseGlobal() { Bump(gCount); Bump(gCount); return (int)gCount.load(); }

void BumpBy(std::atomic<int>& c, int n) { c.fetch_add(n); }
int UseLocal() { std::atomic<int> local{1}; BumpBy(local, 4); return local.load(); }

int ReadOnly(const std::atomic<int>& c) { return c.load(); }
int UseReadOnly() { std::atomic<int> v{6}; return ReadOnly(v); }
