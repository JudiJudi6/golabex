# Fragmenty kodu do raportu i obrony

Wymaganie: PDF §9 („Wybrane rozwiązania programistyczne i konfiguracyjne należy zilustrować fragmentami kodu
lub wskazać ich dokładne miejsce w repozytorium GitHub … wyjaśnić ich działanie i znaczenie dla bezpieczeństwa”)
i §10 (wskazanie kodu na obronie, wyjaśnienie mechanizmów bibliotek i frameworków).

## Jak prowadzić ten plik

1. Wpis powstaje, gdy powstaje ważny fragment (zabezpieczenie z `08-owasp-top10.md` albo pułapka z
   `09-katalog-podatnosci.md`). Zmiana kodu = aktualizacja zakresu wierszy w tej samej turze.
2. Format wpisu:
   - **ID i tytuł** (`F01 - Weryfikacja podpisu webhooka Stripe`)
   - **Plik i wiersze**: `backend/src/payments/stripe-webhook.controller.ts:L12-L40` (po utworzeniu repo:
     pełny link do GitHuba z hashem commita, żeby wiersze się nie przesunęły)
   - **Fragment** (najkrótszy, który pokazuje mechanizm)
   - **Co robi**: 2-4 zdania
   - **Dlaczego ważne dla bezpieczeństwa GołąbEx**: zagrożenie (T..), kategoria OWASP, decyzja (D..)
   - **Mechanizm biblioteki**: co robi za nas framework/biblioteka i co musimy wiedzieć o jego działaniu
     (PDF §4: „Autorzy powinni rozumieć działanie zastosowanych rozwiązań, również tych udostępnianych przez
     biblioteki i frameworki”)
   - **Test**: nazwa testu z `12-weryfikacja.md`
   - **Autor**: członek zespołu (do podziału prac i obrony)
3. Na koniec wybieramy do raportu ok. 15-20 najważniejszych; reszta zostaje jako materiał na obronę.

## Planowane wpisy

| ID | Fragment | Plik (docelowo) | Etap |
|---|---|---|---|
| F01 | walidacja konfiguracji przy starcie | `backend/src/config/app-config.ts`, `backend/src/main.ts` | E0 |
| F02 | globalne guardy i `@Public()` | `backend/src/app.module.ts`, `backend/src/common/auth/*` | E0/E1 |
| F03 | globalny filtr wyjątków z `requestId` | `backend/src/common/errors/all-exceptions.filter.ts` | E0 |
| F04 | redakcja logów pino | `backend/src/common/logging/logger.options.ts` | E0 |
| F05 | CSP z nonce | `frontend/proxy.ts` | E0 |
| F06 | role bazy i trigger append-only | `db/init/01-roles.sh`, migracja `grants` | E0 |
| F07 | utwardzenie kontenerów i segmentacja sieci | `docker-compose.yml`, `backend/Dockerfile`, `caddy/Caddyfile` | E0 |
| F08 | Argon2id i weryfikacja z atrapą | `backend/src/auth/passwords.service.ts` | E1 |
| F09 | ciasteczka sesji | `backend/src/auth/auth.cookies.ts` | E1 |
| F10 | JwtAuthGuard z sesją z bazy | `backend/src/common/auth/jwt-auth.guard.ts` | E1 |
| F11 | rotacja refresh i wykrywanie reuse | `backend/src/auth/sessions.service.ts` | E1 |
| F12 | OriginGuard (CSRF) | `backend/src/common/auth/origin.guard.ts` | E0a |
| F13 | tokeny e-mail (generowanie, hash, jednorazowość) | `backend/src/auth/tokens.ts`, `backend/src/auth/auth.service.ts` | E1 |
| F14 | szyfrowanie sekretu TOTP AES-256-GCM | `backend/src/auth/mfa.crypto.ts` | E2 |
| F15 | weryfikacja TOTP z ochroną przed powtórzeniem | `backend/src/auth/mfa.service.ts` | E2 |
| F16 | warunek właściciela w zapytaniu z blokadą wiersza | `backend/src/auctions/editable-auction.ts` | E4 |
| F17 | upload: sygnatura bajtów i przekodowanie sharp | `backend/src/auctions/image.ts` | E4 |
| F18 | składanie oferty w transakcji z `FOR UPDATE` | `backend/src/bids/place-bid.ts` | E5 |
| F19 | reguły licytacji i anti-sniping | `backend/src/bids/bid-rules.ts` | E5 |
| F20 | gateway WS tylko do odczytu | `backend/src/realtime/auctions.gateway.ts` | E5 |
| F21 | checkout z kwotą z bazy | `backend/src/payments/checkout.service.ts` | E6 |
| F22 | webhook: podpis, idempotencja, kontrola kwoty | `backend/src/payments/stripe-webhook.controller.ts`, `stripe-webhook.service.ts` | E6 |
| F23 | zamykanie aukcji idempotentne | `backend/src/payments/auction-closing.service.ts` | E6 |
| F24 | alerty `HIGH` z odczytu dziennika | `backend/src/security-events/security-alerts.service.ts` | E7 |
| F25 | licznik nieudanych logowań i blokada konta | `backend/src/auth/auth.service.ts` (od E2 `lockout.service.ts`, F34) | E1 |
| F26 | agregacja zdarzeń bezpieczeństwa per IP | `backend/src/security-events/security-events.service.ts` | E1 |
| F27 | praca po commicie | `backend/src/common/after-commit.ts` | E1 |
| F28 | limity wysyłki e-maili | `backend/src/mail/mail.service.ts` | E1 |
| F29 | token z fragmentu URL, formularze czytane przy wysłaniu | `frontend/lib/url-token.ts`, `frontend/lib/use-submit.ts` | E1 |
| F30 | kody zapasowe: HKDF, generowanie, normalizacja, HMAC | `backend/src/auth/mfa.crypto.ts` | E2 |
| F31 | zużycie kodu zapasowego jednym warunkowym zapytaniem | `backend/src/auth/mfa.service.ts` | E2 |
| F32 | wyzwanie MFA z osobnym `aud` i ciasteczkiem | `backend/src/auth/sessions.service.ts`, `auth.service.ts`, `auth.cookies.ts`, `auth.controller.ts` | E2 |
| F33 | `verifyMfa`: konto z bazy, drugi składnik i sesja w jednej transakcji | `backend/src/auth/auth.service.ts` | E2 |
| F34 | atomowa blokada konta wspólna dla hasła, kodu i step-upu (`LockoutService.attempt`, D33) | `backend/src/auth/lockout.service.ts`, `backend/src/auth/mfa.service.ts` | E2 |
| F35 | włączenie MFA: warunkowe przeniesienie sekretu, krok, nowe kody, inne sesje | `backend/src/auth/mfa.service.ts` | E2 |
| F36 | admin bez wyłączania MFA, `create-admin --reset-mfa`, hasło ze stdin | `backend/src/auth/mfa.service.ts`, `admin-accounts.service.ts`, `backend/src/cli/create-admin.ts` | E2 |
| F37 | frontend: routing MFA, `AdminMfaGate`, ponowienie tylko po `UNAUTHENTICATED` | `frontend/lib/auth-routing.ts`, `frontend/components/admin-mfa-gate.tsx`, `frontend/lib/api-client.ts` | E2 |
| F38 | `RolesGuard`: jawne role, MFA admina z czterema wyjątkami | `backend/src/common/auth/roles.guard.ts`, `roles.decorator.ts` | E3 |
| F39 | zmiana hasła: step-up, polityka, jedna transakcja | `backend/src/auth/account.service.ts` | E3 |
| F40 | blokada użytkownika: warunkowy `UPDATE`, idempotencja, bez adminów | `backend/src/auth/admin-accounts.service.ts` | E3 |
| F41 | decyzja o wniosku hodowcy: warunkowy `UPDATE`, rola tylko `BUYER` → `BREEDER` | `backend/src/breeder-applications/breeder-applications.service.ts` | E3 |
| F42 | `@Trim()`: tekst wolny przycinany przed walidacją | `backend/src/common/http/trim.ts`, `admin.dto.ts` | E3 |
| F43 | miejsce uploadu: 2 naraz, najwyżej 1 na użytkownika | `backend/src/auctions/upload-slot.interceptor.ts` | E4 |
| F44 | publikacja kontra blokada konta: `FOR SHARE` na koncie | `backend/src/common/auth/lock-active-account.ts`, `auctions.service.ts` | E4 |
| F45 | `canViewAuction`: jedna reguła widoczności | `backend/src/auctions/can-view-auction.ts` | E4 |
| F46 | zdjęcia: wszystko albo nic, storage poza transakcją | `backend/src/auctions/photos.service.ts` | E4 |
| F47 | wygaszanie płatności: najpierw Stripe, potem baza | `backend/src/payments/payment-expiry.service.ts` | E6 |
| F48 | wspólna transakcja z limitem czekania na blokadę | `backend/src/prisma/locking-transaction.ts` | E6 |
| F49 | blokada i odblokowanie aukcji | `backend/src/auctions/auction-moderation.service.ts`, `block-auctions.ts` | E7 |
| F50 | zgłoszenie i jedna decyzja o nim | `backend/src/reports/reports.service.ts` | E7 |
| F51 | CI bez sekretów, audyt w dwóch krokach, zakaz logiki serwerowej we froncie | `.github/workflows/ci.yml`, `pnpm-workspace.yaml`, `scripts/check-frontend.mjs` | E0b |
| F52 | produkcja: jedna domena, TLS, HSTS i odmowa startu | `docker-compose.prod.yml`, `caddy/Caddyfile` | E8 |
| F53 | dolny próg czasu odpowiedzi | `backend/src/common/http/response-floor.ts`, `backend/src/auth/auth.controller.ts` | E8 |
| F54 | poprzednia sesja Stripe zamknięta przed nową | `backend/src/payments/checkout.service.ts` | E8 |
| F55 | ponowne sprawdzenie konta przed założeniem sesji | `backend/src/auth/auth.service.ts` | E8 |
| F56 | obraz uruchomieniowy bez menedżerów pakietów | `backend/Dockerfile` | E8 |

## Wpisy

Zakresy wierszy według commita `760b26e` na gałęzi `feat/e0a-skeleton`. Po utworzeniu repozytorium GitHub
zamieniamy je na linki z hashem. Autor wszystkich wpisów E0a: do ustalenia przy podziale prac (obszar osoby C
w `14-plan-implementacji.md`).

### F01 - Walidacja konfiguracji przy starcie (fail closed)

**Plik i wiersze:** `backend/src/config/app-config.ts:L29-L82`, `backend/src/main.ts:L27-L34`

```ts
const jwtAccessSecret = required('JWT_ACCESS_SECRET');
if (jwtAccessSecret !== '' && Buffer.byteLength(jwtAccessSecret) < MIN_JWT_SECRET_BYTES) {
  fail('JWT_ACCESS_SECRET', `must be at least ${MIN_JWT_SECRET_BYTES} bytes`, 'clear it and run pnpm env:init');
}
```

**Co robi:** `parseConfig` czyta zmienne środowiska raz, zbiera wszystkie błędy w jednym przebiegu i zwraca
zamrożony obiekt `AppConfig` albo listę linii `CONFIG_INVALID <ZMIENNA>: <reguła>. Fix: <wskazówka>`.
`main.ts` przy błędzie wypisuje linie i kończy proces kodem 1, zanim powstanie moduł Nest. Mailpit jest
odrzucany poza `development` i `test`.

**Dlaczego ważne:** brak sekretu albo słaby sekret nie może skończyć się startem z wartością awaryjną (P32, T23,
A02/A10, D19). Komunikat podaje nazwę zmiennej, ale nigdy jej wartości, więc nie wycieka do logów kontenera.

**Mechanizm biblioteki:** brak; świadomie zrezygnowaliśmy z `@nestjs/config`, bo jego walidacja przy imporcie
modułu kończy się stack trace zamiast czytelnego komunikatu (D19 p.1). `AppConfig` to klasa abstrakcyjna użyta
jako token DI, więc serwisy dostają tylko sparsowane, typowane wartości.

**Test:** `backend/src/config/app-config.spec.ts`: V38, VX01 (brak sekretu, zły `NODE_ENV`, mailpit w produkcji,
wszystkie błędy naraz, wartość nie trafia do komunikatu).

### F02 - Globalne guardy i `@Public()` (deny by default)

**Plik i wiersze:** `backend/src/app.module.ts:L50-L53`, `backend/src/common/auth/jwt-auth.guard.ts:L25-L30`

```ts
{ provide: APP_GUARD, useClass: IpThrottlerGuard },
{ provide: APP_GUARD, useClass: OriginGuard },
{ provide: APP_GUARD, useClass: JwtAuthGuard },
{ provide: APP_GUARD, useClass: RolesGuard },
```

**Co robi:** cztery guardy globalne w stałej kolejności: limit żądań per IP, kontrola `Origin` dla metod
zmieniających stan, uwierzytelnienie, rola (F38). `JwtAuthGuard` przepuszcza bez sesji tylko trasy oznaczone `@Public()`;
każdą inną odrzuca kodem 401 `UNAUTHENTICATED`, jeśli token i sesja z bazy nie przejdą sprawdzenia (F10).

**Dlaczego ważne:** nowa trasa bez adnotacji jest domyślnie zamknięta (P05, A01, D14). Kolejność sprawia, że
zalew żądań jest cięty przed jakąkolwiek pracą, a żądanie cross-site przed sprawdzaniem sesji.

**Mechanizm biblioteki:** Nest uruchamia guardy z `APP_GUARD` w kolejności rejestracji dla każdej trasy
kontrolera; `Reflector.getAllAndOverride` czyta metadane `@Public()` z metody i klasy.

**Test:** `backend/test/http-baseline.e2e-spec.ts`: D14 (trasa bez `@Public()` → 401);
`backend/test/route-inventory.e2e-spec.ts`: D14 (każda trasa opisana w `06-rest-api.md`, każda niepubliczna → 401).

### F03 - Globalny filtr wyjątków z `requestId`

**Plik i wiersze:** `backend/src/common/errors/all-exceptions.filter.ts:L29-L71`

```ts
const { code, fields, details } = this.classify(exception, response);
if (ErrorCode[code].status === 500) {
  this.logger.error({ err: exception, requestId }, 'Unhandled error');
}
const body: ErrorBody = { error: { code, message: ErrorCode[code].message, requestId } };
```

**Co robi:** każdy wyjątek (nasz `ApiError`, wyjątek Nest, błąd parsera body, limit throttlera, nieznany błąd)
zamienia na kod z zamkniętego rejestru `error-codes.ts`, stały komunikat i `requestId`. Nieznane błędy stają się
`INTERNAL_ERROR` 500 i trafiają tylko do logu serwera.

**Dlaczego ważne:** klient nigdy nie dostaje stack trace, nazw tabel ani komunikatu Prismy (P27, A02/A10, D19);
`requestId` łączy zgłoszenie użytkownika z wpisem w logu.

**Mechanizm biblioteki:** `@Catch()` bez argumentów łapie wszystko, co przejdzie przez pipeline Nest, łącznie
z błędami middleware. Błędy body-parsera Expressa niosą pola `type` i `status`, które filtr mapuje (413, 400).

**Test:** `backend/test/http-baseline.e2e-spec.ts`: V34 (wymuszony błąd bez szczegółów), D17 (zły JSON, 413).

### F04 - Logi pino: redakcja i minimalne serializery

**Plik i wiersze:** `backend/src/common/logging/logger.options.ts:L5-L33`

```ts
req: (request: { id: string; method: string; url: string; raw: { ip?: string } }) => ({
  id: request.id,
  method: request.method,
  path: request.url.split('?')[0],
  clientIp: request.raw.ip,
}),
```

**Co robi:** log żądania zawiera tylko id, metodę, ścieżkę bez query i IP klienta. Nagłówki `cookie`,
`authorization`, `stripe-signature`, `set-cookie` i pola typu `password`, `token`, `code`, `secret` są
zastępowane `[REDACTED]`. Health check nie jest logowany automatycznie.

**Dlaczego ważne:** logi nie mogą stać się wyciekiem sesji ani haseł (P28, CWE-532, A09, D15). `clientIp`
pochodzi z `req.ip` po `trust proxy`, czyli z adresu, który widzi Caddy, a nie adresu kontenera Caddy
(poprawka z `/review` 2026-12-23).

**Mechanizm biblioteki:** pino-http owija serializer i przekazuje oryginalne żądanie w `raw`; `redact` działa na
ścieżkach obiektu w momencie zapisu (fast-redact), bez kopiowania całego obiektu.

