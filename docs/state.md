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

E0a, E1, E2, E3, E4 i E5 zamknięte, E6 w toku. Repozytorium `JudiJudi6/golabex` (publiczne); PR #1-#6 scalone do `main`,
PR #7 (E5) czeka na scalenie. E6 jest na lokalnej gałęzi `feat/e6-payments` od `feat/e5-bidding` (lokalna gałąź `main` jest nieaktualna).
Działa: rejestracja, logowanie z blokadą konta, MFA, role, konto, wnioski hodowcy, panel admina, katalog, aukcje ze zdjęciami
(Supabase), licytacja na żywo z historią ofert, „My bids” i e-mailem o przebiciu. Nie ma jeszcze zamykania aukcji ani płatności.
Testy 2026-12-25: backend unit 189, e2e 311, frontend 115; lint i typecheck czyste. E5 przeszło `/qa`, `/design-review`, `/cso`
(częściowy) i `/review` (niepełny): `12` §3.6. Zmiany z przeglądu: D39 (P68) i limit `join` per IP (P69).
Konta w bazie dev (syntetyczne, `@example.test`): `qa-e4-breeder-0f7c8`, `qa-e4-buyer-0f7c8`, `qa-e4-admin-0f7c8` oraz
starsze `qa-*`; hasła nie są zapisane w repozytorium, do nowych testów najprościej założyć nowe konta.

## W toku

| Sprawa | Gdzie | Stan | Dalej |
|---|---|---|---|
| E6 zakończenie i płatność | gałąź `feat/e6-payments`, `design/payments.md` §8-§13 | przegląd inżynierski zrobiony (R1-R11, D40), kod nierozpoczęty | T1 z `design/payments.md` §9 |

## Następny krok

E6 T1: harmonogram i zamykanie aukcji (`design/payments.md` §1, §9), test V25 i VE02. Potem kolejne zadania z §9.
Klucza Stripe nie potrzebują testy; od T3 bez `STRIPE_SECRET_KEY` i `STRIPE_WEBHOOK_SECRET` backend nie startuje (R10).
`/review` i `/cso` obowiązkowe. E6 dokańcza wiersze W TOKU w `12`: V03, V05, V25-V28, VE02, VE05, VX08 (`myPayment`).

Testy e2e potrzebują portu Postgresa na hoście:
`docker compose -f docker-compose.yml -f docker-compose.override.example.yml up -d` (samo `docker compose up` odtworzy kontener bez portu).
Jeden commit na zadanie, po angielsku. Pytania do użytkownika tylko krytyczne (preferencja z 2026-12-24).

## Czeka na użytkownika

