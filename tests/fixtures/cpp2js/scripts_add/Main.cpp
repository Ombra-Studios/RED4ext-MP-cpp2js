// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: sdk->scripts->Add with a literal relative path (translatable) and with a path computed from the DLL
// directory (untranslatable), the latter only reached on Unload.
#include <RED4ext/RED4ext.hpp>
#include <Windows.h>

#include <cwchar>

static void AddFromDllDirectory(RED4ext::v1::PluginHandle aHandle, const RED4ext::v1::Sdk* aSdk)
{
    wchar_t dllPath[MAX_PATH];
    GetModuleFileNameW(reinterpret_cast<HMODULE>(aHandle), dllPath, MAX_PATH);
    wchar_t computedScripts[MAX_PATH];
    swprintf_s(computedScripts, MAX_PATH, L"%s\\..\\scripts", dllPath);
    aSdk->scripts->Add(aHandle, computedScripts);
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    switch (aReason)
    {
    case RED4ext::v1::EMainReason::Load:
    {
        aSdk->logger->Info(aHandle, "scripts: adding");
        if (!aSdk->scripts->Add(aHandle, L"scripts\\FixtureMod"))
        {
            aSdk->logger->Warn(aHandle, "scripts: add failed");
        }
        aSdk->logger->Info(aHandle, "scripts: done");
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        AddFromDllDirectory(aHandle, aSdk);
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureScripts";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
