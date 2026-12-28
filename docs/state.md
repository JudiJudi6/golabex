# state.md

Stan projektu w jednym miejscu: co działa, co jest w toku, co jest następne i co czeka na użytkownika.
Czytaj przed `CLAUDE.md` i resztą `docs/`. Sesja startująca tylko z `CLAUDE.md` + `docs/` + tego pliku ma podjąć
następny krok bez pytania o cokolwiek; jeśli nie może, ten plik jest niekompletny.

## Jak prowadzić ten plik

1. **Stan, nie dziennik.** Tu jest to, co jest prawdą teraz. Uzasadnienia idą do `decisions.md`, opisy działania
   do `docs/`, historia jest w gicie.
2. **Sekcje są stałe i w tej kolejności.** Nowa sprawa trafia do istniejącej sekcji.
3. **Zastępuj, nie dopisuj.** Gdy coś się kończy, jego wiersz z „W toku” znika, a w „Ostatnio zrobione” zostaje
   jeden wiersz (data, co). „Ostatnio zrobione” trzyma najwyżej 15 wierszy.
4. **„Gdzie jesteśmy”** najwyżej 10 linii, tylko dzisiejsza sytuacja.
5. **„Następny krok”** to jeden konkretny krok (co, gdzie, czym sprawdzić), który nowa sesja może zacząć od razu.
6. **„Czeka na użytkownika”**: decyzje i dane, których agent nie poda sam. Po decyzji wiersz znika, decyzja idzie
   do `decisions.md`.
7. **„Znane problemy”** tylko otwarte; naprawione usuwasz.
8. **„Etapy”** odzwierciedla `14-plan-implementacji.md`; status zmieniasz po zamknięciu etapu (DoD z `CLAUDE.md` §7).
9. **„Mapa repo”** zmieniasz, gdy moduł powstaje albo znika.
10. **Aktualizacja w tej samej turze**, w której coś się zmieniło.

## Gdzie jesteśmy

