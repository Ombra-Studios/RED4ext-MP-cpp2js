// Synthetic cpp2js regression fixture (round 4), written for the RED4ext-MP tests; not copied from any plugin.
// Patterns: truth tests and arguments on a global of an unsupported type; an unknown registration macro at file scope.
#include <RED4ext/RED4ext.hpp>

static RED4ext::SomeEngineThing* g_ptThing = nullptr;

bool PtHas() { if (g_ptThing) return true; return false; }
bool PtNot() { return !g_ptThing; }
int PtPick() { return g_ptThing ? 1 : 2; }
void PtStore(void* p) {}
void PtPass() { PtStore(g_ptThing); }
int PtClean() { return 4; }

PT_AUTO_REGISTER_HOOK(PlayerPuppet, OnGameAttached, PtOnAttach);

struct PtNoCopy {
  PtNoCopy() = default;
  PtNoCopy& operator=(const PtNoCopy&) = delete;
};

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::PluginHandle aHandle, RED4ext::EMainReason aReason, const RED4ext::Sdk* aSdk)
{
    if (aReason == RED4ext::EMainReason::Load)
        aSdk->logger->Info(aHandle, "loaded");
    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::PluginInfo* aInfo)
{
    aInfo->name = L"PT";
    aInfo->author = L"tests";
    aInfo->version = RED4EXT_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_RUNTIME_INDEPENDENT;
    aInfo->sdk = RED4EXT_SDK_LATEST;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_LATEST;
}
