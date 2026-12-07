# cpp2js: conversie RED4ext C++ → module JS RED4ext-MP

`tools/cpp2js` citește sursele C++ ale unui plugin RED4ext (`.cpp`, `.hpp`, `.h`, `.cc`, `.inl`) și scrie un modul
de plugin RED4ext-MP (`plugins/<id>/client.js`) care folosește doar API-ul versiunii din acest depozit (acum 0.3.1). Conversia este
text-la-text: sursele nu sunt compilate, încărcate sau executate, iar fișierele originale rămân neschimbate.

Convertorul nu promite o portare automată completă. Promite altceva: nimic nu reușește în tăcere. Fiecare construcție
pe care nu o traduce sigur devine un apel `__cpp2js.untranslated("Fișier.cpp:42", motiv, cod, sugestie)`, care aruncă o
eroare descriptivă exact când execuția ajunge acolo, și apare în raport cu fișier, linie, motiv și API-ul RED4ext-MP
sugerat. Modulele generate rămân dezactivate (`enabled:false`) în `plugins.fragment.json`.

## Utilizare

```powershell
node tools/migrate.cjs "C:/Mods/SursaPlugin" ombra_lantern "C:/Mods/ombra-lantern-port"
node tools/migrate.cjs --scaffold-only "C:/Mods/SursaPlugin" ombra_lantern "C:/Mods/ombra-lantern-scaffold"
node tools/migrate.cjs --target 0.2.0 "C:/Mods/SursaPlugin" ombra_lantern "C:/Mods/ombra-lantern-fara-randuri-noi"
```

- Fără opțiuni: conversie (implicit). `server.js` rămâne scheletul vechi, care refuză încărcarea.
- `--scaffold-only`: comportamentul vechi, doar schelete dezactivate.
- `--target <versiune>`: versiunea de RED4ext-MP pentru care se aleg rândurile din tabelul de mapare. Implicit este
  versiunea acestui depozit; rândurile marcate cu o versiune mai nouă decât ținta sunt ignorate (vezi mai jos). Cu o
  țintă mai veche modulul cere tot runtime-ul acestui depozit, pentru că funcțiile ajutătoare inserate sunt ale lui.

Din cod: `require('./tools/cpp2js/index.cjs').convert({'Main.cpp': '...'}, {id: 'ombra_lantern'})` întoarce
`{modules: {client}, report, markdown, stubs}`.

## Ce se generează

| Fișier | Conținut |
|---|---|
| `plugins/<id>/client.js` | modulul convertit: o singură expresie JS (aceeași formă ca `plugins/demo/*.js`) |
| `plugins/<id>/server.js` | scheletul vechi; codul RED4ext rulează în joc, deci partea de server rămâne manuală |
| `plugins.fragment.json` | ambele module, `enabled:false` |
| `migration-report.json` | cheile vechi (`blockers`, `sourceScripts`, `assetCandidates`, `issues`, `files`) plus `conversion` |
| `migration-report.md` | același raport, pentru citit: rezumat, funcții, locuri netraduse, avertismente |
| `redscript-stubs/<id>.reds` | doar dacă pluginul înregistrează funcții native pe clase ale motorului |

`conversion` conține: `summary`, `requiresCapabilities`, `functions` (fiecare cu `status`: `translated`, `partial` sau
`untranslated`), `untranslated`, `warnings`, `adapted`, `dropped`, `rowsUsed`, `scripts`, `redscriptStubs`,
`preprocessor`, `includes`, `parseErrors`, `skippedSources`.

Fiecare funcție are și `statements` (numărul total de instrucțiuni) și `untranslatedStatements` (instrucțiunile în care s-a
înregistrat cel puțin un loc netradus: inițializarea, condiția unui `if`/`while`/`for` sau orice subexpresie; o
instrucțiune imbricată se numără separat). `summary` conține totalurile, iar tabelul de funcții din Markdown le afișează
ca „netraduse / total”. Numele funcțiilor sunt `Clasă::metodă`, cu `#linie` pentru supraîncărcări.

- `translated`: totul a fost mapat pe rânduri directe sau adaptate fără restrângeri.
- `partial`: funcția conține cel puțin un loc netradus sau o adaptare cu semantică restrânsă (avertisment).
- `untranslated`: funcția nu a putut fi tradusă (de exemplu template, `__try`, sau toate instrucțiunile netraduse).

## Arhitectură

| Modul | Rol |
|---|---|
| `lexer.cjs` | tokenizator C++ scris de mână: comentarii, șiruri `L""`, `u8""`, `R"x(...)x"`, directive de preprocesor |
| `preprocess.cjs` | `#define` (obiect și funcție, `#`, `##`) extinse limitat; `#include` doar înregistrat; `#if` evaluat în trei stări |
| `parser.cjs` | parser recursiv tolerant: namespace-uri, struct/class, enum, funcții, instrucțiuni, expresii, lambda, inițializări desemnate; regiunile neînțelese devin noduri `Opaque` |
| `mappings.cjs` | tabelul unic de mapare C++ → RED4ext-MP (date, nu cod) |
| `translate.cjs` | AST → JS: tipuri semantice, declarații, control flow, cazuri speciale RED4ext, rândurile din tabel |
| `runtime.cjs` | sursa ajutoarelor `__cpp2js` incluse în modul (doar cele folosite) |
| `emit.cjs` | punctele de intrare (`Query`, `Supports`, `Main`, `Load`/`PostLoad`/`Unload`, `DllMain`) și textul modulului |
| `report.cjs` | raportul JSON și Markdown, plus stub-urile redscript |

