# Design: panel administratora i moderacja

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 i /plan-eng-review E3 2026-12-24 (część E3 gotowa do implementacji,
zadania w §7; część E7 w §12). Decyzje: D6, D13, D14, D15, D27, D29, D32, D34, D41, D42.
Zagrożenia: T19, T32, T33; MUC10.

## 1. Zasady

- Wszystkie trasy `/api/v1/admin/*`: `@Roles('ADMIN')` na kontrolerze. `RolesGuard` (D34): każda trasa chroniona
  ma jawne `@Roles`; użytkownik z rolą `ADMIN` i sesją `mfa = false` dostaje 403 `MFA_REQUIRED` na każdej trasie
  poza czterema z `@AllowWithoutMfa()` (`GET /auth/me`, `POST /auth/logout`, `POST /account/mfa/setup`,
  `POST /account/mfa/enable`). Najpierw sprawdzana rola (403 `FORBIDDEN`), potem MFA. Bez osobnego `MfaGuard`.
- Moduły (D34 p.5): blokowanie użytkowników w `auth` (`admin-users.controller.ts` + `AdminAccountsService`),
  wnioski hodowcy w `breeder-applications` (kontroler użytkownika i kontroler admina), aukcje i zgłoszenia admina
  w `auctions` i `reports` (E4, E7). Katalogu `admin/` nie ma.
- Każda akcja zmieniająca stan zapisuje zdarzenie `ADMIN_ACTION` z typem akcji, celem i uzasadnieniem.
- Admin nie blokuje siebie ani innego admina (403 `FORBIDDEN`), nie nadaje roli `ADMIN` (D13).
- Uzasadnienie (`reason`, 5-500 znaków) obowiązkowe przy blokadzie użytkownika, aukcji i odrzuceniu wniosku.
- `:id` spoza formatu UUID → 400 `VALIDATION_FAILED`; nieistniejący → 404 `NOT_FOUND`.
- Blokada i odblokowanie są idempotentne: zmiana stanu warunkowym `UPDATE … WHERE id = $1 AND role <> 'ADMIN' AND
  status <> 'BLOCKED'` (odpowiednio `= 'BLOCKED'`); 0 wierszy przy istniejącym celu w docelowym stanie → 200 bez
  zdarzenia i e-maila. Cel z rolą `ADMIN` (także sam admin) → 403 `FORBIDDEN`.
- Odblokowanie przywraca `ACTIVE` tylko kontu z `email_verified_at`; konto zablokowane przed potwierdzeniem e-maila
  wraca do `PENDING_VERIFICATION` (inaczej odblokowanie omijałoby weryfikację adresu, P61).
- Decyzja o wniosku w jednej transakcji: `UPDATE breeder_applications … WHERE id = $1 AND status = 'PENDING'`
  (0 wierszy → 409 `APPLICATION_NOT_PENDING`; dwie równoległe decyzje → dokładnie jedna wygrywa), przy zatwierdzeniu
  `UPDATE users SET role = 'BREEDER' WHERE id = $2 AND role = 'BUYER'`. Status konta wnioskodawcy nie blokuje
  decyzji (zablokowany pozostaje zablokowany). E-mail `breeder-application-decided` po commicie.

## 2. Funkcje

| Ekran | Operacje | Efekty uboczne |
|---|---|---|
| Users | lista z wyszukiwaniem (e-mail, nazwa), filtry roli/statusu; `POST /users/:id/block`, `/unblock` (DX-12) | blokada: wszystkie sesje unieważnione, zdarzenie `ADMIN_ACTION`, e-mail `account-blocked` bez treści uzasadnienia (E3); aktywne aukcje użytkownika (`ACTIVE`) `BLOCKED` z `blocked_reason = 'Seller account blocked'` i rewizją (E4, ta sama transakcja; `DRAFT` bez zmian; odblokowanie konta nie odblokowuje aukcji, R9 w `auctions.md`), jego płatności `PENDING` → `sessions.expire` → `EXPIRED` od razu po commicie, a gdy Stripe nie odpowiada, w następnym przebiegu harmonogramu (E6; blokada konta nie czeka na Stripe, D29 p.2); aukcje, w których prowadzi, kończą się normalnie, a ich płatność wygasa w najbliższym przebiegu → `UNPAID` (ENG-31) |
| Breeder applications | lista `PENDING`; zatwierdzenie / odrzucenie | zatwierdzenie: rola `BREEDER` (działa od następnego żądania), e-mail |
| Auctions | lista wszystkich statusów (także `DRAFT`); historia zmian pole po polu; blokada / odblokowanie | blokada: status `BLOCKED`, broadcast `auction.blocked`, płatność `PENDING` → `sessions.expire` → `EXPIRED` (sesja `complete` zostawia `PENDING`, D12 p.8); płatność `PENDING` wygasza po commicie i w harmonogramie; odblokowanie tylko przed `ends_at` i przy aktywnym koncie sprzedawcy, po `ends_at` `BLOCKED` jest stanem końcowym (D42) |
| Reports | lista `OPEN`; oddalenie / blokada aukcji z notatką | zgłoszenie `DISMISSED` / `ACTION_TAKEN` |
| Security events | filtry: typ, poziom, użytkownik, zakres czasu; tylko odczyt; `details` jako escapowany JSON w `<pre>`; `SUSPICIOUS_BID` i `PAID_AFTER_EXPIRY` linkują do aukcji | - |

Kolejność blokad w transakcjach blokady: użytkownik → aukcja → płatność → sesje płatności (ENG-15, D31). UI modali i nakładek: `ui.md`
§9 (DES-13).

## 3. CLI (`backend/src/cli`)

Kody wyjścia obu komend: 0 sukces, 1 błąd wykonania, 2 błąd użycia. Aliasy w głównym `package.json`:
`pnpm cli:create-admin`, `pnpm cli:seed-dev`.

### 3.1. `create-admin --email <e-mail>` (DX-7)
- Przy TTY pyta o hasło dwukrotnie bez echa; bez TTY czyta pierwszą linię stdin (potok). Flagi `--password-stdin`
  nie ma (poprawka E2, D13 p.5); nieznana flaga albo brak `--email` → exit 2 z linią „Usage: …”. Opcji `--password`
  w argumentach nie ma (historia powłoki, `ps`).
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
    bez zdjęć,
  - aukcje ze zdjęciami: pięć `ACTIVE` na około 14 dni, pliki z `backend/seed-photos` przez `toWebp` do bucketa z `.env`; wgrywane przed
    transakcją, a przy błędzie Storage usuwane (exit 1, pozostałe części zostają),
  - E5 aukcja „ending soon”: `--ending-in <minuty>` (zakres 2-60, inaczej exit 2), nowa przy każdym uruchomieniu z opcją (D32 p.2),
  - E6 płatności: `AWAITING_PAYMENT` (`PENDING`, przyszły `due_at`), `PAID`, `UNPAID` (`EXPIRED`), każda z `payments`,
    `winner_id` i najwyższą ofertą.
