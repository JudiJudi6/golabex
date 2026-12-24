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
| 2 | `RolesGuard`: brak `@Roles` na chronionym endpoincie = 403 | K | D14 | PLAN | |
| 3 | rola i status z bazy przy każdym żądaniu (zmiana działa natychmiast) | P/K | D3 | ZROBIONE (status i sesja; rola używana od E3) | `jwt-auth.guard.ts` (`session.user.status === 'ACTIVE'`); `backend/test/auth.e2e-spec.ts` V08 |
| 4 | warunek właściciela w zapytaniu (`where: { id, sellerId }`), 404 dla cudzego | K | D14 | PLAN | |
| 5 | tożsamość tylko z sesji (`@CurrentUser()`), brak `userId` w DTO | K | D14, D17 | ZROBIONE (trasy E1) | `backend/src/common/auth/auth-user.ts` (`CurrentUser`); DTO auth bez `userId`; kolejne moduły w E3+ |
| 6 | reguły biznesowe jako kontrola dostępu: hodowca nie licytuje swoich, admin nie handluje | P/K | D8, D13 | PLAN | |
| 7 | brak nadawania roli `ADMIN` przez API; admin nie zmienia siebie | P | D13 | PLAN | |
| 8 | CSRF: `SameSite=Strict`, OriginGuard, tylko JSON | K/C | D4 | ZROBIONE | `origin.guard.ts`, `json-only.middleware.ts`, `auth.cookies.ts` (`SameSite=Strict`); `http-baseline.e2e-spec.ts` D4, VE17; `backend/test/auth.e2e-spec.ts` V06 |
| 9 | brak CORS (jeden origin przez Caddy) | C | D2 | ZROBIONE | brak `enableCors`; `backend/test/auth.e2e-spec.ts` V12 |
| 10 | zdjęcia przez signed URL tylko dla aukcji widocznych dla żądającego | K | D11 | PLAN | |
| 11 | test e2e: każda trasa bez `@Public()` zwraca 401 bez sesji; macierz ról z `04-rbac.md` | K | D14 | ZROBIONE (część 401; macierz ról w E3) | `backend/test/route-inventory.e2e-spec.ts` D14 (trasy ↔ `06`, 401 bez sesji) |
| 12 | odmowy dostępu logowane jako `ACCESS_DENIED` | K | D15 | ZROBIONE (zły podpis JWT, agregowane per IP; 403 z RBAC w E3) | `jwt-auth.guard.ts`; `backend/test/auth.e2e-spec.ts` V07 |
| 13 | throttling API (ogranicza automatyczne zgadywanie zasobów) | C | D30 | ZROBIONE (globalny 100/min/IP; limity tras w E1+) | `ip-throttler.guard.ts`, `security.constants.ts`; `backend/test/http-baseline.e2e-spec.ts` VX09 |
| 14 | SSRF (CWE-918) | - | - | NIE DOTYCZY | aplikacja nie pobiera zasobów z adresów od użytkownika; hosty Stripe/Resend/Supabase stałe z konfiguracji; uzasadnienie do potwierdzenia przeglądem kodu (`grep` po `fetch`, `axios`, `http.request`) |
| 15 | path traversal (CWE-22) | K | D11 | PLAN | nazwy obiektów w storage generowane przez serwer; brak odczytu plików po nazwie od klienta |
| 16 | listowanie katalogów, `.git`, pliki kopii w web root | C | D2 | ZROBIONE | `caddy/Caddyfile` bez `file_server`, `.dockerignore` (przegląd konfiguracji); Caddy nie serwuje plików z dysku poza buildem Next; obraz bez `.git` (`.dockerignore`) |

## A02:2025 - Security Misconfiguration