`#include` nu este urmat niciodată pe disc: convertorul parcurge doar fișierele găsite sub directorul sursă (fără
symlink-uri), câte o dată fiecare. Un `#include "Helpers.cpp"` nu dublează codul.

## Reguli de siguranță

- Nimic din intrare nu se execută: nu există `eval`, compilare sau rulare a codului C++.
- Limite: 512 fișiere sursă, 2 MiB per fișier, 16 MiB în total, 1 000 000 de tokeni per fișier, adâncime de
  expandare a macro-urilor 32 și cel mult 200 000 de expandări, imbricare a parserului 160 (depășirea abandonează doar
  instrucțiunea curentă), imbricare în traducere 300. Expandările macro-urilor dintr-un fișier pot produce în total cel
  mult de 4 ori numărul de tokeni ai fișierului (minimum 200 000, maximum 1 000 000): fiecare expandare este socotită
  cu tokenii pe care îi produce, iar un macro mare folosit de multe ori devine o eroare de analiză raportată, nu o
  epuizare a memoriei.
- Expresiile regulate sunt ancorate și liniare; tokenizatorul avansează caracter cu caracter. Un nume de macro mai lung
  de 256 de caractere nu este comparat cu niciun model (este considerat nedefinit).
- Un comentariu `/*` neînchis este o eroare de analiză (fișierul este raportat), nu înghite restul fișierului.
- Identificatorii non-ASCII sunt acceptați doar dacă literele lor sunt `ID_Start`/`ID_Continue` în Unicode (aceleași pe
  care le acceptă și JS); U+2028, U+2029, spațiile (U+00A0, U+3000) și U+FEFF sunt caractere neașteptate. Numele de
  membri și de enumeratori ajung în JS doar prin `localName` (ASCII) sau ca chei între ghilimele.
- Symlink-urile, fișierele care se rezolvă în afara directorului sursă și fișierele peste 2 MiB nu sunt citite: apar în
  `skippedSources` și în `blockers` (`status: "skipped-source"`), în `migration-report.md` („Surse necitite”),
  `conversion.summary.complete` este `false`, iar `Main(Load)` aruncă eroarea „untranslated”.
- Directoarele de dependențe copiate în sursă (`deps`, `third_party`, `vendor`, `external`, `extern`, `submodules`
  etc.) nu sunt convertite: apar în `skippedSources` cu `vendored: true` (bibliotecile cunoscute, precum spdlog sau fmt,
  sunt mapate prin tabel). Un arbore care depășește totuși limitele (512 surse, 10 000 de intrări, 16 MiB) nu oprește
  comanda: `client.js` rămâne scheletul vechi, iar raportul spune de ce (`status: "conversion-skipped"`).
- Ieșirea merge doar într-un director nou; un director existent este refuzat. Conversia se face înainte de crearea
  directorului, deci o eroare a convertorului nu lasă ieșire parțială.
- Modulul generat este verificat cu `vm.Script` (aceeași formă ca în `tools/build.cjs`) și este parsabil și în strict
  mode. Textul din sursă (șiruri) ajunge în cod doar prin `JSON.stringify`; orice text din intrare scris într-un
  comentariu (nume de fișiere, cod original) trece prin `commentSafe`, care înlocuiește terminatorii de linie (inclusiv
  U+2028/U+2029) cu spații și `*/` cu `* /`. La final, fiecare U+2028/U+2029 rămas în modul este scris ca secvență de
  escape: într-un șir valoarea nu se schimbă, iar în afara lui nu mai poate termina o linie.
- Raportul listează cel mult 20 000 de locuri și 5 000 de note ale preprocesorului. Ce depășește este numărat în
  `summary.untranslatedSites`/`summary.warnings` și în `summary.sitesNotListed`, apare ca intrare în `issues` (și în
  `migration-report.md`), iar `summary.complete` devine `false`; fiecare loc netradus nelistat aruncă în continuare în modul.
- Stub-urile redscript sugerate se scriu doar când numele clasei, al metodei și al parametrilor sunt identificatori
  simpli (`[A-Za-z_][A-Za-z0-9_]*`) și tipurile sunt nume de tip simple; altfel nu se scrie niciun stub, iar locul
  primește un avertisment.

## Ce se traduce

Punctele de intrare:

- `Query(PluginInfo*)` cu atribuiri constante se pliază într-un obiect: `id` (`<id>_client`), `side`, `name`, `author`,
  `version` (din `RED4EXT_V1_SEMVER`/`_EX`, inclusiv `constexpr` și `#define`), `runtime` (`"independent"` sau FileVer
  din tabelul `Runtime.hpp`), `sdk`, `minRuntimeVersion` și `requiresCapabilities`, calculat din rândurile folosite.
  Un `Query` cu control flow devine forma cu draft.
- `Supports()` devine o constantă (`RED4EXT_API_VERSION_1` → 1, `_1_COMPAT_0` → 0).
- `Main(handle, reason, sdk)` păstrează corpul; `EMainReason::Load`/`Unload` devin 0/1. `DllMain` rulează înainte de
  `Main(Load)` și după `Main(Unload)`; `Load`/`PostLoad`/`Unload` (RED4ext 0.x) sunt legate în `Main` și marcate
  `partial`. Inițializările globale care au nevoie de `sdk` sunt mutate la începutul lui `Main(Load)`.

API RED4ext (selecție; lista completă este în `mappings.cjs`):