- Uruchomienie, które coś dodało, zapisuje jedno zdarzenie `SEED_EXECUTED`.
- Uruchomienie: `docker compose run --rm backend node dist/cli/seed-dev.js [--ending-in 5]`.

## 4. Odzyskiwanie konta administratora (ENG-30)

Utracony TOTP: `create-admin --reset-mfa --email <e-mail>` na serwerze (`design/auth.md` §4.10, D6 p.11; zastępuje
ręczny SQL z ENG-30): czyści MFA, unieważnia sesje, zostawia zdarzenie i e-mail. Przejęte konto admina: dodatkowo
`status = 'BLOCKED'` poleceniem SQL z `11-scenariusz-wdrozenia.md`. Wpis w `13` (brak samoobsługowego odzyskiwania).

## 5. Alerty

`HIGH` → e-mail `security-alert` do `SECURITY_ALERT_EMAIL` (przy Mailpit stały adres lokalny) z typem, liczbą zdarzeń, czasem i `requestId`,
bez danych użytkownika; maks. 1 na typ na 10 min. Wysyła zadanie harmonogramu, które co 30 s czyta dziennik (D41, §12).

## 6. Testy

Każda trasa admina bez roli → 403, admin bez MFA → 403 `MFA_REQUIRED`, po `mfa/enable` trasa działa w tej samej
sesji; blokada siebie/innego admina → 403; CLI: hasło z potoku tworzy admina; nieznana flaga albo brak `--email`
→ exit 2; istniejący e-mail → exit 1, rola bez zmian; seed przy `production` i bez `NODE_ENV` → błąd; bez admina →
błąd; brak/słabe `SEED_DEMO_PASSWORD` → błąd; drugie uruchomienie nie zmienia liczby wierszy; błąd w środku części
nie zostawia jej wierszy; `--ending-in` poza zakresem → exit 2.
Macierz testów E3 w §9.

## 7. Zakres E3 i zadania (po /plan-eng-review 2026-12-24)

Zakres z `14` bez cięć: `RolesGuard`, profil, zmiana hasła, wniosek hodowcy, admin: użytkownicy i wnioski,
`seed-dev` część kont, ekrany. Układ plików wg D34 p.5. Kolejność: T1 → T2 → (T3, T4, T5) → (T6, T7, T8) → T9 →
T10 → T11 → T12.

- [x] **T1 (P1)** `RolesGuard`: `backend/src/common/auth/roles.decorator.ts` (`@Roles`, `ALL_ROLES`,
  `@AllowWithoutMfa`), `roles.guard.ts` jako czwarty `APP_GUARD` po `JwtAuthGuard`; pomija `@Public()`; brak
  `@Roles` → 403 `FORBIDDEN`; zła rola → 403 `FORBIDDEN`; admin bez sesji MFA poza wyjątkami → 403 `MFA_REQUIRED`;
  każde 403 → `ACCESS_DENIED` (`WARN`, `user_id`, `details: { route, reason }`). `@Roles(...ALL_ROLES)` na
  `/auth/me`, `/auth/logout`, `/account/mfa/*`; `@AllowWithoutMfa()` na czterech trasach z D34 p.2. Test VX16
  (metadane: sekcja `06` z „(wszystkie: **A**)” daje rolę domyślną) i VE31. Weryfikacja: istniejące e2e E1/E2 zielone.
- [x] **T2 (P2)** `backend/src/auth/step-up.service.ts`: przeniesienie `stepUp` i `settle` z `mfa.service.ts`
  (L197-L227) bez zmiany zachowania; `MfaService` korzysta z nowego serwisu. Weryfikacja: `mfa.e2e-spec.ts` bez zmian.
- [x] **T3 (P2)** `backend/src/common/http/pagination.ts`: DTO `page` (≥ 1, domyślnie 1), stały `pageSize` 20 i
  kształt `{ items, page, pageSize, total }` dla list admina (dwa wywołania w E3, kolejne w E4/E7).
- [x] **T4 (P1)** `PATCH /account/profile` (`auth/account.controller.ts`, `account.service.ts`): `displayName` tym
  samym wzorcem co rejestracja (`DISPLAY_NAME_PATTERN` przeniesiony do `auth.constants.ts`), odpowiedź = obiekt `/me`;
  inne pola w ciele → 400 (V04).
- [x] **T5 (P1)** `POST /account/password`: `StepUpService` (złe `currentPassword` liczone do blokady, blokada z tej
  ścieżki unieważnia wszystkie sesje, D6 p.9), polityka D5 dla `newPassword`, nowy hash, unieważnienie pozostałych
  sesji (bieżąca zostaje z tym samym `mfa`), zdarzenie `PASSWORD_CHANGED`, e-mail `password-changed` w wariancie
  „other sessions”. Limit 5/min/IP. Test VE34.
- [x] **T6 (P1)** `breeder-applications`: `POST /account/breeder-application` (`@Roles('BUYER')`; długości w DTO, opisane w `05` §4:
  `farmName` 3-100, `registryNumber` 3-40, `region` 2-60, `motivation` 20-1000, zwykły tekst; limit 5/min/IP), naruszenie częściowego
  `UNIQUE` (P2002) → 409 `APPLICATION_OPEN`; `GET /account/breeder-application` (`ALL_ROLES`) zwraca ostatni wniosek
  użytkownika albo `null` (tożsamość tylko z sesji, brak `:id`, więc brak IDOR z konstrukcji).
- [x] **T7 (P1)** admin wniosków (`breeder-applications/admin-breeder-applications.controller.ts`): lista
  `?status&page`, `approve`, `reject` z `reason`; reguły §1 (warunkowe `UPDATE`, 409 `APPLICATION_NOT_PENDING`),
  zdarzenie `ADMIN_ACTION`, e-mail `breeder-application-decided` po commicie. Test VE33.
- [x] **T8 (P1)** admin użytkowników (`auth/admin-users.controller.ts`, `AdminAccountsService.block/unblock/list`):
  lista `?q&role&status&page` (szukanie po e-mailu i nazwie, `contains` + `mode: insensitive`, jawne mapowanie bez
  hasha i sekretów MFA, V05), `block` z `reason` (status, `revokeAll(…, 'admin_block')`, `ADMIN_ACTION`, e-mail
  `account-blocked`), `unblock` (reguła `email_verified_at` z §1). Test VE32.
- [x] **T9 (P2)** rejestry: `APPLICATION_NOT_PENDING` (409) w `error-codes.ts`, `06` §1.1 i `frontend/lib/error-messages.ts`
  (VX09); typy zdarzeń `ADMIN_ACTION`, `PASSWORD_CHANGED`, `BREEDER_APPLICATION_SUBMITTED`; szablony `account-blocked`,
  `breeder-application-decided`, wariant `password-changed` (`notifications.md`).
