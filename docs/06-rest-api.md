# 06 - Projekt REST API

Wymaganie: PDF §3, „Projekt REST API obejmujący zasoby, punkty końcowe, metody HTTP, strukturę żądań
i odpowiedzi oraz wymagane uprawnienia”. Decyzje: D2, D3, D4, D10, D12, D14, D17, D19, D20, D31.

**Ta lista jest kompletnym inwentarzem API** (API9:2023). Endpoint, którego tu nie ma, nie istnieje; test e2e
porównuje listę tras aplikacji z tym dokumentem.

## 1. Konwencje

| Element | Zasada |
|---|---|
| Baza | `/api/v1` (ten sam origin co frontend, D2) |
| Format | JSON (`application/json`, parametry typu `charset` dozwolone); upload zdjęć `multipart/form-data`; inny typ ciała przy `POST/PUT/PATCH/DELETE` → 415 (ENG-34) |
| Uwierzytelnianie | ciasteczka `__Host-gx_access` (JWT 15 min) i `__Secure-gx_refresh` (D3) |
| CSRF | metody zmieniające stan wymagają `Origin = APP_ORIGIN` (D4) |
| Identyfikatory | UUID; zły format → 400 |
| Tekst wolny | nazwa wyświetlana, powody decyzji admina, pola wniosku i wyszukiwanie przycinane z okalających białych znaków przed walidacją; długość liczona po przycięciu, pusty po przycięciu → 400 (D35); hasła bez przycinania |
| Kwoty | grosze (`int`), np. `12500` = 125,00 zł |
| Czas | ISO 8601 UTC, np. `2026-12-23T18:00:00.000Z`; odpowiedzi z licznikiem czasu mają `serverNow` (tylko do wyświetlania, D9) |
| Stronicowanie | `?page=1&pageSize=20` (maks. 50); **każda lista** zwraca `{ items, page, pageSize, total }` |
| Błąd | `{ "error": { "code", "message", "requestId", "fields?", "details?" } }` (D19) |
| Limity | 429 i 503 zawsze z nagłówkiem `Retry-After`; 429 ma `details.retryAfterSeconds` |
| Nagłówki odpowiedzi API | `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` dla odpowiedzi z danymi użytkownika, `X-Content-Type-Options: nosniff` |

### 1.1. Rejestr kodów błędów (zamknięty)

Źródłem prawdy jest obiekt `ErrorCode` w `backend/src/common/errors/error-codes.ts`; test sprawdza zgodność tej
tabeli z rejestrem w obie strony i z mapą `codeToMessage` frontendu (DX-9). Walidacja zawsze 400 z `fields`,
API nie używa 422. Kotwica kodu: `#<kod>` (np. `06-rest-api.md#BID_TOO_LOW`).