**Znaczenie: wysokie.** Wiele elementów konfiguracji: Caddy, Next, Nest, Postgres, Docker, ciasteczka, CSP,
Swagger, zmienne środowiskowe. OWASP 2025: 100% testowanych aplikacji miało jakąś błędną konfigurację.
**Zagrożenia:** T22, T23, T25, T34.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | walidacja `.env` przy starcie, brak wartości domyślnych dla sekretów | K | D19 | ZROBIONE | `backend/src/config/app-config.ts`, `main.ts`; `app-config.spec.ts` V38, VX01 |
| 2 | nagłówki: helmet w API, CSP z nonce w Next, wspólne w Caddy; brak `X-Powered-By` | C | D18, D2 | ZROBIONE | `security-headers.ts`, `frontend/proxy.ts`, `caddy/Caddyfile`; `backend/test/http-baseline.e2e-spec.ts` V41; spike CSP `/browse` (D18 p.5) |
| 3 | ciasteczka `HttpOnly`, `Secure`, `SameSite=Strict`, prefiksy `__Host-`/`__Secure-` | C | D3 | ZROBIONE | `backend/src/auth/auth.cookies.ts`, `auth.constants.ts`; `backend/test/auth.e2e-spec.ts` V06 |
| 4 | Swagger tylko poza produkcją | C | D20 | ZROBIONE | `backend/src/app.setup.ts`; `backend/test/http-baseline.e2e-spec.ts` V39 |
| 5 | globalny filtr wyjątków: brak stack trace i szczegółów w odpowiedziach | K | D19 | ZROBIONE | `all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` V34 |
| 6 | kontenery: non-root, read-only, `cap_drop: ALL`, `no-new-privileges`, limity | C | D25 | ZROBIONE | `docker-compose.yml` (`x-hardening`), Dockerfile; V44 ręcznie |
| 7 | segmentacja: sieć `data` `internal`, Postgres bez publicznego portu, tylko Caddy publikuje | C | D25, D16 | ZROBIONE | `docker-compose.yml` (`networks`); VX12 ręcznie |
| 8 | najmniejsze uprawnienia w bazie (migrator vs app) | C | D16 | ZROBIONE | `db/init/01-roles.sh`, migracja `grants`; `backend/test/database-roles.e2e-spec.ts` VX11 |
| 9 | `trust proxy` = 1 (IP tylko z nagłówka ustawionego przez Caddy) | C | D30 | ZROBIONE | `backend/src/app.setup.ts`; `clientIp` w logu sprawdzony ręcznie 2026-12-23 |
| 10 | brak kont domyślnych, seed dev zablokowany w produkcji | P | D13 | PLAN | |
| 11 | minimalna platforma: obrazy alpine, wieloetapowe, tylko artefakty produkcyjne | C | D25 | ZROBIONE | `backend/Dockerfile`, `frontend/Dockerfile` (standalone, `pnpm deploy --prod`) |
| 12 | XXE (CWE-611, CWE-776) | - | - | NIE DOTYCZY | aplikacja nie przyjmuje ani nie parsuje XML; SVG odrzucane przy uploadzie |
| 13 | weryfikacja konfiguracji: test e2e nagłówków i ciasteczek, skan nagłówków | K | - | ZROBIONE (API; skan nagłówków Caddy w E8) | `http-baseline.e2e-spec.ts` V41; `backend/test/auth.e2e-spec.ts` V06 |

## A03:2025 - Software Supply Chain Failures

**Znaczenie: wysokie.** Projekt ma kilkaset zależności przechodnich npm (Next, Nest, Prisma), obrazy Dockera
i GitHub Actions. Robak „Shai-Hulud” (2025) i React2Shell w ekosystemie React/Next pokazują, że to realny wektor.
**Zagrożenia:** T18. **Wymaganie PDF §4**: wykaz komponentów z wersjami i analiza CVE → `10-komponenty-i-cve.md`.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | `pnpm-lock.yaml` w repo, `--frozen-lockfile` w Dockerze i CI | C | D21 | PLAN | E0a: `--frozen-lockfile` w obu Dockerfile; CI w E0b |
| 2 | `minimumReleaseAge` (3 dni) | C | D21 | ZROBIONE | `pnpm-workspace.yaml` (`minimumReleaseAge: 4320`, `trustPolicy: no-downgrade`) |
| 3 | skrypty instalacyjne zablokowane, jawna lista wyjątków | C | D21 | ZROBIONE | `pnpm-workspace.yaml` (`strictDepBuilds`, `allowBuilds`); build bez `ERR_PNPM_IGNORED_BUILDS` |
| 4 | obrazy Dockera po digest, Actions po SHA | C | D21 | PLAN | E0a: obrazy po digest w `docker-compose.yml` i Dockerfile; Actions w E0b |
| 5 | `pnpm audit`, Dependabot, gitleaks w CI | C | D21 | PLAN | |
| 6 | SBOM CycloneDX generowany w CI | C | D21 | PLAN | |
| 7 | minimalna liczba zależności, każda uzasadniona w `10-komponenty-i-cve.md` | P | D1 | PLAN | |
| 8 | analiza CVE każdego komponentu (NVD, GHSA, OSV) z oceną, czy dotyczy naszej wersji i użycia | P | - | PLAN | |
| 9 | ochrona repo: brak sekretów, chroniona gałąź `main`, PR z przeglądem | C | CLAUDE.md §7 | PLAN | |