- [x] **T10 (P2)** `backend/src/cli/seed-dev.ts`, część E3 (§3.2) z testem VX03.
- [x] **T11 (P2)** frontend: `/account` (profil), formularz hasła na `/account/security`, `/account/breeder-application`
  (stany z `ui.md` §9), `/admin` → `/admin/users` (do E7), `/admin/users`, `/admin/applications`; po zmianie roli
  odświeżenie `/me`. `/plan-design-review` zrobiony (§11, projekt w `ui.md` §9.1); po kodzie `/design-review` i `/qa`.
  Podzadania:
  - [x] **T11a** `ui.tsx`: `Button` `danger`, `TextArea`, `SelectField`, `StatusBadge`, `Dialog`, `Pagination`,
    `TableScroll`, `RequireRole`; `api-client.ts` metoda `patch`; `lib/format.ts` `formatDateTime`;
    `fieldErrors(fields, overrides)`. Testy Jest: `formatDateTime`, nadpisania komunikatów, `patch` (DR9, DR10, DR14).
  - [x] **T11b** nagłówek wg ról E3, `app/account/layout.tsx` (zakładki), `/account` profil (DR1, DR4).
  - [x] **T11c** formularz hasła na `/account/security` (h2 Password przed MFA); `reload()` po `INVALID_CREDENTIALS`
    także w formularzach MFA tej strony, żeby blokada z D6 p.9 kończyła się na `/login` (DR7).
  - [x] **T11d** `/account/breeder-application`: stany z tabeli `ui.md` §9.1, „Apply again” z poprzednimi wartościami
    (DR4, DR5).
  - [x] **T11e** `/admin` → `/admin/users`; `/admin/users`: filtry w adresie, tabela, modal blokady z tekstem skutków
    E3, odblokowanie (DR2, DR6, DR11-DR13, DR15).
  - [x] **T11f** `/admin/applications`: zakładki statusu, tabela, dialog przeglądu z zatwierdzeniem i odrzuceniem,
    obsługa `APPLICATION_NOT_PENDING` (DR3).
  - [x] **T11g** `pnpm --filter frontend lint`, `typecheck`, `test`; `/design-review` i `/qa` przy 375 i 1280 px
    kontami z `pnpm cli:seed-dev` (stany z tabeli `ui.md` §9.1, BUYER na `/admin/users` bez mignięcia treści).
    Zrobione 2026-12-24 kontami syntetycznymi zamiast seed (hasło seed jest w `.env`): lint, typecheck, testy
    (44/44), `/qa` (3 błędy, `12` §3.3) i `/design-review` (6 ustaleń, `12` §3.4).
- [x] **T12 (P1)** domknięcie: `/review` + `/cso`, `08`, `09` (P60-P62), `fragmenty-kodu.md`, `12`,
  `scenariusz-obrony.md`, `raport.md`, `state.md`, `/document-release`.
  Zrobione 2026-12-24: `/review` (D35, VX17), `/cso --diff` (partial, bez dalszych podatności), dokumentacja
  i `/document-release`; E3 zamknięty.

## 8. Tryby awarii (E3)

| Ścieżka | Realna awaria | Obsługa | Test | Widoczność |
|---|---|---|---|---|
| `RolesGuard` | nowa trasa bez `@Roles` | 403 + `ACCESS_DENIED`; VX16 nie przepuści jej do merge | VX16 | jawny błąd |
| reguła MFA | admin zakleszczony bez dostępu do `mfa/setup` | cztery wyjątki z D34 p.2 | VE31 | - |
| reguła MFA | zapomniany wyjątek otwiera trasę adminowi bez MFA | lista wyjątków porównywana w VX16 | VX16 | - |
| blokada użytkownika | e-mail nie wychodzi (Mailpit/Resend) | `runAfterCommit`, blokada i tak zatwierdzona, `EMAIL_FAILED` | VE32 (mock) | dziennik |
| blokada użytkownika | dwa kliknięcia „Block” | warunkowy `UPDATE`, drugi 200 bez zdarzenia | VE32 | - |
| odblokowanie | konto niepotwierdzone staje się `ACTIVE` | reguła `email_verified_at` | VE32 | - |
| decyzja o wniosku | dwóch adminów naraz | warunkowy `UPDATE`, drugi 409 `APPLICATION_NOT_PENDING` | VE33 | komunikat w UI |
| wniosek | dwa równoległe `POST` | częściowy `UNIQUE`, drugi 409 `APPLICATION_OPEN` | e2e T6 | komunikat w UI |
| zmiana hasła | przejęta sesja zgaduje `currentPassword` | licznik blokady, blokada unieważnia sesje | VE34 | e-mail `account-locked` |
| zmiana hasła | błąd po zmianie hasha, przed unieważnieniem sesji | jedna transakcja, rollback | VE34 | 500 z `requestId` |

Brak trybu awarii bez testu, bez obsługi i niewidocznego jednocześnie.

## 9. Macierz testów E3

| Test | Plik | Asercja |
|---|---|---|
| VX16 | `backend/test/route-inventory.e2e-spec.ts` | każda trasa spoza `@Public()` ma `@Roles`; role = kolumna „Upr.” w `06`; `@AllowWithoutMfa` = 4 trasy z D34 |
| VE31 | `backend/test/roles.e2e-spec.ts` | kupujący na `/admin/users` → 403 `FORBIDDEN` (nie `MFA_REQUIRED`); admin bez MFA: `/admin/users` i `PATCH /account/profile` → 403 `MFA_REQUIRED`, `/auth/me`, `mfa/setup`, `mfa/enable`, `logout` → 2xx; po `enable` w tej samej sesji `/admin/users` → 200; każde 403 zapisuje `ACCESS_DENIED` |
| V02 (E3) | `roles.e2e-spec.ts` | ✘ z `04`: `BREEDER` i `ADMIN` na `POST /account/breeder-application` → 403; `BUYER`/`BREEDER` na `/admin/*` → 403 |
| V20 (E3) | `roles.e2e-spec.ts` | admin bez MFA → 403 `MFA_REQUIRED` na pierwszej trasie admina |
| VE32 | `backend/test/admin-users.e2e-spec.ts` | blokada: sesje celu unieważnione, następne żądanie celu 401, `ADMIN_ACTION`, e-mail; drugie „block” 200 bez zdarzenia; cel admin/sam → 403; zły UUID → 400, nieznany → 404; odblokowanie niepotwierdzonego → `PENDING_VERIFICATION`; `reason` 4 i 501 znaków → 400 |
| VE33 | `backend/test/breeder-applications.e2e-spec.ts` | równoległe `approve` + `reject` → dokładnie jedna 200, druga 409; po zatwierdzeniu następne żądanie ma rolę `BREEDER` bez ponownego logowania; drugi `POST` wniosku → 409; po odrzuceniu nowy wniosek → 201 |
| VE34 | `backend/test/account.e2e-spec.ts` | złe `currentPassword` → 401 liczone do blokady; piąte → blokada i unieważnione wszystkie sesje; poprawna zmiana: inne sesje 401, bieżąca działa, stare hasło nie loguje, e-mail wysłany; słabe `newPassword` → 400 z regułą |
| V04 (E3) | `account.e2e-spec.ts`, `breeder-applications.e2e-spec.ts` | `role`, `status`, `userId` w ciele profilu i wniosku → 400 |
| V05 (E3) | `admin-users.e2e-spec.ts` | klucze elementu listy dokładnie `{ id, email, displayName, role, status, mfaEnabled, createdAt }`; `q=%` nie zwraca wszystkich |
| VX03 | `backend/test/seed-dev.e2e-spec.ts` | odmowa przy `production`, bez admina, słabe hasło; idempotencja części E3 |

