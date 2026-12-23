# Scenariusz obrony

Wymaganie: PDF §10, każdy członek zespołu omawia szczegółowo swoje rozwiązania. Ten plik rośnie od E1 (CEO-4,
CEO-9): gdy zabezpieczenie powstaje, właściciel obszaru dopisuje wiersz. W E9 tylko go domykamy.

Każdy wiersz wskazuje **istniejący test** (polecenie) albo krok w UI z dowodem `/qa` w `12-weryfikacja.md`
i oczekiwane odrzucenie. Przypisanie osób do obszarów: `14-plan-implementacji.md` (do decyzji zespołu).

## 1. Pokaz per osoba

### Osoba A: uwierzytelnianie, sesje, MFA (A04, A07)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| (uzupełniane od E1) | | | |

### Osoba B: aukcje, licytacja, współbieżność, WebSocket, upload (A05, A06, A10)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| (uzupełniane od E4) | | | |

### Osoba C: RBAC, admin, płatności, dziennik, infrastruktura (A01, A02, A03, A08, A09)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| (uzupełniane od E0a) | | | |

## 2. Runbook dnia obrony

| Kiedy | Co | Kto |
|---|---|---|
| dzień wcześniej | wybudzić projekt Supabase (darmowy projekt zasypia po tygodniu bez ruchu) i sprawdzić bucket | właściciel konta Supabase |
| dzień wcześniej | świeży klon na maszynie obrony, pomiar TTHW według README (DX-15), wynik w `state.md` | osoba, która nie budowała E0a |
| dzień wcześniej | `pnpm stripe:secret`, sekret webhooka w `.env`, płatność testowa 4242 przechodzi do PAID | właściciel konta Stripe |
| dzień wcześniej | nagranie zapasowe przepływów zależnych od SaaS (płatność, zdjęcia) | zespół |
| przed pokazem | `docker compose up -d`, `pnpm cli:seed-dev`, dwa okna przeglądarki (zwykłe i prywatne) | zespół |
| w trakcie | e-maile pokazujemy w Mailpit (`http://127.0.0.1:8025`), nie w Resend | - |

Uwaga do pokazu: lokalnie wszystkie przeglądarki mają ten sam IP bramy Dockera, więc każda oferta daje
`SUSPICIOUS_BID` (reguła wspólnego IP), a limity per IP są wspólne.

## 3. Przygotowane odpowiedzi

| Pytanie | Odpowiedź (skrót, szczegóły w `decisions.md`) |
|---|---|
| Po co JWT, skoro rola jest czytana z bazy przy każdym żądaniu? | JWT niesie tożsamość sesji (`sub`, `sid`) z podpisem i krótkim TTL; baza daje natychmiastowe unieważnienie i aktualną rolę (D3). Wymaganie zadania + brak przestarzałej roli przez 15 min. |
| Dlaczego nie token CSRF? | SameSite=Strict + Origin + tylko JSON to trzy niezależne warstwy; token synchronizujący to opcja wzmocnienia (D4, SD07). |
| Co, jeśli dwie oferty przyjdą naraz? | blokada wiersza aukcji i czas odczytany po blokadzie; test 20 równoległych ofert (D9, VE01, VE22). |
| Skąd wiadomo, że płatność jest prawdziwa? | tylko podpisany webhook zmienia stan; kwota, waluta i id płatności z bazy; idempotencja po `event.id` (D12). |
