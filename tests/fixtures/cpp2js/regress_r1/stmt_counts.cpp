// Synthetic regression fixture (cpp2js evaluation round 1): per-function statement counters.
#include <filesystem>

void AllThrow() {
    auto a = std::filesystem::current_path();
    auto b = std::filesystem::temp_directory_path();
}

int Mixed(int x) {
    int y = x + 1;
    if (std::filesystem::exists("p")) y = 2;
    return y;
}