## 10. Przegląd /plan-eng-review E3 (2026-12-24)

Cel: ten dokument, `04-rbac.md` i wiersz E3 z `14-plan-implementacji.md`, porównane z kodem E1/E2 na `feat/e2-mfa`
(`e75d163`). Użytkownik był nieobecny i polecił rozstrzygać samodzielnie, wybierając rekomendowane opcje; każda
decyzja poniżej ma odpowiedź „auto (preferencja użytkownika z 2026-12-24)”.

### Ustalenia

Architektura:
- [P1] (9/10) §1 (wcześniej L8-9) i `backend/src/auth/mfa.controller.ts:10` (`@Controller('account/mfa')` bez `@Roles`):
  reguła MFA „trasa z `ADMIN`” odcinała admina bez MFA od `mfa/setup` (zakleszczenie) → R1, D34 p.2.
- [P1] (9/10) `backend/src/auth/auth.controller.ts:109`, `:137` (`logout`, `me` bez `@Public` i bez `@Roles`) wobec
  D14 „brak `@Roles` = 403”: włączenie `RolesGuard` odcina wszystkich od konta → R2, D34 p.1, VX16.
- [P2] (9/10) D14 nadal wymieniało `MfaGuard`, odrzucony w D6 p.8 → poprawione w `decisions.md`.
- [P1] (8/10) `06` §6 `unblock` → zawsze `ACTIVE`; `schema.prisma:128-129` (`status`, `emailVerifiedAt`) pozwala
  odróżnić konto niepotwierdzone → R3, P61.
- [P2] (8/10) §2 skutki blokady zależne od aukcji i płatności, których w E3 nie ma → R4 (rozłożenie na E3/E4/E6).
- [P2] (8/10) decyzje o wniosku bez reguły współbieżności i kodu błędu → R7, `APPLICATION_NOT_PENDING`.
- [P2] (8/10) blokada/odblokowanie bez reguł idempotencji, 404 i 400 → R8.

Jakość kodu:
- [P2] (8/10) `backend/src/auth/mfa.service.ts:197-227` (`stepUp`, `settle` prywatne) potrzebne też zmianie hasła →
  R9, `step-up.service.ts` (dwa wywołujące, ten sam kontrakt: hasło, `LockoutService.attempt`, unieważnienie sesji
  przy blokadzie).
- [P2] (7/10) dwie listy admina z tym samym kształtem stronicowania (`06` §6) → R10, `common/http/pagination.ts`.
- [P2] (8/10) §2 „e-mail” przy blokadzie bez szablonu w `notifications.md` → R5, `account-blocked`.
- [P2] (7/10) `backend/src/mail/mail.templates.ts:37-40` „every session was signed out” nie pasuje do zmiany hasła,
  która zostawia bieżącą sesję → R6, wariant szablonu.
- [P2] (9/10) §6 opisywał test CLI z flagą `--password-stdin`, której nie ma (D13 p.5) → poprawione.
- [P3] (8/10) `ui.md` §5: `/admin` → `/admin/reports`, które powstaje w E7 → do E7 `/admin/users`.

Testy: 8 luk (VX16, VE31-VE34, V02/V04/V05 w części E3, VX03), macierz w §9, artefakt testów dla `/qa`:
`~/.gstack/projects/GolabEx/lukas-feat-e2-mfa-eng-review-test-plan-20261224-142711.md`.

Wydajność: brak ustaleń. Lista użytkowników sortuje po `created_at` bez indeksu i szuka `ILIKE` bez trigramów;
skala projektu to dziesiątki do setek kont (skala produkcyjna nieznana), więc pełny skan jest akceptowalny.
Wnioski mają indeks `(status, created_at)` (`schema.prisma:233`).

Zewnętrzny głos: Codex niezainstalowany; natywny recenzent (agent Plan) nie oddał pełnego raportu w 5 minut i został
zatrzymany. Brak zewnętrznego pokrycia (nie liczy się jako czysty przegląd).

### Przepływ `RolesGuard` (D34)

```
żądanie → IpThrottlerGuard → OriginGuard → JwtAuthGuard ─┬─ @Public() ─────────────────────────────→ kontroler
                                                          └─ sesja OK → RolesGuard
                                                                          │ brak @Roles ────────→ 403 FORBIDDEN + ACCESS_DENIED
                                                                          │ rola ∉ @Roles ──────→ 403 FORBIDDEN + ACCESS_DENIED
                                                                          │ ADMIN ∧ ¬mfa ∧ ¬@AllowWithoutMfa
                                                                          │                ────→ 403 MFA_REQUIRED + ACCESS_DENIED
                                                                          └─ w pozostałych przypadkach → kontroler
```

### Co już istnieje (ponowne użycie)

`LockoutService.attempt()` (D33) i `SessionsService.revokeAll(userId, reason, tx)` (`sessions.service.ts:96`) dla
zmiany hasła i blokady; `AdminAccountsService` (`--reset-mfa`) rozszerzany o blokowanie; `runAfterCommit` dla
e-maili; `SecurityEventsService.record`; częściowy `UNIQUE` na wnioskach (`schema.prisma:232`) zamiast sprawdzania
w kodzie; `route-inventory.e2e-spec.ts` (parser `06`) rozszerzany o VX16; `DISPLAY_NAME_PATTERN` z rejestracji.

### Poza zakresem E3

- Blokowanie aukcji użytkownika przy blokadzie konta: E4 (tabela aukcji bez kodu w E3).
- Wygaszanie płatności przy blokadzie konta: E6 (Stripe `sessions.expire`).
- Trasy admina aukcji, zgłoszeń i dziennika: E4, E7.
- `UserThrottlerGuard`: E4/E5 (pierwsze trasy ofert, uploadu i zgłoszeń).
- Lista sesji i zdalne wylogowanie (ENG-41): dalej `PROPOSED` w `13`.

### Równoległość