| C++ | JS |
|---|---|
| `sdk->logger->Info/InfoF/InfoW/InfoWF` | `sdk.logger.*` (`%p` → `"[ptr]"`, `%n`/pozițional → netradus) |
| `GameState {OnEnter, OnUpdate, OnExit}` + `gameStates->Add` | `sdk.gameStates.Add(handle, tip, {...})` (membrii `nullptr` sunt omiși) |
| `scripts->Add(handle, L"x.reds")` | `sdk.scripts.Add(handle, "assets/<id>/x.redscripts")` |
| `CRTTISystem::Get()`, callback-uri de înregistrare, `RTTIRegistrator::Add` | `sdk.rttiSystem.*` (registru local) |
| `TTypedClass<T>`, `RegisterType`, `CClassFunction::Create`, `AddParam`, `SetReturnType`, `flags` | fațadă `__cpp2js` peste `sdk.rttiSystem` |
| funcții native `(aContext, aFrame, aOut, a4)` cu `GetParameter` | `impl` care primește argumentele; `*aOut = v` devine valoarea întoarsă |
| `CClassFunction::Create(GetClass("PlayerPuppet"), ...)` | `sdk.natives.RegisterClassFunction` + stub redscript sugerat |
| `ExecuteGlobalFunction("Nume;Sig", &out, gi, ...)` | `out = sdk.natives.ExecuteGlobalFunction("Nume", ...)` |
| `ExecuteFunction(handle, "M"/GetFunction, &out, ...)` | `out = sdk.natives.ExecuteFunction(handle, "M", ...)` |
| `ExecuteFunction("ScriptGameInstance", "GetX", ...)` | `sdk.natives.ScriptGameInstance.GetSystem("X")` |
| `hooking->Attach` pe `GetClass("C")->GetFunction("M")` literal | hook numit de tip override (`sdk.hooking.Attach`), marcat `partial` |
| `ToVariant<T>` / `FromVariant<T>` / `Variant` | `sdk.natives.Variant.Local` / `Extract` |
| `CName`, `TweakDBID`, `ResourcePath`, `FNV1a64`, `CRC32` | `sdk.hashing.*`; `TweakDBID("Items.X")` devine calea înregistrării |
| `TweakDB::Get()->GetFlatValue/GetRecord/CreateRecord/UpdateRecord` | `sdk.natives.TweakDB.*` cu căi de înregistrare |
| `std::string`, `std::vector`, `std::map`/`std::unordered_map`, `std::set`, `std::optional`, `std::atomic` | șir JS, `Array`, `Map`, `Set`, `undefined`, variabilă simplă |
| `rtti->GetType(CName(s.c_str()))`, `GetClass(n)` | numele tipului (`s`); o valoare `CName` trece prin `sdk.hashing.namePool.Get` |
| `std::mutex`, `std::lock_guard` | eliminate (codul pluginului rulează pe un singur fir JS) |
| `std::cout <<`, `printf`, `spdlog::info` | `sdk.logger.*` |

Limbajul: clase și structuri (câmpuri, metode, constructori, membri statici, moștenire simplă), enum-uri, lambda-uri
(capturile prin valoare sunt copiate ca în C++), `switch`, `for` pe interval, referințe `T&` și pointeri de ieșire
(prin obiecte `{value}`, inclusiv `std::atomic<T>&`), împărțire întreagă (`Math.trunc`), deplasări pe 64 de biți exacte până
la 2^53, clauze `catch` tipizate (câte o ramură pe tip, în ordine; vezi mai jos), destructori (metoda `__destroy()`, vezi mai jos), câmpuri pe biți, `operator==` implicit
(`= default`, comparație câmp cu câmp), `std::shared_ptr`/`std::unique_ptr` peste clase ale pluginului (referință
simplă; `get()`, `reset()`) și alias-uri `using E = NS::Enum;` în etichetele `case`.

Semantica valorilor, ca în C++:

- Structurile, containerele (`std::vector`, `std::map`, `std::set`, perechi) și `FileVer`/`SemVer` se copiază la
  inițializarea sau atribuirea dintr-o valoare existentă, la transmiterea prin valoare, la `push_back`/`insert`, la
  capturile prin valoare și la întoarcerea unui membru (`__cpp2js.clone`, adânc pentru elemente). Parametrii `const&` nu
  se copiază.
- `std::move(x)` într-un context de construcție (inițializare, atribuire, parametru prin valoare, `push_back`,
  `new T(std::move(x))`, inițializarea unui membru) mută ca în C++: un container sau o structură trece prin
  `__cpp2js.moveFrom(x)` (obiectul nou preia conținutul, iar `x` rămâne gol pe loc: vectori, map-uri, set-uri și câmpurile
  de tip șir), iar un șir, un smart pointer, un `Handle` sau un `std::optional` prin `__cpp2js.take(x, x = "" | null |
  undefined)`. Astfel, `new std::vector<T>(std::move(g))` (abandonarea intenționată la oprire) nu mai este eliminat ca
  instrucțiune fără efect. Legarea unei referințe (`T&&`, `const T&`) nu mută nimic, `std::move` pe un obiect `const`
  copiază, iar întoarcerea unei variabile locale mutate nu are nevoie de transfer. Pentru alte tipuri, starea de după
  mutare nu este modelată, iar locul este netradus (nu un avertisment).
  `std::vector<T> v(n)` creează `n` elemente, `v(alt)` copiază, `v(a.begin(), a.end())` copiază intervalul.
