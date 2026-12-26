# Design: zakończenie aukcji i płatności Stripe

Status: ZROBIONE w E6 na gałęzi `feat/e6-payments` (2026-12-25), razem z próbą na koncie testowym Stripe (`12` §3.7). Przeglądy: /autoplan 2026-12-23, inżynierski (§8) i projektu ekranów (§14) 2026-12-25. Decyzje: D12, D19, D22,
D28, D29, D39, D40.
Zagrożenia: T05, T16, T29, T36; MUC5.

## 1. Harmonogram (`backend/src/scheduler`)

| Zadanie | Co | Częstotliwość |
|---|---|---|
| `closeExpiredAuctions` | kandydaci: `SELECT id … WHERE status = 'ACTIVE' AND ends_at <= clock_timestamp() ORDER BY ends_at LIMIT 100`; każda aukcja w osobnej transakcji z `SELECT … FOR UPDATE SKIP LOCKED` i tym samym warunkiem → `AWAITING_PAYMENT`, `winner_id`, `payments(PENDING, amount = current_price, due_at = + 72 h)` albo `ENDED_NO_BIDS`; po commicie e-maile i broadcast `auction.ended` ze statusem publicznym (D39) | 15 s |
| `expireUnpaidPayments` | `PENDING` po `due_at` **albo** kupującego `BLOCKED` → najpierw `checkout.sessions.expire` dla otwartych sesji; sesja `complete` → płatność zostaje `PENDING` (kończy ją webhook); brak odpowiedzi Stripe → bez zmian do następnego przebiegu; inaczej `EXPIRED`, aukcja `UNPAID`, zdarzenie `PAYMENT_EXPIRED` (`WARN`) | 5 min |

- Następny przebieg planowany jest po końcu poprzedniego, więc przebiegi się nie nakładają (D40).
- Oferta przedłużająca zatwierdzona między wyborem kandydatów a zamknięciem → aukcja zostaje `ACTIVE`.
- Błąd jednej aukcji nie zatrzymuje pozostałych; błąd trafia do logu z `auctionId` (bez zdarzenia w dzienniku: przy trwałej awarii
  powtarzałoby się co 15 s).
- Kolejność blokad w każdej transakcji: użytkownik (tylko gdy potrzebny) → aukcja → płatność → sesje płatności (ENG-15).
- Aukcja `BLOCKED` po `ends_at` zostaje `BLOCKED`. Aukcja, w której prowadzi zablokowany użytkownik, kończy się
  normalnie, a jej płatność wygasa w najbliższym przebiegu (D29 p.2, zmiana z E6). Zablokowani nie dostają e-maili.

## 2. Checkout (`POST /api/v1/auctions/:id/checkout`)

```
transakcja 1 (lock: użytkownik FOR SHARE → aukcja → płatność):
  payment = płatność aukcji, buyer_id = user.id, canViewAuction                      inaczej 404
  status PENDING, aukcja AWAITING_PAYMENT                                            inaczej 409 PAYMENT_NOT_PENDING
  open = payment_checkout_sessions WHERE payment_id AND status = OPEN
  open z adresem i > 1 min do końca          → return { url: open.url }              (CEO-12)
  open bez stripe_session_id i ≥ 31 min      → attempt = open                        (ponowienie po awarii)
  due_at - clock_timestamp() < 35 min                                                → 409 PAYMENT_WINDOW_CLOSING
  open z adresem i ≤ 1 min do końca          → poza transakcją sessions.expire (D46):
      expired → próba EXPIRED i transakcja 1 od nowa; complete → 409 PAYMENT_PROCESSING; brak odpowiedzi → 503
  open bez stripe_session_id i < 31 min      → EXPIRED                               (adresu nikt nie dostał)
  attempt = INSERT (payment_id, attempt = n + 1, expires_at = clock_timestamp() + 35 min, OPEN)
poza transakcją:
  session = stripe.checkout.sessions.create({
    mode: 'payment', allowed_payment_method_types: ['card'],
    line_items: [{ quantity: 1, price_data: { currency: 'pln', unit_amount: payment.amount,
                   product_data: { name: 'GolabEx auction: <ring number>' } } }],
    client_reference_id: payment.id, metadata: { paymentId, auctionId, attemptId },
    success_url: APP_ORIGIN + '/account/won?paid=' + id,
    cancel_url: APP_ORIGIN + '/auctions/' + id + '?checkout=cancelled',
    expires_at: attempt.expires_at }, { idempotencyKey: 'checkout-' + attempt.id })
  timeout / 5xx → 503 PAYMENT_PROVIDER_UNAVAILABLE (próba zostaje; ponowienie wyśle identyczne żądanie)
zapis: UPDATE payment_checkout_sessions SET stripe_session_id, url
       WHERE id = attempt.id AND stripe_session_id IS NULL AND status = 'OPEN'
  0 wierszy, ta sama sesja już zapisana (równoległe żądanie) → jej adres
  0 wierszy, próba EXPIRED (płatność wygasła w trakcie)      → sessions.expire, 409 PAYMENT_NOT_PENDING
odpowiedź { url }
```
- Wywołanie Stripe nigdy nie odbywa się pod blokadą wiersza (sieć poza transakcją).
- Klucz idempotencji pochodzi z zapisanej próby, nie z licznika w pamięci, więc ponowienie po awarii transportu ma
  identyczny klucz i parametry, a Stripe zwraca tę samą sesję (DX-10, ENG-8).
