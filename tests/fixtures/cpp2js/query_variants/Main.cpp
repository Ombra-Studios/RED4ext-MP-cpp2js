// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: Query with constexpr version variables, a prerelease SemVer, a build-specific runtime FileVer and the
// compat SDK version; Main without a switch.
#include <RED4ext/RED4ext.hpp>

#include <cstdint>

constexpr std::uint8_t kVerMajor = 2;
constexpr std::uint16_t kVerMinor = 7;
constexpr std::uint32_t kVerPatch = 0;

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    RED4EXT_UNUSED_PARAMETER(aReason);
    aSdk->logger->Info(aHandle, "query: main");
    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureQueryVariants";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER_EX(kVerMajor, kVerMinor, kVerPatch, RED4EXT_V1_SEMVER_PRERELEASE_TYPE_BETA, 2);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_2_31;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_1_0_0_COMPAT_0_5_0;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
