// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: emplace_back into vectors of raw / smart pointers to a polymorphic plugin class.
#include <memory>
#include <vector>

struct EpBase { int v; EpBase(int x) : v(x) {} virtual ~EpBase() {} virtual int Get() { return v; } };
struct EpDerived : EpBase { EpDerived(int x) : EpBase(x * 10) {} int Get() override { return v + 1; } };
struct EpSink { virtual ~EpSink() {} virtual int Id() { return 0; } };
struct EpFileSink : EpSink { int Id() override { return 7; } };

int EpSmart() { std::vector<std::shared_ptr<EpBase>> v; v.emplace_back(new EpDerived(2)); return v[0]->Get(); }
int EpRaw() { EpDerived d(3); std::vector<EpBase*> v; v.emplace_back(&d); v[0]->v = 99; return d.v; }
int EpNoCtor() { std::vector<std::unique_ptr<EpSink>> v; v.emplace_back(new EpFileSink()); return v[0]->Id(); }
int EpMakeShared() { std::vector<std::shared_ptr<EpBase>> v; v.emplace_back(std::make_shared<EpDerived>(4)); return v[0]->Get(); }
int EpValue() { std::vector<EpBase> v; v.emplace_back(5); return v[0].Get(); }
