# Design: panel administratora i moderacja

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 (przed E3/E7). Decyzje: D6, D13, D14, D15, D27, D29, D32.
Zagrożenia: T19, T32, T33; MUC10.

## 1. Zasady

- Wszystkie trasy `/api/v1/admin/*`: `@Roles('ADMIN')` na kontrolerze; `RolesGuard` dla roli `ADMIN` wymaga też
  `sessions.mfa = true` z bazy, inaczej 403 `MFA_REQUIRED` (D6 p.8, ENG-29). Bez osobnego `MfaGuard`.
- Każda akcja zmieniająca stan zapisuje zdarzenie `ADMIN_ACTION` z typem akcji, celem i uzasadnieniem.
- Admin nie blokuje siebie ani innego admina (403 `FORBIDDEN`), nie nadaje roli `ADMIN` (D13).
- Uzasadnienie (`reason`, 5-500 znaków) obowiązkowe przy blokadzie użytkownika, aukcji i odrzuceniu wniosku.

## 2. Funkcje

| Ekran | Operacje | Efekty uboczne |
|---|---|---|
| Users | lista z wyszukiwaniem (e-mail, nazwa), filtry roli/statusu; `POST /users/:id/block`, `/unblock` (DX-12) | blokada: wszystkie sesje unieważnione, aktywne aukcje użytkownika `BLOCKED`, jego płatności `PENDING` → `sessions.expire` → `EXPIRED`; aukcje, w których prowadzi, kończą się normalnie i po terminie przechodzą w `UNPAID` (ENG-31); e-mail |
| Breeder applications | lista `PENDING`; zatwierdzenie / odrzucenie | zatwierdzenie: rola `BREEDER` (działa od następnego żądania), e-mail |
| Auctions | lista wszystkich statusów (także `DRAFT`); historia zmian pole po polu; blokada / odblokowanie | blokada: status `BLOCKED`, broadcast `auction.blocked`, płatność `PENDING` → `sessions.expire` → `EXPIRED` (sesja `complete` zostawia `PENDING`, D12 p.8); odblokowanie tylko przed `ends_at` (inaczej 409 `UNBLOCK_AFTER_END`), po `ends_at` `BLOCKED` jest stanem końcowym |
| Reports | lista `OPEN`; oddalenie / blokada aukcji z notatką | zgłoszenie `DISMISSED` / `ACTION_TAKEN` |
| Security events | filtry: typ, poziom, użytkownik, zakres czasu; tylko odczyt; `details` jako escapowany JSON w `<pre>`; `SUSPICIOUS_BID` i `PAID_AFTER_EXPIRY` linkują do aukcji | - |

Kolejność blokad w transakcjach blokady: aukcja → płatność → sesje płatności (ENG-15). UI modali i nakładek: `ui.md`
§9 (DES-13).

## 3. CLI (`backend/src/cli`)

Kody wyjścia obu komend: 0 sukces, 1 błąd wykonania, 2 błąd użycia. Aliasy w głównym `package.json`:
`pnpm cli:create-admin`, `pnpm cli:seed-dev`.

### 3.1. `create-admin --email <e-mail>` (DX-7)
- Przy TTY pyta o hasło dwukrotnie bez echa; z `--password-stdin` czyta jeden wiersz ze stdin; bez TTY i bez flagi
  kończy się natychmiast exit 2 i stderr „create-admin: stdin is not a TTY; pipe the password and pass
  --password-stdin”. Opcji `--password` w argumentach nie ma (historia powłoki, `ps`).
- Polityka haseł D5; naruszenie nazywa regułę (długość 12-128, lista popularnych haseł, zawiera e-mail).
- Istniejący e-mail → exit 1 „email already registered”, konto i rola bez zmian (D13).
- Konto `ACTIVE`, rola `ADMIN`, bez MFA (pierwsze logowanie wymusza konfigurację), zdarzenie `ADMIN_CREATED` (`HIGH`).
- Baza niedostępna → exit 1 z nazwą roli i hostem, bez hasła.
- Uruchomienie: `docker compose run --rm backend node dist/cli/create-admin.js --email admin@example.test`.

### 3.2. `seed-dev` (CEO-2, DX-7, DX-8)
- Działa tylko przy `NODE_ENV` ∈ {`development`, `test`} (inaczej exit 1); działa przez rolę `golabex_app`.
- Wymaga istniejącego admina z `create-admin` (bez niego exit 1 z instrukcją); sam admina nie tworzy.
- Hasło kont demo z `SEED_DEMO_PASSWORD` (generowane przez `scripts/init-env.mjs`); brak albo niezgodne z D5 → exit 1
  ze wskazaniem `node scripts/init-env.mjs`. Skrypt nie wypisuje haseł ani sekretów, tylko adresy utworzonych kont.
- Części, każda w jednej transakcji i idempotentna (obecna → „already seeded: <część>”, brakująca → dodana):
  - E3 konta: dwóch kupujących (`buyer1@`, `buyer2@example.test`) i hodowca; rola `BREEDER` wyłącznie przez wniosek
    `APPROVED` z `decided_by` = istniejący admin i `decision_reason = 'seed-dev'` (D27),
  - E4 aukcje: `DRAFT`, `ACTIVE` (przyszłe `ends_at`), `ENDED_NO_BIDS`, `CANCELLED`, `BLOCKED` (z `blocked_reason`),
    bez zdjęć (seed nie woła Supabase),
  - E5 aukcja „ending soon”: `--ending-in <minuty>` (domyślnie 5, zakres 2-60, inaczej exit 2),
  - E6 płatności: `AWAITING_PAYMENT` (`PENDING`, przyszły `due_at`), `PAID`, `UNPAID` (`EXPIRED`), każda z `payments`,
    `winner_id` i najwyższą ofertą.
- Uruchomienie, które coś dodało, zapisuje jedno zdarzenie `SEED_EXECUTED`.
- Uruchomienie: `docker compose run --rm backend node dist/cli/seed-dev.js [--ending-in 5]`.

## 4. Odzyskiwanie konta administratora (ENG-30)

Utracony TOTP: `create-admin --reset-mfa --email <e-mail>` na serwerze (`design/auth.md` §4.10, D6 p.11; zastępuje
ręczny SQL z ENG-30): czyści MFA, unieważnia sesje, zostawia zdarzenie i e-mail. Przejęte konto admina: dodatkowo
`status = 'BLOCKED'` poleceniem SQL z `11-scenariusz-wdrozenia.md`. Wpis w `13` (brak samoobsługowego odzyskiwania).

## 5. Alerty

`HIGH` → e-mail `security-alert` do `SECURITY_ALERT_EMAIL` z typem, czasem i `requestId` (bez danych osobowych
poza id użytkownika), maks. 1 na typ na 10 min (licznik w pamięci; przy wielu instancjach SD02); wysyłka przez
`runAfterCommit`.

## 6. Testy

Każda trasa admina bez roli → 403, admin bez MFA → 403 `MFA_REQUIRED`, po `mfa/enable` trasa działa w tej samej
sesji; blokada siebie/innego admina → 403; CLI: hasło przez stdin z flagą tworzy admina; bez TTY i flagi exit 2
w < 2 s; istniejący e-mail → exit 1, rola bez zmian; seed przy `production` i bez `NODE_ENV` → błąd; bez admina →
błąd; brak/słabe `SEED_DEMO_PASSWORD` → błąd; drugie uruchomienie nie zmienia liczby wierszy; błąd w środku części
nie zostawia jej wierszy; `--ending-in` poza zakresem → exit 2.