- Un `char` este un număr (unitate de cod UTF-16): `s[i]` și `*p` devin `s.charCodeAt(i)`, iar într-un context de șir
  (`r += c`, `push_back`, `std::cout << c`) caracterul devine `String.fromCharCode(c)`. La fel orice valoare întreagă
  adăugată la un `std::string` ca un caracter (`push_back('0' + d)`, `out += std::tolower(c)`, `s + ('0' + d)`,
  `s = 66`): o constantă este convertită la `char` (8 biți, `s += 65` adaugă `"A"`), iar o valoare calculată își
  păstrează unitatea de cod UTF-16; nu se adaugă niciodată cifrele numărului. Aritmetica pe `char*` (inclusiv
  `p += n`), scrierea unui caracter într-un șir și `for (auto& c : s)` cu scriere rămân netraduse.
- `append` are toate formele uzuale: `append(s)`, `append(s, pos, n)` (`substr`), `append(p, n)` (primele `n`
  caractere), `append(n, c)` (`c` repetat). `compare(s)` și `compare(pos, len, s)` întorc -1/0/1; celelalte forme sunt
  netraduse, nu trunchiate.
- Un literal cu mai multe caractere (`'AB'`, `'RIFF'`) este un `int` împachetat ca în MSVC (`'AB'` = 0x4142); cu
  prefix, cu mai mult de 4 caractere sau cu caractere peste 8 biți este netradus.
- Fiecare stocare într-un întreg pe 8/16/32 de biți (inițializare, atribuire, câmp, element de tablou, argument, valoare
  întoarsă, `++`/`--`) convertește ca în C++: valorile reale se trunchiază, constantele se pliază la valoarea rezultată,
  iar `a - 1` pe `uint32_t` rămâne fără semn și în comparații.
- Înmulțirea a doi întregi pe cel mult 32 de biți folosește `Math.imul` (urmat de `>>> 0` pentru rezultatul fără semn) în
  orice context: `return`, inițializare, argument, operand al unei comparații. Produsul real ar depăși 2^53 și și-ar pierde
  biții de jos (constantele de hash și PRNG). `*` simplu rămâne doar pentru un produs cu semn cu un literal mic
  (|k| < 2^21). Un literal fără sufix are tipul din C++ (MSVC): `0x85EBCA6B` este `unsigned int`, iar `2246822507` este
  `long long`. Un rezultat deja adus la 32 de biți nu mai primește încă un `>>> 0`.
- Pe întregi de 64 de biți, `|`, `&`, `^`, `~` (și `|=`, `&=`, `^=`) trec prin `__cpp2js.bit64` (exact, prin BigInt), iar
  `+`, `-`, `*` (și `+=`, `-=`, `*=`) cu semn prin `__cpp2js.i64(v, "fișier:linie")`. Un rezultat care iese din
  ±2^53 aruncă o eroare descriptivă, în loc de o valoare trunchiată sau aproximativă. Combinarea `(uint64_t)hi << 32 | lo`
  dă valoarea corectă. Un literal peste 2^53 devine BigInt, iar amestecul lui cu un `Number` în aritmetică este netradus,
  nu un `TypeError`. `SIZE_MAX`/`UINT64_MAX` sunt BigInt-ul 2^64 - 1; comparațiile cu ele funcționează, iar `(int)x`
  pe o astfel de valoare ia biții de jos exact. `<<`, `>>`, `<<=`, `>>=` pe 64 de biți păstrează semnul operandului
  (`int64_t` -1 << 1 este -2) și aruncă o eroare descriptivă când rezultatul iese din ±2^53. `+`, `-`, `*` între două
  valori BigInt fac wrap-around exact modulo 2^64 (`__cpp2js.u64`/`i64` primesc și BigInt). `~` pe `uint8_t`/`uint16_t`
  dă un `int` negativ (promovarea la `int`), iar pe `unsigned int` rămâne fără semn.
- Constantele se pliază cu regulile de tip din C++: un literal are tipul lui (`1ull` pe 64 de biți), operațiile urmează
  promovarea și conversiile uzuale, iar rezultatul face wrap-around la lățimea tipului (BigInt intern). Un enum cu tip de
  bază (`enum class Flag : uint64_t { A = 1ull << 33 }`) primește valorile în acel tip (A este 8589934592, nu 2); un
  enumerator peste 2^53 devine BigInt, cu avertisment. `/` între valori reale este împărțire exactă (`1.0f / 3` nu mai
  este 0).
- `b += 1`, `b &= x` pe un `bool` stochează rezultatul convertit înapoi la `bool`.
- `std::to_string` pe `float`/`double` folosește 6 zecimale; compararea a două `const char*` primește un avertisment.
- `fmt::format`/`std::format`/`spdlog` și `std::cout <<` formatează valorile reale ca în C++: convertorul marchează
  argumentele `float`, `double` și `char` (`__cpp2js.fmtF32`/`fmtF64`/`fmtChar`), pentru că un număr JS nu își știe
  tipul C++. `{}` dă cea mai scurtă formă care se citește înapoi la aceeași valoare (`0.1f` → `0.1`), cu exponent când
  exponentul zecimal este sub -4 sau cel puțin 16 (`1e+20`, `1e-07`; regula {fmt}); `{:g}` și o precizie fără tip
  (`{:.2}`) folosesc formatul general (`1.23457e+06`, `3.1`); exponentul are cel puțin două cifre (`1.000000e+00`); un
  `char` se afișează ca un caracter. `std::cout` folosește `%g` cu precizia 6. Un câmp imbricat (`{:>{}}`, lățime sau
  precizie dinamică) este netradus.
