// Synthetic fixture written for the cpp2js tests (not taken from any plugin).
// Constructs with no RED4ext-MP equivalent: address hooks, trampolines, raw memory, SEH, Win32, threads,
// file IO, templates and an offset table keyed by game builds. All of them must be reported as untranslated.
#include <RED4ext/RED4ext.hpp>
#include <RED4ext/Relocation.hpp>
#include <Windows.h>
#include <atomic>
#include <cstdint>
#include <cstdio>
#include <thread>

namespace
{
const RED4ext::v1::Sdk* g_sdk = nullptr;
RED4ext::v1::PluginHandle g_handle;

using Handler_t = void (*)(void* aContext, void* aFrame, void* aRet, std::int64_t aRtti);
Handler_t g_originalHandler = nullptr;
void* g_target = nullptr;
std::atomic<std::uint64_t> g_calls{0};

struct Binding
{
    RED4ext::v1::FileVer build;
    const char* label;
    std::uint32_t offset;
};

constexpr Binding kBindings[] = {
    {RED4EXT_V1_RUNTIME_VERSION_2_31, "2.31", 0x210},
    {RED4EXT_V1_RUNTIME_VERSION_2_50, "2.50", 0x218},
};

template <typename T>
T Clamp01(T aValue)
{
    return aValue < 0 ? 0 : (aValue > 1 ? 1 : aValue);
}

bool SafeRead(const void* aAddr, void** aOut)
{
    __try
    {
        *aOut = *static_cast<void* const*>(aAddr);
        return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
        return false;
    }
}
}

void Handler_Detour(void* aContext, void* aFrame, void* aRet, std::int64_t aRtti)
{
    g_originalHandler(aContext, aFrame, aRet, aRtti);
    g_calls.fetch_add(1);
    *static_cast<std::uint8_t*>(aRet) = 1;
}

bool AttachHook(std::uint32_t aHash)
{
    g_target = reinterpret_cast<void*>(RED4ext::UniversalRelocBase::Resolve(aHash));
    if (!g_sdk->hooking->Attach(g_handle, g_target, &Handler_Detour, reinterpret_cast<void**>(&g_originalHandler)))
    {
        g_sdk->logger->ErrorF(g_handle, "attach failed for %p", g_target);
        return false;
    }
    return true;
}

void ReadConfig()
{
    wchar_t path[MAX_PATH];
    GetModuleFileNameW(nullptr, path, MAX_PATH);
    FILE* file = nullptr;
    if (_wfopen_s(&file, path, L"r") != 0 || !file)
    {
        return;
    }
    fclose(file);
    std::thread worker([] { Sleep(10); });
    worker.detach();
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    switch (aReason)
    {
    case RED4ext::v1::EMainReason::Load:
        g_sdk = aSdk;
        g_handle = aHandle;
        aSdk->logger->Info(aHandle, "hooks fixture loading");
        if (!AttachHook(0x1234ABCDu))
        {
            return false;
        }
        break;
    case RED4ext::v1::EMainReason::Unload:
        if (g_target)
        {
            aSdk->hooking->Detach(aHandle, g_target);
        }
        aSdk->logger->InfoF(aHandle, "calls: %llu, label %s", static_cast<unsigned long long>(g_calls.load()), kBindings[0].label);
        break;
    }
    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"HookFixture";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
