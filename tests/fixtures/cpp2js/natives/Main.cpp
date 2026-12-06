// Synthetic fixture written for the cpp2js tests (not taken from any plugin).
// Game calls, engine-class natives, variants, hashing, TweakDB, script registration, std logging.
#include <RED4ext/RED4ext.hpp>
#include <iostream>
#include <string>
#include <unordered_map>
#include <optional>

using namespace RED4ext;

static const v1::Sdk* s_sdk = nullptr;
static v1::PluginHandle s_handle;
static std::unordered_map<std::string, int32_t> s_visits;

enum class Mood : uint8_t
{
    Calm = 1,
    Busy,
    Loud = 10
};

static Mood s_mood = Mood::Busy;

std::optional<int32_t> FindVisits(const std::string& aKey)
{
    auto it = s_visits.find(aKey);
    if (it != s_visits.end())
    {
        return it->second;
    }
    return std::nullopt;
}

void Accumulate(int32_t& aTotal, int32_t aAmount)
{
    aTotal += aAmount;
}

void Greet(IScriptable* aContext, CStackFrame* aFrame, bool* aOut, int64_t a4)
{
    CString who;
    GetParameter(aFrame, &who);
    aFrame->code++;

    ScriptGameInstance gameInstance;
    Handle<IScriptable> player;
    ExecuteGlobalFunction("GetPlayer;GameInstance", &player, gameInstance);

    if (player)
    {
        Handle<IScriptable> hud;
        auto puppetCls = CRTTISystem::Get()->GetClass("PlayerPuppet");
        auto getHud = puppetCls->GetFunction("GetHudManager");
        ExecuteFunction(player, getHud, &hud);
        Handle<IScriptable> ui;
        ExecuteFunction("ScriptGameInstance", "GetUISystem", &ui, &gameInstance);
    }

    s_visits[who.c_str()]++;
    int32_t total = 0;
    Accumulate(total, s_visits[who.c_str()]);
    Accumulate(total, 5);
    auto found = FindVisits(who.c_str());
    std::cout << "greeted " << who.c_str() << " total=" << total << " found=" << found.value_or(-1) << std::endl;
    printf("visits for %s: %d\n", who.c_str(), total);
    if (aOut)
    {
        *aOut = total > 0 && s_mood != Mood::Calm;
    }
}

void ShowTime(IScriptable* aContext, CStackFrame* aFrame, void* aOut, int64_t a4)
{
    aFrame->code++;
    GameTime now;
    ExecuteFunction("gameTimeSystem", "GetGameTime", &now);
    ExecuteFunction("gameTimeSystem", "SetGameTimeBySeconds", nullptr, 3600);
    ExecuteFunction("gameDebugHelpers", "Dump", nullptr, 1);
}

void TouchTweaks()
{
    auto tdb = TweakDB::Get();
    auto flat = tdb->GetFlatValue(TweakDBID("Items.Garden.price"));
    auto price = flat->GetValue<float>();
    *tdb->GetFlatValue(TweakDBID("Items.Garden.price"))->GetValue<float>() = price * 2.0f;
    tdb->CreateRecord(TweakDBID("Items.Garden2"), CRTTISystem::Get()->GetType("gamedataItem_Record"));
    tdb->UpdateRecord(TweakDBID("Items.Garden2"));
    tdb->RemoveRecord(TweakDBID("Items.Garden3"));

    const auto v = ToVariant<CString>("Nova");
    auto back = FromVariant<CString>(v);
    CName key = "Garden.Key";
    auto name = key.ToString();
    s_sdk->logger->InfoF(s_handle, "variant %s name %s hash %016llX", back.value().c_str(), name, FNV1a64("Garden"));
}

void PostRegisterTypes()
{
    auto rtti = CRTTISystem::Get();
    auto puppet = rtti->GetClass("PlayerPuppet");
    auto greet = CClassFunction::Create(puppet, "GardenGreet", "GardenGreet", &Greet);
    greet->AddParam("String", "who");
    greet->SetReturnType("Bool");
    puppet->RegisterFunction(greet);
    auto show = CGlobalFunction::Create("Garden_ShowTime", "Garden_ShowTime", &ShowTime);
    rtti->RegisterFunction(show);
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(v1::PluginHandle aHandle, v1::EMainReason aReason, const v1::Sdk* aSdk)
{
    RED4EXT_UNUSED_PARAMETER(aHandle);
    if (aReason == v1::EMainReason::Load)
    {
        s_sdk = aSdk;
        s_handle = aHandle;
        aSdk->scripts->Add(aHandle, L"scripts\\Garden.reds");
        CRTTISystem::Get()->AddPostRegisterCallback(PostRegisterTypes);
        TouchTweaks();
    }
    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(v1::PluginInfo* aInfo)
{
    aInfo->name = L"GardenNatives";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER_EX(2, 0, 1, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_BETA, 3);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_LATEST;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_1_0_0_COMPAT_0_5_0;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1_COMPAT_0;
}
