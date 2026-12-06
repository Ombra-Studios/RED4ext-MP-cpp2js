// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: plugin-local RED4ext containers: DynArray<T> (PushBack/EmplaceBack/RemoveAt/size/operator[]/range-for),
// CString (c_str/Length/==), an empty Handle<IScriptable> tested for null.
#include <RED4ext/RED4ext.hpp>

#include <cstdint>

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    if (aReason != RED4ext::v1::EMainReason::Load)
    {
        return true;
    }

    RED4ext::DynArray<int32_t> numbers;
    numbers.PushBack(10);
    numbers.PushBack(20);
    numbers.EmplaceBack(12);
    int32_t total = 0;
    for (uint32_t i = 0; i < numbers.size; ++i)
    {
        total += numbers[i];
    }
    numbers.RemoveAt(0);
    aSdk->logger->InfoF(aHandle, "containers: total=%d size=%u first=%d", total, numbers.size, numbers[0]);

    RED4ext::CString cityName("Night City");
    aSdk->logger->InfoF(aHandle, "containers: name=%s len=%u eq=%d", cityName.c_str(), cityName.Length(),
                        cityName == "Night City" ? 1 : 0);

    RED4ext::Handle<RED4ext::IScriptable> emptyHandle;
    aSdk->logger->InfoF(aHandle, "containers: handle=%s", emptyHandle ? "set" : "null");

    RED4ext::DynArray<RED4ext::CString> districts;
    districts.PushBack(cityName);
    districts.PushBack("Watson");
    for (const auto& district : districts)
    {
        aSdk->logger->InfoF(aHandle, "containers: item=%s", district.c_str());
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureContainers";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