- `for (auto p : v)` (fără referință) copiază elementul când acesta este o structură sau un container (aceeași regulă
  `__cpp2js.clone` ca la `auto p = v[0]`), deci scrierile în `p` nu ajung în container; `for (auto& p : v)` scrie în
  element. `for (auto& [k, v] : m)` cu scriere în `v` devine `m.set(k, ...)`; o scriere prin altă legătură
  structurată prin referință este netradusă.
- `std::map`/`std::set` se parcurg în ordinea crescătoare a cheii (`__cpp2js.sortedEntries` / `sortedValues`):
  numerele numeric, șirurile după unitatea de cod UTF-16 (diferă de ordinea octeților UTF-8 din C++ doar pentru
  caracterele din afara BMP față de U+E000–U+FFFF), `CName` ca valoare fără semn pe 64 de biți. Cu alte tipuri de cheie
  parcurgerea este netradusă. `std::unordered_map`/`unordered_set`/`HashMap` păstrează parcurgerea `Map`/`Set`.
- O referință `T& r = v[i]` (și `auto& f = v.front()`, `v.back()`, `v.at(i)`) se leagă o singură dată: indicele și
  baza calculată sunt reținute în temporare (`const __tN = i;`), iar `r` devine `v[__tN]`, pentru citire și scriere.
  `int& c = m[k]` inserează o dată (`__cpp2js.mapIndex`), apoi citește cu `m.get(k)` și scrie cu `m.set(k, ...)`. O
  referință legată de o expresie condițională și orice atribuire al cărei membru stâng ar fi un apel sunt netraduse.
  Aceeași regulă se aplică argumentelor `T&` ale funcțiilor din plugin: `Out(a[i++])` crește `i` o singură dată, iar
  `Out(m[1])` inserează o dată și scrie cu `m.set(1, v)`. O formă care nu poate fi evaluată o singură dată și are efecte
  secundare este netradusă.
- O lambda fără `-> T` întoarce prin valoare: un membru, o captură sau o variabilă externă de tip structură/container
  este copiat la `return` (variabilele locale ale lambdei nu). Tipul valorii întoarse este reținut pentru apelurile ei.
- `std::string::npos` este -1 în JS; ca lungime (`substr`) sau poziție (`find`, `rfind`) înseamnă „până la capăt”
  (`__cpp2js.npos(n)`, sau argumentul omis când este chiar `npos`). `find` cu număr de caractere este netradus. Într-o
  comparație `<`, `<=`, `>`, `>=`, un rezultat `find()`/`rfind()` sau o variabilă `size_t`/`uint64_t` este comparată ca
  valoare fără semn (`__cpp2js.toU64(p)`), deci `p < s.size()` este fals și `p > 3` adevărat când `p` este `npos`.
- Comparațiile, împărțirea și restul între un operand cu semn și unul fără semn (de rang `int` sau mai mare) aplică
  conversiile uzuale: `a >>> 0` pe 32 de biți, `__cpp2js.toU64(a)` pe 64 de biți (`-1 < 1u` este fals, `-4 / 2u` este
  2147483646, `-1 % 10u` este 5). Rezultatul lui `size()`/`length()` (vector,
  șir, map, set, `std::size`) este `size_t`, deci `k < v.size()` cu `int k = -1` este fals, ca în C++. Un contor
  `for (int i = 0; ...; ++i)` care doar crește și nu este transmis prin referință rămâne `i < v.length`, fără conversie.
- Pe `size_t`/`uint64_t`/`unsigned long long` (inclusiv `v.size() - 1`, `a.size() - b.size()` și rezultatele lor puse
  într-o variabilă `size_t` sau `auto`), `-`, `--`, `-=`, `*=` și minusul unar trec prin `__cpp2js.u64(v, "fișier:linie")`,
  care aruncă o eroare descriptivă când rezultatul iese din [0, 2^53) (în C++ ar face wrap-around modulo 2^64); funcția
  primește un avertisment `lang.int64` și este `partial`. Sumele și produsele de dimensiuni nu sunt verificate (rămân
  mult sub 2^53).
- `float` (32 de biți): fiecare stocare într-un `float` (variabilă, câmp, element, argument, valoare întoarsă, `+=`) trece
  prin `Math.fround`, iar un literal `0.1f` devine `Math.fround(0.1)`, deci `f == 0.1` este fals și `16777216.0f + 1.0f`
  rămâne 16777216, ca în C++. Adaptare rămasă (`lang.float`): o expresie intermediară `float` nestocată se calculează
  în dublă precizie (C++ o calculează în `float`).
- `for (auto& x : v)` al cărui corp scrie variabila însăși (atribuire, `++`, `h.Reset()`, `s.clear()`, `s.append(...)`,
  `o.reset()`, `p.reset()`, `std::move(x)`, `&x` sau un argument `T&` al unei funcții din plugin) devine o buclă cu
  indice în care fiecare folosire a lui `x` este `__a[__i]`, indiferent de tipul elementului (valoare, pointer, smart
  pointer, structură). O variabilă de buclă scrisă nu este niciodată `const` în JS. Dacă scrierea nu poate ajunge la
  element (alt tip de interval decât un tablou), bucla este netradusă.
- `catch (const std::out_of_range&)` și celelalte tipuri standard testează tipul erorii (`__cpp2js.isA(e, "out_of_range")`,
  cu ierarhia `std::exception` → `logic_error`/`runtime_error` → ...). `throw std::runtime_error(m)` aruncă o eroare
  etichetată (`__cpp2js.stdError`), la fel ca ajutoarele: `at()` și `substr(pos > size())` aruncă `out_of_range`,
  `std::stoi` aruncă `invalid_argument` fără cifre și `out_of_range` în afara lui `int` (`stol` pe 32 de biți, ca pe
  Windows, `stoll`/`stoul`/`stoull` pe lățimea lor). `catch (const std::exception&)` prinde orice tip standard și
  orice `Error`, iar `catch (...)` prinde tot. Niciun handler nu prinde însă o eroare `__cpp2js.untranslated`, o eroare
  de interval a ajutoarelor `cpp2js` sau un `TypeError`/`ReferenceError`/`SyntaxError` (erori de traducere):
  `__cpp2js.isBug(e)` le aruncă mai departe. Un tip de `catch` fără test JS este netradus.
