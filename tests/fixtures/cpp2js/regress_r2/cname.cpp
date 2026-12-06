// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: CName compared with strings; rtti GetType/GetClass with computed names; null checks of GetClass.
#include <RED4ext/RED4ext.hpp>
#include <string>

bool CnEqStr() { RED4ext::CName a = "Hello"; return a == "Hello"; }
bool CnNeStr() { RED4ext::CName a = "Hello"; return "World" != a; }
bool CnEqStd(const std::string& s) { RED4ext::CName a = "Hello"; return a == s.c_str(); }
bool CnTypeByString(const std::string& aName) { return RED4ext::CRTTISystem::Get()->GetType(RED4ext::CName(aName.c_str())) != nullptr; }
bool CnClassByVar() { RED4ext::CName n = "MyNative"; return RED4ext::CRTTISystem::Get()->GetClass(n) != nullptr; }
bool CnTypeByVar() { RED4ext::CName n = "Int32"; return RED4ext::CRTTISystem::Get()->GetType(n) != nullptr; }
bool CnClassGuard() { auto c = RED4ext::CRTTISystem::Get()->GetClass("NoSuchClass"); if (!c) return false; return true; }
