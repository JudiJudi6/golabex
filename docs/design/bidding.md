# Design: licytacja i aktualizacje na żywo

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 (przed E5). Decyzje: D8, D9, D10, D15, D19, D22.
Zagrożenia: T08, T09, T10, T27, T30; MUC1, MUC4, MUC9.

## 1. Stałe (`backend/src/bids/bid-rules.ts`)

```
BID_STEPS = [
  { below: 10_000,    step: 500 },
  { below: 100_000,   step: 1_000 },
  { below: 1_000_000, step: 5_000 },
  { below: Infinity,  step: 10_000 },
]
MAX_BID_MULTIPLIER = 10
MAX_BID_AMOUNT = 99_999_999
ANTI_SNIPING_WINDOW = 2 min
ANTI_SNIPING_EXTENSION = 2 min
BID_LOCK_TIMEOUT = '2s'
```
Funkcje czyste: `minNextBid(currentPrice, bidCount, startingPrice)`, `maxAllowedBid(currentPrice)`,
`extendedEnd(endsAt, now)`: testy jednostkowe na granicach progów (99 999 999 przyjęte, 100 000 000 odrzucone).
Pula połączeń, `timeout` i `maxWait` transakcji Prismy w pliku stałych `common` (ENG-15).

## 2. Złożenie oferty (`POST /api/v1/auctions/:id/bids`)

```
IpThrottler → Origin → Jwt → Roles(B) → UserThrottler 10/min → DTO { amount: int, 1..MAX_BID_AMOUNT }
result = $transaction:
  SET LOCAL lock_timeout = '2s'
  row = SELECT id, seller_id, status, current_price, starting_price, bid_count, ends_at,
               highest_bidder_id
        FROM auctions WHERE id = $id FOR UPDATE
  t   = SELECT clock_timestamp()                       -- dopiero po blokadzie (ENG-1)
  row missing albo !canViewAuction           → return { reject: NOT_FOUND }
  row.status != ACTIVE                       → return { reject: AUCTION_NOT_ACTIVE }
  t >= row.ends_at                           → return { reject: AUCTION_ENDED }
  row.seller_id == user.id                   → return { reject: OWN_AUCTION }        -- 409 (ENG-38)
  row.highest_bidder_id == user.id           → return { reject: ALREADY_LEADING }
  amount < minNextBid                        → return { reject: BID_TOO_LOW, minNextBid }
  amount > maxAllowedBid                     → return { reject: BID_TOO_HIGH, maxBid }
  INSERT bids (auction, bidder, amount, ip)
  n = UPDATE auctions SET current_price, highest_bid_id, highest_bidder_id, bid_count + 1,
                          ends_at = extendedEnd(ends_at, t)
      WHERE id = $id AND status = 'ACTIVE' AND ends_at > clock_timestamp()
  n == 0                                     → throw rollback, return { reject: AUCTION_ENDED }
  return { bid, auction, previousLeaderId }
po transakcji:
  reject → osobny zapis BID_REJECTED (INFO, kod) → wyjątek HTTP z details
  sukces → runAfterCommit: broadcast bid.placed; e-mail outbid do poprzedniego lidera; ocena SUSPICIOUS_BID
  P2028 / 55P03 → 503 SERVICE_BUSY + Retry-After; 40P01 → jedno ponowienie, potem 503
```
Callback transakcji nie rzuca wyjątku HTTP dla reguł (wyjątek wycofałby wszystko, a zdarzenie musi zostać, ENG-4).
Powtarzające się odrzucenia od jednego użytkownika (≥ 20 w 10 min) → `WARN`. Odpowiedź 201 zawiera `myAlias`
i `serverNow` (DES-3, DES-6).

**Ponowienie po błędzie sieci** (DX-10): bez klucza idempotencji. Po 500, timeoucie albo zerwanym połączeniu klient
najpierw pobiera `GET /auctions/:id`; przy `isLeading` pokazuje sukces. Ponowienie zakończone `ALREADY_LEADING` to
też sukces. Duplikat jest nieszkodliwy, bo nie da się przebić samego siebie.

**Granice** (ENG-32): po osiągnięciu `MAX_BID_AMOUNT` dalsza oferta jest niemożliwa (`BID_TOO_HIGH`), a aukcja kończy
się w ostatnim przedłużeniu. Łącznego sufitu przedłużeń nie ma (dług w `13`).

## 3. Wykrywanie podejrzanych ofert (shill bidding, opis projektu)

Po commicie (`runAfterCommit`), bez wpływu na wynik oferty, zdarzenie `SUSPICIOUS_BID` (`WARN`) gdy:
1. IP oferty równe IP którejkolwiek aktywnej sesji sprzedawcy z ostatnich 7 dni,
2. konto licytującego młodsze niż 24 h i co najmniej 3 oferty na aukcjach tego samego sprzedawcy,
3. ponad 50% ofert licytującego (min. 5) na aukcjach jednego sprzedawcy.
Admin widzi je w dzienniku z linkiem do aukcji. Brak automatycznej blokady (fałszywe alarmy: wspólne IP
operatora komórkowego/CGNAT), decyzja należy do moderatora. **Lokalnie** wszystkie przeglądarki mają ten sam IP bramy
Dockera, więc reguła 1 daje `SUSPICIOUS_BID` przy każdej ofercie; nota w README „Try it” i w runbooku obrony.

## 4. Moduł `realtime` (gateway `/auctions`, ENG-35)

- `@WebSocketGateway({ namespace: '/auctions', cors: false, transports: ['websocket'], maxHttpBufferSize: 1024,
  allowRequest: sprawdzenie Origin })`; serwis emisji `RealtimeService` importowany przez `bids`, `auctions`, `admin`,
  `scheduler` (bez importów cyklicznych).
- Limity w pamięci procesu (ENG-24): 20 połączeń na IP, 10 pokoi na połączenie, 30 `join` na połączenie na minutę.
- `join`/`leave`: DTO z `@IsUUID()` przez `ValidationPipe`; `canViewAuction` dla anonimowego widza; ack
  `{ ok: true }` albo `{ ok: false, code: INVALID_ROOM | ROOM_LIMIT | NOT_FOUND }`. Klient przy `ROOM_LIMIT` opuszcza
  najstarszy pokój, przy `NOT_FOUND` pokazuje nakładkę niedostępności.
- Emisja tylko z serwisu po commicie: `bid.placed` (z `serverNow`, `minNextBid`), `auction.ended`, `auction.blocked`.
- Frontend po ponownym połączeniu pobiera stan z REST (źródło prawdy); zachowanie UI: `ui.md` §7.

## 5. Testy

V22 (każda reguła), V23 (anti-sniping na granicy 2 min), V24 (20 równoległych ofert: tylko 201/409, nigdy 500),
V42 (WS); z przeglądu: oferta B czekająca na blokadę przez `ends_at` → 409 `AUCTION_ENDED`; po odrzuconej ofercie
istnieje wiersz `BID_REJECTED`; wymuszony lock timeout → 503 z `Retry-After`; dwóch użytkowników za jednym IP ma
osobne limity; podwójne wysłanie oferty → druga `ALREADY_LEADING`; 21. połączenie z IP odrzucone; 11. pokój →
`ROOM_LIMIT`; `join` do `DRAFT`/`BLOCKED` → `NOT_FOUND`; e-mail nie jest wysyłany przy wycofanej transakcji;
`SUSPICIOUS_BID` dla wspólnego IP.
