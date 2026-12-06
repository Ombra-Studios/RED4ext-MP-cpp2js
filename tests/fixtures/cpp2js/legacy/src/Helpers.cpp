// Synthetic fixture written for the cpp2js tests. Included from Main.cpp with #include "Helpers.cpp".
#pragma once

static int Brightness(int aLevel)
{
    int value = 1;
    for (int i = 0; i < aLevel; i++)
    {
        value = value * 2 + i;
    }
    return value / 3;
}
