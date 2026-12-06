// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: SDK logger variants (plain, F, W, WF), printf formats, wide literals, Sdk*/handle saved in globals,
// an aliased Logger*, std::atomic counters and RED4EXT_UNUSED_PARAMETER.
#include <RED4ext/RED4ext.hpp>

#include <atomic>
#include <cstdint>

static const RED4ext::v1::Sdk* g_sdk = nullptr;
static RED4ext::v1::PluginHandle g_handle;
static std::atomic<std::uint64_t> g_events{41};

static void LogFromHelper(int aValue)
{
    g_sdk->logger->InfoF(g_handle, "helper: value=%d", aValue);
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    switch (aReason)
    {
    case RED4ext::v1::EMainReason::Load:
    {
        g_sdk = aSdk;
        g_handle = aHandle;
        g_events++;
        aSdk->logger->Info(aHandle, "logger: plain info");
        aSdk->logger->Warn(aHandle, "logger: plain warn");
        aSdk->logger->Error(aHandle, "logger: plain error");
        aSdk->logger->Info(aHandle, "logger: concat " "works");
        aSdk->logger->Info(aHandle, "logger: escapes \x41\101 \"q\" back\\slash");
        aSdk->logger->InfoF(aHandle, "logger: int=%d uint=%u str=%s", -7, 42u, "abc");
        aSdk->logger->InfoF(aHandle, "logger: u64=%llu hex=%016llX", static_cast<unsigned long long>(g_events.load()),
                            0x2AULL);
        aSdk->logger->WarnF(aHandle, "logger: percent=%d%% pad=[%5d] left=[%-4d]", 50, 42, 7);
        aSdk->logger->ErrorF(aHandle, "logger: float=%.2f", 3.14159);
        aSdk->logger->InfoW(aHandle, L"logger: wide ăîșțâ ✓");
        aSdk->logger->InfoWF(aHandle, L"logger: wide fmt %ls #%d", L"Țară", 3);
        aSdk->logger->InfoF(aHandle, "logger: ptr=%p after=%d", aSdk, 9);
        auto logger = aSdk->logger;
        logger->DebugF(aHandle, "logger: alias debug %s", "ok");
        LogFromHelper(5);
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        RED4EXT_UNUSED_PARAMETER(aSdk);
        g_sdk->logger->Info(g_handle, "logger: bye");
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureLogger";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(0, 9, 1);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1_COMPAT_0;
}
