// Synthetic cpp2js regression fixture (round 3), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: virtual calls made from a base-class constructor / destructor bind statically to the base version.
struct VcBase {
  int tag = 0;
  int other = 0;
  VcBase() { tag = Kind(); other = this->Kind() * 10; }
  virtual ~VcBase() { tag = Kind(); }
  virtual int Kind() { return 1; }
  int Twice() { return Kind() * 2; }
};
struct VcDerived : VcBase {
  int extra = 5;
  int Kind() override { return 2 + extra; }
};

int VcCtor() { VcDerived d; return d.tag; }
int VcCtorThis() { VcDerived d; return d.other; }
int VcAfter() { VcDerived d; return d.Twice(); }
