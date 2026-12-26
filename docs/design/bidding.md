# Design: licytacja i aktualizacje na żywo

Status: ZROBIONE w E5 na gałęzi `feat/e5-bidding` (2026-12-25). Decyzje: D8, D9, D10, D14, D15, D19, D22, D38, D39.
Zagrożenia: T08, T09, T10, T27, T30; MUC1, MUC4, MUC9.

## 1. Stałe (`backend/src/bids/bid-rules.ts`)

```
BID_STEPS = [
  { below: 10_000,    step: 500 },
  { below: 100_000,   step: 1_000 },
  { below: 1_000_000, step: 5_000 },
]
TOP_BID_STEP = 10_000
MAX_BID_MULTIPLIER = 10
MAX_BID_AMOUNT = 99_999_999
ANTI_SNIPING_WINDOW = 2 min
ANTI_SNIPING_EXTENSION = 2 min
```
Limit czekania na blokadę (2 s, `LOCK_TIMEOUT` w `common/database.constants.ts`) jest od E6 wspólny z płatnościami: `lockingTransaction` (F48).
Progi, `MAX_BID_AMOUNT`, `bidStep` i `minNextBid` powstały w E4 w `auctions.constants.ts`; E5 przenosi je tutaj (R2), a
`auctions` importuje je stąd. Funkcje czyste: `minNextBid(auction)` (`null` po osiągnięciu limitu), `maxAllowedBid(currentPrice)`,
`extendedEnd(endsAt, now)`: testy jednostkowe na granicach progów (99 999 999 przyjęte, 100 000 000 odrzucone).
Pula połączeń, `timeout` i `maxWait` transakcji Prismy w pliku stałych `common` (ENG-15).

## 2. Złożenie oferty (`POST /api/v1/auctions/:id/bids`)