| Sprawa | Opcje / co potrzebne | Od |
|---|---|---|
| Podział prac w zespole | decyzja użytkownika 2026-12-24: najpierw cały projekt (E0b-E9), potem zespół go przejmuje do analizy i przeróbek; podział i autorstwo commitów (PDF §8) ustalane wtedy | 2026-12-23 |
| Nazwiska zespołu w `docs/raport.md` | PDF §8 wymaga składu zespołu, a repozytorium jest publiczne: zostawić w repo czy wpisać dopiero do `.docx` | 2026-12-24 |
| Stripe test (od E6 T3) | `STRIPE_SECRET_KEY=sk_test_…` w `.env`; sekret webhooka wypisze `pnpm stripe:secret` (D32) | 2026-12-23 |
| Scalenie PR #7 (E5) | scala użytkownik | 2026-12-25 |
| Resend (tylko produkcja) | lokalnie e-maile idą do Mailpit (`MAIL_TRANSPORT=mailpit`); `RESEND_API_KEY`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` potrzebne dopiero przy `MAIL_TRANSPORT=resend` | 2026-12-23 |

Wspólne klucze testowe zespół przekazuje prywatnym kanałem, nigdy przez repozytorium ani issue.

## Znane problemy

| Problem | Skutek | Od |
|---|---|---|
| Lista CVE w `10-komponenty-i-cve.md` §3 to kandydaci z wiedzy o historii komponentów, niepotwierdzeni w GHSA/NVD | nie można ich cytować w raporcie bez weryfikacji (E8) | 2026-12-23 |
| Ciasteczka `Secure` na `http://localhost` nie działają w Safari (D3) | lokalnie używać Chrome/Firefox/Edge | 2026-12-23 |
| Port 5432 na maszynie deweloperskiej zajęty przez lokalną usługę Postgres (Windows) | override z `DEV_DB_PORT=5433` w `.env` (wpisuje użytkownik) | 2026-12-23 |
| Build obrazu frontendu wymaga dostępu do Google Fonts (`next/font/google`) | bez sieci (awaria DNS) `docker compose build frontend` pada; SD29 | 2026-12-23 |
| `/account/security`: komunikat sukcesu z włączenia MFA zostaje nad późniejszym błędem wyłączania; wylogowanie z tej strony kończy na `/login?next=/account/security` zamiast `/` (/qa 2026-12-24, ISSUE-004, ISSUE-005, niskie) | kosmetyka, bez wpływu na bezpieczeństwo | 2026-12-24 |
| E3 UI (/qa 2026-12-24, niskie): po zatwierdzeniu lub odrzuceniu wniosku fokus wraca na `body` (wyzwalacz znika z listy); przyczyna odrzucenia w tabeli ucięta (pełna w `title`) | dostępność i wygoda, bez wpływu na bezpieczeństwo; do ewentualnej poprawki przy `/design-review` | 2026-12-24 |
| E3 UI (/design-review 2026-12-24, kosmetyka): nazwa użytkownika w nagłówku w `muted` wygląda jak nieaktywny link; komórki tabel wyrównane do góry przy przycisku 44 px; e-mail w dialogu przeglądu łamany w środku | wygląd, bez wpływu na bezpieczeństwo; `12` §3.4 | 2026-12-24 |
| Pełne e2e na Windows padało natywnym błędem Node `0xC0000409` (w Git Bash exit 127) w losowym miejscu; od E4 T7 prawie zawsze: natywny dodatek (`sharp`, wcześniej rzadziej `argon2`) załadowany w kontekście vm jednego pliku Jest psuje proces po zniszczeniu tego kontekstu (bez `sharp` 7/7 zielonych, z `sharp` 1/3) | od E4 T8 każdy plik e2e w świeżym procesie (`maxWorkers: 1`, `workerIdleMemoryLimit: '1MB'` w `backend/test/jest-e2e.config.cjs`; dalej jeden plik naraz na wspólnej bazie): 6/6 pełnych przebiegów zielonych; SD36 | 2026-12-24 |
| `/review` E4 niepełny: bez osobnych recenzentów (agenci tylko na prośbę użytkownika) i bez porównania z listą zadań planu | przegląd zrobił sam autor kodu; pełny przebieg do rozważenia w E8 | 2026-12-25 |
| `/review` E5 zrobił sam autor kodu (bez niezależnego recenzenta, skan bramek gstacka nie działa na binarnych PDF/DOCX), a `/cso` E5 był częściowy i bez `--recheck` po poprawce | drugi przebieg do rozważenia w E8 | 2026-12-25 |
| Zakończona aukcja ma w „My bids” nadal „Leading”, bo nic jej jeszcze nie zamyka | znika z zamykaniem aukcji w E6 | 2026-12-25 |
| Pierwsza oferta złożona w innej karcie jest w historii „Bidder N” zamiast „You” do odświeżenia (/qa E5, niskie) | kosmetyka | 2026-12-25 |
| „My auctions”: kolumna „Ends” pokazuje planowany koniec także dla zablokowanej aukcji | kosmetyka | 2026-12-25 |
| `/cso` E2 i E3 częściowy (limit 600 s przebiegu daily): nieprzejrzane zależności (OSV), skanery, frontend w głąb | do uzupełnienia w E8 (`--comprehensive` w CI na Linuksie) | 2026-12-24 |
| gstack 1.91 nie aktualizuje się automatycznie: nowa wersja ma błąd hooka (`question-log-hook.ts` nie buduje się w bun) | zostajemy na 1.91 do poprawki upstream; nic nie zostało zmienione | 2026-12-23 |
| Skanery `/cso` (gitleaks, OSV, semgrep, trivy) nie działają na hoście Windows; `/cso` 2026-12-23 tylko statyczny (partial) | skany zależności i sekretów przejdą do CI w E0b (Linux) i do V45 | 2026-12-23 |
| Lokalnie wszystkie przeglądarki mają ten sam IP bramy Dockera | limity per IP wspólne, każda oferta daje `SUSPICIOUS_BID` (reguła wspólnego IP); opisane w `scenariusz-obrony.md` | 2026-12-23 |

