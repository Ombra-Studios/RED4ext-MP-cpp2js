// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: macros (object-like, function-like, #ifdef/#else), a trivial template, union, bitfield, operator
// overloading, SEH __try/__except, raw pointer arithmetic, memcpy, std::thread, Win32 calls, goto, commented-out
// RED4ext calls and a string literal that merely mentions unsupported constructs.
#include <RED4ext/RED4ext.hpp>
#include <Windows.h>

#include <cstdint>
#include <cstring>
#include <thread>

#define SOUP_GREETING "soup: start"
#define SOUP_SQUARE(x) ((x) * (x))
#ifdef SOUP_NEVER_DEFINED
#define SOUP_MODE 1
#else
#define SOUP_MODE 2
#endif

template<typename T>
T SoupTwice(T aValue)
{
    return aValue + aValue;
}

union SoupBits
{
    std::uint32_t raw;
    float real;
};

struct SoupFlags
{
    std::uint32_t low : 3;
    std::uint32_t high : 5;
};

struct SoupVec
{
    int32_t x;

    SoupVec operator+(const SoupVec& aOther) const
    {
        return {x + aOther.x};
    }
};

static bool SoupSafeRead(void* aAddr, void** aOut)
{
    __try
    {
        *aOut = *static_cast<void* const*>(aAddr);
        return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
        return false;
    }
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    if (aReason == RED4ext::v1::EMainReason::Load)
    {
        aSdk->logger->Info(aHandle, SOUP_GREETING);
        aSdk->logger->InfoF(aHandle, "soup: square=%d mode=%d", SOUP_SQUARE(6), SOUP_MODE);
        aSdk->logger->Info(aHandle, "soup: text mentions reinterpret_cast<int*>(p) and VirtualProtect");
        // aSdk->hooking->Attach(aHandle, nullptr, nullptr, nullptr);
        /* VirtualProtect(nullptr, 0, 0, nullptr); */
        aSdk->logger->InfoF(aHandle, "soup: twice=%d", SoupTwice<int32_t>(21));
        auto* soupBase = reinterpret_cast<std::uint8_t*>(GetModuleHandleW(nullptr)) + 0x1000;
        void* soupValue = nullptr;
        SoupSafeRead(soupBase, &soupValue);
        SoupBits soupBits;
        soupBits.real = 1.0f;
        std::memcpy(&soupValue, &soupBits, sizeof(soupBits));
        std::thread soupWorker([]() {});
        soupWorker.detach();
        MessageBoxW(nullptr, L"soup", L"soup", MB_OK);
        DWORD soupOld = 0;
        VirtualProtect(soupBase, 16, PAGE_EXECUTE_READWRITE, &soupOld);
        SoupVec soupSum = SoupVec{1} + SoupVec{2};
        goto soupEnd;
soupEnd:
        aSdk->logger->Info(aHandle, "soup: end");
    }

    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureSoup";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
