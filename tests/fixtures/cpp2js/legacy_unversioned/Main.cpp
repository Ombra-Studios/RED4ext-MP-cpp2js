// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: early v1 API with unversioned names (RED4ext::Sdk, RED4EXT_SEMVER, *_LATEST macros), `if` on the reason
// instead of a switch, and `using namespace RED4ext`.
#include <RED4ext/RED4ext.hpp>

using namespace RED4ext;

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::PluginHandle aHandle, RED4ext::EMainReason aReason,
                                        const RED4ext::Sdk* aSdk)
{
    if (aReason == EMainReason::Load)
    {
        aSdk->logger->Info(aHandle, "unversioned: load");
    }
    else if (aReason == EMainReason::Unload)
    {
        aSdk->logger->Info(aHandle, "unversioned: unload");
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureUnversioned";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_SEMVER(0, 4, 2);
    aInfo->runtime = RED4EXT_RUNTIME_LATEST;
    aInfo->sdk = RED4EXT_SDK_LATEST;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_LATEST;
}