## Etapy

| Etap | Status | Data |
|---|---|---|
| Projekt (dokumentacja PDF §3, OWASP, decyzje) | ZROBIONE (po `/autoplan`) | 2026-12-23 |
| E0a Szkielet | ZROBIONE (gałąź `feat/e0a-skeleton`, PR #2) | 2026-12-23 |
| E0b CI i łańcuch dostaw | - (repozytorium GitHub już jest: `JudiJudi6/golabex`) | |
| E1 Uwierzytelnianie | ZROBIONE (gałąź `feat/e1-auth`, PR #3) | 2026-12-23 |
| E2 MFA | ZROBIONE (gałąź `feat/e2-mfa`, PR #4) | 2026-12-24 |
| E3 RBAC i konto | ZROBIONE (gałąź `feat/e3-rbac`, PR #5) | 2026-12-24 |
| E4 Aukcje i zdjęcia | ZROBIONE (gałąź `feat/e4-auctions`, PR #6) | 2026-12-25 |
| E5 Licytacja | ZROBIONE (gałąź `feat/e5-bidding`, PR #7) | 2026-12-25 |
| E6 Zakończenie i płatność | W TOKU (gałąź `feat/e6-payments`) | |
| E7 Moderacja i dziennik | - | |
| E8 Utwardzenie i weryfikacja | - | |
| E9 Raport i obrona | - | |

## Ostatnio zrobione

| Data | Co |
|---|---|
| 2026-12-25 | E6: przegląd inżynierski `design/payments.md` (14 ustaleń, R1-R11, D40, uzupełnienia D12, D28, D29, P70, SD41) |
| 2026-12-25 | E5 zamknięty (T10): `/qa` w dwóch przeglądarkach, `/design-review`, `/review` (stan płatności w publicznym `status`, D39, P68), `/cso` (limit `join` per IP, P69, SD40), dokumentacja |
| 2026-12-25 | E5 T8-T9 (frontend): `BidPanel`, `BidForm`, `BidHistory`, `use-live-auction.ts`, `/account/bids` |
| 2026-12-25 | E5 T1-T7 (backend): moduły `bids` i `realtime`, throttler `user` (D38), e-mail `outbid`, `SUSPICIOUS_BID`, `seed-dev --ending-in` |
| 2026-12-25 | E4 zamknięty (T11): `/review` (wyścig publikacji z blokadą konta P65, `null` w edycji P66), `/cso` (limit slotów uploadu na użytkownika P67, SD39), test V33 na surowy SQL, `/design-review` (dwie poprawki), `08`, `09`, `12`, `fragmenty-kodu.md`, `scenariusz-obrony.md`, `raport.md`; README po angielsku |
| 2026-12-25 | E4 T10e-T10f (frontend): `/breeder/auctions/new`, `/breeder/auctions/[id]/edit` (`PhotoManager`, ekran blokady DE11), `/breeder/auctions`, `/admin/auctions`, `/admin/auctions/[id]`; `auction-form.ts`, `photo-upload.ts`, `titleFromHistory` z testami; tekst modala blokady użytkownika |
| 2026-12-24 | E4 T10a-T10d (frontend): `money.ts`, `auction-time.ts`, `auctions.ts`, `revisions.ts`, `catalog-query.ts` z testami; `api-client` z `postForm`/`delete`; CSP `img-src` z originem `SUPABASE_URL` (`lib/csp.ts`, `photoOrigin` odrzuca hosty spoza `[a-z0-9.-]`); `AuctionImage`, `PhotoPlaceholder`, `AuctionCard`; katalog `/` z filtrami w adresie; strona aukcji z galerią, licznikiem wg `serverNow`, blokiem właściciela i dialogami publikacji/anulowania; nawigacja BREEDER i ADMIN (Auctions) |
| 2026-12-24 | E4 T9: `seed-dev` dodaje siedem aukcji demo `breeder1` (szkic, trzy aktywne, bez ofert, anulowana, zablokowana) z historią zmian, idempotentnie; README; e2e każdy plik w osobnym procesie (SD36, commit `6333b64`) |
| 2026-12-24 | E4 T8: `GET /account/auctions` (własne, także `DRAFT`, `payment: null`), `GET /admin/auctions` (wszystkie statusy, `q` po tytule/obrączce, okładka tylko dla aukcji widocznych dla admina) i `/:id/revisions`; blokada konta przełącza jego `ACTIVE` na `BLOCKED` w tej samej transakcji (R9, `seller-block.ts`), `blockedAuctions` w `ADMIN_ACTION`; e2e `auction-lists.e2e-spec.ts` ×10 |
| 2026-12-24 | E4 T7: `POST /auctions/:id/photos` (multipart tylko na tej trasie, `FilesInterceptor` po guardach, `UserThrottlerGuard` 20/h/użytkownik, `UploadSlotInterceptor` 2 naraz, `image.ts`: sygnatura + `sharp` → WebP bez metadanych, 25 Mpx), wszystko albo nic z ponownym liczeniem pod blokadą, `DELETE /:id/photos/:photoId` z usunięciem obiektu po commicie; `sharp` 0.35.6 i `@types/multer` w `10` (multer 2.5.0, libwebp 1.6.0: CVE nie dotyczą wersji); `createApp(…, customize)` do podmiany providerów; e2e 242/242, unit 134/134 |
| 2026-12-24 | E3 zamknięty (T12): `/review` (tekst wolny przycinany na serwerze, D35, VX17, P63), `/cso --diff` (partial, bez dalszych podatności), `08` (A01 #2, #3, #5, #7, #11, #12, #17, A05 #4), `09` (P63, indeks P41-P63), `fragmenty-kodu.md` (F41, F42, indeks F38-F42), `12` (V02, V20, VX17), `raport.md` §E3, `scenariusz-obrony.md` (osoba C: RBAC, MFA admina, blokada, wnioski, VX17); `/document-release`; e2e 156/156 |
| 2026-12-24 | E3 T9-T10: rejestry zdarzeń (`SEED_EXECUTED`, `ADMIN_ACTION`, `BREEDER_APPLICATION_SUBMITTED`) i szablonów opisane w `auth.md` §5 i `notifications.md`; `seed-dev` część E3 (`backend/src/cli/dev-seed.service.ts`, `seed-dev.ts`; konta `buyer1`, `buyer2`, `breeder1@example.test`, hodowca przez wniosek `APPROVED`; odmowa poza `development`/`test`, bez admina, przy słabym `SEED_DEMO_PASSWORD`); `SEED_DEMO_PASSWORD` przekazywane do kontenera backendu; aliasy `pnpm cli:create-admin`, `pnpm cli:seed-dev` (D32 p.4); README |
| 2026-12-24 | E3 T8: `/admin/users` (lista z `q`/`role`/`status`, jawne pola), `block` (warunkowy `UPDATE` z pominięciem adminów, `revokeAll(…, 'admin_block')`, `ADMIN_ACTION`, e-mail `account-blocked` bez powodu), `unblock` (`ACTIVE` albo `PENDING_VERIFICATION`), idempotencja bez zdarzeń; `06` naprawione (znak `\|` w kolumnie żądania psuł inwentarz tras) |
| 2026-12-24 | E3 T6-T7: moduł `breeder-applications` (wniosek `BUYER`, częściowy `UNIQUE` → 409, odczyt ostatniego wniosku; lista admina, `approve`/`reject` warunkowym `UPDATE … status = 'PENDING'` w jednej transakcji ze zmianą roli, `ADMIN_ACTION`, e-mail po commicie); wspólne `common/http/admin.dto.ts` (`IdParamDto`, `ReasonDto`), wzorce zwykłego tekstu w `security.constants.ts`; szablony `account-blocked`, `breeder-application-decided` |
| 2026-12-24 | E3 T2-T5: `StepUpService` wydzielony z `MfaService`; `common/http/pagination.ts` (strona 1-1000, 20 wierszy); `PATCH /account/profile` (`DISPLAY_NAME_PATTERN` w `auth.constants.ts`, inne pola → 400); `POST /account/password` (step-up liczony do blokady, polityka D5, jedna transakcja: hash + unieważnienie innych sesji + `PASSWORD_CHANGED`, e-mail `password-changed` w wariancie „others”, 5/min/IP); `assertPasswordPolicy` wspólne w `password-policy.ts`; test V20 w `mfa.e2e-spec.ts` używa dokładnie kodu z `enable` (wcześniej padał na granicy 30-sekundowego kroku) |
| 2026-12-24 | E3 T1: `RolesGuard` jako czwarty `APP_GUARD` (`common/auth/roles.guard.ts`, `roles.decorator.ts`): brak `@Roles` → 403, zła rola → 403, admin bez sesji MFA → 403 `MFA_REQUIRED` poza czterema trasami `@AllowWithoutMfa`; każde 403 → `ACCESS_DENIED`; `@Roles` na `/auth/me`, `/auth/logout`, `/account/mfa/*`; VX16 (metadane tras ↔ kolumna „Upr.” w `06`) i VE31 (`roles.e2e-spec.ts`); z T9 wcześniej: `APPLICATION_NOT_PENDING` w rejestrach (VX09 pilnował rozjazdu z `06`) |

## Mapa repo

| Ścieżka | Co tu jest |
|---|---|
| `CLAUDE.md` | zasady pracy agenta |
| `README.md` | uruchomienie i konfiguracja (po angielsku) |
| `.env.example` | lista zmiennych bez wartości |
| `docs/` | dokumentacja projektowa, analiza bezpieczeństwa, raport roboczy, scenariusz obrony |
| `docs/design/` | projekty funkcji: `auth`, `auctions`, `bidding`, `payments`, `uploads`, `notifications`, `admin`, `ui` |
| `docs/diagrams/` | źródła PlantUML (`przypadki-uzycia.puml`) |
| `docs/zrodla/` | streszczenia OWASP Top 10:2025, API Top 10, ASVS 5.0 |
| `BAW_zadanie_projektowe.pdf`, `GołąbEx_opis_projektu.docx` | treść zadania i opis tematu |
| `backend/` | NestJS: `src/config` (walidacja `.env`), `src/common` (guardy z `RolesGuard`, błędy, nagłówki, logi, `after-commit.ts`, `http/` ze stronicowaniem, DTO admina i `@Trim()`), `src/auth` (kontrolery auth, MFA, konta i admina użytkowników, serwisy haseł, sesji, blokady i step-upu, tokeny, polityka haseł), `src/breeder-applications` (wnioski hodowcy, obie strony), `src/auctions` (aukcje, zdjęcia, storage, widoczność, blokada aukcji sprzedawcy), `src/bids` (składanie ofert, reguły, historia, podejrzane oferty), `src/realtime` (gateway WebSocket tylko do odczytu), `src/cli` (`create-admin`, `seed-dev`), `src/security-events` (zapis i agregacja), `src/mail` (transport `fetch`, szablony, limity), `src/prisma`, `src/health`, `prisma/` (schemat, migracje), `test/` (e2e, inwentarz tras) |
| `frontend/` | Next.js: `app/` (layout, strony błędów, `login`, `login/mfa`, `register`, `verify-email`, `forgot-password`, `reset-password`, `account/` z profilem, bezpieczeństwem i wnioskiem hodowcy, `(buying)/account/bids`, `admin/users`, `admin/applications`, `admin/auctions`, `auctions/[id]`, `breeder/auctions`), `components/` (nagłówek, UI, ponowna weryfikacja, blok oferty i historia), `lib/` (klient API, `AuthProvider`, `useSubmit`, `safeNextPath`, `url-token`, `useLiveAuction`, `bidding`; testy Jest), `proxy.ts` (CSP z nonce) |
| `db/init/01-roles.sh` | role `golabex_migrator`/`golabex_app`, bazy test/shadow |
| `caddy/Caddyfile` | routing, limity ciała, nagłówki |
| `scripts/init-env.mjs` | generowanie lokalnych sekretów (`pnpm env:init`) |
| `docker-compose.yml`, `docker-compose.override.example.yml` | stos lokalny, opcjonalny port Postgresa |
| `eslint.config.mjs` | reguły bezpieczeństwa i zakaz komentarzy dla obu pakietów |
