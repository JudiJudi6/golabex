# 06 - Projekt REST API

Wymaganie: PDF §3, „Projekt REST API obejmujący zasoby, punkty końcowe, metody HTTP, strukturę żądań
i odpowiedzi oraz wymagane uprawnienia”. Decyzje: D2, D3, D4, D14, D17, D19, D20.

**Ta lista jest kompletnym inwentarzem API** (API9:2023). Endpoint, którego tu nie ma, nie istnieje; test e2e
porównuje listę tras aplikacji z tym dokumentem.

## 1. Konwencje

| Element | Zasada |
|---|---|
| Baza | `/api/v1` (ten sam origin co frontend, D2) |
| Format | JSON (`application/json`); upload zdjęć `multipart/form-data` |
| Uwierzytelnianie | ciasteczka `__Host-gx_access` (JWT 15 min) i `__Secure-gx_refresh` (D3) |
| CSRF | metody zmieniające stan wymagają `Origin = APP_ORIGIN` (D4) |
| Identyfikatory | UUID; zły format → 400 |
| Kwoty | grosze (`int`), np. `12500` = 125,00 zł |
| Czas | ISO 8601 UTC, np. `2026-12-23T18:00:00.000Z` |
| Stronicowanie | `?page=1&pageSize=20` (maks. 50); odpowiedź `{ items, page, pageSize, total }` |
| Błąd | `{ "error": { "code", "message", "requestId", "fields?" } }` (D19) |
| Nagłówki odpowiedzi API | `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` dla odpowiedzi z danymi użytkownika, `X-Content-Type-Options: nosniff` |

Kody błędów: `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN` / `MFA_REQUIRED` / `ORIGIN_REJECTED`,
`404 NOT_FOUND`, `409 CONFLICT` / `BID_TOO_LOW` / `AUCTION_ENDED` / …, `413 PAYLOAD_TOO_LARGE`,
`415 UNSUPPORTED_MEDIA_TYPE`, `429 TOO_MANY_REQUESTS`, `500 INTERNAL_ERROR`.

Uprawnienia w tabelach: **P** publiczny (`@Public()`), **U** dowolny zalogowany, **B** `BUYER|BREEDER`,
**H** `BREEDER`, **A** `ADMIN` z sesją po MFA; „+właściciel” = warunek w zapytaniu (404, gdy nie spełniony).

## 2. Auth `/api/v1/auth`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź | Limit |
|---|---|---|---|---|---|
| POST | `/register` | P | `{ email, displayName, password }` | `202 { message }` zawsze ta sama | 3/min/IP |
| POST | `/verify-email` | P | `{ token }` | `204` / `400 INVALID_TOKEN` | 10/min/IP |
| POST | `/resend-verification` | P | `{ email }` | `202` zawsze | 3/min/IP |
| POST | `/login` | P | `{ email, password }` | `200 { mfaRequired: boolean }` + ciasteczka sesji albo wyzwania MFA / `401` | 5/min/IP + blokada konta |
| POST | `/mfa/verify` | P (ciasteczko wyzwania) | `{ code }` (6 cyfr albo kod zapasowy) | `200 { user }` + ciasteczka sesji / `401` | 5/min/IP |
| POST | `/refresh` | P (ciasteczko refresh) | - | `204` + nowe ciasteczka / `401` | 30/min/IP |
| POST | `/logout` | U | - | `204`, ciasteczka wyczyszczone, sesja unieważniona | - |
| POST | `/forgot-password` | P | `{ email }` | `202` zawsze | 3/min/IP |
| POST | `/reset-password` | P | `{ token, newPassword }` | `204`, wszystkie sesje unieważnione | 5/min/IP |
| GET | `/me` | U | - | `200 { id, email, displayName, role, mfaEnabled, mfaSession }` | - |

## 3. Konto `/api/v1/account`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź |
|---|---|---|---|---|
| PATCH | `/profile` | U | `{ displayName }` | `200 { user }` |
| POST | `/password` | U | `{ currentPassword, newPassword }` | `204`, inne sesje unieważnione |
| POST | `/mfa/setup` | U | - | `200 { otpauthUri, qrDataUrl }` (sekret tymczasowy do czasu `enable`) |
| POST | `/mfa/enable` | U | `{ code }` | `200 { recoveryCodes: string[10] }` (pokazane raz) |
| POST | `/mfa/disable` | U (nie A) | `{ password, code }` | `204` |
| GET | `/bids` | B | `?page` | `200 { items: [{ auctionId, auctionTitle, amount, createdAt, isLeading, auctionStatus }] }` |
| GET | `/won` | B | `?page` | `200 { items: [{ auctionId, title, finalPrice, payment: { status, dueAt } }] }` |
| GET | `/auctions` | H | `?status&page` | `200 { items: [auctionSummary] }` (tylko własne) |
| POST | `/breeder-application` | `BUYER` | `{ farmName, registryNumber, region, motivation }` | `201 { application }` / `409` gdy otwarty |
| GET | `/breeder-application` | U | - | `200 { application \| null }` |