**Test:** ręcznie: log żądania z `clientIp` 2026-12-23; test redakcji w E1.

### F05 - CSP z nonce w Next.js

**Plik i wiersze:** `frontend/lib/csp.ts:L14-L27`, nonce i nagłówek w `frontend/proxy.ts`

```ts
`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
`style-src 'self' 'nonce-${nonce}'`,
```

**Co robi:** dla każdego żądania strony generuje 16-bajtowy nonce, ustawia nagłówek `Content-Security-Policy`
w odpowiedzi i w nagłówkach żądania, z których Next czyta nonce przy renderowaniu własnych skryptów.
Statyczne zasoby `_next/static` i prefetch są pominięte.

**Dlaczego ważne:** wstrzyknięty skrypt bez nonce się nie wykona, nawet gdy XSS przejdzie przez inne warstwy
(P10, A05, D18). Brak `unsafe-inline` także dla stylów; dlatego mamy własne strony 404 i błędów (P50).

**Mechanizm biblioteki:** Next 16 uruchamia `proxy.ts` przed renderowaniem; strony muszą być dynamiczne
(`force-dynamic`), bo nonce jest inny przy każdym żądaniu. `strict-dynamic` pozwala skryptom z nonce ładować
kolejne chunki.

**Test:** spike `/browse` 2026-12-23: `/` i 404 bez naruszeń CSP w konsoli (D18 p.5); e2e nagłówka w E8.

### F06 - Role bazy i trigger append-only

**Plik i wiersze:** `db/init/01-roles.sh:L9-L17`, `backend/prisma/migrations/20261223000100_grants/migration.sql:L1-L14`

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO golabex_app;
REVOKE UPDATE, DELETE ON "security_events", "bids", "auction_revisions", "stripe_events" FROM golabex_app;
REVOKE ALL ON "_prisma_migrations" FROM golabex_app;
```

**Co robi:** aplikacja łączy się rolą `golabex_app` bez prawa DDL; migracje wykonuje osobny kontener rolą
`golabex_migrator`, właścicielem bazy. Dziennik, oferty, historia zmian i zdarzenia Stripe są dla aplikacji
tylko do dopisywania; trigger blokuje `UPDATE`/`DELETE` dziennika nawet dla właściciela. `PUBLIC` nie ma
`CONNECT` do żadnej bazy.

**Dlaczego ważne:** SQL injection albo przejęcie procesu backendu nie pozwala zatrzeć śladów, zmienić oferty
ani schematu (A01/A09, D15, D16, T13).

**Mechanizm biblioteki:** skrypty z `/docker-entrypoint-initdb.d` obraz Postgresa uruchamia tylko przy pustym
wolumenie; hasła idą przez zmienne `psql -v`, więc nie lądują w tekście SQL.

**Test:** `backend/test/database-roles.e2e-spec.ts`: VX11 (odmowy dla `golabex_app`, brak połączenia z `postgres`),
V36 (trigger dla właściciela).

### F07 - Utwardzenie kontenerów i segmentacja sieci

**Plik i wiersze:** `docker-compose.yml:L3-L7` (`x-hardening`), `docker-compose.yml:L147-L153` (sieci),
`caddy/Caddyfile:L1-L45`, `backend/Dockerfile:L26-L35`

```yaml
x-hardening: &hardening
  read_only: true
  cap_drop: [ALL]
  security_opt: ["no-new-privileges:true"]
```

**Co robi:** każda usługa ma system plików tylko do odczytu, zero capabilities, zakaz eskalacji, użytkownika
nie-root (także `stripe` z profilu deweloperskiego, V44) i limit pamięci. Sieci `data` (Postgres) i `web` (frontend) są `internal`, port publikuje tylko Caddy
na `127.0.0.1`. Caddy dokłada wspólne nagłówki, usuwa `Server`, limituje ciało `/api` do 100 KB.

**Dlaczego ważne:** przejęty frontend nie dosięgnie bazy ani internetu; przejęty backend nie zapisze binarki
na dysku kontenera (A02, A06, D25, T34).

**Mechanizm biblioteki:** Docker tworzy osobny most na sieć; `internal: true` odcina bramę do hosta.
Caddy nadpisuje `X-Forwarded-For` dla klientów spoza `trusted_proxies`, więc Express z `trust proxy` 1 bierze
prawdziwy IP klienta.

**Test:** V44 i VX12 ręcznie 2026-12-23 (`docker inspect`, próby połączeń między kontenerami); automatycznie w E8.

### F12 - OriginGuard (CSRF)

**Plik i wiersze:** `backend/src/common/auth/origin.guard.ts:L16-L26` (commit `5ef8871`; od E1 odrzucenie zapisuje
zagregowane `ORIGIN_REJECTED`, F26),
`backend/src/common/http/json-only.middleware.ts:L8-L19`

```ts
if (request.headers.origin !== this.config.appOrigin) {
  throw new ApiError('ORIGIN_REJECTED');
}
```

**Co robi:** `POST`, `PUT`, `PATCH`, `DELETE` muszą mieć nagłówek `Origin` równy `APP_ORIGIN`; brak nagłówka też
jest odmową. Middleware JSON-only odrzuca kodem 415 ciało inne niż `application/json`.

**Dlaczego ważne:** dwie z trzech warstw ochrony CSRF (D4, P11, A01); formularz HTML z obcej strony nie wyśle ani
poprawnego `Origin`, ani JSON-a bez preflightu. Trzecia warstwa to `SameSite=Strict` na ciasteczkach sesji (F09).

**Mechanizm biblioteki:** przeglądarka sama ustawia `Origin` dla żądań nie-GET i strona nie może go nadpisać;
`Referrer-Policy same-origin` w Caddy nie zamienia go na `null` dla naszej domeny.

**Test:** `backend/test/http-baseline.e2e-spec.ts`: D4 (brak i obcy `Origin`), VE17 (415, `charset` dozwolony).

## Wpisy E1

Zakresy wierszy według commita `5ef8871` na gałęzi `feat/e1-auth`. Obszar osoby A (uwierzytelnianie, sesje,
reset hasła, polityka haseł) w `14-plan-implementacji.md`, oprócz F25-F27 (dziennik zdarzeń: osoba C).

### F08 - Argon2id, semafor i weryfikacja z atrapą

**Plik i wiersze:** `backend/src/auth/passwords.service.ts:L7-L31`, `backend/src/common/semaphore.ts:L3-L31`, `backend/src/auth/auth.service.ts:L102-L106`

```ts
    if (user === null) {
      await this.passwords.verifyAgainstDummy(dto.password);
      await this.events.recordAggregated('LOGIN_FAILED', 'INFO', context);
      throw new ApiError('INVALID_CREDENTIALS');
    }
```

**Co robi:** hasła są hashowane Argon2id (m=19456 KiB, t=2, p=1, parametry OWASP). Przy starcie modułu powstaje
hash losowego ciągu; logowanie na nieistniejący e-mail weryfikuje hasło względem niego, więc obie ścieżki liczą
Argon2id. `Semaphore` ogranicza równoległe hashowanie i długość kolejki; przepełnienie kończy się `503 SERVICE_BUSY`.
Przy udanym logowaniu `needsRehash` podnosi parametry starego hasha.

**Dlaczego ważne:** obie ścieżki logowania mają podobny koszt (P22, A07, D5; resztę różnicy zakrywa dolny próg czasu, F53); kosztowna funkcja hasha nie
staje się sposobem na zajęcie całego CPU serwera zalewem logowań (A06, T dostępności).

**Mechanizm biblioteki:** `argon2` (binding do referencyjnej implementacji C) zapisuje w hashu algorytm,
parametry i sól (`$argon2id$v=19$m=19456,t=2,p=1$...`), a `verify` czyta je z hasha, więc zmiana parametrów nie
psuje starych haseł. Liczenie odbywa się w puli wątków libuv, dlatego bez semafora wiele żądań czekałoby
w puli i blokowało inne operacje I/O.

**Test:** `backend/src/auth/passwords.service.spec.ts`: V17 (parametry, rehash), semafor (`SERVICE_BUSY`);
pomiar czasu V14: `12` §3.9.

### F09 - Ciasteczka sesji

**Plik i wiersze:** `backend/src/auth/auth.cookies.ts:L5-L19`

```ts
const BASE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict' };
response.cookie(ACCESS_COOKIE, session.accessToken, { ...BASE, path: '/', maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000 });
response.cookie(REFRESH_COOKIE, session.refreshToken, {
  ...BASE,
  path: REFRESH_COOKIE_PATH,
  maxAge: Math.max(0, session.expiresAt.getTime() - Date.now()),
});
```

**Co robi:** access token (15 min) w `__Host-gx_access` na ścieżce `/`, refresh token w `__Secure-gx_refresh`
tylko na `/api/v1/auth`, z czasem życia równym pozostałemu czasowi sesji (7 dni bezwzględnie, rotacja go nie
przedłuża). Wylogowanie i nieudany refresh czyszczą oba ciasteczka.

**Dlaczego ważne:** JavaScript strony nie odczyta tokenu nawet przy XSS (P01, A07); `SameSite=Strict` to trzecia
warstwa ochrony CSRF obok `OriginGuard` i JSON-only (P11, D4); wąska ścieżka sprawia, że refresh token nie jest
wysyłany z żadnym innym żądaniem.

**Mechanizm biblioteki:** prefiks `__Host-` przeglądarka akceptuje tylko z `Secure`, `Path=/` i bez `Domain`,
a `__Secure-` tylko z `Secure`; poddomena nie może więc nadpisać ciasteczka. Express `res.cookie` przelicza
`maxAge` (ms) na `Max-Age` (s) i `Expires`.

**Test:** `backend/test/auth.e2e-spec.ts`: V06.

### F10 - JwtAuthGuard: token plus sesja i status z bazy

**Plik i wiersze:** `backend/src/common/auth/jwt-auth.guard.ts:L25-L74`,
`backend/src/auth/auth.module.ts:L25`

```ts
if (
  session === null ||
  session.userId !== claims.sub ||
  session.revokedAt !== null ||
  session.expiresAt <= new Date() ||
  session.user.status !== 'ACTIVE'
) {
  throw new ApiError('UNAUTHENTICATED');
}
```

**Co robi:** guard czyta access token z ciasteczka, weryfikuje podpis z przypiętym `HS256`, `iss` i `aud`, potem
pobiera sesję z bazy i sprawdza, czy należy do `sub`, nie jest odwołana ani wygasła, a konto jest aktywne. Rola
w `request.user` pochodzi z bazy, nie z tokenu. Zły podpis zapisuje zagregowane `ACCESS_DENIED`; wygasły token nie.

**Dlaczego ważne:** wylogowanie, reset hasła i blokada konta działają od następnego żądania, a nie dopiero po
wygaśnięciu tokenu (P03, P25, A01, A07, D3). Pomyłka algorytmu (`alg: none`, HS/RS) nie przechodzi (P02, A04).

**Mechanizm biblioteki:** `@nestjs/jwt` opakowuje `jsonwebtoken`; `verifyOptions` z modułu trafiają do każdego
`verifyAsync`. `jsonwebtoken` 9 odrzuca `alg: none`, gdy podano sekret, a lista `algorithms` zamyka resztę.

**Test:** `backend/test/auth.e2e-spec.ts`: V07 (obcy sekret, brak algorytmu, zły `aud`, wygasły, obca sesja), V08.

### F11 - Rotacja refresh tokenu i wykrywanie ponownego użycia

**Plik i wiersze:** `backend/src/auth/sessions.service.ts:L36-L103`

```ts
const consumed = await tx.refreshToken.updateMany({
  where: { id: record.id, usedAt: null },
  data: { usedAt: new Date() },
});
return consumed.count === 1 ? this.issueRefreshToken(session.id, tx) : null;
```

**Co robi:** każdy refresh zużywa token warunkowym `UPDATE ... WHERE used_at IS NULL` i wydaje następny w tej
samej transakcji. Gdy token był już użyty, sesja zostaje odwołana; jeśli jego następca też był użyty, zdarzenie
ma poziom `HIGH` (`REFRESH_TOKEN_REUSE`), w przeciwnym razie `WARN` (`_UNCONFIRMED`, np. dwie karty naraz).

**Dlaczego ważne:** skradziony refresh token działa najwyżej do pierwszego użycia przez właściciela; potem
ponowne użycie zabija całą sesję i zostawia ślad w dzienniku (A07, A09, D3). Warunkowy zapis zamiast
„odczytaj, potem zapisz” wyklucza dwa równoległe odświeżenia tym samym tokenem (P42).

**Mechanizm biblioteki:** Prisma `updateMany` zwraca liczbę zmienionych wierszy; Postgres blokuje wiersz na czas
transakcji, więc drugi `UPDATE` czeka i po commicie pierwszego widzi już `used_at`.

**Test:** `backend/test/auth.e2e-spec.ts`: V09, VE20, VE03 (dwa równoległe refresh).

### F13 - Tokeny e-mail: generowanie, hash, jednorazowość

**Plik i wiersze:** `backend/src/auth/tokens.ts:L1-L10`, `backend/src/auth/auth.service.ts:L63-L82`

```ts
export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

export function hashToken(token: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(token).digest());
}
```

**Co robi:** tokeny weryfikacji e-maila, resetu hasła i refresh to 32 losowe bajty (43 znaki base64url).
W bazie jest tylko SHA-256; wyszukanie idzie po hashu. Użycie tokenu to warunkowe `updateMany` z `usedAt: null`,
a link w e-mailu niesie token we fragmencie `#token=`, zbudowany z `APP_ORIGIN`.

**Dlaczego ważne:** wyciek bazy nie daje gotowych tokenów (P23, A04); token nie trafia do logów proxy ani nagłówka
`Referer` (P45); link nie da się przekierować podrobionym `Host` (P24).

**Mechanizm biblioteki:** `crypto.randomBytes` korzysta z CSPRNG systemu. Zwykłe SHA-256 bez soli wystarcza, bo
token ma 256 bitów entropii; słownik ani tęcza nie mają tu zastosowania (inaczej niż przy hasłach).

**Test:** `backend/test/auth.e2e-spec.ts`: V18, VE03, V19.

### F25 - Licznik nieudanych logowań w jednym zapytaniu i blokada poza transakcją

**Plik i wiersze:** `backend/src/auth/lockout.service.ts:L60-L71` (do E2 w `auth.service.ts`)

```ts
const rows = await tx.$queryRaw<{ failed_login_count: number }[]>`
  UPDATE users SET
    failed_login_count = CASE
      WHEN failed_login_window_start IS NULL
        OR failed_login_window_start < now() - make_interval(mins => ${FAILED_LOGIN_WINDOW_MINUTES}::int)
      THEN 1 ELSE failed_login_count + 1 END,
  ...
  WHERE id = ${subject.id}::uuid
  RETURNING failed_login_count`;
```

**Co robi:** każde złe hasło zwiększa licznik w oknie 15 minut jednym atomowym `UPDATE ... RETURNING`; piąta
porażka ustawia `locked_until` na 15 minut, zapisuje `ACCOUNT_LOCKED` i wysyła e-mail po zakończeniu żądania.
Wszystkie te zapisy są commitowane osobno, zanim serwis rzuci `INVALID_CREDENTIALS`.

**Dlaczego ważne:** blokada liczy się per konto, więc zmiana IP jej nie omija (A07, D29); równoległe próby nie gubią
inkrementacji (VE04); wyjątek HTTP nie wycofuje zapisu odrzucenia (P43). Odpowiedź zablokowanego konta jest taka
sama jak przy złym haśle (P21).

**Mechanizm biblioteki:** `$queryRaw` z tagged template wysyła wartości jako parametry zapytania, nie jako tekst
SQL (P08); `make_interval` i `now()` liczy Postgres, więc zegar procesu nie ma wpływu na okno.

**Test:** `backend/test/auth.e2e-spec.ts`: V15 (blokada mimo zmiany IP), VE04 (pięć równoległych prób, stare
porażki poza oknem).

**Po E2:** kod przeniesiony do `backend/src/auth/lockout.service.ts` (`LockoutService`) i używany też przez MFA;
aktualny fragment: F34.

### F26 - Agregacja zdarzeń bezpieczeństwa per IP

**Plik i wiersze:** `backend/src/security-events/security-events.service.ts:L98-L147`

```ts
    const source = subject === undefined ? clientKey(context.ip) : `${subject.userId}|${subject.reason}|${subject.route}`;
    const key = `${type}|${source}`;
    const now = Date.now();
    const current = this.windows.get(key);
    if (current !== undefined && now - current.startedAt < SECURITY_EVENT_WINDOW_MS) {
      current.count += 1;
      return;
    }
```