- În constructorul și destructorul unei clase, un apel neclasificat sau prin `this->` al unei metode suprascrise de o
  clasă derivată din plugin rulează versiunea clasei curente (`Baza.prototype.Kind.call(this)`), ca în C++ (partea
  derivată nu există încă sau nu mai există).
- `CName == "text"` (sau un `std::string`) compară hash-uri: partea de șir trece prin `sdk.hashing.CName.Hash`.
- `Base::m()` într-o metodă a unei clase derivate devine `Base.prototype.m.call(this, ...)` (fără dispatch virtual, ca în
  C++); doar membrii statici rămân `Base.m()`. La fel `obj.Base::m()`, `p->Base::m()` și `this->Base::m()`
  (`Base.prototype.m.call(obj, ...)`); cu o clasă necunoscută apelul este netradus. Funcțiile membre `static` rămân
  statice și când sunt definite în afara clasei.
- Destructori: un destructor cu efect observabil (orice altceva decât scrieri în câmpurile proprii) devine metoda
  `__destroy()`. Un obiect local al unei astfel de clase este distrus la sfârșitul blocului, ca în C++: instrucțiunile de
  după declarație rulează în `try { ... } finally { obj.__destroy(); }` (și la `return`, `break`, excepții; valoarea
  întoarsă se calculează înainte). `delete p` cheamă `p?.__destroy()` când ierarhia lui `p` are un singur astfel de
  destructor. Un obiect local întors sau mutat, declarat direct într-un `switch` sau în inițializarea unui `for`, o
  clasă cu mai mulți destructori în lanț și `delete[]` sunt netraduse.
- Câmpurile pe biți (`uint8_t lo : 4`) sunt întregi de lățimea lor: fiecare stocare face mască (fără semn) sau extensie
  de semn, ca la stocările pe 8/16/32 de biți. O lățime peste 32 de biți (sau neconstantă) face netradus orice acces.
- `switch (s) case 1: x = 5;` (corp fără acolade) păstrează eticheta pe instrucțiune. O variabilă declarată fără
  inițializare sub o etichetă și folosită sub o etichetă ulterioară este declarată înaintea lui `switch`, într-un bloc.
- `emplace_back(a, b)` construiește elementul ca `T x(a, b)`: o pereche devine `[a, b]`, `std::string(3, 'x')` devine
  `"xxx"`, o clasă a pluginului `new T(a, b)`; cu tip de element necunoscut și mai multe argumente apelul este netradus.
  Într-un vector de pointeri sau smart pointeri, un singur argument este chiar pointerul și se adaugă neschimbat
  (`v.emplace_back(new Derivat(2))` păstrează obiectul polimorf); mai multe argumente construiesc obiectul ca
  `make_shared` (doar pentru smart pointeri).
  `std::min({...})`/`std::max({...})` devin `Math.min(a, b, c)`; cu comparator sunt netraduse.
- Algoritmii din `<algorithm>` pe iteratorii unui `std::string` lucrează pe codurile caracterelor
  (`__cpp2js.codeUnits(s)`); `std::sort`/`std::fill` pe un șir sunt netraduse (șirurile JS sunt imuabile).
- `sizeof(a) / sizeof(a[0])`, `sizeof(a) / sizeof(*a)` și `std::size(a)` devin `a.length`; `T a[N] = {x}` are N elemente.
  `std::array<T, N>` (și `StaticArray<T, N>`) are, la fel, N elemente inițializate cu valoarea implicită
  (`Array.from({length: N}, ...)`), o listă `{1}` este completată până la N, `size()` întoarce N, iar `fill(v)` devine
  `a.fill(v)` (cu o copie pe element pentru structuri). Dacă N nu este o constantă pe care convertorul o poate evalua,
  declarația este netradusă.
- Lungimea unui `std::string` (`size()`, `length()`) este în unități de cod UTF-16, la fel ca indicii `s[i]` și
  `substr`; C++ numără octeți UTF-8. Diferența apare doar pentru text non-ASCII, așa că, dacă sursele pluginului conțin
  literali non-ASCII, fiecare `size()`/`length()` primește avertismentul `lang.utf16`. `CString::Length()` numără
  octeți UTF-8 (`__cpp2js.utf8Length`), ca în C++.
- `if (!cls)` după `rtti->GetClass("Clasă")` primește un avertisment: fațada clasei motorului nu este niciodată `null`
  (numele nu este verificat), deci ramura nu rulează.
- `DllMain`/`Load` (0.x) care întorc `FALSE`/`false` opresc încărcarea (`if (!DllMain(...)) return false;`).

## Ce rămâne netradus (intenționat)