## A04:2025 - Cryptographic Failures

**Znaczenie: wysokie.** Hasła, tokeny, sekret TOTP, podpisy JWT i webhooków, TLS.
**Zagrożenia:** T02, T04, T05, T23, T25.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | hasła: Argon2id (19 MiB, t=2, p=1) | K | D5 | ZROBIONE | `backend/src/auth/passwords.service.ts`, `auth.constants.ts` (`ARGON2_OPTIONS`); `passwords.service.spec.ts` V17 |
| 2 | tokeny refresh, e-mail, kody zapasowe: 32 B z `crypto.randomBytes`, w bazie SHA-256 | K | D3 | ZROBIONE (refresh i e-mail; kody zapasowe w E2) | `backend/src/auth/tokens.ts` (`randomBytes(32)`, SHA-256); `backend/test/auth.e2e-spec.ts` V18 |
| 3 | sekret TOTP: AES-256-GCM, losowy IV, tag uwierzytelniający | K | D6 | PLAN | |
| 4 | JWT: HS256 przypięty, sekret ≥ 256 bitów, `iss`/`aud` | K | D3 | ZROBIONE | `backend/src/auth/auth.module.ts` (`algorithms: ['HS256']`, `issuer`, `audience`), długość sekretu w `app-config.ts`; `backend/test/auth.e2e-spec.ts` V07 |
| 5 | porównania sekretów w czasie stałym (`timingSafeEqual`) | K | - | PLAN | |
| 6 | TLS 1.2+/1.3 w Caddy, HSTS, `Secure` cookies (produkcja) | C | D2 | PLAN | `11-scenariusz-wdrozenia.md` |
| 7 | `Cache-Control: no-store` dla odpowiedzi z danymi użytkownika | C | - | ZROBIONE | `security-headers.ts`; `backend/test/http-baseline.e2e-spec.ts` V41 |
| 8 | brak przechowywania danych kart (Stripe Checkout) | P | D12 | PLAN | |
| 9 | szyfrowanie danych w spoczynku (dysk, backupy) | C | - | PLAN | `11-scenariusz-wdrozenia.md` |
| 10 | kryptografia postkwantowa | - | - | DŁUG | poza zakresem projektu; zależna od TLS Caddy/Go i bibliotek |

## A05:2025 - Injection