**Co robi:** `ORIGIN_REJECTED`, zły podpis webhooka i `LOGIN_FAILED` dla nieznanego e-maila są liczone per IP (dla IPv6 per /64), a `ACCESS_DENIED`
per użytkownik, powód i trasa. Pierwsze zdarzenie zapisuje się od razu, a kolejne w oknie 60 s tylko liczą; po zamknięciu okna powstaje jeden
wiersz podsumowania z `count`, jeśli było ich więcej niż jedno. Zamknięcie aplikacji zapisuje otwarte okna.

**Dlaczego ważne:** zalew odrzuconych żądań nie zamienia się w zalew zapisów do bazy (A09, A06), a dziennik nadal
pokazuje pierwszy sygnał bez opóźnienia i skalę ataku w podsumowaniu (D15, R2 w `design/auth.md`).

**Mechanizm biblioteki:** okna żyją w pamięci procesu; `setInterval(...).unref()` nie blokuje zamknięcia, a hook
Nest `beforeApplicationShutdown` wykonuje się przed `onApplicationShutdown` Prismy, więc podsumowania zdążą się
zapisać przed rozłączeniem bazy.

**Test:** `backend/test/security-events.e2e-spec.ts`: VE18; `backend/test/roles.e2e-spec.ts`: VE50; `backend/src/common/http/client-key.spec.ts`: VE49.

### F27 - Praca po commicie (`AfterCommit.run`)

**Plik i wiersze:** `backend/src/common/after-commit.ts:L11-L34`

```ts
  run(task: string, work: () => void | Promise<unknown>): void {
    const execution = Promise.resolve()
      .then(async () => void (await work()))
      .catch((error: unknown) => this.report(task, error));
    this.pending.add(execution);
    void execution.finally(() => this.pending.delete(execution));
  }
```

**Co robi:** jedyna droga uruchomienia pracy po zatwierdzeniu transakcji (wysyłka e-maila). Zadanie startuje po
powrocie z wywołującej funkcji, każdy błąd zamienia się w log i zdarzenie `AFTER_COMMIT_FAILED`, a zamknięcie
aplikacji czeka na zadania w toku.

**Dlaczego ważne:** e-mail nie wychodzi, gdy transakcja się wycofała (A3), wolny dostawca poczty nie wydłuża
odpowiedzi (P49), a odrzucony promise nie zabija procesu (P46, A10). ESLint `no-floating-promises` blokuje
wywołania asynchroniczne bez obsługi.

**Mechanizm biblioteki:** Node przy nieobsłużonym odrzuceniu promise domyślnie kończy proces
(`--unhandled-rejections=throw`); `.catch` na końcu łańcucha to wyklucza.

**Test:** `backend/src/common/after-commit.spec.ts`: VE14, A3; `backend/test/auth.e2e-spec.ts`: A3.

### F28 - Limity wysyłki e-maili per odbiorca i dzienny budżet

**Plik i wiersze:** `backend/src/mail/mail.service.ts:L60-L77`, `backend/src/mail/mail.constants.ts:L11-L26`

```ts
  private admit(to: string, template: MailTemplateName, pool: BudgetPool | null, now: number): boolean {
    this.prune(now);
    const key = rateKey(to, template);
    const window = TEMPLATE_RATE_WINDOWS_MS[template] ?? MAIL_RATE_WINDOW_MS;
    const recent = (this.recentSends.get(key) ?? []).filter((time) => now - time < window);
    if (recent.length >= MAIL_LIMITS_PER_WINDOW[template]) {
      return false;
    }
    if (pool !== null) {
      const used = this.usedToday(pool, now);
      if (used >= Math.floor(this.config.mail.dailyBudget * BUDGET_POOL_SHARES[pool])) {
        return false;
      }
      this.poolUsage.set(pool, { day: utcDay(now), count: used + 1 });
    }
    this.recentSends.set(key, [...recent, now]);
    return true;
  }
```

**Co robi:** każdy szablon ma limit na odbiorcę (weryfikacja 3/h, reset 3 na 30 min, zmiana hasła 3/h, próba
rejestracji 1/h, blokada 1/h), a dzienny budżet z konfiguracji dzieli się na trzy osobne pule: połowa dla e-maili, które obcy może
wywołać masowo (weryfikacja, próba rejestracji, blokada po błędnych hasłach, przebicie, reset konta niepotwierdzonego), ćwierć dla resetów
kont potwierdzonych i ćwierć dla pozostałych powiadomień. Wyczerpanie jednej puli nie zabiera miejsca innym (D48, P78). Alert `HIGH` jest poza pulami.
Okno limitu resetów (30 min) jest równe życiu linku, więc odmowa znaczy, że w skrzynce są działające linki (D47 p.5). Wiadomość ponad limit nie wychodzi i zapisuje
`EMAIL_SUPPRESSED`; błąd dostawcy po jednej ponownej próbie zapisuje `EMAIL_FAILED` i oddaje miejsce w limicie i w puli.

**Dlaczego ważne:** formularze publiczne (rejestracja, reset, ponowna weryfikacja) nie stają się narzędziem do
zasypywania czyjejś skrzynki ani do wyczerpania limitu konta Resend (A06, A04, D22).

**Mechanizm biblioteki:** brak; wysyłka przez `fetch` bez SDK (R1 w `design/auth.md`), z limitem czasu
`AbortSignal.timeout`.

**Test:** `backend/src/mail/mail.service.spec.ts`: VE19 (limit per odbiorca, dzienny budżet), VE47 (pule), VE45 (okno resetu), VE43 (nieudana wysyłka nie zużywa limitu), VE14 (ponowna
próba i `EMAIL_FAILED` bez tokenu), V19.

### F29 - Token z fragmentu URL i formularze czytane przy wysłaniu

**Plik i wiersze:** `frontend/lib/url-token.ts:L1-L14`, `frontend/lib/use-submit.ts:L19-L46`

```ts
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function parseHashToken(hash: string): string | null {
  const token = new URLSearchParams(hash.slice(1)).get('token');
  return token !== null && TOKEN_PATTERN.test(token) ? token : null;
}
```

**Co robi:** strony `/verify-email` i `/reset-password` czytają token z `location.hash`, od razu usuwają fragment
z paska adresu i historii, a token o złym kształcie traktują jak nieważny link bez wysyłania go do API.
Formularze auth są niekontrolowane: `useSubmit` czyta wartości z `FormData` w chwili wysłania.

**Dlaczego ważne:** token nie zostaje w historii przeglądarki ani nie trafia do `Referer` (P45); użytkownik widzi
jasny komunikat zamiast surowego błędu walidacji. Formularze niekontrolowane naprawiają błąd z `/qa` E1: wartości
wpisane przed hydratacją Reacta ginęły, a logowanie wysyłało pusty e-mail.

**Mechanizm biblioteki:** przeglądarka nigdy nie wysyła fragmentu (`#...`) w żądaniu HTTP; `history.replaceState`
zmienia URL bez przeładowania i bez nowego wpisu w historii. Next.js renderuje formularz po stronie serwera,
a kontrolowany `<input value>` przy hydratacji nadpisuje DOM stanem Reacta.

**Test:** `frontend/lib/url-token.test.ts`: VX13; /qa E1 (`12-weryfikacja.md` §3.1).

## Wpisy E2

Zakresy wierszy według stanu gałęzi `feat/e2-mfa` po poprawkach z `/review` i `/cso` (D33). Obszar osoby A (uwierzytelnianie, sesje, MFA)
w `14-plan-implementacji.md`; F36 dotyka też obszaru osoby C (admin). Poprawka D33 z przeglądu `/cso` E2 (blokada
sprawdzana i zapisywana atomowo w `LockoutService.attempt()`) zmienia `lockout.service.ts`, `auth.service.ts`
i ścieżki step-up, a przegląd zmienia też `admin-accounts.service.ts` (`resetMfa` odmawia, gdy MFA wyłączone): po
commicie poprawek F33, F34 i F36 (zakresy i treść) oraz zakresy w `mfa.service.ts` do aktualizacji.

### F14 - Szyfrowanie sekretu TOTP: AES-256-GCM z bajtem wersji

**Plik i wiersze:** `backend/src/auth/mfa.crypto.ts:L17-L35`, `backend/src/auth/auth.constants.ts:L19-L21`,
`backend/src/config/app-config.ts:L84-L88`

```ts
export function encryptSecret(key: Buffer, secret: string): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(MFA_IV_BYTES);
  const cipher = createCipheriv(CIPHER, key, iv, { authTagLength: MFA_TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const sealed = Buffer.concat([Buffer.from([MFA_SECRET_FORMAT_VERSION]), iv, cipher.getAuthTag(), ciphertext]);
  return new Uint8Array(sealed);
}
```

**Co robi:** sekret TOTP (aktywny i oczekujący z `setup`) trafia do bazy jako `version(1) || iv(12) || tag(16) ||
ciphertext` w kolumnie `bytea`. `decryptSecret` odrzuca nieznaną wersję i za krótki zapis, ustawia tag i odszyfrowuje;
zmieniony bajt albo inny klucz kończą się wyjątkiem. Klucz to 32 bajty z `MFA_ENCRYPTION_KEY` (base64), sprawdzane
przy starcie.

**Dlaczego ważne:** kopia bazy albo odczyt przez SQLi nie daje generatora kodów (P54, A04, D6 p.2, T23); podmiana
szyfrogramu jest wykrywana, a nie daje „jakiegoś” sekretu. Bajt wersji pozwala później zmienić klucz albo format bez
zgadywania, jak zapisano stare rekordy. Brak klucza zatrzymuje start (fail closed, D19).

**Mechanizm biblioteki:** `node:crypto` w trybie GCM liczy tag uwierzytelniający razem z szyfrowaniem; `getAuthTag()`
jest dostępne dopiero po `final()`, a `decipher.final()` rzuca, gdy tag się nie zgadza. GCM wymaga, żeby para
(klucz, IV) nigdy się nie powtórzyła, dlatego IV jest losowany przy każdym zapisie, a nie stały.

**Test:** `backend/src/auth/mfa.crypto.spec.ts`: V21 ×3; `backend/test/mfa.e2e-spec.ts`: VE12 (w bazie tylko
szyfrogram sekretu oczekującego); `backend/src/config/app-config.spec.ts`: VX01 (zły klucz).

### F30 - Kody zapasowe: klucz z HKDF, generowanie, normalizacja, HMAC

**Plik i wiersze:** `backend/src/auth/mfa.crypto.ts:L37-L59`, `backend/src/auth/mfa.service.ts:L57-L60`

```ts
export function deriveRecoveryCodeKey(key: Buffer): Buffer {
  return Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), RECOVERY_CODE_KEY_INFO, 32));
}

export function recoveryCodeHash(recoveryKey: Buffer, normalizedCode: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHmac('sha256', recoveryKey).update(normalizedCode).digest());
}
```

**Co robi:** przy starcie serwis wyprowadza z `MFA_ENCRYPTION_KEY` osobny klucz HMAC (HKDF-SHA-256, etykieta
`golabex-recovery-codes`). `generateRecoveryCodes` tworzy 10 kodów po 20 znaków z alfabetu base32 (100 bitów),
zapis `xxxxx-xxxxx-xxxxx-xxxxx`. Przed HMAC kod jest normalizowany (małe litery, bez myślników i spacji); wejście
spoza alfabetu albo o złej długości daje `null` i nie trafia do bazy.

**Dlaczego ważne:** w bazie jest tylko HMAC, więc wyciek tabeli `mfa_recovery_codes` bez klucza z `.env` nie pozwala
sprawdzać kandydatów offline (P55, A04, D6 p.4). Jeden sekret w `.env` nie służy bezpośrednio do szyfrowania i do
HMAC (rozdział kluczy). Normalizacja sprawia, że kod przepisany z kartki wielkimi literami albo bez myślników działa.

**Mechanizm biblioteki:** `hkdfSync` implementuje HKDF z RFC 5869 (ekstrakcja i rozwinięcie); różne `info` dają
niezależne klucze z tego samego materiału. `byte & 31` mapuje losowy bajt na 32-znakowy alfabet bez obciążenia
rozkładu, bo 256 jest wielokrotnością 32.

**Test:** `backend/src/auth/mfa.crypto.spec.ts`: VE28 ×3 (format i unikalność, normalizacja, klucz pochodny ≠ klucz
szyfrowania).

### F15 - Weryfikacja TOTP z ochroną przed powtórzeniem

**Plik i wiersze:** `backend/src/auth/mfa.service.ts:L167-L186`, `:L92-L100` (`enable` zapisuje krok)

```ts
const step = BigInt(timeStep);
const updated = await tx.$executeRaw`
  UPDATE users SET mfa_last_step = ${step}
  WHERE id = ${userId}::uuid AND (mfa_last_step IS NULL OR mfa_last_step < ${step})`;
return updated === 1;
```

**Co robi:** `matchTotp` odszyfrowuje sekret i sprawdza kod przez `otplib` z tolerancją 30 s (krok wcześniej i
później); zwraca numer kroku czasowego. `consumeTotp` zapisuje ten krok jednym warunkowym `UPDATE`: kod przechodzi
tylko wtedy, gdy jego krok jest późniejszy niż ostatnio użyty. `enable` od razu zapisuje krok kodu, którym włączono MFA.

**Dlaczego ważne:** podsłuchany albo podejrzany przez ramię kod nie zadziała drugi raz, nawet w tym samym oknie
30 s, a dwa równoległe żądania z tym samym kodem nie przejdą oba (P40, P42, A07, D6 p.3, T35). Kod z `enable` nie
loguje (A2 z /plan-eng-review E2).

**Mechanizm biblioteki:** w `otplib` 13 `verify` jest asynchroniczne, przyjmuje `epochTolerance` w sekundach (zamiast
`window` z v12) i zwraca `{ valid, timeStep }`. Opcja `afterTimeStep` nie jest używana: źródłem prawdy jest warunek
w bazie, który działa także między procesami. `$executeRaw` z tagged template zwraca liczbę zmienionych wierszy,
a wartości idą jako parametry.

**Test:** `backend/test/mfa.e2e-spec.ts`: V20 (powtórzony kod i kod z `enable` → 401), VE29, VE03 (dwa równoległe
`mfa/verify` i dwa równoległe `disable` z tym samym kodem → dokładnie jeden sukces).

### F31 - Zużycie kodu zapasowego jednym warunkowym zapytaniem

**Plik i wiersze:** `backend/src/auth/mfa.service.ts:L157-L174`

```ts
const used = await tx.mfaRecoveryCode.updateMany({
  where: { userId: user.id, codeHash: recoveryCodeHash(this.recoveryKey, normalized), usedAt: null },
  data: { usedAt: new Date() },
});
return used.count === 1 ? 'recovery' : null;
```

**Co robi:** `consumeSecondFactor` rozpoznaje 6 cyfr jako TOTP (F15), a resztę normalizuje jako kod zapasowy
i zużywa jednym `updateMany` z `userId`, hashem i `usedAt: null`. Wywołuje go `mfa/verify` (F33) i `disable`, zawsze
wewnątrz transakcji, która tworzy sesję albo wyłącza MFA.

**Dlaczego ważne:** kod działa raz i tylko na koncie, do którego należy (P55, P42, A07, D6 p.4, ENG-28); gdy
transakcja się wycofa, kod nie jest zużyty, a gdy się uda, sesja i zużycie kodu są jednym faktem.

**Mechanizm biblioteki:** Postgres blokuje zmieniany wiersz do końca transakcji; drugie równoległe `UPDATE` czeka
i po commicie pierwszego nie znajduje już wiersza z `used_at IS NULL`, więc dostaje 0.

**Test:** `backend/test/mfa.e2e-spec.ts`: VE28 ×3 (kod bez myślników, kod innego użytkownika i stare kody po
ponownym `enable` → 401, drugie użycie → 401), VE03.

### F32 - Wyzwanie MFA z osobnym `aud` i ciasteczkiem

**Plik i wiersze:** `backend/src/auth/sessions.service.ts:L75-L87`, `backend/src/auth/auth.service.ts:L125-L131` (`login` przy MFA),
`backend/src/auth/auth.cookies.ts:L28-L34`, `backend/src/auth/auth.controller.ts:L73-L90`

```ts
issueMfaChallenge(userId: string): Promise<string> {
  return this.jwt.signAsync({ sub: userId }, { audience: MFA_CHALLENGE_AUDIENCE, expiresIn: MFA_CHALLENGE_TTL_SECONDS });
}
```