Implementacja sekwencyjna: T1 (guard) zmienia wszystkie kontrolery i jest warunkiem testów pozostałych zadań, T2-T8
dotykają głównie modułu `auth`. Po T1 można równolegle prowadzić T6-T7 (`breeder-applications/`) i T4-T5, T8
(`auth/`); T11 (frontend) po T9. Pasy: A: T1 → T2 → T4 → T5 → T8 (auth/); B: T3 → T6 → T7 (common/http,
breeder-applications/), start po T1; potem T9 → T10 → T11 → T12.

## Decision ledger

Scope record: feature answers: brak cięć (auto); structure: B „Smaller arrangement” (auto, D34 p.5: bez `users/`
i `admin/`, logika w modułach domeny); accepted scope: wiersz E3 z `14` w układzie D34; pending remedies: none.

| ID | Wybór | Decyzja | Odpowiedź | Zakres |
|---|---|---|---|---|
| R1 | zasięg reguły MFA admina | po roli użytkownika na każdej trasie z `@Roles`, cztery wyjątki `@AllowWithoutMfa` | auto (rekomendowane A) | D34 p.2, T1, VE31 |
| R2 | trasy E1/E2 bez `@Roles` | jawne `ALL_ROLES` + test metadanych | auto (A) | D34 p.1, p.4, T1, VX16 |
| R3 | odblokowanie konta niepotwierdzonego | `PENDING_VERIFICATION` | auto (A) | §1, T8, VE32, P61 |
| R4 | skutki blokady bez aukcji i płatności | E3: status, sesje, zdarzenie, e-mail; E4 aukcje; E6 płatności | auto (A) | §2, `14` E4/E6 |
| R5 | e-mail o blokadzie | szablon `account-blocked` bez uzasadnienia | auto (A) | T9 |
| R6 | tekst `password-changed` | wariant „other sessions” | auto (A) | T5, T9 |
| R7 | współbieżne decyzje o wniosku | warunkowy `UPDATE`, 409 `APPLICATION_NOT_PENDING` | auto (A) | §1, T7, VE33 |
| R8 | idempotencja i błędy blokady | 200 bez skutków przy powtórce, 403 dla admina, 404, 400 | auto (A) | §1, T8, VE32 |
| R9 | potwierdzenie hasłem w dwóch miejscach | `StepUpService` | auto (A) | D34 p.5, T2 |
| R10 | stronicowanie list admina | wspólny `pagination.ts` | auto (A) | T3 |

State wszystkich: approved. Approval readiness: PASS (R1-R10, scope record; odpowiedzi: preferencja użytkownika
z 2026-12-24 „bierz rekomendowane”).

## 11. Przegląd /plan-design-review T11 (2026-12-24)

Cel: T11 z §7 wobec `ui.md` §5, §6, §9-§11, `06` §3 i §6 oraz frontendu E1/E2 (`site-header.tsx`, `ui.tsx`,
`account/security/page.tsx`, `auth-context.tsx`, `field-messages.ts`). Brak `DESIGN.md`; system projektu to `ui.md`
§1-§4 (tokeny w `globals.css`). Generator makiet gstack bez klucza OpenAI, więc przegląd tekstowy, bez makiet.
Zewnętrzne głosy pominięte (Codex niezainstalowany, agenty tylko na prośbę użytkownika). Wszystkie decyzje: „auto
(preferencja użytkownika z 2026-12-24, rekomendowana opcja)”. Zastosowana wcześniejsza lekcja
`admin-mfa-rule-exemptions`: admin bez MFA nadal widzi tylko `/account/security` (bramka bez zmian).

Ocena wstępna: 4/10. T11 to jedna linia listy tras; `ui.md` opisuje trasy, stany wniosku i modal, ale nie układ
ekranów admina, stanów list, komponentów tabeli/dialogu ani komunikatów pól.

| Przejście | Przed | Po | Ustalenia → decyzje |
|---|---|---|---|
| 1 Architektura informacji | 4 | 9 | brak nawigacji konta i ról E3 (nagłówek ma tylko „Security”) → DR1; brak hierarchii ekranów admina → DR2; motywacja 1000 znaków w liście → DR3 |
| 2 Stany | 3 | 9 | brak ładowania, pustych, błędów i sukcesów dla 11 akcji → DR4; jednorazowy komunikat „You're now a breeder” bez ekranu docelowego w E3 → DR5; blokada przy zmianie hasła z D6 p.9 zostawia stronę w stanie zalogowanym → DR7 |
| 3 Podróż | 5 | 9 | tekst skutków blokady w §9 obiecuje blokadę aukcji i wygaszanie płatności, których w E3 nie ma (zaufanie) → DR6; storyboard w `ui.md` §9.1 |
| 4 Ryzyko szablonowości | 6 | 9 | tryb OPERATE; ryzyko kart zamiast tabel i odznak tylko kolorem → DR8; twarde odrzucenia: brak po DR3/DR8 |
| 5 System projektu | 5 | 9 | `ui.tsx` bez `danger`, textarea, select, dialogu, tabeli; `RequireRole` z §5 nie istnieje → DR9; `field-messages.ts` ma tekst o nazwie wyświetlanej dla każdego `matches` → DR10 |
| 6 Responsywność i a11y | 4 | 9 | tabele i filtry przy 375 px, dialog, ogłaszanie wyników, focus po akcjach → DR11, DR12 |
| 7 Decyzje otwarte | - | - | 3 rozstrzygnięte (DR13-DR15), 0 odłożonych |

Litmus (OPERATE): marka w pierwszym ekranie TAK (znak w nagłówku); jeden punkt uwagi TAK (h1 + tabela); czytelne po
nagłówkach TAK; jedna rola sekcji TAK; karty potrzebne NIE (brak kart); ruch poprawia hierarchię NIE DOTYCZY (brak
ruchu poza §2); bez cieni dalej porządnie TAK (cień tylko dialog).

Rejestr decyzji projektu UI:

| ID | Wybór | Decyzja | Odpowiedź |
|---|---|---|---|
| DR1 | nawigacja i układ konta | nagłówek wg ról E3 z „Account”; `account/layout.tsx` z zakładkami Profile/Security/Breeder application | auto (A) |
| DR2 | hierarchia ekranów admina | h1, filtry, licznik `role="status"`, tabela, stronicowanie | auto (A) |
| DR3 | lista wniosków | tabela + dialog przeglądu z pełną treścią i decyzją (zamiast kart albo rozwijanych wierszy) | auto (A) |
| DR4 | stany | tabela stanów w `ui.md` §9.1 | auto (A) |
| DR5 | „You're now a breeder” | w E3 stały stan `APPROVED` na stronie wniosku; jednorazowy baner z „List your first pigeon” w E4, gdy jest dokąd prowadzić | auto (A) |
| DR6 | tekst skutków blokady | tylko skutki zrealizowane w danym etapie | auto (A) |
| DR7 | formularz hasła | bez pola powtórzenia; po `INVALID_CREDENTIALS` `reload()` (także formularze MFA) | auto (A) |
| DR8 | odznaki i tabele | pigułka z tekstem i tokenem koloru, tabele zamiast kart | auto (A) |
| DR9 | komponenty | rozszerzenie `ui.tsx`, natywny `<dialog>`, `RequireRole`, bez bibliotek | auto (A) |
| DR10 | komunikaty pól | nadpisania per formularz kluczowane polem + limity w atrybutach | auto (A) |
| DR11 | responsywność | filtry w kolumnie poniżej `md`, tabele przewijane, dialog na szerokość ekranu | auto (A) |
| DR12 | dostępność | caption, `scope`, nazwy akcji z e-mailem, `role="status"`, powrót focusu | auto (A) |
| DR13 | filtry | stan w adresie, wysyłka przyciskiem/Enterem, reset strony, cofnięcie z pustej strony | auto (A) |
| DR14 | daty | `formatDateTime` `en-GB` ze strefą, test | auto (A) |
| DR15 | 403 w panelu | `FORBIDDEN` → `reload()` | auto (A) |

