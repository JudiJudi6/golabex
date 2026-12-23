# Design: aukcje i katalog

Status: PROJEKT (przed E4). Decyzje: D8, D11, D14, D17, D26, D27, D28. Zagrożenia: T08, T12, T13, T20, T37, T38.

## 1. Tworzenie aukcji (`POST /api/v1/auctions`, rola `BREEDER`)

| Pole | Walidacja |
|---|---|
| `ringNumber` | `^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$`, normalizacja do wielkich liter, unikalny (409 `RING_NUMBER_TAKEN`) |
| `breed` | enum `pigeon_breed` |
| `sex` | enum `pigeon_sex` |
| `hatchYear` | int, 1990 ≤ x ≤ bieżący rok |
| `title` | 5-100 znaków, zwykły tekst |
| `description` | 0-2000 znaków, zwykły tekst |
| `startingPrice` | int grosze, 100-100 000 000 |
| `endsAt` | ISO 8601; serwer sprawdza `now() + 1 h ≤ endsAt ≤ now() + 14 dni` |

W transakcji: `pigeons` (owner = użytkownik) + `auctions` (`ACTIVE`, `current_price = starting_price`,
`bid_count = 0`) + `auction_revisions` (`changes = { created: … }`). Gołąb istniejący (ten sam numer, ten sam
właściciel, poprzednia aukcja zakończona bez sprzedaży) → ponowne wystawienie; numer innego właściciela → 409.

## 2. Edycja i anulowanie
- `PATCH /:id` tylko `title`, `description`; zapytanie warunkowe `where: { id, sellerId, bidCount: 0, status: ACTIVE }`
  (P04) + rewizja z różnicą pól.
- Zdjęcia: `design/uploads.md`.
- `POST /:id/cancel`: ten sam warunek → `CANCELLED`, broadcast `auction.ended`.
- Niezmienne po utworzeniu: numer obrączki, rasa, płeć, rok, cena wywoławcza, termin (zmiana = anulowanie
  i nowa aukcja, dopóki nie ma ofert).

## 3. Katalog (`GET /api/v1/auctions`)
- Domyślnie `status=ACTIVE`; `ENDED` = `AWAITING_PAYMENT|PAID|UNPAID|ENDED_NO_BIDS`. Nigdy `BLOCKED`/`CANCELLED`.
- `q` (1-100 znaków): `ILIKE` przez Prismę (`contains`, `mode: 'insensitive'`) na tytule i numerze obrączki.
- Filtry jako typowane pola DTO; `sort` enum → stały `orderBy`; `pageSize` ≤ 50.
- Okładka: signed URL pierwszego zdjęcia (lista generuje maks. 50 URL-i w jednym wywołaniu `createSignedUrls`).

## 4. Szczegóły (`GET /api/v1/auctions/:id`)
- `BLOCKED`/`CANCELLED` → 404, chyba że właściciel albo admin.
- `minNextBid` liczone przez serwer z reguł D8.
- `isOwner`, `isLeading` tylko przy sesji (opcjonalne uwierzytelnienie: endpoint `@Public()`, guard próbuje
  odczytać sesję, ale jej nie wymaga).
- Historia ofert z pseudonimami: `Bidder N` wg kolejności pierwszej oferty danego użytkownika w tej aukcji;
  własne oferty oznaczone `You` tylko dla zalogowanego.

## 5. Testy
V03 (IDOR edycji/anulowania), V04 (pola spoza DTO), V32 (XSS w tytule/opisie), V33 (SQLi w `q`, `sort`),
reguła 1 h-14 dni, unikalność obrączki, edycja po pierwszej ofercie → 409.