Hook-uri pe adrese (`UniversalRelocBase::Resolve`, `hooking->Attach` pe adresă) și apelurile prin trampolină,
`reinterpret_cast`, aritmetica de pointeri, `__try/__except`, Win32 (`GetModuleHandle`, `VirtualProtect`, `MessageBox`,
fire de execuție), fișiere (`std::filesystem`, `fopen`), biblioteci terțe (Poco, nlohmann::json, yaml-cpp, RedLib),
încărcarea resurselor, layout-ul claselor motorului, accesul la proprietăți ale obiectelor motorului, enumerarea RTTI
a motorului, template-urile, supraîncărcarea operatorilor, accesul la membrii uniunilor și apelurile statice pe clase
(`ExecuteFunction("Clasă", ...)`). Pentru fiecare, raportul dă un API RED4ext-MP sugerat, acolo unde există unul.

Nicio intrare netradusă din raport nu rămâne fără efect: fiecare `fișier:linie` din lista `untranslated` apare în modul
într-un apel care aruncă eroarea descriptivă. În particular:

- o variabilă globală de tip nesuportat (`std::filesystem::path`, `std::ofstream`, `std::stringstream`) sau o variabilă
  (globală ori locală) cu inițializarea netradusă aruncă la orice folosire, inclusiv la atribuire, `<<`/`>>`, ca
  instrucțiune singulară, în teste de adevăr (`if (g)`, `!g`, `g ? a : b`, `&&`, `||`), ca argument sau captură, cu
  motivul declarației;
- o declarație netradusă la nivelul fișierului (de exemplu un macro de înregistrare necunoscut sau o declarație pe care
  parserul nu a înțeles-o) aruncă la începutul lui `Main(Load)`, înaintea codului pluginului. Excepție: un template cu
  nume, al cărui nume este netradus la fiecare folosire;
- o atribuire compusă (`a += b`) pe o structură sau clasă a pluginului este netradusă (C++ ar chema `operator+=`);
- operatorii (în afară de `==`, `!=`, `&&`, `||`) pe valori al căror tip declarat este nesuportat sau necunoscut (parametri,
  câmpuri, valori întoarse) sunt netraduși, nu aritmetică JS;
- o conversie a unei adrese spre `char*`, `uint8_t*` sau `void*` (C-style sau `static_cast`) este tratată ca `reinterpret_cast`;
- o clasă de bază externă devine `extends __cpp2js.poisonBase(...)`: membrii proprii funcționează, cei moșteniți aruncă;
- mai mulți constructori cu aceeași aritate produc un constructor care aruncă (și fiecare construcție este netradusă);
- operatorii supraîncărcați devin metode care aruncă; operatorii `= delete` și uniunile sunt doar avertismente, iar fiecare
  acces la un membru al uniunii este netradus.

Modulul generat cere în `Query().requiresCapabilities` capabilitățile rândurilor folosite (de exemplu `rttiSystem`,
`gameLifecycle`, `runningTicks`, `gameCalls`, `nativeFunctionBinding`, `namedHooks`). Loader-ul refuză clar pluginul dacă
lipsește una. Un apel static de clasă (`natives.ExecuteStaticFunction`) cere în plus `staticCalls`: catalogul
MpClasses trebuie împachetat în resursă (`npm run gen:mpclasses`, apoi `npm run build`), altfel loader-ul refuză
modulul. `Query().minRuntimeVersion` este cea mai nouă dintre versiunea acestui depozit și versiunile `since` ale
rândurilor folosite, deci un loader mai vechi refuză modulul la încărcare, în loc să eșueze mai târziu cu un
`TypeError`.

În raport, numărul de avertismente și de locuri netraduse pe funcție se adună exact la totalurile din `summary`: locurile
înregistrate în afara unei funcții (operatori `= delete` sau `= default`, uniuni) au propria intrare în `functions`
(de exemplu `Clasă::operator=`).

## Adăugarea unui API nou (de exemplu în 0.3.0)

Tabelul din `mappings.cjs` este singura sursă a mapărilor. Fiecare rând are `id`, `kind`, `keys`, `status`, `emit`
(șablon sau handler), `caps` și `since`. Rândurile cu `since` mai nou decât ținta sunt ignorate, dar textul lor apare ca
sugestie în raport. Rândurile `natives.GetClass`, `natives.New` și `natives.ExecuteStaticFunction` au `since: '0.3.0'`.
De când portul din acest depozit este la 0.3.1 ele sunt active implicit: `ExecuteFunction("gameDebugHelpers", "Dump",
nullptr, 1)` devine `sdk.natives.ExecuteStaticFunction("gameDebugHelpers", "Dump", 1)`, iar cu `--target 0.2.0` rămâne
loc netradus. `natives.GetClass` și `natives.New` sunt deocamdată doar sugestii în raport, nu schimbă codul generat.
Un API nou înseamnă un rând nou în tabel și, doar dacă forma apelului o cere, un handler nou în `translate.cjs`.

## Evaluare

Evaluarea de mai jos a fost făcută cu portul la 0.2.0 (echivalentul lui `--target 0.2.0` de acum). Cu ținta implicită
de acum, apelurile statice de clasă nu mai sunt locuri netraduse, deci cifrele pluginurilor care au astfel de apeluri
sunt puțin mai bune decât cele din tabel. Restul tabelului de mapare (citările de fișier și linie, mesajele care
pomenesc registrul RTTI din 0.2.0) nu a fost încă reverificat față de sursele 0.3.1.

Corpusul de evaluare (6 pluginuri reale cu licență MIT și cele 6 exemple din RED4ext.SDK) a fost doar citit, niciodată
compilat sau rulat; fixture-urile din `tests/fixtures/cpp2js` sunt sintetice. Toate modulele generate se parsează.

