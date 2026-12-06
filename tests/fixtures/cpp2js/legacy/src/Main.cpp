// Synthetic fixture written for the cpp2js tests (not taken from any plugin).
// RED4ext 0.x entry points (Load/PostLoad/Unload), DllMain initialisation, RTTIRegistrator, early v1 macros,
// a commented-out RED4ext call that must not be counted, and #include of a .cpp file.
#include <Windows.h>
#include <RED4ext/RED4ext.hpp>
#include "Helpers.cpp"

struct LanternNative : RED4ext::IScriptable
{
    RED4ext::CClass* GetNativeType();
};

RED4ext::TTypedClass<LanternNative> lanternClass("Lantern");

RED4ext::CClass* LanternNative::GetNativeType()
{
    return &lanternClass;
}

void GetGlow(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, float* aOut, int64_t a4)
{
    aFrame->code++;
    if (aOut)
    {
        *aOut = Brightness(3) * 0.5f;
    }
}

RED4EXT_C_EXPORT void RED4EXT_CALL RegisterTypes()
{
    RED4ext::CNamePool::Add("Lantern");
    lanternClass.flags = {.isNative = true};
    RED4ext::CRTTISystem::Get()->RegisterType(&lanternClass, 100000);
}

RED4EXT_C_EXPORT void RED4EXT_CALL PostRegisterTypes()
{
    auto rtti = RED4ext::CRTTISystem::Get();
    lanternClass.parent = rtti->GetClass("IScriptable");
    RED4ext::CBaseFunction::Flags flags = {.isNative = true};
    auto glow = RED4ext::CClassFunction::Create(&lanternClass, "GetGlow", "GetGlow", &GetGlow);
    glow->flags = flags;
    glow->SetReturnType("Float");
    lanternClass.RegisterFunction(glow);
    // RED4ext::ExecuteGlobalFunction("NotCounted", nullptr);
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
        break;
    }
    return TRUE;
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Load(RED4ext::PluginHandle aHandle, const RED4ext::IRED4ext* aInterface)
{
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
    aInfo->name = L"Lantern";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_SEMVER(0, 3, 0);
    aInfo->runtime = RED4EXT_RUNTIME_LATEST;
    aInfo->sdk = RED4EXT_SDK_LATEST;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_LATEST;
}
