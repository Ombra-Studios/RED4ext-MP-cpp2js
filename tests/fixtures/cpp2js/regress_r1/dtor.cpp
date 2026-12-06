// Synthetic regression fixture (cpp2js evaluation round 1): out-of-line destructors and constructor overload collisions.
int gState = 0;

class Guard {
public:
    Guard();
    ~Guard();
};

Guard::Guard() { gState = 1; }
Guard::~Guard() { gState = 2; }

int UseGuard() { Guard g; return gState; }

class Twin {
public:
    Twin(int a);
    Twin(double b);
    int v;
};

Twin::Twin(int a) { v = a; }
Twin::Twin(double b) { v = 2; }

int UseTwin() { Twin t(1); return t.v; }