- Nowa próba powstaje dopiero, gdy zamknięcie poprzedniej potwierdził Stripe (D46, P75).
- Frontend: `new URL(url).host === 'checkout.stripe.com'` → `window.location.assign(url)`; inaczej ogólny błąd
  z `requestId`.

Kolumna `url` w `payment_checkout_sessions` (tekst, wewnętrzna) jest potrzebna do zwrotu istniejącej sesji bez
dodatkowego wywołania Stripe.

## 3. Webhook (`POST /api/v1/payments/stripe/webhook`)

```
@Public, @SkipOriginCheck (jedyna taka trasa), rawBody; middleware 415 zostaje (Stripe wysyła application/json)
event = stripe.webhooks.constructEvent(req.rawBody, header 'stripe-signature', STRIPE_WEBHOOK_SECRET)
  błąd → 400 WEBHOOK_SIGNATURE_INVALID (zdarzenie HIGH, agregowane per IP/min); log zawiera wskazówkę
         „STRIPE_WEBHOOK_SECRET does not match the forwarding stripe listen; run pnpm stripe:secret and restart
         backend”, bez nagłówka i sekretu (DX-3)
checkout.session.completed:
  $transaction (lock: aukcja → płatność → sesje):
    INSERT stripe_events(id, type) ON CONFLICT DO NOTHING → 0 wierszy: return 200 (duplikat)
    cs = payment_checkout_sessions WHERE stripe_session_id = session.id
    payment = payments WHERE id = cs.payment_id = session.metadata.paymentId
    session.payment_status != 'paid'          → WARN PAYMENT_NOT_PAID, commit, 200          (ENG-7)
    amount_total != payment.amount albo currency != 'pln' albo brak cs
                                              → PAYMENT_MISMATCH (HIGH, paymentId, auctionId), commit, 200
    payment EXPIRED albo aukcja BLOCKED       → PAID_AFTER_EXPIRY (HIGH, paymentId, auctionId), commit, 200
    payment PAID (zapłata drugą sesją)        → PAYMENT_MISMATCH (HIGH, reason already_paid), commit, 200
    payment PENDING (dowolna sesja tej płatności) → payment PAID (paid_at, stripe_payment_intent),
                                                   auction PAID, cs COMPLETE
  po commicie: e-mail do kupującego i sprzedawcy
checkout.session.expired: UPDATE tylko tego wiersza payment_checkout_sessions → EXPIRED (inne sesje nietknięte)
inne typy: 200
```
Odpowiedź 200 przy niezgodności danych (podpis był poprawny): ponawianie przez Stripe niczego nie naprawi,
a zdarzenie `HIGH` trafia do admina. Zwrot przy `PAID_AFTER_EXPIRY` wykonuje się ręcznie w panelu Stripe (`13`).

## 4. Blokady i wygaszanie z udziałem Stripe

- Wspólna funkcja `PaymentExpiryService.expire(paymentId)`: poza transakcją `sessions.expire` dla otwartych sesji, potem
  transakcja (aukcja → płatność → sesje) z ponownym sprawdzeniem warunku. `sessions.expire` działa tylko na sesji `open`;
  przy błędzie odczytujemy jej stan: `complete` → płatność zostaje `PENDING`, `expired` → dalej, brak odpowiedzi → bez zmian.
  Sesja, która pojawiła się między wywołaniem a transakcją, odkłada wygaszenie do następnego przebiegu.