| Kod | HTTP | Znaczenie | Działanie klienta |
|---|---|---|---|
| <a id="VALIDATION_FAILED"></a>`VALIDATION_FAILED` | 400 | pole ma zły typ, zakres, format albo nie istnieje w DTO; `fields: [{ field, code }]` | błąd pod polem, focus na pierwszym |
| <a id="INVALID_TOKEN"></a>`INVALID_TOKEN` | 400 | token weryfikacji albo resetu nieważny, wygasły lub użyty | formularz ponownego wysłania |
| <a id="WEBHOOK_SIGNATURE_INVALID"></a>`WEBHOOK_SIGNATURE_INVALID` | 400 | brak, zły albo zbyt stary podpis `Stripe-Signature` na webhooku (D12) | nie dotyczy przeglądarki; Stripe ponawia |
| <a id="UNAUTHENTICATED"></a>`UNAUTHENTICATED` | 401 | brak sesji, sesja wygasła, wygasłe wyzwanie MFA | jedno odświeżenie, potem `/login?next=`; wyjątek `/auth/mfa/verify`: bez odświeżenia, od razu `/login?expired=1&next=` (wygasłe wyzwanie, VX15) |
| <a id="INVALID_CREDENTIALS"></a>`INVALID_CREDENTIALS` | 401 | zły e-mail lub hasło, konto zablokowane, zły kod MFA, złe `currentPassword` (zawsze ten sam tekst, D30) | komunikat ogólny, bez odświeżenia i ponowienia (jedna próba = jedno zliczenie blokady, D33) |
| <a id="FORBIDDEN"></a>`FORBIDDEN` | 403 | rola nie pozwala na typ operacji; admin na sobie albo na innym adminie | komunikat inline, ponowne pobranie `/me` |
| <a id="MFA_REQUIRED"></a>`MFA_REQUIRED` | 403 | użytkownik z rolą `ADMIN` i sesją bez MFA na trasie innej niż `/auth/me`, `/auth/logout`, `/account/mfa/setup`, `/account/mfa/enable` (reguła w `RolesGuard`, od E3, D6 p.8, D34) | `/account/security?setup=required` |
| <a id="ORIGIN_REJECTED"></a>`ORIGIN_REJECTED` | 403 | „Origin header missing or not equal to the application origin” | błąd ogólny z `requestId` |
| <a id="NOT_FOUND"></a>`NOT_FOUND` | 404 | zasób nie istnieje albo nie należy do użytkownika / jest dla niego niewidoczny (D14) | nakładka niedostępności |
| <a id="CONFLICT"></a>`CONFLICT` | 409 | naruszenie ograniczenia unikalności bez bardziej szczegółowego kodu (P2002) | komunikat ogólny |
| <a id="BID_TOO_LOW"></a>`BID_TOO_LOW` | 409 | kwota poniżej minimum; `details.minNextBid` | pole ustawione na nowe minimum, bez auto-wysłania |
| <a id="BID_TOO_HIGH"></a>`BID_TOO_HIGH` | 409 | kwota powyżej limitu; `details.maxBid` | błąd inline z limitem |
| <a id="ALREADY_LEADING"></a>`ALREADY_LEADING` | 409 | użytkownik już prowadzi | stan „You're leading” (traktowane jak sukces po ponowieniu) |
| <a id="OWN_AUCTION"></a>`OWN_AUCTION` | 409 | oferta albo zgłoszenie na własną aukcję (ENG-38) | wariant właściciela |
| <a id="AUCTION_ENDED"></a>`AUCTION_ENDED` | 409 | czas aukcji minął (czas bazy po blokadzie, D9) | stan zakończenia |
| <a id="AUCTION_NOT_ACTIVE"></a>`AUCTION_NOT_ACTIVE` | 409 | aukcja nie jest `ACTIVE` (zablokowana, anulowana, zakończona) | stan zakończenia |
| <a id="AUCTION_HAS_BIDS"></a>`AUCTION_HAS_BIDS` | 409 | edycja, zdjęcia albo anulowanie po pierwszej ofercie | „Locked: auction has bids” |
| <a id="AUCTION_NOT_DRAFT"></a>`AUCTION_NOT_DRAFT` | 409 | publikacja aukcji, która nie jest szkicem | odświeżenie stanu |
| <a id="PHOTO_LIMIT"></a>`PHOTO_LIMIT` | 409 | po dodaniu byłoby więcej niż 5 zdjęć | komunikat z limitem |
| <a id="RING_NUMBER_TAKEN"></a>`RING_NUMBER_TAKEN` | 409 | numer obrączki należy do innego właściciela albo gołąb jest już wystawiony | błąd pod polem |
| <a id="PIGEON_DATA_MISMATCH"></a>`PIGEON_DATA_MISMATCH` | 409 | ponowne wystawienie gołębia z innymi `breed`/`sex`/`hatchYear` niż zapisane (E4 R6) | błąd przy formularzu |
| <a id="APPLICATION_OPEN"></a>`APPLICATION_OPEN` | 409 | użytkownik ma już otwarty wniosek hodowcy | stan „pending” |
| <a id="APPLICATION_NOT_PENDING"></a>`APPLICATION_NOT_PENDING` | 409 | decyzja o wniosku, który nie jest już `PENDING` (np. drugi admin zdecydował wcześniej, od E3) | odświeżenie listy wniosków |
| <a id="REPORT_OPEN"></a>`REPORT_OPEN` | 409 | użytkownik ma już otwarte zgłoszenie tej aukcji | komunikat |
| <a id="REPORT_NOT_OPEN"></a>`REPORT_NOT_OPEN` | 409 | decyzja o zgłoszeniu, które jest już rozpatrzone (E7) | odświeżenie listy zgłoszeń |
| <a id="AUCTION_NOT_BLOCKABLE"></a>`AUCTION_NOT_BLOCKABLE` | 409 | blokada aukcji `DRAFT` albo `CANCELLED` (D42) | komunikat |
| <a id="SELLER_NOT_ACTIVE"></a>`SELLER_NOT_ACTIVE` | 409 | odblokowanie aukcji, której sprzedawca ma zablokowane konto (D42) | komunikat |
| <a id="MFA_ALREADY_ENABLED"></a>`MFA_ALREADY_ENABLED` | 409 | `mfa/setup` albo `mfa/enable` przy włączonym MFA (ENG-12) | widok „MFA on” |
| <a id="MFA_SETUP_REQUIRED"></a>`MFA_SETUP_REQUIRED` | 409 | `mfa/enable` bez sekretu oczekującego (brak `setup`) | powrót do kroku „Set up” |
| <a id="MFA_NOT_ENABLED"></a>`MFA_NOT_ENABLED` | 409 | `mfa/disable` przy wyłączonym MFA | widok „MFA off” |
| <a id="PAYMENT_NOT_PENDING"></a>`PAYMENT_NOT_PENDING` | 409 | płatność opłacona albo wygasła | „Payment window closed on <data>” |
| <a id="PAYMENT_PROCESSING"></a>`PAYMENT_PROCESSING` | 409 | poprzednia sesja Stripe jest opłacona, webhook jeszcze nie dotarł (D46) | „We're confirming your payment. Don't pay again.” |
| <a id="PAYMENT_WINDOW_CLOSING"></a>`PAYMENT_WINDOW_CLOSING` | 409 | do terminu płatności < 35 min, nowa sesja Stripe niemożliwa (ENG-6); `details.dueAt` | komunikat z terminem |
| <a id="UNBLOCK_AFTER_END"></a>`UNBLOCK_AFTER_END` | 409 | odblokowanie aukcji po `ends_at` | komunikat |
| <a id="PAYLOAD_TOO_LARGE"></a>`PAYLOAD_TOO_LARGE` | 413 | ciało ponad limit (100 KB JSON, 5 MB plik, 26 MB żądanie uploadu) | komunikat z limitem |
| <a id="UNSUPPORTED_MEDIA_TYPE"></a>`UNSUPPORTED_MEDIA_TYPE` | 415 | typ ciała inny niż dozwolony dla trasy | błąd ogólny |
| <a id="UNSUPPORTED_IMAGE"></a>`UNSUPPORTED_IMAGE` | 415 | plik nie jest JPEG/PNG/WebP albo się nie dekoduje; `fields: [{ field: "photos[<i>]", code }]` | błąd przy pliku |
| <a id="TOO_MANY_REQUESTS"></a>`TOO_MANY_REQUESTS` | 429 | limit żądań; `details.retryAfterSeconds` | „wait a moment” z czasem |
| <a id="INTERNAL_ERROR"></a>`INTERNAL_ERROR` | 500 | nieoczekiwany błąd | „Something went wrong. Reference: <requestId>” |
| <a id="SERVICE_BUSY"></a>`SERVICE_BUSY` | 503 | lock timeout, przeciążenie Argon2 lub uploadu (ENG-15, ENG-16, ENG-17) | ponowienie po `Retry-After` |
| <a id="PAYMENT_PROVIDER_UNAVAILABLE"></a>`PAYMENT_PROVIDER_UNAVAILABLE` | 503 | timeout albo 5xx Stripe; bezpieczne do ponowienia (ten sam klucz idempotencji) | przycisk ponowienia |
| <a id="STORAGE_UNAVAILABLE"></a>`STORAGE_UNAVAILABLE` | 503 | awaria Supabase (także wstrzymany projekt); nic nie zapisano | ponowienie |

