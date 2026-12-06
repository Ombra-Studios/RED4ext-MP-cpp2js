// Synthetic cpp2js regression fixture (round 2), written for the RED4ext-MP tests; not copied from any plugin.
// Pattern: qualified calls to base-class implementations inside overrides.
class BcAnimal
{
public:
    virtual ~BcAnimal() = default;
    virtual int Sound() const { return 0; }
    int Legs() const { return 4; }
    static int Kind() { return 7; }
};

class BcDog : public BcAnimal
{
public:
    int Sound() const override { return BcAnimal::Sound() + 1; }
    int Legs2() const { return BcAnimal::Legs() * 2; }
    int K() const { return BcAnimal::Kind(); }
};

class BcPuppy : public BcDog
{
public:
    int Sound() const override { return BcAnimal::Sound() + 10; }
    int DogSound() const { return BcDog::Sound(); }
};

int BcPoly() { BcDog d; return d.Sound(); }
int BcLegs() { BcDog d; return d.Legs2() + d.K(); }
int BcGrand() { BcPuppy p; return p.Sound() * 100 + p.DogSound(); }