Poza zakresem (świadomie): jednorazowy baner hodowcy (E4, DR5); linki Reports/Auctions/Events (E4/E7); sortowanie
kolumn (serwer sortuje od najnowszych); akcje zbiorcze; strona szczegółów użytkownika i link do jego wniosku; odświeżanie
list na żywo; makiety graficzne (brak klucza generatora, `/design-review` po kodzie sprawdza żywe ekrany).

Co już istnieje: tokeny i fonty (`globals.css`, `layout.tsx`), `Button`/`TextField`/`Notice`/`FailureNotice`/`AuthCard`
(`ui.tsx`), `useSubmit` z niekontrolowanymi formularzami (§6), `AuthProvider` z `reload` przy focusie okna,
`AdminMfaGate`, `api-client` z odświeżeniem tokenu, `codeToMessage` (VX09), komponenty MFA na `/account/security`.

TODOS.md: brak pliku i brak długu do odłożenia (wszystkie poprawki w T11a-T11g).

```
+====================================================================+
|         DESIGN PLAN REVIEW — COMPLETION SUMMARY                    |
+====================================================================+
| System Audit         | brak DESIGN.md (system: ui.md §1-§4), UI: 6 ekranów |
| Step 0               | 4/10, wszystkie 7 przejść                    |
| Pass 1  (Info Arch)  | 4/10 → 9/10 after fixes                      |
| Pass 2  (States)     | 3/10 → 9/10 after fixes                      |
| Pass 3  (Journey)    | 5/10 → 9/10 after fixes                      |
| Pass 4  (AI Slop)    | 6/10 → 9/10 after fixes                      |
| Pass 5  (Design Sys) | 5/10 → 9/10 after fixes                      |
| Pass 6  (Responsive) | 4/10 → 9/10 after fixes                      |
| Pass 7  (Decisions)  | 3 resolved, 0 deferred                       |
+--------------------------------------------------------------------+
| NOT in scope         | written (7 items)                            |
| What already exists  | written                                      |
| TODOS.md updates     | 0 items proposed                             |
| Approved Mockups     | 0 generated, 0 approved (brak klucza)        |
| Decisions made       | 15 added to plan                             |
| Decisions deferred   | 0                                            |
| Overall design score | 3/10 → 9/10                                  |
+====================================================================+
```

Żadne przejście nie ma 10, bo bez makiet układ jest opisany, nie pokazany; `/design-review` (T11g) to zamyka.

## 12. Plan E7: moderacja i dziennik (/plan-eng-review 2026-12-25)

Zakres: `14` wiersz E7. Decyzje: D41 (alerty), D42 (blokowanie aukcji, zgłoszenia). Bez zmian schematu bazy i bez nowych
zależności. Rekomendowane opcje przyjęte bez pytań (preferencja użytkownika z 2026-12-24).

### 12.1. Ustalenia

- [P1] (9/10) `payments/payment-expiry.service.ts`: `close()` i wybór kandydatów wymagają `AWAITING_PAYMENT`, więc płatność zablokowanej
  aukcji zostałaby `PENDING` na zawsze. → **M1**, T1.
- [P1] (9/10) `payments/stripe-webhook.service.ts`: zapłata na zablokowanej aukcji daje `PAID_AFTER_EXPIRY`, ale płatność zostaje `PENDING`. → **M1**, T1.
- [P1] (9/10) `auctions/seller-block.ts` obejmuje tylko `ACTIVE`: zwycięzca może dalej płacić zablokowanemu sprzedawcy. → **M2**, T1.
- [P1] (8/10) §5: alert wysyłany z miejsca zapisu omija CLI, zgłasza zapisy wycofane i tworzy cykl modułów. → **M3**, T4.
- [P1] (8/10) `mail/mail.service.ts`: wspólny dzienny budżet pozwala wyciszyć alerty, wyczerpując go innymi e-mailami. → **M4**, T4.
- [P2] (9/10) §2: odblokowanie aukcji zablokowanego sprzedawcy wystawiłoby ją z powrotem. → **M5**, T1.
- [P2] (9/10) zakończone aukcje są publiczne, a stan `BLOCKED` był przewidziany tylko z `ACTIVE` i `AWAITING_PAYMENT`. → **M6**, T1.
- [P2] (8/10) kilka zgłoszeń jednej aukcji: po blokadzie pozostałe wisiałyby jako `OPEN`. → **M7**, T2.
- [P2] (8/10) zgłoszenie i blokada w tej samej chwili: zgłoszenie mogłoby powstać na aukcji już zablokowanej. → **M7**, T2.
- [P2] (8/10) `note` z decyzji trafia do sprzedawcy jako powód: interfejs musi to powiedzieć, a tożsamość zgłaszającego nie może wyciec. → **M8**, T2, T6.
- [P2] (8/10) zwycięzca zablokowanej aukcji widzi na `/account/won` „expired” i link do 404. → **M9**, T3.
- [P2] (7/10) `SecurityEventType` to sam typ; filtr `type` potrzebuje listy w czasie działania. → T5.
- [P3] (8/10) limit 10/dobę jest w pamięci procesu (SD22). Restart go zeruje; jedno otwarte zgłoszenie na aukcję pilnuje baza.

### 12.2. Decyzje