- Admin blokuje użytkownika: konto blokujemy od razu, a `expire` rusza po commicie; gdy zawiedzie, nadrabia harmonogram
  (D29 p.2). Blokada aukcji `AWAITING_PAYMENT` używa tej samej funkcji (E7, D42).
- Równoległe: blokada + webhook + wygaszanie kończą się spójnym stanem i bez 500 (test e2e).

## 5. Lokalnie

Profil `stripe` w compose: kontener `stripe/stripe-cli` z `listen --events checkout.session.completed,checkout.session.expired
--forward-to http://caddy:8080/api/v1/payments/stripe/webhook` (bez listy zdarzeń CLI kończy się błędem).
Sekret webhooka pobiera jednorazowo `pnpm stripe:secret` (`stripe listen --api-key "$STRIPE_SECRET_KEY" --print-secret`)
i wpisuje się go do `.env` przed `docker compose up` (`state.md` → Czeka na użytkownika). Sekret z
`--print-secret` i z kontenera forwardującego jest ten sam (sprawdzone 2026-12-25, ENG-42). Wystarcza ograniczony klucz
`rk_test_`: tworzenie i wygaszanie sesji oraz Stripe CLI z nim działają. Strona Stripe pokazuje obok formularza karty przyciski
portfeli (Apple Pay, Link). Karta testowa `4242 4242 4242 4242`.
Kontener działa jako użytkownik 65534 (`nobody`), tylko do odczytu, z limitem 128 MB; konfigurację CLI trzyma w `tmpfs` (`HOME=/tmp`).

## 6. Interfejs

Baner płatności, blok „Pay now”, powroty z `success_url`/`cancel_url`, stany `EXPIRED` i „Still processing”: `ui.md`
§8 (DES-7, DX-10); decyzje DP1-DP13 w §14. Przekazanie gołębia po płatności jest poza zakresem (DES-8).

## 7. Testy

V25-V28; checkout cudzej aukcji → 404; checkout 34 min przed `due_at` → 409 `PAYMENT_WINDOW_CLOSING`; dwa równoległe
checkouty → ten sam URL; timeout mocka Stripe → 503, ponowienie z identycznym kluczem i parametrami; `completed`
starszej sesji → PAID; `expired` starej sesji nie dotyka bieżącej; `completed` z `payment_status = 'unpaid'` → bez
zmiany; wygaszenie z sesją `complete` zostawia `PENDING`; `completed` po `EXPIRED` → `PAID_AFTER_EXPIRY` i brak zmiany;
webhook z poprawnym podpisem i złą kwotą → bez zmian + `PAYMENT_MISMATCH`; oferta przedłużająca między wyborem
a zamknięciem → `ACTIVE`; przebiegi harmonogramu się nie nakładają; płatność zablokowanego kupującego → `UNPAID` + WARN.

## 8. Przegląd inżynierski E6 (2026-12-25)

Zakres przyjęty bez cięć. Przegląd porównał §1-§7 z kodem E0a-E5 i dokumentacją Stripe. Wybory rekomendowane przyjęte bez
pytań (preferencja użytkownika z 2026-12-24).

### 8.1. Ustalenia

- [P1] (9/10) §2, D12: `expires_at = now() + 30 min` liczone przed wywołaniem. Stripe wymaga od 30 min do 24 h **po
  utworzeniu sesji**, więc zwykłe opóźnienie dawałoby błąd, a ponowienie po timeoucie dawałoby go zawsze. → **R1**, T4.
- [P1] (9/10) §3: brak przypadku `completed` dla płatności już `PAID`. Dwie sesje (druga karta w drugiej) i pieniądze
  pobrane dwa razy bez śladu w dzienniku. → **R2**, T5.
- [P1] (9/10) §2: wygaszenie płatności w trakcie wywołania Stripe zostawiłoby kupującemu działający adres do zapłaty
  po terminie. → **R3**, T4.
- [P1] (8/10) §4, D29 p.2: blokada konta najpierw woła Stripe. Awaria zewnętrznego API opóźniałaby odcięcie oszusta. →
  **R4**, T6.