Uprawnienia w tabelach: **P** publiczny (`@Public()`), **U** dowolny zalogowany, **B** `BUYER|BREEDER`,
**H** `BREEDER`, **A** `ADMIN` z sesją po MFA; „+właściciel” = warunek w zapytaniu (404, gdy nie spełniony).

## 2. Auth `/api/v1/auth`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź | Limit |
|---|---|---|---|---|---|
| POST | `/register` | P | `{ email, displayName, password }` | `202 { message }` zawsze ta sama | 3/min/IP |
| POST | `/verify-email` | P | `{ token }` | `204` / `400 INVALID_TOKEN` | 10/min/IP |
| POST | `/resend-verification` | P | `{ email }` | `202` zawsze | 3/min/IP |
| POST | `/login` | P | `{ email, password }` | `200 { mfaRequired: boolean }` + ciasteczka sesji albo wyzwania MFA / `401 INVALID_CREDENTIALS` (także konto niepotwierdzone, D47) | 5/min/IP + blokada konta |
| POST | `/mfa/verify` | P (ciasteczko wyzwania) | `{ code }` (6 cyfr albo kod zapasowy `xxxxx-xxxxx-xxxxx-xxxxx`) | `200 { user }` + ciasteczka sesji / `401` / `400` (kod spoza formatu, bez liczenia) | 5/min/IP + atomowa blokada konta (D33) |
| POST | `/refresh` | P (ciasteczko refresh) | - | `204` + nowe ciasteczka / `401` | 30/min/IP |
| POST | `/logout` | U | - | `204`, ciasteczka wyczyszczone, sesja unieważniona / `401` (klient odświeża sesję i ponawia, VX14) | - |
| POST | `/forgot-password` | P | `{ email }` | `202` zawsze (także dla konta `PENDING_VERIFICATION`, ENG-11) | 3/min/IP |
| POST | `/reset-password` | P | `{ token, newPassword }` | `204`, wszystkie sesje unieważnione / `400 INVALID_TOKEN` | 5/min/IP |
| GET | `/me` | U | - | `200 { id, email, displayName, role, mfaEnabled, mfaSession }` | - |

