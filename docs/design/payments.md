# Design: zakończenie aukcji i płatności Stripe

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 (przed E6). Decyzje: D12, D19, D22, D28, D29.
Zagrożenia: T05, T16, T29, T36; MUC5.

## 1. Harmonogram (`backend/src/scheduler`)

| Zadanie | Co | Częstotliwość |
|---|---|---|
| `closeExpiredAuctions` | kandydaci `SELECT id FROM auctions WHERE status = 'ACTIVE' AND ends_at <= clock_timestamp() FOR UPDATE SKIP LOCKED`; każda aukcja w osobnej transakcji `UPDATE … WHERE id = $1 AND status = 'ACTIVE' AND ends_at <= clock_timestamp()` (kontrola liczby wierszy) → `AWAITING_PAYMENT` + `payments(PENDING, due_at = now() + 72 h)` albo `ENDED_NO_BIDS`; po commicie e-maile i broadcast `auction.ended` | 15 s |
| `expireUnpaidPayments` | `PENDING` z `due_at <= now()` → najpierw `checkout.sessions.expire` dla otwartych sesji; sesja `complete` → płatność zostaje `PENDING` (kończy ją webhook); inaczej `EXPIRED`, aukcja `UNPAID`, zdarzenie `WARN` | 5 min |

- Flaga reentrancji w procesie: przebieg dłuższy niż interwał nie nakłada się na następny (pominięcie z logiem, ENG-2).
- Oferta przedłużająca zatwierdzona między wyborem kandydatów a zamknięciem → aukcja zostaje `ACTIVE`.
- Błąd jednej aukcji nie zatrzymuje pozostałych; log i zdarzenie zawierają `auctionId` i `paymentId` (DX-10).
- Kolejność blokad w każdej transakcji: użytkownik (tylko gdy potrzebny) → aukcja → płatność → sesje płatności (ENG-15).
- Aukcja `BLOCKED` po `ends_at` zostaje `BLOCKED`. Aukcja, w której prowadzi zablokowany użytkownik, kończy się
  normalnie i bez płatności przechodzi w `UNPAID` po terminie (ENG-31).

## 2. Checkout (`POST /api/v1/auctions/:id/checkout`)

```
transakcja 1 (lock: aukcja → płatność):
  payment = płatność aukcji, buyer_id = user.id, status PENDING, canViewAuction    inaczej 404 / 409 PAYMENT_NOT_PENDING
  due_at - clock_timestamp() < 30 min                                                → 409 PAYMENT_WINDOW_CLOSING
  open = payment_checkout_sessions WHERE payment_id AND status = OPEN AND expires_at > now() + 1 min
  open z stripe_session_id   → return { url: open.url }                              (CEO-12)
  open bez stripe_session_id → attempt = open                                        (ponowienie po awarii)
  brak open                  → attempt = INSERT (payment_id, attempt = n + 1, expires_at = now() + 30 min, OPEN)
poza transakcją:
  session = stripe.checkout.sessions.create({
    mode: 'payment', payment_method_types: ['card'],
    line_items: [{ quantity: 1, price_data: { currency: 'pln', unit_amount: payment.amount,
                   product_data: { name: 'GolabEx auction: <ring number>' } } }],
    client_reference_id: payment.id, metadata: { paymentId, auctionId, attemptId },
    success_url: APP_ORIGIN + '/account/won?paid=1', cancel_url: APP_ORIGIN + '/auctions/' + id,
    expires_at: attempt.expires_at }, { idempotencyKey: 'checkout-' + attempt.id })
  timeout / 5xx → 503 PAYMENT_PROVIDER_UNAVAILABLE (próba zostaje; ponowienie wyśle identyczne żądanie)
transakcja 2: UPDATE payment_checkout_sessions SET stripe_session_id, url WHERE id = attempt.id AND stripe_session_id IS NULL
odpowiedź { url }
```
- Wywołanie Stripe nigdy nie odbywa się pod blokadą wiersza (sieć poza transakcją).
- Klucz idempotencji pochodzi z zapisanej próby, nie z licznika w pamięci, więc ponowienie po awarii transportu ma
  identyczny klucz i parametry, a Stripe zwraca tę samą sesję (DX-10, ENG-8).
