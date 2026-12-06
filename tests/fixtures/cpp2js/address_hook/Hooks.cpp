// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: address-library hook: hash -> UniversalRelocBase::Resolve -> hooking->Attach with a detour that calls the
// trampoline through a function-pointer alias; Detach of saved targets in a loop on Unload.
#include "Hooks.hpp"

#include <RED4ext/Relocation.hpp>

#include <cstdint>

namespace
{
using RefreshFn_t = void (*)(void* aSelf, std::int64_t aArg);
constexpr std::uint32_t kRefreshHash = 0x1234ABCDu;

RefreshFn_t g_refreshOriginal = nullptr;
void* g_refreshTarget = nullptr;
std::uint32_t g_refreshCalls = 0;

void Refresh_Detour(void* aSelf, std::int64_t aArg)
{
    g_refreshCalls++;
    g_refreshOriginal(aSelf, aArg);
}
} // namespace

void FixtureHooks::Describe(RED4ext::v1::PluginHandle aHandle, const RED4ext::v1::Sdk* aSdk)
{
    aSdk->logger->InfoF(aHandle, "hooks: calls=%u", g_refreshCalls);
}

bool FixtureHooks::Install(RED4ext::v1::PluginHandle aHandle, const RED4ext::v1::Sdk* aSdk)
{
    aSdk->logger->Info(aHandle, "hooks: resolving");
    g_refreshTarget = reinterpret_cast<void*>(RED4ext::UniversalRelocBase::Resolve(kRefreshHash));
    if (!aSdk->hooking->Attach(aHandle, g_refreshTarget, reinterpret_cast<void*>(&Refresh_Detour),
                               reinterpret_cast<void**>(&g_refreshOriginal)))
    {
        aSdk->logger->Error(aHandle, "hooks: attach failed");
        return false;
    }
    return true;
}

void FixtureHooks::Uninstall(RED4ext::v1::PluginHandle aHandle, const RED4ext::v1::Sdk* aSdk)
{
    for (void* target : {g_refreshTarget})
    {
        if (target)
        {
            aSdk->hooking->Detach(aHandle, target);
        }
    }
}
