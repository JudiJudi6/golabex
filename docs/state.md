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

Dokumentacja projektowa po pełnym `/autoplan` (D1-D32, P1-P51, macierz V/VE/VX). Lokalne repozytorium bez remote:
`main` (pusty commit), `docs/project-plan` (dokumentacja), `feat/e0a-skeleton` (E0a zamknięty),
`feat/e1-auth` (od `feat/e0a-skeleton`, E1 zamknięty), `feat/e2-mfa` (od `feat/e1-auth`, E2 zamknięty).
E1 działa: rejestracja z potwierdzeniem e-maila, logowanie z blokadą konta, rotacja refresh z wykrywaniem reuse,
wylogowanie, reset hasła, dziennik zdarzeń z agregacją, moduł `mail` (Mailpit lokalnie); frontend: klient API,
`AuthProvider`, ekrany auth. Testy 2026-12-23: backend unit 29, e2e 64, frontend 26, lint i typecheck czyste.
Przeszły `/qa`, `/review` (poprawiony błąd wylogowania, VX14), `/cso` (partial, bez podatności) i `/document-release`.
`.env` ma wygenerowane lokalnie sekrety; klucze usług zewnętrznych puste. W bazie dev zostaje konto testowe `/qa`
`qa-1@example.test` (dane syntetyczne).
E2 działa: TOTP z szyfrowanym sekretem (AES-256-GCM) i ochroną przed powtórzeniem, kody zapasowe (HMAC),
logowanie dwuetapowe z wyzwaniem `__Host-gx_mfa`, step-up hasłem dla `setup`/`enable`/`disable`, atomowa blokada
konta wspólna dla hasła i kodu (D33), admin bez wyłączania MFA, CLI `create-admin` z `--reset-mfa`; frontend
`/login/mfa`, `/account/security`, `AdminMfaGate`. Testy 2026-12-24: backend unit 35, e2e 104, frontend 31, lint
i typecheck czyste. Przeszły `/qa`, `/review`, `/cso` (partial; dwie podatności z blokady zamknięte w D33)
i `/document-release`.
W bazie dev konta `/qa` E2: `qa-admin-26061@example.test`, `qa-admin2-26061@example.test`, `qa-buyer-26061@example.test`
(syntetyczne).

## W toku

| Sprawa | Gdzie | Stan | Dalej |
|---|---|---|---|
| E3 RBAC i konto | `docs/design/admin.md` §7-§10, D34 | plan po `/plan-eng-review` (D34, T1-T12); T1-T10 zrobione (backend E3 kompletny): `RolesGuard` (VX16, VE31), `StepUpService`, `pagination.ts`, profil i zmiana hasła (VE34), wnioski hodowcy (VE33), admin użytkowników (VE32), rejestry, `seed-dev` część E3 (VX03) | T11a-T11f zrobione (commit `de8df8d`), T11g: lint, typecheck, testy frontendu (44/44) i `/qa` zrobione (3 błędy poprawione, ocena 95 → 99, `12` §3.3); zostaje `/design-review`, potem T12 |

## Następny krok

**E3 na gałęzi `feat/e3-rbac`, dokończenie T11g, potem T12**: ekrany konta i admina są zaimplementowane i
przeszły `/qa` (2026-12-24, raport `.gstack/qa-reports/run-20261224T181736Z/`, wynik w `docs/12-weryfikacja.md`
§3.3). Następnie `/design-review` na `http://localhost:8080` przy 375 i 1280 px: `/account`, `/account/security`,
`/account/breeder-application`, `/admin/users`, `/admin/applications` wobec `docs/design/ui.md` §9.1 (konta QA:
admin z `node dist/cli/create-admin.js` z hasłem na stdin i MFA, kupujący z rejestracji i linku z Mailpit; hasła
seed są w `.env`, którego agent nie czyta). Poprawki w `frontend/`, commit, potem T12 (`/review` + `/cso`, `08`,
`09` P60-P62, `fragmenty-kodu.md`, `12`, `raport.md`, `scenariusz-obrony.md`, `/document-release`; rozważyć
odrzucanie przyczyny z samych spacji po stronie serwera). Sprawdzenie po każdej zmianie: `pnpm --filter frontend
test`, lint, typecheck; przy zmianach backendu także testy backendu.
Pytania do użytkownika tylko krytyczne (preferencja z 2026-12-24).

