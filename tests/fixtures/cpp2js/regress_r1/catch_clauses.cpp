// Synthetic regression fixture (cpp2js evaluation round 1): several catch clauses.
#include <stdexcept>
#include <string>

int gHandled = 0;

void Fail(int kind) {
    if (kind == 1) throw std::runtime_error("boom");
    if (kind == 2) throw 42;
}

int Handle(int kind) {
    gHandled = 0;
    try {
        Fail(kind);
        gHandled = 3;
    } catch (const std::exception& e) {
        gHandled = 1;
    } catch (...) {
        gHandled = 2;
    }
    return gHandled;
}

int HandleInt(int kind) {
    try {
        Fail(kind);
    } catch (int code) {
        return code;
    } catch (const std::exception& e) {
        return -1;
    }
    return 0;
}
