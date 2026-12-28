# Plan raportu końcowego

Plan napisania raportu z PDF §9 od nowa. Identyfikatory w nawiasach (np. E03) odsyłają do `wymagania-projektu.md`.
Istniejące `raport.md` i `raport.docx` nie były czytane i nie są źródłem.

## 1. Ustalenia

| Sprawa | Ustalenie | Kto zdecydował |
|---|---|---|
| Objętość | około 20 stron w sumie, bez załączników; najważniejsze tabele są w tekście | użytkownik |
| Układ | według zagrożeń GołąbEx; OWASP Top 10 jako tabela zbiorcza | użytkownik |
| Kod | 7 najważniejszych fragmentów, reszta jako odnośniki | użytkownik |
| Podział prac | oznaczone miejsce do uzupełnienia przed oddaniem | użytkownik |
| Język | polski, nazwy techniczne i kod po angielsku | propozycja |
| Plik | nowy: `docs/raport-koncowy.md` i `docs/raport-koncowy.docx`; `raport.md` i `raport.docx` na razie zostają (D52) | użytkownik |
| Zakres | tylko aplikacja i jej bezpieczeństwo | użytkownik |
| Format strony | A4, marginesy 2,5 cm, tekst 11 pkt, tabele 9 pkt, kod 8,5 pkt | propozycja |

Rozważone układy:

| Układ | Zaleta | Wada |
|---|---|---|
| **według zagrożeń (wybrany)** | pokazuje zagrożenia znalezione przez zespół, a to pierwsze kryterium oceny | OWASP wymaga osobnej tabeli |
| według kategorii OWASP | łatwo sprawdzić zgodność z zadaniem | zagrożenia licytacji rozproszone, powtórzenia |
| według etapów projektu | dobrze widać Security by Design | jedno zagrożenie opisane w kilku miejscach |

## 2. Główna myśl raportu

Aukcja ma cenę, termin i jednego zwycięzcę, więc najważniejsze jest to, żeby nikt nie zmienił ich poza regułami.
Raport prowadzi czytelnika od tego, co chronimy, przez zagrożenia i zabezpieczenia w kodzie, do dowodów i tego,
czego aplikacja nadal nie rozwiązuje.

## 3. Układ i budżet stron

| Rozdział | Strony | Wymagania |
|---|---|---|
| Strona tytułowa i spis treści | 2 | - |
| Streszczenie | 0,5 | E11 |
| 1. Aplikacja i architektura | 2,75 | P01-P07, A01-A06 |
| 2. Model zagrożeń i ryzyko | 1 | P08-P10, E03, O11 |
| 3. Zabezpieczenia | 7,25 | E03, E08, E09, Z01-Z09, I01-I08 |
| 4. OWASP Top 10:2025 | 1 | E04, O01-O12 |
| 5. Komponenty i znane podatności | 1 | E07, K01-K03 |
| 6. Weryfikacja | 0,75 | E05, V01, V02 |
| 7. Scenariusz wdrożenia | 2 | E06, D01-D09 |
| 8. Krytyczna ocena i dług bezpieczeństwa | 1,5 | E10-E12 |
| 9. Podział prac, repozytorium, źródła | 0,25 | E13, E14 |
| **Razem** | **20** | podział na rozdziały w przybliżeniu |

### Co wchodzi do rozdziałów

**Streszczenie.** Pół strony: czym jest aplikacja, trzy najważniejsze zagrożenia, najważniejsze ograniczenie.

**1. Aplikacja i architektura.** Krótki opis i role, diagram architektury z granicami zaufania, usługi zewnętrzne.
Diagram przypadków użycia, dane wymagające ochrony i najważniejsze punkty końcowe API.

**2. Model zagrożeń i ryzyko.** Chronione zasoby, skala P × S, tabela 11 zagrożeń z ryzykiem przed i po:
T01, T05, T08, T09, T10, T13, T15, T18, T20, T33, T38. Pełny rejestr: `07`.

**3. Zabezpieczenia.** Każdy podrozdział ma ten sam porządek: zagrożenie, rozwiązanie, dlaczego takie
(z odrzuconą opcją), kod, test, ograniczenie.

| Podrozdział | Strony | Zagrożenia | Fragmenty |
|---|---|---|---|
| 3.1 Konta i sesje | 2 | T01-T04, T06, T07, T31, T33, T35 | K1 |
| 3.2 Kontrola dostępu | 1,25 | T11, T14, T20, T21, T32 | tabela RBAC, K2, K3 |
| 3.3 Licytacja | 1,5 | T08-T10, T27, T37, T38 | K4 |
| 3.4 Płatności | 1,25 | T05, T16, T29, T36 | K5 |
| 3.5 Zdjęcia i treści użytkowników | 1 | T12, T13, T15, T24 | K6 |
| 3.6 Konfiguracja, błędy i dziennik | 1 | T17-T19, T22, T23, T25, T26, T28, T30, T34 | K7 |

