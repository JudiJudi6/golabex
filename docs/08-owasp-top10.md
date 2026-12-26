# 08 - Analiza OWASP Top 10:2025

Wymaganie: PDF §5. Dla każdej kategorii: znaczenie w kontekście GołąbEx, potencjalne zagrożenia, przyjęte
rozwiązania projektowe (**P**), programistyczne (**K**) i konfiguracyjne (**C**), uzasadnienie elementów
„nie dotyczy”. Źródło: https://top10.owasp.org/2025/ (streszczenie: `zrodla/owasp-top10-2025.md`).

**Status** każdego wiersza: `PLAN` → `ZROBIONE` (z odnośnikiem do kodu i testu) / `NIE DOTYCZY` (z uzasadnieniem)
/ `DŁUG` (→ `13-dlug-bezpieczenstwa.md`). Stwierdzenie „zabezpieczone” bez odnośnika do kodu i testu nie trafia
do raportu (PDF §5: „Stwierdzenia … należy uzasadnić na podstawie tych elementów”).

Identyfikatory T.. → `07-model-zagrozen.md`, D.. → `decisions.md`, P.. → `09-katalog-podatnosci.md`.

---

## A01:2025 - Broken Access Control

**Znaczenie w GołąbEx: krytyczne.** Cztery role, zasoby z właścicielem (aukcje, oferty, płatności, wnioski),
funkcje administratora. Od 2025 obejmuje też SSRF (CWE-918) i CSRF (CWE-352).
**Zagrożenia:** T08, T11, T14, T20, T21, T24, T26, T32, T36; MUC2, MUC3, MUC8, MUC10.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | deny by default: globalny `JwtAuthGuard`, wyjątki tylko przez `@Public()` | K | D14 | ZROBIONE | `backend/src/common/auth/jwt-auth.guard.ts` (JWT → sesja z użytkownikiem jednym zapytaniem), `app.module.ts`; `http-baseline.e2e-spec.ts` D14, `route-inventory.e2e-spec.ts` D14 (każda niepubliczna trasa → 401) |
| 2 | `RolesGuard`: brak `@Roles` na chronionym endpoincie = 403 | K | D14, D34 | ZROBIONE | `backend/src/common/auth/roles.guard.ts` (`roles_missing` → 403 `FORBIDDEN` + `ACCESS_DENIED`), `roles.decorator.ts` (`Roles`, `ALL_ROLES`); `backend/test/roles.e2e-spec.ts` VE31, `route-inventory.e2e-spec.ts` VX16 (każda trasa spoza `@Public()` ma `@Roles` zgodne z `06`); P62 |
| 3 | rola i status z bazy przy każdym żądaniu (zmiana działa natychmiast) | P/K | D3 | ZROBIONE | `jwt-auth.guard.ts` (rola, status i `mfa` z wiersza sesji i użytkownika); `backend/test/auth.e2e-spec.ts` V08 (blokada → 401), `breeder-applications.e2e-spec.ts` VE33 (zatwierdzenie → `BREEDER` w tej samej sesji) |
| 4 | warunek właściciela w zapytaniu (`where: { id, sellerId }`), 404 dla cudzego | K | D14 | ZROBIONE | `backend/src/auctions/editable-auction.ts` (`lockEditableAuction`), `auctions.service.ts` (`publish`, `ownAuctions`); `backend/test/auctions.e2e-spec.ts`, `photos.e2e-spec.ts`, `auction-lists.e2e-spec.ts` V03; płatności: `checkout.service.ts` (`prepare`: obcy i sprzedawca → 404), `won-auctions.service.ts`; `checkout.e2e-spec.ts`, `won-auctions.e2e-spec.ts` V03; P04, F16, F21 |
| 5 | tożsamość tylko z sesji (`@CurrentUser()`), brak `userId` w DTO | K | D14, D17 | ZROBIONE (trasy E1-E7) | `backend/src/common/auth/auth-user.ts` (`CurrentUser`); DTO bez `userId`: `auth.dto.ts` (`CurrentPasswordDto`, `MfaEnableDto`, `MfaDisableDto`, `MfaVerifyDto`, `ProfileDto`, `PasswordChangeDto`), `breeder-applications.dto.ts` (`BreederApplicationDto`); profil, hasło i wniosek zawsze dla `@CurrentUser()` (`account.controller.ts`, `breeder-applications.controller.ts`); `backend/test/mfa.e2e-spec.ts` VE28, `account.e2e-spec.ts` V04 |
| 6 | reguły biznesowe jako kontrola dostępu: hodowca nie licytuje swoich, admin nie handluje | P/K | D8, D13 | ZROBIONE | `auctions.controller.ts` (`@Roles('BREEDER')`), `bids.controller.ts` (`@Roles('BUYER', 'BREEDER')`), `place-bid.ts` (`OWN_AUCTION`); `auctions.e2e-spec.ts`, `photos.e2e-spec.ts` VX16, `bids.e2e-spec.ts` V22 |
| 7 | brak nadawania roli `ADMIN` przez API; admin nie zmienia siebie | P | D13 | ZROBIONE | `backend/src/cli/create-admin.ts`, `admin-accounts.service.ts` (`createAdmin`; `block`/`unblock` z `role: { not: ADMIN }` w `WHERE`, więc ani inny admin, ani on sam → 403); zatwierdzenie wniosku zmienia tylko `BUYER` → `BREEDER` (`breeder-applications.service.ts` `decide`); `backend/test/admin-cli.e2e-spec.ts` VE27, `admin-users.e2e-spec.ts` VE32, `route-inventory.e2e-spec.ts` D14 |
| 8 | CSRF: `SameSite=Strict`, OriginGuard, tylko JSON | K/C | D4 | ZROBIONE | `origin.guard.ts`, `json-only.middleware.ts`, `auth.cookies.ts` (`SameSite=Strict`); `http-baseline.e2e-spec.ts` D4, VE17; `backend/test/auth.e2e-spec.ts` V06 |
| 9 | brak CORS (jeden origin przez Caddy) | C | D2 | ZROBIONE | brak `enableCors`; `backend/test/auth.e2e-spec.ts` V12 |
| 10 | zdjęcia przez signed URL tylko dla aukcji widocznych dla żądającego | K | D11 | ZROBIONE | `auctions.service.ts` (`detail`, `adminAuctions`: podpis dopiero po `canViewAuction`), `storage.service.ts` (ważność 5 min, prywatny bucket); `auctions.e2e-spec.ts` VX19, `can-view-auction.spec.ts` VE13; okno po blokadzie: SD38 |
| 11 | test e2e: każda trasa bez `@Public()` zwraca 401 bez sesji; macierz ról z `04-rbac.md` | K | D14 | ZROBIONE | `backend/test/route-inventory.e2e-spec.ts` D14 (401 bez sesji), VX16 (role każdej trasy = kolumna „Upr.” w `06`); `roles.e2e-spec.ts` VE31 (kupujący i hodowca na trasach admina → 403); pełna macierz V02 w testach tras E3-E7 (`12` V02) |
| 12 | odmowy dostępu logowane jako `ACCESS_DENIED` | K | D15 | ZROBIONE | `jwt-auth.guard.ts` (zły podpis JWT, agregowane per IP), `roles.guard.ts` (`deny`: powód `roles_missing`/`role`/`mfa_required` i trasa); `backend/test/auth.e2e-spec.ts` V07, `roles.e2e-spec.ts` VE31 |
| 13 | throttling API (ogranicza automatyczne zgadywanie zasobów) | C | D30 | ZROBIONE (globalny 100/min/IP; limity tras w E1+) | `ip-throttler.guard.ts`, `security.constants.ts`; `backend/test/http-baseline.e2e-spec.ts` VX09 |
| 14 | SSRF (CWE-918) | - | - | NIE DOTYCZY | aplikacja nie pobiera zasobów z adresów od użytkownika; hosty Stripe/Resend/Supabase stałe z konfiguracji; przegląd kodu 2026-12-26: jedyne wywołania `fetch` w backendzie to `storage.service.ts` i `mail.service.ts`, `axios` i `http.request` nie ma |
| 15 | path traversal (CWE-22) | K | D11 | ZROBIONE | `photos.service.ts` (`uploadAll`: `auctionId` + `randomUUID()`), brak odczytu plików po nazwie od klienta; `photos.e2e-spec.ts` V29 (`../../x.webp`); P20 |
| 16 | listowanie katalogów, `.git`, pliki kopii w web root | C | D2 | ZROBIONE | `caddy/Caddyfile` bez `file_server`, `.dockerignore` (przegląd konfiguracji); Caddy nie serwuje plików z dysku poza buildem Next; obraz bez `.git` (`.dockerignore`) |
| 17 | trasy admina wymagają sesji po MFA: `@Roles('ADMIN')` bez `sessions.mfa = true` → 403 `MFA_REQUIRED` | P/K | D6 p.1, p.8, D34 | ZROBIONE | `backend/src/common/auth/roles.guard.ts` (reguła po roli użytkownika na każdej trasie z `@Roles`, cztery wyjątki `@AllowWithoutMfa()`), `admin-users.controller.ts`, `admin-breeder-applications.controller.ts` (`@Roles('ADMIN')`); `sessions.mfa` czytane z bazy (`jwt-auth.guard.ts`); przekierowanie w UI to tylko UX (`frontend/lib/auth-routing.ts`, `frontend/components/admin-mfa-gate.tsx`); `backend/test/roles.e2e-spec.ts` VE31, `route-inventory.e2e-spec.ts` VX16, `frontend/lib/auth-routing.test.ts` VX15; P60 |
| 18 | administrator nie wyłączy MFA przez API; odzyskanie tylko przez CLI z dostępem do kontenera | P/K | D6 p.6, p.11 | ZROBIONE | `backend/src/auth/mfa.service.ts` (`disable`: rola `ADMIN` → 403 `FORBIDDEN` przed sprawdzeniem hasła), `backend/src/auth/admin-accounts.service.ts` (`resetMfa`), `backend/src/cli/create-admin.ts` (`--reset-mfa`); `backend/test/mfa.e2e-spec.ts` VE29 (admin → `FORBIDDEN`), `backend/test/admin-cli.e2e-spec.ts` VE27 |
| 19 | stan płatności zakończonej aukcji tylko dla stron transakcji i admina | K | D39 | ZROBIONE | `backend/src/auctions/can-view-auction.ts` (`visibleStatus`, `publicStatus`); VX08 w `can-view-auction.spec.ts`, `auctions.e2e-spec.ts`, `bids.e2e-spec.ts`; P68, F45 |

