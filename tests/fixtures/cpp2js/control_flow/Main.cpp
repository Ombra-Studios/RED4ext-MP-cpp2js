// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: plugin-side C++ that must keep its semantics in JS: integer division and modulo, unsigned wrap-around,
// 64-bit shifts, switch with fall-through and default, for/continue/break, while/do-while, ternaries, lambdas with
// by-value and by-reference captures, std::function, a struct with methods, enum class, std::vector, std::string.
#include <RED4ext/RED4ext.hpp>

#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace FixtureFlow
{
enum class Mode : int32_t
{
    Off = 0,
    Slow = 2,
    Fast = 5
};

struct Counter
{
    int32_t value = 0;

    void Add(int32_t aDelta)
    {
        value += aDelta;
    }

    int32_t Get() const
    {
        return value;
    }
};

int32_t Classify(int32_t aValue)
{
    switch (aValue)
    {
    case 0:
        return 100;
    case 1:
    case 2:
        return 200;
    default:
        break;
    }
    return aValue < 0 ? -1 : 300;
}

int32_t SumUntil(int32_t aLimit)
{
    int32_t total = 0;
    for (int32_t i = 0; i < 100; ++i)
    {
        if (i % 2 == 1)
        {
            continue;
        }
        if (i > aLimit)
        {
            break;
        }
        total += i;
    }
    return total;
}

uint32_t Countdown(uint32_t aStart)
{
    uint32_t steps = 0;
    while (aStart > 0)
    {
        aStart /= 2;
        steps++;
    }
    do
    {
        steps += 10;
    } while (steps < 5);
    return steps;
}
} // namespace FixtureFlow

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    if (aReason == RED4ext::v1::EMainReason::Unload)
    {
        return true;
    }

    int32_t a = 7;
    int32_t b = 2;
    int32_t q = a / b;
    int32_t r = -7 / 2;
    int32_t m = a % b;
    uint32_t wrap = 0u;
    wrap = wrap - 1u;
    uint32_t half = wrap / 2u;
    uint64_t big = 1ull << 40;
    aSdk->logger->InfoF(aHandle, "flow: q=%d r=%d m=%d half=%u big=%llu", q, r, m, half, big);
    aSdk->logger->InfoF(aHandle, "flow: classify=%d,%d,%d,%d", FixtureFlow::Classify(0), FixtureFlow::Classify(2),
                        FixtureFlow::Classify(9), FixtureFlow::Classify(-4));
    aSdk->logger->InfoF(aHandle, "flow: sum=%d countdown=%u", FixtureFlow::SumUntil(9), FixtureFlow::Countdown(20));

    int32_t captured = 1;
    auto byValue = [captured]() { return captured; };
    auto byRef = [&captured]() { return captured; };
    captured = 5;
    std::function<int32_t(int32_t)> twice = [](int32_t x) { return x * 2; };
    aSdk->logger->InfoF(aHandle, "flow: byValue=%d byRef=%d twice=%d", byValue(), byRef(), twice(21));

    FixtureFlow::Counter counter;
    counter.Add(3);
    counter.Add(4);
    FixtureFlow::Mode mode = FixtureFlow::Mode::Fast;
    aSdk->logger->InfoF(aHandle, "flow: counter=%d mode=%d", counter.Get(), static_cast<int32_t>(mode));

    std::vector<int32_t> values = {4, 1, 3};
    values.push_back(2);
    int32_t vsum = 0;
    for (const auto v : values)
    {
        vsum += v;
    }
    std::string label = "abc";
    label += "def";
    aSdk->logger->InfoF(aHandle, "flow: vsize=%d vsum=%d label=%s len=%d", static_cast<int32_t>(values.size()), vsum,
                        label.c_str(), static_cast<int32_t>(label.size()));

    bool flag = !(a > b) || (b == 2 && a != 0);
    aSdk->logger->InfoF(aHandle, "flow: flag=%d", flag ? 1 : 0);
    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"FixtureControlFlow";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
