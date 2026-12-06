// Synthetic cpp2js hostile fixture (written for the RED4ext-MP tests): include cycle without include guards.
#include "include_cycle_b.h"
#include "include_cycle_a.h"

inline int CycleA()
{
    return 1;
}
