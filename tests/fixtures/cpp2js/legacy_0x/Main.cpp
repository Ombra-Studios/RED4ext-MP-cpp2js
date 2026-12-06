// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: pre-1.0 (0.x) API: Load(PluginHandle, const IRED4ext*), PostLoad, Unload, DllMain doing the real init,
// RTTIRegistrator::Add, exported RegisterTypes/PostRegisterTypes and commented-out RED4ext calls.
#include <RED4ext/RED4ext.hpp>
#include <Windows.h>

struct FixtureLegacyClass : RED4ext::IScriptable
{
    RED4ext::CClass* GetNativeType();
};

RED4ext::TTypedClass<FixtureLegacyClass> s_legacyCls("FixtureLegacy");

RED4ext::CClass* FixtureLegacyClass::GetNativeType()
{
    return &s_legacyCls;
}

static void GetVersionNumber(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, float* aOut, int64_t a4)
{
    aFrame->code++;
    if (aOut)
    {
        *aOut = 1.5f;
    }
}

RED4EXT_C_EXPORT void RED4EXT_CALL RegisterTypes()
{
    RED4ext::CNamePool::Add("FixtureLegacy");
    s_legacyCls.flags = {.isNative = true};
    RED4ext::CRTTISystem::Get()->RegisterType(&s_legacyCls, 100000);
}

RED4EXT_C_EXPORT void RED4EXT_CALL PostRegisterTypes()
{
    auto rtti = RED4ext::CRTTISystem::Get();
    s_legacyCls.parent = rtti->GetClass("IScriptable");
    auto getVersion = RED4ext::CClassFunction::Create(&s_legacyCls, "GetVersionNumber", "GetVersionNumber",
                                                      &GetVersionNumber, {.isNative = true});
    getVersion->SetReturnType("Float");
    s_legacyCls.RegisterFunction(getVersion);
}

BOOL APIENTRY DllMain(HMODULE aModule, DWORD aReason, LPVOID aReserved)
{
    switch (aReason)
    {
    case DLL_PROCESS_ATTACH:
    {
        DisableThreadLibraryCalls(aModule);
        RED4ext::RTTIRegistrator::Add(RegisterTypes, PostRegisterTypes);
        break;
    }
    case DLL_PROCESS_DETACH:
    {
        break;
    }
    }

    return TRUE;
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Load(RED4ext::PluginHandle aHandle, const RED4ext::IRED4ext* aInterface)
{
    // aInterface->hooking->Attach(aHandle, nullptr, nullptr, nullptr);
    /* RED4ext::RTTIRegistrator::Add(RegisterTypes, PostRegisterTypes); */
    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL PostLoad()
{
}

RED4EXT_C_EXPORT void RED4EXT_CALL Unload()
{
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureLegacy0x";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_SEMVER(0, 1, 0);
    aInfo->runtime = RED4EXT_RUNTIME_LATEST;
    aInfo->sdk = RED4EXT_SDK_LATEST;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_LATEST;
}