Stan: trasy z tabeli działają od E1, `/mfa/verify` i gałąź MFA w `/login` od E2. Dla konta z MFA `/login` ustawia
ciasteczko wyzwania `__Host-gx_mfa` (JWT z `aud = golabex-mfa`, 5 min) zamiast ciasteczek sesji i nie zeruje licznika
blokady (`design/auth.md` §4.2 p.6). `/mfa/verify`: `user` to ten sam obiekt co w `/me`; brak lub wygaśnięcie wyzwania,
konto nieaktywne albo z wyłączonym MFA → `401 UNAUTHENTICATED`; zły kod i blokada → `401 INVALID_CREDENTIALS`, zły
kod liczy się do blokady; udane zeruje licznik. Limity „/min/IP” to `AUTH_THROTTLE_LIMITS` w `backend/src/auth/auth.constants.ts`.

## 3. Konto `/api/v1/account`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź |
|---|---|---|---|---|
| PATCH | `/profile` | U | `{ displayName }` | `200 { user }` |
| POST | `/password` | U | `{ currentPassword, newPassword }` | `204`, inne sesje unieważnione |
| POST | `/mfa/setup` | U | `{ currentPassword }` | `200 { otpauthUri, qrDataUrl, secret }` (sekret oczekujący do `enable`) / `401 INVALID_CREDENTIALS` (liczone do blokady) / `409 MFA_ALREADY_ENABLED`; 5/min/IP |
| POST | `/mfa/enable` | U | `{ currentPassword, code }` | `200 { recoveryCodes: string[10] }` (pokazane raz), inne sesje unieważnione / `401` (liczone do blokady) / `409 MFA_ALREADY_ENABLED` / `409 MFA_SETUP_REQUIRED`; 5/min/IP |
| POST | `/mfa/disable` | U (nie A) | `{ currentPassword, code }` (kod TOTP albo zapasowy) | `204`, inne sesje unieważnione / `401` (liczone do blokady) / `403 FORBIDDEN` dla admina / `409 MFA_NOT_ENABLED`; 5/min/IP |
| GET | `/bids` | B | `?page` | `200 { items: [{ auctionId, auctionTitle, amount, createdAt, isLeading, auctionStatus }], page, pageSize, total }` |
| GET | `/won` | B | `?status=PENDING\|PAID\|EXPIRED&page` | `200 { items: [{ auctionId, title, finalPrice, auctionBlocked, payment: { id, status, dueAt, paidAt } }], page, pageSize, total }` (tylko własne, od najnowszych; `auctionBlocked` = usunięta przez moderatora, D42; `id` to numer płatności do kontaktu, DX-10) |
| GET | `/auctions` | H | `?status&page` (`status`: dowolny status aukcji, także `DRAFT`) | `200 { items: [auctionSummary + { payment }], page, pageSize, total }` (tylko własne, od najnowszych; `payment: { status, dueAt, paidAt }` albo `null`, gdy nie ma zwycięzcy, DES-8) |
| POST | `/breeder-application` | `BUYER` | `{ farmName, registryNumber, region, motivation }` (długości z `05` §4, zwykły tekst bez znaków sterujących; `motivation` może mieć nowe linie) | `201 { application }` / `409 APPLICATION_OPEN`; 5/min/IP |
| GET | `/breeder-application` | U | - | `200 { application \| null }` (z `decisionReason` po odrzuceniu) |

