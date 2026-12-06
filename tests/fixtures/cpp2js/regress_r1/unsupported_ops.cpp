// Synthetic regression fixture (cpp2js evaluation round 1): operators on values of unsupported or unknown types.
#include <filesystem>

void JoinParam(std::filesystem::path base) { auto p = base / "x"; }
std::filesystem::path BasePath() { return std::filesystem::current_path(); }
void JoinReturn() { auto q = BasePath() / "r6"; }

struct Holder {
    std::filesystem::path m_dir;
    void Join() { auto c = m_dir / "classes"; }
};

bool LessPath(std::filesystem::path a, std::filesystem::path b) { return a < b; }
