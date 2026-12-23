# Design: licytacja i aktualizacje na żywo

Status: PROJEKT (przed E5). Decyzje: D8, D9, D10, D15, D22. Zagrożenia: T08, T09, T10, T27, T30; MUC1, MUC4, MUC9.

## 1. Stałe (`backend/src/bids/bid-rules.ts`)

```
BID_STEPS = [
  { below: 10_000,    step: 500 },
  { below: 100_000,   step: 1_000 },
  { below: 1_000_000, step: 5_000 },
  { below: Infinity,  step: 10_000 },
]
MAX_BID_MULTIPLIER = 10
MAX_BID_AMOUNT = 100_000_000
ANTI_SNIPING_WINDOW = 2 min
ANTI_SNIPING_EXTENSION = 2 min
```
Funkcje czyste: `minNextBid(currentPrice, bidCount, startingPrice)`, `maxAllowedBid(currentPrice)`,
`extendedEnd(endsAt, now)`: testy jednostkowe na granicach progów.

## 2. Złożenie oferty (`POST /api/v1/auctions/:id/bids`)

```
throttle 10/min/user → guards (B) → DTO { amount: int, 1..MAX_BID_AMOUNT }
$transaction:
  row = SELECT id, seller_id, status, current_price, starting_price, bid_count, ends_at,
               highest_bid_id, now() AS db_now
        FROM auctions WHERE id = $id FOR UPDATE
  row missing                         → 404
  row.status != ACTIVE                → 409 AUCTION_NOT_ACTIVE
  row.db_now >= row.ends_at           → 409 AUCTION_ENDED
  row.seller_id == user.id            → 403 OWN_AUCTION
  highest bidder == user.id           → 409 ALREADY_LEADING
  amount < minNextBid                 → 409 BID_TOO_LOW (+ minNextBid w odpowiedzi)
  amount > maxAllowedBid              → 409 BID_TOO_HIGH
  INSERT bids (auction, bidder, amount, ip)
  UPDATE auctions SET current_price, highest_bid_id, bid_count + 1,
                      ends_at = extendedEnd(ends_at, db_now)
commit
po commicie: broadcast bid.placed; e-mail outbid do poprzedniego lidera; ocena podejrzanej oferty
```
Odrzucenia z powodu reguł → zdarzenie `BID_REJECTED` (`INFO`, kod powodu); powtarzające się od jednego
użytkownika (≥ 20 w 10 min) → `WARN`.

## 3. Wykrywanie podejrzanych ofert (shill bidding, opis projektu)
Po commicie, bez wpływu na wynik oferty, zdarzenie `SUSPICIOUS_BID` (`WARN`) gdy:
1. IP oferty równe IP którejkolwiek aktywnej sesji sprzedawcy z ostatnich 7 dni,
2. konto licytującego młodsze niż 24 h i co najmniej 3 oferty na aukcjach tego samego sprzedawcy,
3. ponad 50% ofert licytującego (min. 5) na aukcjach jednego sprzedawcy.
Admin widzi je w dzienniku z linkiem do aukcji. Brak automatycznej blokady (fałszywe alarmy: wspólne IP
operatora komórkowego/CGNAT), decyzja należy do moderatora.

## 4. Gateway WebSocket (`/auctions`)
- `@WebSocketGateway({ namespace: '/auctions', cors: false, maxHttpBufferSize: 1024, allowRequest: origin check })`.
- `join`/`leave`: DTO z `@IsUUID()` przez `ValidationPipe`; aukcja musi istnieć i nie być `BLOCKED`/`CANCELLED`;
  maks. 10 pokoi.
- Emisja tylko z serwisu po commicie: `server.to(auctionId).emit('bid.placed', payload)`.
- Frontend po `bid.placed` aktualizuje cenę i czas; po ponownym połączeniu pobiera stan z REST (źródło prawdy).

## 5. Testy
V22 (każda reguła), V23 (anti-sniping na granicy 2 min), V24 (20 równoległych ofert), V42 (WS), test, że e-mail
nie jest wysyłany przy wycofanej transakcji, test `SUSPICIOUS_BID` dla wspólnego IP.