Stan: `/mfa/setup`, `/mfa/enable` i `/mfa/disable` działają od E2 (logika w `backend/src/auth/mfa.service.ts`,
blokada konta przez `LockoutService`, D33). `/profile` i `/password` działają od E3 (`backend/src/auth/account.controller.ts`;
`/password` przez `StepUpService`, limit 5/min/IP), `/breeder-application` od E3 (`backend/src/breeder-applications/`), `/auctions`
od E4 (`backend/src/auctions/account-auctions.controller.ts`), `/bids` od E5 (`backend/src/bids/account-bids.controller.ts`), `/won` od E6 (`backend/src/payments/won-auctions.controller.ts`).

`application` = `{ id, farmName, registryNumber, region, motivation, status, decisionReason, createdAt }`. Kod:
`backend/src/breeder-applications/` (E3).

Brak endpointów listy sesji i zdalnego wylogowania: `PROPOSED` w `13` (ENG-41).

## 4. Aukcje `/api/v1/auctions`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź |
|---|---|---|---|---|
| GET | `/` | P | `?q&breed&sex&minHatchYear&maxHatchYear&minPrice&maxPrice&status=ACTIVE\|ENDED&sort=ENDING_SOON\|NEWEST\|PRICE_ASC\|PRICE_DESC&page&pageSize`; domyślnie `status=ACTIVE`, `sort=ENDING_SOON` | `200 { items: [auctionSummary], page, pageSize, total }` |
| GET | `/:id` | P | - | `200 auctionDetail` / `404` (wg `canViewAuction`: `DRAFT` tylko właściciel; `BLOCKED`/`CANCELLED` właściciel i admin) |
| GET | `/:id/bids` | P | `?page` | `200 { items: [{ bidderAlias, amount, createdAt }], page, pageSize, total }` / `404` jak wyżej |
| POST | `/` | H | `{ ringNumber, breed, sex, hatchYear, title, description, startingPrice, durationHours }` | `201 auctionDetail` (status `DRAFT`) / `409 RING_NUMBER_TAKEN`, `PIGEON_DATA_MISMATCH` |
| POST | `/:id/publish` | H +właściciel | - | `200 auctionDetail` (`ACTIVE`, `endsAt` = czas bazy + `durationHours`) / `409 AUCTION_NOT_DRAFT` |
| PATCH | `/:id` | H +właściciel | `{ title?, description? }` | `200 auctionDetail` / `409 AUCTION_HAS_BIDS` (dozwolone w `DRAFT` i w `ACTIVE` przy 0 ofert) |
| POST | `/:id/cancel` | H +właściciel | - | `200 auctionDetail` (`CANCELLED`, `endsAt` = czas anulowania) / `409 AUCTION_HAS_BIDS` (z `DRAFT` albo z `ACTIVE` przy 0 ofert) |
| POST | `/:id/photos` | H +właściciel | multipart `photos[]` (1-5 plików, ≤5 MB, JPEG/PNG/WebP) | `201 { photos: [{ id, url }] }` (wszystkie zdjęcia aukcji) / `400` (brak plików, 6 plików, inne pole) / `404` / `409 PHOTO_LIMIT`, `AUCTION_HAS_BIDS`, `AUCTION_ENDED`, `AUCTION_NOT_ACTIVE` / `413` / `415 UNSUPPORTED_IMAGE` / `429` (20/h/użytkownik) / `503 STORAGE_UNAVAILABLE`, `SERVICE_BUSY` (wszystko albo nic, DX-10) |
| DELETE | `/:id/photos/:photoId` | H +właściciel | - | `204` / `404` (cudza aukcja albo zdjęcie innej aukcji) / `409` jak wyżej |
| POST | `/:id/bids` | B | `{ amount }` | `201 { bid, auction: { currentPrice, bidCount, endsAt, minNextBid }, myAlias, serverNow }` / `409 BID_TOO_LOW`, `BID_TOO_HIGH`, `AUCTION_ENDED`, `AUCTION_NOT_ACTIVE`, `OWN_AUCTION`, `ALREADY_LEADING` / `404` (`DRAFT`, niewidoczna) / `503 SERVICE_BUSY` |
| POST | `/:id/reports` | B | `{ reason, details? }` (`reason`: `FAKE_RING`, `FRAUD`, `INAPPROPRIATE_CONTENT`, `OTHER`; `details` 10-1000 znaków, wymagane przy `OTHER`) | `201 { id, status, createdAt }` / `409 REPORT_OPEN`, `OWN_AUCTION` / `404` (niewidoczna) / `429` (10/dobę/użytkownik) |
| POST | `/:id/checkout` | B (zwycięzca) | - | `200 { url }` (host `checkout.stripe.com`; istniejąca otwarta sesja zwraca ten sam URL) / `404` / `409 PAYMENT_NOT_PENDING`, `PAYMENT_WINDOW_CLOSING`, `PAYMENT_PROCESSING` / `503 PAYMENT_PROVIDER_UNAVAILABLE` |