## Czeka na użytkownika

| Sprawa | Opcje / co potrzebne | Od |
|---|---|---|
| Podział prac w zespole | decyzja użytkownika 2026-12-24: najpierw cały projekt (E0b-E9), potem zespół go przejmuje do analizy i przeróbek; podział i autorstwo commitów (PDF §8) ustalane wtedy | 2026-12-23 |
| Repozytorium GitHub (potrzebne w E0b) | użytkownik poda URL wkrótce (2026-12-24); agent doda remote i zapyta o push | 2026-12-23 |
| Supabase (od E4) | projekt, **prywatny** bucket `pigeon-photos` (limit 5 MB, typ `image/webp`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` w `.env` | 2026-12-23 |
| Stripe test (od E6) | `STRIPE_SECRET_KEY=sk_test_…` w `.env`; sekret webhooka wypisze `pnpm stripe:secret` (D32) | 2026-12-23 |
| Resend (tylko produkcja) | lokalnie e-maile idą do Mailpit (`MAIL_TRANSPORT=mailpit`); `RESEND_API_KEY`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` potrzebne dopiero przy `MAIL_TRANSPORT=resend` | 2026-12-23 |

Wspólne klucze testowe zespół przekazuje prywatnym kanałem, nigdy przez repozytorium ani issue.

## Znane problemy

| Problem | Skutek | Od |
|---|---|---|
| Lista CVE w `10-komponenty-i-cve.md` §3 to kandydaci z wiedzy o historii komponentów, niepotwierdzeni w GHSA/NVD | nie można ich cytować w raporcie bez weryfikacji (E8) | 2026-12-23 |
| Ciasteczka `Secure` na `http://localhost` nie działają w Safari (D3) | lokalnie używać Chrome/Firefox/Edge | 2026-12-23 |
| Port 5432 na maszynie Łukasza zajęty przez lokalną usługę Postgres (Windows) | override z `DEV_DB_PORT=5433` w `.env` (wpisuje użytkownik) | 2026-12-23 |
| Build obrazu frontendu wymaga dostępu do Google Fonts (`next/font/google`) | bez sieci (awaria DNS) `docker compose build frontend` pada; SD29 | 2026-12-23 |
| `/account/security`: komunikat sukcesu z włączenia MFA zostaje nad późniejszym błędem wyłączania; wylogowanie z tej strony kończy na `/login?next=/account/security` zamiast `/` (/qa 2026-12-24, ISSUE-004, ISSUE-005, niskie) | kosmetyka, bez wpływu na bezpieczeństwo | 2026-12-24 |
| E3 UI (/qa 2026-12-24, niskie): po zatwierdzeniu lub odrzuceniu wniosku fokus wraca na `body` (wyzwalacz znika z listy); ręczne `?page=7` na `/admin/users` ląduje na stronie 1 zamiast ostatniej; przyczyna odrzucenia w tabeli ucięta (pełna w `title`) | dostępność i wygoda, bez wpływu na bezpieczeństwo; do ewentualnej poprawki przy `/design-review` | 2026-12-24 |
| Pełne e2e na Windows potrafi sporadycznie paść natywnym błędem Node `0xC0000409`, gdy wyjście idzie przez potok przy obciążonej maszynie (3 razy 2026-12-24 przy trzech równoległych agentach, 2 razy przy E3 T8 przy bezpośrednim `node … jest` z wyjściem do pliku, w Git Bash jako exit 127; przerywa w losowym miejscu, ponowienie przechodzi) | uruchomić ponownie albo zapisać wyjście do pliku zamiast potoku; SD36 | 2026-12-24 |
| `/cso` E2 częściowy (limit 600 s przebiegu daily): nieprzejrzane zależności (OSV), skanery, frontend w głąb | do uzupełnienia w E8 (`--comprehensive` w CI na Linuksie) | 2026-12-24 |
| gstack 1.91 nie aktualizuje się automatycznie: nowa wersja ma błąd hooka (`question-log-hook.ts` nie buduje się w bun) | zostajemy na 1.91 do poprawki upstream; nic nie zostało zmienione | 2026-12-23 |
| Skanery `/cso` (gitleaks, OSV, semgrep, trivy) nie działają na hoście Windows; `/cso` 2026-12-23 tylko statyczny (partial) | skany zależności i sekretów przejdą do CI w E0b (Linux) i do V45 | 2026-12-23 |
| Caddy nie limituje ciała dla `/socket.io/*` i ścieżek frontu (backend i tak tnie JSON na 100 KB, Next nie ma server actions) | utwardzenie do rozważenia w E5 (WebSocket) przez wpis w D2 | 2026-12-23 |
| Lokalnie wszystkie przeglądarki mają ten sam IP bramy Dockera | limity per IP wspólne, każda oferta daje `SUSPICIOUS_BID` (reguła wspólnego IP); opisane w `scenariusz-obrony.md` | 2026-12-23 |

## Etapy

| Etap | Status | Data |
|---|---|---|
| Projekt (dokumentacja PDF §3, OWASP, decyzje) | ZROBIONE (po `/autoplan`) | 2026-12-23 |
| E0a Szkielet | ZROBIONE (gałąź `feat/e0a-skeleton`, bez remote) | 2026-12-23 |
| E0b CI i łańcuch dostaw | - (wymaga repozytorium GitHub) | |
| E1 Uwierzytelnianie | ZROBIONE (gałąź `feat/e1-auth`, bez remote) | 2026-12-23 |
| E2 MFA | ZROBIONE (gałąź `feat/e2-mfa`, bez remote) | 2026-12-24 |
| E3 RBAC i konto | W TOKU (backend T1-T10 zrobiony, dalej T11 frontend) | 2026-12-24 |
| E4 Aukcje i zdjęcia | - | |
| E5 Licytacja | - | |
| E6 Zakończenie i płatność | - | |
| E7 Moderacja i dziennik | - | |
| E8 Utwardzenie i weryfikacja | - | |
| E9 Raport i obrona | - | |

## Ostatnio zrobione

| Data | Co |
|---|---|
| 2026-12-24 | E3 T9-T10: rejestry zdarzeń (`SEED_EXECUTED`, `ADMIN_ACTION`, `BREEDER_APPLICATION_SUBMITTED`) i szablonów opisane w `auth.md` §5 i `notifications.md`; `seed-dev` część E3 (`backend/src/cli/dev-seed.service.ts`, `seed-dev.ts`; konta `buyer1`, `buyer2`, `breeder1@example.test`, hodowca przez wniosek `APPROVED`; odmowa poza `development`/`test`, bez admina, przy słabym `SEED_DEMO_PASSWORD`); `SEED_DEMO_PASSWORD` przekazywane do kontenera backendu; aliasy `pnpm cli:create-admin`, `pnpm cli:seed-dev` (D32 p.4); README |
| 2026-12-24 | E3 T8: `/admin/users` (lista z `q`/`role`/`status`, jawne pola), `block` (warunkowy `UPDATE` z pominięciem adminów, `revokeAll(…, 'admin_block')`, `ADMIN_ACTION`, e-mail `account-blocked` bez powodu), `unblock` (`ACTIVE` albo `PENDING_VERIFICATION`), idempotencja bez zdarzeń; `06` naprawione (znak `\|` w kolumnie żądania psuł inwentarz tras) |
| 2026-12-24 | E3 T6-T7: moduł `breeder-applications` (wniosek `BUYER`, częściowy `UNIQUE` → 409, odczyt ostatniego wniosku; lista admina, `approve`/`reject` warunkowym `UPDATE … status = 'PENDING'` w jednej transakcji ze zmianą roli, `ADMIN_ACTION`, e-mail po commicie); wspólne `common/http/admin.dto.ts` (`IdParamDto`, `ReasonDto`), wzorce zwykłego tekstu w `security.constants.ts`; szablony `account-blocked`, `breeder-application-decided` |
| 2026-12-24 | E3 T2-T5: `StepUpService` wydzielony z `MfaService`; `common/http/pagination.ts` (strona 1-1000, 20 wierszy); `PATCH /account/profile` (`DISPLAY_NAME_PATTERN` w `auth.constants.ts`, inne pola → 400); `POST /account/password` (step-up liczony do blokady, polityka D5, jedna transakcja: hash + unieważnienie innych sesji + `PASSWORD_CHANGED`, e-mail `password-changed` w wariancie „others”, 5/min/IP); `assertPasswordPolicy` wspólne w `password-policy.ts`; test V20 w `mfa.e2e-spec.ts` używa dokładnie kodu z `enable` (wcześniej padał na granicy 30-sekundowego kroku) |
| 2026-12-24 | E3 T1: `RolesGuard` jako czwarty `APP_GUARD` (`common/auth/roles.guard.ts`, `roles.decorator.ts`): brak `@Roles` → 403, zła rola → 403, admin bez sesji MFA → 403 `MFA_REQUIRED` poza czterema trasami `@AllowWithoutMfa`; każde 403 → `ACCESS_DENIED`; `@Roles` na `/auth/me`, `/auth/logout`, `/account/mfa/*`; VX16 (metadane tras ↔ kolumna „Upr.” w `06`) i VE31 (`roles.e2e-spec.ts`); z T9 wcześniej: `APPLICATION_NOT_PENDING` w rejestrach (VX09 pilnował rozjazdu z `06`) |
| 2026-12-24 | `/plan-eng-review` E3: D34 (jawne `@Roles` na każdej trasie, reguła MFA admina po roli użytkownika z czterema wyjątkami `@AllowWithoutMfa`, moduły bez `users/` i `admin/`), poprawka D14; `admin.md` §1, §7-§10 (T1-T12, tryby awarii, macierz testów, rejestr R1-R10); `04`, `06` (`APPLICATION_NOT_PENDING`, idempotentna blokada, odblokowanie do `PENDING_VERIFICATION`), `02` §5, `05`, `12` (VE31-VE34, VX16), `09` (P60-P62), `14`, `notifications.md`, `ui.md`; zewnętrzny głos niedostępny |
| 2026-12-24 | E2 zamknięty: `/document-release` (README: status, MFA w „Pierwsze konto”, hasło admina ze stdin bez TTY, wymuszenie MFA admina w UI i `--reset-mfa` dla każdej roli; `02` nota o `LockoutService.attempt()`; `06` stan tras `/account`) |
| 2026-12-24 | E2 `/review` + `/cso` (agenty w tle, na prośbę użytkownika): atomowa blokada konta `LockoutService.attempt()` z `SELECT … FOR UPDATE` dla logowania, `mfa/verify` i step-upu, reset hasła konta z MFA nie zdejmuje blokady (D33, VE30, P59); kod spoza formatu → 400, `--reset-mfa` przy wyłączonym MFA odmawia, właściwy błąd przy wyścigu `enable`/`setup`; testy A2/A4/A5 → VE29; T9: `08`, `09` (P54-P59), `fragmenty-kodu.md` (F30-F37), `scenariusz-obrony.md`, `raport.md`, `12`; rozjazdy D3, D13, `admin.md`, `06`, `auth.md` poprawione; SD35, SD36 |
| 2026-12-24 | E2 T8: `/login/mfa` (TOTP albo kod zapasowy), `/account/security` (setup z QR, enable, kody raz z Copy/Download, disable; admin bez wyłączania), `AdminMfaGate`, klient API ponawia tylko po `UNAUTHENTICATED` (VX15); `/qa` na 375 i 1280 px: poprawione schowek, nagłówek i siatka kodów |
| 2026-12-24 | E2 T7: `backend/src/cli/create-admin.ts` (hasło ze stdin, `--reset-mfa`), `AdminAccountsService`, README „Konto administratora” |
| 2026-12-24 | E2 T5: logowanie dwuetapowe (wyzwanie `__Host-gx_mfa`, `POST /auth/mfa/verify` z TOTP albo kodem zapasowym, licznik zerowany dopiero po drugim składniku), claim `mfa` usunięty z access JWT; helper e2e `uniqueIp` z losowym początkiem (kolizja IP między plikami testów) |
| 2026-12-24 | E2 T2-T4, T6: szyfrowanie sekretu TOTP i HMAC kodów (V21), `LockoutService` (blokada z logowania nie rusza sesji), `/account/mfa/setup`, `enable`, `disable` z licznikiem blokady i unieważnianiem sesji, `otplib` 13.6.0 i `qrcode` 1.5.4 (`pnpm audit --prod` czysty), szablony maili MFA |
| 2026-12-24 | `/office-hours` + `/plan-eng-review` E2: wymuszenie MFA admina w `RolesGuard` (E3) zamiast `MfaGuard`, błędy step-up liczone do blokady, licznik zerowany po `mfa/verify`, `create-admin --reset-mfa`, e-maile o MFA, otplib 13 API (D6 p.8-13, P52-P53, VE25-VE28, SD32-SD34) |
| 2026-12-23 | E1 zamknięty: `/document-release` (README: pierwsze konto i Mailpit, `06` stan tras auth, `08` VX14, `02` moduł `mail`); wszystkie testy zielone |
| 2026-12-23 | E1 `/cso --diff` (statyczny, partial): brak potwierdzonych podatności; skanery nadal tylko w CI (E0b) |
| 2026-12-23 | E1 `/review`: wylogowanie po wygaśnięciu access tokenu kończy sesję (klient odświeża i powtarza logout, VX14, P51); SD27 uzupełniony o kanał czasowy forgot/resend |
| 2026-12-23 | E1 dokumentacja: statusy w `08`, `09`, `12`, `10` §2.4 i §4 (`pnpm audit`), F08-F13 i F25-F29, pokaz osoby A, SD26-SD31, `design/auth.md` §9 |
| 2026-12-23 | E1 `/qa` w przeglądarce (10 scenariuszy): naprawione gubienie e-maila wpisanego przed hydratacją (formularze niekontrolowane) i surowy błąd przy zniekształconym tokenie (VX13) |
| 2026-12-23 | E1 kod: `security-events` z agregacją, `AfterCommit`, `mail` przez `fetch`, `auth` (T1-T9), frontend auth; 64 e2e zielone |
| 2026-12-23 | `/plan-eng-review` E1: agregacja zdarzeń bez `UPDATE` (D15 p.3), e-mail przez `fetch` bez SDK Resend (D22), blokada zamraża tokeny e-mail (D29 p.3), próg części lokalnej e-maila w haśle (D5 p.2), Jest we froncie, kolejność retencji w `11` |
| 2026-12-23 | E0a `/review`: IP klienta w logach zamiast IP Caddy, `.env` z prawami 0600 (test VX02 na Linuksie), log awarii bazy w health, lint tylko kodu projektu, doprecyzowany V44; `/cso` statyczny bez podatności |
| 2026-12-23 | E0a kod: spike CSP (D18 p.5, P50), compose z segmentacją sieci, Prisma 7.9.1 (provenance), baza bezpieczeństwa API, ESLint, testy (9 unit, 13 e2e HTTP, 4 `env:init`) |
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
| `backend/` | NestJS: `src/config` (walidacja `.env`), `src/common` (guardy, błędy, nagłówki, logi, `after-commit.ts`), `src/auth` (kontroler, serwisy haseł i sesji, tokeny, polityka haseł, lista popularnych haseł), `src/security-events` (zapis i agregacja), `src/mail` (transport `fetch`, szablony, limity), `src/prisma`, `src/health`, `prisma/` (schemat, migracje), `test/` (e2e, inwentarz tras) |
| `frontend/` | Next.js: `app/` (layout, strony błędów, `login`, `register`, `verify-email`, `forgot-password`, `reset-password`), `components/` (nagłówek, UI, ponowna weryfikacja), `lib/` (klient API, `AuthProvider`, `useSubmit`, `safeNextPath`, `url-token`; testy Jest), `proxy.ts` (CSP z nonce) |
| `db/init/01-roles.sh` | role `golabex_migrator`/`golabex_app`, bazy test/shadow |
| `caddy/Caddyfile` | routing, limity ciała, nagłówki |
| `scripts/init-env.mjs` | generowanie lokalnych sekretów (`pnpm env:init`) |
| `docker-compose.yml`, `docker-compose.override.example.yml` | stos lokalny, opcjonalny port Postgresa |
| `eslint.config.mjs` | reguły bezpieczeństwa i zakaz komentarzy dla obu pakietów |
