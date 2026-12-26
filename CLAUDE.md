# CLAUDE.md

Instrukcje dla agenta pracującego w tym repo. Czytaj to przed każdą zmianą.

**Zaczynasz sesję? Przeczytaj najpierw `docs/state.md`**: mówi, na czym projekt stoi i co jest następnym
krokiem. Potem ten plik, potem odpowiedni dokument z `docs/` (mapa w sekcji 9).

Projekt: **GołąbEx**, bezpieczna platforma aukcji gołębi. Projekt zaliczeniowy z przedmiotu *Bezpieczeństwo
aplikacji webowych* (BAW). Treść zadania: `BAW_zadanie_projektowe.pdf`,
opis tematu: `GołąbEx_opis_projektu.docx`.

**Ta aplikacja będzie oceniana pod kątem bezpieczeństwa.** Każdy mechanizm musi dać się uzasadnić, wskazać
w kodzie i obronić na obronie projektu. Funkcja bez opisanego modelu zagrożeń jest niegotowa, nawet jeśli działa.
Liczy się trafność zabezpieczeń, a nie ich liczba: zabezpieczenie, którego nie umiemy wyjaśnić, szkodzi.

---

## 1. Zasady nadrzędne (nie do negocjacji)

1. **Nigdy nie commituj sekretów.** Klucze wyłącznie w `.env` (w `.gitignore`). W repo jest tylko `.env.example`
   z pustymi wartościami. Jeśli widzisz klucz w kodzie, w logu albo w historii gita: zatrzymaj się i zgłoś to.
   **Nigdy nie loguj całego obiektu konfiguracji, żądania ani użytkownika.** Loguj pojedyncze, jawnie wybrane pola.
2. **Deny by default.** Każdy endpoint wymaga uwierzytelnienia, dopóki nie oznaczysz go jawnie `@Public()`.
   Każdy dostęp do zasobu sprawdza rolę **i** właściciela po stronie serwera. Frontend niczego nie egzekwuje,
   tylko ukrywa przyciski.
3. **Nigdy nie osłabiaj zabezpieczenia, żeby test przeszedł** ani „na chwilę na developmencie”. Test, który pada
   na limicie, walidacji albo kontroli dostępu, ma błąd w sobie albo w logice, nie w zabezpieczeniu.
4. **Fail closed.** Brak lub błędna konfiguracja bezpieczeństwa (sekret JWT, klucz MFA, sekret webhooka) zatrzymuje
   start aplikacji. Błąd w trakcie operacji wycofuje całą transakcję. Nigdy wartości awaryjnej dla sekretu.
5. **Kwoty, czasy i uprawnienia liczy wyłącznie serwer.** Cena z klienta, czas zakończenia z klienta, rola z tokenu
   albo z ciała żądania: każda z tych rzeczy to podatność, nie wygoda.
6. **Żadnych prawdziwych danych osobowych ani prawdziwych kart.** Stripe tylko w trybie testowym.
7. **Zmiana mechanizmu bezpieczeństwa najpierw w `docs/decisions.md`, potem w kodzie.**

---

## 2. gstack: obowiązkowy workflow

