// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: typed catch clauses select by std exception type; parsing helpers throw the standard types.
#include <stdexcept>
#include <string>

int TcNested() {
  try {
    try { throw std::runtime_error("x"); } catch (const std::out_of_range&) { return 1; }
  } catch (const std::exception&) { return 2; }
}
int TcChain() {
  try { throw std::invalid_argument("bad"); }
  catch (const std::out_of_range&) { return 1; }
  catch (const std::logic_error&) { return 2; }
  catch (...) { return 3; }
}
int TcStoiRange() { try { return std::stoi("99999999999"); } catch (const std::out_of_range&) { return -1; } }
int TcStoiInvalid() { try { return std::stoi("zz"); } catch (const std::invalid_argument&) { return -2; } }
int TcSubstr() { std::string s = "ab"; try { s.substr(5); return 0; } catch (const std::out_of_range&) { return -1; } }
int TcSubstrEnd() { std::string s = "ab"; return (int)s.substr(2).size(); }
int TcAt() { std::string s = "ab"; try { return s.at(9); } catch (const std::out_of_range& e) { return 5; } }
std::string TcWhat() { try { throw std::runtime_error("boom"); } catch (const std::exception& e) { return e.what(); } }
int TcRethrow() { try { try { throw std::out_of_range("r"); } catch (const std::exception&) { throw; } } catch (const std::out_of_range&) { return 4; } }
int TcCatchAll() { try { throw 5; } catch (...) { return 6; } }
