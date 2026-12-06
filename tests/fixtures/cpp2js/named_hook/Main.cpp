// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: (1) hooking->Attach on a script function resolved by literal class/method names (the narrow pattern that
// may map to a named CyberMP hook); (2) an address hook whose hash name hints at a script-visible method
// (must stay untranslated, with a named-hook suggestion), only reached on Unload.
#include <RED4ext/RED4ext.hpp>
#include <RED4ext/Relocation.hpp>

#include <cstdint>

static const RED4ext::v1::Sdk* g_sdk = nullptr;
static RED4ext::v1::PluginHandle g_handle;

using ScriptNative_t = void (*)(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, void* aOut, int64_t a4);
static ScriptNative_t g_onDeathOriginal = nullptr;
static ScriptNative_t g_kbmOriginal = nullptr;

static void OnDeath_Detour(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, void* aOut, int64_t a4)
{
    g_sdk->logger->Info(g_handle, "named: player died");
    g_onDeathOriginal(aContext, aFrame, aOut, a4);
}

static void LastUsedKBM_Detour(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, void* aOut, int64_t a4)
{
    g_kbmOriginal(aContext, aFrame, aOut, a4);
    *static_cast<std::uint8_t*>(aOut) = 1;
}

static void AttachKbmHint()
{
    auto kbmAddress = RED4ext::UniversalRelocBase::Resolve(RED4ext::Detail::AddressHashes::GameObject_PlayerLastUsedKBM);
    g_sdk->hooking->Attach(g_handle, reinterpret_cast<void*>(kbmAddress), reinterpret_cast<void*>(&LastUsedKBM_Detour),
                           reinterpret_cast<void**>(&g_kbmOriginal));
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
        auto rtti = RED4ext::CRTTISystem::Get();
        auto* onDeathFunc = rtti->GetClass("PlayerPuppet")->GetFunction("OnDeath");
        aSdk->hooking->Attach(aHandle, onDeathFunc, reinterpret_cast<void*>(&OnDeath_Detour),
                              reinterpret_cast<void**>(&g_onDeathOriginal));
        aSdk->logger->Info(aHandle, "named: attached");
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        AttachKbmHint();
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureNamedHook";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
