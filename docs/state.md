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

Dokumentacja projektowa po pełnym `/autoplan` (D1-D32, P1-P51, macierz V/VE/VX). Repozytorium na GitHubie `JudiJudi6/golabex` (publiczne, `origin`; gałęzie wypchnięte, stos PR #1-#5 czeka na scalenie):
`main` (pusty commit), `docs/project-plan` (dokumentacja), `feat/e0a-skeleton` (E0a zamknięty),
`feat/e1-auth` (od `feat/e0a-skeleton`, E1 zamknięty), `feat/e2-mfa` (od `feat/e1-auth`, E2 zamknięty),
`feat/e3-rbac` (od `feat/e2-mfa`, E3 zamknięty).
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
E3 działa: `RolesGuard` z jawnymi `@Roles` i serwerowym wymuszeniem MFA admina (D34), profil i zmiana hasła ze
step-upem, wnioski hodowcy z decyzją admina, blokada i odblokowanie użytkowników, `seed-dev` (konta), tekst wolny
przycinany na serwerze przed walidacją (D35); frontend `/account`, `/account/breeder-application`, `/admin/users`,
`/admin/applications`. Testy 2026-12-24: backend unit 54, e2e 156, frontend 44, lint i typecheck czyste. Przeszły
`/qa`, `/design-review`, `/review` (1 defekt naprawiony: D35, VX17), `/cso` (partial, bez dalszych podatności)
i `/document-release`. W bazie dev konta `/qa` E3: `qa-admin-1`, `qa-buyer-1..3`, `qa-page-4..6`, `qa-fill-1..9`
`@example.test` (syntetyczne; `qa-buyer-1` ma otwarty wniosek).

## W toku

| Sprawa | Gdzie | Stan | Dalej |
|---|---|---|---|
| E4 Aukcje i zdjęcia | gałąź `feat/e4-auctions` (od `feat/e3-rbac`), `docs/design/auctions.md` §8 i §12 | backend T1-T9 kompletny; `/plan-design-review` ekranów zrobiony (DE1-DE16, §12); frontend T10a-T10d zrobione (logika `frontend/lib`, CSP `img-src` z originem Supabase, komponenty zdjęć, katalog `/`, strona aukcji `/auctions/[id]`); gałąź **nie wypchnięta** od T9 | T10e, T10f, T10g, T11 |
| README po angielsku, bez imion i nazwisk | `README.md`, `CLAUDE.md:9`, `docs/state.md` (Znane problemy) | decyzja użytkownika 2026-12-24; zrobić **przy najbliższym pushu**; `docs/raport.md:7` (skład zespołu, PDF §8) zmieniać dopiero po pytaniu | przed `git push` |

## Następny krok

**E4: T10e** (`docs/design/auctions.md` §8, projekt w §12.5, §12.6 i stanach §12.9): `frontend/app/breeder/auctions/new/page.tsx`
(formularz szczegółów: sekcje „Pigeon” i „Listing”, pola niekontrolowane przez `useSubmit` + `formValues`, `RequireRole`
BREEDER, `parsePln` dla ceny, presety `DURATION_PRESETS`; po zapisie `router.push(withDone('/breeder/auctions/<id>/edit',
'created'))`) oraz `frontend/app/breeder/auctions/[id]/edit/page.tsx` (sekcje 1 Details: `PATCH /auctions/:id {title?,
description?}`; 2 Photos: nowy komponent `PhotoManager` z `api.postForm` (pole `photos`, 1-5 plików, ≤ 5 MB) i
`api.delete`, teksty błędów z §12.9 (`PHOTO_LIMIT` z `details {limit, existing}`, `UNSUPPORTED_IMAGE` z indeksem w
`fields photos[i]`, 413, `STORAGE_UNAVAILABLE`, `SERVICE_BUSY`, 429); 3 Publish: `PublishAction`/`CancelAction` z
`components/auction-actions.tsx`; konflikty 409 `AUCTION_HAS_BIDS`/`AUCTION_ENDED`/`AUCTION_NOT_ACTIVE` → ekran DE11).
Stan aukcji pobiera hook `useAuctionDetail` (`frontend/lib/use-auction.ts`); notki po przejściu przez `doneKey`/`withDone`
(`frontend/lib/done-notice.ts`); strona aukcji czyta już `?done=published|cancelled`.
Potem po kolei: **T10f** (`/breeder/auctions` tabela §12.7 z `GET /account/auctions`; `/admin/auctions` i
`/admin/auctions/[id]` §12.8 z `describeRevision` z `frontend/lib/revisions.ts`; w `frontend/app/admin/users/page.tsx`
tekst modala blokady: „This signs the user out of every device, stops them from signing in and blocks their live
auctions. They get an email without your reason.” i notka „Blocked <e-mail>. Their sessions were signed out and live
auctions blocked.”), **T10g** (`/qa` na przebudowanym stosie: `docker compose up -d --build`, `pnpm cli:seed-dev` daje
aukcje demo `breeder1`; 375 i 1280 px; V32, Caddy 27 MB → 413 (VE24), każdy stan §12.9; sprawdzić, że nagłówek CSP
ma origin Supabase, czyli że `process.env['SUPABASE_URL']` w `frontend/proxy.ts` jest czytane w czasie działania Next 16;
zdjęcia gołębi CC do katalogu tymczasowego, nie do repo), **T11** (`/review` + `/cso`, `08`, `09`, `12`,
`fragmenty-kodu.md`, `scenariusz-obrony.md`, `raport.md`, `state.md`, `/document-release`, `/design-review`).
Jeden commit na zadanie, opisy commitów i PR po angielsku. Przy najbliższym `git push` (zapytać użytkownika) README po
angielsku bez imion i nazwisk (wiersz w „W toku”), potem PR #6 dla `feat/e4-auctions` na `feat/e3-rbac`.
Testy e2e podmieniają `StorageService` atrapą, klucze Supabase niepotrzebne do testów. Sprawdzenie:
`pnpm --filter frontend test` (69/69 przy T10d), `pnpm --filter frontend lint`, `pnpm --filter frontend typecheck`;
backend bez zmian od T9 (unit 137, e2e 253).
Pytania do użytkownika tylko krytyczne (preferencja z 2026-12-24).

## Czeka na użytkownika

| Sprawa | Opcje / co potrzebne | Od |
|---|---|---|
| Podział prac w zespole | decyzja użytkownika 2026-12-24: najpierw cały projekt (E0b-E9), potem zespół go przejmuje do analizy i przeróbek; podział i autorstwo commitów (PDF §8) ustalane wtedy | 2026-12-23 |
| Scalanie PR #1-#5 | stos PR na GitHubie (`JudiJudi6/golabex`, publiczne): scalać po kolei #1 → #5 jako merge commit, nie squash | 2026-12-24 |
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
| E3 UI (/design-review 2026-12-24, kosmetyka): nazwa użytkownika w nagłówku w `muted` wygląda jak nieaktywny link; znak marki 28 px wysokości; komórki tabel wyrównane do góry przy przycisku 44 px; e-mail w dialogu przeglądu łamany w środku | wygląd, bez wpływu na bezpieczeństwo; `12` §3.4 | 2026-12-24 |
| Pełne e2e na Windows padało natywnym błędem Node `0xC0000409` (w Git Bash exit 127) w losowym miejscu; od E4 T7 prawie zawsze: natywny dodatek (`sharp`, wcześniej rzadziej `argon2`) załadowany w kontekście vm jednego pliku Jest psuje proces po zniszczeniu tego kontekstu (bez `sharp` 7/7 zielonych, z `sharp` 1/3) | od E4 T8 każdy plik e2e w świeżym procesie (`maxWorkers: 1`, `workerIdleMemoryLimit: '1MB'` w `backend/test/jest-e2e.config.cjs`; dalej jeden plik naraz na wspólnej bazie): 6/6 pełnych przebiegów zielonych; SD36 | 2026-12-24 |
| `/cso` E2 i E3 częściowy (limit 600 s przebiegu daily): nieprzejrzane zależności (OSV), skanery, frontend w głąb | do uzupełnienia w E8 (`--comprehensive` w CI na Linuksie) | 2026-12-24 |
| gstack 1.91 nie aktualizuje się automatycznie: nowa wersja ma błąd hooka (`question-log-hook.ts` nie buduje się w bun) | zostajemy na 1.91 do poprawki upstream; nic nie zostało zmienione | 2026-12-23 |
| Skanery `/cso` (gitleaks, OSV, semgrep, trivy) nie działają na hoście Windows; `/cso` 2026-12-23 tylko statyczny (partial) | skany zależności i sekretów przejdą do CI w E0b (Linux) i do V45 | 2026-12-23 |
| Caddy nie limituje ciała dla `/socket.io/*` i ścieżek frontu (backend i tak tnie JSON na 100 KB, Next nie ma server actions) | utwardzenie do rozważenia w E5 (WebSocket) przez wpis w D2 | 2026-12-23 |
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
| E4 Aukcje i zdjęcia | - | |
| E5 Licytacja | - | |
| E6 Zakończenie i płatność | - | |
| E7 Moderacja i dziennik | - | |
| E8 Utwardzenie i weryfikacja | - | |
| E9 Raport i obrona | - | |

## Ostatnio zrobione

| Data | Co |
|---|---|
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
| 2026-12-24 | `/plan-eng-review` E3: D34 (jawne `@Roles` na każdej trasie, reguła MFA admina po roli użytkownika z czterema wyjątkami `@AllowWithoutMfa`, moduły bez `users/` i `admin/`), poprawka D14; `admin.md` §1, §7-§10 (T1-T12, tryby awarii, macierz testów, rejestr R1-R10); `04`, `06` (`APPLICATION_NOT_PENDING`, idempotentna blokada, odblokowanie do `PENDING_VERIFICATION`), `02` §5, `05`, `12` (VE31-VE34, VX16), `09` (P60-P62), `14`, `notifications.md`, `ui.md`; zewnętrzny głos niedostępny |
| 2026-12-24 | E2 zamknięty: `/document-release` (README: status, MFA w „Pierwsze konto”, hasło admina ze stdin bez TTY, wymuszenie MFA admina w UI i `--reset-mfa` dla każdej roli; `02` nota o `LockoutService.attempt()`; `06` stan tras `/account`) |
| 2026-12-24 | E2 `/review` + `/cso` (agenty w tle, na prośbę użytkownika): atomowa blokada konta `LockoutService.attempt()` z `SELECT … FOR UPDATE` dla logowania, `mfa/verify` i step-upu, reset hasła konta z MFA nie zdejmuje blokady (D33, VE30, P59); kod spoza formatu → 400, `--reset-mfa` przy wyłączonym MFA odmawia, właściwy błąd przy wyścigu `enable`/`setup`; testy A2/A4/A5 → VE29; T9: `08`, `09` (P54-P59), `fragmenty-kodu.md` (F30-F37), `scenariusz-obrony.md`, `raport.md`, `12`; rozjazdy D3, D13, `admin.md`, `06`, `auth.md` poprawione; SD35, SD36 |
| 2026-12-24 | E2 T8: `/login/mfa` (TOTP albo kod zapasowy), `/account/security` (setup z QR, enable, kody raz z Copy/Download, disable; admin bez wyłączania), `AdminMfaGate`, klient API ponawia tylko po `UNAUTHENTICATED` (VX15); `/qa` na 375 i 1280 px: poprawione schowek, nagłówek i siatka kodów |
| 2026-12-24 | E2 T7: `backend/src/cli/create-admin.ts` (hasło ze stdin, `--reset-mfa`), `AdminAccountsService`, README „Konto administratora” |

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
| `backend/` | NestJS: `src/config` (walidacja `.env`), `src/common` (guardy z `RolesGuard`, błędy, nagłówki, logi, `after-commit.ts`, `http/` ze stronicowaniem, DTO admina i `@Trim()`), `src/auth` (kontrolery auth, MFA, konta i admina użytkowników, serwisy haseł, sesji, blokady i step-upu, tokeny, polityka haseł), `src/breeder-applications` (wnioski hodowcy, obie strony), `src/cli` (`create-admin`, `seed-dev`), `src/security-events` (zapis i agregacja), `src/mail` (transport `fetch`, szablony, limity), `src/prisma`, `src/health`, `prisma/` (schemat, migracje), `test/` (e2e, inwentarz tras) |
| `frontend/` | Next.js: `app/` (layout, strony błędów, `login`, `login/mfa`, `register`, `verify-email`, `forgot-password`, `reset-password`, `account/` z profilem, bezpieczeństwem i wnioskiem hodowcy, `admin/users`, `admin/applications`), `components/` (nagłówek, UI, ponowna weryfikacja), `lib/` (klient API, `AuthProvider`, `useSubmit`, `safeNextPath`, `url-token`; testy Jest), `proxy.ts` (CSP z nonce) |
| `db/init/01-roles.sh` | role `golabex_migrator`/`golabex_app`, bazy test/shadow |
| `caddy/Caddyfile` | routing, limity ciała, nagłówki |
| `scripts/init-env.mjs` | generowanie lokalnych sekretów (`pnpm env:init`) |
| `docker-compose.yml`, `docker-compose.override.example.yml` | stos lokalny, opcjonalny port Postgresa |
| `eslint.config.mjs` | reguły bezpieczeństwa i zakaz komentarzy dla obu pakietów |