```
IpThrottler 100/min/IP → Origin → Jwt → Roles(B) → UserThrottler 10/min/użytkownik (osobny throttler, D38)
  → DTO { amount: int, 1..MAX_BID_AMOUNT }
result = $transaction:
  SET LOCAL lock_timeout = '2s'
  konto licytującego: SELECT status FROM users FOR SHARE; != ACTIVE → 401 (R4)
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
  INSERT bids (auction, bidder, amount, ip, created_at = t)   -- nie DEFAULT now() (R3)
  n = UPDATE auctions SET current_price, highest_bid_id, highest_bidder_id, bid_count + 1,
                          ends_at = extendedEnd(ends_at, t)
      WHERE id = $id AND status = 'ACTIVE' AND ends_at > clock_timestamp()
  n == 0                                     → throw rollback, return { reject: AUCTION_ENDED }
  return { bid, auction, previousLeaderId }
po transakcji:
  reject → AfterCommit: BID_REJECTED (INFO, kod; WARN od 20. w 10 min) → wyjątek HTTP z details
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

Po commicie (`AfterCommit.run`), bez wpływu na wynik oferty, zdarzenie `SUSPICIOUS_BID` (`WARN`, `details: { rule, auctionId, sellerId }`),
najwyżej raz na parę licytujący + aukcja dla każdej reguły (R8), gdy:
1. IP oferty równe IP którejkolwiek aktywnej sesji sprzedawcy z ostatnich 7 dni,
2. konto licytującego młodsze niż 24 h i co najmniej 3 oferty na aukcjach tego samego sprzedawcy,
3. ponad 50% ofert licytującego (min. 5) na aukcjach jednego sprzedawcy.
Admin widzi je w dzienniku z linkiem do aukcji. Brak automatycznej blokady (fałszywe alarmy: wspólne IP
operatora komórkowego/CGNAT), decyzja należy do moderatora. **Lokalnie** wszystkie przeglądarki mają ten sam IP bramy
Dockera, więc reguła 1 daje `SUSPICIOUS_BID` przy pierwszej ofercie każdego licytującego w aukcji; nota w README „Try it” i w runbooku obrony.

## 4. Moduł `realtime` (gateway `/auctions`, ENG-35)

- `@WebSocketGateway({ namespace: '/auctions' })`; opcje serwera ustawia `RealtimeAdapter` (dekorator nie zna
  konfiguracji, R5): `transports: ['websocket']`, `maxHttpBufferSize: 1024`, `serveClient: false`, `allowRequest`
  (Origin i limit połączeń). Serwis emisji `RealtimeService` importują `bids`, `auctions`, `auth` (blokada konta), od E6
  `payments` (zamykanie aukcji), od E7 moderacja (bez importów cyklicznych).
- IP klienta w handshake: ostatni wpis `X-Forwarded-For` (jeden zaufany hop, jak `trust proxy = 1` w Express, R6).
- Limity w pamięci procesu (ENG-24): 20 połączeń na IP, 10 pokoi na połączenie, 100 `join` na IP na minutę (magazyn throttlera, wspólny próg z REST).
- `join`/`leave`: gateway jest jawnie `@Public()` i `@SkipThrottle()` (globalne guardy obejmują WS, D10); treść sprawdza `isUUID`,
  żeby odpowiedzieć ack zamiast wyjątkiem (R5); `canViewAuction` dla anonimowego widza; ack
  `{ ok: true }` albo `{ ok: false, code: INVALID_ROOM | ROOM_LIMIT | NOT_FOUND }`. Klient przy `ROOM_LIMIT`
  działa bez aktualizacji na żywo, przy `NOT_FOUND` pobiera stan z REST i pokazuje, że aukcja jest niedostępna.
- Emisja tylko z serwisu po commicie: `bid.placed` (z `serverNow`, `minNextBid`), `auction.ended`, `auction.blocked`.
- Frontend po ponownym połączeniu pobiera stan z REST (źródło prawdy); zachowanie UI: `ui.md` §7.

## 5. Testy

V22 (każda reguła), V23 (anti-sniping na granicy 2 min), V24 (20 równoległych ofert: tylko 201/409, nigdy 500),
V42 (WS); z przeglądu: oferta B czekająca na blokadę przez `ends_at` → 409 `AUCTION_ENDED`; po odrzuconej ofercie
istnieje wiersz `BID_REJECTED`; wymuszony lock timeout → 503 z `Retry-After`; dwóch użytkowników za jednym IP ma
osobne limity; podwójne wysłanie oferty → druga `ALREADY_LEADING`; 21. połączenie z IP odrzucone; 11. pokój →
`ROOM_LIMIT`; `join` do `DRAFT`/`BLOCKED` → `NOT_FOUND`; e-mail nie jest wysyłany przy wycofanej transakcji;
`SUSPICIOUS_BID` dla wspólnego IP.

## 6. Przegląd inżynierski E5 (2026-12-25)

Zakres przyjęty bez cięć. Przegląd porównał §1-§5 z kodem E0a-E4. Wybory rekomendowane przyjęte bez pytań (preferencja
użytkownika z 2026-12-24).

### 6.1. Ustalenia

- [P1] (10/10) `backend/src/common/auth/user-throttler.guard.ts`: `@Throttle({ default })` czytają oba guardy, bo oba
  używają throttlera `default`. Limit „20/h na użytkownika” z E4 jest więc też limitem 20/h na IP, a limit ofert
  zablokowałby wszystkich za jednym NAT-em po 10 ofertach (sprzeczne z ENG-9, VE10, P44). → **R1**, D38, T1.
- [P1] (10/10) `prisma/schema.prisma` `Bid.createdAt @default(now())`: `now()` to start transakcji. Oferta, która czekała
  na blokadę, dostałaby czas wcześniejszy niż oferta, którą przebiła; historia pokazałaby złą kolejność. → **R3**, T3.
- [P1] `ValidationPipe` rzuca wyjątek HTTP, a globalny filtr nie obejmuje gatewaya, więc §4 „DTO przez ValidationPipe” nie dałoby
  kodu w ack. → **R5**, T5. (Poprawione w T5: przegląd zakładał, że globalne guardy też nie działają w WS. W Nest 12.7.6
  działają, dlatego gateway ma jawne `@Public()` i `@SkipThrottle()`, D10.)
- [P1] (9/10) handshake nie przechodzi przez Express, więc nie ma `request.ip`; adres z gniazda to zawsze Caddy, a limit
  20 połączeń na IP byłby limitem 20 na całą aplikację. → **R6**, T5.
- [P2] (9/10) `auctions.constants.ts` ma już progi i `minNextBid`, §1 kazałby je napisać drugi raz. → **R2**, T2.
- [P2] (8/10) konto zablokowane między `JwtAuthGuard` a transakcją nadal złożyłoby ofertę (ten sam wyścig co publikacja,
  P65). → **R4**, T3.
- [P2] (9/10) `prisma.service.ts` nie ustawia puli: `pg` domyślnie czeka na połączenie bez końca, a oferty czekające na
  blokadę zajmują pulę wspólną z resztą API. → **R7**, T3.
- [P2] (8/10) `SUSPICIOUS_BID` przy każdej ofercie zalałby dziennik (lokalnie zawsze), a admin przestałby go czytać. → **R8**, T6.
- [P2] (8/10) kolejność emisji po commicie nie jest gwarantowana (dwa żądania, dwa połączenia z bazą). → **R9**, T9.
- [P2] (8/10) blokada konta i anulowanie zmieniają status aukcji, ale §4 nie mówi, kto wysyła `auction.blocked` i
  `auction.ended`; pokój otwartej strony zostałby z nieaktualną ceną. → **R10**, T5.
- [P3] (7/10) `/socket.io/*` w Caddy bez limitu ciała (`state.md`). → **R11**, T5.

### 6.2. Decyzje

| ID | Decyzja | Odrzucone |
|---|---|---|
| R1 | throttler `user` tylko w `UserThrottlerGuard`; trasy używają `@Throttle({ user: … })`; `IpThrottlerGuard` widzi tylko `default` (D38) | drugi throttler w `forRoot` (oba guardy liczyłyby oba) |
| R2 | reguły licytacji w `backend/src/bids/bid-rules.ts` (D8 p.6), bez zależności od innych modułów | druga kopia progów |
| R3 | `bids.created_at` = czas odczytany po blokadzie; kolejność i pseudonimy liczone po `amount` (pod blokadą ściśle rośnie) | `DEFAULT now()`; zmiana schematu |
| R4 | `SELECT … FROM users … FOR SHARE` przed blokadą aukcji (kolejność D9), wspólna funkcja z publikacją | sprawdzenie tylko w guardzie |
| R5 | własny `RealtimeAdapter` (opcje serwera z `AppConfig`) i jawne `isUUID` w gatewayu | pipe + filtr WS tylko po to, żeby zbudować ack |
| R6 | IP = ostatni wpis `X-Forwarded-For`; port backendu nie jest publikowany, więc nagłówek dopisuje tylko Caddy | adres gniazda; pierwszy wpis (kontroluje go klient) |
| R7 | stałe puli i transakcji w `common/database.constants.ts`: 10 połączeń, 5 s na połączenie, `maxWait` 2 s, `timeout` 5 s | domyślne wartości bez limitu czekania |
| R8 | jedno zdarzenie na regułę dla pary licytujący + aukcja | zdarzenie na ofertę; brak zdarzenia przy wspólnym IP lokalnie |
| R9 | klient pomija `bid.placed` z `bidCount` nie większym niż już pokazany | kolejka emisji po stronie serwera |
| R10 | `RealtimeService.auctionBlocked` po blokadzie konta (dla każdej aukcji), `auctionEnded` po anulowaniu | dopiero w E6/E7 |
| R11 | `request_body max_size 1KB` dla `/socket.io/*`; polling i tak odrzuca `transports` | bez limitu |

Pseudonim: `Bidder N`, gdzie N to kolejność pierwszej oferty danej osoby w tej aukcji. Oferty są tylko dopisywane, więc
numer się nie zmienia. W innej aukcji ta sama osoba ma inny numer (brak łączenia między aukcjami).
`GET /account/bids` pokazuje tytuł i status aukcji, w której użytkownik licytował, także gdy została później zablokowana:
to jego własna historia; szczegóły takiej aukcji nadal dają 404.

## 7. Zadania

- [x] **T1 (P1)** throttler `user` (R1): najpierw test pokazujący wspólny limit, potem poprawka uploadu z E4.
  Pliki: `common/auth/user-throttler.guard.ts`, `auctions.controller.ts`, `test/photos.e2e-spec.ts`. Test: VE10.
- [x] **T2 (P1)** `bids/bid-rules.ts` (R2): przeniesienie progów, `maxAllowedBid`, `extendedEnd`. Testy: V22, V23, VE05 (unit).
- [x] **T3 (P1)** `POST /auctions/:id/bids` (R3, R4, R7): transakcja, mapowanie błędów blokad, `BID_REJECTED`.
  Testy: V22, V23, V24, VE01, VE10, VE22, VE05 (e2e).
- [x] **T4 (P1)** historia: `GET /auctions/:id/bids`, `GET /account/bids`, `myAlias`. Testy: VE13, V03.
- [x] **T5 (P1)** moduł `realtime` (R5, R6, R10, R11) i zależności w `10`. Testy: V42, VX10, VE13.
- [x] **T6 (P2)** e-mail `outbid` i `SUSPICIOUS_BID` (R8). Testy: VE14, VX21.
- [x] **T7 (P2)** `seed-dev --ending-in <min>`. Testy: VX22.
- [x] **T8 (P1)** `/plan-design-review` ekranu licytacji (§12).
- [x] **T9 (P1)** frontend: formularz, historia, WS (R9), `/account/bids`.
- [x] **T10 (P1)** `/qa` w dwóch przeglądarkach, `/review`, `/cso`, `/design-review`, dokumentacja.

Kolejność sekwencyjna: T3-T6 dotykają tego samego modułu `bids`, więc bez równoległych gałęzi.

## 8. Przepływ i pokrycie testami

```
POST /auctions/:id/bids                                     TESTY
 ├─ 401 bez sesji / 403 admin / 400 kwota                   e2e V22, VX16, V04
 ├─ 429 11. oferta w minucie; drugi użytkownik z IP dalej   e2e VE10
 └─ $transaction
     ├─ konto != ACTIVE ───────────────► 401                e2e VE32 (blokada w trakcie)
     ├─ brak / DRAFT / BLOCKED / CANCELLED ► 404            e2e VE13
     ├─ po zakończeniu ────────────────► AUCTION_NOT_ACTIVE e2e V22
     ├─ czas po blokadzie ─────────────► AUCTION_ENDED      e2e VE01
     ├─ własna / lider / za nisko / za wysoko ► 409         e2e V22 + unit na progach
     ├─ lock_timeout ──────────────────► 503 Retry-After    e2e VX20
     └─ przyjęta ► 201, ends_at przedłużone                 e2e V23, V24, VE22
          └─ AfterCommit
              ├─ bid.placed do pokoju                       e2e V42
              ├─ outbid do poprzedniego lidera              e2e VE14
              └─ SUSPICIOUS_BID raz na regułę               e2e VX21
WS /auctions
 ├─ zły Origin, polling, 21. połączenie ► odrzucone         e2e V42, VX10
 ├─ join: nie-UUID / 11. pokój / 101. join z IP            e2e V42, VX10
 └─ join DRAFT / BLOCKED ► NOT_FOUND                        e2e VE13
```

## 9. Tryby awarii

| Ścieżka | Awaria | Obsługa | Test | Użytkownik widzi |
|---|---|---|---|---|
| oferta | blokada aukcji > 2 s | 503 + `Retry-After`, nic nie zapisane | VX20 | „The service is busy” |
| oferta | zerwane połączenie po commicie | klient czyta aukcję; `isLeading` = sukces | testy `frontend/lib`; na żywo niesprawdzone | stan prowadzenia |
| dziennik | zapis `BID_REJECTED` nie działa | `AfterCommit` loguje, odpowiedź bez zmian | VE14 | właściwy kod 409 |
| WS | utrata połączenia | „Reconnecting…”, po powrocie REST | `/qa` (`12` §3.6) | oznaczona nieaktualna cena |
| WS | `bid.placed` w złej kolejności | pominięcie po `bidCount` | testy `frontend/lib` | cena nie cofa się |
| e-mail | Mailpit/Resend nie działa | `EMAIL_FAILED`, oferta zostaje | VE14 | oferta przyjęta |

Luk krytycznych (bez testu, bez obsługi i po cichu): 0.

## 10. Co już istnieje i co używamy

`bidStep`, `minNextBid` (przeniesione), `canViewAuction`, `lockActiveAccount` (dawne `lockActiveSeller`, `common/auth/lock-active-account.ts`), `AfterCommit`, `MailService` z
limitami, `UserThrottlerGuard` (poprawiony), `pageWindow`/`toPage`, `IdParamDto`, kody błędów ofert w `error-codes.ts`,
licznik czasu i `useNow` na froncie.

## 11. Poza zakresem E5

- zamykanie aukcji i `auction.ended` po czasie: E6 (do tego czasu strona sama pokazuje „Ended”),
- blokada pojedynczej aukcji i zgłoszenia: E7, zrobione (używa `RealtimeService.auctionBlocked`, `admin.md` §12),
- przegląd `SUSPICIOUS_BID` w panelu admina: E7, zrobione (`/admin/events`),
- wspólny magazyn liczników dla wielu instancji: dług w `13`.

## 12. Przegląd projektu ekranu licytacji (`/plan-design-review`, 2026-12-25)

Zakres: `ui.md` §7 i §10, T9. Tryb: aplikacja (zadanie do wykonania). Makiet nie ma (brak klucza OpenAI dla generatora),
przegląd tekstowy. Rekomendowane opcje przyjęte bez pytań (preferencja użytkownika z 2026-12-24).

### 12.1. Decyzje

| ID | Problem | Decyzja | Odrzucone |
|---|---|---|---|
| DB1 | pole kwoty miało samo przechodzić na nowe minimum po `BID_TOO_LOW`: drugie kliknięcie wysłałoby wyższą, wiążącą ofertę, której nikt nie wybrał | **kwota w polu zmienia się tylko po działaniu użytkownika**; pod polem „Minimum is now X” i przycisk „Use X” | automatyczna podmiana wartości |
| DB2 | „+1 step”, „+2 steps” wymagają progów z `bid-rules.ts` w przeglądarce (druga kopia reguł) i nie mówią, ile to złotych | usunięte; pole startuje z `minNextBid`, podpowiedź „Minimum bid X” | kopia progów na froncie |
| DB3 | `bid.placed` po utracie prowadzenia przenosił focus na formularz, także w trakcie czytania albo pisania gdzie indziej | bez przenoszenia focusu; komunikat `role="alert"` w bloku oferty | focus na polu |
| DB4 | „toast” nie istnieje w kodzie, a znikający komunikat o wiążącej ofercie łatwo przegapić | trwały komunikat w bloku oferty: „You're the highest bidder.” | nowy komponent toast |
| DB5 | na mobile dolny pasek z „Bid” „otwiera formularz”: dwa formularze albo szuflada | jeden formularz w panelu ceny; pasek (cena, licznik, „Bid”) przewija do niego i ustawia focus; ukryty, gdy formularz widać (QA: sam początek panelu na ekranie nie wystarcza) | szuflada z drugim formularzem |
| DB6 | panel przyklejony z historią 10 ofert jest wyższy niż ekran 720 px, a jego dół byłby nieosiągalny | w panelu 5 ostatnich ofert, „Show all N bids” otwiera dialog ze stronicowaniem; panel `max-h` ekranu z przewijaniem | historia pod opisem, daleko od ceny |
| DB7 | „Price may be outdated” mignęłoby przy każdym wejściu, zanim połączenie powstanie | stan „łączenie” jest cichy; ostrzeżenie po utracie połączenia albo po 5 s bez pierwszego | ostrzeżenie od razu |
| DB8 | utrata połączenia nie mówiła, czy wolno licytować | formularz zostaje włączony: cenę i czas rozstrzyga serwer | blokada formularza |
| DB9 | brak stanów: `SERVICE_BUSY`, limit kwoty (`minNextBid: null`), odmowa `join`, sprawdzanie po błędzie sieci | dopisane w 12.3 | - |
| DB10 | lokalne zero: `ui.md` mówi „Auction is closing…”, dzisiejszy kod od razu „Ended”; do E6 nikt nie wysyła `auction.ended` | 30 s „Auction is closing…”, potem pobranie REST i „Ended”; spóźnione `bid.placed` z nowym `endsAt` wraca do „Live” | od razu „Ended” |
| DB11 | `/account/bids` bez układu | tabela jak „My auctions”: Auction, Your bid, Placed, Result; bez zakładki w Account (tabela nie mieści się w 640 px), link „My bids” w nagłówku | karty; zakładka |
| DB12 | region `aria-live` przy każdej ofercie i sam alert o przebiciu mówiłyby to samo dwa razy | jeden region `polite` na oferty, progi i przedłużenie; przebicie tylko jako `alert` | dwa komunikaty |

### 12.2. Układ

```
desktop (od lg)                                          mobile (375 px)
┌ galeria ────────────────┐ ┌ Live   Reconnecting… ───┐  ┌ galeria ──────────────┐
│                         │ │ Current price           │  │ tytuł                 │
│                         │ │ 450.00 PLN      (32 px) │  ├ panel ceny ───────────┤
├ tytuł (h1) ─────────────┤ │ Ends in 01:12   (danger)│  │ jak na desktopie      │
│ Ring, Breed, Sex, …     │ │ 7 bids                  │  ├ dane, opis ───────────┤
│ Description             │ ├ blok oferty ────────────┤  │                       │
│                         │ │ Your bid (PLN) [460.00] │  ├ pasek przyklejony ────┤
│                         │ │ Minimum bid 460.00 PLN  │  │ 450.00 PLN   [ Bid ]  │
│                         │ │ [ Place bid ]           │  │ Ends in 01:12         │
│                         │ │ Bids are binding. …     │  └───────────────────────┘
│                         │ ├ Bid history (h2) ───────┤   pasek tylko, gdy formu-
│                         │ │ You       450.00  12:01 │   larza nie widać i widz
│                         │ │ Bidder 2  440.00  12:00 │   może licytować
└─────────────────────────┘ │ Show all 7 bids         │
                            └─────────────────────────┘
```
Kolejność uwagi: cena, czas, „mogę zalicytować / prowadzę / przebito mnie”. Historia jest czwarta.

### 12.3. Stany

| Element | Ładowanie | Pusto | Błąd | Sukces |
|---|---|---|---|---|
| formularz | „Placing bid…”, pole i przycisk zablokowane | - | 12.4 | „You're the highest bidder.”, formularz znika |
| historia | 3 wiersze szkieletu | „No bids yet.”; gdy widz może licytować: „No bids yet. Be the first.” | „Couldn't load the bid history.” + „Try again” | 5 wierszy, nowy z błyskiem `accent` (600 ms) |
| połączenie | cicho | - | „Reconnecting… Price may be outdated.”, cena `muted` | odznaka „Live” |
| `join` odrzucony | - | - | `NOT_FOUND` → pobranie REST (404 daje nakładkę); inne: „Live updates are off. Refresh the page to see new bids.” | - |
| `/account/bids` | szkielet tabeli | „You haven't bid yet” + „Browse auctions” | `ListFailure` | tabela, licznik „12 bids” |

### 12.4. Odpowiedzi serwera na ofertę

| Odpowiedź | Co widać |
|---|---|
| zła kwota w polu (przed wysłaniem) | „Enter an amount like 105.00.” |
| kwota > 2× minimum | dialog „Bid X?”, „Current price is Y. Bids are binding.”, przyciski „Place bid”, „Cancel” |
| `BID_TOO_LOW` | „Someone bid first. Minimum is now X.” + „Use X”; kwota bez zmian |
| `BID_TOO_HIGH` | „The highest bid allowed now is X.” |
| `ALREADY_LEADING` | stan prowadzenia |
| `AUCTION_ENDED`, `AUCTION_NOT_ACTIVE`, `OWN_AUCTION`, 404 | pobranie REST; ekran przechodzi w stan z serwera |
| 429 | „Too many bids. Wait about N s and try again.” |
| 503 `SERVICE_BUSY` | „The service is busy. Your bid was not placed. Try again in a few seconds.” |
| 401 po nieudanym odświeżeniu | `/login?next=/auctions/<id>`, oferta przepada |
| sieć, 500 | „Checking your bid…”, pobranie REST: `isLeading` → sukces; inaczej „We couldn't confirm your bid. Check the bid history before trying again.” |
| `minNextBid: null` | „This auction reached the maximum price. No more bids are possible.”, bez formularza |

### 12.5. Podróż

| Krok | Użytkownik robi | Czuje | Co to wspiera |
|---|---|---|---|
| 1 | wchodzi na stronę | „ile i do kiedy?” | cena 32 px, licznik, liczba ofert |
| 2 | wpisuje kwotę | „czy to na pewno?” | minimum pod polem, „Bids are binding”, dialog przy dużej kwocie |
| 3 | prowadzi | ulga | trwałe „You're the highest bidder.” |
| 4 | ktoś przebija | pośpiech | alert z nowym minimum, kwota w jego rękach (DB1) |
| 5 | ostatnie 2 min | napięcie, „czy zdążę?” | licznik `danger`, nota o przedłużeniu |
| 6 | zero na zegarze | niepewność | „Auction is closing…” zamiast fałszywego „Ended” |

### 12.6. Oceny (przed → po)

Hierarchia 6 → 9, stany 6 → 9, podróż 6 → 9, sztampowość 9 → 9 (bez naruszeń, jeden ruch autorski), zgodność z `ui.md`
7 → 9 (toast usunięty), responsywność i dostępność 5 → 9. **Razem 5 → 9.** Nowe komponenty: `BidPanel`, `BidHistory`,
`BidBar`; reszta z `ui.tsx` (`Dialog`, `Notice`, `TextField`, `Pagination`, `TableScroll`).
Poza zakresem: blok „Pay now” i „Won” (E6), „Report”/„Block” (E7).

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | - | - |
| Outside Review | codex (`/plan-eng-review` outside voice) | Independent 2nd opinion | 1 | unavailable | Codex niezainstalowany; natywny fallback nieuruchomiony |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | issues_open (E5 PLAN) | 11 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | clean (E5 PLAN) | score: 5/10 → 9/10, 12 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | - | - |

- **OUTSIDE COVERAGE:** codex, plan-review, unavailable (CLI niezainstalowany, agenty tylko na prośbę użytkownika), brak ustaleń.
- **VERDICT:** ENG REVIEW E5 ukończony: 11 ustaleń → R1-R11 (auto-decyzje), D38, zadania T1-T10. DESIGN REVIEW ukończony: DB1-DB12 (auto-decyzje), ekran gotowy do T9.

NO UNRESOLVED DECISIONS
