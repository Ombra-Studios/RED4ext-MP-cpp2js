// Synthetic regression fixture (cpp2js evaluation round 1): constructs that were reported untranslated by mistake.
#include <memory>
#include <cstdint>

struct Version {
    int a;
    int b;
    bool operator==(const Version&) const = default;
};

bool Same(Version x, Version y) { return x == y; }
bool Differ(Version x, Version y) { return x != y; }
int CompareCount() { Version p{1, 2}; Version q{1, 2}; Version r{1, 3}; return (p == q ? 1 : 0) + (p == r ? 10 : 0); }

struct Foo { int x = 0; };
int SharedFoo() { auto p = std::make_shared<Foo>(); p->x = 3; return p->x; }
int UniqueFoo() { std::unique_ptr<Foo> u = std::make_unique<Foo>(); u->x = 4; std::shared_ptr<Foo> s = std::make_shared<Foo>(); return u->x + (s ? 1 : 0); }

namespace Engine { enum class Kind : std::uint8_t { Name, Class, Enum }; }
using KindAlias = Engine::Kind;

int KindCode(KindAlias k) {
    switch (k) {
    case KindAlias::Name: return 1;
    case KindAlias::Class: return 2;
    default: return 0;
    }
}
int UseKind() { return KindCode(Engine::Kind::Class) * 10 + KindCode(KindAlias::Name); }
