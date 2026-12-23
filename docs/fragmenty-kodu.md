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
| F25 | licznik nieudanych logowań i blokada konta | `backend/src/auth/auth.service.ts` | E1 |
| F26 | agregacja zdarzeń bezpieczeństwa per IP | `backend/src/security-events/security-events.service.ts` | E1 |
| F27 | praca po commicie | `backend/src/common/after-commit.ts` | E1 |
| F28 | limity wysyłki e-maili | `backend/src/mail/mail.service.ts` | E1 |
| F29 | token z fragmentu URL, formularze czytane przy wysłaniu | `frontend/lib/url-token.ts`, `frontend/lib/use-submit.ts` | E1 |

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

**Plik i wiersze:** `backend/src/app.module.ts:L37-L39`, `backend/src/common/auth/jwt-auth.guard.ts:L25-L29` (commit `5ef8871`)

```ts
{ provide: APP_GUARD, useClass: IpThrottlerGuard },
{ provide: APP_GUARD, useClass: OriginGuard },
{ provide: APP_GUARD, useClass: JwtAuthGuard },
```

**Co robi:** trzy guardy globalne w stałej kolejności: limit żądań per IP, kontrola `Origin` dla metod
zmieniających stan, uwierzytelnienie. `JwtAuthGuard` przepuszcza bez sesji tylko trasy oznaczone `@Public()`;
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

**Plik i wiersze:** `backend/src/auth/passwords.service.ts:L7-L60`, `backend/src/auth/auth.service.ts:L100-L104`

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

**Dlaczego ważne:** czas odpowiedzi nie zdradza, czy konto istnieje (P22, A07, D5); kosztowna funkcja hasha nie
staje się sposobem na zajęcie całego CPU serwera zalewem logowań (A06, T dostępności).

**Mechanizm biblioteki:** `argon2` (binding do referencyjnej implementacji C) zapisuje w hashu algorytm,
parametry i sól (`$argon2id$v=19$m=19456,t=2,p=1$...`), a `verify` czyta je z hasha, więc zmiana parametrów nie
psuje starych haseł. Liczenie odbywa się w puli wątków libuv, dlatego bez semafora wiele żądań czekałoby
w puli i blokowało inne operacje I/O.

**Test:** `backend/src/auth/passwords.service.spec.ts`: V17 (parametry, rehash), semafor (`SERVICE_BUSY`);
pomiar czasu V14: PLAN.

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

**Plik i wiersze:** `backend/src/auth/auth.service.ts:L273-L302`

```ts
const rows = await this.prisma.$queryRaw<{ failed_login_count: number }[]>`
  UPDATE users SET
    failed_login_count = CASE
      WHEN failed_login_window_start IS NULL
        OR failed_login_window_start < now() - make_interval(mins => ${FAILED_LOGIN_WINDOW_MINUTES}::int)
      THEN 1 ELSE failed_login_count + 1 END,
  ...
  WHERE id = ${user.id}::uuid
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

### F26 - Agregacja zdarzeń bezpieczeństwa per IP

**Plik i wiersze:** `backend/src/security-events/security-events.service.ts:L75-L122`

```ts
const key = `${type}|${context.ip ?? ''}`;
const current = this.windows.get(key);
if (current !== undefined && now - current.startedAt < SECURITY_EVENT_WINDOW_MS) {
  current.count += 1;
  return;
}
```

**Co robi:** `ORIGIN_REJECTED`, `ACCESS_DENIED` (zły podpis) i `LOGIN_FAILED` dla nieznanego e-maila zapisują
pierwsze zdarzenie z danego IP od razu, a kolejne w oknie 60 s tylko liczą; po zamknięciu okna powstaje jeden
wiersz podsumowania z `count`, jeśli było ich więcej niż jedno. Zamknięcie aplikacji zapisuje otwarte okna.

**Dlaczego ważne:** zalew odrzuconych żądań nie zamienia się w zalew zapisów do bazy (A09, A06), a dziennik nadal
pokazuje pierwszy sygnał bez opóźnienia i skalę ataku w podsumowaniu (D15, R2 w `design/auth.md`).

**Mechanizm biblioteki:** okna żyją w pamięci procesu; `setInterval(...).unref()` nie blokuje zamknięcia, a hook
Nest `beforeApplicationShutdown` wykonuje się przed `onApplicationShutdown` Prismy, więc podsumowania zdążą się
zapisać przed rozłączeniem bazy.

**Test:** `backend/test/security-events.e2e-spec.ts`: VE18.

### F27 - Praca po commicie (`AfterCommit.run`)

**Plik i wiersze:** `backend/src/common/after-commit.ts:L11-L34`

```ts
run(task: string, work: () => Promise<void>): void {
  const execution = Promise.resolve()
    .then(work)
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

**Plik i wiersze:** `backend/src/mail/mail.service.ts:L30-L61`, `backend/src/mail/mail.constants.ts:L10-L16`

```ts
const key = `${template}|${to.toLowerCase()}`;
const recent = this.recentSends.get(key) ?? [];
if (recent.length >= MAIL_LIMITS_PER_HOUR[template]) {
  return false;
}
```

**Co robi:** każdy szablon ma limit na odbiorcę na godzinę (weryfikacja 3, reset 3, zmiana hasła 3, próba
rejestracji 1, blokada 1), a całość dzienny budżet z konfiguracji. Wiadomość ponad limit nie wychodzi i zapisuje
`EMAIL_SUPPRESSED`; błąd dostawcy po jednej ponownej próbie zapisuje `EMAIL_FAILED`.

**Dlaczego ważne:** formularze publiczne (rejestracja, reset, ponowna weryfikacja) nie stają się narzędziem do
zasypywania czyjejś skrzynki ani do wyczerpania limitu konta Resend (A06, A04, D22).

**Mechanizm biblioteki:** brak; wysyłka przez `fetch` bez SDK (R1 w `design/auth.md`), z limitem czasu
`AbortSignal.timeout`.

**Test:** `backend/src/mail/mail.service.spec.ts`: VE19 (limit per odbiorca, dzienny budżet), VE14 (ponowna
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