**Co robi:** poprawne hasło konta z MFA nie tworzy sesji, tylko JWT wyzwania (`sub`, `aud = golabex-mfa`, 5 min)
w ciasteczku `__Host-gx_mfa` (`HttpOnly`, `Secure`, `SameSite=Strict`) i odpowiedź `{ mfaRequired: true }`.
`POST /auth/mfa/verify` czyta tylko to ciasteczko; po sukcesie ustawia ciasteczka sesji i usuwa wyzwanie.

**Dlaczego ważne:** samo hasło nie daje dostępu (A07, D6 p.5); wyzwanie nie działa jako access token, a access token
nie działa jako wyzwanie, bo każde z nich jest weryfikowane z innym `aud` (P02, P56). Krótki czas życia ogranicza
okno ataku na drugi składnik.

**Mechanizm biblioteki:** `@nestjs/jwt` 12 scala opcje wywołania z `signOptions`/`verifyOptions` modułu, więc
wyzwanie dziedziczy `HS256` i `iss`, a nadpisuje tylko `aud` i `expiresIn`; `jsonwebtoken.verify` odrzuca token
z innym `aud` niż oczekiwany.

**Test:** `backend/test/mfa.e2e-spec.ts`: V20 ×5 (ciasteczko wyzwania bez sesji i z atrybutami, sesja `mfa = true`
po kodzie i usunięte wyzwanie, brak wyzwania i zamiana tokenów → 401).

### F33 - `verifyMfa`: konto z bazy, drugi składnik i sesja w jednej transakcji

**Plik i wiersze:** `backend/src/auth/auth.service.ts:L142-L183`

```ts
const attempt = await this.lockout.attempt(user, context, { type: 'MFA_FAILED', reason: 'verify' }, async (tx) => {
  const factor = await this.mfa.consumeSecondFactor(tx, user, code);
  if (factor === null) {
    return null;
  }
  await this.lockout.reset(tx, user.id);
  const session = await this.sessions.create(user.id, context, tx, true);
```

**Co robi:** po weryfikacji wyzwania serwis czyta konto z bazy: brak, status inny niż `ACTIVE` albo wyłączone MFA →
401 `UNAUTHENTICATED`. Dalej wszystko dzieje się w `LockoutService.attempt()` (F34), czyli w jednej transakcji
z blokadą wiersza użytkownika: aktywna blokada → 401 bez sprawdzania kodu; zużycie kodu (F15, F31), zerowanie
licznika i sesja z `mfa = true`; przy kodzie zapasowym `MFA_RECOVERY_CODE_USED` i liczba pozostałych kodów, po commicie
e-mail. Porażka podnosi wspólny licznik w tej samej transakcji i kończy się `INVALID_CREDENTIALS`.

**Dlaczego ważne:** konto zablokowane albo z resetem MFA w ciągu 5 minut wyzwania nie dostaje sesji (P56, A1);
równoległa seria kodów z wielu IP nie zgadnie więcej niż 5 razy w cyklu blokady (P59, D33);
licznik zeruje dopiero drugi składnik, więc znajomość hasła nie odnawia prób kodu (P53, D6 p.10); e-mail o użyciu
kodu zapasowego pozwala właścicielowi zauważyć przejęcie (D6 p.12).

**Mechanizm biblioteki:** interaktywne `$transaction` Prismy wycofuje wszystkie zapisy, gdy callback rzuci (np. błąd
odszyfrowania sekretu), więc sesja nie powstaje bez zużytego kodu i odwrotnie.

**Test:** `backend/test/mfa.e2e-spec.ts`: V20 (sesja po kodzie, wyzwanie po blokadzie konta albo resecie MFA), VE04
(poprawny kod przy blokadzie → 401, kod nie zużyty), VE26 ×2, VE28 (e-mail z liczbą pozostałych kodów), VE03,
VE30 (20 równoległych złych kodów → ocenione dokładnie 5; pusty kod → 400 bez liczenia).

### F34 - Atomowa blokada konta wspólna dla hasła, kodu i step-upu (D33)

**Plik i wiersze:** `backend/src/auth/lockout.service.ts:L27-L91`, `backend/src/auth/step-up.service.ts:L28-L58`

```ts
const outcome = await this.prisma.$transaction(async (tx): Promise<AttemptOutcome<T>> => {
  const rows = await tx.$queryRaw<{ locked_until: Date | null }[]>`
    SELECT locked_until FROM users WHERE id = ${subject.id}::uuid FOR UPDATE`;
  const lockedUntil = rows[0]?.locked_until ?? null;
  if (lockedUntil !== null && lockedUntil > new Date()) {
    return { status: 'locked' };
  }
  const value = await check(tx);
  if (value !== null) {
    return { status: 'passed', value };
  }
  return { status: 'failed', locked: await this.registerFailure(tx, subject, context, failure) };
});
```

**Co robi:** `LockoutService.attempt()` (wyciągnięty z `auth.service.ts`, F25) w jednej transakcji blokuje wiersz
użytkownika, sprawdza `locked_until`, wywołuje przekazaną weryfikację i przy porażce od razu liczy ją w oknie 15 minut
(`UPDATE … RETURNING`); przy piątej ustawia `locked_until` i zapisuje `ACCOUNT_LOCKED`, e-mail idzie po commicie.
Korzystają z niego logowanie, `mfa/verify`, step-up (`setup`, `enable`, `disable`) i kod TOTP przy `enable`/`disable`.
Argon2id hasła liczy się przed transakcją, a do `attempt()` trafia gotowy wynik. `StepUpService.settle()` (E3 T2) przy
nowej blokadzie ze step-upu unieważnia **wszystkie** sesje konta; blokada z `/auth/login` i `mfa/verify` sesji nie
rusza. Reset hasła konta z MFA nie zdejmuje blokady (`auth.service.ts`, `resetPassword`).

**Dlaczego ważne:** sprawdzenie blokady i zapis porażki są atomowe, więc równoległe próby z wielu IP nie przechodzą
sprawdzenia „przed” zapisem pierwszej porażki (P59, CWE-367); przejęta sesja nie jest wyrocznią hasła ani kodu (P52,
D6 p.9), a porażki hasła i kodu liczą się razem (D30 p.4). Gdyby logowanie wylogowywało przy blokadzie, każdy znający
e-mail mógłby wylogować właściciela.

**Mechanizm biblioteki:** `SELECT … FOR UPDATE` w Postgresie blokuje wiersz do końca transakcji; druga transakcja
na tym samym koncie czeka i widzi zapis pierwszej. `$queryRaw` z tagged template parametryzuje wartości.

**Test:** `backend/test/mfa.e2e-spec.ts`: VE25 ×4, VE04 (step-up przy blokadzie), VE26 ×2, VE30 (20 równoległych
haseł step-up i 20 kodów → dokładnie 5 porażek; blokada z `mfa/verify` nie wylogowuje; reset hasła nie zdejmuje
blokady konta z MFA); `backend/test/auth.e2e-spec.ts`: VE04 (blokada z logowania nie unieważnia sesji), VE30
(20 równoległych haseł → dokładnie 5 porażek).

### F35 - Włączenie MFA: warunkowe przeniesienie sekretu, krok, nowe kody, inne sesje

**Plik i wiersze:** `backend/src/auth/mfa.service.ts:L75-L122`

```ts
const moved = await tx.user.updateMany({
  where: { id: user.id, mfaEnabled: false, mfaPendingSecretEnc: { equals: pending } },
  data: {
    mfaEnabled: true,
    mfaSecretEnc: pending,
    mfaPendingSecretEnc: null,
    mfaLastStep: BigInt(timeStep),
  },
});
```

**Co robi:** po haśle (step-up) i poprawnym kodzie z sekretu oczekującego `enable` w jednej transakcji przenosi
sekret oczekujący do aktywnego tylko wtedy, gdy MFA jest wyłączone i sekret oczekujący jest wciąż ten sam, zapisuje
krok kodu, usuwa stare kody zapasowe i zapisuje 10 nowych (zwracane raz), unieważnia inne sesje i oznacza bieżącą
sesję jako `mfa = true`, zapisuje `MFA_ENABLED`; po commicie e-mail `mfa-enabled`. Bez `setup` → 409
`MFA_SETUP_REQUIRED`, przy włączonym → 409 `MFA_ALREADY_ENABLED`; gdy warunek nie trafił, bo równoległy `setup`
podmienił sekret, ponowny odczyt daje właściwy kod (`MFA_SETUP_REQUIRED`, gdy MFA nadal wyłączone).

**Dlaczego ważne:** nieudane `enable` nie zmienia aktywnego sekretu, a równoległy `setup` z innej karty nie zostanie
włączony z nieaktualnym sekretem (D6 p.6, ENG-12); złodziej sesji, który zdążył się zalogować, traci sesję w chwili
włączenia MFA (A2); kody z poprzedniego włączenia przestają działać.

**Mechanizm biblioteki:** Prisma `updateMany` z warunkiem na kolumnę `Bytes` (`equals`) to porównanie w `WHERE`
po stronie bazy; zwracana liczba wierszy mówi, czy warunek nadal był spełniony.

**Test:** `backend/test/mfa.e2e-spec.ts`: VE29 (enable bez setup, krok, inne sesje, e-mail, kod z `enable` drugi raz), VE12 ×3.

### F36 - Admin bez wyłączania MFA, `create-admin --reset-mfa`, hasło ze stdin

**Plik i wiersze:** `backend/src/auth/mfa.service.ts:L116-L118`, `backend/src/auth/admin-accounts.service.ts:L93-L114`,
`backend/src/cli/create-admin.ts:L56-L65`, `:L89-L91`

```ts
await this.prisma.$transaction(async (tx) => {
  await tx.user.update({
    where: { id: user.id },
    data: { mfaEnabled: false, mfaSecretEnc: null, mfaPendingSecretEnc: null, mfaLastStep: null },
  });
  await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
  await this.sessions.revokeAll(user.id, 'mfa_reset', tx);
  await this.events.record({ type: 'MFA_DISABLED', severity: 'WARN', userId: user.id, details: CLI_ACTOR }, tx);
});
```

**Co robi:** `disable` dla roli `ADMIN` kończy się 403 `FORBIDDEN` przed sprawdzeniem hasła. Jedyną drogą zdjęcia MFA
z konta admina jest `node dist/cli/create-admin.js --email <e-mail> --reset-mfa` uruchomione w kontenerze (działa dla
konta o dowolnej roli; gdy MFA jest wyłączone, odmawia bez zmian, zdarzenia i e-maila): jedna transakcja czyści sekrety, krok i kody, unieważnia wszystkie sesje i zapisuje `MFA_DISABLED` z `actor = cli`, po
commicie e-mail do właściciela. Tworzenie admina czyta hasło wyłącznie ze stdin (w TTY ukryte i powtórzone,
z potoku pierwsza linia), sprawdza politykę haseł i odmawia dla istniejącego e-maila bez zmiany jego roli.

**Dlaczego ważne:** przejęta sesja admina plus jego hasło nie zdejmie obowiązkowego drugiego składnika (P58, A01,
D6 p.6); odzyskanie po utracie telefonu zostawia ślad w dzienniku i e-mail, zamiast ręcznego SQL (D6 p.11); hasło nie
trafia do historii powłoki ani `ps`; rola `ADMIN` nie jest nadawana przez API (D13).

**Mechanizm biblioteki:** `NestFactory.createApplicationContext` składa te same moduły co API (Prisma, zdarzenia,
mail) bez serwera HTTP; `node:util` `parseArgs` w trybie `strict` odrzuca nieznane flagi (kod wyjścia 2).

**Test:** `backend/test/mfa.e2e-spec.ts`: VE29 (admin → 403 `FORBIDDEN`); `backend/test/admin-cli.e2e-spec.ts`:
VE27; binarka ręcznie 2026-12-24 (`12-weryfikacja.md` VE27).

### F37 - Frontend: routing MFA, `AdminMfaGate`, ponowienie tylko po `UNAUTHENTICATED`

**Plik i wiersze:** `frontend/lib/auth-routing.ts:L6-L15`, `frontend/components/admin-mfa-gate.tsx:L8-L20`,
`frontend/lib/api-client.ts:L28`, `:L56-L66`

```ts
    if (response.status === 401 && !NO_RETRY_PATHS.has(path)) {
      const failure = await failureOf(response);
      if (failure.code !== 'UNAUTHENTICATED') {
        throw failure;
      }
      const refreshFailure = await refreshOnce();
      if (refreshFailure !== null && !optionalSession) {
        throw refreshFailure.status === 401 ? failure : refreshFailure;
      }
      response = await send(path, method, body);
    }
```

**Co robi:** po haśle z `mfaRequired` klient przechodzi na `/login/mfa?next=…`; `AdminMfaGate` w głównym layoucie
przekierowuje admina bez MFA na `/account/security?setup=required` z każdej innej strony. Klient API odświeża sesję
i powtarza żądanie tylko po kodzie `UNAUTHENTICATED`; odświeżenie zatrzymane przez 429 albo 503 zgłasza ten błąd zamiast udawać brak sesji; `/auth/login`, `/auth/mfa/verify` i `/auth/refresh` nie są
ponawiane.

**Dlaczego ważne:** jedna próba hasła albo kodu użytkownika to jedna porażka w liczniku blokady, a nie dwie (P57,
D30). Przekierowanie admina to tylko UX: serwer egzekwuje MFA admina regułą w `RolesGuard` od E3 (A01 #17, CLAUDE.md
§1 p.2: frontend niczego nie egzekwuje).

**Mechanizm biblioteki:** `router.replace` z Next.js App Router zmienia trasę bez nowego wpisu w historii, więc
przycisk „wstecz” nie wraca na stronę, z której admin został przekierowany.

**Test:** `frontend/lib/auth-routing.test.ts`: VX15 ×3; `frontend/lib/api-client.test.ts`: VX15 ×2, VX14 ×3; `/qa`
2026-12-24 (C1, C2, C9).

### F38 - `RolesGuard`: jawne role na każdej trasie, MFA admina z czterema wyjątkami

**Plik i wiersze:** `backend/src/common/auth/roles.guard.ts:L21-L42`, `backend/src/common/auth/roles.decorator.ts:L4-L10`

```ts
const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES, targets);
if (roles === undefined || roles.length === 0) {
  return this.deny(request, user, 'roles_missing', 'FORBIDDEN');
}
if (!roles.includes(user.role)) {
  return this.deny(request, user, 'role', 'FORBIDDEN');
}
if (user.role === 'ADMIN' && !user.mfa && this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_MFA, targets) !== true) {
  return this.deny(request, user, 'mfa_required', 'MFA_REQUIRED');
}
```

**Co robi:** czwarty globalny guard po `JwtAuthGuard`. Trasa bez `@Roles` jest zamknięta dla wszystkich (403), nie
otwarta dla „dowolnego zalogowanego”. Rola pochodzi z bazy (`request.user.role` ładowane przez `JwtAuthGuard`), nie z
tokenu. Admin, którego sesja nie przeszła MFA (`sessions.mfa = false`), dostaje 403 `MFA_REQUIRED` wszędzie poza
czterema trasami `@AllowWithoutMfa()`: `/auth/me`, `/auth/logout`, `/account/mfa/setup`, `/account/mfa/enable`.
Najpierw rola, potem MFA, więc kupujący na trasie admina dostaje `FORBIDDEN`, a nie podpowiedź o MFA. Każda odmowa
zapisuje `ACCESS_DENIED` z powodem i wzorcem trasy (bez parametrów).

**Dlaczego ważne:** deny by default na poziomie ról (CLAUDE.md §1 p.2, A01). Reguła MFA idzie po roli użytkownika,
nie trasy, więc nowa trasa dla `ALL_ROLES` nie otwiera się adminowi bez MFA (P60). Zapomniany dekorator to 403 i
czerwony VX16, a nie cicha dziura (P62). D6 p.8, D14, D34.

**Mechanizm biblioteki:** `Reflector.getAllAndOverride` czyta metadane najpierw z metody, potem z klasy, więc
`@Roles` na klasie (`MfaController`) działa dla wszystkich jej tras, a metoda może go nadpisać.

**Test:** `backend/test/roles.e2e-spec.ts`: VE31 ×5; `backend/test/route-inventory.e2e-spec.ts`: VX16 ×2 (metadane
każdej trasy ↔ kolumna „Upr.” w `06`, wyjątki MFA dokładnie cztery).

### F39 - Zmiana hasła: step-up, polityka, jedna transakcja

