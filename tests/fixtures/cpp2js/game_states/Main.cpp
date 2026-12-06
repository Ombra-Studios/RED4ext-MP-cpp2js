// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: v1 GameState registration in three styles: member assignment (Initialization), aggregate init with
// function pointers (Running, OnUpdate returning false = stay active) and designated init with a lambda (Shutdown).
#include <RED4ext/RED4ext.hpp>

static const RED4ext::v1::Sdk* s_sdk = nullptr;
static RED4ext::v1::PluginHandle s_handle;
static int s_updates = 0;

static bool OnInitEnter(RED4ext::CGameApplication* aApp)
{
    RED4EXT_UNUSED_PARAMETER(aApp);
    s_sdk->logger->Info(s_handle, "states: init enter");
    return true;
}

static bool OnRunningEnter(RED4ext::CGameApplication* aApp)
{
    RED4EXT_UNUSED_PARAMETER(aApp);
    s_sdk->logger->Info(s_handle, "states: running enter");
    return true;
}

static bool OnRunningUpdate(RED4ext::CGameApplication* aApp)
{
    RED4EXT_UNUSED_PARAMETER(aApp);
    s_updates++;
    s_sdk->logger->InfoF(s_handle, "states: running update %d", s_updates);
    return false;
}

static bool OnRunningExit(RED4ext::CGameApplication*)
{
    s_sdk->logger->Info(s_handle, "states: running exit");
    return true;
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    switch (aReason)
    {
    case RED4ext::v1::EMainReason::Load:
    {
        s_sdk = aSdk;
        s_handle = aHandle;

        RED4ext::v1::GameState initState;
        initState.OnEnter = &OnInitEnter;
        initState.OnUpdate = nullptr;
        initState.OnExit = nullptr;
        aSdk->gameStates->Add(aHandle, RED4ext::EGameStateType::Initialization, &initState);

        static RED4ext::v1::GameState runningState{&OnRunningEnter, &OnRunningUpdate, &OnRunningExit};
        aSdk->gameStates->Add(aHandle, RED4ext::EGameStateType::Running, &runningState);

        RED4ext::v1::GameState shutdownState{.OnEnter = [](RED4ext::CGameApplication* aApp) -> bool
                                             {
                                                 RED4EXT_UNUSED_PARAMETER(aApp);
                                                 s_sdk->logger->Info(s_handle, "states: shutdown enter");
                                                 return true;
                                             },
                                             .OnUpdate = nullptr,
                                             .OnExit = nullptr};
        aSdk->gameStates->Add(aHandle, RED4ext::EGameStateType::Shutdown, &shutdownState);

        aSdk->logger->Info(aHandle, "states: registered");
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
    aInfo->name = L"FixtureGameStates";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