W podrozdziałach 3.5 i 3.6 opisujemy tylko najważniejsze zagrożenia. Pozostałe są w `07`.

**4. OWASP Top 10:2025.** Tabela A01-A10: znaczenie dla GołąbEx, zagrożenie, rozwiązanie, status, odesłanie do
rozdziału. Pod nią akapit o zagrożeniach spoza listy, np. podbijaniu ceny i fałszywych obrączkach.

**5. Komponenty i podatności.** Metoda, źródła, data sprawdzenia, tabela najważniejszych komponentów oraz
podatności, które faktycznie dotyczą aplikacji. Pełny wykaz: `10`.

**6. Weryfikacja.** Rodzaje testów, wyniki z datą i commitem, tabela około ośmiu testów pokazujących odrzucenie
ataku. Pełna macierz: `12`.

**7. Scenariusz wdrożenia.** Diagram rozmieszczenia i siedem punktów z PDF §6, uzasadnienie wyborów, zagrożenia
samego wdrożenia. Trzeba wyraźnie napisać, że to scenariusz, a nie działające wdrożenie.

**8. Krytyczna ocena i dług.** Najpierw trzy słabe strony opisane wprost, potem tabela długu z ryzykiem, naprawą
i priorytetem. Kandydaci: SD01, SD02, SD03, SD09, SD16, SD22, SD31, SD45. Pełny rejestr: `13`.

**9. Podział prac, repozytorium, źródła.** Tabela: osoba, obszar, wykonane zabezpieczenia. Do czasu uzupełnienia
z widocznym tekstem **[DO UZUPEŁNIENIA]**.

### Oznaczenia statusu (E11)

Te same trzy etykiety w całym raporcie: **Zrealizowane** (jest w kodzie), **Wdrożenie** (przewidziane
w scenariuszu), **Propozycja** (możliwe rozszerzenie).

### Bez załączników

Najważniejsze rzeczy są w tekście. Pełne rejestry zagrożeń, testów, długu, API, modelu bazy i komponentów zostają
w `docs/`, a raport do nich odsyła.

## 4. Fragmenty kodu

Od 9 do 21 wierszy każdy. Pod fragmentem: co robi, przed czym chroni, odnośnik do pliku. Zakresy wierszy dotyczą
commita `5be0831`. Pominięte wiersze oznaczamy `...`.

| Nr | Co pokazuje | Miejsce w `backend/` | Zagrożenie |
|---|---|---|---|
| K1 | blokada konta odporna na równoległe próby | `src/auth/lockout.service.ts` 33-45 | T01 |
| K2 | domyślna odmowa, role i MFA administratora | `src/common/auth/roles.guard.ts` 31-41 | T32, T33 |
| K3 | właściciel aukcji w warunku zapytania | `src/auctions/editable-auction.ts` 11-19 | T20 |
| K4 | blokada aukcji, czas bazy i warunkowy zapis oferty | `src/bids/place-bid.ts` 76-82, 88-91, 94-101 | T08, T09 |
| K5 | kontrola identyfikatora, kwoty i waluty płatności | `src/payments/stripe-webhook.service.ts` 28-40 | T05, T16 |
| K6 | kontrola sygnatury pliku i przekodowanie zdjęcia | `src/auctions/image.ts` 23-40 | T15 |
| K7 | dziennik tylko do dopisywania | `prisma/migrations/20261223000100_grants/migration.sql` 1-12 | T17 |

Tylko jako odnośniki: strażnik JWT, rotacja tokenu odświeżania, podpis webhooka, OriginGuard, CSP, filtr błędów, konfiguracja Dockera i Caddy.

Odnośniki do GitHuba zawierają SHA commita, a nie nazwę gałęzi. Inaczej numery wierszy przestaną się zgadzać
po kolejnej zmianie.

## 5. Fazy

### Faza 0. Decyzje

- [x] układ i budżet stron zaakceptowane (użytkownik, 2026-12-28)
- [x] ustalone, co dzieje się ze starym raportem (sekcja 7)
- [x] wpisana decyzja w `decisions.md`, bo D51 wskazuje dziś `raport.md` jako źródło raportu
- [x] wybrany commit, którego dotyczy raport

**Koniec fazy:** nie ma otwartych pytań o zakres.

### Faza 1. Zebranie i sprawdzenie materiału

- [x] dla każdego rozdziału wypisane fakty ze źródeł z sekcji 6
- [x] każde zabezpieczenie z części głównej odnalezione w kodzie i w teście
- [ ] testy uruchomione ponownie lokalnie (raport podaje wyniki z 2026-12-27 i przebieg CI dla `5be0831`)
- [ ] wersje komponentów i podatności sprawdzone ponownie (raport podaje analizę z 2026-12-26)
- [x] rozbieżności między dokumentacją a kodem spisane i wyjaśnione