- [P1] (10/10) `docker-compose.yml`: `stripe listen` przekazuje na `/api/v1/stripe/webhook`, trasa to
  `/api/v1/payments/stripe/webhook`; lokalnie każda płatność skończyłaby się na 404. → **R5**, T3.
- [P1] (10/10) `common/auth/origin.guard.ts` nie ma żadnego wyjątku, a Stripe nie wysyła `Origin`: webhook dostałby 403. →
  **R6**, T5.
- [P2] (9/10) §3 „bez middleware 415”: zbędny wyjątek; `request.is('application/json')` przyjmuje nagłówek Stripe. →
  **R6**, T5.
- [P2] (9/10) §1: `FOR UPDATE SKIP LOCKED` przy wyborze kandydatów nic nie daje, bo blokada znika z końcem tamtej
  transakcji. → **R7**, T1.
- [P2] (9/10) `@nestjs/schedule` nie jest zainstalowany i nie pilnuje nakładania przebiegów. → **R8**, D40, T1.
- [P2] (8/10) §4: `sessions.expire` zwraca błąd dla sesji `complete` i `expired`, a nie jej stan. → **R9**, T6.
- [P2] (8/10) `config/app-config.ts` nie zna `STRIPE_*`, a `docker-compose.yml` nie przekazuje ich do backendu. → **R10**, T3.
- [P2] (9/10) `auctions.view.ts`: `myPayment` i `payment` są na stałe `null`. → T7.
- [P2] (8/10) zgubiony webhook zostawia opłaconą płatność w `PENDING` na zawsze (sesja `complete` blokuje wygaszenie). →
  **R11**, SD41.
- [P3] (8/10) `cli/dev-seed.service.ts`: istniejące bazy mają już część „auctions”, więc płatności demo muszą być osobną
  częścią. → T8.

### 8.2. Decyzje

| ID | Decyzja | Odrzucone |
|---|---|---|
| R1 | sesja 35 min, ponowienie tej samej próby do 31 min przed końcem, próg okna 35 min (D12) | `expires_at` liczone przy każdym wywołaniu (inny parametr przy tym samym kluczu, P48) |
| R2 | druga zapłata: stan bez zmian, `PAYMENT_MISMATCH` HIGH `already_paid`, zwrot ręczny | automatyczny zwrot (SD17); ciche 200 |
| R3 | zapis sesji tylko, gdy próba jest nadal `OPEN`; inaczej świeża sesja jest wygaszana | blokada wiersza na czas wywołania Stripe (P39) |
| R4 | najpierw blokada konta, płatności po commicie i w harmonogramie | Stripe przed blokadą |
| R5 | `--forward-to http://caddy:8080/api/v1/payments/stripe/webhook` | wprost do backendu (inny `request.ip` niż w produkcji) |
| R6 | `@SkipOriginCheck()` na jednej metodzie, pilnowany testem inwentarza tras; 415 zostaje | wyjątek po ścieżce w guardzie; wyłączenie middleware 415 |
| R7 | zwykły wybór kandydatów, `SKIP LOCKED` w transakcji aukcji | jedna transakcja na cały przebieg |
| R8 | `setTimeout` planowany po końcu przebiegu, start z `main.ts` (D40) | `@nestjs/schedule`; `pg_cron` |
| R9 | po nieudanym `expire` odczyt stanu sesji | dopasowanie treści komunikatu błędu |
| R10 | `STRIPE_*` wymagane i tylko testowe; bez nich backend nie startuje | wyłączanie płatności przy braku klucza (fail open) |
| R11 | bez uzgadniania stanu ze Stripe; ponowne wysłanie zdarzenia z panelu Stripe (SD41) | odpytywanie Stripe o każdą płatność `PENDING` |