**Znaczenie: wysokie.** Wyszukiwanie i filtry (SQL), opisy aukcji (XSS), logi (log injection), e-maile (HTML).
**Zagrożenia:** T12, T13, T15.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | Prisma z parametrami, `$queryRaw` tylko jako tagged template | K | D17 | ZROBIONE | `health.controller.ts`; reguła ESLint w `eslint.config.mjs` |
| 2 | zakaz `$queryRawUnsafe`/`$executeRawUnsafe` (reguła lint + test grep) | K | D17 | ZROBIONE (reguła lint; test grep w E8) | `eslint.config.mjs` (`no-restricted-properties`), sprawdzona na celowo złym pliku |
| 3 | sortowanie i filtry z białej listy (enum), nigdy nazwa kolumny od klienta | K | D17 | PLAN | |
| 4 | walidacja DTO: typ, długość, format, enum | K | D17 | ZROBIONE (globalny `ValidationPipe`; DTO tras od E1) | `app.module.ts`, `validation-exception.factory.ts`; `backend/test/http-baseline.e2e-spec.ts` D17 |
| 5 | XSS: zwykły tekst, escaping Reacta, zakaz `dangerouslySetInnerHTML` | K | D18 | ZROBIONE (reguła lint) | `eslint.config.mjs` (`dangerouslySetInnerHTML`, atrybut `style`) |
| 6 | CSP z nonce i `strict-dynamic`, bez `unsafe-inline` | C | D18 | ZROBIONE | `frontend/proxy.ts`; spike `/browse` bez błędów konsoli (D18 p.5, P50) |
| 7 | e-maile: wartości escapowane w szablonach HTML | K | D22 | ZROBIONE | `backend/src/mail/mail.templates.ts` (`escapeHtml`, linki tylko z `APP_ORIGIN`); `mail.service.spec.ts` |
| 8 | log injection (CWE-117): logi JSON, wartości jako pola | K | D15 | ZROBIONE | `logger.options.ts` (pino JSON, wartości jako pola) |
| 9 | OS command injection (CWE-78) | - | - | NIE DOTYCZY | brak wywołań powłoki (`child_process`) w kodzie aplikacji; do potwierdzenia testem grep |
| 10 | LDAP, XPath, EL/OGNL injection | - | - | NIE DOTYCZY | brak tych interpreterów w stacku |
| 11 | NoSQL injection | - | - | NIE DOTYCZY | tylko PostgreSQL; pola `jsonb` nie są odpytywane wyrażeniami od klienta |

## A06:2025 - Insecure Design

**Znaczenie: krytyczne.** Logika licytacji jest sercem aplikacji: wyścigi, sniping, shill bidding, manipulacja
czasem, upload plików, przepływy płatności. Błąd projektu nie da się naprawić implementacją.
**Zagrożenia:** T08, T09, T10, T15, T16, T27, T37, T38; MUC1, MUC4, MUC9.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | model zagrożeń przed kodem, aktualizowany per funkcja | P | `07-model-zagrozen.md` | ZROBIONE (wersja projektowa) | `07-model-zagrozen.md` |
| 2 | reguły licytacji: krok przebicia, limit górny, zakaz przebijania siebie | P | D8 | PLAN | |
| 3 | anti-sniping | P | D8 | PLAN | |
| 4 | transakcja + blokada wiersza przy ofercie; czas z bazy | P/K | D9 | PLAN | |
| 5 | zamykanie aukcji idempotentne, twardy warunek czasu | P | D28 | PLAN | |
| 6 | wykrywanie podejrzanych ofert (shill bidding) | P/K | D8, D15 | PLAN | |
| 7 | edycja ogłoszenia tylko przed pierwszą ofertą, historia zmian | P | D27 | PLAN | |
| 8 | weryfikacja hodowców, unikalny numer obrączki | P | D27 | PLAN | |
| 9 | upload: sygnatura bajtów, przekodowanie, limity (CWE-434) | P/K | D11 | PLAN | |
| 10 | płatność: status tylko z webhooka, kwota z serwera | P | D12 | PLAN | |
| 11 | brak pytań pomocniczych w odzyskiwaniu konta (tylko e-mail z tokenem) | P | D30 | ZROBIONE | reset tylko tokenem z e-maila: `auth.service.ts` (`forgotPassword`, `resetPassword`); `backend/test/auth.e2e-spec.ts` V10, VE11 |
| 12 | separacja warstw sieciowych (edge / data) | P/C | D25 | ZROBIONE | `docker-compose.yml`; VX12 ręcznie |
| 13 | testy przypadków nadużyć (misuse cases) obok przypadków użycia | K | CLAUDE.md §6 | PLAN | |

## A07:2025 - Authentication Failures

