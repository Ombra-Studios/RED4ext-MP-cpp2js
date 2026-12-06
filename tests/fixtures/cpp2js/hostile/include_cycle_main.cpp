// Synthetic cpp2js hostile fixture (written for the RED4ext-MP tests): includes a header cycle and a .cpp file.
#include <RED4ext/RED4ext.hpp>

#include "include_cycle_a.h"
#include "include_cycle_main.cpp"

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    aSdk->logger->InfoF(aHandle, "cycle: %d", CycleA() + CycleB());
    return true;
}