Klient Stripe: wersja API przypięta w kodzie, timeout 10 s, jedno ponowienie z tym samym kluczem idempotencji. Kwoty: minimum
2,00 PLN i górna granica 99 999 999 gr mieszczą się w limitach Stripe (https://docs.stripe.com/currencies, 2026-12-25).

## 9. Zadania

- [x] **T1 (P1)** `scheduler` i zamykanie aukcji (R7, R8). Pliki: `scheduler/`, `payments/auction-closing.service.ts`,
  `main.ts`. Testy: V25, VE02.
- [x] **T2 (P1)** e-maile `auction-won`, `auction-sold`, `auction-ended-no-bids`. Testy: VE14, V25.
- [x] **T3 (P1)** zależność `stripe`, konfiguracja, compose, `StripeGateway` (R5, R9, R10). Testy: VX01, VE09 (unit).
- [x] **T4 (P1)** `POST /auctions/:id/checkout` (R1, R3). Testy: V03, VE06, VE08, VE09, VE35.
- [x] **T5 (P1)** webhook, `@SkipOriginCheck`, e-mail `payment-confirmed` (R2, R6). Testy: V26, V27, V28, VE06, VE07, VE08, VE36, VX23.
- [x] **T6 (P1)** wygaszanie i blokada kupującego (R4, R9). Testy: VE23, VE37.
- [x] **T7 (P1)** odczyt: `GET /account/won`, `myPayment`, `payment` w „moje aukcje”. Testy: V03, VX08.
- [x] **T8 (P2)** `seed-dev`: część płatności. Test: VX03.
- [x] **T9 (P1)** `/plan-design-review` ekranów płatności.
- [x] **T10 (P1)** frontend: „Pay now”, baner, `/account/won`, stany po zakończeniu (§14, DP1-DP13).
- [x] **T11 (P1)** `/qa`, `/review`, `/cso`, `/design-review`, dokumentacja (`12` §3.7).

Kolejność sekwencyjna: T1 → T2, T3 → T4 → T5 → T6 dotykają tego samego modułu `payments`. T8 po T1. Do T3 nie trzeba klucza
Stripe; żadne testy go nie używają. Klucz jest potrzebny do uruchomienia stosu od T3 i do płatności na żywo w T11.

## 10. Przepływ i pokrycie testami

```
harmonogram 15 s ► closeExpiredAuctions                        TESTY
 ├─ przedłużona / zablokowana / zajęta wierszem ► bez zmian    e2e VE02, V25
 ├─ 0 ofert ► ENDED_NO_BIDS                                    e2e V25
 ├─ oferty ► AWAITING_PAYMENT + payment                        e2e V25 (dwa równoległe przebiegi = jedna płatność)
 └─ błąd jednej ► pozostałe zamknięte                          e2e V25
POST /auctions/:id/checkout
 ├─ 401 / 403 admin / 404 cudza, brak płatności                e2e V03, VX16
 ├─ PAID, EXPIRED ► 409 / okno < 35 min ► 409                  e2e VE06
 ├─ otwarta sesja ► ten sam adres (także równolegle)           e2e VE08
 ├─ Stripe timeout ► 503 ► ponowienie tym samym kluczem        e2e + unit VE09
 └─ wygaszona w trakcie ► sessions.expire + 409                e2e VE35
POST /payments/stripe/webhook
 ├─ brak / zły / stary podpis ► 400                            e2e V26
 ├─ duplikat ► 200 bez zmian                                   e2e V27
 ├─ kwota, waluta, paymentId, nieznana sesja ► HIGH            e2e V28
 ├─ unpaid ► WARN / po terminie ► HIGH / druga zapłata ► HIGH  e2e VE07, VE06, VE36
 ├─ poprawny ► PAID + e-maile                                  e2e V26, VE08
 └─ expired ► tylko ten wiersz                                 e2e VE08
harmonogram 5 min / blokada konta ► expire(payment)
 ├─ open ► EXPIRED + UNPAID / complete ► PENDING               e2e VE23
 ├─ Stripe nie działa ► bez zmian, konto i tak zablokowane     e2e VE37
 └─ równolegle z webhookiem ► spójny stan, bez 500             e2e VE23
```

## 11. Tryby awarii

| Ścieżka | Awaria | Obsługa | Test | Użytkownik widzi |
|---|---|---|---|---|
| zamykanie | restart backendu w połowie przebiegu | każda aukcja w osobnej transakcji; reszta w następnym przebiegu | V25 | najwyżej 15 s opóźnienia |
| zamykanie | backend nie działa po `ends_at` | oferty i tak odrzucane po czasie (D9); zamknięcie po starcie | VE01, V25 | „Ended” na stronie |
| checkout | timeout Stripe | 503, próba zostaje, ponowienie tym samym kluczem | VE09 | „Payment provider unavailable, try again” |
| webhook | baza niedostępna | 5xx, Stripe ponawia | V27 | „Payment processing…” |
| webhook | zdarzenie nigdy nie dotarło | brak automatu (SD41) | - | „Still processing” z numerem płatności |
| wygaszanie | Stripe nie działa | płatność zostaje `PENDING`, następny przebieg | VE37 | bez zmian |
| e-mail | transport nie działa | `EMAIL_FAILED`, stan płatności zostaje | VE14 | stan na `/account/won` |

Luk krytycznych (bez testu, bez obsługi i po cichu): 0. Zgubiony webhook jest opisany i widoczny dla kupującego.

## 12. Co już istnieje i co używamy

Tabele i kody błędów płatności (E0a), `AfterCommit`, `MailService`, `RealtimeService.auctionEnded`, `publicStatus`,
`lockActiveAccount`, `isDatabaseBusy`/`isDeadlock`, `UserThrottlerGuard`, `pageWindow`/`toPage`, `recordAggregated`, redakcja
`stripe-signature` w logach.

## 13. Poza zakresem E6

- blokada aukcji `AWAITING_PAYMENT` przez admina i przegląd zdarzeń: E7, zrobione (używa `PaymentExpiryService`, D42),
- e-mail `security-alert` dla zdarzeń `HIGH`: E7, zrobione (D41),
- zwroty przez API (SD17), BLIK i przelewy (SD18), Stripe Connect (SD11), uzgadnianie ze Stripe (SD41).

## 14. Przegląd projektu ekranów płatności (`/plan-design-review`, 2026-12-25)

Zakres: `ui.md` §8, T10. Tryb: aplikacja (zadanie do wykonania). Makiet nie ma (brak klucza OpenAI dla generatora), przegląd
tekstowy na podstawie istniejących ekranów E5. Rekomendowane opcje przyjęte bez pytań (preferencja użytkownika z 2026-12-24).

### 14.1. Decyzje

| ID | Problem | Decyzja | Odrzucone |
|---|---|---|---|
| DP1 | baner bez źródła danych i bez reguły dla kilku płatności; „Pay now” w banerze wysyłałby do Stripe bez pokazania, za co | baner czyta `GET /account/won?status=PENDING` (BUYER i BREEDER, przy zmianie strony i po powrocie focusu); jedna płatność: „You won <title>. Pay <kwota> by <data> (<pozostało>).” i link „Review and pay” do strony aukcji; kilka: „You have N auctions to pay for.” i „Review and pay” do `/account/won`; bez zamykania | płatność wprost z banera (trzecie miejsce z obsługą błędów) |
| DP2 | baner powtarzałby blok na stronie, na której widz właśnie jest | ukryty na `/account/won` i na stronie tej aukcji | baner zawsze |
| DP3 | „pierwszy ekran po logowaniu” kasowałby `?next=` | `/account/won` tylko, gdy `next` to `/`; jawny cel wygrywa; nieudane sprawdzenie nie wstrzymuje logowania | zawsze `/account/won` |
| DP4 | `?paid=<id>` może wpisać każdy; strona nie może na tej podstawie mówić „zapłacono” | treść wynika wyłącznie z `myPayment` z `GET /auctions/:id`; parametr mówi tylko, o co pytać; obcy albo błędny identyfikator jest ignorowany | komunikat sukcesu z adresu |
| DP5 | w trakcie „Payment processing…” wiersz obok nadal pokazywałby „Pay now” i zachęcał do drugiej zapłaty | wiersz sprawdzanej aukcji nie ma przycisku; po 60 s „Check again” zamiast „Pay now” | sam komunikat |
| DP6 | odpytywanie co 2 s to 30 żądań na minutę z globalnych 100 na adres IP (sala na obronie ma jeden adres) | co 3 s przez 60 s (20 żądań); błąd odczytu nie przerywa odpytywania | 2 s |
| DP7 | tabela na `/account/won`: przy 375 px kolumna z przyciskiem wypada poza ekran | lista wierszy: tytuł i cena po lewej, stan, termin i przycisk po prawej; poniżej `sm` jedno pod drugim | tabela przewijana poziomo |
| DP8 | macierz statusów ma inny tekst odznaki dla każdego widza, a odznaka z datą się nie mieści | jedna odznaka na status („Awaiting payment” `warning`, „Paid” `success`, „Unpaid” `danger`), zdanie z datą pod nią zależy od widza; publicznie i tak przychodzi `ENDED` (D39) | odznaki per widz (druga kopia reguł dostępu) |
| DP9 | powrót „Wstecz” ze Stripe odtwarza stronę z pamięci przeglądarki z przyciskiem „Opening Stripe…” na zawsze | `pageshow` z `persisted` przywraca przycisk | - |
| DP10 | strona nie mówi, że to tryb testowy (CLAUDE.md §1.6: żadnych prawdziwych kart) | pod przyciskiem: „You pay on Stripe's page. This is a test project: don't enter a real card.” | sama plakietka Stripe |
| DP11 | komunikaty dla kodów błędu nie mówiły, czy pobrano pieniądze | teksty w 14.4; przy awarii „You haven't been charged.” | komunikaty ogólne |
| DP12 | sprzedawca po zakończeniu nie widzi na stronie aukcji nic (`OwnerBlock` zwraca `null`) | jedno zdanie na status; daty na „My auctions” pod odznaką, bez nowej kolumny | kolumna „Payment” (tabela ma już 6) |
| DP13 | zwycięzca otwartej strony nie dowie się o wygranej, jeśli nie patrzy | po `auction.ended` region `polite`: „You won. Pay <kwota> by <data>.”; focus bez zmian | przeniesienie focusu |

### 14.2. Układ

```
baner (pod nagłówkiem, każda strona poza /account/won i tą aukcją)
┌────────────────────────────────────────────────────────────────────────┐
│ You won Blue racing hen. Pay 450.00 PLN by 28 Dec 2026, 14:00          │
│ (2 days left).                                      [ Review and pay ] │
└────────────────────────────────────────────────────────────────────────┘
/auctions/[id], panel ceny (zwycięzca)      /account/won
┌ Awaiting payment ──────────┐              Won auctions                 (h1)
│ Final price                │              [ komunikat po powrocie ze Stripe ]
│ 450.00 PLN         (32 px) │              3 auctions
│ Ended 25 Dec 2026, 14:00   │              ┌──────────────────────────────────────────┐
│ 7 bids                     │              │ Blue racing hen        Awaiting payment  │
├────────────────────────────┤              │ 450.00 PLN             Pay by … (2 days  │
│ You won this auction. (h2) │              │                        left) [ Pay now ] │
│ Pay by 28 Dec, 14:00       │              ├──────────────────────────────────────────┤
│ (2 days left)              │              │ Red cock               Paid              │
│ [ Pay 450.00 PLN ]         │              │ 320.00 PLN             Paid on 20 Dec …  │
│ You pay on Stripe's page…  │              └──────────────────────────────────────────┘
└────────────────────────────┘
```
Kolejność uwagi: ile, do kiedy, przycisk. Historia ofert zostaje pod blokiem.

### 14.3. Stany

| Element | Ładowanie | Pusto | Błąd | Sukces |
|---|---|---|---|---|
| baner | nic (bez migania) | nic | nic: to przypomnienie, stan jest na `/account/won` | baner |
| „Pay” | „Opening Stripe…”, przycisk zablokowany | - | 14.4, przycisk wraca | przejście na `checkout.stripe.com` |
| `/account/won` | 3 wiersze szkieletu | „You haven't won an auction yet.” + „Browse auctions” | `ListFailure` | lista, licznik „3 auctions” |
| powrót z sukcesem | „Payment processing. This usually takes a few seconds.” | parametr obcy: bez komunikatu | po 60 s: „Still processing. Stripe hasn't confirmed the payment yet. Reference: <paymentId>.” + „Check again”; płatność wygasła: „The payment window closed before Stripe confirmed the payment. Reference: …” | „Payment received. You paid <kwota>.”, lista odświeżona |
| powrót z anulowania | - | płatność nie `PENDING`: bez komunikatu | - | nad przyciskiem: „Payment not completed. You can still pay.” (termin stoi tuż pod spodem) |

Zwycięzca wg `myPayment.status`: `PENDING` przed terminem → blok zapłaty; `PENDING` po terminie albo `EXPIRED` → „The payment
window closed on <termin>. The sale was cancelled.”, a przy wygaszeniu przed terminem (blokada konta) „The sale was cancelled
before the payment deadline.”; `PAID` → „You paid <kwota>. Handover is arranged outside GołąbEx.”
Sprzedawca na stronie aukcji: „Sold. Waiting for the buyer's payment.”, „Sold. The buyer has paid.”, „The buyer didn't pay in
time. You can list this pigeon again.” Na „My auctions” pod odznaką: „Until <data>”, „On <data>”.

### 14.4. Odpowiedzi serwera na „Pay”

| Odpowiedź | Co widać |
|---|---|
| 200, adres `https://checkout.stripe.com/…` | przejście do Stripe |
| 200, inny host | „We couldn't open the payment page. You haven't been charged.” (bez przejścia) |
| `PAYMENT_NOT_PENDING`, 404 | pobranie stanu z serwera; ekran pokazuje, co się stało, i „This payment is no longer open.” |
| `PAYMENT_WINDOW_CLOSING` | „It's too close to the deadline to start a payment.” |
| `PAYMENT_PROVIDER_UNAVAILABLE` | „The payment provider is unavailable. You haven't been charged. Try again.” |
| `SERVICE_BUSY`, 429 | „The service is busy…”, „Too many attempts…” |
| 401 po nieudanym odświeżeniu | `/login?next=<bieżąca strona>` |
| sieć, 500 | „We couldn't open the payment page. You haven't been charged.” + `requestId`, gdy jest |

### 14.5. Podróż

| Krok | Użytkownik robi | Czuje | Co to wspiera |
|---|---|---|---|
| 1 | aukcja kończy się na jego oczach | radość, „co teraz?” | blok w miejscu formularza oferty, ogłoszenie dla czytnika |
| 2 | wraca następnego dnia | „miałem coś zrobić” | baner z kwotą i terminem, `/account/won` po logowaniu |
| 3 | klika „Pay” | ostrożność, pieniądze | kwota na przycisku, zapowiedź strony Stripe, tryb testowy |
| 4 | wraca po zapłacie | „czy przeszło?” | „Payment processing”, potem potwierdzenie z serwera |
| 5 | rezygnuje na stronie Stripe | wahanie | „You can still pay”, termin i przycisk obok |
| 6 | spóźnia się | rozczarowanie | jedno zdanie z datą, bez przycisku, który by nie zadziałał |

### 14.6. Responsywność i dostępność

Baner: od `sm` tekst i przycisk w jednym rzędzie, niżej przycisk na pełną szerokość; tytuł najwyżej 2 wiersze. Baner to
`<aside aria-label="Payment due">`, bez `alert` (jest na każdej stronie). Przyciski ≥ 44 px; nazwa „Pay now for <title>” na
liście. Komunikat po powrocie w `role="status"`, błędy w `role="alert"`. Kolor zawsze z tekstem. Po „Check again” focus przechodzi na
komunikat, bo przycisk znika (/design-review E6). Pozostały czas odświeżany co
minutę, poza regionami `aria-live`.

### 14.7. Oceny (przed → po)

Hierarchia 5 → 9, stany 6 → 9, podróż 6 → 9, sztampowość 9 → 9 (bez naruszeń), zgodność z `ui.md` 7 → 9, responsywność
i dostępność 4 → 9. **Razem 4 → 9.** Nowe komponenty: `PayButton`, `PaymentBanner`, `WinnerBlock`; reszta z `ui.tsx`.
Poza zakresem: wygrana aukcja zablokowana przez admina (E7), rachunki i historia zwrotów (SD17), odliczanie co sekundę
(termin liczony w dniach). Odłożonych decyzji nie ma.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | - | - |
| Outside Review | codex (`/plan-eng-review` outside voice) | Independent 2nd opinion | 1 | unavailable | Codex niezainstalowany; natywny fallback nieuruchomiony |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | issues_open (E6 PLAN) | 14 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | clean (E6 PLAN) | score: 4/10 → 9/10, 13 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | - | - |

- **OUTSIDE COVERAGE:** codex, plan-review, unavailable (CLI niezainstalowany, agenty tylko na prośbę użytkownika), brak ustaleń.
- **VERDICT:** ENG REVIEW E6 ukończony: 14 ustaleń → R1-R11 (auto-decyzje), D40, zadania T1-T11. DESIGN REVIEW ukończony: DP1-DP13 (auto-decyzje), ekrany gotowe do T10.

NO UNRESOLVED DECISIONS