**Znaczenie: krytyczne.** Konta z dostępem do ofert i płatności, konto administratora.
**Zagrożenia:** T01, T03, T06, T07, T31, T33, T35.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | MFA TOTP: obowiązkowe dla admina, opcjonalne dla pozostałych | P/K | D6 | PLAN | |
| 2 | polityka haseł NIST: 12-128 znaków, lista 10k słabych haseł, bez rotacji | K | D5 | ZROBIONE | `backend/src/auth/password-policy.ts`, `common-passwords.txt`; `password-policy.spec.ts` V16, `backend/test/auth.e2e-spec.ts` V16 |
| 3 | jednakowe komunikaty (rejestracja, logowanie, reset) | K | D30 | ZROBIONE | `auth.constants.ts` (`REGISTER_ACCEPTED_MESSAGE`, `EMAIL_ACCEPTED_MESSAGE`), `auth.service.ts`; `backend/test/auth.e2e-spec.ts` V13; /qa 2026-12-23 |
| 4 | throttling IP + blokada konta czasowa | K/C | D30 | ZROBIONE | `auth.controller.ts` (`@Throttle`), `auth.service.ts` (`registerFailedLogin`); `backend/test/auth.e2e-spec.ts` V15, VE04 |
| 5 | krótki access token, rotowany refresh z wykrywaniem reuse | K | D3 | ZROBIONE | `backend/src/auth/sessions.service.ts` (`refresh`, `handleReuse`); `backend/test/auth.e2e-spec.ts` V09, VE20, VE03 |
| 6 | unieważnianie sesji: wylogowanie, zmiana/reset hasła, blokada konta | K | D3, D29 | ZROBIONE (wylogowanie, reset, blokada; zmiana hasła w E3) | `sessions.service.ts` (`revoke`, `revokeAll`), `jwt-auth.guard.ts`, `frontend/lib/api-client.ts` (wylogowanie po wygaśnięciu access tokenu: refresh i ponowienie, P51); `backend/test/auth.e2e-spec.ts` V10, V08; `frontend/lib/api-client.test.ts` VX14 |
| 7 | brak poświadczeń domyślnych i zaszytych w kodzie | P | D13 | PLAN | |
| 8 | weryfikacja `aud`/`iss` JWT; osobne `aud` dla wyzwania MFA | K | D3, D6 | ZROBIONE dla sesji (`aud` wyzwania MFA w E2) | `auth.module.ts`; `backend/test/auth.e2e-spec.ts` V07 |
| 9 | potwierdzenie e-maila przed pierwszym logowaniem | P | D29 | ZROBIONE | `auth.service.ts` (`EMAIL_NOT_VERIFIED` po poprawnym haśle, `verifyEmail`); `backend/test/auth.e2e-spec.ts` V13, V18 |
| 10 | e-mail o blokadzie konta i zmianie hasła | K | D22 | ZROBIONE | `mail.templates.ts` (`account-locked`, `password-changed`), `MAIL_LIMITS_PER_HOUR`; `mail.service.spec.ts` VE19; `backend/test/auth.e2e-spec.ts` V10 |
| 11 | sprawdzanie haseł w wyciekach (HIBP) | - | D5 | DŁUG | |

## A08:2025 - Software or Data Integrity Failures

**Znaczenie: wysokie.** Dane z zewnątrz (webhook Stripe), zależności i build, ciało żądań mapowane na obiekty.
**Zagrożenia:** T05, T11, T16, T18.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | podpis webhooka Stripe na surowym ciele, tolerancja czasu | K | D12 | PLAN | |
| 2 | idempotencja zdarzeń (`stripe_events`) i kontrola krzyżowa kwoty | K | D12 | PLAN | |
| 3 | mass assignment (CWE-915): `whitelist` + `forbidNonWhitelisted` | K | D17 | ZROBIONE | `app.module.ts` (`whitelist`, `forbidNonWhitelisted`); `backend/test/http-baseline.e2e-spec.ts` D17 |
| 4 | brak skryptów z obcych CDN (CWE-829/830): fonty i skrypty z własnej domeny, CSP | C | D18 | ZROBIONE | `next/font` serwuje fonty z własnej domeny, CSP `font-src 'self'` w `frontend/proxy.ts` |
| 5 | integralność buildu: lockfile, obrazy po digest, Actions po SHA, przegląd PR | C | D21 | PLAN | E0a: lockfile, digest obrazów; Actions i PR w E0b |
| 6 | deserializacja niezaufanych danych (CWE-502) | - | - | NIE DOTYCZY | tylko `JSON.parse` (nie wykonuje kodu); brak natywnej serializacji obiektów; ochrona przed prototype pollution: `class-transformer` tworzy instancje DTO, nie scala obiektów |
| 7 | podpisywanie obrazów (cosign) w produkcji | C | - | PLAN | `11-scenariusz-wdrozenia.md` |

