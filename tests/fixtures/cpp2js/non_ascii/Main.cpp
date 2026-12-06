// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Comentariu în română cu diacritice: ăâîșț ĂÂÎȘȚ, „ghilimele” și un emoji 🚗 (non-ASCII in comments).
#include <RED4ext/RED4ext.hpp>

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    if (aReason == RED4ext::v1::EMainReason::Load)
    {
        aSdk->logger->Info(aHandle, "unicode: Bună ziua, ăâîșț ĂÂÎȘȚ");
        aSdk->logger->InfoW(aHandle, L"unicode: wide „citat” 🚗");
        aSdk->logger->Info(aHandle, u8"unicode: u8 literal ș");
        aSdk->logger->InfoW(aHandle, L"unicode: escape șț");
        aSdk->logger->InfoF(aHandle, "unicode: %s|%d", "Țepeș", 7);
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureUnicodeȘ";
    aInfo->author = L"Autor Țară";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
