// Synthetic regression fixture (cpp2js evaluation round 1): report keys for methods and overloads.
class Dumper {
public:
    void Run();
    int Collect(int a);
    int Collect(int a, int b);
};

void Dumper::Run() {}
int Dumper::Collect(int a) { return a; }
int Dumper::Collect(int a, int b) { return a + b; }
