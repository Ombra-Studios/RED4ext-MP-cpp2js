// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: runtime TweakDB use from a BaseInitialization state (flat read, record create/update, a TweakDBID built
// from base + suffix, a TweakDBID used as a value), an undocumented TweakDB operation and a hand-written binary
// .tweakdb writer (file IO + CRC32 + raw struct write), the last two only reached on Unload.
#include <RED4ext/RED4ext.hpp>

#include <cstdint>
#include <fstream>

static const RED4ext::v1::Sdk* g_sdk = nullptr;
static RED4ext::v1::PluginHandle g_handle;

static void ApplyTweaks()
{
    auto* tdb = RED4ext::TweakDB::Get();
    auto price = tdb->GetFlatValue(RED4ext::TweakDBID("Items.FixtureJacket.price"));
    g_sdk->logger->Info(g_handle, "tweak: read price");
    RED4ext::TweakDBID quality("Items.FixtureJacket", ".quality");
    auto qualityValue = tdb->GetFlatValue(quality);
    g_sdk->logger->Info(g_handle, "tweak: read quality");
    tdb->CreateRecord(RED4ext::TweakDBID("Items.FixtureClone"), "gamedataClothing_Record");
    tdb->UpdateRecord(RED4ext::TweakDBID("Items.FixtureClone"));
    g_sdk->logger->Info(g_handle, "tweak: applied");
}

static void UnsupportedTweaks()
{
    auto* tdb = RED4ext::TweakDB::Get();
    RED4ext::DynArray<RED4ext::TweakDBID> recordIds;
    tdb->AddQuery(RED4ext::TweakDBID("Query.FixtureAll"), recordIds);
}

#pragma pack(push, 1)
struct PackedTweakId
{
    union
    {
        std::uint64_t value;
        struct
        {
            std::uint32_t nameHash;
            std::uint8_t nameLength;
            std::uint8_t tdbOffsetBE[3];
        };
    };
};
#pragma pack(pop)

static void WriteTweakBinary()
{
    std::ofstream out("fixture.bin", std::ios::binary);
    PackedTweakId packed{};
    const char name[] = "Items.FixtureJacket";
    packed.nameHash = RED4ext::CRC32(reinterpret_cast<const std::uint8_t*>(name), sizeof(name) - 1, 0);
    packed.nameLength = static_cast<std::uint8_t>(sizeof(name) - 1);
    out.write(reinterpret_cast<const char*>(&packed), sizeof(packed));
}

static bool OnTweakEnter(RED4ext::CGameApplication*)
{
    ApplyTweaks();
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
        RED4ext::v1::GameState tweakState{};
        tweakState.OnEnter = &OnTweakEnter;
        aSdk->gameStates->Add(aHandle, RED4ext::EGameStateType::BaseInitialization, &tweakState);
        aSdk->logger->Info(aHandle, "tweak: registered");
        break;
    }
    case RED4ext::v1::EMainReason::Unload:
    {
        UnsupportedTweaks();
        WriteTweakBinary();
        break;
    }
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureTweakDB";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
