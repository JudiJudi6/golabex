# Design: zakończenie aukcji i płatności Stripe

Status: PROJEKT (przed E6). Decyzje: D12, D19, D22, D28. Zagrożenia: T05, T16, T29, T36; MUC5.

## 1. Harmonogram (`backend/src/scheduler`)

| Zadanie | Co | Częstotliwość |
|---|---|---|
| `closeExpiredAuctions` | `ACTIVE` z `ends_at <= now()` → `AWAITING_PAYMENT` + `payments(PENDING, due_at = now() + 72 h)` albo `ENDED_NO_BIDS`; e-maile; broadcast `auction.ended` | 15 s |
| `expireUnpaidPayments` | `PENDING` z `due_at <= now()` → `EXPIRED`, aukcja `UNPAID`, zdarzenie `WARN` | 5 min |

Każda aukcja zamykana w osobnej transakcji z `FOR UPDATE` i warunkiem `status = 'ACTIVE'` (idempotentne,
bezpieczne przy dwóch instancjach). Błąd jednej aukcji nie zatrzymuje pozostałych (log + zdarzenie).

## 2. Checkout (`POST /api/v1/auctions/:id/checkout`)
1. Płatność aukcji z `buyer_id = user.id`, `status = PENDING`, `due_at > now()`; inaczej 404/409.
2. `stripe.checkout.sessions.create({ mode: 'payment', line_items: [{ quantity: 1, price_data: { currency: 'pln',
   unit_amount: payment.amount, product_data: { name: 'GolabEx auction: <ring number>' } } }],
   client_reference_id: payment.id, metadata: { paymentId, auctionId }, success_url: APP_ORIGIN + '/account/won?paid=1',
   cancel_url: APP_ORIGIN + '/auctions/' + id, expires_at: min(due_at, now + 30 min) }, { idempotencyKey: 'checkout-' + payment.id + '-' + attempt })`.
3. Zapis `stripe_session_id`; odpowiedź `{ url }`.
4. Frontend: `new URL(url).host === 'checkout.stripe.com'` → `window.location.assign(url)`.

## 3. Webhook (`POST /api/v1/payments/stripe/webhook`)
```
@Public, bez OriginGuard, rawBody
event = stripe.webhooks.constructEvent(req.rawBody, header 'stripe-signature', STRIPE_WEBHOOK_SECRET)
  błąd → 400, security_event WEBHOOK_SIGNATURE_INVALID (HIGH)
typ checkout.session.completed:
  $transaction:
    INSERT stripe_events(id, type) ON CONFLICT DO NOTHING → 0 wierszy: return 200 (duplikat)
    payment = payments WHERE id = session.metadata.paymentId FOR UPDATE
    warunki: payment istnieje, status PENDING, session.id == payment.stripe_session_id,
             session.payment_status == 'paid', amount_total == payment.amount, currency == 'pln'
      niespełnione → security_event PAYMENT_MISMATCH (HIGH), commit zapisu zdarzenia, return 200
    payment PAID (paid_at, payment_intent), auction PAID
  po commicie: e-mail do kupującego i sprzedawcy
typ checkout.session.expired: wyczyszczenie stripe_session_id (można spróbować ponownie)
inne typy: 200
```
Odpowiedź 200 przy niezgodności danych (podpis był poprawny): ponawianie przez Stripe niczego nie naprawi,
a zdarzenie `HIGH` trafia do admina.

## 4. Lokalnie
Profil `stripe` w compose: kontener `stripe/stripe-cli` z `listen --forward-to http://backend:4000/api/v1/payments/stripe/webhook`;
sekret webhooka (`whsec_…`) wypisuje w logu przy starcie i trzeba go wpisać do `.env` (`state.md` → Czeka na
użytkownika). Karta testowa `4242 4242 4242 4242`.

## 5. Testy
V25-V28; checkout cudzej aukcji → 404; checkout po terminie → 409; webhook z poprawnym podpisem i złą kwotą →
płatność bez zmian + zdarzenie.