| Plugin | Funcții | Traduse | Parțiale | Netraduse | Locuri netraduse | Instrucțiuni netraduse / total |
|---|---|---|---|---|---|---|
| cerere HTTP cu Poco | 30 | 15 | 14 | 1 | 131 | 130 / 287 |
| faze lunare (hook-uri pe adrese, resurse) | 50 | 26 | 23 | 1 | 132 | 120 / 459 |
| corecție de input (VEH, offset-uri, INI) | 43 | 21 | 17 | 5 | 117 | 99 / 346 |
| clase native (0.x, DllMain) | 10 | 2 | 8 | 0 | 1 | 1 / 23 |
| dump RTTI (nlohmann::json, fișiere) | 74 | 25 | 39 | 10 | 557 | 539 / 991 |
| manager de vehicule (YAML, TweakDB binar) | 27 | 6 | 15 | 6 | 83 | 75 / 130 |
| exemplele SDK (6) | 46 | 34 | 12 | 0 | 24 | 24 / 258 |

După runda 1 de evaluare, numerele sunt mai mari decât înainte pentru că locurile care tăceau (scrieri în globale
otrăvite, operatori pe `std::filesystem::path`, conversii de adrese, aritmetică pe `char*`, literali BigInt) sunt acum
raportate și aruncă, iar fiecare loc netradus din raport are un apel care aruncă în modul.

După runda 2, numărul de funcții traduse rămâne aproape același: corecțiile privesc semantica (copii în `for` pe interval,
ordinea `std::map`, `npos`, referințe la elemente, conversii fără semn), iar operațiile care pot face wrap-around pe 64
de biți fără semn sunt acum verificate la rulare și marcate `partial`.

După runda 3, corecțiile privesc tot semantica: scrierile în variabila unui `for` pe interval (în pluginul cu fazele
lunare, `for (auto& r : g_phaseResources) r.Reset();` arunca `Assignment to constant variable.`), `Math.imul` cu literali
mari, `emplace_back` cu pointeri (dump-ul RTTI păstrează acum scriitorii polimorfi), `std::array`, `size_t`, clauzele
`catch` tipizate, apelurile virtuale din constructori, operațiile pe 64 de biți, mutarea containerelor (după
`DetachHooks`, token-urile capturate sunt golite ca în C++) și `float`. Avertismentele de 64 de biți care nu mai sunt
necesare (înmulțiri și operații pe biți, acum exacte sau verificate) au dispărut, de aceea două funcții au trecut din
`partial` în `tradusă`. Fiecare construcție eliminată apare o singură dată în `dropped`.

După runda 4, numărul de locuri netraduse crește din nou pentru că folosirile unor valori otrăvite care tăceau (teste
de adevăr, argumente, `std::cout << x` pe o variabilă a cărei inițializare era netradusă) aruncă acum la locul lor.
Funcțiile noi din tabel sunt intrările proprii ale operatorilor `= delete`, astfel încât avertismentele pe funcție se
adună la total. Celelalte corecții privesc siguranța (nume de fișiere și identificatori cu U+2028, stub-uri redscript,
macro-uri cu ieșire uriașă, expresii regulate pe nume foarte lungi) și semantica (caractere adăugate la șiruri,
supraîncărcări `append`/`compare`, enum-uri pe 64 de biți, `npos`, împărțiri fără semn, deplasări cu semn, formatarea
valorilor reale, destructori, câmpuri pe biți, `switch`).

După verificarea finală, exemplul `native_globals_redscript` are un loc netradus în plus: `func->AddParam("Vector4", ...)`
era raportat ca tradus, dar registrul RTTI din 0.2.0 nu cunoaște structurile motorului, iar `RegisterFunction` arunca
`Unknown type: Vector4` la rulare. Acum convertorul verifică tipurile din `AddParam`/`SetReturnType` pentru funcțiile
care ajung în `sdk.rttiSystem` (funcții globale și funcții ale claselor pluginului): sunt acceptate scalarii, enum-urile
motorului din `src/native-enums.js`, `array:`/`static:`/`native:` de tipuri cunoscute, `handle:` al unei clase
`TTypedClass` din plugin și clasele pluginului; orice alt tip devine loc netradus (rândul `rtti.unknownType`). Funcțiile
înregistrate pe clase ale motorului merg la `sdk.natives.RegisterClassFunction`, care nu rezolvă numele de tip, deci nu
sunt verificate. Doar `AddParam` cu un literal șir este verificat.

Stratul de înregistrare (clase native, funcții native, stări de joc, logare, `Query`) se traduce aproape complet. Ce
rămâne netradus este, în mare, cod fără echivalent în CyberMP: memorie brută, Win32, fișiere și biblioteci terțe.

## Testare

`node --test tests/cpp2js*.test.cjs` rulează testele de comportament (`tests/cpp2js.test.cjs`), testele de fum
(`tests/cpp2js-smoke.test.cjs`) și testele de regresie pentru constatările evaluării (`tests/cpp2js-regress.test.cjs`,
`tests/cpp2js-regress2.test.cjs`, `tests/cpp2js-regress3.test.cjs`, `tests/cpp2js-regress4.test.cjs` și
`tests/cpp2js-regress5.test.cjs` (tipuri RTTI necunoscute, plafonul raportului, cu surse inline), cu fixture-uri
sintetice în `tests/fixtures/cpp2js/regress_r1` … `regress_r4`; intrările cu nume neobișnuite (U+2028) sau foarte mari
sunt generate într-un director temporar; fiecare
funcție convertită este rulată și comparată cu rezultatul C++). Testele de fum încarcă modulele convertite în `core.createRuntime` cu o gazdă CyberMP
simulată și verifică `Main`, callback-urile RTTI, funcțiile native, tick-urile și oprirea.