| ID | Decyzja | Odrzucone |
|---|---|---|
| M1 | wygaszanie obejmuje aukcje `BLOCKED`; webhook na zablokowanej zamyka płatność jako `EXPIRED` + `HIGH` | Stripe przed blokadą; płatność `PENDING` bez końca |
| M2 | blokada konta sprzedawcy obejmuje `AWAITING_PAYMENT` | osobna blokada każdej aukcji ręcznie |
| M3 | alerty z odczytu dziennika co 30 s (D41) | wysyłka w `record()`; `NOTIFY` |
| M4 | alert poza dziennym budżetem, z własnym limitem | wspólny budżet |
| M5 | odblokowanie wymaga aktywnego konta sprzedawcy, wiersz konta `FOR SHARE` | sama kontrola `ends_at` |
| M6 | blokować można każdą aukcję publiczną | tylko dwa stany |
| M7 | blokada zamyka wszystkie otwarte zgłoszenia; zgłoszenie bierze aukcję `FOR SHARE` | ręczne zamykanie każdego |
| M8 | `note` = powód widoczny dla sprzedawcy, opisany przy polu; e-mail i widok sprzedawcy bez śladu zgłoszenia | dwa pola |
| M9 | `GET /account/won` dostaje `auctionBlocked` | dostęp zwycięzcy do zablokowanej strony |

### 12.3. Zadania

- [x] **T1 (P1)** `AuctionModerationService` (blokada, odblokowanie, skutki po commicie), blokada konta przez ten sam kod, wygaszanie i webhook dla
  `BLOCKED`, e-mail `auction-blocked`. Pliki: `auctions/auction-moderation.service.ts`, `auctions/admin-auctions.controller.ts`,
  `auth/admin-accounts.service.ts`, `payments/*`, `mail/*`. Testy: VE38, VE39, VE40, VE44.
- [x] **T2 (P1)** moduł `reports`: zgłoszenie, lista, decyzja. Testy: VE41, VE42.
- [x] **T3 (P1)** odczyt: `blockedReason` dla właściciela (DE15), `auctionBlocked` w `/account/won`. Testy: VE38, VE40.
- [x] **T4 (P1)** `SecurityAlertsService`, szablon `security-alert`, zadanie harmonogramu. Testy: VE43.
- [x] **T5 (P1)** `GET /admin/security-events` z filtrami. Testy: VX26, V37.
- [x] **T6 (P1)** `/plan-design-review` ekranów: zgłoszenia, dziennik, blokada, okno zgłoszenia.
- [x] **T7 (P1)** frontend.
- [x] **T8 (P1)** `/qa`, `/design-review`, `/review`, `/cso`, dokumentacja (`12`, `08`, `09`, `13`, `fragmenty-kodu.md`, raport).

Równoległość: T4 i T5 nie dotykają plików T1-T3. T2 potrzebuje T1. Jedna osoba: T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8.

### 12.4. Przepływ i macierz testów

```
POST /admin/auctions/:id/block                                       TESTY
 ├─ 401 / 403 rola / 403 bez MFA / 400 powód, UUID                   e2e V02, VX16, VE38
 ├─ nie ma ► 404 / DRAFT, CANCELLED ► 409 NOT_BLOCKABLE              e2e VE38
 ├─ już BLOCKED ► 200 bez zdarzenia i e-maila                        e2e VE38
 ├─ ACTIVE ► BLOCKED + rewizja + zdarzenie + broadcast + e-mail      e2e VE38
 │    └─ oferta w tej samej chwili ► jedna kolejność, bez 500        e2e VE44
 ├─ AWAITING_PAYMENT ► płatność EXPIRED, sesja zamknięta             e2e VE40
 │    ├─ Stripe nie działa ► aukcja i tak BLOCKED, następny przebieg e2e VE40
 │    └─ sesja complete ► webhook: PAID_AFTER_EXPIRY + EXPIRED       e2e VE40
 └─ PAID ► BLOCKED, płatność PAID bez zmian                          e2e VE40
POST /admin/auctions/:id/unblock
 ├─ przed końcem ► ACTIVE, ends_at bez zmian                         e2e VE39
 ├─ po końcu ► 409 / konto sprzedawcy BLOCKED ► 409                  e2e VE39
 └─ nie BLOCKED ► 200 bez zdarzenia                                  e2e VE39
POST /auctions/:id/reports
 ├─ 401 / 403 admin / 404 ukryta / 409 własna                        e2e V02, VE41
 ├─ OTHER bez opisu, znaki sterujące, za długi ► 400                 e2e VE41
 ├─ drugie otwarte ► 409, także dwa równoległe                       e2e VE41
 └─ 11. w dobie ► 429                                                e2e VE41
POST /admin/reports/:id/resolve
 ├─ DISMISS ► tylko to zgłoszenie, aukcja bez zmian                  e2e VE42
 ├─ BLOCK_AUCTION ► aukcja BLOCKED, wszystkie otwarte zamknięte      e2e VE42
 └─ dwie decyzje naraz ► jedna 200, druga 409 REPORT_NOT_OPEN        e2e VE42
alerty co 30 s
 ├─ HIGH ► jeden e-mail; drugi typu w 10 min ► czeka na następny     e2e + unit VE43
 ├─ transakcja wycofana ► brak e-maila                               e2e VE43
 └─ budżet wyczerpany ► alert i tak wychodzi                         unit VE43
GET /admin/security-events
 ├─ filtry, zakres dat, stronicowanie                                e2e VX26
 └─ zły typ, data, UUID ► 400                                        e2e VX26
```

### 12.5. Tryby awarii

| Ścieżka | Awaria | Obsługa | Test | Kto co widzi |
|---|---|---|---|---|
| blokada | Stripe nie działa | aukcja zablokowana, płatność w następnym przebiegu | VE40 | admin: zablokowana |
| blokada | zwycięzca właśnie zapłacił | `PAID_AFTER_EXPIRY`, alert, zwrot ręczny (SD17) | VE40 | kupujący: „removed by a moderator” |
| blokada | wiersz aukcji zajęty > 2 s | 503 `SERVICE_BUSY` | istniejący V23 (wspólny kod) | „Service is busy” |
| e-mail | transport nie działa | `EMAIL_FAILED`, blokada zostaje | VE14 | powód na stronie aukcji |
| alert | transport nie działa | `EMAIL_FAILED`; zdarzenie zostaje w dzienniku (SD04) | VE43 | panel Events |
| alert | restart backendu | możliwy powtórzony alert (SD42) | - | drugi e-mail |

Luk krytycznych: 0.

### 12.6. Co już istnieje

Tabele `reports`, `security_events` i ich indeksy (E0a), `lockingTransaction`, `lockActiveAccount`, `UserThrottlerGuard`, `ReasonDto`,
`IdParamDto`, `pageWindow`/`toPage`, `AfterCommit`, `RealtimeService.auctionBlocked`, `PaymentExpiryService`, harmonogram D40; frontend:
`AdminList`, dialog z powodem, `useSubmit`, `usePagedList`.

### 12.7. Poza zakresem

Powiadomienie zgłaszającego o wyniku; odwołanie sprzedawcy w aplikacji; zgłaszanie użytkowników; eksport dziennika i SIEM (SD istniejące);
retencja 90 dni (E8); automatyczne zwroty (SD17); przesunięcie `ends_at` o czas blokady.

## 13. Przegląd /plan-design-review T6 (2026-12-25)

