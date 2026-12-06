// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
// Pattern: input that tries to break out of the generated JS: string literals with JS syntax, a line comment that
// closes/opens block comments, identifiers that are JS reserved words or Object.prototype members.
#include <RED4ext/RED4ext.hpp>

// end of comment */ globalThis.pwned = 3; /* start of comment

static int constructor()
{
    return 1;
}

static int hasOwnProperty()
{
    return 2;
}

static int toString()
{
    return 3;
}

RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    if (aReason != RED4ext::v1::EMainReason::Load)
    {
        return true;
    }

    aSdk->logger->Info(aHandle, "inject: \"); globalThis.pwned = 1; (\"");
    aSdk->logger->Info(aHandle, "inject: ${globalThis.pwned = 2} `tick` </script> \\");
    aSdk->logger->Info(aHandle, "inject: '); globalThis.pwned = 4; ('"); // */ globalThis.pwned = 5; /*
    int var = 2;
    int let = 3;
    int yield = 4;
    int arguments = 5;
    int eval = 6;
    int await = 7;
    aSdk->logger->InfoF(aHandle, "inject: names=%d", var + let + yield + arguments + eval + await);
    aSdk->logger->InfoF(aHandle, "inject: special=%d", constructor() + hasOwnProperty() + toString());
    return true;
}

RED4EXT_C_EXPORT void RED4EXT_CALL Query(RED4ext::v1::PluginInfo* aInfo)
{
    aInfo->name = L"Fixture\"Injection'</script>";
    aInfo->author = L"cpp2js tests";
    aInfo->version = RED4EXT_V1_SEMVER(1, 0, 0);
    aInfo->runtime = RED4EXT_V1_RUNTIME_VERSION_INDEPENDENT;
    aInfo->sdk = RED4EXT_V1_SDK_VERSION_CURRENT;
}

RED4EXT_C_EXPORT uint32_t RED4EXT_CALL Supports()
{
    return RED4EXT_API_VERSION_1;
}