**Plik i wiersze:** `backend/src/auth/account.service.ts:L34-L49`

```ts
const user = await this.stepUp.confirmPassword(auth, dto.currentPassword, context);
assertPasswordPolicy('newPassword', dto.newPassword, user.email);
const passwordHash = await this.passwords.hash(dto.newPassword);
await this.prisma.$transaction(async (tx) => {
  const updated = await tx.user.updateMany({ where: { id: user.id, status: 'ACTIVE' }, data: { passwordHash } });
  if (updated.count === 0) {
    throw new ApiError('UNAUTHENTICATED');
  }
  await this.sessions.revokeOthers(user.id, auth.sessionId, 'password_changed', tx);
  await this.events.record({ type: 'PASSWORD_CHANGED', severity: 'INFO', userId: user.id, context }, tx);
});
```

**Co robi:** najpierw potwierdzenie bieżącym hasłem przez `StepUpService` (zła próba liczy się do tej samej blokady
co logowanie; piąta blokuje konto i unieważnia wszystkie sesje), potem polityka D5 dla nowego hasła, Argon2id poza
transakcją. Zmiana hasha, unieważnienie pozostałych sesji i zdarzenie idą w jednej transakcji, więc nie ma stanu
„nowe hasło, stare sesje żyją”. Warunek `status = 'ACTIVE'` zamyka wyścig z równoległą blokadą konta przez admina.
Bieżąca sesja zostaje z tym samym `mfa`; e-mail `password-changed` wychodzi po commicie.

**Dlaczego ważne:** przejęta sesja (ukradzione ciasteczko) nie wystarczy do przejęcia konta, bo zmiana hasła wymaga
znajomości obecnego, a zgadywanie kończy się blokadą (A07, D6 p.9). Po zmianie hasła wszystkie inne urządzenia są
wylogowane (D5).

**Test:** `backend/test/account.e2e-spec.ts`: VE34 ×4.

### F40 - Blokada użytkownika przez admina: warunkowy `UPDATE`, idempotencja, bez adminów

**Plik i wiersze:** `backend/src/auth/admin-accounts.service.ts:L141-L205`

```ts
const moved = await tx.user.updateMany({
  where: { id, ...MANAGEABLE, status: { not: 'BLOCKED' } },
  data: { status: 'BLOCKED' },
});
if (moved.count === 0) {
  return null;
}
await this.sessions.revokeAll(id, 'admin_block', tx);
const blockedAuctions = await blockSellerAuctions(tx, id, admin.id);
await this.events.record(
  {
    type: 'ADMIN_ACTION',
    severity: 'WARN',
    userId: admin.id,
    context,
    details: { action: 'block_user', targetUserId: id, reason, blockedAuctions: blockedAuctions.length },
  },
  tx,
);
```

**Co robi:** zmiana stanu, unieważnienie wszystkich sesji celu, blokada jego aukcji (F49) i zdarzenie w jednej transakcji. Warunek w `WHERE`
(`MANAGEABLE` to `role: { not: 'ADMIN' }`)
wyklucza adminów (także samego siebie) i konta już zablokowane, więc dwa kliknięcia albo dwóch adminów naraz dają
jedną zmianę i jedno zdarzenie. Gdy nic się nie zmieniło, `unchangedTarget` rozróżnia 404 (brak celu), 403 (cel jest
adminem) i 200 bez skutków (już zablokowany). `unblock` dwoma warunkowymi `UPDATE` przywraca `ACTIVE` tylko kontu z
potwierdzonym e-mailem, inne wracają do `PENDING_VERIFICATION` (P61). E-mail `account-blocked` po commicie, bez
treści uzasadnienia.

**Dlaczego ważne:** decyzja admina działa od razu (następne żądanie celu → 401, `JwtAuthGuard` czyta status i sesję z
bazy), nie da się nią wyłączyć innego admina (D13), a powtórka nie produkuje fałszywych wpisów w dzienniku (A01, A09).

**Test:** `backend/test/admin-users.e2e-spec.ts`: VE32 ×6, V05.

### F41 - Decyzja o wniosku hodowcy: warunkowy `UPDATE`, rola tylko `BUYER` → `BREEDER`

**Plik i wiersze:** `backend/src/breeder-applications/breeder-applications.service.ts:L102-L116`

```ts
const moved = await tx.breederApplication.updateMany({
  where: { id, status: 'PENDING' },
  data: decision.approve
    ? { status: 'APPROVED', decidedById: admin.id }
    : { status: 'REJECTED', decidedById: admin.id, decisionReason: decision.reason },
});
if (moved.count === 0) {
  return null;
}
const application = await tx.breederApplication.findUniqueOrThrow({ where: { id }, select: ADMIN_APPLICATION_SELECT });
if (decision.approve) {
  await tx.user.updateMany({ where: { id: application.user.id, role: 'BUYER' }, data: { role: 'BREEDER' } });
}
```

**Co robi:** przejście `PENDING` → `APPROVED`/`REJECTED` jednym warunkowym `UPDATE`, więc z dwóch równoległych decyzji
(`approve` i `reject`) wygrywa dokładnie jedna, druga dostaje 409 `APPLICATION_NOT_PENDING`. Zmiana roli ma warunek
`role = 'BUYER'`: zatwierdzenie nie degraduje admina ani nie nadaje roli wyższej niż `BREEDER`. Status konta zostaje
bez zmian (zablokowany pozostaje zablokowany). Zdarzenie `ADMIN_ACTION` w tej samej transakcji, e-mail z decyzją po
commicie.

**Dlaczego ważne:** jedyna trasa API, która zmienia rolę użytkownika; rola liczona przez serwer z wiersza wniosku, nie
z ciała żądania (CLAUDE.md §1 p.5, A01). Nowa rola działa od następnego żądania tej samej sesji, bo `JwtAuthGuard`
czyta rolę z bazy. D27, D34.

**Test:** `backend/test/breeder-applications.e2e-spec.ts`: VE33 (równoległe `approve` i `reject` → [200, 409],
zatwierdzenie → `BREEDER` w tej samej sesji, ponowna decyzja → 409).

### F42 - `@Trim()`: tekst wolny przycinany przed walidacją

**Plik i wiersze:** `backend/src/common/http/trim.ts:L1-L3`, `backend/src/common/http/admin.dto.ts:L10-L16`

```ts
export const Trim = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class ReasonDto {
  @Trim()
  @IsString()
  @Length(ADMIN_REASON_LENGTH.min, ADMIN_REASON_LENGTH.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  reason!: string;
}
```

**Co robi:** `ValidationPipe` z `transform: true` najpierw zamienia ciało na instancję DTO (`class-transformer`, tu
działa `@Trim()`), dopiero potem uruchamia walidatory. Długość i wzorzec liczą się więc na tekście bez okalających
białych znaków: powód z 10 spacji ma długość 0 i dostaje 400. Do bazy trafia tekst przycięty. Hasła nie mają `@Trim()`.

**Dlaczego ważne:** przycinanie robił tylko formularz, czyli reguła istniała wyłącznie po stronie klienta (CLAUDE.md
§1 p.2). Bez tego powód akcji admina w dzienniku i odrzucenia wniosku mógł być pusty, a nazwa użytkownika
niewidoczna. Znalezione w /review E3. D35, P63.

**Test:** VX17 w `backend/test/account.e2e-spec.ts`, `admin-users.e2e-spec.ts`, `breeder-applications.e2e-spec.ts`.

## Wpisy E4

Zakresy wierszy według gałęzi `feat/e4-auctions` po `/review` i `/cso`. Autor: do ustalenia przy podziale prac (obszar
osoby B w `14-plan-implementacji.md`).

### F16 - Warunek właściciela w zapytaniu z blokadą wiersza

**Plik i wiersze:** `backend/src/auctions/editable-auction.ts:L6-L32`

```ts
  const rows = await tx.$queryRaw<(EditableAuction & { bid_count: number; ended: boolean })[]>`
    SELECT status, title, description, bid_count, (ends_at IS NOT NULL AND ends_at <= clock_timestamp()) AS ended
    FROM auctions
    WHERE id = ${auctionId}::uuid AND seller_id = ${sellerId}::uuid
    FOR UPDATE`;
  const auction = rows[0];
  if (auction === undefined) {
    throw new ApiError('NOT_FOUND');
  }
  if (auction.status !== 'DRAFT') {
    if (auction.status !== 'ACTIVE') {
      throw new ApiError('AUCTION_NOT_ACTIVE');
    }
    if (auction.bid_count > 0) {
      throw new ApiError('AUCTION_HAS_BIDS');
    }
    if (auction.ended) {
      throw new ApiError('AUCTION_ENDED');
    }
  }
```

**Co robi:** jedno zapytanie szuka aukcji po `id` **i** `seller_id` z sesji i blokuje jej wiersz do końca transakcji. Cudza
i nieistniejąca aukcja dają ten sam wynik: brak wiersza i 404. Dopiero właściciel dostaje dokładny powód odmowy (409).
Funkcji używają edycja, anulowanie, dodanie i usunięcie zdjęcia.

**Dlaczego ważne:** IDOR (T20, A01): zmiana UUID w adresie nie daje dostępu ani informacji, że aukcja istnieje. Blokada
wiersza zamyka okno między sprawdzeniem „brak ofert” a zapisem, a koniec aukcji liczy zegar bazy po uzyskaniu blokady.
D9, D14, D27, P04.

**Mechanizm biblioteki:** `$queryRaw` jako tagged template wysyła `${…}` jako parametry, nie tekst SQL; Prisma nie ma
`FOR UPDATE` w API, stąd surowe zapytanie.

**Test:** V03 w `backend/test/auctions.e2e-spec.ts` i `photos.e2e-spec.ts` (inny hodowca → 404, stan bez zmian).

### F17 - Upload: sygnatura bajtów i przekodowanie

**Plik i wiersze:** `backend/src/auctions/image.ts:L8`, `L19-L40`

```ts
const transcoding = new Semaphore(1, UPLOAD_CONCURRENCY);
```

```ts
export function hasImageSignature(buffer: Buffer): boolean {
  return startsWith(buffer, JPEG) || startsWith(buffer, PNG) || (startsWith(buffer, RIFF) && startsWith(buffer, WEBP, 8));
}

export async function toWebp(buffer: Buffer): Promise<Buffer | null> {
  if (!hasImageSignature(buffer)) {
    return null;
  }
  return transcoding.run(() => transcode(buffer));
}

async function transcode(buffer: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(buffer, { limitInputPixels: PHOTO_MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: PHOTO_MAX_DIMENSION, height: PHOTO_MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: PHOTO_WEBP_QUALITY })
      .toBuffer();
  } catch {
    return null;
  }
}
```

**Co robi:** sprawdza pierwsze bajty pliku (JPEG, PNG, WebP), potem dekoduje obraz i zapisuje go od nowa jako WebP
o boku do 2048 px. Do storage trafia wyłącznie wynik `sharp`, nigdy bajty od klienta. Każdy błąd dekodowania to odmowa.
Semafor przetwarza jeden obraz naraz, bo dwa największe dopuszczalne obrazy przekraczały razem limit pamięci kontenera (D49).

**Dlaczego ważne:** `Content-Type` i rozszerzenie ustawia klient (P19, CWE-434). Przekodowanie usuwa dane doklejone do
obrazu i metadane, w tym GPS miejsca gołębnika (T24). Limit 25 Mpx zatrzymuje bombę dekompresyjną (P36, T28). D11.

**Mechanizm biblioteki:** `sharp` domyślnie nie przepisuje EXIF; `.rotate()` bez argumentu stosuje orientację z EXIF, zanim
ta zniknie. `failOn: 'error'` odrzuca uszkodzone pliki zamiast zgadywać brakujące piksele.

**Test:** V29, V30, V31, VE48 w `backend/src/auctions/image.spec.ts` i `backend/test/photos.e2e-spec.ts`.

### F43 - Miejsce uploadu: 2 naraz, najwyżej 1 na użytkownika

**Plik i wiersze:** `backend/src/auctions/upload-slot.interceptor.ts:L8-L22`

```ts
export class UploadSlotInterceptor implements NestInterceptor {
  private readonly uploading = new Set<string>();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const userId = context.switchToHttp().getRequest<AuthenticatedRequest>().user?.id;
    if (userId === undefined) {
      throw new ApiError('UNAUTHENTICATED');
    }
    if (this.uploading.size >= UPLOAD_CONCURRENCY || this.uploading.has(userId)) {
      throw new ApiError('SERVICE_BUSY');
    }
    this.uploading.add(userId);
    return next.handle().pipe(finalize(() => this.uploading.delete(userId)));
  }
}
```

**Co robi:** działa po guardach, a przed odczytem plików. Trzeci równoległy upload albo drugi tego samego użytkownika
dostaje 503 `SERVICE_BUSY`, zanim serwer zacznie buforować dane.

**Dlaczego ważne:** jeden upload to do 25 MB w pamięci i praca procesora. Pierwsza wersja miała tylko limit globalny,
więc jeden hodowca z dwoma powolnymi żądaniami blokował zdjęcia wszystkim (/cso E4, P67). D11 p.3; reszta ryzyka: SD39.

**Mechanizm biblioteki:** interceptory Nest działają w kolejności z `@UseInterceptors`, więc miejsce jest zajęte przed
Multerem; `finalize` z RxJS zwalnia je po sukcesie, błędzie i zerwaniu.

**Test:** VE24 w `backend/src/auctions/upload-slot.interceptor.spec.ts` i `backend/test/photos.e2e-spec.ts`.

### F44 - Publikacja kontra blokada konta

**Plik i wiersze:** `backend/src/common/auth/lock-active-account.ts:L4-L10`, wywołanie w `auctions.service.ts` (`publish`) i `place-bid.ts`

```ts
export async function lockActiveAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ status: UserStatus }[]>`
    SELECT status FROM users WHERE id = ${userId}::uuid FOR SHARE`;
  if (rows[0]?.status !== 'ACTIVE') {
    throw new ApiError('UNAUTHENTICATED');
  }
}
```

**Co robi:** publikacja najpierw odczytuje status sprzedawcy z `FOR SHARE`, dopiero potem zmienia szkic na `ACTIVE`.
Blokada konta robi `UPDATE users`, który z `FOR SHARE` koliduje, więc jedna operacja czeka na drugą i widzi jej wynik.

**Dlaczego ważne:** guard sprawdza status na początku żądania. Gdy admin blokował konto chwilę później, blokada pomijała
szkic, a publikacja tworzyła aktywną aukcję zablokowanego hodowcy (CWE-367). Błąd znaleziony w `/review` E4. D9 (kolejność
blokad użytkownik → aukcja, więc bez zakleszczenia), D31 p.7, P65.

**Test:** VE32 w `backend/test/auction-lists.e2e-spec.ts` (publikacja w trakcie otwartej transakcji blokady → 401).

### F45 - `canViewAuction` i `visibleStatus`: jedna reguła widoczności

**Plik i wiersze:** `backend/src/auctions/can-view-auction.ts:L16-L46`

```ts
export function canViewAuction(auction: { status: AuctionStatus; sellerId: string }, viewer: AuctionViewer): boolean {
  const isOwner = viewer !== undefined && viewer.id === auction.sellerId;
  switch (auction.status) {
    case 'DRAFT':
      return isOwner;
    case 'BLOCKED':
    case 'CANCELLED':
      return isOwner || isAdminWithMfa(viewer);
    default:
      return true;
  }
}

export function publicStatus(status: AuctionStatus): PublicStatus {
  switch (status) {
    case 'AWAITING_PAYMENT':
    case 'PAID':
    case 'UNPAID':
      return 'ENDED';
    default:
      return status;
  }
}

export function visibleStatus(
  auction: { status: AuctionStatus; sellerId: string; highestBidderId: string | null },
  viewer: AuctionViewer,
): VisibleStatus {
  const isParticipant = viewer !== undefined && (viewer.id === auction.sellerId || viewer.id === auction.highestBidderId);
  return isParticipant || isAdminWithMfa(viewer) ? auction.status : publicStatus(auction.status);
}
```

**Co robi:** czysta funkcja decyduje, kto widzi aukcję w danym statusie. Szkic widzi tylko właściciel, także admin go nie
otworzy; zablokowaną i anulowaną właściciel oraz admin z sesją po MFA. `visibleStatus` decyduje, kto pozna stan płatności po
zakończeniu: sprzedawca, zwycięzca i admin po MFA; pozostali dostają `ENDED` (D39).

