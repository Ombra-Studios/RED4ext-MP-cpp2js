// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
#include <RED4ext/RED4ext.hpp>

#include "Hooks.hpp"

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    switch (aReason)
    {
    case RED4ext::v1::EMainReason::Load:
    {
        aSdk->logger->Info(aHandle, "hooks: main load");
        FixtureHooks::Describe(aHandle, aSdk);
        if (!FixtureHooks::Install(aHandle, aSdk))
        {
            return false;
        }
        aSdk->logger->Info(aHandle, "hooks: installed");
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        FixtureHooks::Uninstall(aHandle, aSdk);
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureAddressHook";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
