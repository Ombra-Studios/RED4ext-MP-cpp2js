// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: game calls by reflection from a Running state: ExecuteGlobalFunction with an overload-mangled name,
// GetClass(..)->GetFunction(..) + ExecuteFunction on a Handle, ExecuteFunction on a native system class name, and a
// true static class call (untranslatable on v0.2.0) only reached on Unload.
#include <RED4ext/RED4ext.hpp>

#include <cstdint>

static const RED4ext::v1::Sdk* g_sdk = nullptr;
static RED4ext::v1::PluginHandle g_handle;

static void CallStaticHelper()
{
    RED4ext::ExecuteFunction("FixtureStaticUtils", "Recalculate", nullptr, 7);
}

static void UseGameNatives()
{
    auto rtti = RED4ext::CRTTISystem::Get();
    RED4ext::ScriptGameInstance gameInstance;
    RED4ext::Handle<RED4ext::IScriptable> player;
    RED4ext::ExecuteGlobalFunction("GetPlayer;GameInstance", &player, gameInstance);
    if (player)
    {
        g_sdk->logger->Info(g_handle, "exec: got player");
        auto playerPuppetCls = rtti->GetClass("PlayerPuppet");
        auto getHudManagerFunc = playerPuppetCls->GetFunction("GetHudManager");
        RED4ext::Handle<RED4ext::IScriptable> hudManager;
        RED4ext::ExecuteFunction(player, getHudManagerFunc, &hudManager);
        if (hudManager)
        {
            g_sdk->logger->Info(g_handle, "exec: got hud manager");
        }
    }
    int32_t seconds = 3600;
    RED4ext::ExecuteFunction("gameTimeSystem", "SetGameTimeBySeconds", nullptr, seconds);
    g_sdk->logger->Info(g_handle, "exec: time set");
}

static bool OnRunningEnter(RED4ext::CGameApplication*)
{
    UseGameNatives();
    return true;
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
        static RED4ext::v1::GameState runningState{&OnRunningEnter, nullptr, nullptr};
        aSdk->gameStates->Add(aHandle, RED4ext::EGameStateType::Running, &runningState);
        aSdk->logger->Info(aHandle, "exec: registered");
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        CallStaticHelper();
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureExecute";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
