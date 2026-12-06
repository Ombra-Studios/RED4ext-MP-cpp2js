// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: legacy DllMain that refuses to attach (returns FALSE) next to a 0.x Load.
#include <RED4ext/RED4ext.hpp>
#include <Windows.h>

static int gLrLoaded = 0;

BOOL APIENTRY DllMain(HMODULE aModule, DWORD aReason, LPVOID aReserved)
{
    return FALSE;
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Load(RED4ext::PluginHandle aHandle, const RED4ext::IRED4ext* aInterface)
{
    gLrLoaded = 1;
    return true;
}

int LrLoaded() { return gLrLoaded; }