**Dlaczego ważne:** szczegóły aukcji i podpisywanie URL-i zdjęć pytają tę samą funkcję, więc ukryta aukcja nie wycieka
bocznym kanałem (P47, A01). Odmowa to 404, nie 403. D31 p.6. Stan płatności ukrywał wcześniej tylko frontend (P68).

**Test:** VE13 w `can-view-auction.spec.ts` (8 statusów × 5 widzów), VX08, VX18 i VX19 w `backend/test/auctions.e2e-spec.ts`.

### F46 - Zdjęcia: wszystko albo nic, storage poza transakcją

**Plik i wiersze:** `backend/src/auctions/photos.service.ts:L32-L51`

```ts
    await lockingTransaction(this.prisma, (tx) => this.assertRoom(tx, auctionId, user.id, files.length));
    const images = await this.transcode(files);
    const storageKeys = await this.uploadAll(auctionId, images);
    try {
      await lockingTransaction(this.prisma, async (tx) => {
        const position = await this.assertRoom(tx, auctionId, user.id, storageKeys.length);
        const created = await Promise.all(
          storageKeys.map((storageKey, index) =>
            tx.auctionPhoto.create({ data: { auctionId, storageKey, position: position + index }, select: { id: true } }),
          ),
        );
        await tx.auctionRevision.create({
          data: { auctionId, actorId: user.id, changes: { photosAdded: created.map((photo) => photo.id) } },
        });
      });
    } catch (error) {
      await this.discard(storageKeys);
      throw error;
    }
    return this.list(auctionId);
```

**Co robi:** krótka transakcja sprawdza właściciela i wolne miejsca, potem bez blokady bazy trwa przekodowanie i wysyłka,
a druga transakcja liczy zdjęcia jeszcze raz i zapisuje rekordy. Każdy błąd usuwa to, co już wysłano.

**Dlaczego ważne:** wolny Supabase nie trzyma blokady aukcji (P39), a dwa równoległe uploady nie przekroczą limitu pięciu
zdjęć, bo drugi sprawdzian działa pod blokadą wiersza. Klucz obiektu tworzy serwer (P20). D11, SD37.

**Test:** VE24 w `backend/test/photos.e2e-spec.ts` (zły plik 3 z 5, awaria storage, dwa równoległe uploady).

## Wpisy E5

Zakresy wierszy według gałęzi `feat/e5-bidding` po `/review` i `/cso`. Autor: do ustalenia przy podziale prac (obszar
osoby B w `14-plan-implementacji.md`).

### F18 - Oferta w transakcji z blokadą wiersza i czasem odczytanym po blokadzie

**Plik i wiersze:** `backend/src/bids/place-bid.ts:L75-L101`

```ts
  await lockActiveAccount(tx, user.id);
  const locked = await tx.$queryRaw<LockedAuction[]>`
    SELECT title, seller_id AS "sellerId", status, starting_price AS "startingPrice", current_price AS "currentPrice",
           bid_count AS "bidCount", ends_at AS "endsAt", highest_bidder_id AS "highestBidderId"
    FROM auctions
    WHERE id = ${auctionId}::uuid
    FOR UPDATE`;
  const clock = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  const auction = locked[0];
  const now = clock[0]?.now;
  if (now === undefined) {
    throw new Error('The database returned no time');
  }
  const rejected = rejectionOf(auction, user, amount, now);
  if (rejected !== null || auction === undefined || auction.endsAt === null) {
    return { rejected: rejected ?? { code: 'NOT_FOUND' } };
  }
  const created = await tx.bid.create({ data: { auctionId, bidderId: user.id, amount, ip, createdAt: now }, select: { id: true } });
  const endsAt = extendedEnd(auction.endsAt, now);
  const updated = await tx.$executeRaw`
    UPDATE auctions
    SET current_price = ${amount}, highest_bid_id = ${created.id}::uuid, highest_bidder_id = ${user.id}::uuid,
        bid_count = bid_count + 1, ends_at = ${endsAt}
    WHERE id = ${auctionId}::uuid AND status = 'ACTIVE' AND ends_at > clock_timestamp()`;
  if (updated === 0) {
    throw new AuctionEndedDuringBid();
  }
```

**Co robi:** jedna transakcja blokuje kolejno konto licytującego i wiersz aukcji, dopiero potem odczytuje czas bazy i sprawdza
reguły. Oferta i nowa cena zapisują się razem albo wcale. Warunek w `UPDATE` sprawdza czas jeszcze raz.

**Dlaczego ważne:** wyścig ofert (T09, P13) i oferta po czasie (T08, P14). Bez `FOR UPDATE` dwie oferty przeczytałyby tę samą
cenę. Bez czasu odczytanego po blokadzie oferta, która czekała w kolejce, przeszłaby po końcu aukcji. Blokada konta
`FOR SHARE` zamyka okno między sprawdzeniem sesji a zapisem (P65). D9, R3, R4.

**Mechanizm biblioteki:** `now()` w Postgresie to czas startu transakcji, `clock_timestamp()` to czas bieżący.
`lock_timeout` ustawiony lokalnie dla transakcji (od E6 w `lockingTransaction`, F48) kończy czekanie błędem `55P03`, który `database-errors.ts` zamienia na 503.

**Test:** V24, VE01, VE22, VE32, VX20 w `backend/test/bids.e2e-spec.ts`.

### F19 - Reguły licytacji i anti-sniping

**Plik i wiersze:** `backend/src/bids/bid-rules.ts:L23-L26`, `L32-L34`

```ts
export function minNextBid(auction: PriceState): number | null {
  const next = auction.bidCount === 0 ? auction.startingPrice : auction.currentPrice + bidStep(auction.currentPrice);
  return next > MAX_BID_AMOUNT ? null : next;
}

export function extendedEnd(endsAt: Date, now: Date): Date {
  return endsAt.getTime() - now.getTime() < ANTI_SNIPING_WINDOW_MS ? new Date(now.getTime() + ANTI_SNIPING_EXTENSION_MS) : endsAt;
}
```

**Co robi:** serwer sam liczy najniższą i najwyższą dozwoloną ofertę oraz nowy koniec aukcji. Klient dostaje gotowe
`minNextBid` i nie ma kopii progów. Oferta w ostatnich 2 minutach ustawia koniec na 2 minuty od siebie.

**Dlaczego ważne:** kwoty i czasy liczy wyłącznie serwer (`CLAUDE.md` §1 p.5). Przedłużenie odbiera sens ofercie w ostatniej
sekundzie (MUC9), a limit 10× ceny chroni przed pomyłką i zepsuciem aukcji jedną ofertą. D8.

**Test:** `backend/src/bids/bid-rules.spec.ts` (granice progów), V22, V23 i VE05 w `backend/test/bids.e2e-spec.ts`.

### F20 - WebSocket tylko do odczytu

**Plik i wiersze:** `backend/src/realtime/auctions.gateway.ts:L23-L55`, handshake w `backend/src/realtime/realtime.adapter.ts`

```ts
@Public()
@SkipThrottle()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class AuctionsGateway {
  @WebSocketServer()
  readonly namespace!: Namespace;

  constructor(
    private readonly prisma: PrismaService,
    @InjectThrottlerStorage() private readonly throttler: ThrottlerStorage,
  ) {}

  @SubscribeMessage('join')
  async join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<RoomAck> {
    if (await this.exceedsJoinLimit(socket)) {
      return { ok: false, code: 'ROOM_LIMIT' };
    }
    const auctionId = auctionIdOf(body);
    if (auctionId === null) {
      return { ok: false, code: 'INVALID_ROOM' };
    }
    const auction = await this.prisma.auction.findUnique({ where: { id: auctionId }, select: { status: true, sellerId: true } });
    if (auction === null || !canViewAuction(auction, undefined)) {
      return { ok: false, code: 'NOT_FOUND' };
    }
    const room = auctionRoom(auctionId);
    const joinedRooms = [...socket.rooms].filter((name) => name !== socket.id && name !== room).length;
    if (joinedRooms >= MAX_ROOMS_PER_CONNECTION) {
      return { ok: false, code: 'ROOM_LIMIT' };
    }
    await socket.join(room);
    return { ok: true };
  }
```

**Co robi:** klient może tylko wejść do pokoju aukcji i z niego wyjść. Zdarzenia wysyła wyłącznie serwer, po zatwierdzonej
transakcji. Przy handshake `RealtimeAdapter` sprawdza `Origin`, dopuszcza tylko transport `websocket`, 20 połączeń na IP i
wiadomości do 1 KB. `exceedsJoinLimit` liczy `join` per IP (100/min) w tym samym magazynie co limity REST.

**Dlaczego ważne:** oferta ma jedną ścieżkę zapisu, REST, więc nie da się ominąć guardów i limitów drugim kanałem (D10).
Limit pokoi jest sprawdzany po odczycie z bazy, tuż przed wejściem, dlatego równoległe `join` go nie przekroczą. Widoczność
rozstrzyga ta sama funkcja co w REST (P47). Licznik trzymany w połączeniu zerowałby się po każdym ponownym połączeniu
(P69, /cso E5). T30.

**Mechanizm biblioteki:** przeglądarka wysyła `Origin` przy handshake WebSocket, ale nie blokuje połączenia z obcej strony (CORS
go nie dotyczy), więc sprawdzenie musi zrobić serwer. Globalne guardy Nest działają też w gatewayu, stąd jawne `@Public()`.

**Test:** V42, VX10, VE13 w `backend/test/realtime.e2e-spec.ts`.

## Wpisy E6

Zakresy wierszy według gałęzi `feat/e6-payments` po `/review` i `/cso`. Autor: do ustalenia przy podziale prac (F23 i F48
obszar osoby B, pozostałe osoby C w `14-plan-implementacji.md`).

### F21 - Checkout z kwotą z bazy

**Plik i wiersze:** `backend/src/payments/checkout.service.ts:L27-L62`, `L116-L130`

```ts
  async start(user: AuthUser, auctionId: string): Promise<{ url: string }> {
    let prepared = await lockingTransaction(this.prisma, (tx) => this.prepare(tx, user, auctionId));
    if ('previous' in prepared) {
      await this.closePrevious(prepared.previous);
      prepared = await lockingTransaction(this.prisma, (tx) => this.prepare(tx, user, auctionId));
    }
    if ('previous' in prepared) {
      throw new ApiError('SERVICE_BUSY');
    }
    if ('url' in prepared) {
      return prepared;
    }
    const session = await this.stripe.createSession(prepared.request);
    return { url: await this.store(prepared.request.attemptId, session) };
  }

  private async prepare(tx: Prisma.TransactionClient, user: AuthUser, auctionId: string): Promise<PreparedCheckout> {
    await lockActiveAccount(tx, user.id);
    const [auction] = await tx.$queryRaw<LockedAuction[]>`
      SELECT a.status, a.seller_id AS "sellerId", p.ring_number AS "ringNumber"
      FROM auctions a JOIN pigeons p ON p.id = a.pigeon_id
      WHERE a.id = ${auctionId}::uuid
      FOR UPDATE OF a`;
    const [payment] = await tx.$queryRaw<LockedPayment[]>`
      SELECT id, buyer_id AS "buyerId", amount, status, due_at AS "dueAt", clock_timestamp() AS now
      FROM payments
      WHERE auction_id = ${auctionId}::uuid
      FOR UPDATE`;
    if (auction === undefined || payment?.buyerId !== user.id || !canViewAuction(auction, user)) {
      throw new ApiError('NOT_FOUND');
    }
    if (payment.status !== 'PENDING' || auction.status !== 'AWAITING_PAYMENT') {
      throw new ApiError('PAYMENT_NOT_PENDING');
    }
    return this.currentAttempt(tx, auctionId, auction, payment);
  }
```

```ts
  private async store(attemptId: string, session: CheckoutSession): Promise<string> {
    const stored = await this.prisma.paymentCheckoutSession.updateMany({
      where: { id: attemptId, stripeSessionId: null, status: 'OPEN' },
      data: { stripeSessionId: session.id, url: session.url },
    });
    if (stored.count === 1) {
      return session.url;
    }
    const attempt = await this.prisma.paymentCheckoutSession.findUniqueOrThrow({ where: { id: attemptId } });
    if (attempt.status === 'OPEN' && attempt.stripeSessionId === session.id) {
      return session.url;
    }
    await this.stripe.expireSession(session.id);
    throw new ApiError('PAYMENT_NOT_PENDING');
  }
```

**Co robi:** klient podaje tylko id aukcji. Serwer blokuje konto, aukcję i płatność, sprawdza kupującego i stan, zapisuje próbę
(`currentAttempt`) i dopiero po commicie woła Stripe. Wcześniejsza sesja, której kończy się czas, jest najpierw zamykana w Stripe (F54). Wynik zapisuje się tylko wtedy, gdy próba jest nadal otwarta.

**Dlaczego ważne:** kwota z żądania to podatność (P15), a cudza płatność to IDOR: sprzedawca i obcy dostają 404 (P04). Wywołanie Stripe poza
transakcją nie trzyma blokad (P39). Jeśli w tym czasie płatność wygasła albo kupujący został zablokowany, `store` wygasza świeżą
sesję i nie oddaje adresu (R3). D12.

**Mechanizm biblioteki:** klucz idempotencji `checkout-<id próby>` (`stripe.gateway.ts` `createSession`) sprawia, że ponowienie po timeoucie zwraca tę samą
sesję zamiast tworzyć drugą (P48).

**Test:** V28, V03, VE06, VE08, VE09, VE35 w `backend/test/checkout.e2e-spec.ts`; `backend/src/payments/stripe.gateway.spec.ts`.

### F22 - Webhook Stripe: podpis, idempotencja, kontrola kwoty

**Plik i wiersze:** `backend/src/payments/stripe-webhook.controller.ts:L21-L35`, `backend/src/payments/stripe-webhook.service.ts:L28-L51`, `L79-L106`

```ts
  @Public()
  @SkipOriginCheck()
  @HttpCode(200)
  @Post('webhook')
  async receive(@Req() request: RawBodyRequest<Request>, @Headers('stripe-signature') signature = ''): Promise<void> {
    const event = this.stripe.verifiedEvent(request.rawBody ?? Buffer.alloc(0), signature);
    if (event === null) {
      this.logger.warn(
        'Webhook signature rejected. Locally: STRIPE_WEBHOOK_SECRET does not match the forwarding stripe listen; run pnpm stripe:secret and restart backend',
      );
      await this.events.recordAggregated('WEBHOOK_SIGNATURE_INVALID', 'HIGH', requestContext(request));
      throw new ApiError('WEBHOOK_SIGNATURE_INVALID');
    }
    await this.webhook.process(event, requestContext(request));
  }
```

```ts
function assess(session: PaidSession, payment: LockedPayment | null): { payable: LockedPayment } | { refusal: Refusal } {
  if (session.payment_status !== 'paid') {
    return { refusal: { type: 'PAYMENT_NOT_PAID', severity: 'WARN', reason: session.payment_status } };
  }
  if (payment === null) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'unknown_session' } };
  }
  if (session.metadata?.['paymentId'] !== payment.id) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'payment_id' } };
  }
  if (session.amount_total !== payment.amount || session.currency !== payment.currency) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'amount' } };
  }
  if (payment.status === 'PAID') {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'already_paid' } };
  }
  if (payment.status === 'PENDING' && payment.auctionStatus === 'BLOCKED') {
    return { refusal: { type: 'PAID_AFTER_EXPIRY', severity: 'HIGH', reason: AUCTION_BLOCKED } };
  }
  if (payment.status !== 'PENDING' || payment.auctionStatus !== 'AWAITING_PAYMENT') {
    return { refusal: { type: 'PAID_AFTER_EXPIRY', severity: 'HIGH', reason: 'payment_closed' } };
  }
  return { payable: payment };
}
```

```ts
  private once(event: Stripe.Event, work: (tx: Prisma.TransactionClient) => Promise<string | null>): Promise<string | null> {
    return lockingTransaction(this.prisma, async (tx) => {
      const { id, type } = event;
      const inserted = await tx.stripeEvent.createMany({ data: { id, type }, skipDuplicates: true });
      return inserted.count === 0 ? null : work(tx);
    });
  }

  private async complete(tx: Prisma.TransactionClient, session: PaidSession, context: RequestContext): Promise<string | null> {
    const payment = await this.lockPayment(tx, session.id);
    const assessment = assess(session, payment);
    if ('refusal' in assessment) {
      const { type, severity, reason } = assessment.refusal;
      const details = { reason, stripeSessionId: session.id, ...(payment !== null && { paymentId: payment.id, auctionId: payment.auctionId }) };
      await this.events.record({ type, severity, context, userId: payment?.buyerId, details }, tx);
      if (payment !== null && reason === AUCTION_BLOCKED) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'EXPIRED' } });
        await tx.paymentCheckoutSession.update({ where: { stripeSessionId: session.id }, data: { status: 'COMPLETE' } });
      }
      return null;
    }
    const { id, auctionId, now } = assessment.payable;
    const stripePaymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : null;
    await tx.payment.update({ where: { id }, data: { status: 'PAID', paidAt: now, stripePaymentIntent } });
    await tx.auction.update({ where: { id: auctionId }, data: { status: 'PAID' } });
    await tx.paymentCheckoutSession.update({ where: { stripeSessionId: session.id }, data: { status: 'COMPLETE' } });
    return auctionId;
  }
```