## 4. Aukcje `/api/v1/auctions`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź |
|---|---|---|---|---|
| GET | `/` | P | `?q&breed&sex&minHatchYear&maxHatchYear&minPrice&maxPrice&status=ACTIVE\|ENDED&sort=ENDING_SOON\|NEWEST\|PRICE_ASC\|PRICE_DESC&page&pageSize` | `200 { items: [auctionSummary], page, pageSize, total }` |
| GET | `/:id` | P | - | `200 auctionDetail` / `404` (zablokowana/anulowana widoczna tylko dla właściciela i admina) |
| GET | `/:id/bids` | P | `?page` | `200 { items: [{ bidderAlias, amount, createdAt }] }` |
| POST | `/` | H | `{ ringNumber, breed, sex, hatchYear, title, description, startingPrice, endsAt }` | `201 auctionDetail` / `409 RING_NUMBER_TAKEN` |
| PATCH | `/:id` | H +właściciel | `{ title?, description? }` | `200 auctionDetail` / `409 AUCTION_HAS_BIDS` |
| POST | `/:id/cancel` | H +właściciel | - | `200` / `409 AUCTION_HAS_BIDS` |
| POST | `/:id/photos` | H +właściciel | multipart `photos[]` (1-5 plików, ≤5 MB, JPEG/PNG/WebP) | `201 { photos }` / `413` / `415` |
| DELETE | `/:id/photos/:photoId` | H +właściciel | - | `204` |
| POST | `/:id/bids` | B (nie właściciel) | `{ amount }` | `201 { bid, auction: { currentPrice, bidCount, endsAt } }` / `409 BID_TOO_LOW`, `AUCTION_ENDED`, `OWN_AUCTION`, `ALREADY_LEADING` |
| POST | `/:id/reports` | B (nie właściciel) | `{ reason, details }` | `201` / `409` gdy otwarte zgłoszenie |
| POST | `/:id/checkout` | B (zwycięzca) | - | `200 { url }` (host `checkout.stripe.com`) / `404` / `409 PAYMENT_NOT_PENDING` |

`auctionSummary`: `{ id, title, breed, sex, hatchYear, currentPrice, bidCount, endsAt, status, coverPhotoUrl }`
`auctionDetail`: `auctionSummary` + `{ description, ringNumber, startingPrice, minNextBid, seller: { displayName },
photos: [{ id, url }], isOwner, isLeading }` (`isOwner`/`isLeading` tylko dla zalogowanego; `url` = signed URL 5 min)

## 5. Płatności `/api/v1/payments`

| Metoda | Ścieżka | Upr. | Żądanie | Odpowiedź |
|---|---|---|---|---|
| POST | `/stripe/webhook` | P (podpis `Stripe-Signature`, bez Origin, bez ciasteczek) | surowe ciało zdarzenia Stripe | `200` / `400` przy złym podpisie |

Obsługiwane zdarzenia: `checkout.session.completed`, `checkout.session.expired`. Inne: `200` i pominięcie.

## 6. Administrator `/api/v1/admin` (wszystkie: **A**)

| Metoda | Ścieżka | Żądanie | Odpowiedź |
|---|---|---|---|
| GET | `/users` | `?q&role&status&page` | `200 { items: [{ id, email, displayName, role, status, mfaEnabled, createdAt }] }` |
| PATCH | `/users/:id/status` | `{ status: ACTIVE\|BLOCKED, reason }` | `200` / `403` dla siebie i innego admina |
| GET | `/breeder-applications` | `?status&page` | `200 { items }` |
| POST | `/breeder-applications/:id/approve` | - | `200` |
| POST | `/breeder-applications/:id/reject` | `{ reason }` | `200` |
| GET | `/auctions` | `?status&q&page` | `200 { items }` (wszystkie statusy) |
| GET | `/auctions/:id/revisions` | - | `200 { items: [{ actor, changes, createdAt }] }` |
| POST | `/auctions/:id/block` | `{ reason }` | `200` |
| POST | `/auctions/:id/unblock` | - | `200` / `409` gdy po terminie |
| GET | `/reports` | `?status&page` | `200 { items }` |
| POST | `/reports/:id/resolve` | `{ action: DISMISS\|BLOCK_AUCTION, note }` | `200` |
| GET | `/security-events` | `?type&severity&userId&from&to&page` | `200 { items: [{ id, createdAt, type, severity, userId, ip, requestId, details }] }` |

Brak endpointu zmieniającego rolę na `ADMIN` (D13). Zmiana `BUYER → BREEDER` tylko przez zatwierdzenie wniosku.

## 7. Pozostałe

| Metoda | Ścieżka | Upr. | Odpowiedź |
|---|---|---|---|
| GET | `/api/v1/health` | P | `200 { status: "ok" }` (bez wersji, bez szczegółów infrastruktury) |
| GET | `/api/docs` | P, **tylko poza produkcją** (D20) | Swagger UI |

## 8. WebSocket `/socket.io`, przestrzeń `/auctions` (D10)

| Kierunek | Zdarzenie | Treść |
|---|---|---|
| klient → serwer | `join` | `{ auctionId: uuid }` (maks. 10 pokoi na połączenie) |
| klient → serwer | `leave` | `{ auctionId: uuid }` |
| serwer → klient | `bid.placed` | `{ auctionId, amount, bidCount, endsAt, bidderAlias, createdAt }` |
| serwer → klient | `auction.ended` | `{ auctionId, status, finalPrice }` |
| serwer → klient | `auction.blocked` | `{ auctionId }` |

Handshake: `Origin = APP_ORIGIN`, maks. rozmiar wiadomości 1 KB, brak innych zdarzeń przyjmowanych od klienta.

## 9. Przykład: złożenie oferty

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
  "auction": { "currentPrice": 15000, "bidCount": 7, "endsAt": "2026-12-23T19:01:10.120Z", "minNextBid": 16000 }
}
```

```http
HTTP/1.1 409 Conflict

{ "error": { "code": "BID_TOO_LOW", "message": "Minimum bid is 160.00 PLN", "requestId": "01JFX..." } }
```
