# Migrare asistată din RED4ext C++ / redscript

Din rădăcina RED4ext-MP, cu Node.js:
```powershell
npm run migrate -- "C:/Mods/OriginalSource" ombra_inventory "C:/Mods/ombra-inventory-port"
```

Output trebuie să fie un director nou (părintele trebuie să existe).
Se creează migration-report.json, migration-report.md, plugins.fragment.json, README.md și modulele
plugins/ombra_inventory/server.js și client.js. Modulele sunt dezactivate implicit.

## Conversia C++ → JS (implicit)

Dacă sursa conține fișiere C++ (.cpp, .hpp, .h, .cc, .inl), convertorul `tools/cpp2js` le traduce text-la-text
într-un modul client RED4ext-MP (plugins/ombra_inventory/client.js). Detaliile sunt în [CPP2JS.md](CPP2JS.md).

- Ce se traduce sigur folosește doar API-ul existent în versiunea curentă (sdk.logger, sdk.gameStates,
  sdk.rttiSystem, sdk.natives, sdk.hashing, sdk.scripts etc.).
- Ce nu se traduce sigur devine un apel care aruncă o eroare descriptivă (fișier:linie, motiv, cod original,
  API sugerat) doar când este atins, și apare în raport.
- migration-report.md arată pentru fiecare funcție starea: tradusă, parțială sau netradusă, plus câte instrucțiuni
  are și câte dintre ele conțin cod netradus. Fiecare loc netradus din raport are în modul un apel care aruncă.
- Copiile de structuri și containere, caracterele (numere) și conversiile întregilor pe 8/16/32 de biți urmează
  semantica C++; aritmetica pe 64 de biți și alte diferențe de semantică apar ca avertismente.
- server.js rămâne scheletul vechi: codul RED4ext rulează în joc, deci partea de server se scrie manual.
- Dacă pluginul înregistrează funcții native pe clase ale motorului, se scrie și redscript-stubs/<id>.reds cu
  stub-urile redscript sugerate. Un stub se scrie doar pentru nume și tipuri simple (identificatori); altfel locul
  primește un avertisment și nu se scrie nimic, ca să nu ajungă în redscript text arbitrar din sursă.

Cu `--scaffold-only` se păstrează comportamentul vechi (doar schelete, fără conversie):
```powershell
node tools/migrate.cjs --scaffold-only "C:/Mods/OriginalSource" ombra_inventory "C:/Mods/ombra-inventory-scaffold"
```

## Raportul

migration-report.json păstrează cheile vechi (blockers, sourceScripts, assetCandidates, issues, files) și adaugă
cheia `conversion` cu rezumatul, funcțiile, locurile netraduse, avertismentele, adaptările, capabilitățile cerute,
scripturile redscript și stub-urile sugerate.

Un fișier sursă pe care convertorul nu îl poate analiza (eroare de lexer sau de preprocesor) nu dispare în tăcere: apare în
`blockers` cu `status: "parse-error"`, în raport ca funcție `<unparsed file …>` netradusă (toate liniile lui sunt numărate
ca instrucțiuni netraduse), `conversion.summary.complete` este `false`, iar `Main` din modulul generat aruncă eroarea
„untranslated” la încărcare, cu fișierul și linia problemei. `conversion.summary.complete` este `true` doar când toate
funcțiile sunt traduse și toate fișierele au fost citite și analizate.

Un fișier sursă care nu a fost citit (symlink, în afara directorului sursă, peste 2 MiB) apare la fel: în `blockers` cu
`status: "skipped-source"`, în `conversion.skippedSources`, în migration-report.md la „Surse necitite”, cu
`complete: false`, iar `Main` aruncă la încărcare. O sursă formată dintr-un singur fișier prea mare este raportată tot
așa, nu ca „nicio sursă C++”.

Directoarele cu dependențe copiate în sursă (`deps`, `third_party`, `vendor`, `external`, `extern`, `submodules` etc.)
nu sunt convertite; apar în `conversion.skippedSources` cu `vendored: true`. Dacă arborele depășește totuși limitele
convertorului (512 surse, 10 000 de intrări, 16 MiB), comanda cu trei argumente nu eșuează: `client.js` rămâne scheletul
vechi, `blockers` conține o intrare `status: "conversion-skipped"`, iar `conversion.note` explică de ce. În acest caz
transmite directorul cu sursele proprii ale pluginului (de exemplu `src/`) sau folosește `--scaffold-only`.

O declarație netradusă la nivelul fișierului (de exemplu un macro de înregistrare necunoscut) aruncă la începutul lui
`Main(Load)`, înaintea codului pluginului. `Query().minRuntimeVersion` este cea mai nouă versiune cerută de API-urile
folosite (0.3.0 cu `--target 0.3.0` când se folosesc rândurile 0.3.0).

Scanarea offline semnalează în continuare fișiere binare, surse .reds, asseturi candidate și pattern-uri de cod
precum hook-uri, acces la memorie, RTTI, TweakDB și dependențe. Scanarea este euristică; conversia este analiză de
text și nu demonstrează compatibilitatea.

## Reguli

Nu se copiază/încarcă DLL-uri, nu se compilează redscript, nu se execută surse, nu se urmează symlink-uri sau
#include-uri în afara sursei și nu se modifică modurile originale. Verifică licența sursei înainte de portare. După
verificare integrează fragmentul în plugins.json fără să înlocuiești intrările existente. Rezolvă locurile netraduse,
compilează offline scripturile .reds și declară rezultatul în assets.json. Folosește npm run build, npm run verify și
npm test, apoi teste în CyberMP real, și abia apoi activează modulele.