- Nowa próba powstaje dopiero po wygaśnięciu poprzedniej.
- Frontend: `new URL(url).host === 'checkout.stripe.com'` → `window.location.assign(url)`; inaczej ogólny błąd
  z `requestId`.

Kolumna `url` w `payment_checkout_sessions` (tekst, wewnętrzna) jest potrzebna do zwrotu istniejącej sesji bez
dodatkowego wywołania Stripe.

## 3. Webhook (`POST /api/v1/payments/stripe/webhook`)

```
@Public, bez OriginGuard, bez middleware 415 (surowe ciało, charset dozwolony), rawBody
event = stripe.webhooks.constructEvent(req.rawBody, header 'stripe-signature', STRIPE_WEBHOOK_SECRET)
  błąd → 400, WEBHOOK_SIGNATURE_INVALID (HIGH, agregowane per IP/min); details i log zawierają wskazówkę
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
    payment PENDING (dowolna sesja tej płatności) → payment PAID (paid_at, stripe_payment_intent),
                                                   auction PAID, cs COMPLETE
  po commicie: e-mail do kupującego i sprzedawcy
checkout.session.expired: UPDATE tylko tego wiersza payment_checkout_sessions → EXPIRED (inne sesje nietknięte)
inne typy: 200
```
Odpowiedź 200 przy niezgodności danych (podpis był poprawny): ponawianie przez Stripe niczego nie naprawi,
a zdarzenie `HIGH` trafia do admina. Zwrot przy `PAID_AFTER_EXPIRY` wykonuje się ręcznie w panelu Stripe (`13`).

## 4. Blokady i wygaszanie z udziałem Stripe

- Admin blokuje aukcję `AWAITING_PAYMENT` albo użytkownika z płatnością `PENDING`: najpierw `sessions.expire` dla
  otwartych sesji (poza transakcją), potem transakcja: sesja `complete` → płatność zostaje `PENDING`; inaczej
  `EXPIRED` (ENG-6, ENG-31).
- Równoległe: blokada + webhook + wygaszanie kończą się spójnym stanem i bez 500 (test e2e).

## 5. Lokalnie

Profil `stripe` w compose: kontener `stripe/stripe-cli` z `listen --forward-to http://backend:4000/api/v1/payments/stripe/webhook`.
Sekret webhooka pobiera jednorazowo `pnpm stripe:secret` (`stripe listen --api-key "$STRIPE_SECRET_KEY" --print-secret`)
i wpisuje się go do `.env` przed `docker compose up` (`state.md` → Czeka na użytkownika). Stabilność sekretu między
`--print-secret` a kontenerem forwardującym (ten sam klucz API) sprawdzamy w /qa E6; gdy się różnią, README zmienia
krok na odczyt sekretu z logu kontenera (ENG-42). Karta testowa `4242 4242 4242 4242`.

## 6. Interfejs

Baner płatności, blok „Pay now”, powroty z `success_url`/`cancel_url`, stany `EXPIRED` i „Still processing”: `ui.md`
§8 (DES-7, DX-10). Przekazanie gołębia po płatności jest poza zakresem (DES-8).

## 7. Testy

V25-V28; checkout cudzej aukcji → 404; checkout 20 min przed `due_at` → 409 `PAYMENT_WINDOW_CLOSING`; dwa równoległe
checkouty → ten sam URL; timeout mocka Stripe → 503, ponowienie z identycznym kluczem i parametrami; `completed`
starszej sesji → PAID; `expired` starej sesji nie dotyka bieżącej; `completed` z `payment_status = 'unpaid'` → bez
zmiany; wygaszenie z sesją `complete` zostawia `PENDING`; `completed` po `EXPIRED` → `PAID_AFTER_EXPIRY` i brak zmiany;
webhook z poprawnym podpisem i złą kwotą → bez zmian + `PAYMENT_MISMATCH`; oferta przedłużająca między wyborem
a zamknięciem → `ACTIVE`; test reentrancji harmonogramu; blokada lidera → po terminie `UNPAID` + WARN.
