# Design: panel administratora i moderacja

Status: PROJEKT (przed E3/E7). Decyzje: D6, D13, D14, D15, D27, D29. Zagrożenia: T19, T32, T33; MUC10.

## 1. Zasady
- Wszystkie trasy `/api/v1/admin/*`: `@Roles('ADMIN')` + wymóg sesji `mfa = true` (`MfaGuard` na kontrolerze).
- Każda akcja zmieniająca stan zapisuje zdarzenie `ADMIN_ACTION` z typem akcji, celem i uzasadnieniem.
- Admin nie zmienia własnego statusu, nie blokuje innego admina, nie nadaje roli `ADMIN` (D13).
- Uzasadnienie (`reason`, 5-500 znaków) obowiązkowe przy blokadzie użytkownika, aukcji i odrzuceniu wniosku.

## 2. Funkcje

| Ekran | Operacje | Efekty uboczne |
|---|---|---|
| Users | lista z wyszukiwaniem (e-mail, nazwa), filtry roli/statusu; blokada/odblokowanie | blokada: wszystkie sesje unieważnione, aktywne aukcje użytkownika zablokowane, e-mail |
| Breeder applications | lista `PENDING`; zatwierdzenie / odrzucenie | zatwierdzenie: rola `BREEDER` (działa od następnego żądania), e-mail |
| Auctions | lista wszystkich statusów; historia zmian; blokada / odblokowanie | blokada: status `BLOCKED`, broadcast `auction.blocked`, płatność `PENDING` → `EXPIRED`; odblokowanie tylko przed `ends_at` |
| Reports | lista `OPEN`; oddalenie / blokada aukcji z notatką | zgłoszenie `DISMISSED` / `ACTION_TAKEN` |
| Security events | filtry: typ, poziom, użytkownik, zakres czasu; tylko odczyt | - |

## 3. CLI (`backend/src/cli`)
- `create-admin --email <e-mail>`: hasło wczytywane z wejścia bez echa (dwukrotnie), polityka haseł, konto
  `ACTIVE` z rolą `ADMIN`, zdarzenie `ADMIN_CREATED` (`HIGH`). Uruchomienie:
  `docker compose run --rm backend node dist/cli/create-admin.js --email admin@example.com`.
- `seed-dev`: dane demonstracyjne (hodowcy, aukcje); odmawia przy `NODE_ENV=production`; hasła losowe,
  wypisane raz na konsolę.

## 4. Alerty
`HIGH` → e-mail `security-alert` do `SECURITY_ALERT_EMAIL` z typem, czasem i `requestId` (bez danych osobowych
poza id użytkownika), maks. 1 na typ na 10 min (licznik w pamięci; przy wielu instancjach SD02).