`GET /`, `GET /:id` i `GET /:id/bids` to **P z opcjonalną sesją** (`@OptionalSession()`, D36): bez
ciasteczka odpowiedź dla gościa, z nieważnym ciasteczkiem 401. `PATCH`, `cancel`, zdjęcia: aukcja po `ends_at` →
`409 AUCTION_ENDED`, w innym stanie niż `DRAFT`/`ACTIVE` → `409 AUCTION_NOT_ACTIVE`. Stan: trasy aukcji działają od E4
(`/:id/bids` od E5, `backend/src/bids/bids.controller.ts`; `/:id/checkout` od E6, `backend/src/payments/checkout.controller.ts`)
`/:id/reports` od E7, `backend/src/reports/reports.controller.ts`; `myAlias` od E5, `myPayment` od E6.

Limity: oferty 10/min/użytkownik, upload 20/h/użytkownik, zgłoszenia 10/dzień/użytkownik, `publish` i `PATCH` jak
pozostałe zapisy (globalny limit per IP).

`auctionSummary`: `{ id, title, breed, sex, hatchYear, currentPrice, bidCount, endsAt, status, coverPhotoUrl }`
(`coverPhotoUrl` = signed URL albo `null` przy braku zdjęcia lub awarii storage, ENG-18). `status` w katalogu jest publiczny:
`ENDED` zamiast `AWAITING_PAYMENT`, `PAID` i `UNPAID` (D39).

`auctionDetail`: `auctionSummary` + `{ description, ringNumber, startingPrice, minNextBid, durationHours, serverNow,
seller: { displayName }, photos: [{ id, url }], blockedReason, isOwner, isLeading, myAlias, myPayment }`:
- `blockedReason` tylko dla właściciela i admina po MFA (D42),
- `isOwner`, `isLeading` tylko dla zalogowanego,
- `myAlias` tylko dla zalogowanego, który licytował w tej aukcji (DES-6),
- `myPayment: { id, status, dueAt, amount }` wyłącznie dla zwycięzcy (DES-7); publicznie stan płatności nie jest
  ujawniany, także dla `UNPAID` (DES-14); `status` jest prawdziwy dla sprzedawcy, zwycięzcy i admina po MFA, reszta
  dostaje `ENDED` (D39; to samo dotyczy `auctionStatus` w `GET /account/bids`),
- `url` = signed URL 5 min albo `null`.

## 5. Płatności `/api/v1/payments`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź |
|---|---|---|---|---|
| POST | `/stripe/webhook` | P (podpis `Stripe-Signature`, bez Origin, bez ciasteczek) | surowe ciało zdarzenia Stripe | `200` / `400` przy złym podpisie / `503` przy zajętej bazie (Stripe ponawia) |

Obsługiwane zdarzenia: `checkout.session.completed`, `checkout.session.expired`. Inne: `200` i pominięcie. Stan: działa od E6
(`backend/src/payments/stripe-webhook.controller.ts`). Podpisane zdarzenie, które nie zgadza się z płatnością, też dostaje `200`: bez
zmiany stanu, ze zdarzeniem `HIGH` w dzienniku.

## 6. Administrator `/api/v1/admin` (wszystkie: **A**)