## A02:2025 - Security Misconfiguration

**Znaczenie: wysokie.** Wiele elementów konfiguracji: Caddy, Next, Nest, Postgres, Docker, ciasteczka, CSP,
Swagger, zmienne środowiskowe. OWASP 2025: 100% testowanych aplikacji miało jakąś błędną konfigurację.
**Zagrożenia:** T22, T23, T25, T34.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | walidacja `.env` przy starcie, brak wartości domyślnych dla sekretów | K | D19 | ZROBIONE | `backend/src/config/app-config.ts`, `main.ts`; `app-config.spec.ts` V38, VX01 |
| 2 | nagłówki: helmet w API, CSP z nonce w Next, wspólne w Caddy; brak `X-Powered-By` | C | D18, D2 | ZROBIONE | `security-headers.ts`, `frontend/proxy.ts` + `frontend/lib/csp.ts`, `caddy/Caddyfile`; `backend/test/http-baseline.e2e-spec.ts` V41; spike CSP `/browse` (D18 p.5) |
| 3 | ciasteczka `HttpOnly`, `Secure`, `SameSite=Strict`, prefiksy `__Host-`/`__Secure-` | C | D3 | ZROBIONE | `backend/src/auth/auth.cookies.ts` (także `setMfaChallengeCookie`: `__Host-gx_mfa`, 5 min), `auth.constants.ts`; `backend/test/auth.e2e-spec.ts` V06, `backend/test/mfa.e2e-spec.ts` V20 (atrybuty ciasteczka wyzwania) |
| 4 | Swagger tylko poza produkcją | C | D20 | ZROBIONE | `backend/src/app.setup.ts`; `backend/test/http-baseline.e2e-spec.ts` V39 |
| 5 | globalny filtr wyjątków: brak stack trace i szczegółów w odpowiedziach | K | D19 | ZROBIONE | `all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` V34 |
| 6 | kontenery: non-root, read-only, `cap_drop: ALL`, `no-new-privileges`, limity | C | D25 | ZROBIONE | `docker-compose.yml` (`x-hardening`), Dockerfile; V44 ręcznie |
| 7 | segmentacja: sieć `data` `internal`, Postgres bez publicznego portu, tylko Caddy publikuje | C | D25, D16 | ZROBIONE | `docker-compose.yml` (`networks`), `docker-compose.prod.yml` (tylko 80 i 443); VX12, VX27 ręcznie |
| 8 | najmniejsze uprawnienia w bazie (migrator vs app) | C | D16 | ZROBIONE | `db/init/01-roles.sh`, migracja `grants`; `backend/test/database-roles.e2e-spec.ts` VX11 |
| 9 | `trust proxy` = 1 (IP tylko z nagłówka ustawionego przez Caddy) | C | D30 | ZROBIONE | `backend/src/app.setup.ts`; `clientIp` w logu sprawdzony ręcznie 2026-12-23 |
| 10 | brak kont domyślnych, seed dev zablokowany w produkcji | P | D13 | ZROBIONE | `backend/src/cli/create-admin.ts`, `dev-seed.service.ts` (odmowa poza `development`/`test`); `dev-seed.service.spec.ts` VX03, `admin-cli.e2e-spec.ts` VE27; P31 |
| 11 | minimalna platforma: obrazy alpine, wieloetapowe, tylko artefakty produkcyjne, bez npm, corepack i yarn | C | D25, D50 | ZROBIONE | `backend/Dockerfile` (`runtime`, `migrate`), `frontend/Dockerfile` (standalone, `pnpm deploy --prod`); VX28 (lokalnie i w `ci.yml`), P79 |
| 12 | XXE (CWE-611, CWE-776) | - | - | NIE DOTYCZY | aplikacja nie przyjmuje ani nie parsuje XML; SVG odrzucane przy uploadzie |
| 13 | weryfikacja konfiguracji: test e2e nagłówków i ciasteczek, skan nagłówków | K | - | ZROBIONE (API automatycznie; Caddy ręcznie w VX27) | `http-baseline.e2e-spec.ts` V41; `backend/test/auth.e2e-spec.ts` V06 |

