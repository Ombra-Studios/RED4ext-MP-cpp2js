// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: native class (struct : IScriptable + TTypedClass + GetNativeType), CNamePool::Add, RegisterType,
// parent set in PostRegisterTypes, static class natives with AddParam/SetReturnType/flags, GetParameter,
// aFrame->code++, out-pointer returns, a global native (CGlobalFunction + rtti->RegisterFunction) and
// Add(Post)RegisterCallback from Main.
#include <RED4ext/RED4ext.hpp>

#include <cstdint>

struct FixturePhasesNative : RED4ext::IScriptable
{
    RED4ext::CClass* GetNativeType();
};

RED4ext::TTypedClass<FixturePhasesNative> s_phasesClass("FixturePhases");

RED4ext::CClass* FixturePhasesNative::GetNativeType()
{
    return &s_phasesClass;
}

static int32_t s_phase = 0;

static void SetPhase(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, bool* aOut, int64_t a4)
{
    RED4EXT_UNUSED_PARAMETER(aContext);
    RED4EXT_UNUSED_PARAMETER(a4);
    int32_t phase = 0;
    RED4ext::GetParameter(aFrame, &phase);
    aFrame->code++; // skip ParamEnd
    bool ok = phase >= 0 && phase < 8;
    if (ok)
    {
        s_phase = phase;
    }
    if (aOut)
    {
        *aOut = ok;
    }
}

static void GetPhase(RED4ext::IScriptable*, RED4ext::CStackFrame* aFrame, int32_t* aOut, int64_t)
{
    aFrame->code++;
    if (aOut)
    {
        *aOut = s_phase;
    }
}

static void Fixture_Add(RED4ext::IScriptable*, RED4ext::CStackFrame* aFrame, int32_t* aOut, int64_t)
{
    int32_t left = 0;
    int32_t right = 0;
    RED4ext::GetParameter(aFrame, &left);
    RED4ext::GetParameter(aFrame, &right);
    aFrame->code++;
    if (aOut)
    {
        *aOut = left + right;
    }
}

static void RegisterTypes()
{
    RED4ext::CNamePool::Add("FixturePhases");
    s_phasesClass.flags = {.isNative = true};
    RED4ext::CRTTISystem::Get()->RegisterType(&s_phasesClass);
}

static void PostRegisterTypes()
{
    auto rtti = RED4ext::CRTTISystem::Get();
    s_phasesClass.parent = rtti->GetClass("IScriptable");

    const RED4ext::CBaseFunction::Flags flags = {.isNative = true, .isStatic = true};

    auto* setFn = RED4ext::CClassFunction::Create(&s_phasesClass, "SetPhase", "SetPhase", &SetPhase);
    setFn->flags = flags;
    setFn->AddParam("Int32", "phase");
    setFn->SetReturnType("Bool");
    s_phasesClass.RegisterFunction(setFn);

    auto* getFn = RED4ext::CClassFunction::Create(&s_phasesClass, "GetPhase", "GetPhase", &GetPhase);
    getFn->flags = flags;
    getFn->SetReturnType("Int32");
    s_phasesClass.RegisterFunction(getFn);

    auto* addFn = RED4ext::CGlobalFunction::Create("Fixture_Add", "Fixture_Add", &Fixture_Add);
    addFn->flags = {.isNative = true, .isStatic = true};
    addFn->AddParam("Int32", "left");
    addFn->AddParam("Int32", "right");
    addFn->SetReturnType("Int32");
    rtti->RegisterFunction(addFn);
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    switch (aReason)
    {
    case RED4ext::v1::EMainReason::Load:
    {
        auto rtti = RED4ext::CRTTISystem::Get();
        rtti->AddRegisterCallback(&RegisterTypes);
        rtti->AddPostRegisterCallback(&PostRegisterTypes);
        aSdk->logger->Info(aHandle, "rtti: callbacks queued");
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureRtti";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
