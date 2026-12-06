// Synthetic regression fixture (cpp2js evaluation round 1): unqualified lookup inside out-of-line namespace members.
namespace Utils {
int Root();
int Use();
namespace Deep { int Leaf(); }
}

int Utils::Root() { return 1; }
int Utils::Use() { return Root() + 1; }
int Utils::Deep::Leaf() { return Root() + Use() * 10; }