| Metoda | Ścieżka | Żądanie | Odpowiedź |
|---|---|---|---|
| GET | `/users` | `?q&role&status&page` | `200 { items: [{ id, email, displayName, role, status, mfaEnabled, createdAt }], page, pageSize, total }` |
| POST | `/users/:id/block` | `{ reason }` (5-500 znaków) | `200` element listy (także gdy już zablokowany, bez skutków ubocznych) / `403 FORBIDDEN` dla siebie i innego admina / `404` |
| POST | `/users/:id/unblock` | - | `200` element listy (konto bez potwierdzonego e-maila wraca do `PENDING_VERIFICATION`) / `403 FORBIDDEN` jak wyżej / `404` |
| GET | `/breeder-applications` | `?status&page` (`status`: `PENDING`, `APPROVED`, `REJECTED`) | `200 { items: [application + applicant: { id, email, displayName }], page, pageSize, total }` (od najnowszych) |
| POST | `/breeder-applications/:id/approve` | - | `200 application + applicant` (wnioskodawca `BUYER` → `BREEDER` w tej samej transakcji) / `409 APPLICATION_NOT_PENDING` / `404` |
| POST | `/breeder-applications/:id/reject` | `{ reason }` (5-500 znaków) | `200 application + applicant` / `409 APPLICATION_NOT_PENDING` / `404` |
| GET | `/auctions` | `?status&q&page` (`q`: tytuł albo numer obrączki, `%` i `_` dosłownie) | `200 { items: [auctionSummary + { ringNumber, createdAt, blockedReason, seller: { id, displayName } }], page, pageSize, total }` (wszystkie statusy, także `DRAFT`, od najnowszych; `coverPhotoUrl` tylko dla aukcji widocznych dla admina według `canViewAuction`, dla `DRAFT` `null`) |
| GET | `/auctions/:id/revisions` | `?page` | `200 { items: [{ id, actor: { id, displayName, role }, changes, createdAt }], page, pageSize, total }` (od najnowszych) / `404` |
| POST | `/auctions/:id/block` | `{ reason }` (5-500 znaków, widzi go sprzedawca) | `200 { id, status, blockedReason }` (także gdy już zablokowana, bez skutków) / `409 AUCTION_NOT_BLOCKABLE` / `404` |
| POST | `/auctions/:id/unblock` | - | `200 { id, status, blockedReason }` (także gdy nie jest zablokowana) / `409 UNBLOCK_AFTER_END`, `SELLER_NOT_ACTIVE` / `404` |
| GET | `/reports` | `?status&page` (`status`: `OPEN`, `DISMISSED`, `ACTION_TAKEN`) | `200 { items: [{ id, createdAt, reason, details, status, resolutionNote, auction: { id, title, status }, reporter: { id, displayName }, resolvedBy: { id, displayName } \| null }], page, pageSize, total }` (od najnowszych) |
| POST | `/reports/:id/resolve` | `{ action, note }` (`action`: `DISMISS`, `BLOCK_AUCTION`; `note` 5-500 znaków; przy `BLOCK_AUCTION` to powód widoczny dla sprzedawcy) | `200` element listy / `409 REPORT_NOT_OPEN`, `AUCTION_NOT_BLOCKABLE` / `404` |
| GET | `/security-events` | `?type&severity&userId&from&to&page` (`from`, `to`: ISO 8601 ze strefą) | `200 { items: [{ id, createdAt, type, severity, user: { id, displayName } \| null, ip, requestId, details }], page, pageSize, total }` (od najnowszych) |

Brak endpointu zmieniającego rolę na `ADMIN` (D13). Zmiana `BUYER → BREEDER` tylko przez zatwierdzenie wniosku.
`:id` spoza formatu UUID → `400 VALIDATION_FAILED`. Stan: `/users*` (`backend/src/auth/admin-users.controller.ts`) i `/breeder-applications*`
(`backend/src/breeder-applications/admin-breeder-applications.controller.ts`) działają od E3, odczyty `/auctions*` od E4 (`backend/src/auctions/admin-auctions.controller.ts`), a blokada i odblokowanie aukcji, `/reports*` (`backend/src/reports/admin-reports.controller.ts`) i `/security-events` (`backend/src/security-events/admin-security-events.controller.ts`) od E7. Każda trasa admina dla admina bez
sesji po MFA → `403 MFA_REQUIRED` (D34).

## 7. Pozostałe