Projekt jest skończony: wszystkie etapy E0-E9 są na `main` (PR #1-#11), CI zielone. Dalej prowadzi go zespół (od 2026-12-26).
Są dwa raporty: nowy `docs/raport-koncowy.docx` (20 stron, D52) i starszy `docs/raport.docx` (52 strony, D51); do oddania zostaje jeden. Pokaz opisuje `docs/scenariusz-obrony.md`.
Testy 2026-12-27: e2e 466/466, backend unit 264, frontend 181, testy skryptów 45 (1 pominięty na Windows), lint i typecheck czyste; E9 nie zmienia kodu aplikacji.
Kontenery na maszynie, na której powstał projekt, są z `1ca4b92`. Późniejsze zmiany (galeria zdjęć, `seed-dev` ze zdjęciami, walidacja konfiguracji produkcyjnej) wymagają przebudowania obrazów.
Konta w bazie dev (syntetyczne, `@example.test`): `qa-e4-{breeder,buyer,admin}-0f7c8`, `qa-e8-admin-1`, `qa-e8-new-1798291705` i starsze
`qa-*`; haseł nie ma w repozytorium. Aukcje „QA sale …” i jedna `PAID` ze sztuczną sesją `cs_test_qa…` to dane z /qa.

## W toku

Nowy raport końcowy: `docs/raport-koncowy.md` i `docs/raport-koncowy.docx` (20 stron w sumie, bez załączników). Napisany według `docs/plan-raportu.md` (D52). Otwarte: fazy 5 i 6 oraz dwa punkty fazy 1 (ponowne testy i ponowna analiza podatności).

## Następny krok

Faza 5 z `docs/plan-raportu.md`: zespół czyta nowy raport i uzupełnia podział prac w rozdziale 9, w obu plikach (`.docx` i `.md`).

Opcjonalnie: poprawki wyglądu frontendu (zasady w `docs/design/ui.md`, ekrany w `frontend/app`, sprawdzenie przez
`/design-review`, `pnpm lint` i `pnpm --filter frontend test`).

Od E6 backend nie startuje bez `STRIPE_SECRET_KEY` i `STRIPE_WEBHOOK_SECRET` (R10). Testy ich nie potrzebują.
Testy e2e potrzebują portu Postgresa na hoście:
`docker compose -f docker-compose.yml -f docker-compose.override.example.yml up -d` (samo `docker compose up` odtworzy kontener bez portu).
Jeden commit na zadanie, po angielsku. Pytania do użytkownika tylko krytyczne (preferencja z 2026-12-24).

## Czeka na użytkownika

| Sprawa | Opcje / co potrzebne | Od |
|---|---|---|
| Nowy raport końcowy | podział prac w rozdziale 9 (`[DO UZUPEŁNIENIA]`); przed oddaniem decyzja, który raport zostaje w repozytorium (D51, D52) | 2026-12-28 |
| Podział prac w zespole | kto odpowiada za obszary A, B i C (`14`); w starszym raporcie, rozdział 11, też jest „do uzupełnienia” (po wpisaniu tam: `node docs/report/build.mjs --skip-diagrams`). Decyzja z 2026-12-24: zespół przejmuje gotowy projekt i wtedy ustala podział i autorstwo commitów (PDF §8) | 2026-12-23 |
| Nazwiska zespołu w raportach | nazwiska są na stronach tytułowych obu raportów, a repozytorium jest publiczne: zostawić czy wpisać tylko w pliku oddawanym na platformę | 2026-12-24 |
| Resend (tylko produkcja) | lokalnie e-maile idą do Mailpit (`MAIL_TRANSPORT=mailpit`); `RESEND_API_KEY`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` potrzebne dopiero przy `MAIL_TRANSPORT=resend` | 2026-12-23 |
| Ustawienia GitHuba | CI jest zielone, więc można włączyć: ochrona `main` z wymaganymi sprawdzeniami i alerty Dependabota | 2026-12-26 |
| Zasady użycia AI na przedmiocie | rozdział 11 starszego raportu i commity mówią (nowy raport o tym nie wspomina), że kod i dokumentacja powstawały z Claude Code; sprawdzić, czy prowadzący tego nie ogranicza | 2026-12-26 |

Wspólne klucze testowe zespół przekazuje prywatnym kanałem, nigdy przez repozytorium ani issue.

## Znane problemy

| Problem | Skutek | Od |
|---|---|---|
| Ciasteczka `Secure` na `http://localhost` nie działają w Safari (D3) | lokalnie używać Chrome/Firefox/Edge | 2026-12-23 |
| Port 5432 na maszynie deweloperskiej zajęty przez lokalną usługę Postgres (Windows) | override z `DEV_DB_PORT=5433` w `.env` (wpisuje użytkownik) | 2026-12-23 |
| Build obrazu frontendu wymaga dostępu do Google Fonts (`next/font/google`) | bez sieci (awaria DNS) `docker compose build frontend` pada; SD29 | 2026-12-23 |
| Pełne e2e na Windows padało natywnym błędem Node `0xC0000409` (w Git Bash exit 127) w losowym miejscu; od E4 T7 prawie zawsze: natywny dodatek (`sharp`, wcześniej rzadziej `argon2`) załadowany w kontekście vm jednego pliku Jest psuje proces po zniszczeniu tego kontekstu (bez `sharp` 7/7 zielonych, z `sharp` 1/3) | od E4 T8 każdy plik e2e w świeżym procesie (`maxWorkers: 1`, `workerIdleMemoryLimit: '1MB'` w `backend/test/jest-e2e.config.cjs`; dalej jeden plik naraz na wspólnej bazie): 6/6 pełnych przebiegów zielonych; SD36 | 2026-12-24 |
| Pierwsza oferta złożona w innej karcie jest w historii „Bidder N” zamiast „You” do odświeżenia (/qa E5, niskie) | kosmetyka | 2026-12-25 |
| gstack 1.91 nie aktualizuje się automatycznie: nowa wersja ma błąd hooka (`question-log-hook.ts` nie buduje się w bun) | zostajemy na 1.91 do poprawki upstream; nic nie zostało zmienione | 2026-12-23 |
| Obraz Caddy 2.11.9 (Go 1.27.3) ma CVE-2026-97054 i CVE-2026-97044, w produkcji osiągalne z internetu (tylko dostępność) | przed publicznym wdrożeniem digest z Go ≥ 1.27.5 i `x/net` ≥ 0.64.0 albo własny build; SD31, `10` §3.1 | 2026-12-26 |
| Skanery `/cso` nie działają na hoście Windows, więc `/cso` jest częściowy | gitleaks i `pnpm audit` są w CI; OSV i Trivy uruchomione ręcznie (`10`) | 2026-12-23 |
| Skan sekretów nie znajdzie klucza dodanego w samym commicie scalającym i później usuniętego | opisane w D43 | 2026-12-26 |
| Lokalnie wszystkie przeglądarki mają ten sam IP bramy Dockera | limity per IP wspólne, każda oferta daje `SUSPICIOUS_BID` (reguła wspólnego IP); opisane w `scenariusz-obrony.md` | 2026-12-23 |

## Etapy

| Etap | Status | Data |
|---|---|---|
| Projekt (dokumentacja PDF §3, OWASP, decyzje) | ZROBIONE (po `/autoplan`) | 2026-12-23 |
| E0a Szkielet | ZROBIONE (gałąź `feat/e0a-skeleton`, PR #2) | 2026-12-23 |
| E0b CI i łańcuch dostaw | ZROBIONE (PR #10, CI zielone; ochrona `main` po stronie użytkownika) | 2026-12-26 |
| E1 Uwierzytelnianie | ZROBIONE (gałąź `feat/e1-auth`, PR #3) | 2026-12-23 |
| E2 MFA | ZROBIONE (gałąź `feat/e2-mfa`, PR #4) | 2026-12-24 |
| E3 RBAC i konto | ZROBIONE (gałąź `feat/e3-rbac`, PR #5) | 2026-12-24 |
| E4 Aukcje i zdjęcia | ZROBIONE (gałąź `feat/e4-auctions`, PR #6) | 2026-12-25 |
| E5 Licytacja | ZROBIONE (gałąź `feat/e5-bidding`, PR #7) | 2026-12-25 |
| E6 Zakończenie i płatność | ZROBIONE (gałąź `feat/e6-payments`, PR #8) | 2026-12-25 |
| E7 Moderacja i dziennik | ZROBIONE (gałąź `feat/e7-moderation`, PR #9) | 2026-12-26 |
| E8 Utwardzenie i weryfikacja | ZROBIONE (gałąź `feat/e8-hardening`, PR #10) | 2026-12-26 |
| E9 Raport i obrona | ZROBIONE (gałąź `feat/e9-report`, PR #11) | 2026-12-26 |

## Ostatnio zrobione

| Data | Co |
|---|---|
| 2026-12-27 | strona aukcji: klik w zdjęcie otwiera je w całości; kadr 4:3 trzyma się góry zdjęcia, więc nie ucina głowy (`design/ui.md` §3, §7) |
| 2026-12-27 | `seed-dev` dodaje pięć aukcji ze zdjęciami z `backend/seed-photos` (D32, VX29) |
| 2026-12-26 | E9: raport Word generowany z `docs/raport.md` (D51), 10 diagramów, kontrola fragmentów i linków, scenariusz obrony z przebiegiem pokazu; wynik CI wpisany do `08` i `12` |
| 2026-12-26 | E8: `11` §7 wykonane w całości na osobnym stosie (kopia, odtworzenie do nowej bazy, aktualizacja, wycofanie, rotacja, retencja), P80, P81, SD45; migracja przed podmianą kontenerów (D44 p.16); produkcja przyjmuje tylko jedną nazwę domeny (VE51); `/qa` i CSP na wszystkich trasach (VX06) |
| 2026-12-26 | E0b i E8: CI (D43), compose produkcyjny (D44), odchudzone obrazy (D50), druga runda poprawek po przeglądzie (D46-D49), trzy pule budżetu e-maili (D48) |
| 2026-12-26 | E8: dwa niezależne przeglądy kodu i poprawki (D45-D49, P73-P78, VE45-VE52), pomiar czasu odpowiedzi (V14), skan buildu frontendu (V43), analiza CVE (`10`) |
| 2026-12-26 | E7 zamknięty (T8): `/qa` (ścieżka API dziennika, układ tabeli), `/design-review`, `/review` (nieodwracalność blokady, DR27), `/cso` (0 ustaleń, częściowy), dokumentacja; zakresy wierszy w `fragmenty-kodu.md` zgodne z kodem |
| 2026-12-25 | E7 T1-T7: `AuctionModerationService`, moduł `reports`, `SecurityAlertsService`, przegląd dziennika, ekrany `/admin/reports` i `/admin/events`, zgłoszenie aukcji (D41, D42) |
| 2026-12-25 | E6: próba na koncie testowym Stripe (karta 4242 → `PAID`, wygaszenie sesji), `--events` w kontenerze Stripe CLI |
| 2026-12-25 | E6 zamknięty (T11): `/qa` (data przy anulowanym zakupie), `/design-review` (fokus po „Check again”), `/review` (Stripe CLI bez roota), `/cso` (0 ustaleń, częściowy), dokumentacja |
| 2026-12-25 | E6 T1-T10: moduły `payments` i `scheduler`, checkout, webhook, wygaszanie, `lockingTransaction`, cztery szablony e-mail, `/account/won`, blok zwycięzcy, baner, `seed-dev` z płatnościami |
| 2026-12-25 | E6: przegląd inżynierski `design/payments.md` (14 ustaleń, R1-R11, D40, uzupełnienia D12, D28, D29, P70, SD41) |
| 2026-12-25 | E5 zamknięty (T10): `/qa` w dwóch przeglądarkach, `/design-review`, `/review` (stan płatności w publicznym `status`, D39, P68), `/cso` (limit `join` per IP, P69, SD40), dokumentacja |
| 2026-12-25 | E5 T8-T9 (frontend): `BidPanel`, `BidForm`, `BidHistory`, `use-live-auction.ts`, `/account/bids` |
| 2026-12-25 | E5 T1-T7 (backend): moduły `bids` i `realtime`, throttler `user` (D38), e-mail `outbid`, `SUSPICIOUS_BID`, `seed-dev --ending-in` |

## Mapa repo

| Ścieżka | Co tu jest |
|---|---|
| `CLAUDE.md` | zasady pracy agenta |
| `README.md` | uruchomienie i konfiguracja (po angielsku) |
| `.env.example` | lista zmiennych bez wartości |
| `docs/` | dokumentacja projektowa, analiza bezpieczeństwa, scenariusz obrony |
| `docs/design/` | projekty funkcji: `auth`, `auctions`, `bidding`, `payments`, `uploads`, `notifications`, `admin`, `ui` |
| `docs/raport.md`, `docs/raport.docx` | starszy raport końcowy: źródło i wygenerowany plik (D51) |
| `docs/wymagania-projektu.md`, `docs/plan-raportu.md` | lista celów z zadania i plan nowego raportu |
| `docs/raport-koncowy.md`, `docs/raport-koncowy.docx` | nowy raport końcowy (D52) |
| `docs/report/` | generator raportu: `build.mjs`, filtr pandoc, style Word, obraz z LibreOffice (D51) |
| `docs/diagrams/` | źródło PlantUML (`przypadki-uzycia.puml`) i generowane PNG |
| `docs/zrodla/` | streszczenia OWASP Top 10:2025, API Top 10, ASVS 5.0 |
| `BAW_zadanie_projektowe.pdf`, `GołąbEx_opis_projektu.docx` | treść zadania i opis tematu |
| `backend/` | NestJS: `src/config` (walidacja `.env`), `src/common` (guardy z `RolesGuard`, błędy, nagłówki, logi, `after-commit.ts`, `http/` ze stronicowaniem, DTO admina i `@Trim()`), `src/auth` (kontrolery auth, MFA, konta i admina użytkowników, serwisy haseł, sesji, blokady i step-upu, tokeny, polityka haseł), `src/breeder-applications` (wnioski hodowcy, obie strony), `src/auctions` (aukcje, zdjęcia, storage, widoczność, moderacja: blokada i odblokowanie), `src/bids` (składanie ofert, reguły, historia, podejrzane oferty), `src/realtime` (gateway WebSocket tylko do odczytu), `src/payments` (zamykanie aukcji, checkout, webhook, wygaszanie, `/account/won`), `src/reports` (zgłoszenia i decyzje), `src/scheduler` (kiedy uruchomić zadania z `payments` i alerty), `src/cli` (`create-admin`, `seed-dev`), `src/security-events` (zapis, agregacja, przegląd, alerty `HIGH`), `src/mail` (transport `fetch`, szablony, limity), `src/prisma`, `src/health`, `prisma/` (schemat, migracje), `test/` (e2e, inwentarz tras) |
| `frontend/` | Next.js: `app/` (layout, strony błędów, `login`, `login/mfa`, `register`, `verify-email`, `forgot-password`, `reset-password`, `account/` z profilem, bezpieczeństwem i wnioskiem hodowcy, `(buying)/account/bids`, `(buying)/account/won`, `admin/users`, `admin/applications`, `admin/auctions`, `admin/reports`, `admin/events`, `auctions/[id]`, `breeder/auctions`), `components/` (nagłówek, UI, ponowna weryfikacja, blok oferty i historia, płatność zwycięzcy i baner), `lib/` (klient API, `AuthProvider`, `useSubmit`, `safeNextPath`, `url-token`, `useLiveAuction`, `bidding`, `payments`; testy Jest), `proxy.ts` (CSP z nonce) |
| `db/init/01-roles.sh` | role `golabex_migrator`/`golabex_app`, bazy test/shadow |
| `caddy/Caddyfile` | routing, limity ciała, nagłówki |
| `scripts/` | `init-env.mjs` (lokalne sekrety, `pnpm env:init`), `check-frontend.mjs` (kontrola kodu i buildu frontendu), testy `*.test.mjs` |
| `.github/` | workflow CI i Dependabot |
| `db/maintenance/retention.sql` | retencja danych z D15 |
| `docker-compose.yml`, `docker-compose.override.example.yml`, `docker-compose.prod.yml` | stos lokalny, opcjonalny port Postgresa, nakładka produkcyjna |
| `eslint.config.mjs` | reguły bezpieczeństwa i zakaz komentarzy dla obu pakietów |