## A03:2025 - Software Supply Chain Failures

**Znaczenie: wysokie.** Projekt ma kilkaset zależności przechodnich npm (Next, Nest, Prisma), obrazy Dockera
i GitHub Actions. Robak „Shai-Hulud” (2025) i React2Shell w ekosystemie React/Next pokazują, że to realny wektor.
**Zagrożenia:** T18. **Wymaganie PDF §4**: wykaz komponentów z wersjami i analiza CVE → `10-komponenty-i-cve.md`.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | `pnpm-lock.yaml` w repo, `--frozen-lockfile` w Dockerze i CI | C | D21, D43 | ZROBIONE | oba Dockerfile; `.github/actions/setup/action.yml`; pnpm przypięty skrótem sha512 w `packageManager` (skrót obejmuje program startowy; binarkę sprawdza on sam podpisem rejestru, D43 p.5); CI: [przebieg 51970636932](https://github.com/JudiJudi6/golabex/actions/runs/51970636932) |
| 2 | `minimumReleaseAge` (3 dni) | C | D21 | ZROBIONE | `pnpm-workspace.yaml` (`minimumReleaseAge: 4320`, `trustPolicy: no-downgrade`) |
| 3 | skrypty instalacyjne zablokowane, jawna lista wyjątków | C | D21 | ZROBIONE | `pnpm-workspace.yaml` (`strictDepBuilds`, `allowBuilds`); build bez `ERR_PNPM_IGNORED_BUILDS` |
| 4 | obrazy Dockera po digest, Actions po SHA | C | D21, D43 | ZROBIONE | `docker-compose.yml`, oba Dockerfile, `.github/workflows/ci.yml`; lista akcji: `10` §2.5 |
| 5 | `pnpm audit`, podpisy rejestru, Dependabot, gitleaks w CI | C | D21, D43 | ZROBIONE (Dependabot zacznie działać po scaleniu do `main`) | `ci.yml` (`dependencies`, `secrets`: gitleaks na commitach i na bieżących plikach), `.github/dependabot.yml`, wyjątki w `pnpm-workspace.yaml` (`audit.ignore`); V45, [przebieg 51970636932](https://github.com/JudiJudi6/golabex/actions/runs/51970636932); F51 |
| 6 | SBOM CycloneDX generowany w CI | C | D21, D43 | ZROBIONE | `pnpm sbom` i artefakt `sbom-cyclonedx` w `ci.yml`; CycloneDX 1.7, tylko npm; artefakt jest w [przebieg 51970636932](https://github.com/JudiJudi6/golabex/actions/runs/51970636932) |
| 7 | minimalna liczba zależności, każda uzasadniona w `10-komponenty-i-cve.md` | P | D1 | ZROBIONE | `10-komponenty-i-cve.md` §2: wersje z `pnpm-lock.yaml` z rolą każdej zależności, §2.2 lista świadomie niedodanych |
| 8 | analiza CVE każdego komponentu (NVD, GHSA, OSV) z oceną, czy dotyczy naszej wersji i użycia | P | - | ZROBIONE | `10-komponenty-i-cve.md` §3, §4 (2026-12-26): `pnpm audit --prod` bez znalezisk, OSV i Trivy z oceną; dwie podatności w obrazie Caddy zaakceptowane lokalnie do czasu nowego obrazu, do usunięcia przed wdrożeniem publicznym (SD31) |
| 9 | ochrona repo: brak sekretów, chroniona gałąź `main`, PR z przeglądem | C | CLAUDE.md §7 | PLAN | skan sekretów działa (#5), zmiany idą przez PR; ochronę `main` włącza właściciel repozytorium |

## A04:2025 - Cryptographic Failures

**Znaczenie: wysokie.** Hasła, tokeny, sekret TOTP, podpisy JWT i webhooków, TLS.
**Zagrożenia:** T02, T04, T05, T23, T25.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | hasła: Argon2id (19 MiB, t=2, p=1) | K | D5 | ZROBIONE | `backend/src/auth/passwords.service.ts`, `auth.constants.ts` (`ARGON2_OPTIONS`); `passwords.service.spec.ts` V17 |
| 2 | tokeny refresh i e-mail: 32 B z `crypto.randomBytes`, w bazie SHA-256; kody zapasowe: 100 bitów z `crypto.randomBytes`, w bazie HMAC-SHA-256 | K | D3, D6 p.4 | ZROBIONE | `backend/src/auth/tokens.ts` (`randomBytes(32)`, SHA-256); `backend/src/auth/mfa.crypto.ts` (`generateRecoveryCodes`: 20 znaków base32, `recoveryCodeHash`: HMAC-SHA-256); `backend/test/auth.e2e-spec.ts` V18, `backend/src/auth/mfa.crypto.spec.ts` VE28 ×3 |
| 3 | sekret TOTP: AES-256-GCM, losowy IV, tag uwierzytelniający | K | D6 | ZROBIONE | `backend/src/auth/mfa.crypto.ts` (`encryptSecret`, `decryptSecret`: `aes-256-gcm`, IV 12 B z `randomBytes`, tag 16 B, bajt wersji formatu), klucz 32 B z `MFA_ENCRYPTION_KEY` walidowany przy starcie (`app-config.ts`); `backend/src/auth/mfa.crypto.spec.ts` V21 ×3, `app-config.spec.ts` VX01, `backend/test/mfa.e2e-spec.ts` VE12 (w bazie tylko szyfrogram sekretu oczekującego) |
| 4 | JWT: HS256 przypięty, sekret ≥ 256 bitów, `iss`/`aud` | K | D3 | ZROBIONE | `backend/src/auth/auth.module.ts` (`algorithms: ['HS256']`, `issuer`, `audience`), długość sekretu w `app-config.ts`; `backend/test/auth.e2e-spec.ts` V07 |
| 5 | porównania sekretów w czasie stałym (`timingSafeEqual`) | K | - | NIE DOTYCZY | własny kod nie porównuje sekretów: tokeny i kody zapasowe wyszukiwane po hashu, resztę porównują `argon2`, `otplib`, Stripe i `@nestjs/jwt` (P26) |
| 6 | TLS 1.2+/1.3 w Caddy, HSTS, `Secure` cookies (produkcja) | C | D2, D44 | ZROBIONE (uruchomione lokalnie z CA Caddy; Let's Encrypt niesprawdzony) | `docker-compose.prod.yml`, `caddy/Caddyfile` (`@https`); VX27 ręcznie, F52 |
| 7 | `Cache-Control: no-store` dla odpowiedzi z danymi użytkownika | C | - | ZROBIONE | `security-headers.ts`; `backend/test/http-baseline.e2e-spec.ts` V41 |
| 8 | brak przechowywania danych kart (Stripe Checkout) | P | D12 | ZROBIONE | karta wpisywana tylko na `checkout.stripe.com`; u nas `payments` z kwotą, statusem i `stripe_payment_intent`; `backend/src/payments/stripe.gateway.ts` (`createSession`), `frontend/lib/payments.ts` (`checkoutAddress`), VX24 |
| 9 | szyfrowanie danych w spoczynku (dysk, backupy) | C | - | PLAN (dysk); polecenie kopii szyfrowanej `age` sprawdzone | `11-scenariusz-wdrozenia.md` §7.2; VX27 |
| 10 | kryptografia postkwantowa | - | - | DŁUG | poza zakresem projektu; zależna od TLS Caddy/Go i bibliotek |
| 11 | rozdział kluczy: klucz HMAC kodów zapasowych wyprowadzony HKDF-SHA-256 z `MFA_ENCRYPTION_KEY` z osobną etykietą | K | D6 p.4 | ZROBIONE | `backend/src/auth/mfa.crypto.ts` (`deriveRecoveryCodeKey`), `auth.constants.ts` (`RECOVERY_CODE_KEY_INFO = 'golabex-recovery-codes'`); `backend/src/auth/mfa.crypto.spec.ts` VE28 (klucz pochodny ≠ klucz szyfrowania) |
| 12 | ochrona sekretu MFA przed odczytem bazy, nie przed zapisem | - | D6 | DŁUG | SD33 w `13-dlug-bezpieczenstwa.md` |

## A05:2025 - Injection

**Znaczenie: wysokie.** Wyszukiwanie i filtry (SQL), opisy aukcji (XSS), logi (log injection), e-maile (HTML).
**Zagrożenia:** T12, T13, T15.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | Prisma z parametrami, `$queryRaw` tylko jako tagged template | K | D17 | ZROBIONE | `health.controller.ts`; reguła ESLint w `eslint.config.mjs` |
| 2 | zakaz `$queryRawUnsafe`/`$executeRawUnsafe` (reguła lint + test grep) | K | D17 | ZROBIONE | `eslint.config.mjs` (`no-restricted-properties`), `backend/src/prisma/raw-sql.spec.ts` V33 |
| 3 | sortowanie i filtry z białej listy (enum), nigdy nazwa kolumny od klienta | K | D17 | ZROBIONE | `auctions.dto.ts` (`CatalogQueryDto`), `auctions.service.ts` (`CATALOG_ORDER`); `auctions.e2e-spec.ts` V33; P08, P64 |
| 4 | walidacja DTO: typ, długość, format, enum; tekst wolny przycinany przed walidacją | K | D17, D35 | ZROBIONE (globalny `ValidationPipe` z `transform: true`; DTO tras E1-E4; `@Trim()` na polach tekstu wolnego) | `app.module.ts`, `validation-exception.factory.ts`, `backend/src/common/http/trim.ts`; `backend/test/http-baseline.e2e-spec.ts` D17, VX17 (`account`, `admin-users`, `breeder-applications` e2e); P63 |
| 5 | XSS: zwykły tekst, escaping Reacta, zakaz `dangerouslySetInnerHTML` | K | D18 | ZROBIONE | `eslint.config.mjs` (`dangerouslySetInnerHTML`, atrybut `style`); V32 (`/qa` 2026-12-25: ładunki w aukcji widoczne jako tekst) |
| 6 | CSP z nonce i `strict-dynamic`, bez `unsafe-inline` | C | D18 | ZROBIONE | `frontend/proxy.ts` + `frontend/lib/csp.ts`; spike `/browse` bez błędów konsoli (D18 p.5, P50) |
| 7 | e-maile: wartości escapowane w szablonach HTML | K | D22 | ZROBIONE | `backend/src/mail/mail.templates.ts` (`escapeHtml`, linki tylko z `APP_ORIGIN`); `mail.service.spec.ts` |
| 8 | log injection (CWE-117): logi JSON, wartości jako pola | K | D15 | ZROBIONE | `logger.options.ts` (pino JSON, wartości jako pola) |
| 9 | OS command injection (CWE-78) w kodzie | - | - | NIE DOTYCZY | brak modułu `child_process` w `backend/src` oraz `frontend/app`, `components` i `lib` (przeszukane 2026-12-26) |
| 10 | LDAP, XPath, EL/OGNL injection | - | - | NIE DOTYCZY | brak tych interpreterów w stacku |
| 11 | NoSQL injection | - | - | NIE DOTYCZY | tylko PostgreSQL; pola `jsonb` nie są odpytywane wyrażeniami od klienta |
| 12 | CWE-78 w procedurach administratora: polecenia przyjmują tylko UUID, nie e-mail ani powód | C | D44 p.14 | ZROBIONE (procedura ręczna) | `11-scenariusz-wdrozenia.md` §7.3, §7.6; P81; VX27 |

## A06:2025 - Insecure Design

**Znaczenie: krytyczne.** Logika licytacji jest sercem aplikacji: wyścigi, sniping, shill bidding, manipulacja
czasem, upload plików, przepływy płatności. Błąd projektu nie da się naprawić implementacją.
**Zagrożenia:** T08, T09, T10, T15, T16, T27, T37, T38; MUC1, MUC4, MUC9.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | model zagrożeń przed kodem, aktualizowany per funkcja | P | `07-model-zagrozen.md` | ZROBIONE (wersja projektowa) | `07-model-zagrozen.md` |
| 2 | reguły licytacji: krok przebicia, limit górny, zakaz przebijania siebie | P | D8 | ZROBIONE | `backend/src/bids/bid-rules.ts`, `place-bid.ts` (`rejectionOf`); `bid-rules.spec.ts` V22, VE05, `backend/test/bids.e2e-spec.ts` V22 ×8; F19 |
| 3 | anti-sniping | P | D8 | ZROBIONE | `bid-rules.ts` (`extendedEnd`); `backend/test/bids.e2e-spec.ts` V23; F19 |
| 4 | transakcja + blokada wiersza przy ofercie; czas z bazy | P/K | D9 | ZROBIONE | `backend/src/bids/place-bid.ts`, `bids.service.ts`; `backend/test/bids.e2e-spec.ts` V24, VE01, VE22 |
| 5 | zamykanie aukcji idempotentne, twardy warunek czasu | P | D28 | ZROBIONE | `backend/src/payments/auction-closing.service.ts` (`close`: `FOR UPDATE SKIP LOCKED` z warunkiem stanu i czasu bazy), `backend/src/scheduler/scheduler.service.ts`; `backend/test/auction-closing.e2e-spec.ts` V25, VE02; F23 |
| 6 | wykrywanie podejrzanych ofert (shill bidding) | P/K | D8, D15 | ZROBIONE | `backend/src/bids/suspicious-bids.service.ts`; `backend/test/bids.e2e-spec.ts` VX21 ×3; przegląd w `/admin/events` (VX26) |
| 7 | edycja ogłoszenia tylko przed pierwszą ofertą, historia zmian | P | D27 | ZROBIONE | `editable-auction.ts`, `auctions.service.ts` (`auction_revisions` w tej samej transakcji); `auctions.e2e-spec.ts`, `auction-lists.e2e-spec.ts` VX07 |
| 8 | weryfikacja hodowców, unikalny numer obrączki | P | D27 | ZROBIONE | wniosek i decyzja admina (E3, F41), `UNIQUE` na numerze obrączki i `pigeonForListing` w `auctions.service.ts`; `auctions.e2e-spec.ts` VX07 (cudza obrączka i dwa równoległe wystawienia → 409) |
| 9 | upload: sygnatura bajtów, przekodowanie, limity (CWE-434) | P/K | D11 | ZROBIONE | `image.ts`, `photos.service.ts`, `upload-slot.interceptor.ts`; `photos.e2e-spec.ts` V29-V31, VE24; P19, P67, F17, F43 |
| 10 | płatność: status tylko z webhooka, kwota z serwera | P | D12 | ZROBIONE (sprawdzone też na koncie testowym Stripe, `12` §3.7) | `checkout.service.ts`, `stripe-webhook.service.ts`; `checkout.e2e-spec.ts` V28, VE06, VE08, `stripe-webhook.e2e-spec.ts` VE07, VE36, `payment-expiry.e2e-spec.ts` VE23, VE37; P15, P18, F21, F47 |
| 11 | brak pytań pomocniczych w odzyskiwaniu konta (tylko e-mail z tokenem) | P | D30 | ZROBIONE | reset tylko tokenem z e-maila: `auth.service.ts` (`forgotPassword`, `resetPassword`); `backend/test/auth.e2e-spec.ts` V10, VE11 |
| 12 | separacja warstw sieciowych (edge / data) | P/C | D25 | ZROBIONE | `docker-compose.yml`; VX12 ręcznie |
| 13 | testy przypadków nadużyć (misuse cases) obok przypadków użycia | K | CLAUDE.md §6 | ZROBIONE | `backend/test/bids.e2e-spec.ts` V22, V23, VE01, VX21; `stripe-webhook.e2e-spec.ts` V26-V28, VE06, VE36; `checkout.e2e-spec.ts` V03, VE35; moderacja: `auction-moderation.e2e-spec.ts` VE38-VE40, VE44, `reports.e2e-spec.ts` VE41, VE42 |
| 14 | limity na kanale WebSocket: połączenia, pokoje, `join` per IP, rozmiar wiadomości | K | D10 | ZROBIONE | `backend/src/realtime/realtime.adapter.ts`, `auctions.gateway.ts`; `backend/test/realtime.e2e-spec.ts` VX10, V42; P69, F20 |

## A07:2025 - Authentication Failures

**Znaczenie: krytyczne.** Konta z dostępem do ofert i płatności, konto administratora.
**Zagrożenia:** T01, T03, T06, T07, T31, T33, T35.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | MFA TOTP: obowiązkowe dla admina, opcjonalne dla pozostałych | P/K | D6 | ZROBIONE (TOTP i kody zapasowe dla każdego konta, logowanie dwuetapowe; wymuszenie dla admina po stronie serwera w E3: A01 #17) | `backend/src/auth/mfa.service.ts` (`setup`, `enable`, `disable`), `mfa.controller.ts`, `auth.service.ts` (`login`, `verifyMfa`), `frontend/app/login/mfa/page.tsx`, `frontend/app/account/security/page.tsx`; `backend/test/mfa.e2e-spec.ts` V20 ×5, VE12 ×3, VE29; `/qa` 2026-12-24 (`12-weryfikacja.md` VX15) |
| 2 | polityka haseł NIST: 12-128 znaków, lista 10k słabych haseł, bez rotacji | K | D5 | ZROBIONE | `backend/src/auth/password-policy.ts`, `common-passwords.txt`; `password-policy.spec.ts` V16, `backend/test/auth.e2e-spec.ts` V16 |
| 3 | jednakowe komunikaty (rejestracja, logowanie, reset) | K | D30 | ZROBIONE | `auth.constants.ts` (`REGISTER_ACCEPTED_MESSAGE`, `EMAIL_ACCEPTED_MESSAGE`), `auth.service.ts`; `backend/test/auth.e2e-spec.ts` V13; /qa 2026-12-23 |
| 4 | throttling IP + blokada konta czasowa | K/C | D30 | ZROBIONE (logowanie, `mfa/verify` i trasy step-up) | `auth.controller.ts`, `mfa.controller.ts` (`limitPerMinute` z `AUTH_THROTTLE_LIMITS`, 5/min/IP dla tras MFA), `backend/src/auth/lockout.service.ts` (`LockoutService`, wspólny licznik dla hasła i kodu); `backend/test/auth.e2e-spec.ts` V15, VE04; `backend/test/mfa.e2e-spec.ts` VE25 ×4, VE26 ×2, VE04 ×2 |
| 5 | krótki access token, rotowany refresh z wykrywaniem reuse | K | D3 | ZROBIONE | `backend/src/auth/sessions.service.ts` (`refresh`, `handleReuse`); `backend/test/auth.e2e-spec.ts` V09, VE20, VE03 |
| 6 | unieważnianie sesji: wylogowanie, zmiana/reset hasła, blokada konta | K | D3, D29 | ZROBIONE (wylogowanie, reset, blokada, zmiany MFA; zmiana hasła w E3) | `sessions.service.ts` (`revoke`, `revokeAll`, `revokeOthers`), `jwt-auth.guard.ts`, `mfa.service.ts` (`enable`/`disable`: inne sesje unieważnione; blokada ze step-upu: wszystkie), `admin-accounts.service.ts` (`resetMfa`: wszystkie), `frontend/lib/api-client.ts` (wylogowanie po wygaśnięciu access tokenu: refresh i ponowienie, P51); `backend/test/auth.e2e-spec.ts` V10, V08; `backend/test/mfa.e2e-spec.ts` VE29, VE25; `backend/test/admin-cli.e2e-spec.ts` VE27; `frontend/lib/api-client.test.ts` VX14 |
| 7 | brak poświadczeń domyślnych i zaszytych w kodzie | P | D13 | ZROBIONE | konto admina tylko z `create-admin` z hasłem ze stdin (`backend/test/create-admin-process.e2e-spec.ts` VX04); `.env.example` bez wartości; build frontendu bez sekretów (`12` V43); skan repozytorium: gitleaks w CI (A03 #5) |
| 8 | weryfikacja `aud`/`iss` JWT; osobne `aud` dla wyzwania MFA | K | D3, D6 | ZROBIONE | `auth.module.ts`; `sessions.service.ts` (`issueMfaChallenge`, `verifyMfaChallenge`: `audience: 'golabex-mfa'`, osobne ciasteczko `__Host-gx_mfa`); `backend/test/auth.e2e-spec.ts` V07; `backend/test/mfa.e2e-spec.ts` V20 (wyzwanie nie działa jako access token, access token nie działa jako wyzwanie) |
| 9 | potwierdzenie e-maila przed pierwszym logowaniem | P | D29 | ZROBIONE | `auth.service.ts` (`login`: 401 także dla konta niepotwierdzonego, D47; `verifyEmail`); `backend/test/auth.e2e-spec.ts` V13, V18 |
| 10 | e-mail o blokadzie konta, zmianie hasła i zmianach MFA | K | D22, D6 p.12 | ZROBIONE | `mail.templates.ts` (`account-locked`, `password-changed`, `mfa-enabled`, `mfa-disabled`, `mfa-recovery-code-used`), `MAIL_LIMITS_PER_WINDOW` (szablony MFA 3/h); `mail.service.spec.ts` VE19; `backend/test/auth.e2e-spec.ts` V10; `backend/test/mfa.e2e-spec.ts` VE29, VE25, VE28; `backend/test/admin-cli.e2e-spec.ts` VE27 |
| 11 | sprawdzanie haseł w wyciekach (HIBP) | - | D5 | DŁUG | |
| 12 | ochrona przed powtórzeniem kodu TOTP: ostatni krok czasowy zapisywany warunkowym `UPDATE`; kod z `enable` nie zaloguje drugi raz | K | D6 p.3 | ZROBIONE | `backend/src/auth/mfa.service.ts` (`consumeTotp`: `mfa_last_step < step`, `enable`: `mfaLastStep`); `backend/test/mfa.e2e-spec.ts` V20 (powtórzony kod, kod z `enable`), VE29, VE03 (równoległe użycie tego samego kodu) |
| 13 | kody zapasowe jednorazowe, wyszukiwane z `user_id`, e-mail do właściciela po użyciu | K | D6 p.4, p.12 | ZROBIONE | `backend/src/auth/mfa.service.ts` (`consumeSecondFactor`: `updateMany` z `userId`, `codeHash`, `usedAt: null`), `auth.service.ts` (`verifyMfa`: `MFA_RECOVERY_CODE_USED`, e-mail z liczbą pozostałych kodów); `backend/test/mfa.e2e-spec.ts` VE28 ×3, VE03; `mfa.crypto.spec.ts` VE28 ×3 |
| 14 | step-up: `setup`/`enable`/`disable` i zmiana hasła (E3) wymagają `currentPassword`; złe hasło i zły kod liczone do blokady; blokada z tej ścieżki unieważnia wszystkie sesje | K | D6 p.6, p.9 | ZROBIONE | `backend/src/auth/step-up.service.ts` (`confirmPassword`, `settle`; przy nowej blokadzie `revokeAll(…, 'lockout')`), `lockout.service.ts`, `account.service.ts` (`changePassword`); `backend/test/mfa.e2e-spec.ts` VE12 ×3, VE25 ×4, VE04 (step-up przy blokadzie); `backend/test/account.e2e-spec.ts` VE34 ×4 |
| 15 | licznik prób konta z MFA zerowany dopiero po drugim składniku; blokada obejmuje `mfa/verify`; wyzwanie sprawdza status konta i `mfa_enabled` | K | D6 p.7, p.10 | ZROBIONE | `backend/src/auth/auth.service.ts` (`login`: gałąź `mfaEnabled` bez `lockout.reset`; `verifyMfa`: `ACTIVE`, `mfaEnabled`, blokada sprawdzana przed kodem, `lockout.reset` w transakcji tworzącej sesję); `backend/test/mfa.e2e-spec.ts` VE26 ×2, VE04, V20 (wyzwanie po zablokowaniu konta albo resecie MFA) |
| 16 | klient nie ponawia odrzuconej próby: refresh tylko po `UNAUTHENTICATED`, `mfa/verify` bez ponowienia | K | D6, D30 | ZROBIONE | `frontend/lib/api-client.ts` (`NO_RETRY_PATHS`, warunek `failure.code !== 'UNAUTHENTICATED'`); `frontend/lib/api-client.test.ts` VX15 ×2 |
| 17 | sprawdzenie blokady i zapis porażki atomowo: równoległa seria haseł albo kodów z wielu IP nie przekroczy 5 ocenionych prób w cyklu blokady; reset hasła konta z MFA nie zdejmuje blokady (CWE-367, CWE-307) | K | D33 | ZROBIONE | `backend/src/auth/lockout.service.ts` (`attempt`: `SELECT … FOR UPDATE`, weryfikacja i `registerFailure` w jednej transakcji), `auth.service.ts` (`login`, `verifyMfa`, `resetPassword`), `mfa.service.ts` (`stepUp`, `enable`, `disable`); P59; test `auth.e2e-spec.ts`, `mfa.e2e-spec.ts` VE30 |

## A08:2025 - Software or Data Integrity Failures

**Znaczenie: wysokie.** Dane z zewnątrz (webhook Stripe), zależności i build, ciało żądań mapowane na obiekty.
**Zagrożenia:** T05, T11, T16, T18.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | podpis webhooka Stripe na surowym ciele, tolerancja czasu | K | D12 | ZROBIONE | `backend/src/payments/stripe-webhook.controller.ts`, `stripe.gateway.ts` (`verifiedEvent`), `rawBody` w `main.ts`; `backend/test/stripe-webhook.e2e-spec.ts` V26 (brak, zły, stary podpis, inne ciało → 400 i zdarzenie `HIGH`); P16, F22 |
| 2 | idempotencja zdarzeń (`stripe_events`) i kontrola krzyżowa kwoty | K | D12 | ZROBIONE | `stripe-webhook.service.ts` (`once`, `assess`); `stripe-webhook.e2e-spec.ts` V27, V28; P17, F22 |
| 3 | mass assignment (CWE-915): `whitelist` + `forbidNonWhitelisted` | K | D17 | ZROBIONE | `app.module.ts` (`whitelist`, `forbidNonWhitelisted`); `backend/test/http-baseline.e2e-spec.ts` D17 |
| 4 | brak skryptów z obcych CDN (CWE-829/830): fonty i skrypty z własnej domeny, CSP | C | D18 | ZROBIONE | `next/font` serwuje fonty z własnej domeny, CSP `font-src 'self'` w `frontend/proxy.ts` + `frontend/lib/csp.ts` |
| 5 | integralność buildu: lockfile, obrazy po digest, Actions po SHA, przegląd PR | C | D21, D43 | PLAN | lockfile, digesty i SHA gotowe (A03 #1, #4), CI tylko z `contents: read` i bez sekretów; brakuje ochrony gałęzi `main` z wymaganymi kontrolami (ustawia właściciel repozytorium); PR może zmienić własne kontrole, chroni przegląd (D43) |
| 6 | deserializacja niezaufanych danych (CWE-502) | - | - | NIE DOTYCZY | tylko `JSON.parse` (nie wykonuje kodu); brak natywnej serializacji obiektów; ochrona przed prototype pollution: `class-transformer` tworzy instancje DTO, nie scala obiektów |
| 7 | podpisywanie obrazów (cosign) w produkcji | C | - | PLAN | `11-scenariusz-wdrozenia.md` |
| 8 | odtworzenie bazy z kopii: pełny odczyt pliku, odtworzenie do nowej bazy, unieważnione sesje, powtórzone blokady kont i aukcji (CWE-354, CWE-613) | C | D44 p.14 | ZROBIONE (procedura ręczna, próba lokalna) | `11-scenariusz-wdrozenia.md` §7.3; P80; VX27; jedna kopia na dobę: SD45 |

## A09:2025 - Security Logging & Alerting Failures

**Znaczenie: wysokie.** Wymagany przez opis projektu „dziennik zdarzeń bezpieczeństwa”; bez alertów atak
w końcówce aukcji przejdzie niezauważony.
**Zagrożenia:** T17, T19.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | tabela `security_events` z typem, poziomem, użytkownikiem, IP, `requestId` | K | D15 | ZROBIONE | `backend/src/security-events/security-events.service.ts`; `security-events.e2e-spec.ts` VE18 |
| 2 | append-only wymuszone w bazie (trigger + uprawnienia) | C | D15, D16 | ZROBIONE | migracja `grants` (trigger + REVOKE); `backend/test/database-roles.e2e-spec.ts` V36, VX11 |
| 3 | logowane: auth, MFA, reset, odmowy dostępu, CSRF, odrzucone/podejrzane oferty, webhook, akcje admina | K | D15 | ZROBIONE: auth, MFA, reset, odmowy, CSRF, konta adminów i oferty (`BID_REJECTED`, `SUSPICIOUS_BID`; `bids.e2e-spec.ts` V22, VX21); webhook i płatności (`WEBHOOK_SIGNATURE_INVALID`, `PAYMENT_NOT_PAID`, `PAYMENT_MISMATCH`, `PAID_AFTER_EXPIRY`, `PAYMENT_EXPIRED`; V26, V28, VE06, VE07, VE23); akcje admina (`block_user`, `unblock_user`, `block_auction`, `unblock_auction`, `resolve_report`, decyzje o wnioskach; VE32, VE33, VE38, VE39, VE42) | `security-events.service.ts` (`SecurityEventType`), agregacja R2; `MFA_ENABLED`, `MFA_DISABLED`, `MFA_FAILED`, `MFA_RECOVERY_CODE_USED` w `mfa.service.ts`, `auth.service.ts`, `lockout.service.ts`; `ADMIN_CREATED` (`HIGH`) i `MFA_DISABLED` z `actor = cli` w `admin-accounts.service.ts`; `backend/test/auth.e2e-spec.ts`, `security-events.e2e-spec.ts` VE18, `backend/test/mfa.e2e-spec.ts` VE29, VE25, VE26, VE28, `backend/test/admin-cli.e2e-spec.ts` VE27; V37 |
| 4 | logi aplikacji JSON (pino) z redakcją sekretów (CWE-532) | K/C | D15 | ZROBIONE | `logger.options.ts`; `backend/test/auth.e2e-spec.ts` V35 (hasło-kanarek nie trafia do logu) |
| 5 | alert e-mail dla zdarzeń `HIGH` z ograniczeniem częstotliwości | K | D15, D41 | ZROBIONE (ograniczenia: SD42) | `backend/src/security-events/security-alerts.service.ts` (F24), `scheduler.service.ts`; VE43; P71 |
| 6 | panel admina z filtrami dziennika | K | D15 | ZROBIONE | `backend/src/security-events/security-log.service.ts`, `admin-security-events.controller.ts`, `frontend/app/admin/events/page.tsx`; `backend/test/security-log.e2e-spec.ts` VX26, V02 |
| 7 | `requestId` w logach i odpowiedziach błędów (korelacja) | K | D19 | ZROBIONE | `request-id.ts`, `logger.options.ts`, `all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` V34, D17 |
| 8 | retencja 90 dni | C | D15, D44 | ZROBIONE (skrypt; harmonogram na serwerze: SD16) | `db/maintenance/retention.sql`; VX27 ręcznie; `11` §7.2 |
| 9 | centralny system logów (Loki/ELK), SIEM | - | - | DŁUG | scenariusz wdrożenia |

## A10:2025 - Mishandling of Exceptional Conditions

**Znaczenie: wysokie.** Przerwana transakcja oferty/płatności, awarie usług zewnętrznych, nieobsłużone wyjątki,
„fail open” przy błędzie weryfikacji.
**Zagrożenia:** T09, T22, T28, T29.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | globalny filtr wyjątków jako ostatnia linia, bezpieczny komunikat + `requestId` | K | D19 | ZROBIONE | `all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` V34 |
| 2 | fail closed: brak konfiguracji = brak startu; błąd weryfikacji = odmowa | K | D19 | ZROBIONE (konfiguracja; weryfikacje od E1) | `app-config.ts`, `main.ts`; `app-config.spec.ts` V38, VX01 (zły `MFA_ENCRYPTION_KEY`); `mfa.crypto.ts` (`decryptSecret` rzuca przy złym tagu GCM, innym kluczu i nieznanej wersji, bez wartości awaryjnej; w `verifyMfa` wyjątek wycofuje transakcję, więc sesja nie powstaje); `mfa.crypto.spec.ts` V21 |
| 3 | transakcje z pełnym rollbackiem (oferta, zamknięcie, webhook) | K | D9, D12, D28 | ZROBIONE | `backend/src/prisma/locking-transaction.ts` (wspólny `lock_timeout`, jedno ponowienie po zakleszczeniu, potem 503; F48), `auction-closing.service.ts`, `stripe-webhook.service.ts` (zdarzenie i płatność razem albo wcale; V27), `place-bid.ts` (oferta i cena razem albo wcale, `lock_timeout` → 503; V24, VE22, VX20), `auctions.service.ts`, `photos.service.ts` (błąd zapisu usuwa wysłane obiekty), `auction-moderation.service.ts` i `block-auctions.ts` (blokada, zgłoszenia i zdarzenie razem; F49, VE40, VE42); `photos.e2e-spec.ts` VE24, `auction-lists.e2e-spec.ts` VE32 |
| 4 | timeouty i obsługa błędów usług zewnętrznych; e-mail poza transakcją | K | D22 | ZROBIONE | `backend/src/payments/stripe.gateway.ts` (10 s na wywołanie, poza transakcją, awaria → 503 `PAYMENT_PROVIDER_UNAVAILABLE`; VE09, VE37), `backend/src/mail/mail.service.ts` (`AbortSignal.timeout`, jedno ponowienie), `backend/src/common/after-commit.ts`, `backend/src/auctions/storage.service.ts` (timeout na operację, odczyt aukcji działa bez storage z `url: null`); `mail.service.spec.ts` VE14, `after-commit.spec.ts` VE14, A3, `storage.service.spec.ts` VX19 |
| 5 | limity zasobów: ciało żądania, pliki, piksele, throttling | C | D11, D30 | ZROBIONE | ciało 100 KB (Caddy + Express, `http-baseline.e2e-spec.ts` D17 413), throttling VX09; pliki, piksele, współbieżność: `auctions.controller.ts`, `image.ts`, `upload-slot.interceptor.ts`, `user-throttler.guard.ts`; `photos.e2e-spec.ts` V31, VE24; SD39 |
| 6 | `unhandledRejection`/`uncaughtException` → log i restart procesu | K | D19 | ZROBIONE (bez testu automatycznego) | `backend/src/main.ts` (log i `exit(1)`, restart przez `restart: unless-stopped`) |
| 7 | brakujące/nieprawidłowe parametry (CWE-234) → 400 z walidacji, nie 500 | K | D17 | ZROBIONE | `validation-exception.factory.ts`, `all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` D17 |
| 8 | błąd zapisu zdarzenia bezpieczeństwa nie przepuszcza operacji chronionej | K | D19 | ZROBIONE dla auth | zdarzenie sukcesu w transakcji skutku (`auth.service.ts`, `sessions.service.ts`); `backend/test/auth.e2e-spec.ts` A3, C1 |

---

## Zagrożenia spoza OWASP Top 10 (PDF §5: „Należy uwzględnić również inne zagrożenia”)

| Zagrożenie | Źródło | Rozwiązanie |
|---|---|---|
| Unrestricted Access to Sensitive Business Flows (boty licytujące, sniping) | API6:2023 | D8 anti-sniping, krok, throttling, `SUSPICIOUS_BID` |
| Unsafe Consumption of APIs (zaufanie do odpowiedzi Stripe/Supabase) | API10:2023 | weryfikacja podpisu, kontrola kwoty, timeouty, walidacja odpowiedzi |
| Unrestricted Resource Consumption (koszt Resend/Supabase przy nadużyciu) | API4:2023 | limity rejestracji, resetu, uploadu |
| Improper Inventory Management | API9:2023 | `06-rest-api.md` jako inwentarz + test tras, jedna wersja API |
| Prywatność (RODO): minimalizacja danych, retencja | - | pseudonimy, brak EXIF, retencja logów, brak danych kart |
| Shill bidding i oszustwa sprzedażowe | domena aukcji | weryfikacja hodowców, zgłoszenia, wykrywanie podejrzanych ofert |
| Clickjacking | ASVS V3 | `frame-ancestors 'none'` |