**Koniec fazy:** każda teza ma plik, test albo źródło. Teza bez dowodu wypada z raportu.

### Faza 2. Najważniejsze rozdziały

- [x] rozdział 2: zagrożenia i ryzyko
- [x] rozdział 3: zabezpieczenia z fragmentami K1-K7
- [x] rozdział 8: krytyczna ocena i dług

**Koniec fazy:** każde zagrożenie z tabeli w rozdziale 2 ma rozwiązanie w rozdziale 3 albo wpis w rozdziale 8.

### Faza 3. Pozostałe rozdziały

- [x] rozdział 1 i diagram architektury
- [x] rozdział 4: tabela OWASP
- [x] rozdziały 5 i 6: komponenty i weryfikacja
- [x] rozdział 7: wdrożenie
- [x] rozdział 9 z oznaczonym miejscem na podział prac
- [x] streszczenie, pisane na końcu

**Koniec fazy:** kompletny szkic części głównej.

### Faza 4. Word

- [x] najważniejsze tabele przeniesione z załączników do tekstu
- [x] eksport do `.docx`: style nagłówków, spis treści, numery stron, podpisy tabel i rysunków
- [x] diagramy czytelne na wydruku A4
- [x] sprawdzona liczba stron w Wordzie

Jeśli raport wyraźnie przekracza 20 stron, skracamy w tej kolejności: rozdział 1, tabela komponentów, podrozdział 3.6,
fragment K6. Rozdziałów 2 i 8 nie skracamy.

**Koniec fazy:** edytowalny `.docx` mieszczący się w limicie.

### Faza 5. Sprawdzenie

- [ ] każdy punkt E01-E17 sprawdzony
- [ ] wszystkie odnośniki działają i prowadzą do właściwych wierszy
- [ ] statusy zgodne z kodem
- [ ] wersje OWASP nadal aktualne, brak kategorii i numerów z wydania 2021
- [ ] brak sekretów i prawdziwych danych użytkowników
- [ ] każda osoba przeczytała całość i potrafi wyjaśnić swoje fragmenty

**Koniec fazy:** zespół akceptuje treść.

### Faza 6. Oddanie

- [ ] uzupełniony podział prac, zgodny z historią repozytorium
- [ ] wyszukanie `DO UZUPEŁNIENIA` nie daje wyników
- [ ] prowadzący ma dostęp do repozytorium
- [ ] w repozytorium jest jeden raport końcowy
- [ ] ten sam plik przekazany przez platformę dydaktyczną

## 6. Źródła

| Rozdział | Skąd bierzemy fakty |
|---|---|
| 1 | `01`-`06`, `diagrams/architektura.png` |
| 2 | `07` |
| 3 | kod, `decisions.md`, `design/`, `09`, `fragmenty-kodu.md` |
| 4 | `08`, `zrodla/` |
| 5 | `10`, `pnpm-lock.yaml`, pliki Dockerfile i compose |
| 6 | `12`, `backend/test/`, wynik CI |
| 7 | `11`, `docker-compose.prod.yml`, `diagrams/wdrozenie.png` |
| 8 | `13`, `07` §6 |
| 9 | zespół, `git log` |

Dokumentacja pomaga znaleźć fakty, ale rozstrzyga kod. Tekst raportu piszemy od nowa, bez wklejania akapitów z `docs/`.

### Wersje OWASP

Sprawdzone na stronach OWASP 2026-12-28. Przed oddaniem sprawdzamy je jeszcze raz (faza 5).

| Materiał | Wersja | Uwaga |
|---|---|---|
| [OWASP Top 10](https://top10.owasp.org/2025/) | 2025 | nie używamy numeracji z 2021; np. A03 to dziś Software Supply Chain Failures, a A10 to Mishandling of Exceptional Conditions |
| [ASVS](https://asvs.owasp.org/) | 5.0.0 | nie używamy numerów wymagań z 4.x |
| [API Security Top 10](https://api-security.owasp.org/) | 2023 | na stronie jest też stara lista z 2019 |

## 7. Do rozstrzygnięcia

| Sprawa | Propozycja | Najpóźniej |
|---|---|---|
| Stary raport (`raport.md`, `raport.docx`) | na razie zostaje; przed oddaniem zostawić jeden raport (PDF §9) | faza 6 |
| Podział prac | każda osoba spisuje, co faktycznie zrobiła | faza 6 |

**Ryzyko:** podział prac wpływa na oceny poszczególnych osób (PDF §8, §11). `git shortlog` z 2026-12-28 pokazuje
dwie nazwy autorów: „Lukasz” (193 commity) i „Łukasz Michnik” (13), a zespół ma trzy osoby. Zostawienie tej sekcji
na koniec nie blokuje pisania, ale różnicę między historią a podziałem prac lepiej wyjaśnić wcześniej.
