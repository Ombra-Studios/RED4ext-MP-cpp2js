// Synthetic cpp2js hostile fixture (written for the RED4ext-MP tests): include cycle without include guards.
#include "include_cycle_a.h"
#include "../../../../outside_the_source_tree.h"
#include "C:/Windows/win.ini"
#include "/etc/passwd"

inline int CycleB()
{
    return 2;
}
