// Synthetic fixture written for the cpp2js tests (not taken from any plugin).
// Lifecycle, logging, game states, a TTypedClass with class functions, constexpr version numbers.
#include <RED4ext/RED4ext.hpp>
#include <RED4ext/RTTITypes.hpp>
#include <atomic>
#include <mutex>
#include <vector>
#include "Version.hpp"

namespace
{
constexpr int kMajor = 1;
constexpr int kMinor = 4;

const RED4ext::v1::Sdk* g_sdk = nullptr;
RED4ext::v1::PluginHandle g_handle;
std::atomic<uint32_t> g_ticks{0};
std::mutex g_lock;
std::vector<int32_t> g_history;

struct Counter
{
    int32_t value = 0;
    int32_t step = 1;

    void Bump()
    {
        value += step;
    }
};

Counter g_counter;
}

struct GardenNative : RED4ext::IScriptable
{
    RED4ext::CClass* GetNativeType();
};

RED4ext::TTypedClass<GardenNative> s_gardenClass("Garden");

RED4ext::CClass* GardenNative::GetNativeType()
{
    return &s_gardenClass;
}

static void GetBloomCount(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, int32_t* aOut, int64_t a4)
{
    RED4EXT_UNUSED_PARAMETER(aContext);
    RED4EXT_UNUSED_PARAMETER(a4);
    int32_t extra;
    RED4ext::GetParameter(aFrame, &extra);
    aFrame->code++; // skip ParamEnd
    std::lock_guard<std::mutex> guard(g_lock);
    g_counter.Bump();
    g_history.push_back(extra);
    if (aOut)
    {
        *aOut = g_counter.value + extra + static_cast<int32_t>(g_history.size());
    }
}

static void Describe(RED4ext::IScriptable*, RED4ext::CStackFrame* aFrame, RED4ext::CString* aOut, int64_t)
{
    RED4ext::CString label;
    RED4ext::GetParameter(aFrame, &label);
    aFrame->code++;
    if (aOut)
    {
        *aOut = label + "!";
    }
}

void RegisterTypes()
{
    RED4ext::CNamePool::Add("Garden");
    s_gardenClass.flags = {.isNative = true};
    RED4ext::CRTTISystem::Get()->RegisterType(&s_gardenClass);
}

void PostRegisterTypes()
{
    auto rtti = RED4ext::CRTTISystem::Get();
    s_gardenClass.parent = rtti->GetClass("IScriptable");

    const RED4ext::CBaseFunction::Flags flags = {.isNative = true, .isStatic = true};
    auto bloom = RED4ext::CClassFunction::Create(&s_gardenClass, "GetBloomCount", "GetBloomCount", &GetBloomCount);
    bloom->flags = flags;
    bloom->AddParam("Int32", "extra");
    bloom->SetReturnType("Int32");
    s_gardenClass.RegisterFunction(bloom);

    auto describe = RED4ext::CGlobalFunction::Create("Garden_Describe", "Garden_Describe", &Describe);
    describe->AddParam("String", "label");
    describe->SetReturnType("String");
    rtti->RegisterFunction(describe);
}

bool OnRunningUpdate(RED4ext::CGameApplication* aApp)
{
    RED4EXT_UNUSED_PARAMETER(aApp);
    auto ticks = g_ticks.fetch_add(1) + 1;
    if (ticks % 100 == 0)
    {
        g_sdk->logger->InfoF(g_handle, "running tick %u (history %d)", ticks, static_cast<int>(g_history.size()));
    }
    return false;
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
        aSdk->logger->Info(aHandle, "Garden loading");
        auto rtti = RED4ext::CRTTISystem::Get();
        rtti->AddRegisterCallback(RegisterTypes);
        rtti->AddPostRegisterCallback(PostRegisterTypes);

        static RED4ext::v1::GameState running{nullptr, &OnRunningUpdate, nullptr};
        aSdk->gameStates->Add(aHandle, RED4ext::EGameStateType::Running, &running);

        RED4ext::v1::GameState shutdown;
        shutdown.OnEnter = [](RED4ext::CGameApplication*) -> bool {
            g_sdk->logger->Warn(g_handle, "Garden shutting down");
            return true;
        };
        aSdk->gameStates->Add(aHandle, RED4ext::EGameStateType::Shutdown, &shutdown);

        for (int i = 0; i < 3; ++i)
        {
            g_history.push_back(i * GARDEN_SCALE);
        }
        int total = 0;
        for (const auto& h : g_history)
        {
            total += h;
        }
        aSdk->logger->InfoF(aHandle, "history total %d, half %d", total, total / 2);
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        aSdk->logger->Info(aHandle, "Garden unloaded");
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"Garden";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(kMajor, kMinor, GARDEN_PATCH);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