## A09:2025 - Security Logging & Alerting Failures

**Znaczenie: wysokie.** Wymagany przez opis projektu „dziennik zdarzeń bezpieczeństwa”; bez alertów atak
w końcówce aukcji przejdzie niezauważony.
**Zagrożenia:** T17, T19.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | tabela `security_events` z typem, poziomem, użytkownikiem, IP, `requestId` | K | D15 | ZROBIONE | `backend/src/security-events/security-events.service.ts`; `security-events.e2e-spec.ts` VE18 |
| 2 | append-only wymuszone w bazie (trigger + uprawnienia) | C | D15, D16 | ZROBIONE | migracja `grants` (trigger + REVOKE); `backend/test/database-roles.e2e-spec.ts` V36, VX11 |
| 3 | logowane: auth, MFA, reset, odmowy dostępu, CSRF, odrzucone/podejrzane oferty, webhook, akcje admina | K | D15 | ZROBIONE dla auth, resetu, odmów i CSRF (MFA, oferty, webhook, admin w kolejnych etapach) | `security-events.service.ts` (`SecurityEventType`), agregacja R2; `backend/test/auth.e2e-spec.ts`, `security-events.e2e-spec.ts` VE18; V37 W TOKU |
| 4 | logi aplikacji JSON (pino) z redakcją sekretów (CWE-532) | K/C | D15 | ZROBIONE | `logger.options.ts`; `backend/test/auth.e2e-spec.ts` V35 (hasło-kanarek nie trafia do logu) |
| 5 | alert e-mail dla zdarzeń `HIGH` z ograniczeniem częstotliwości | K | D15 | PLAN | |
| 6 | panel admina z filtrami dziennika | K | D15 | PLAN | |
| 7 | `requestId` w logach i odpowiedziach błędów (korelacja) | K | D19 | ZROBIONE | `request-id.ts`, `logger.options.ts`, `all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` V34, D17 |
| 8 | retencja 90 dni | C | D15 | PLAN | |
| 9 | centralny system logów (Loki/ELK), SIEM | - | - | DŁUG | scenariusz wdrożenia |

## A10:2025 - Mishandling of Exceptional Conditions

**Znaczenie: wysokie.** Przerwana transakcja oferty/płatności, awarie usług zewnętrznych, nieobsłużone wyjątki,
„fail open” przy błędzie weryfikacji.
**Zagrożenia:** T09, T22, T28, T29.

| # | Rozwiązanie | Typ | Decyzja | Status | Kod / test |
|---|---|---|---|---|---|
| 1 | globalny filtr wyjątków jako ostatnia linia, bezpieczny komunikat + `requestId` | K | D19 | ZROBIONE | `all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` V34 |
| 2 | fail closed: brak konfiguracji = brak startu; błąd weryfikacji = odmowa | K | D19 | ZROBIONE (konfiguracja; weryfikacje od E1) | `app-config.ts`, `main.ts`; `app-config.spec.ts` V38 |
| 3 | transakcje z pełnym rollbackiem (oferta, zamknięcie, webhook) | K | D9, D12, D28 | PLAN | |
| 4 | timeouty i obsługa błędów usług zewnętrznych; e-mail poza transakcją | K | D22 | ZROBIONE dla e-maila (Stripe, Supabase w E4/E6) | `backend/src/mail/mail.service.ts` (`AbortSignal.timeout`, jedno ponowienie), `backend/src/common/after-commit.ts`; `mail.service.spec.ts` VE14, `after-commit.spec.ts` VE14, A3 |
| 5 | limity zasobów: ciało żądania, pliki, piksele, throttling | C | D11, D30 | PLAN | E0a: ciało 100 KB (Caddy + Express, `backend/test/http-baseline.e2e-spec.ts` D17 413), throttling VX09; pliki i piksele w E4 |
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
