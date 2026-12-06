# Cum ajuți la dezvoltarea RED4ext-MP

RED4ext-MP este dezvoltat de **Ombra-Net** pentru comunitatea CyberMP. Ajutorul comunității contează: fiecare bug
raportat și fiecare idee de fix pot ajunge în versiunile următoare, iar Ombra-Net menționează contribuțiile folosite în
notele de versiune, sub numele sau pseudonimul ales de tine (dacă nu ceri să nu fii numit).

Contribuțiile se trimit doar prin sursa oficială Ombra-Net:
<https://github.com/Ombra-Studios/RED4ext-MP-cpp2js>. Prin trimiterea unei contribuții accepți secțiunea 5 din
[LICENSE](LICENSE): confirmi că este munca ta sau că ai dreptul să o trimiți și că nu conține material sub termeni
incompatibili cu licența, iar Ombra-Net primește o licență perpetuă, irevocabilă, mondială și gratuită să o folosească,
reproducă, modifice, distribuie, sublicențieze și relicențieze, în RED4ext-MP sau în alt mod. Contribuțiile sunt
voluntare și neplătite. Codul din propriul tău proiect pe care îl pui într-un raport de bug doar ca să arăți problema
poate fi folosit numai pentru a reproduce, testa și repara acea problemă.

## Raportează un bug

Deschide un issue cu șablonul **„Bug”** și include:

- versiunea RED4ext-MP (din `build-info.json` sau din logul `RED4ext-MP Core (version: …)`) și versiunea CyberMP;
- partea afectată: server, client, loader de pluginuri, API-ul de plugin, SDK sau convertorul `tools/cpp2js`;
- pașii exacți de reproducere, ce te așteptai să se întâmple și ce s-a întâmplat;
- logul relevant (server, consola F8) și, dacă e cazul, `plugins.json` sau un plugin minimal care reproduce problema;
- pentru convertor: un fragment C++ minimal, comanda rulată și partea relevantă din `migration-report.md`.

Nu pune în issue parole, tokenuri, IP-uri private sau date ale jucătorilor.

## Propune o idee de fix

Deschide un issue cu șablonul **„Idee de fix”**: descrie problema, cauza pe care o bănuiești (fișier și linie, dacă le
știi) și schimbarea propusă. Nu e nevoie de cod; o explicație clară ajută la fel de mult.

## Trimite un pull request

1. Fă un fork pe GitHub și folosește-l doar pentru a pregăti contribuții către sursa oficială (licența, secțiunea 4, nu
   permite folosirea lui pentru distribuirea RED4ext-MP). Ombra-Net te roagă să-l ștergi când nu mai ai nevoie de el.
2. Păstrează schimbarea mică și legată de un singur issue.
3. Rulează `npm test` și `node tools/verify.cjs`; ambele trebuie să treacă. Dacă schimbi codul din `src/`, rulează
   `npm run build` și include bundle-urile regenerate.
4. Adaugă un test care eșuează fără fix și trece cu el.
5. Respectă regulile proiectului: doar API-uri CyberMP documentate pe <https://docs.cyber.mp>, fără stub-uri care
   raportează succes fals, iar ce nu se poate face trebuie să arunce o eroare clară.

Ombra-Net poate accepta, modifica sau refuza orice contribuție.

## Vulnerabilități de securitate

Nu publica detaliile unei vulnerabilități într-un issue public. Raportează-o privat, din tab-ul **Security** al
repozitoriului, cu butonul **Report a vulnerability**:
<https://github.com/Ombra-Studios/RED4ext-MP-cpp2js/security/advisories/new>. Raportul îl văd doar tu și Ombra-Net.
Vezi și [SECURITY.md](SECURITY.md).

Raportul privat este tot o contribuție (secțiunea 5 din LICENSE). Nu publica detaliile până când Ombra-Net publică un
fix sau până trec 90 de zile de la raportul tău, oricare vine primul.
