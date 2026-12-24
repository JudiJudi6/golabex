# Design: aukcje i katalog

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 (przed E4). Decyzje: D8, D11, D14, D17, D26, D27, D28, D31.
Zagrożenia: T08, T12, T13, T20, T37, T38.

## 1. Widoczność: `canViewAuction(auction, viewer)` (ENG-19)

Jedna czysta funkcja w module `auctions`, używana przez szczegóły, `GET /:id/bids`, podpisywanie zdjęć, WS `join`,
checkout i katalog:

| Status | Kto widzi |
|---|---|
| `DRAFT` | tylko właściciel (admin przez `/admin/auctions`) |
| `BLOCKED`, `CANCELLED` | właściciel i admin |
| pozostałe | wszyscy |

Niewidoczna = 404 `NOT_FOUND` (REST) albo ack `NOT_FOUND` (WS). Test tabelaryczny funkcji pokrywa każdą parę
status × widz (gość, inny użytkownik, właściciel, admin).

## 2. Tworzenie szkicu (`POST /api/v1/auctions`, rola `BREEDER`)

| Pole | Walidacja |
|---|---|
| `ringNumber` | `^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$`, normalizacja do wielkich liter, unikalny (409 `RING_NUMBER_TAKEN`) |
| `breed` | enum `pigeon_breed` |
| `sex` | enum `pigeon_sex` |
| `hatchYear` | int, 1990 ≤ x ≤ bieżący rok |
| `title` | 5-100 znaków, zwykły tekst |
| `description` | 0-2000 znaków, zwykły tekst |
| `startingPrice` | int grosze, 200-99 999 999 (D8) |
| `durationHours` | int 1-336 (UI: presety 24 / 72 / 168 i „Custom”) |

Klient nie podaje daty końca (D31, CLAUDE.md §1.5). W transakcji: `pigeons` (owner = użytkownik) + `auctions`
(`DRAFT`, `duration_hours`, `ends_at = NULL`, `current_price = starting_price`, `bid_count = 0`) + `auction_revisions`
(`changes = { created: … }`). Gołąb istniejący (ten sam numer, ten sam właściciel, poprzednia aukcja
`ENDED_NO_BIDS`, `UNPAID` albo `CANCELLED`) → ponowne wystawienie; numer innego właściciela albo gołąb w aukcji
`DRAFT`/`ACTIVE`/`AWAITING_PAYMENT` → 409 (częściowy `UNIQUE`, `05` §3).

## 3. Publikacja (`POST /api/v1/auctions/:id/publish`)

`UPDATE auctions SET status = 'ACTIVE', ends_at = clock_timestamp() + make_interval(hours => duration_hours)
WHERE id = $1 AND seller_id = $u AND status = 'DRAFT'` + rewizja. 0 wierszy: brak/cudza → 404, inny status → 409
`AUCTION_NOT_DRAFT`. Szkic może leżeć dowolnie długo, bo czas trwania liczy się od publikacji.

## 4. Edycja i anulowanie

- `PATCH /:id` tylko `title`, `description`; zapytanie warunkowe `where: { id, sellerId, OR: [{ status: DRAFT },
  { status: ACTIVE, bidCount: 0 }] }` (P04) + rewizja z różnicą pól.
- Zdjęcia: `design/uploads.md` (te same warunki).
- `POST /:id/cancel`: ten sam warunek → `CANCELLED`; dla `ACTIVE` broadcast `auction.ended`.
- Niezmienne po utworzeniu: numer obrączki, rasa, płeć, rok, cena wywoławcza, czas trwania (zmiana = anulowanie
  szkicu i nowy szkic).

## 5. Katalog (`GET /api/v1/auctions`)

- Domyślnie `status=ACTIVE`, `sort=ENDING_SOON` (DES-11); `ENDED` = `AWAITING_PAYMENT|PAID|UNPAID|ENDED_NO_BIDS`.
  Nigdy `DRAFT`/`BLOCKED`/`CANCELLED`.
- `q` (1-100 znaków): `ILIKE` przez Prismę (`contains`, `mode: 'insensitive'`) na tytule i numerze obrączki.
- Filtry jako typowane pola DTO; `sort` enum → stały `orderBy`; `pageSize` ≤ 50.
- Okładka: signed URL pierwszego zdjęcia z cache'u (`uploads.md` §2); brak albo błąd storage → `coverPhotoUrl: null`.
- Katalog nie jest na żywo: frontend odświeża go przy powrocie focusu i co 60 s (DES-11).

## 6. Szczegóły (`GET /api/v1/auctions/:id`)

- Niewidoczna wg §1 → 404.
- `minNextBid` liczone przez serwer z reguł D8; `serverNow` = czas bazy w chwili odpowiedzi (do licznika w UI).
- `isOwner`, `isLeading`, `myAlias` tylko przy sesji (opcjonalne uwierzytelnienie: endpoint `@Public()`, guard
  próbuje odczytać sesję, ale jej nie wymaga); `myPayment` tylko dla zwycięzcy; publicznie bez stanu płatności.
- Historia ofert z pseudonimami: `Bidder N` wg kolejności pierwszej oferty danego użytkownika w tej aukcji;
  frontend pokazuje „You”, gdy `bidderAlias === myAlias`.

## 7. Testy

V03 (IDOR edycji/anulowania/publikacji), V04 (pola spoza DTO, w tym `endsAt`), V32 (XSS w tytule/opisie), V33
(SQLi w `q`, `sort`), test tabelaryczny `canViewAuction`; e2e: inny użytkownik dostaje 404 na `GET`, `GET /:id/bids`
i `POST /bids` dla `DRAFT`; `publish` przez nie-właściciela → 404; `publish` z `ACTIVE` → 409; publikacja 3 dni po
utworzeniu daje `ends_at` = czas publikacji + `durationHours`; `durationHours` 0 albo 337 → 400 z `fields`; szkic
nie pojawia się w katalogu; unikalność obrączki; edycja po pierwszej ofercie → 409; `startingPrice` 199 → 400, 200 → 201.