Używamy [gstack](https://github.com/garrytan/gstack). Nie piszemy kodu „od razu”: każda istotna zmiana przechodzi
cykl **Think → Plan → Build → Review → Test → Ship**. Do przeglądania stron `/browse` z gstacka, nigdy
`mcp__claude-in-chrome__*`.

| Sytuacja | Skill | Dlaczego tu |
|---|---|---|
| Nowy etap z `docs/14-plan-implementacji.md` | `/plan-eng-review` na dokumencie z `docs/design/` | przepływy, ścieżki błędów i macierz testów przed kodem |
| Duża zmiana zakresu albo cały plan naraz | `/autoplan` | CEO + design + eng review jednym przebiegiem |
| Każda zmiana w auth, sesjach, MFA, płatnościach, ofertach, uploadzie, kontroli dostępu | `/review` **oraz** `/cso` | to jest przedmiot oceny; druga para oczu z perspektywy OWASP/STRIDE |
| Praca w module bezpieczeństwa (`auth`, `payments`, `bids`) | `/guard` | blokuje „poprawki przy okazji” poza modułem |
| Błąd, rozjazd, dziwne zachowanie | `/investigate` | żadnych poprawek bez znalezienia przyczyny |
| Frontend: nowy ekran | `/plan-design-review` → `/design-review` | spójny wygląd z `docs/design/ui.md` |
| Weryfikacja działania w przeglądarce | `/qa` (albo `/qa-only` dla samego raportu) | dowód do `docs/12-weryfikacja.md` |
| Zamknięcie etapu | `/document-release` | `docs/` opisuje kod, który faktycznie istnieje |
| Pułapka, która już raz przeszła przez przegląd | `/learn` | żeby nie wróciła |
| Koniec tygodnia | `/retro` | dryf plan ↔ kod, wkład członków zespołu |
| Analiza zależności i CVE | `/cso` + `pnpm audit` + OSV | wynik do `docs/10-komponenty-i-cve.md` |

**`/review` + `/cso` są obowiązkowe** dla każdej zmiany w: uwierzytelnianiu, sesjach i tokenach, MFA, RBAC i
sprawdzaniu właściciela, składaniu ofert i zamykaniu aukcji, płatnościach i webhooku, uploadzie plików,
konfiguracji nagłówków/CSP/CORS/ciasteczek, logowaniu zdarzeń bezpieczeństwa. Dla reszty wystarczy `/review`.

---

## 3. Dokumentacja: obowiązki, nie dobre chęci

Dokumentacja jest połową oceny (raport + obrona). Prowadzimy ją **w trakcie**, nie na końcu.

| Plik | Co | Kiedy aktualizujesz |
|---|---|---|
| `docs/state.md` | stan projektu: gdzie jesteśmy, w toku, następny krok, czeka na użytkownika, znane problemy, mapa repo | **w tej samej turze**, w której coś się zmieniło |
| `docs/decisions.md` | decyzje projektowe D1, D2, … z problemem, decyzją, odrzuconymi opcjami i powiązaniem z OWASP | **przed** kodem, który z decyzji wynika |
| `docs/design/<funkcja>.md` | projekt konkretnej funkcjonalności: przepływ, reguły, zagrożenia, testy | przed etapem; po etapie poprawiasz do stanu faktycznego |
| `docs/08-owasp-top10.md` | analiza 10 kategorii: znaczenie, zagrożenia, rozwiązania, status, odnośnik do kodu | przy każdym zabezpieczeniu, które powstaje |
| `docs/09-katalog-podatnosci.md` | pułapki: jak NIE robić, jak robić poprawnie, gdzie w kodzie, jaki test | gdy zabezpieczenie powstaje albo gdy coś znajdzie przegląd |
| `docs/fragmenty-kodu.md` | ważne fragmenty kodu do raportu: plik, zakres wierszy, co robi, dlaczego ważne | gdy fragment powstaje albo się zmienia |
| `docs/10-komponenty-i-cve.md` | wykaz komponentów z wersjami i analiza znanych podatności | przy dodaniu/aktualizacji zależności |
| `docs/12-weryfikacja.md` | macierz: zabezpieczenie → test → wynik | gdy test powstaje |
| `docs/13-dlug-bezpieczenstwa.md` | słabe strony, ograniczenia, security debt z priorytetami | gdy świadomie czegoś nie robimy |
| `docs/raport.md` | raport końcowy; po zmianie wygeneruj `docs/raport.docx` (D51) | gdy zmienia się opisywany kod albo analiza |
| `docs/scenariusz-obrony.md` | per osoba: zabezpieczenia do pokazania (test albo krok w UI, oczekiwane odrzucenie) + runbook dnia obrony | gdy zabezpieczenie powstaje (od E1) |

Zasady `docs/state.md` są w samym pliku (sekcja „Jak prowadzić ten plik”). Najważniejsze: **stan, nie dziennik**;
uzasadnienia idą do `decisions.md`.

**Kryterium poprawności:** sesja startująca wyłącznie z `CLAUDE.md` + `docs/`, bez historii rozmowy, musi podjąć
następny krok bez pytania użytkownika o cokolwiek. Jeśli nie ruszy, `state.md` jest niekompletny.

**Rozjazd docs ↔ kod traktuj jak nieprzechodzący test.** Dokument ma rację, chyba że świadomie zmieniamy decyzję:
wtedy najpierw dokument, potem kod.

**W raporcie odróżniamy to, co zrealizowane, od tego, co proponowane** (wymaganie z PDF, sekcja 9). Każdy wiersz
w `08-owasp-top10.md` i `09-katalog-podatnosci.md` ma status: `PLAN` / `ZROBIONE` (z odnośnikiem do kodu i testu) /
`NIE DOTYCZY` (z uzasadnieniem) / `DŁUG` (z odnośnikiem do `13-dlug-bezpieczenstwa.md`).

---

## 4. Stack

Szczegóły i uzasadnienia: `docs/02-architektura.md`, `docs/decisions.md` D1. Wersje: `docs/10-komponenty-i-cve.md`.

| Warstwa | Technologia |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS |
| Backend | NestJS, TypeScript, REST API `/api/v1`, Swagger (tylko poza produkcją) |
| Aktualizacje na żywo | WebSocket (Socket.IO), **tylko do odczytu** (D10) |
| Baza | PostgreSQL + Prisma |
| Auth | JWT w ciasteczkach httpOnly + refresh token w bazie, RBAC, Argon2id, TOTP |
| Zewnętrzne API | Stripe (test), Resend (e-mail), Supabase Storage (zdjęcia) |
| Reverse proxy | Caddy (jedna domena dla frontu, API i WebSocket) |
| Testy | Jest (+ supertest dla e2e API) |
| Uruchomienie | Docker Compose |
| Pakiety | pnpm workspace (`backend`, `frontend`) |

**Nie dodawaj zależności bez potrzeby.** Każda zależność to wpis w `docs/10` i potencjalny CVE do analizy.
Przed dodaniem: czy da się to zrobić frameworkiem albo kilkoma linijkami kodu? Nową zależność odnotuj w `decisions.md`.

---

## 5. Konwencje kodu

- **Cały kod po angielsku**: nazwy, komunikaty błędów, logi, teksty UI, e-maile, testy, commity.
  Po polsku wyłącznie `docs/`, `CLAUDE.md` i rozmowa (decyzja użytkownika 2026-12-23, D7, D23). `README.md` po angielsku,
  bez imion i nazwisk (decyzja użytkownika 2026-12-24).
- **Zero komentarzy w kodzie.** Żadnych komentarzy ani docstringów, także nagłówków plików, w TS, TSX, SQL, CSS,
  YAML, Dockerfile, Caddyfile. Uzasadnienia idą do `docs/decisions.md` albo `docs/design/`. Nazwy mają mówić same.
- **Kod czysty i minimalny.** Bez martwego kodu, zakomentowanych fragmentów, „na przyszłość”, nieużywanych
  eksportów, warstw abstrakcji bez drugiego użytkownika. Architektura prosta: moduł Nest = controller + service +
  DTO. Bez CQRS, repozytoriów nad Prismą, event busów.
- **Kwoty w groszach (`int`)**, waluta PLN. Czas: `timestamptz` w bazie, ISO 8601 UTC w API, konwersja tylko w UI.
- **Identyfikatory publiczne: UUID.** Nigdy sekwencyjne id w URL.
- **Wejście:** każdy endpoint ma DTO z `class-validator`; globalny `ValidationPipe` z `whitelist` i
  `forbidNonWhitelisted`. **Wyjście:** jawne mapowanie na obiekt odpowiedzi, nigdy surowy model Prismy.
- **SQL:** tylko API Prismy albo `$queryRaw` z tagged template. `$queryRawUnsafe` i `$executeRawUnsafe` zakazane.
- **Treści użytkownika to zwykły tekst.** Żadnego `dangerouslySetInnerHTML`, żadnego markdownu/HTML w opisach.
- **Stałe biznesowe i bezpieczeństwa** (progi przebicia, TTL tokenów, limity) w jednym pliku konfiguracyjnym
  modułu, nie rozsiane po logice.
- TypeScript `strict`. Lint i typecheck muszą przechodzić.

---

## 6. Testy

1. **Każde zabezpieczenie ma test, który pokazuje, że odrzuca.** Kontrola dostępu bez testu „inny użytkownik
   dostaje 403/404” nie jest zrobiona. Walidacja bez testu złego wejścia nie jest zrobiona.
2. **Testy negatywne są ważniejsze od pozytywnych**: IDOR, zła rola, wygasły token, zły podpis webhooka,
   oferta po czasie, oferta na własną aukcję, plik udający JPEG, zbyt duże żądanie.
3. **Współbieżność testujemy naprawdę**: równoległe oferty na prawdziwym Postgresie, nie na mocku.
4. **Testy nie dotykają zewnętrznych API.** Stripe, Resend, Supabase są mockowane na granicy modułu; podpis
   webhooka testujemy prawdziwą funkcją Stripe z sekretem testowym.
5. Każdy test bezpieczeństwa ma wiersz w `docs/12-weryfikacja.md`, a jego nazwa zaczyna się od identyfikatora
   wiersza (np. `VE01 rejects bid that acquired lock after ends_at`).
6. Uruchamianie: `pnpm --filter backend test` (unit), `pnpm --filter backend test:e2e` (e2e na bazie
   `golabex_test` z compose; jeden plik naraz, każdy w świeżym procesie: `maxWorkers: 1` + `workerIdleMemoryLimit` w
   `test/jest-e2e.config.cjs`, SD36; szybciej dwa shardy naraz: `--shard=1/2` i `E2E_SECOND_SHARD=1` z `--shard=2/2`), `pnpm --filter frontend test` (logika `frontend/lib`, bez Dockera).
7. Testy nie wyłączają throttlera ani limitów: magazyn limitów resetowany między testami, osobne testy sprawdzają 429.

---

## 7. Definition of Done

- [ ] decyzja w `docs/decisions.md` przed kodem (jeśli zmiana dotyka architektury albo bezpieczeństwa)
- [ ] testy, w tym negatywne; lint, typecheck i testy przechodzą
- [ ] `/review`, a dla obszarów z sekcji 2 także `/cso`; zastrzeżenia zamknięte poprawką albo decyzją
- [ ] `docs/08-owasp-top10.md` i `docs/09-katalog-podatnosci.md`: status i odnośnik do kodu
- [ ] `docs/fragmenty-kodu.md`: nowe ważne fragmenty
- [ ] `docs/12-weryfikacja.md`: nowe testy
- [ ] `docs/state.md` odzwierciedla stan faktyczny
- [ ] brak komentarzy, martwego kodu i sekretów w diffie
- [ ] właściciel obszaru (podział w `docs/14-plan-implementacji.md`) przeszedł przez diff i umie go wyjaśnić
- [ ] `docs/scenariusz-obrony.md`: nowe zabezpieczenie z poleceniem testu albo krokiem w UI

**Commity:** jeden commit na ukończony krok planu, po angielsku, w trybie rozkazującym. Nie pytaj o zgodę na
commit; pytaj o `git push`. Nigdy nie pushuj na `main`: gałąź robocza + pull request, scala użytkownik.
Historia ma odzwierciedlać wkład członków zespołu (wymaganie PDF sekcja 8): przed commitem upewnij się, czyja to praca.

---

## 8. Czego NIE robić bez pytania

- dodawać zależności spoza `docs/10-komponenty-i-cve.md`
- zmieniać mechanizmów z `docs/decisions.md` (auth, ciasteczka, CSP, role, reguły licytacji)
- wyłączać nagłówków, walidacji, limitów, CSP, sprawdzania podpisu, „bo przeszkadza”
- dodawać endpointów bez wpisu w `docs/06-rest-api.md`
- zmieniać schematu bazy bez wpisu w `docs/05-baza-danych.md`
- wpisywać czegokolwiek do `.env` za użytkownika poza wygenerowanymi lokalnie sekretami (sekcja „Czeka na
  użytkownika” w `state.md` mówi, co ma wpisać sam)
- proponować opcji odrzuconych w `decisions.md` bez przeczytania, dlaczego zostały odrzucone

---

## 9. Mapa dokumentacji

| Plik | Zawartość (wymaganie z PDF) |
|---|---|
| `docs/state.md` | **stan projektu**: czytaj pierwszy |
| `README.md` | uruchomienie lokalne, zmienne per etap, rozwiązywanie problemów |
| `docs/decisions.md` | decyzje projektowe i odrzucone opcje |
| `docs/01-opis-funkcjonalnosci.md` | przeznaczenie i funkcjonalności (PDF §3) |
| `docs/02-architektura.md` | architektura, przepływ danych, granice zaufania (PDF §2, §3) |
| `docs/03-przypadki-uzycia.md` | diagram przypadków użycia UML, 4 aktorów (PDF §3) |
| `docs/04-rbac.md` | role, uprawnienia, tabela RBAC (PDF §3) |
| `docs/05-baza-danych.md` | model danych, klasyfikacja danych wrażliwych (PDF §3) |
| `docs/06-rest-api.md` | zasoby, endpointy, metody, żądania/odpowiedzi, uprawnienia (PDF §3) |
| `docs/07-model-zagrozen.md` | STRIDE, ocena ryzyka (prawdopodobieństwo × skutek) (PDF §3) |
| `docs/08-owasp-top10.md` | analiza OWASP Top 10:2025 (PDF §5) |
| `docs/09-katalog-podatnosci.md` | pułapki i poprawne wzorce, z odnośnikami do kodu |
| `docs/10-komponenty-i-cve.md` | wykaz komponentów, wersje, analiza CVE (PDF §4) |
| `docs/11-scenariusz-wdrozenia.md` | scenariusz wdrożenia produkcyjnego (PDF §6) |
| `docs/12-weryfikacja.md` | weryfikacja zabezpieczeń (PDF §7) |
| `docs/13-dlug-bezpieczenstwa.md` | krytyczna ocena, ograniczenia, security debt (PDF §9) |
| `docs/14-plan-implementacji.md` | etapy budowy aplikacji i kolejność prac |
| `docs/raport.md` | jedyne źródło raportu końcowego (PDF §9) |
| `docs/raport.docx` | raport do oddania, generowany: `node docs/report/build.mjs` (D51); nie edytować ręcznie w repo |
| `docs/fragmenty-kodu.md` | ważne fragmenty kodu do raportu i obrony (PDF §9, §10) |
| `docs/scenariusz-obrony.md` | scenariusz pokazu na obronie i runbook dnia obrony (PDF §10) |
| `docs/design/` | projekty funkcjonalności (auth, licytacja, płatności, upload, powiadomienia, admin, UI) |
| `docs/diagrams/` | źródło diagramu przypadków użycia (PlantUML) i obrazy generowane do raportu |
| `docs/zrodla/` | streszczenia materiałów źródłowych OWASP (PDF §12) |
