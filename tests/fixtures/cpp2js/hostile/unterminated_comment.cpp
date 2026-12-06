// Synthetic cpp2js hostile fixture (written for the RED4ext-MP tests): unterminated block comment and raw string.
#include <RED4ext/RED4ext.hpp>

static const char* kRaw = R"fixture(raw text with ) and " inside
RED4EXT_C_EXPORT bool RED4EXT_CALL Main(RED4ext::v1::PluginHandle aHandle, RED4ext::v1::EMainReason aReason,
                                        const RED4ext::v1::Sdk* aSdk)
{
    /* this block comment is never closed
    aSdk->logger->Info(aHandle, "hidden");
    return true;
}