**Co robi:** kontroler sprawdza podpis na surowym ciele, zanim cokolwiek przeczyta z treści. `once` zapisuje id zdarzenia w tej samej
transakcji co zmianę płatności, więc powtórka nic nie robi, a nieudana transakcja zapomina zdarzenie i Stripe może je ponowić.
`assess` przepuszcza tylko opłaconą sesję, którą sami zapisaliśmy, z naszą kwotą i walutą, dla płatności nadal otwartej.

**Dlaczego ważne:** to jedyne miejsce, które ustawia `PAID`, a trasa jest publiczna i bez kontroli `Origin`, więc podpis jest całą autoryzacją
(P16, P17, T05, T16). Podpisane, ale niezgodne zdarzenie dostaje 200 i zdarzenie `HIGH` w dzienniku: ponawianie niczego by nie
naprawiło, a człowiek musi je zobaczyć (alert e-mail, F24). Zapłata za aukcję zablokowaną w międzyczasie zamyka płatność jako `EXPIRED`,
żeby nie została `PENDING` na zawsze (D42 p.4). D12.

**Mechanizm biblioteki:** `constructEvent` liczy HMAC-SHA256 z `timestamp.ciało`, porównuje w czasie stałym i odrzuca podpis starszy niż 5 minut.
Potrzebuje dokładnych bajtów, stąd `rawBody: true` w `main.ts`.

**Test:** V26, V27, V28, VE06, VE07, VE08, VE36 w `backend/test/stripe-webhook.e2e-spec.ts`; VX23 w `route-inventory.e2e-spec.ts`.

### F23 - Zamykanie aukcji raz i nigdy za wcześnie

**Plik i wiersze:** `backend/src/payments/auction-closing.service.ts:L39-L60`

```ts
  async close(auctionId: string): Promise<boolean> {
    const closed = await this.prisma.$transaction(async (tx): Promise<ClosedAuction | null> => {
      const locked = await tx.$queryRaw<ExpiredAuction[]>`
        SELECT current_price AS "currentPrice", highest_bidder_id AS "highestBidderId", clock_timestamp() AS now
        FROM auctions
        WHERE id = ${auctionId}::uuid AND status = 'ACTIVE' AND ends_at <= clock_timestamp()
        FOR UPDATE SKIP LOCKED`;
      const auction = locked[0];
      if (auction === undefined) {
        return null;
      }
      const { currentPrice, highestBidderId, now } = auction;
      if (highestBidderId === null) {
        await tx.auction.update({ where: { id: auctionId }, data: { status: 'ENDED_NO_BIDS' } });
        return { status: 'ENDED_NO_BIDS', finalPrice: null };
      }
      await tx.auction.update({ where: { id: auctionId }, data: { status: 'AWAITING_PAYMENT', winnerId: highestBidderId } });
      await tx.payment.create({
        data: { auctionId, buyerId: highestBidderId, amount: currentPrice, dueAt: new Date(now.getTime() + PAYMENT_WINDOW_MS) },
      });
      return { status: 'AWAITING_PAYMENT', finalPrice: currentPrice };
    });
```

**Co robi:** harmonogram co 15 s wybiera kandydatów, a `close` sprawdza każdego jeszcze raz pod blokadą wiersza. Zwycięzca, kwota i termin
zapłaty (72 h) powstają w jednej transakcji ze zmianą stanu.

**Dlaczego ważne:** oferta w ostatniej chwili mogła przedłużyć aukcję po wybraniu kandydatów (VE02). Warunek stanu i czasu w tym samym zapytaniu co
blokada zamyka to okno i sprawia, że dwa przebiegi nie utworzą dwóch płatności; drugą linią jest `UNIQUE` na
`payments.auction_id`. T09, D28, D40.

**Mechanizm biblioteki:** `SKIP LOCKED` pomija wiersz zajęty przez trwającą ofertę zamiast czekać; aukcja zamknie się w następnym przebiegu.

**Test:** V25 i VE02 w `backend/test/auction-closing.e2e-spec.ts`; VE02 w `backend/src/scheduler/scheduler.service.spec.ts`.

### F47 - Wygaszanie płatności: najpierw Stripe, potem baza

**Plik i wiersze:** `backend/src/payments/payment-expiry.service.ts:L58-L70`, `L95-L109`

```ts
  async expire(paymentId: string): Promise<boolean> {
    const open = await this.prisma.paymentCheckoutSession.findMany({
      where: { paymentId, status: 'OPEN', stripeSessionId: { not: null } },
      select: { stripeSessionId: true },
    });
    const closedSessions = open.flatMap(({ stripeSessionId }) => (stripeSessionId === null ? [] : [stripeSessionId]));
    for (const sessionId of closedSessions) {
      if ((await this.stripe.expireSession(sessionId)) !== 'expired') {
        return false;
      }
    }
    return lockingTransaction(this.prisma, (tx) => this.close(tx, paymentId, closedSessions));
  }
```

```ts
    const reason = expiryReason(auction?.status, payment);
    if (payment === undefined || reason === null) {
      return false;
    }
    const openedMeanwhile = await tx.paymentCheckoutSession.count({
      where: { paymentId, status: 'OPEN', AND: [{ stripeSessionId: { not: null } }, { stripeSessionId: { notIn: closedSessions } }] },
    });
    if (openedMeanwhile > 0) {
      return false;
    }
    await tx.paymentCheckoutSession.updateMany({ where: { paymentId, status: 'OPEN' }, data: { status: 'EXPIRED' } });
    await tx.payment.update({ where: { id: paymentId }, data: { status: 'EXPIRED' } });
    if (reason !== 'auction_blocked') {
      await tx.auction.update({ where: { id: auctionId }, data: { status: 'UNPAID' } });
    }
```

**Co robi:** zamyka sesje w Stripe i dopiero gdy każda jest na pewno zamknięta, oznacza płatność jako `EXPIRED`, a aukcję jako `UNPAID`. Pod
blokadą sprawdza stan jeszcze raz (`expiryReason`: po terminie, zablokowany kupujący albo zablokowana aukcja) i rezygnuje, jeśli w międzyczasie
powstała nowa sesja. Zablokowana aukcja zostaje `BLOCKED`.

**Dlaczego ważne:** odwrotna kolejność pozwoliłaby zapłacić za anulowany zakup. Sesja `complete` albo brak odpowiedzi Stripe zostawia płatność w
`PENDING`. Ta sama funkcja działa po terminie i po blokadzie kupującego; sama blokada konta nie czeka na Stripe (R4). D12, D29.

**Test:** VE23, VE37 w `backend/test/payment-expiry.e2e-spec.ts`, VE40 w `auction-moderation.e2e-spec.ts`.

### F48 - Wspólna transakcja z limitem czekania na blokadę

**Plik i wiersze:** `backend/src/prisma/locking-transaction.ts:L6-L22`

```ts
export async function lockingTransaction<T>(
  prisma: PrismaService,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  retryDeadlock = true,
): Promise<T> {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('lock_timeout', ${LOCK_TIMEOUT}, true)`;
      return work(tx);
    });
  } catch (error) {
    if (isDeadlock(error) && retryDeadlock) {
      return lockingTransaction(prisma, work, false);
    }
    throw error;
  }
}
```

**Co robi:** oferta, checkout, webhook i wygaszanie używają tej samej funkcji: czekanie na blokadę najwyżej 2 s, jedno ponowienie po
zakleszczeniu. Błąd idzie dalej w oryginalnej postaci, a globalny filtr zamienia go na 503 `SERVICE_BUSY` i zapisuje przyczynę w logu.

**Dlaczego ważne:** bez limitu jedna wisząca transakcja zajęłaby całą pulę połączeń (T27). Stała kolejność blokad (użytkownik → aukcja → płatność →
sesje, D9) zapobiega zakleszczeniom, a ponowienie jest drugą linią. Webhook odpowiada wtedy 503, więc Stripe wyśle zdarzenie ponownie.

**Mechanizm biblioteki:** trzeci argument `set_config` (`true`) ogranicza `lock_timeout` do bieżącej transakcji, więc połączenie wraca do puli bez
zmienionego ustawienia.

**Test:** VX20 w `backend/test/bids.e2e-spec.ts`, V27 (503) w `stripe-webhook.e2e-spec.ts`, VE23 (trzy procesy naraz) w `payment-expiry.e2e-spec.ts`.

## Wpisy E7

Zakresy wierszy według gałęzi `feat/e7-moderation` po `/review` i `/cso`. Autor: do ustalenia przy podziale prac (obszar osoby C w
`14-plan-implementacji.md`).

### F24 - Alerty `HIGH` z odczytu dziennika

**Plik i wiersze:** `backend/src/security-events/security-alerts.service.ts:L20-L55`; harmonogram: `backend/src/scheduler/scheduler.service.ts:L23`

```ts
  async sendPending(): Promise<void> {
    const now = Date.now();
    const recent = await this.prisma.securityEvent.findMany({
      where: { severity: 'HIGH', createdAt: { gte: new Date(now - SECURITY_ALERT_LOOKBACK_MS) } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, type: true, createdAt: true, requestId: true },
    });
    this.reported = new Set(recent.map(({ id }) => id).filter((id) => this.reported.has(id)));
    const pending = recent.filter(({ id }) => !this.reported.has(id));
    for (const type of new Set(pending.map((event) => event.type))) {
      if (now - (this.alertedAt.get(type) ?? 0) >= SECURITY_ALERT_COOLDOWN_MS) {
        await this.alert(
          type,
          pending.filter((event) => event.type === type),
          now,
        );
      }
    }
  }

  private async alert(type: string, events: HighEvent[], now: number): Promise<void> {
    const [first, last] = [events[0], events.at(-1)];
    if (first === undefined || last === undefined) {
      return;
    }
    const delivered = await this.mail.send({
      to: this.config.mail.securityAlertEmail,
      template: 'security-alert',
      data: { type, count: events.length, firstAt: first.createdAt, lastAt: last.createdAt, requestId: last.requestId },
    });
    if (!delivered) {
      return;
    }
    this.alertedAt.set(type, now);
    events.forEach(({ id }) => this.reported.add(id));
  }
```

**Co robi:** co 30 s czyta zatwierdzone zdarzenia `HIGH` z ostatnich 15 minut i na każdy typ wysyła najwyżej jeden e-mail na 10 minut, z liczbą
zdarzeń. Zdarzenie jest oznaczane jako zgłoszone dopiero po przyjęciu e-maila przez dostawcę, więc błąd poczty kończy się ponowieniem w następnym przebiegu (D48).

**Dlaczego ważne:** dziennik, którego nikt nie czyta, nie wykrywa ataku (A09, CWE-778). Wysyłka w miejscu zapisu zgłaszałaby zdarzenia z
wycofanych transakcji i pomijała te z CLI (P71, D41). E-mail nie zawiera IP, danych użytkownika ani `details`, a dzienny budżet poczty go nie
wstrzymuje, więc nie da się go wyciszyć, zużywając budżet rejestracjami.

**Mechanizm bazy:** w `READ COMMITTED` zapytanie widzi tylko wiersze zatwierdzone, z każdego procesu.

**Test:** VE43 w `security-alerts.service.spec.ts`, `scheduler.service.spec.ts`, `mail.service.spec.ts` i `backend/test/security-log.e2e-spec.ts`.

### F49 - Blokada i odblokowanie aukcji

**Plik i wiersze:** `backend/src/auctions/auction-moderation.service.ts:L42-L96`, `:L98-L106`; `backend/src/auctions/block-auctions.ts:L8-L23`

```ts
  async blockWithin(tx: Prisma.TransactionClient, auctionId: string, block: AuctionBlock): Promise<BlockedAuction | null> {
    const { admin, reason, context } = block;
    const { status: previousStatus } = await this.lock(tx, auctionId);
    if (previousStatus === 'BLOCKED') {
      return null;
    }
    if (NEVER_PUBLIC_STATUSES.includes(previousStatus)) {
      throw new ApiError('AUCTION_NOT_BLOCKABLE');
    }
    const blocked = { id: auctionId, previousStatus };
    const { closedReports } = await blockLockedAuctions(tx, [blocked], { actorId: admin.id, reason });
    await this.events.record(
      {
        type: 'ADMIN_ACTION',
        severity: 'WARN',
        userId: admin.id,
        context,
        details: { action: 'block_auction', auctionId, previousStatus, reason, closedReports },
      },
      tx,
    );
    return blocked;
  }

  announce(blocked: BlockedAuction[], reasonForSeller: string | null): void {
    const ids = blocked.map(({ id }) => id);
    this.afterCommit.run('auction-blocked-broadcast', () => ids.forEach((id) => this.realtime.auctionBlocked(id)));
    this.afterCommit.run('blocked-auction-payments', () => this.payments.expireOfAuctions(ids));
    for (const auction of blocked) {
      this.afterCommit.run('auction-blocked-emails', () => this.emails.auctionBlocked(auction, reasonForSeller));
    }
  }
```

```ts
  async unblock(admin: AuthUser, auctionId: string, context: RequestContext): Promise<ModeratedAuctionView> {
    await lockingTransaction(this.prisma, async (tx) => {
      const sellerStatus = await this.lockSeller(tx, auctionId);
      const { status, ended } = await this.lock(tx, auctionId);
      if (status !== 'BLOCKED') {
        return;
      }
      if (ended) {
        throw new ApiError('UNBLOCK_AFTER_END');
      }
      if (sellerStatus !== 'ACTIVE') {
        throw new ApiError('SELLER_NOT_ACTIVE');
      }
      await tx.auction.update({ where: { id: auctionId }, data: { status: 'ACTIVE', blockedReason: null } });
      await tx.auctionRevision.create({ data: { auctionId, actorId: admin.id, changes: { unblocked: { status: 'ACTIVE' } } } });
      await this.events.record(
        { type: 'ADMIN_ACTION', severity: 'INFO', userId: admin.id, context, details: { action: 'unblock_auction', auctionId } },
        tx,
      );
    });
    return this.view(auctionId);
  }
```

```ts
  await tx.auction.updateMany({ where: { id: { in: ids } }, data: { status: 'BLOCKED', blockedReason: reason } });
  await tx.auctionRevision.createMany({
    data: auctions.map(({ id, previousStatus }) => ({ auctionId: id, actorId, changes: { blocked: { previousStatus, reason } } })),
  });
  const closed = await tx.report.updateMany({
    where: { auctionId: { in: ids }, status: 'OPEN' },
    data: { status: 'ACTION_TAKEN', resolvedById: actorId, resolutionNote: reason },
  });
  return { closedReports: closed.count };