| Metoda | Ścieżka | Upr. | Odpowiedź |
|---|---|---|---|
| GET | `/api/v1/health` | P | `200 { status: "ok" }` (bez wersji, bez szczegółów infrastruktury) |
| GET | `/api/docs` | P, **tylko poza produkcją** (D20) | Swagger UI (własne CSP) |

## 8. WebSocket `/socket.io`, przestrzeń `/auctions` (D10)

| Kierunek | Zdarzenie | Treść |
|---|---|---|
| klient → serwer | `join` | `{ auctionId: uuid }` → ack `{ ok: true }` albo `{ ok: false, code: "INVALID_ROOM" \| "ROOM_LIMIT" \| "NOT_FOUND" }` |
| klient → serwer | `leave` | `{ auctionId: uuid }` → ack jak wyżej |
| serwer → klient | `bid.placed` | `{ auctionId, amount, bidCount, endsAt, minNextBid, bidderAlias, createdAt, serverNow }` (nowy `endsAt` = przedłużenie) |
| serwer → klient | `auction.ended` | `{ auctionId, status, finalPrice }` (`status` publiczny: `ENDED`, `ENDED_NO_BIDS`, `CANCELLED`; D39) |
| serwer → klient | `auction.blocked` | `{ auctionId }` |

Handshake: `Origin = APP_ORIGIN`, tylko transport `websocket`, maks. 20 połączeń na IP, maks. rozmiar wiadomości
1 KB, maks. 10 pokoi na połączenie i 100 `join` na IP na minutę, brak innych zdarzeń przyjmowanych od klienta. `NOT_FOUND`
zwraca ta sama reguła `canViewAuction` co REST. `auction.ended` po anulowaniu ma `status: "CANCELLED"` i `finalPrice: null`,
`minNextBid` jest `null` po osiągnięciu limitu kwoty. Kod: `backend/src/realtime/` (E5).

## 9. Przykłady

### 9.1. Logowanie z wiersza poleceń (curl, plik ciasteczek)

```bash
curl -i -c cookies.txt -H 'Origin: http://localhost:8080' -H 'Content-Type: application/json' \
  -d '{"email":"buyer1@example.test","password":"<hasło z SEED_DEMO_PASSWORD>"}' \
  http://localhost:8080/api/v1/auth/login
curl -b cookies.txt http://localhost:8080/api/v1/auth/me
```

Konto `buyer1` powstaje przez `seed-dev` (E3); wcześniej użyj konta założonego przez `/register` i potwierdzonego
linkiem z Mailpit. Ciasteczka mają atrybut `Secure`; curl wysyła je do `http://localhost`, przeglądarki Chrome i Firefox też (D3).
Bez nagłówka `Origin` każde żądanie zmieniające stan kończy się 403 `ORIGIN_REJECTED`.

### 9.2. Złożenie oferty

```http
POST /api/v1/auctions/6f1c2a7e-3b0d-4c55-9a51-2f0f6b8f8e11/bids HTTP/1.1
Host: localhost:8080
Origin: http://localhost:8080
Content-Type: application/json
Cookie: __Host-gx_access=eyJhbGciOiJIUzI1NiJ9...

{ "amount": 15000 }
```

```http
HTTP/1.1 201 Created
Content-Type: application/json
Cache-Control: no-store

{
  "bid": { "id": "b7d9...", "amount": 15000, "createdAt": "2026-12-23T18:59:10.120Z" },
  "auction": { "currentPrice": 15000, "bidCount": 7, "endsAt": "2026-12-23T19:01:10.120Z", "minNextBid": 16000 },
  "myAlias": "Bidder 3",
  "serverNow": "2026-12-23T18:59:10.180Z"
}
```

### 9.3. Błędy każdej klasy

```http
HTTP/1.1 400 Bad Request

{ "error": { "code": "VALIDATION_FAILED", "message": "Request validation failed", "requestId": "01JFX...",
  "fields": [{ "field": "durationHours", "code": "max" }] } }
```

```http
HTTP/1.1 409 Conflict

{ "error": { "code": "BID_TOO_LOW", "message": "Minimum bid is 160.00 PLN", "requestId": "01JFX...",
  "details": { "minNextBid": 16000 } } }
```

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 42

{ "error": { "code": "TOO_MANY_REQUESTS", "message": "Too many requests", "requestId": "01JFX...",
  "details": { "retryAfterSeconds": 42 } } }
```