Cel: ekrany E7 (§12) wobec `ui.md` §5-§11 i istniejących ekranów admina. Brak `DESIGN.md`; system projektu to `ui.md` §1-§4. Bez makiet (generator gstack bez klucza OpenAI)
i bez zewnętrznych głosów (Codex niezainstalowany, agenty tylko na prośbę użytkownika). Decyzje: „auto, opcja rekomendowana” (preferencja użytkownika z 2026-12-24).
Ocena wstępna: 4/10, bo §12 wymieniał ekrany, ale nie ich układ, teksty ani stany.

| Przejście | Przed | Po | Ustalenia → decyzje |
|---|---|---|---|
| 1 Architektura informacji | 5 | 9 | brak kolejności kolumn i miejsca decyzji → DR16; gdzie admin blokuje aukcję → DR19 |
| 2 Stany | 3 | 9 | brak stanów pustych, błędów i sukcesów → tabela stanów w `ui.md` §9.2 |
| 3 Podróż | 4 | 9 | zgłaszający nie wie, czy sprzedawca go zobaczy → DR22; zwycięzca ma martwy link → DR25; powód trafia do sprzedawcy → DR17 |
| 4 Ryzyko szablonowości | 7 | 9 | tryb OPERATE; kafelki ze statystykami dziennika odrzucone; twarde odrzucenia: brak |
| 5 System projektu | 6 | 9 | bez nowych komponentów poza blokiem akcji i dialogiem zgłoszenia → DR19, DR23 |
| 6 Responsywność i a11y | 5 | 9 | długie JSON-y, filtry dat, focus po wysłaniu → DR20, DR21, DR23 |
| 7 Decyzje otwarte | - | - | 11 rozstrzygniętych, 0 odłożonych |

Litmus (OPERATE): marka TAK (nagłówek); jeden punkt uwagi TAK (h1 i tabela); czytelne po nagłówkach TAK; jedna rola sekcji TAK; karty NIE (brak); ruch NIE DOTYCZY; bez cieni TAK.

| ID | Wybór | Decyzja | Odrzucone |
|---|---|---|---|
| DR16 | lista zgłoszeń | zakładki statusu i tabela, decyzja w dialogu, jak wnioski hodowców | osobna strona zgłoszenia |
| DR17 | jedno pole, dwa znaczenia | etykieta zależna od akcji: „administrators only” albo „sent to the seller” z ostrzeżeniem o zgłaszającym | wspólna etykieta „Note” |
| DR18 | skutki blokady | tekst zależny od statusu aukcji | jeden ogólny tekst |
| DR19 | miejsce blokady | ten sam blok na stronie aukcji i w historii | tylko w tabeli aukcji (decyzja bez obejrzenia treści) |
| DR20 | typ zdarzenia | nazwa z kodu, zgodność z API sprawdza test | 32 tłumaczenia, które rozjadą się z e-mailem i dokumentacją |
| DR21 | szczegóły | natywne `<details>` z JSON-em jako tekst | dialog na każdy wiersz |
| DR22 | tożsamość zgłaszającego | zdanie w dialogu, zanim ktoś wyśle | brak informacji |
| DR23 | po wysłaniu | przycisk zastąpiony podziękowaniem, focus na nim | dialog z drugim ekranem |
| DR24 | powód u sprzedawcy | w tym samym miejscu, w którym były akcje właściciela | tylko e-mail |
| DR25 | wygrana zablokowana | bez linku, „Cancelled” i zdanie | „Unpaid” z linkiem do 404 |
| DR27 | odwracalność (z `/review`) | dialog blokady mówi, że zakończonej aukcji nie da się odblokować | ostrzeżenie dopiero po fakcie |
| DR26 | czas oczekiwania | `FailureNotice` podaje minuty albo godziny powyżej 2 min / 2 h | „about 86000 s” |

Zadania T7: **a** modele, komunikaty kodów, nawigacja, przekierowanie, `unblocked` w historii, DR26; **b** `/admin/reports`; **c** blok moderacji na obu stronach, DR24; **d** `/admin/events`;
**e** zgłoszenie aukcji; **f** `/account/won` (DR25) i tekst blokady konta (D42 p.5).

Poza zakresem: statystyki dziennika, eksport, automatyczne odświeżanie, link do zdarzeń z listy użytkowników, licznik otwartych zgłoszeń w nagłówku, odwołanie sprzedawcy.
Co już istnieje: `admin-list.tsx`, `ui.tsx` (Dialog, TableScroll, StatusBadge, TextArea, SelectField), `usePagedList`, `useSubmit`, `reason.ts`, `list-query.ts`, `RequireRole`.

## Design Review Completion Summary

```
| System Audit         | brak DESIGN.md (system: ui.md §1-§4), UI: 2 nowe ekrany, 4 zmienione |
| Step 0               | 4/10, wszystkie 7 przejść                    |
| Pass 1  (Info Arch)  | 5/10 → 9/10 after fixes                      |
| Pass 2  (States)     | 3/10 → 9/10 after fixes                      |
| Pass 3  (Journey)    | 4/10 → 9/10 after fixes                      |
| Pass 4  (AI Slop)    | 7/10 → 9/10 after fixes                      |
| Pass 5  (Design Sys) | 6/10 → 9/10 after fixes                      |
| Pass 6  (Responsive) | 5/10 → 9/10 after fixes                      |
| Pass 7  (Decisions)  | 11 resolved, 0 deferred                      |
| Approved Mockups     | 0 generated (brak klucza)                    |
| Overall design score | 3/10 → 9/10                                  |
```

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | - | - |
| Outside Review | codex (`/plan-eng-review` outside voice) | Independent 2nd opinion | 3 | unavailable | Codex niezainstalowany; natywny recenzent bez raportu w 5 min |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 3 | clean (E7 PLAN) | E3: 21 issues; E7: 13 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 2 | clean (E7 PLAN) | T11: 3/10 → 9/10, 15 decyzji; E7: 3/10 → 9/10, 11 decyzji |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | - | - |

- **OUTSIDE COVERAGE:** eng: codex, plan-review, unavailable (CLI niezainstalowany, fallback natywny przerwany po 5 min), brak ustaleń; design: pominięte (Codex niezainstalowany, agenty tylko na prośbę użytkownika), brak zewnętrznego pokrycia.
- **VERDICT:** ENG REVIEW E7 CLEAR (13 ustaleń → M1-M9, D41, D42, T1-T8); DESIGN REVIEW E7 CLEAR (DR16-DR26, `ui.md` §9.2); frontend T7 gotowy do implementacji. Wcześniej: ENG REVIEW E3 ukończony (21 ustaleń → R1-R10, D34, T1-T12; backend T1-T10 zrobiony). DESIGN REVIEW T11 CLEAR (15 decyzji DR1-DR15, projekt w `ui.md` §9.1) — T11 gotowe do implementacji (T11a-T11g).

NO UNRESOLVED DECISIONS