```

**Co robi:** pod blokadą wiersza zmienia status, zapisuje rewizję, zamyka otwarte zgłoszenia i zapisuje zdarzenie w jednej transakcji. Powtórka nic
nie robi i nie dodaje drugiego zdarzenia. Broadcast, wygaszenie płatności i e-maile idą po commicie. Odblokowanie działa tylko przed
końcem aukcji i tylko dla aktywnego sprzedawcy; czas czyta z bazy po uzyskaniu blokady.

**Dlaczego ważne:** ta sama kolejność blokad co przy ofercie (użytkownik → aukcja) sprawia, że oferta i blokada wykonują się po kolei, więc po
blokadzie nie powstanie żadna oferta (VE44). Zwycięzca zablokowanej aukcji nie może już zapłacić (P72, F47). Awaria Stripe nie wstrzymuje
moderacji. Każda decyzja ma w dzienniku autora, powód i poprzedni status (T19). D42.

**Mechanizm bazy:** `FOR SHARE OF u` na koncie sprzedawcy wyklucza równoległą blokadę tego konta, ale nie inne odczyty; `clock_timestamp()` podaje
czas bieżący, a nie czas początku transakcji.

**Test:** VE38, VE39, VE40, VE44 i V02 w `backend/test/auction-moderation.e2e-spec.ts`.

### F50 - Zgłoszenie aukcji i dokładnie jedna decyzja

**Plik i wiersze:** `backend/src/reports/reports.service.ts:L52-L74`, `:L90-L121`

```ts
  async create(user: AuthUser, auctionId: string, { reason, details }: CreateReportDto): Promise<CreatedReportView> {
    try {
      return await lockingTransaction(this.prisma, async (tx) => {
        const [auction] = await tx.$queryRaw<{ status: AuctionStatus; sellerId: string }[]>`
          SELECT status, seller_id AS "sellerId" FROM auctions WHERE id = ${auctionId}::uuid FOR SHARE`;
        if (auction === undefined || !canViewAuction(auction, user)) {
          throw new ApiError('NOT_FOUND');
        }
        if (auction.sellerId === user.id) {
          throw new ApiError('OWN_AUCTION');
        }
        return tx.report.create({
          data: { auctionId, reporterId: user.id, reason, details },
          select: { id: true, status: true, createdAt: true },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiError('REPORT_OPEN');
      }
      throw error;
    }
  }
```

```ts
  async resolve(admin: AuthUser, reportId: string, { action, note }: ResolveReportDto, context: RequestContext): Promise<AdminReportView> {
    const blocked = await lockingTransaction(this.prisma, async (tx) => {
      const report = await tx.report.findUnique({ where: { id: reportId }, select: { auctionId: true } });
      if (report === null) {
        throw new ApiError('NOT_FOUND');
      }
      const { auctionId } = report;
      await tx.$queryRaw`SELECT id FROM auctions WHERE id = ${auctionId}::uuid FOR UPDATE`;
      const resolved = await tx.report.updateMany({
        where: { id: reportId, status: 'OPEN' },
        data: { status: action === 'DISMISS' ? 'DISMISSED' : 'ACTION_TAKEN', resolvedById: admin.id, resolutionNote: note },
      });
      if (resolved.count === 0) {
        throw new ApiError('REPORT_NOT_OPEN');
      }
      await this.events.record(
        {
          type: 'ADMIN_ACTION',
          severity: 'INFO',
          userId: admin.id,
          context,
          details: { action: 'resolve_report', reportId, auctionId, resolution: action, note },
        },
        tx,
      );
      return action === 'BLOCK_AUCTION' ? this.moderation.blockWithin(tx, auctionId, { admin, reason: note, context }) : null;
    });
    if (blocked !== null) {
      this.moderation.announce([blocked], note);
    }
    return this.prisma.report.findUniqueOrThrow({ where: { id: reportId }, select: ADMIN_REPORT_SELECT });
  }
```

**Co robi:** zgłoszenie bierze aukcję `FOR SHARE` i sprawdza tę samą regułę widoczności co strona aukcji. Drugie otwarte zgłoszenie tej samej osoby
odrzuca indeks w bazie. Decyzja jest warunkowym `UPDATE` na `OPEN`, więc z dwóch adminów naraz jeden dostaje 409 `REPORT_NOT_OPEN`.
„Zablokuj” używa tej samej funkcji i tej samej transakcji co blokada z F49.

**Dlaczego ważne:** cudzy szkic odpowiada 404, więc zgłoszeniem nie da się sprawdzić, czy istnieje (A01). `FOR SHARE` koliduje z blokadą aukcji, więc
nie zostanie otwarte zgłoszenie na aukcji już zablokowanej. Sprzedawca dostaje powód, nigdy autora zgłoszenia. Limit 10 zgłoszeń na dobę
na użytkownika ogranicza zalewanie moderatora (A06). D42 p.6-p.9.

**Mechanizm biblioteki:** Prisma zgłasza naruszenie unikalności jako `P2002`; częściowy indeks unikalny (tylko `OPEN`) powstaje w migracji SQL.

**Test:** VE41, VE42 i V02 w `backend/test/reports.e2e-spec.ts`.

## Wpisy E0b

Zakresy wierszy według gałęzi `feat/e8-ci-fixes`. Autor: do ustalenia przy podziale prac (obszar osoby C w `14-plan-implementacji.md`).

### F51 - CI: minimalne uprawnienia, audyt w dwóch krokach, zakazy we froncie

**Plik i wiersze:** `.github/workflows/ci.yml:L3-L13`, `L78-L100`; `pnpm-workspace.yaml:L19-L24`; `scripts/check-frontend.mjs:L9-L27`; `eslint.config.mjs:L58-L75`

```yaml
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

```yaml
      - run: pnpm audit --prod --ignore-workspace
      - run: pnpm audit --audit-level=high
      - run: pnpm audit signatures

  secrets:
    name: Secret scan
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    env:
      GITLEAKS_IMAGE: ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          fetch-depth: 0
          persist-credentials: false
      - name: Scan every non-merge commit with gitleaks
        run: >-
          docker run --rm --network none --volume "$PWD:/repo:ro" "$GITLEAKS_IMAGE"
          git /repo --ignore-gitleaks-allow --redact --no-banner --verbose
      - name: Scan the checked-out files with gitleaks
        run: >-
          docker run --rm --network none --volume "$PWD:/repo:ro" "$GITLEAKS_IMAGE"
          dir /repo --ignore-gitleaks-allow --redact --no-banner --verbose
```

```yaml
audit:
  ignore:
    - GHSA-3f6p-5ww8-9rcr
    - GHSA-7589-6fvf-x4pw
    - GHSA-f763-mv98-7rv9
    - GHSA-ggr8-5vv4-36mx
```

```js
const metadataRoute =
  /^(?:src\/)?app\/(?:.*\/)?(?:sitemap|robots|manifest|(?:icon|apple-icon|opengraph-image|twitter-image)\d*)\.[jt]sx?$/;

const pathRules = [
  { pattern: /^(?:src\/)?app\/(?:.*\/)?route\.[^/]+$/, message: 'Route Handlers are banned (D2).' },
  { pattern: /^(?:src\/)?pages\//, message: 'The Pages Router and its API routes are banned (D2).' },
  { pattern: /^(?:src\/)?middleware\.[^/]+$/, message: 'Middleware is banned, proxy.ts only sets the CSP (D2, D18).' },
  { pattern: /^(?:src\/)?instrumentation\.[^/]+$/, message: 'Server startup code is banned (D2).' },
  { pattern: metadataRoute, message: 'Generated metadata routes are banned, use static files (D2).' },
  { pattern: /\.(?:jsx?|[cm][jt]s)$/, message: 'Use .ts or .tsx, the security lint rules skip other files (D43).' },
];

const contentRules = [
  { files: /^(?:src\/)?proxy\./, pattern: /cookie/i, message: 'proxy.ts must not touch cookies (D2).' },
  { files: sourceFile, pattern: /\.cookies?\b/i, message: 'The frontend never reads or writes cookies (D2, D3).' },
  { files: sourceFile, pattern: /["'`]next\/headers(?:\.js)?["'`]/, message: 'Frontend has no server-side logic (D2).' },
  { files: sourceFile, pattern: /["'`]next\/(?:legacy\/)?image(?:\.js)?["'`]/, message: 'Photos use a plain <img> (D11, D18).' },
  { files: sourceFile, pattern: /["']use server["']/, message: 'Server Actions are banned (D2).' },
];
```

**Co robi:** workflow dostaje token tylko do odczytu i żadnych sekretów. Pierwszy audyt sprawdza zależności produkcyjne i pomija listę wyjątków, drugi
całość z czterema ocenionymi wyjątkami. gitleaks czyta najpierw wszystkie zwykłe commity, potem bieżące pliki (tu widać klucz
dodany dopiero w commicie scalającym); kontener nie ma sieci, a dopisek `gitleaks:allow` nic nie daje. Skrypt odrzuca pliki i wywołania, które
przeniosłyby logikę serwerową do Next.js.

**Dlaczego ważne:** PR z forka uruchamia cudzy kod, więc CI nie może mieć nic wartościowego (A08, CWE-829). SHA zamiast tagu: przesunięty tag nie
podmieni akcji. Wyjątek dla narzędzia nie zasłoni tej samej podatności w produkcji, a nowa podatność `high` nadal zatrzyma scalenie (A03).
Sekret usunięty w kolejnym commicie zostaje w historii, dlatego skan nie kończy się na bieżących plikach.
Reguły ESLint odrzucają surowy HTML w każdej z czterech postaci (atrybut, pole obiektu, `innerHTML`/`outerHTML`, `insertAdjacentHTML`, P09).

**Mechanizm biblioteki:** `--ignore-workspace` każe pnpm pominąć `pnpm-workspace.yaml`, w którym jest `audit.ignore`.

**Test:** VX05 w `scripts/check-frontend.test.mjs`, VX05 i VX06 w `scripts/eslint-rules.test.mjs`, V45 (polecenia uruchomione lokalnie; pierwszy
przebieg na GitHubie jeszcze się nie odbył).

## Wpisy E8

Zakresy wierszy według gałęzi `feat/e8-hardening`. Autor: do ustalenia przy podziale prac.

### F52 - Produkcja: jedna domena, TLS, HSTS i odmowa startu bez konfiguracji

**Plik i wiersze:** `docker-compose.prod.yml:L8-L17`, `:L49-L67`, `caddy/Caddyfile:L8-L10`

```yaml
  caddy:
    environment:
      CADDY_SITE_ADDRESS: ${APP_DOMAIN:?set the public domain without scheme}
    ports: !override
      - "0.0.0.0:80:80"
      - "0.0.0.0:443:443"
```

```yaml
  backend:
    environment:
      NODE_ENV: production
      APP_ORIGIN: https://${APP_DOMAIN:?set the public domain without scheme}
      MAIL_TRANSPORT: resend
```

```
{$CADDY_SITE_ADDRESS::8080} {
	@https protocol https
	header @https Strict-Transport-Security "max-age=31536000; includeSubDomains"
```

**Co robi:** jedna zmienna `APP_DOMAIN` daje adres witryny Caddy i `APP_ORIGIN` z `https://`. `${…:?}` zatrzymuje Compose, gdy zmiennej brakuje.
`!override` zastępuje lokalny port zamiast dopisywać kolejne. HSTS idzie tylko w odpowiedziach po HTTPS.

**Dlaczego ważne:** nie da się przez pomyłkę uruchomić produkcji po HTTP, ze Swaggerem albo z Mailpit, nawet z lokalnym `.env` (A02, CWE-1188).
TLS i HSTS chronią ciasteczka i hasła przed podsłuchem i degradacją do HTTP (T25, A04, CWE-319). D44.

**Mechanizm biblioteki:** gdy adresem witryny jest domena, Caddy sam zdobywa i odnawia certyfikat, przekierowuje port 80 na HTTPS i domyślnie
przyjmuje tylko TLS 1.2 i 1.3. HSTS nie dodaje sam. Przeglądarka pamięta HSTS przez rok i potem w ogóle nie wysyła żądania po HTTP;
pierwsza wizyta w życiu nie jest chroniona, bo nie ma `preload`.

**Test:** VX27 ręcznie 2026-12-26 (`11` §10).

### F53 - Dolny próg czasu odpowiedzi

**Plik i wiersze:** `backend/src/common/http/response-floor.ts:L3-L29`, `backend/src/auth/auth.controller.ts:L36`, `L53`, `L66`, `L129`

```ts
export const RESPONSE_FLOOR_MS = 300;

async function holdUntilFloor(startedAt: number): Promise<void> {
  const remaining = startedAt + RESPONSE_FLOOR_MS - performance.now();
  if (remaining > 0) {
    await delay(remaining);
  }
}

export async function withResponseFloor<T>(work: () => Promise<T>): Promise<T> {
  const startedAt = performance.now();
  try {
    return await work();
  } finally {
    await holdUntilFloor(startedAt);
  }
}

export async function withFailureFloor<T>(work: () => Promise<T>): Promise<T> {
  const startedAt = performance.now();
  try {
    return await work();
  } catch (error) {
    await holdUntilFloor(startedAt);
    throw error;
  }
}
```

**Co robi:** rejestracja, prośba o reset i ponowne wysłanie weryfikacji odpowiadają nie wcześniej niż 300 ms od startu, także przy błędzie. Logowanie
czeka tak samo tylko przy niepowodzeniu.

**Dlaczego ważne:** identyczna treść odpowiedzi nie wystarcza. Przed zmianą sam czas `forgot-password` rozróżniał istniejące i nieistniejące konto w
99,8% porównań (A07, CWE-208, P22, P49, D45). Pod dużym obciążeniem praca może przekroczyć próg (SD27).

**Test:** V14 w `backend/src/common/http/response-floor.spec.ts` i `backend/test/auth.e2e-spec.ts`; pomiar: `12` §3.9.

### F54 - Poprzednia sesja Stripe zamknięta przed nową

**Plik i wiersze:** `backend/src/payments/checkout.service.ts:L102-L114`

```ts
  private async closePrevious({ attemptId, stripeSessionId }: PreviousSession): Promise<void> {
    const state = await this.stripe.expireSession(stripeSessionId);
    if (state === 'complete') {
      throw new ApiError('PAYMENT_PROCESSING');
    }
    if (state === 'unavailable') {
      throw new ApiError('PAYMENT_PROVIDER_UNAVAILABLE');
    }
    await this.prisma.paymentCheckoutSession.updateMany({
      where: { id: attemptId, status: 'OPEN' },
      data: { status: 'EXPIRED' },
    });
  }
```

**Co robi:** zanim powstanie następna sesja, poprzednia jest zamykana w Stripe. Opłacona daje 409 `PAYMENT_PROCESSING`, brak odpowiedzi 503, a dopiero
potwierdzone zamknięcie pozwala zapisać `EXPIRED` i założyć nową.

**Dlaczego ważne:** bez tego kupujący, którego webhook się spóźnił, mógł zapłacić drugi raz albo jego opłacona aukcja kończyła jako nieopłacona
(A06, CWE-367, P75, D46). Wywołanie Stripe odbywa się poza transakcją, więc nie trzyma blokady wiersza (P39).

**Test:** VE09 w `backend/test/checkout.e2e-spec.ts`.

### F55 - Ponowne sprawdzenie konta przed założeniem sesji

**Plik i wiersze:** `backend/src/auth/auth.service.ts:L136-L149`

```ts
    const session = await this.prisma.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<{ unchanged: boolean }[]>`
        SELECT password_hash = ${user.passwordHash} AND status = 'ACTIVE' AND NOT mfa_enabled AS unchanged
        FROM users WHERE id = ${user.id}::uuid
        FOR UPDATE`;
      if (account?.unchanged !== true) {
        throw new ApiError('INVALID_CREDENTIALS');
      }
      await this.lockout.reset(tx, user.id);
      if (rehashed !== null) {
        await tx.user.update({ where: { id: user.id }, data: { passwordHash: rehashed } });
      }
      return this.sessions.create(user.id, context, tx);
    });
```

**Co robi:** tuż przed założeniem sesji blokuje wiersz konta i sprawdza, czy hash hasła, status i brak MFA są takie same jak przy sprawdzaniu hasła.

**Dlaczego ważne:** Argon2id trwa dziesiątki milisekund, a pod obciążeniem czeka w kolejce. Reset hasła albo blokada konta w tym czasie unieważnia
wszystkie sesje, ale bez tego sprawdzenia chwilę później powstałaby nowa, na stare hasło (A07, CWE-367, P76, D47).

**Mechanizm bazy:** `FOR UPDATE` szereguje logowanie z resetem i blokadą: albo tamta zmiana jest już widoczna i logowanie odpada, albo czeka i
unieważnia świeżą sesję.

**Test:** VE46 w `backend/test/auth.e2e-spec.ts`.

### F56 - Obraz uruchomieniowy bez menedżerów pakietów

**Plik i wiersze:** `backend/Dockerfile:L13-L24`, `frontend/Dockerfile:L11-L12`

```dockerfile
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS runtime
RUN rm -r /usr/local/lib/node_modules /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
```

**Co robi:** z tej okrojonej bazy powstają obrazy backendu i migracji; frontend ma ten sam krok w swoim Dockerfile. `migrate` dostaje z etapu
budowania tylko `node_modules`, konfigurację Prismy i migracje.

**Dlaczego ważne:** Trivy znajdował 29 podatności w npm, którego nikt nie uruchamia; teraz w pakietach backendu i frontendu jest 0 (A02, A03, D50, P79).

**Mechanizm Dockera:** plik usunięty w późniejszej warstwie zostaje w warstwie bazowej, więc obraz nie maleje, ale kontener go nie widzi.

**Test:** VX28.
