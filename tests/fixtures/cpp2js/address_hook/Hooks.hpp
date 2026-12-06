// Synthetic cpp2js test fixture, written for the RED4ext-MP tests (not copied from any plugin).
#pragma once

#include <RED4ext/RED4ext.hpp>

namespace FixtureHooks
{
bool Install(RED4ext::v1::PluginHandle aHandle, const RED4ext::v1::Sdk* aSdk);
void Uninstall(RED4ext::v1::PluginHandle aHandle, const RED4ext::v1::Sdk* aSdk);
void Describe(RED4ext::v1::PluginHandle aHandle, const RED4ext::v1::Sdk* aSdk);
} // namespace FixtureHooks
