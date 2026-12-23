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
| F08 | Argon2id i weryfikacja w czasie stałym | `backend/src/auth/password.service.ts` | E1 |
| F09 | ciasteczka sesji | `backend/src/auth/session-cookies.ts` | E1 |
| F10 | JwtAuthGuard z sesją z bazy | `backend/src/common/auth/jwt-auth.guard.ts` | E1 |
| F11 | rotacja refresh i wykrywanie reuse | `backend/src/auth/sessions.service.ts` | E1 |
| F12 | OriginGuard (CSRF) | `backend/src/common/auth/origin.guard.ts` | E0a |
| F13 | tokeny e-mail (generowanie, hash, jednorazowość) | `backend/src/auth/email-tokens.service.ts` | E1 |
| F14 | szyfrowanie sekretu TOTP AES-256-GCM | `backend/src/auth/mfa-crypto.ts` | E2 |
| F15 | weryfikacja TOTP z ochroną przed powtórzeniem | `backend/src/auth/mfa.service.ts` | E2 |
| F16 | warunek właściciela w zapytaniu | `backend/src/auctions/auctions.service.ts` | E4 |
| F17 | upload: sygnatura bajtów i przekodowanie sharp | `backend/src/storage/image-processor.ts` | E4 |
| F18 | składanie oferty w transakcji z `FOR UPDATE` | `backend/src/bids/bids.service.ts` | E5 |
| F19 | reguły licytacji i anti-sniping | `backend/src/bids/bid-rules.ts` | E5 |
| F20 | gateway WS tylko do odczytu | `backend/src/bids/auctions.gateway.ts` | E5 |
| F21 | checkout z kwotą z bazy | `backend/src/payments/payments.service.ts` | E6 |
| F22 | webhook: podpis, idempotencja, kontrola kwoty | `backend/src/payments/stripe-webhook.controller.ts` | E6 |
| F23 | zamykanie aukcji idempotentne | `backend/src/scheduler/close-auctions.task.ts` | E6 |
| F24 | zapis zdarzeń bezpieczeństwa i alerty | `backend/src/security-events/*` | E7 |

## Wpisy

Zakresy wierszy według commita `760b26e` na gałęzi `feat/e0a-skeleton`. Po utworzeniu repozytorium GitHub
zamieniamy je na linki z hashem. Autor wszystkich wpisów E0a: do ustalenia przy podziale prac (obszar osoby C
w `14-plan-implementacji.md`).

### F01 - Walidacja konfiguracji przy starcie (fail closed)

**Plik i wiersze:** `backend/src/config/app-config.ts:L29-L79`, `backend/src/main.ts:L27-L34`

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

**Plik i wiersze:** `backend/src/app.module.ts:L32-L36`, `backend/src/common/auth/jwt-auth.guard.ts:L10-L16`

```ts
{ provide: APP_GUARD, useClass: IpThrottlerGuard },
{ provide: APP_GUARD, useClass: OriginGuard },
{ provide: APP_GUARD, useClass: JwtAuthGuard },
```

**Co robi:** trzy guardy globalne w stałej kolejności: limit żądań per IP, kontrola `Origin` dla metod
zmieniających stan, uwierzytelnienie. W E0a `JwtAuthGuard` przepuszcza tylko trasy oznaczone `@Public()`,
a każdą inną odrzuca kodem 401 `UNAUTHENTICATED`; w E1 dostanie weryfikację sesji.

**Dlaczego ważne:** nowa trasa bez adnotacji jest domyślnie zamknięta (P05, A01, D14). Kolejność sprawia, że
zalew żądań jest cięty przed jakąkolwiek pracą, a żądanie cross-site przed sprawdzaniem sesji.

**Mechanizm biblioteki:** Nest uruchamia guardy z `APP_GUARD` w kolejności rejestracji dla każdej trasy
kontrolera; `Reflector.getAllAndOverride` czyta metadane `@Public()` z metody i klasy.

**Test:** `backend/test/http-baseline.e2e-spec.ts`: D14 (trasa bez `@Public()` → 401).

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

**Plik i wiersze:** `frontend/proxy.ts:L1-L44`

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

**Plik i wiersze:** `docker-compose.yml:L3-L7` (`x-hardening`), `docker-compose.yml:L132-L138` (sieci),
`caddy/Caddyfile:L1-L36`, `backend/Dockerfile:L19-L27`

```yaml
x-hardening: &hardening
  read_only: true
  cap_drop: [ALL]
  security_opt: ["no-new-privileges:true"]
```

**Co robi:** każda usługa ma system plików tylko do odczytu, zero capabilities, zakaz eskalacji, użytkownika
nie-root (poza `stripe` z profilu deweloperskiego, V44) i limit pamięci. Sieci `data` (Postgres) i `web` (frontend) są `internal`, port publikuje tylko Caddy
na `127.0.0.1`. Caddy dokłada wspólne nagłówki, usuwa `Server`, limituje ciało `/api` do 100 KB.

**Dlaczego ważne:** przejęty frontend nie dosięgnie bazy ani internetu; przejęty backend nie zapisze binarki
na dysku kontenera (A02, A06, D25, T34).

**Mechanizm biblioteki:** Docker tworzy osobny most na sieć; `internal: true` odcina bramę do hosta.
Caddy nadpisuje `X-Forwarded-For` dla klientów spoza `trusted_proxies`, więc Express z `trust proxy` 1 bierze
prawdziwy IP klienta.

**Test:** V44 i VX12 ręcznie 2026-12-23 (`docker inspect`, próby połączeń między kontenerami); automatycznie w E8.

### F12 - OriginGuard (CSRF)

**Plik i wiersze:** `backend/src/common/auth/origin.guard.ts:L11-L20`,
`backend/src/common/http/json-only.middleware.ts:L8-L19`

```ts
if (request.headers.origin !== this.config.appOrigin) {
  throw new ApiError('ORIGIN_REJECTED');
}
```

**Co robi:** `POST`, `PUT`, `PATCH`, `DELETE` muszą mieć nagłówek `Origin` równy `APP_ORIGIN`; brak nagłówka też
jest odmową. Middleware JSON-only odrzuca kodem 415 ciało inne niż `application/json`.

**Dlaczego ważne:** dwie z trzech warstw ochrony CSRF (D4, P11, A01); formularz HTML z obcej strony nie wyśle ani
poprawnego `Origin`, ani JSON-a bez preflightu. Trzecia warstwa, `SameSite=Strict`, przychodzi z ciasteczkami w E1.

**Mechanizm biblioteki:** przeglądarka sama ustawia `Origin` dla żądań nie-GET i strona nie może go nadpisać;
`Referrer-Policy same-origin` w Caddy nie zamienia go na `null` dla naszej domeny.

**Test:** `backend/test/http-baseline.e2e-spec.ts`: D4 (brak i obcy `Origin`), VE17 (415, `charset` dozwolony).
