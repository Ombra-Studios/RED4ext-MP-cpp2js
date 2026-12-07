# Traducerea 1:1 a RED4ext.SDK în JavaScript

`sdk/RED4ext/` este traducerea literală, structură cu structură și funcție cu funcție, a surselor C++ din
[RED4ext.SDK](https://github.com/WopsS/RED4ext.SDK) (commit `1f1db1d73d1a809c959008273ad7738eacf9c1c5`, licență MIT:
[UPSTREAM-RED4ext-LICENSE.txt](UPSTREAM-RED4ext-LICENSE.txt)). Fiecare antet scris de mână are un modul JavaScript
cu același nume și aceleași declarații; antetele generate din datele de reflexie ale jocului sunt traduse ca tabele.

Este altceva decât portul din `src/` (API-ul de plugin adaptat pentru CyberMP, descris în
[COMPATIBILITY.md](COMPATIBILITY.md), [SDK-VALUES.md](SDK-VALUES.md) și [SDK-CONTAINERS.md](SDK-CONTAINERS.md)):
acolo tipurile au fost adaptate la ce poate oferi CyberMP, aici sursa C++ este urmată rând cu rând.

**Stare de integrare: neintegrat.** `tools/build.cjs` nu include traducerea în `server.js` și `client.js`, iar
`sdk/red4ext-mp.d.ts` nu o descrie. Se folosește din Node cu `require` sau ca pachet într-un singur fișier
(vezi [Pachetul într-un singur fișier](#pachetul-într-un-singur-fișier)). Nu a fost rulată într-un CyberMP real.

## Ce conține

| Sursa C++ | Traducerea | Număr |
| --- | --- | --- |
| antete scrise de mână, `include/RED4ext/**/X.hpp` | `sdk/RED4ext/**/X.js` | 183 |
| implementări, `X-inl.hpp` și `src/**/X.cpp` | în același `X.js` | 48 + 49 |
| antete generate, `Scripting/Natives/Generated/**` | tabelele din `sdk/RED4ext/Scripting/Natives/Generated/data/` | 10 189 (9 066 structuri, 1 098 enumerări, 25 de câmpuri de biți; 26 281 de câmpuri) |
| `src/Scripting/Natives.cpp` (unitatea care include nativele) | `sdk/RED4ext/Scripting/Natives.js` | 3 144 de includeri |
| `RED4ext.hpp` (antetul-umbrelă) | `sdk/RED4ext/RED4ext.js` | 45 de includeri, 103 antete atinse |

Pe lângă acestea, fără corespondent în C++:

- `sdk/runtime/` – codul de sprijin pe care C++ îl primește de la compilator și de la procesul jocului (layout-ul
  structurilor, pointeri, memorie, octeți, `printf`, părți din biblioteca standard);
- `sdk/index.js` – punctul de intrare;
- `sdk/RED4ext/headers.js` – liniile `#include` ale fiecărui antet (generat de `tools/sdk1to1/gen-headers.cjs`);
- `tools/sdk1to1/` – uneltele de generare, verificare și împachetare.

## Utilizare

```js
const sdk = require('./sdk');
const RED4ext = sdk.RED4ext;                       // #include <RED4ext/RED4ext.hpp>

const name = new RED4ext.CName('Player');          // CName name("Player");
name.hash;                                         // 0x333dc56ddffd8ea0n  (uint64_t -> BigInt)
name.eq(new RED4ext.CName('Player'));              // name == CName("Player")  -> true
new RED4ext.CName().ToString();                    // "None"

const numbers = new (RED4ext.DynArray.of('uint32_t'))();   // DynArray<uint32_t> numbers;
numbers.PushBack(7);
numbers.get(0);                                    // numbers[0]  -> 7
numbers.Size();                                    // 1

const L = sdk.runtime.layout;
L.sizeOf(RED4ext.CString);                         // sizeof(CString)            -> 0x20
L.offsetOf(RED4ext.CClass, 'parent');              // offsetof(CClass, parent)   -> 0x10

sdk.include('Scripting/Natives/Generated/ent/Entity');     // #include <RED4ext/Scripting/Natives/Generated/ent/Entity.hpp>
RED4ext.ent.Entity === RED4ext.entEntity;          // using entEntity = ent::Entity;  -> true

RED4ext.CGameEngine.Get();                         // aruncă RelocationError: adresa o are doar jocul
```

Intrarea `sdk/index.js` exportă:

| Membru | Rol |
| --- | --- |
| `RED4ext` | spațiul de nume `RED4ext` după `#include <RED4ext/RED4ext.hpp>` (încărcat la prima folosire) |
| `include(antet)` | `#include <RED4ext/antet.hpp>`; acceptă `'CName'`, `'RED4ext/CName.hpp'` sau `'<RED4ext/CName.hpp>'` și întoarce același obiect `RED4ext` |
| `includeNatives()` | include tot ce include `src/Scripting/Natives.cpp` |
| `moduleOf(antet)` | exporturile modulului unui singur antet, cu ajutoarele lui `$js`, fără să declare nimic în `RED4ext` |
| `included()`, `headers()`, `declaredBy(nume)` | antetele incluse până acum, antetele care pot fi incluse, antetul care a declarat un nume (`'rtti::IType'`) |
| `Generated` | nativele generate, după nume: `get`, `has`, `describe`, `header`, `names`, `headers`, `hasNamespace`, `stats`, `manifest` |
| `runtime` | modulele de sprijin: `layout`, `engine`, `bytes`, `memory`, `ref`, `value`, `ints`, `cstr`, `stl`, `printf`, `overload`, `namespace` |

Fiecare antet este și un modul de sine stătător, care exportă doar ce declară antetul lui:

```js
const {CName} = require('./sdk/RED4ext/CName.js');
const {rtti: {IType}} = require('./sdk/RED4ext/RTTI/IType.js');
```

## Corespondența fișierelor

- `include/RED4ext/X.hpp`, `include/RED4ext/X-inl.hpp` și `src/X.cpp` devin un singur `sdk/RED4ext/X.js`. Directoarele
  păstrează numele din SDK. SDK-ul scrie același director și `rtti/`, și `RTTI/`; `include()` acceptă ambele forme.
- Exporturile unui modul urmează spațiile de nume relativ la `RED4ext`: `RED4ext::CName` este `{CName}`,
  `RED4ext::rtti::IType` este `{rtti: {IType}}`, `RED4ext::Memory::Detail::X` este `{Memory: {Detail: {X}}}`.
- Declarațiile din spațiul de nume global stau sub `$global` (de exemplu `$global.std.to_wstring`,
  `$global.GetAddressFromInstruction`).
- Ajutoarele care există doar în JavaScript stau sub `$js` și nu intră în obiectul `RED4ext`. Șapte module au așa
  ceva: `CNamePool`, `Detail/Containers/ArrayIterator`, `Dump/Reflection`, `Memory/Allocators`, `Memory/Pools`,
  `Memory/Vault`, `TLS`.
- Macrourile sunt exportate de modulul antetului care le definește: cele cu valoare ca valori constante
  (`RED4EXT_VER_MAJOR`), cele cu parametri ca funcții (`RED4EXT_ASSERT_SIZE`, `RED4EXT_OFFSET_TO_ADDR`). Trei nu au
  formă JS: `RED4EXT_INLINE` (specificator de funcție) și `RED4EXT_TDB_FLAT_VALUE_GETTER` / `RED4EXT_TDB_FLAT_VALUE_IMPL`
  (declară membri, care sunt traduși direct în clase).
- Când două antete se includ reciproc, modulul care are nevoie doar de declarație face `require` după
  `module.exports`, ca să primească exporturile complete ale celuilalt.

## Convenții de traducere

### Tipuri

| C++ | JavaScript |
| --- | --- |
| întregi de cel mult 32 de biți, `float`, `double` | `number`; valorile sunt aduse la lățimea tipului (`u8`, `i16`, `u32`, … din `runtime/ints.js`), iar `float` este rotunjit cu `Math.fround` |
| `uint64_t`, `int64_t`, `size_t`, `uintptr_t` | `BigInt` |
| `bool` | `boolean` |
| `const char*`, `std::string_view` | șir JS (octeții lui sunt codificarea UTF-8) sau `Int8Array` / `Uint8Array`; `char` este cu semn, ca la MSVC (`runtime/cstr.js`) |
| `enum`, `enum class` | obiect înghețat `{Membru: valoare}` (`BigInt` pentru enumerările pe 64 de biți) |
| `struct`, `class` | clasă JS cu aceleași câmpuri și metode; moștenirea este `extends` |
| `std::function`, pointer la funcție | funcție JS |
| `T*` către un obiect, `T&` | obiectul însuși |
| `T*` / `T&` către un scalar, parametru de ieșire | un slot cu proprietatea `value`: `Ref`, `Ptr`, `ptrTo(obiect, 'membru')` (`runtime/ref.js`) |
| `T*` într-un tablou, aritmetică de pointeri | `Ptr` (tablou + index) sau `BytePtr` (pointer tipizat în octeți) |
| `void*` întors de un alocator | `MemoryBlock` (`runtime/memory.js`) |
| `nullptr` | `null` |

### Operatori și funcții speciale

JavaScript nu are supraîncărcarea operatorilor, deci fiecare operator este o metodă cu nume fix:

| C++ | Metodă | C++ | Metodă |
| --- | --- | --- | --- |
| `==` `!=` | `eq` `ne` | `+` `-` `*` `/` | `add` `sub` `mul` `div` |
| `<` `<=` `>` `>=` | `lt` `le` `gt` `ge` | `+=` `-=` `*=` `/=` | `iadd` `isub` `imul` `idiv` |
| `<=>` | `cmp` | `-x` | `neg` |
| `[]` | `get(i)` / `set(i, v)` | `\|` `\|=` `&` `&=` `^` `^=` `~` `!` | `or` `ior` `and` `iand` `xor` `ixor` `not` |
| `()` | `call(...)` | `++` `--` | `inc` / `postInc`, `dec` / `postDec` |
| `->` | `ptr()` | `<<` `>>` | `shl` `shr` |
| `*p` | `deref()` sau proprietatea `value` | `=` | `assign(x)`, `moveAssign(x)` |

| C++ | JavaScript |
| --- | --- |
| constructor | constructorul clasei; variantele supraîncărcate sunt alese după argumente |
| constructor de copiere `T(const T&)` | `clone()` |
| constructor de mutare `T(T&&)` | `T.movedFrom(x)` |
| destructor `~T()` | `destroy()`; JavaScript nu îl apelează singur |
| obiect-închidere (lambda cu capturi) | funcție JS; destructorul închiderii, când capturile au destructori, este proprietatea `destroy` a funcției (capturile sunt distruse în ordine inversă) |
| variabilă locală cu destructor | `try { … } finally { x.destroy(); }` acolo unde C++ rulează destructorul la ieșirea din bloc |
| `operator bool`, `operator T*` | `toBool()`, `toPtr()` |
| `operator uint64_t`, `operator uint32_t` | `toUint64()`, `toUint32()` |
| conversii între handle-uri | `toHandle()`, `toWeakHandle()` |
| funcții șterse (`= delete`) | lipsesc |

Un operator liber (`operator==(const A&, const B&)`) este metoda operandului din stânga.

### Șabloane

- Un șablon al cărui parametru schimbă layout-ul sau comportamentul este o clasă cu `of(T, …)`:
  `DynArray.of('uint32_t')` este `DynArray<uint32_t>`, `HashMap.of(K, T)`, `StaticArray.of(T, N)`,
  `SortedArray.of(T)`, `Map.of(K, T)`, `BufferView.of(T)`, `Callback.of(dimensiune)`. Instanțierea păstrează
  argumentele în `TemplateArgs` și este aceeași clasă la fiecare apel cu aceleași argumente. Parametrul poate fi
  numele C++ al tipului (`'uint32_t'`, `'ent::Entity'`, `'Handle<ISerializable>'`) sau clasa tradusă.
- Clasa nespecializată (`new RED4ext.DynArray()`) ține valori JS oarecare, fără conversie la un tip.
- Un șablon al cărui parametru nu schimbă nimic din ce se vede din JavaScript este o singură clasă: `Handle`,
  `WeakHandle`, `SharedPtr`, `UniquePtr`.
- Unde C++ are o familie de tipuri sau de funcții, există o fabrică: `Memory.Allocator(T)`, `HashMapHash(T)`,
  `UniversalRelocFunc(hash)`, `UniversalRelocPtr(hash)`.
- Specializările explicite sunt traduse fiecare în parte (de exemplu `HashMapHash<CName>`).

### Alias-uri și supraîncărcări

- `using X = ns::Y;` la nivel de spațiu de nume este exportat lângă `Y` (aceeași valoare, două nume).
- `using` în interiorul unei clase este înregistrat în registrul de layout (`L.alias('Clasă::Nume', 'țintă')`) sau
  este un membru static al clasei.
- Supraîncărcările aceleiași metode sunt o singură metodă JS care alege după numărul și tipul argumentelor.
- Când două antete adaugă supraîncărcări aceleiași funcții (`std::to_wstring` pentru `v1::FileVer` și pentru
  `v1::SemVer`), funcția este un set de supraîncărcări comun (`runtime/overload.js`), ales după clasa primului
  argument.

### Layout

C++ dă fiecărei structuri un layout calculat de compilator, iar SDK-ul îl verifică prin `RED4EXT_ASSERT_SIZE` și
`RED4EXT_ASSERT_OFFSET`. `runtime/layout.js` face același calcul, cu regulile MSVC x64 (aliniere, pointer la tabela
virtuală, clase de bază, `#pragma pack`, `alignas`, uniuni și structuri anonime, șabloane măsurate la instanțiere):

```js
L.sizeOf(RED4ext.CClass);                  // 0x2D0
L.alignOf('DynArray<uint32_t>');           // 8
L.offsetOf(RED4ext.CClass, 'parent');      // 0x10
L.describe(RED4ext.CName);                 // {name: 'CName', size: 8, align: 8, base: null, hasVptr: false, fields: [...]}
L.verify();                                // {asserts: {total, failed: []}, layouts: {total, issues: []}}
```

- Poziția calculată este cea care contează. Offsetul scris în comentariul din sursă (`// 10`) este doar o afirmație
  pe care `verify()` o compară cu rezultatul calculului.
- Offsetul declarat așază un membru numai acolo unde poziția nu poate fi calculată: după un membru sau o clasă de
  bază al cărei tip nu este declarat. Un astfel de layout este provizoriu și se recalculează când tipul apare.
- Fiecare `RED4EXT_ASSERT_SIZE` și `RED4EXT_ASSERT_OFFSET` din SDK este tradus și verificat de `verify()`.
- Instanțele sunt obiecte JS obișnuite; layout-ul descrie unde s-ar afla membrii în memorie, nu este o zonă de
  memorie. Octeți reali există doar unde SDK-ul reinterpretează memorie (vezi [Octeți](#octeți-și-memorie)).

### Copiere, comparare, distrugere

- O variabilă JS ține o referință, deci copierea prin valoare din C++ este explicită: `clone()`.
- Containerele tipizate copiază elementele prin tipul lor: un tip pointer păstrează aceeași referință, o clasă
  este clonată (`clone()` sau, pentru structurile fără constructor de copiere propriu, copiere membru cu membru), un
  scalar este adus la tipul elementului.
- Copierea implicită membru cu membru urmează tipul declarat al fiecărui membru: un membru valoare este copiat
  (un tablou `uint8_t x[N]` primește octeți proprii), iar un membru pointer, referință sau pointer la funcție
  (`void*`, `T*`) arată după copiere spre același lucru, chiar dacă ținta lui este un buffer de octeți.
- Compararea `a < b` folosită de containerele sortate: metoda `lt` dacă există; altfel, pentru clasele care se
  convertesc la întreg (`CName`, `ResourcePath`, `NodeRef`), valoarea conversiei; altfel adresa obiectului.
- `destroy()` trebuie apelat acolo unde C++ ar rula destructorul (de exemplu pentru a scădea contorul unui
  `Handle`). Obiectele pe care nu le mai folosește nimeni sunt oricum eliberate de JavaScript.

### Octeți și memorie

- Stocarea unui container tradus este un tablou JS. Un `MemoryBlock` reprezintă o alocare (mărime și aliniere, pentru
  evidența alocatorului) și este legat de stocare, astfel încât `allocator->Free(pointer)` să poată fi apelat ca în
  C++. Legătura se poate face cu orice obiect și cu o funcție (un obiect-închidere alocat cu `Memory::New`).
- Blocul de mediu al firului (`TLS::Get()`, în C++ `__readgsqword(0x58)`) nu există într-un runtime JS: `TLS.Get()`
  aruncă până când gazda dă un bloc cu `sdk.moduleOf('TLS').$js.setThreadBlock(new TLS())`. Cozile de joburi îl
  citesc când rulează o închidere.
- Acolo unde SDK-ul reinterpretează memorie brută (`RawBuffer::data`, `CurveBuffer<T>`, `TDataBuffer<T>`, vederile de
  buffer, valorile plate din TweakDB), `runtime/bytes.js` citește și scrie valori C++ în octeți reali
  (little-endian, layout MSVC x64): `BytePtr` este un pointer tipizat, iar `view(T, pointer)` este
  `*reinterpret_cast<T*>(pointer)`.
- O valoare de pointer nu poate fi scrisă în octeți: membrii pointer sunt ținuți lângă buffer și au sens doar în
  acest runtime JS.
- Memoria jocului nu poate fi citită sau scrisă.

### Erori

- Unde C++ afișează un `MessageBox` și oprește procesul, traducerea aruncă o eroare cu textul mesajului și cu
  titlul ferestrei în proprietatea `title`.
- Ce în C++ nu compilează (un șablon cu un tip nepotrivit, o aserțiune statică) aruncă `TypeError` la apel acolo
  unde traducerea poate constata asta: tipul fără alocator dat lui `Memory::New`, `TTypedClass.of` cu ceva ce nu
  este clasă, dimensiunea prea mică a unui `Callback`. Unde nu poate (forma exactă a unei închideri date unei cozi
  de joburi, tipul argumentelor unui apel), apelul este pur și simplu făcut.
- O buclă care în C++ așteaptă alt fir (`SpinLock::Lock`, `SharedSpinLock::Lock` / `LockShared` pe un lacăt deja
  luat) nu s-ar termina niciodată pe singurul fir al unui runtime JS: aici aruncă o eroare.

## Motorul jocului

SDK-ul ajunge la codul și la datele motorului prin 131 de hash-uri de adresă (`Detail/AddressHashes`), pe care
loaderul RED4ext le transformă în adrese din executabilul jocului. Un runtime JavaScript nu are executabilul
jocului, deci regula este:

- o funcție tradusă care are nevoie de motor apelează `UniversalRelocFunc(hash)`, ca în C++, și aruncă
  `RelocationError` cu mesajul din SDK („Failed to find the address for the hash (…) provided by the plugin.”);
- funcțiile virtuale implementate de motor (440 după includerea tuturor nativelor) sunt declarate în `vtable`-ul
  clasei și aruncă „… is an engine virtual function (vtable +0x…)”; o subclasă JS le poate suprascrie;
- singletonurile jocului (`CGameEngine::Get()`, `CRTTISystem::Get()`, `TweakDB::Get()`, …) aruncă `RelocationError`.

Douăzeci de funcții ale motorului lucrează doar cu date pe care traducerea le ține oricum în JavaScript. Acestea au
un înlocuitor local, înregistrat sub același hash; `sdk.runtime.engine.list()` le enumeră:

| Hash-uri | Ce face înlocuitorul JS |
| --- | --- |
| `Memory_Vault` | un `Vault` JS al cărui registru conține pool-urile declarate în `Memory/Pools.js` |
| `Memory_Vault_Alloc`, `_AllocAligned`, `_Realloc`, `_ReallocAligned` | întorc un `MemoryBlock` (evidența mărimii; octeții sunt rezervați la prima folosire) |
| `Memory_Vault_Free` | marchează blocul ca eliberat |
| `CString_ctor_str`, `CString_ctor_span`, `CString_copy`, `CString_dtor` | gestionează bufferul de caractere JS al șirului |
| `CNamePool_AddCstr`, `CNamePool_AddCString`, `CNamePool_AddPair` | un `Map` JS cu numele adăugate în acest runtime |
| `CNamePool_Get` | citește acel `Map`; `CName` gol dă „None”, un nume neadăugat dă șirul vid |
| `DynArray_Realloc` | realocă tabloul JS și contabilizează octeții la alocatorul tabloului |
| `Handle_ctor`, `Handle_DecWeakRef` | creează sau împart `RefCnt`-ul din `ISerializable::ref`; scad `weakRefs` și eliberează la zero |
| `ISerializable_Counter` | un contor al acestui runtime; id-urile nu au legătură cu ale jocului |
| `ISerializable_Unregister` | nimic: obiectele JS nu sunt în tabela jocului |
| `IScriptable_DestructValueHolder` | renunță la suportul de valori JS; destructorii RTTI ai proprietăților scriptate nu rulează |

`sdk.runtime.engine.setEnabled(false)` îi oprește pe toți (mod strict: tot ce are nevoie de motor aruncă, inclusiv
`new CString('x')`). O gazdă care are acces la motor poate înregistra implementări cu
`sdk.runtime.engine.implement(hash, valoare, nume, notă)`.

Consecințe practice: `CName('x')` calculează doar hash-ul, ca în C++; textul îl știe pool-ul local numai după
`CNamePool.Add('x')`. De aceea numele calculat al unui `CEnum`, `CBitfield` sau `CClass` construit cu un nume
neadăugat este doar `script_ref:` (`rtti::IType::GetComputedName()` lipește textul numelui, care lipsește).
Sistemul RTTI al jocului nu există: `CRTTISystem::Get()` aruncă, deci tot ce caută tipuri în
RTTI (`CClass::GetProperty` pe clase ale jocului, `ExecuteFunction`, `TweakDB` real) nu poate rula fără motor.

## Nativele generate

Cele 10 189 antete din `Scripting/Natives/Generated` au aceeași formă, deci sunt traduse ca date: câte un rând pe
antet, grupate pe spațiul de nume de la rădăcină în 65 de fișiere (`data/*.js`, 2,7 MB), produse de
`tools/sdk1to1/gen-natives.cjs`. `Generated/index.js` construiește declarația la prima folosire:

| Antet generat | Rezultat |
| --- | --- |
| structură | clasă JS cu staticele `NAME` și `ALIAS`, clasa de bază, câmpurile inițializate cu valoarea implicită a tipului și metadatele de layout |
| enumerare | obiect înghețat `{Membru: valoare}` |
| câmp de biți RTTI | clasă cu un câmp numeric pe bit și tabela statică `BITS` |
| înlocuire (82) | clasa exportată de modulul scris de mână din `Scripting/Natives/` |

```js
const GameObject = sdk.Generated.get('gameObject');        // și 'game::Object' sau 'GameObject'
GameObject.NAME;                                           // 'gameObject'
L.sizeOf(GameObject);                                      // 0x240
sdk.Generated.describe('game::Object').base;               // 'ent::GameEntity'
```

Un antet generat inclus direct declară doar ce declară el (și modulul scris de mână, dacă este o înlocuire); lista
lui de includeri din SDK nu este urmată. Antetele generate incluse de un antet scris de mână sunt urmate.

## Spațiul de nume și `include()`

În C++ un antet aduce și declarațiile antetelor pe care le include, toate în același spațiu de nume.
`include(antet)` face la fel: încarcă modulul antetului și ale tuturor antetelor incluse de el și le unește
exporturile în obiectul `RED4ext`. Spațiile de nume imbricate (`rtti`, `Memory`, `Detail`, `game`, `ent`, …) sunt
obiecte imbricate. Un antet este inclus o singură dată. Dacă două antete ar da aceluiași nume două valori diferite,
`include()` aruncă o eroare în loc să suprascrie.

După `sdk.includeNatives()` sunt incluse 3 279 de antete, iar `RED4ext` are 4 112 nume la primul nivel.

## Pachetul într-un singur fișier

Un script de resursă CyberMP este un singur fișier, fără `require`. `tools/sdk1to1/bundle.cjs` împachetează
modulele, neschimbate, într-un singur script cu un încărcător de module în față:

```powershell
node tools/sdk1to1/bundle.cjs
```

```powershell
node tools/sdk1to1/bundle.cjs --entry sdk/RED4ext/CName.js --global CNameHeader --out dist/cname.js
```

| | Module | Mărime |
| --- | --- | --- |
| intrarea implicită `sdk/index.js` (tot SDK-ul) | 267 | 3 843 866 de octeți (≈ 3,84 MB) |
| `--entry sdk/RED4ext/CName.js` | 24 | 231 799 de octeți (≈ 232 KB) |
| `--entry sdk/RED4ext/RTTISystem.js` | 227 | 3 549 106 octeți (≈ 3,55 MB) |

- Încărcat ca script, pachetul definește o singură variabilă globală (`RED4extSDK`, sau numele dat cu `--global`) cu
  exporturile intrării; încărcat cu `require`, exportă aceeași valoare.
- Un pachet mai mic înseamnă o intrare mai mică, la fel cum în C++ incluzi doar ce folosești. Intrarea poate fi orice
  fișier din depozit, de exemplu unul propriu care face `require` pe modulele de care ai nevoie. Antetele care
  includ native generate (`RTTISystem`, `GameEngine`, `TweakDB`, `RED4ext`) aduc toate tabelele generate.
- Modulele gazdei (`fs` și `path`, folosite doar de `Dump/Reflection`) nu sunt împachetate. Fără ele, funcțiile de
  fișier ale lui `GameReflection` aruncă la apel; gazda poate da propriul sistem de fișiere cu
  `sdk.moduleOf('Dump/Reflection').$js.setFileSystem({join, parentPath, exists, createDirectories, writeFile})`.
- Pachetul începe cu aceeași notă de licență ca `server.js` și `client.js`. Ieșirea implicită, `dist/`, este în
  `.gitignore`.

Pachetul a fost rulat doar în Node, într-un context `vm` fără `require`, `module`, `process`, `console` sau
`TextEncoder`, unde dă aceleași rezultate ca modulele. Nu a fost încărcat într-o resursă CyberMP și nu este legat
de `tools/build.cjs`.

## Neconcordanțe în sursele originale

Traducerea urmează sursa și acolo unde sursa se contrazice. Locurile cunoscute:

**Layout.** `verify()` raportează exact aceste 9 constatări când verifică toate cele 10 589 de layouturi:

| Tip | Constatare |
| --- | --- |
| `CEvaluatorColorMultiCurve`, `CEvaluatorVectorMultiCurve` | antetul generat declară `ChannelCurve:Float curves;`, care nu este C++ valid; membrul este păstrat ca membru de tip necunoscut, cu valoarea `null` |
| `HeadlessGameEngine` | antetul generat afirmă mărimea 0x328, dar clasa de bază `BaseGameEngine` are 0x330 (o constatare de offset și una de mărime) |
| `rend::RenderMorphTargetMeshBlobTextureData` | cinci comentarii de offset (0x80, 0x90, 0xA0, 0xAC, 0xB4) față de pozițiile calculate (0x74, 0x84, 0x94, 0xA0, 0xA8); mărimea 0xC0 se confirmă |

**Comentarii de offset rămase în urmă** (numele sau comentariul spun o valoare, poziția reală este alta; traducerea
folosește poziția reală și păstrează numele): `game::SaveLock::description` (04 → 08), cadrele-cheie din
`animKeyFrames` (00 sau 02 → 04), `anim::AnimBufferState::unk1E` (→ 1D), `anim::AnimatedObject` (9C → 98),
`ent::MorphTargetManagerComponent::unk98` (→ A8), `world::AnimationSystem` (mai multe), `CRTTISystem::unkF8`
(→ 100), `ResourceLoader::unk70` (→ 78), `TweakDB::unkF0` / `unkF8` (→ 10 / 18), comentariul de vtable „16” de la
`IAllocator::ReallocAligned`.

**Membri care nu compilează în C++ când sunt folosiți** (antetul compilează doar pentru că șablonul nu este
instanțiat):

- `SortedArray::CopyFrom` apelează `PushBack`, care nu există: copierea unui `SortedArray` cu elemente aruncă
  `TypeError` (copierea unuia gol funcționează, ca în C++);
- `BufferIterator::operator+` și `operator-(n)` apelează un constructor inexistent: `add(n)` și `sub(n)` aruncă;
- `Map::GetCapactiy` (scris așa) citește `keys.capacity`, membru pe care `DynArray` nu îl mai are: aici întoarce
  `keys.Capacity()`, adică ce intenționa.

**Comportamente păstrate așa cum sunt:**

- `BufferView::End()` întoarce același iterator ca `Begin()`, deci o parcurgere cu iteratori nu vizitează nimic;
- la `BufferIterator`, `it - other` este distanța în octeți, nu în elemente;
- `Transform::operator*=` întoarce o copie, prin valoare;
- la `v1::SemVer`, diferențele câmpurilor fără semn (`patch`, tipul și numărul pre-lansării) sunt întoarse ca întreg
  cu semn, cu depășire: două valori aflate la mai mult de 2^31 una de alta se compară invers;
- tot la `v1::SemVer`, tipul pre-lansării este comparat numeric și „fără pre-lansare” este 0: versiunea finală
  `1.0.0` se compară ca mai mică decât `1.0.0-alpha.1`;
- `SharedPtr` și `UniquePtr` nu au `operator==`: `eq` compară pointerii, prin conversia `operator T*`;
- `Vector4::operator+=`, `-=`, `*=` și `/=` cu un alt `Vector4` nu fac nimic când operandul este chiar obiectul
  (testul de auto-atribuire); de aceea `box += box.Min` mută doar `Max`;
- `SortedArray::operator=(SortedArray&&)` preia bufferul sursei fără să-l elibereze pe cel pe care îl avea ținta;
- `DynArray::Assign` cu un iterator care se poate parcurge o singură dată adaugă la sfârșit, fără să golească
  tabloul (`std::copy(…, std::back_inserter(*this))`).

**Comportament nedefinit în C++, cu rezultat definit aici:**

- `ink::WidgetReference` are două funcții virtuale cu corp gol care ar trebui să întoarcă un pointer: aici întorc
  `undefined`;
- `DynArray::Insert` cu un interval de iteratori inversat nu se termină niciodată în C++: aici aruncă `RangeError`;
- un `HashMap` construit cu alocator nul apelează printr-un pointer nul la prima alocare: aici aruncă `TypeError`;
- `CallbackHandlerImpl<UnboundFunctionTarget>::Invoke` nu are `return`: aici rezultatul funcției este întors;
- apelul unui `Callback` sau `FlexCallback` fără țintă dereferențiază un pointer nul: aici aruncă `TypeError`;
- `SpinLock::Lock` și `SharedSpinLock::Lock` / `LockShared` pe un lacăt deja luat de același fir se învârt la
  nesfârșit: aici aruncă o eroare.

## Verificare

### Verificatorul de paritate

```powershell
node tools/sdk1to1/check.cjs "C:/cale/RED4ext.SDK" --isolated
```

Citește textul antetelor (nu compilează și nu execută nimic din SDK) și compară fiecare declarație cu modulul ei.
Rezultatul curent este `OK`:

| Verificare | Rezultat |
| --- | --- |
| fișiere | 183 de antete scrise de mână, 183 de module; `headers.js`, `RED4ext.js` și `Natives.js` corespund liniilor `#include` |
| tabele generate | 10 189 de antete, identice cu ce produce generatorul acum |
| macrouri | 52 din 52 (plus 3 fără formă JS, enumerate mai sus) |
| enumerări / structuri / câmpuri | 26 din 26 / 1 647 din 1 647 / 1 849 din 1 849 |
| funcții / metode / operatori | 58 din 58 / 1 916 din 1 916 / 224 din 224 |
| alias-uri / alias-uri de clasă | 116 din 116 / 124 din 124 |
| constante / variabile / specializări | 815 din 815 / 157 din 157 / 5 din 5 |
| corpuri | fiecare funcție membru care are corp în SDK are corp aici; niciun ciot `TODO(1to1)` |
| layout | 712 aserțiuni, 0 eșuate; 10 589 de layouturi, 9 constatări (cele de mai sus), 0 neașteptate |
| `--isolated` | 185 de module încărcate fiecare primul într-un proces nou: 0 eșecuri, 0 cicluri nerezolvate |

Nu sunt numărate separat, pentru că au altă formă în JS: 261 de constructori și destructori, 32 de funcții șterse,
19 operatori liberi, 8 structuri și uniuni fără nume (membrii lor sunt câmpuri ale structurii care le conține).

Limitele verificatorului:

- compară **nume**, nu semnături: pentru o metodă supraîncărcată confirmă că metoda există, nu că fiecare
  supraîncărcare este tratată;
- confirmă că un corp există, nu că face același lucru ca în C++. Corpurile au fost traduse de mână, rând cu rând;
  comportamentul lor este verificat de teste (vezi mai jos ce acoperă și ce nu);
- nu este un parser C++: recunoaște formele de declarații pe care le folosește SDK-ul.

### Teste

`npm test` rulează și cele 117 teste ale traducerii, din 19 fișiere (`tests/sdk1to1-*.test.cjs`):

| Fișier | Ce acoperă |
| --- | --- |
| `sdk1to1-runtime` | motorul de layout, pointeri, valori, întregi, `printf`, copierea implicită a unei structuri |
| `sdk1to1-core` | `CName`, `CString`, hashing, versiuni, relocare, utilitare |
| `sdk1to1-containers` | `DynArray`, `SortedArray`, `StaticArray`, `HashMap`, `Map`, `Span` |
| `sdk1to1-memory` | alocatori, pool-uri, `Vault`, `SharedPtr`, `UniquePtr`, `Handle`, callback-uri |
| `sdk1to1-bytes` | bufferele și vederile peste octeți |
| `sdk1to1-rtti`, `sdk1to1-tweakdb`, `sdk1to1-tweakdb-records` | tipurile RTTI și TweakDB (înregistrări, interogări, valori plate), cu obiecte construite local |
| `sdk1to1-scripting` | `ISerializable`, `IScriptable`, `rtti::IType`, `CRTTISystem`, stiva de script, funcțiile, `ExecuteFunction`, `Meta` |
| `sdk1to1-resources` | `Handle` / `WeakHandle`, bufferele de date, `ResourceLoader`, referințele la resurse |
| `sdk1to1-jobs` | `JobQueue`, `JobHandle` și închiderile, cu un dispecer JS |
| `sdk1to1-engine` | antetele care doar trimit apeluri către joc: `Package`, `SystemUpdate`, `GpuApi`, `Rendering`, pool-uri |
| `sdk1to1-math` | `Vector3`, `Vector4`, `Quaternion`, `Box`, față de un calcul independent în simplă precizie |
| `sdk1to1-natives`, `sdk1to1-natives-more` | nativele scrise de mână și cele generate; fiecare clasă scrisă de mână se construiește |
| `sdk1to1-reflection` | `Dump/Reflection` (generatorul de antete al SDK-ului), comparat cu textul a patru antete reale |
| `sdk1to1-umbrella` | `RED4ext.js`, `Natives.js`, invarianții fiecărui modul, erorile de motor |
| `sdk1to1-bundle` | pachetul într-un singur fișier și încărcătorul lui |
| `sdk1to1-rest` | membrii pe care nu îi apela niciun alt test (găsiți cu acoperirea pe funcții): operatori, iteratori, copieri, mutări, ramuri rare |

Valorile așteptate vin din definițiile C++ (constante, formule, ordinea operațiilor), nu din ce produce traducerea.

**Codul care apelează motorul.** Unde o funcție din SDK doar trimite apelul către joc, testul înregistrează o
funcție de înregistrare în spatele hash-ului de adresă și verifică două lucruri: fără ea, apelul aruncă
`RelocationError` cu numele hash-ului; cu ea, apelul ajunge cu argumentele din C++, în aceeași ordine, iar
rezultatul este cel întors. Asta dovedește că traducerea apelează ce trebuie, cu ce trebuie. Nu dovedește nimic
despre ce face jocul la acea adresă.

**Acoperire.** Măsurată cu `node --test --experimental-test-coverage --test-coverage-include="sdk/**"
tests/sdk1to1-*.test.cjs`, pe tot ce este în `sdk/`: 99,6 % din linii, 94 % din ramuri, 2 573 din 2 575 de funcții
apelate cel puțin o dată. Ce rămâne neatins:

- două funcții din `Scripting/Natives/Generated/index.js`: încărcarea la cerere a lui `ISerializable` și
  `IScriptable`, la care se ajunge doar când modulele lor lipsesc dintr-un pachet;
- ramuri din `Dump/Reflection` pentru enumerări pe 2 și 8 octeți, câmpuri de biți pe 1, 2 și 8 octeți și câteva
  forme rare de nume (ramurile care rulează, enumerări pe 1 și 4 octeți și câmpuri de biți pe 4, au aceeași formă);
- ramuri care pe un singur fir nu pot fi atinse (reluarea din `RefCnt::IncRefIfNotZero`, eșecul ștergerii din
  `TweakDB::RemoveRecord` după ce înregistrarea a fost găsită) și `SortedArray::CopyFrom`, care în C++ nu compilează;
- ramuri de eroare din `sdk/runtime` (`layout`, `printf`, `namespace`).

Acoperirea spune că un rând a rulat într-un test, nu că rezultatul lui a fost comparat cu C++ în fiecare caz.

Un test compară traducerea cu un checkout al SDK-ului și rulează doar când este dată calea:

```powershell
$env:RED4EXT_SDK = "C:/cale/RED4ext.SDK"; node --test tests/sdk1to1-umbrella.test.cjs
```

### La o versiune nouă a SDK-ului

```powershell
node tools/sdk1to1/gen-natives.cjs "C:/cale/RED4ext.SDK"
```

```powershell
node tools/sdk1to1/gen-headers.cjs "C:/cale/RED4ext.SDK" --out sdk/RED4ext
```

```powershell
node tools/sdk1to1/gen-pools.cjs "C:/cale/RED4ext.SDK"
```

```powershell
node tools/sdk1to1/check.cjs "C:/cale/RED4ext.SDK" --list
```

Primele trei regenerează tabelele nativelor, lista de includeri și listele de pool-uri și alocatori. Ultima arată
ce declarații din antetele scrise de mână lipsesc sau s-au schimbat; acelea se traduc de mână
(`tools/sdk1to1/scaffold.cjs <SDK> <antet>` scrie scheletul unui antet nou, cu fiecare corp marcat `TODO(1to1)`).

## Limite

- Nimic din traducere nu atinge jocul: nu citește și nu scrie memoria procesului, nu apelează funcții ale motorului
  și nu înregistrează tipuri în RTTI-ul jocului. Tot ce depinde de motor aruncă, cu excepția celor 20 de
  înlocuitori locali enumerați mai sus.
- Traducerea nu este legată de API-ul CyberMP (`mp.*`, nativele jocului) și nici de API-ul de plugin din `src/`.
- Un sistem RTTI local, care să răspundă în locul lui `CRTTISystem::Get()`, nu există.
- Includerile antetelor generate nu sunt urmate când un antet generat este inclus direct.
- Nu există declarații TypeScript pentru traducere.
- Pachetul într-un singur fișier nu a fost încărcat într-un CyberMP real.
- Testele rulează în Node. Nicio funcție tradusă nu a fost comparată cu rezultatul aceleiași funcții compilate din
  C++: valorile așteptate sunt deduse din citirea sursei.
