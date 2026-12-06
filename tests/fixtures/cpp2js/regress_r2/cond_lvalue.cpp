// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: conditional expression used as an assignment target.
int ClCondAssign() { int a = 0, b = 0; (true ? a : b) = 5; return a; }
int ClOk() { return 1; }
