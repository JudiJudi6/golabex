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

Dokumentacja projektowa po pełnym przeglądzie `/autoplan` (CEO, design, DX, eng; 2026-12-23), zaakceptowana
przez użytkownika w całości (rekomendacje domyślne). Wynik: 32 decyzje (D1-D32), schemat bazy zamrożony do E0a,
zamknięty rejestr kodów błędów (`06` §1.1), etap E0 podzielony na E0a/E0b, macierz weryfikacji z wierszami
V/VE/VX, pułapki P1-P49, szkielet `scenariusz-obrony.md`.
Lokalne repozytorium gita: gałąź `main` (pusty commit startowy) i `docs/project-plan` z dokumentacją. Bez remote.
Kodu jeszcze nie ma. `.env` ma wygenerowane lokalnie sekrety; klucze usług zewnętrznych puste.

## W toku

| Sprawa | Gdzie | Stan | Dalej |
|---|---|---|---|
| E0a Szkielet | gałąź `feat/e0a-skeleton` | zrobione: spike CSP + szkielet Next, `env:init`, compose (caddy, frontend, backend, postgres, mailpit, profil stripe), `db/init`, Caddyfile, backend z `parseConfig` i `/health` | baza bezpieczeństwa Nest, Prisma, ESLint, e2e, README |

## Następny krok

**E0a krok 4: baza bezpieczeństwa backendu** wg `14-plan-implementacji.md` E0a i D14/D17/D19: pino z redakcją,
helmet (CSP API `default-src 'none'`), globalny filtr wyjątków z `requestId` i rejestrem `ErrorCode`
(`backend/src/common/errors/error-codes.ts` = tabela `06` §1.1), middleware 415 (tylko JSON), `ValidationPipe`
(`whitelist`, `forbidNonWhitelisted`, `forbidUnknownValues`), szkielety globalnych guardów w kolejności D14 z `@Public()`,
throttler, `runAfterCommit`, moduł `mail` (transport `mailpit`/`resend`), Swagger tylko poza produkcją, Jest + testy
jednostkowe `parseConfig`. Potem krok 5: pełny schemat Prisma 7.10 z `05` + migracje (rozszerzenia, granty, trigger)
+ usługa `migrate` w compose; krok 6: ESLint z regułami bezpieczeństwa (oba pakiety); krok 7: harness e2e na
`golabex_test`; krok 8: README ścieżka startowa (pomiar TTHW), `/review` + `/cso` na całym E0a, `/document-release`.
Sprawdzenie stosu: `pnpm env:init && docker compose up -d --build` → `curl http://localhost:8080/api/v1/health`
zwraca `{"status":"ok"}`.

## Czeka na użytkownika

| Sprawa | Opcje / co potrzebne | Od |
|---|---|---|
| Termin oddania projektu i obrony | data; od niej zależy, które poziomy zakresu z `14` (CEO-7) realizujemy | 2026-12-23 |
| Podział prac w zespole | propozycja w `14-plan-implementacji.md` (A: auth/MFA, B: aukcje/licytacja/upload, C: RBAC/admin/płatności/logi/infra) albo inny; kto commituje którą część (PDF §8) | 2026-12-23 |
| Repozytorium GitHub (opcjonalnie teraz, potrzebne w E0b) | utworzyć repo (prywatne + dostęp prowadzącego albo publiczne), podać URL; agent doda remote i zapyta o push | 2026-12-23 |
| Supabase (od E4) | projekt, **prywatny** bucket `pigeon-photos` (limit 5 MB, typ `image/webp`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` w `.env` | 2026-12-23 |
| Stripe test (od E6) | `STRIPE_SECRET_KEY=sk_test_…` w `.env`; sekret webhooka wypisze `pnpm stripe:secret` (D32) | 2026-12-23 |
| Resend (tylko produkcja) | lokalnie e-maile idą do Mailpit (`MAIL_TRANSPORT=mailpit`); `RESEND_API_KEY`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` potrzebne dopiero przy `MAIL_TRANSPORT=resend` | 2026-12-23 |

Wspólne klucze testowe zespół przekazuje prywatnym kanałem, nigdy przez repozytorium ani issue.

## Znane problemy

| Problem | Skutek | Od |
|---|---|---|
| Lista CVE w `10-komponenty-i-cve.md` §3 to kandydaci z wiedzy o historii komponentów, niepotwierdzeni w GHSA/NVD | nie można ich cytować w raporcie bez weryfikacji (E8) | 2026-12-23 |
| Ciasteczka `Secure` na `http://localhost` nie działają w Safari (D3) | lokalnie używać Chrome/Firefox/Edge | 2026-12-23 |
| Lokalnie wszystkie przeglądarki mają ten sam IP bramy Dockera | limity per IP wspólne, każda oferta daje `SUSPICIOUS_BID` (reguła wspólnego IP); opisane w `scenariusz-obrony.md` | 2026-12-23 |

## Etapy

| Etap | Status | Data |
|---|---|---|
| Projekt (dokumentacja PDF §3, OWASP, decyzje) | ZROBIONE (po `/autoplan`) | 2026-12-23 |
| E0a Szkielet | W TOKU | 2026-12-23 |
| E0b CI i łańcuch dostaw | - (wymaga repozytorium GitHub) | |
| E1 Uwierzytelnianie | - | |
| E2 MFA | - | |
| E3 RBAC i konto | - | |
| E4 Aukcje i zdjęcia | - | |
| E5 Licytacja | - | |
| E6 Zakończenie i płatność | - | |
| E7 Moderacja i dziennik | - | |
| E8 Utwardzenie i weryfikacja | - | |
| E9 Raport i obrona | - | |

## Ostatnio zrobione

| Data | Co |
|---|---|
| 2026-12-23 | `/autoplan` na planie: 94 zobowiązania przeglądu wprowadzone do `docs/`, nowe D31-D32, P41-P49, VE/VX, SD15-SD25, `scenariusz-obrony.md` |
| 2026-12-23 | `git init` lokalnie, dokumentacja na gałęzi `docs/project-plan` |
| 2026-12-23 | dokumentacja projektowa (`docs/01`-`14`, `design/`, `zrodla/`), `CLAUDE.md`, `README.md`, `.env.example`, `.env` z sekretami lokalnymi |
| 2026-12-23 | decyzje użytkownika: MFA obowiązkowe dla admina i opcjonalne dla reszty (D6), UI po angielsku (D7), przebicie + anti-sniping (D8), prywatny bucket + signed URL (D11), Caddy jako reverse proxy |

## Mapa repo

| Ścieżka | Co tu jest |
|---|---|
| `CLAUDE.md` | zasady pracy agenta |
| `README.md` | uruchomienie i konfiguracja (ścieżka startowa powstaje w E0a) |
| `.env.example` | lista zmiennych bez wartości |
| `docs/` | dokumentacja projektowa, analiza bezpieczeństwa, raport roboczy, scenariusz obrony |
| `docs/design/` | projekty funkcji: `auth`, `auctions`, `bidding`, `payments`, `uploads`, `notifications`, `admin`, `ui` |
| `docs/diagrams/` | źródła PlantUML (`przypadki-uzycia.puml`) |
| `docs/zrodla/` | streszczenia OWASP Top 10:2025, API Top 10, ASVS 5.0 |
| `BAW_zadanie_projektowe.pdf`, `GołąbEx_opis_projektu.docx` | treść zadania i opis tematu |
| `backend/`, `frontend/`, `db/`, `caddy/`, `scripts/` | powstaną w E0a |
