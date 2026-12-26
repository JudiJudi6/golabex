# Design: uwierzytelnianie, sesje, MFA

Status: E1 ZROBIONE na gałęzi `feat/e1-auth` (stan faktyczny i różnice wobec projektu: §9); E2 (MFA) ZROBIONE na gałęzi `feat/e2-mfa` po /plan-eng-review, /qa, /review i /cso 2026-12-24 (§4.2-§4.10, rejestr M1-M4 i ustalenia A1-A5, Q1-Q3 na końcu pliku; poprawki z /cso: D33). Decyzje: D3, D4, D5, D6, D13, D15, D19, D22, D29,
D30. Zagrożenia: T01-T07, T31, T33, T35.

## 1. Stałe (`backend/src/auth/auth.constants.ts`)

| Stała | Wartość |
|---|---|
| `ACCESS_TOKEN_TTL` | 15 min |
| `SESSION_TTL` | 7 dni od zalogowania, bezwzględnie (rotacja refresh nie wydłuża sesji) |
| `MFA_CHALLENGE_TTL` | 5 min |
| `EMAIL_VERIFICATION_TTL` | 24 h |
| `PASSWORD_RESET_TTL` | 30 min |
| `PASSWORD_MIN_LENGTH` / `MAX` | 12 / 128 |
| `PASSWORD_EMAIL_LOCAL_PART_MIN` | 4 (krótsza część lokalna nie jest sprawdzana, R4) |
| `MAX_FAILED_LOGINS` | 5 w oknie 15 min |
| `LOCKOUT_DURATION` | 15 min |
| `ARGON2` | `{ type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }` |
| `ARGON2_MAX_CONCURRENCY` / `ARGON2_MAX_QUEUE` | 2 / 50 (przepełnienie → 503 `SERVICE_BUSY`) |
| `TOKEN_BYTES` | 32 |
| `RECOVERY_CODES_COUNT` | 10 |
| `RECOVERY_CODE_FORMAT` | 4 grupy po 5 znaków base32 (`xxxxx-xxxxx-xxxxx-xxxxx`, 100 bitów) |
| `PENDING_ACCOUNT_RETENTION` | 7 dni (skrypt konserwacyjny, D15 p.6) |
| `JWT_ISSUER` / `JWT_AUDIENCE` / `MFA_CHALLENGE_AUDIENCE` | `golabex` / `golabex-api` / `golabex-mfa` |

## 2. Ciasteczka

| Nazwa | Zawartość | Atrybuty |
|---|---|---|
| `__Host-gx_access` | JWT sesji | `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=900` |
| `__Secure-gx_refresh` | losowy token 32 B (base64url) | `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age` = czas do końca sesji (≤ 604800) |
| `__Host-gx_mfa` | JWT wyzwania MFA (`aud=golabex-mfa`, `sub`) | `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=300` |

## 3. Reguły przekrojowe (przegląd Eng)

1. **Jednorazowe sekrety i liczniki: jedno warunkowe zapytanie z kontrolą liczby wierszy** (ENG-3). Bez wspólnego
   helpera, wzorzec stosowany wprost w każdym miejscu:
   - refresh token, token weryfikacji i resetu: `UPDATE … SET used_at = now() WHERE id = $1 AND used_at IS NULL`,
     0 wierszy = token już zużyty,
   - kod zapasowy: to samo z `AND user_id = $u`,
   - krok TOTP: `UPDATE users SET mfa_last_step = $s WHERE id = $u AND (mfa_last_step IS NULL OR mfa_last_step < $s)`,
   - licznik prób: `UPDATE users SET failed_login_count = CASE WHEN failed_login_window_start < now() - interval
     '15 minutes' OR failed_login_window_start IS NULL THEN 1 ELSE failed_login_count + 1 END, failed_login_window_start
     = CASE … THEN now() ELSE failed_login_window_start END … RETURNING failed_login_count`.
   Odczyt, a potem zapis w osobnym zapytaniu, pozwala dwóm równoległym żądaniom zużyć ten sam token.
2. **Zapisy ścieżki odrzucenia commitowane osobno, przed zwróceniem błędu** (ENG-4): licznik prób, `locked_until`,
   `LOGIN_FAILED`, `ACCOUNT_LOCKED`, `MFA_FAILED`. Wyjątek rzucony z wnętrza transakcji wycofałby też licznik, a wtedy
   blokada konta nigdy by nie zadziałała.
3. **E-maile przez `runAfterCommit`, bez czekania przed odpowiedzią** (ENG-10, ENG-22): czas odpowiedzi nie zależy od
   wysyłki, więc nie zdradza, czy konto istnieje.
4. **Argon2 przez semafor procesu** (ENG-16): najwyżej 2 hashe naraz, kolejka do 50; zalew logowań nie głodzi puli
   wątków libuv, z której korzysta całe API.
5. **Kontrakt `runAfterCommit` przy Prismie** (przegląd E1, A3): Prisma nie ma haka „po commicie”, więc callback
   `$transaction` zwraca wynik razem z listą zadań po commicie, a serwis wywołuje `runAfterCommit(task)` dopiero po
   `await prisma.$transaction(...)`. Wywołanie wewnątrz callbacku jest błędem (e-mail poszedłby mimo rollbacku). Test:
   transakcja rzucająca po zaplanowaniu zadania → mock maila nie wywołany.
6. **Zdarzenie sukcesu w tej samej transakcji co skutek** (przegląd E1, C1): `LOGIN_SUCCESS`, `EMAIL_VERIFIED`,
   `PASSWORD_RESET`, `REGISTER` zapisywane w transakcji, która tworzy sesję albo zmienia konto; błąd zapisu zdarzenia
   wycofuje operację (D19 p.5: operacja chroniona kończy się odmową). Zdarzenia ścieżki odrzucenia zgodnie z 3.2.
7. **Następca refresh tokenu bez nowej kolumny** (przegląd E1, A5): łańcuch tokenów sesji jest liniowy (warunkowe
   zużycie, 3.1), więc „następca był użyty” = w tej samej sesji istnieje token z `created_at` późniejszym niż
   zużywany i `used_at IS NOT NULL`. Schemat `refresh_tokens` bez zmian.
8. **Guard jednym zapytaniem** (przegląd E1, P1): sesja z użytkownikiem jednym `findUnique({ where: { id: sid },
   include: { user } })`, nie dwa zapytania na żądanie.

## 4. Przepływy

### 4.1. Rejestracja
1. Walidacja DTO (`email` ≤ 254, `displayName` 3-40 znaków `[\p{L}\p{N} _.-]`, `password` wg polityki).
2. Polityka hasła: długość, lista 10k (`backend/src/auth/common-passwords.txt`, ładowana raz do `Set`), nie zawiera
   lokalnej części e-maila, gdy ta ma ≥ `PASSWORD_EMAIL_LOCAL_PART_MIN` znaków (bez wielkości liter; przegląd E1, R4).
3. **Hash Argon2id liczony zawsze**, także gdy e-mail istnieje (ENG-10).
4. Jeśli e-mail istnieje: `runAfterCommit` wysyła „Someone tried to create an account with your email” (limit 1/h na
   odbiorcę, D22), odpowiedź jak niżej.
5. Inaczej: `users` (`PENDING_VERIFICATION`, hash) + `email_tokens` (`VERIFY_EMAIL`, hash) w transakcji; po commicie
   e-mail z linkiem `${APP_ORIGIN}/verify-email#token=…`.
6. `202 { message: "If the address can be registered, we sent a confirmation email." }`.

### 4.1a. Potwierdzenie e-maila i ponowne wysłanie (przegląd E1, R3)
1. `verify-email { token }`: hash → `email_tokens` (`VERIFY_EMAIL`, niewygasły) → warunkowe zużycie (3.1); brak,
   wygasły albo zużyty → 400 `INVALID_TOKEN`.
2. Konto `BLOCKED` → 400 `INVALID_TOKEN`, nic się nie zmienia (ta sama odpowiedź co zły token).
3. `UPDATE users SET status = 'ACTIVE', email_verified_at = now() WHERE id = $u AND status = 'PENDING_VERIFICATION'`
   + `EMAIL_VERIFIED` w tej samej transakcji; konto już `ACTIVE` → token zużyty, 204 bez zmian.
4. `resend-verification { email }`: zawsze 202; tylko dla konta `PENDING_VERIFICATION` nowy token i e-mail `verify-email`
   (`runAfterCommit`, limit 3/h). Wcześniejsze linki działają do swojego terminu; użycie jednego unieważnia wszystkie (D47).

**Token we fragmencie URL** (ENG-20): `#token=…` nie trafia do żadnego żądania HTTP (ani do logu Caddy, ani do
nagłówka `Referer`). Strona `/verify-email` czyta `location.hash`, usuwa go z paska adresu (`history.replaceState`)
i wysyła token `POST`em. To samo dla `/reset-password#token=…`.

### 4.2. Logowanie
1. Throttling 5/min/IP. Wyszukanie użytkownika po e-mailu (`citext`).
2. Brak użytkownika → `argon2.verify(DUMMY_HASH, password)` → 401 `INVALID_CREDENTIALS` (zdarzenie agregowane per IP).
3. `locked_until > now()` → weryfikacja i tak liczona → 401 + zdarzenie `LOGIN_LOCKED`.
4. Złe hasło → licznik w oknie 15 min (reguła 3.1); przy 5 → `locked_until = now() + 15 min`, e-mail do właściciela
   (1/h), zdarzenie `ACCOUNT_LOCKED` (`WARN`) → 401. Zapisy commitowane przed odpowiedzią (3.2).
5. Status `BLOCKED` albo `PENDING_VERIFICATION` → 401 (ten sam komunikat, D47), w dzienniku `reason: blocked` albo `pending`.
   Każda nieudana odpowiedź wychodzi nie wcześniej niż 300 ms od startu (D45).
6. Sukces: jeśli hash ma stare parametry → rehash. Konto bez MFA: reset licznika i okna. **Konto z MFA: licznik
   bez zmian**, zeruje go dopiero udane `mfa/verify` (4.3 p.6, M2); inaczej znajomość hasła dawałaby nowe 5 prób
   kodu co 15 min.
7. MFA włączone → ciasteczko wyzwania, `200 { mfaRequired: true }`. Inaczej → sesja (4.4).
8. Admin bez MFA → sesja z `mfa=false`; frontend (`/auth/me`: `role`, `mfaEnabled`) kieruje na
   `/account/security?setup=required`. To tylko UX; serwer od E3 odrzuca trasę z `@Roles('ADMIN')` bez
   `sessions.mfa = true` (403 `MFA_REQUIRED`, reguła w `RolesGuard`, D6 p.8).

### 4.3. Weryfikacja MFA
1. Ciasteczko wyzwania zweryfikowane (`aud=golabex-mfa`). Wygasłe → 401 `UNAUTHENTICATED`.
2. **`locked_until > now()` → 401** (blokada obejmuje też drugi krok, ENG-25), sprawdzane pod `SELECT … FOR UPDATE`
   w tej samej transakcji co kroki 3-6 (`LockoutService.attempt()`, D33). Użytkownik musi być `ACTIVE`
   i mieć `mfa_enabled = true` (konto zablokowane albo MFA zresetowane w ciągu 5 min wyzwania → 401, A1).
3. Kod 6 cyfr: odszyfrowanie sekretu, `otplib` 13 `verify({ secret, token, epochTolerance: 30 })` (±1 krok;
   v13 nie ma `window`, wynik `{ valid, timeStep }`); zapis `timeStep` warunkowym `UPDATE` (3.1), 0 wierszy =
   powtórzony kod. `afterTimeStep` z biblioteki nie jest używane: jedynym źródłem prawdy jest warunek w bazie (Q2).
4. Albo kod zapasowy (`xxxxx-xxxxx-xxxxx-xxxxx`): `HMAC-SHA-256(klucz z MFA_ENCRYPTION_KEY, kod)` → warunkowe
   zużycie z `user_id` (ENG-28) → zdarzenie `MFA_RECOVERY_CODE_USED`, po commicie e-mail
   `mfa-recovery-code-used` z liczbą pozostałych kodów (wykrycie przejęcia, P2 z /office-hours).
5. Porażka liczona do tego samego licznika co hasło (blokada), w tej samej transakcji co sprawdzenie blokady (D33):
   równoległe kody na jedno konto są szeregowane, więc ocenianych jest najwyżej 5 w cyklu blokady. Blokada osiągnięta
   tą ścieżką nie unieważnia sesji (jak z `/auth/login`). Kod spoza formatu (6 cyfr albo 20-40 znaków alfabetu kodu
   zapasowego) → 400 `VALIDATION_FAILED` bez liczenia. Logika: `auth.service.ts` `verifyMfa` +
   `mfa.service.ts` `consumeSecondFactor`.
6. Sukces: usunięcie ciasteczka wyzwania, reset licznika i okna (M2), sesja z `mfa=true`, w jednej transakcji. Ciasteczko wyzwania może być użyte kilka razy w ciągu
   5 min (akceptowane, `13`, ENG-29).

### 4.4. Utworzenie sesji
`sessions` (user, `mfa`, IP, user-agent obcięty do 200 znaków, `expires_at`) + `refresh_tokens` (hash) →
access JWT `{ sub, sid }` (claim `mfa` usunięty w E2: nic go nie czytało, po `enable` był nieaktualny, Q3) → ciasteczka → zdarzenie `LOGIN_SUCCESS`.

### 4.5. Refresh
1. Hash ciasteczka → `refresh_tokens` z sesją.
2. Brak → 401. Sesja unieważniona/wygasła → 401.
3. Warunkowe zużycie (3.1). 0 wierszy = **reuse**: unieważnij sesję (`revoked_reason = 'refresh_reuse'`), 401, oraz:
   - następca tego tokenu był już użyty → `REFRESH_TOKEN_REUSE` (`HIGH`): prawdopodobna kradzież,
   - następca nigdy nie został użyty → `REFRESH_TOKEN_REUSE_UNCONFIRMED` (`WARN`): typowo utracona odpowiedź albo
     wyścig (ENG-37).
4. Inaczej w transakcji: nowy token, nowy access JWT.
Frontend serializuje odświeżanie między kartami przez Web Locks API (`navigator.locks.request('gx-refresh', …)`),
bez nowej zależności (CEO-11); wykrywanie reuse bez zmian.
Klient po 401 odświeża i powtarza żądanie dla każdej ścieżki poza `/auth/login` i `/auth/refresh`; także
`/auth/logout`, bo wylogowanie wymaga ważnego access tokenu, a bez ponowienia po wygaśnięciu access tokenu sesja
zostawała żywa (VX14, P51, /review 2026-12-23).

### 4.6. Guard na każdym żądaniu
JWT (alg, iss, aud, exp) → `sessions` po `sid` (nieunieważniona, niewygasła, `user_id = sub`) → `users`
(`ACTIVE`) → `request.user = { id, role, sessionId, mfa }`, gdzie `mfa` pochodzi z `sessions.mfa`, nie z claimu
(ENG-29); od E3 czyta to reguła MFA w `RolesGuard` (D6 p.8).

### 4.7. Reset hasła
`forgot-password`: zawsze 202; jeśli konto `ACTIVE` **albo `PENDING_VERIFICATION`** (ENG-11) → token `RESET_PASSWORD`
(wcześniejsze linki działają do swojego terminu, D47), e-mail (`runAfterCommit`, limit 3/h) z `${APP_ORIGIN}/reset-password#token=…`.
`reset-password`: warunkowe zużycie tokenu → konto `BLOCKED` → 400 `INVALID_TOKEN` bez zmian (R3) → nowe hasło
(polityka) → dla konta `PENDING_VERIFICATION` także `status = ACTIVE` i `email_verified_at = now()` (warunkowy `UPDATE …
WHERE status = 'PENDING_VERIFICATION'`) → unieważnienie wszystkich sesji → reset licznika blokady → e-mail
„password changed” → zdarzenie. Dzięki temu cudza rejestracja na mój adres jest odwracalna: reset z mojej skrzynki
nadpisuje hasło atakującego.

### 4.8. MFA: konfiguracja (ENG-12)
Wspólne dla trzech tras (M1): throttling 5/min/IP (`AUTH_THROTTLE_LIMITS.mfaSetup/mfaEnable/mfaDisable`); `locked_until >
now()` → 401; złe `currentPassword` albo zły kod → 401 `INVALID_CREDENTIALS` i ten sam licznik co logowanie
(`LockoutService.attempt()`, reguły 3.1 i 3.2; sprawdzenie blokady i zapis porażki atomowo, D33); blokada osiągnięta z tej ścieżki unieważnia **wszystkie** sesje (złodziej sesji
traci ją od razu) i wysyła `account-locked`. Blokada z `/auth/login` sesji nie rusza (inaczej każdy znający e-mail
wylogowywałby właściciela).

- `setup { currentPassword }`: złe hasło → 401; `mfa_enabled = true` → 409 `MFA_ALREADY_ENABLED`; nowy sekret (20 B)
  zaszyfrowany do `mfa_pending_secret_enc` (aktywny sekret nietknięty, poprzedni oczekujący nadpisany), zwraca
  `otpauth://totp/GolabEx:<email>?secret=…&issuer=GolabEx`, QR jako data URL (`qrcode.toDataURL`) i sekret do ręcznego
  wpisania.
- `enable { currentPassword, code }`: `mfa_enabled = true` → 409 `MFA_ALREADY_ENABLED`; brak sekretu oczekującego →
  409 `MFA_SETUP_REQUIRED`; poprawny kod z sekretu oczekującego → w jednej transakcji: przeniesienie do
  `mfa_secret_enc`, `mfa_pending_secret_enc = null`, `mfa_last_step = timeStep` (kod z `enable` nie zaloguje drugi
  raz, A2), usunięcie starych kodów zapasowych i 10 nowych (pokazane raz), `mfa_enabled = true`, unieważnienie innych
  sesji, bieżąca sesja `mfa = true`, zdarzenie `MFA_ENABLED`; po commicie e-mail `mfa-enabled`. Nieudane `enable` nie
  zmienia aktywnego sekretu.
- `disable { currentPassword, code }`: rola `ADMIN` → 403 `FORBIDDEN`; `mfa_enabled = false` → 409 `MFA_NOT_ENABLED`;
  kod TOTP albo zapasowy; w jednej transakcji: wyczyszczenie sekretów, `mfa_last_step` i kodów, `mfa_enabled = false`,
  unieważnienie innych sesji, bieżąca sesja `mfa = false` (A4), zdarzenie `MFA_DISABLED`; po commicie e-mail
  `mfa-disabled`.

### 4.9. Szyfrowanie sekretu TOTP
`AES-256-GCM`, klucz 32 B z `MFA_ENCRYPTION_KEY` (base64), IV 12 B losowy, zapis `version(1) || iv(12) || tag(16) ||
ciphertext` w `bytea`. Bajt wersji pozwala na rotację klucza. Klucz HMAC kodów zapasowych wyprowadzany z tego samego
sekretu przez HKDF-SHA-256 z inną etykietą (`golabex-recovery-codes`), więc jeden sekret w `.env` nie służy do dwóch
celów bezpośrednio. Implementacja: czyste funkcje w `backend/src/auth/mfa.crypto.ts` (`encryptSecret`,
`decryptSecret`, `recoveryCodeHash`, `generateRecoveryCodes`), tylko `node:crypto`. Kody zapasowe: 20 znaków z alfabetu
base32 (100 bitów), zapis `xxxxx-xxxxx-xxxxx-xxxxx`, przed HMAC normalizacja (małe litery, bez myślników i spacji),
zużycie jednym `updateMany` z `user_id`, `code_hash` i `used_at IS NULL` (3.1). Błąd odszyfrowania (np. zmieniony
`MFA_ENCRYPTION_KEY`) → 500 bez sesji i log błędu; odzyskanie przez `--reset-mfa` (4.10). Model chroni przed
**odczytem** bazy; kto ma zapis, może ustawić `mfa_enabled = false` (`13`, SD33).

### 4.10. CLI `create-admin` (D13, M3)
`docker compose exec backend node dist/cli/create-admin.js --email <e-mail>`: hasło wyłącznie ze stdin (nie z
argumentu, bo argumenty zostają w historii powłoki i w `ps`), polityka haseł jak przy rejestracji, Argon2id; konto
`ACTIVE`, `email_verified_at = now()`, rola `ADMIN`, bez MFA (konfiguracja po pierwszym logowaniu, D6); istniejący e-mail
→ kod wyjścia 1 bez żadnej zmiany (rola nie jest nadawana istniejącemu kontu); zdarzenie `ADMIN_CREATED` (`HIGH`).
`--reset-mfa --email <e-mail>`: w jednej transakcji czyści sekrety, `mfa_last_step` i kody, `mfa_enabled = false`,
unieważnia wszystkie sesje, zdarzenie `MFA_DISABLED` (`WARN`, `details.actor = 'cli'`); po commicie e-mail
`mfa-disabled`. Działa dla konta o dowolnej roli (operator odzyskuje też konto kupującego); przy wyłączonym MFA
odmawia (kod 1) bez zmian, zdarzenia i e-maila. Zastępuje ręczny SQL z ENG-30 (`design/admin.md` §4). Okno pierwszej konfiguracji (kto pierwszy
zaloguje się hasłem admina, ten podpina swój TOTP) to SD32 w `13`.

## 5. Zdarzenia bezpieczeństwa

`REGISTER`, `EMAIL_VERIFIED`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_LOCKED`, `ACCOUNT_LOCKED`, `LOGOUT`,
`REFRESH_TOKEN_REUSE` (HIGH), `REFRESH_TOKEN_REUSE_UNCONFIRMED` (WARN), `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET`,
`PASSWORD_CHANGED`, `MFA_ENABLED`, `MFA_DISABLED`, `MFA_FAILED`, `MFA_RECOVERY_CODE_USED`, `ADMIN_CREATED` (HIGH, E2), `ORIGIN_REJECTED`
(agregowane), `ACCESS_DENIED` (403 i zły podpis JWT, nie brak/wygaśnięcie tokenu; zły podpis agregowany per IP
jak `ORIGIN_REJECTED`, bo każde żądanie z podrobionym tokenem dałoby wiersz; odmowa `RolesGuard` z `details: { reason,
route }`, E3), `LOGIN_FAILED` (agregowane per IP). Od E3 także `BREEDER_APPLICATION_SUBMITTED` (INFO) i `ADMIN_ACTION`
(`details.action`: `block_user` WARN, `unblock_user`, `approve_application`, `reject_application` INFO; `userId` =
admin, cel w `details.targetUserId`; od E4 `block_user` ma też `details.blockedAuctions`, liczbę aukcji `ACTIVE`
przełączonych na `BLOCKED`, R9) oraz
`SEED_EXECUTED` (INFO, `seed-dev`, gdy coś dodał).

## 6. Frontend

Trasy i ich role: autorytatywna tabela w `design/ui.md` §5. Strony auth: `/login`, `/login/mfa`, `/register`,
`/verify-email`, `/forgot-password`, `/reset-password`, `/account/security`. Stany ekranów: `ui.md` §6 (DES-9).
Klient API: przy 401 jedno odświeżenie (`POST /auth/refresh` pod Web Lock), potem powtórzenie żądania; druga 401 →
`/login?next=<ścieżka względna>` (walidacja `next`: tylko ścieżka zaczynająca się od jednego `/`, P34). Odświeżenie
tylko po kodzie `UNAUTHENTICATED`; `INVALID_CREDENTIALS` (step-up, zły kod) nigdy nie jest ponawiane, a
`/auth/mfa/verify` nie odświeża wcale (wygasłe wyzwanie → `/login?expired=1&next=…`), bo każda próba to jedno
zliczenie w blokadzie (VX15). 403
`MFA_REQUIRED` → `/account/security?setup=required`.

## 7. Testy (wiersze w `12-weryfikacja.md`)

V06-V19, V35, V37 (E1; V20, V21 w E2) oraz z przeglądu: równoległe zużycie refresh, kodu zapasowego, kodu TOTP, tokenu resetu i weryfikacji →
dokładnie jeden sukces; 5 równoległych złych haseł → `locked_until`; 4 złe, 16 min, 1 złe → brak blokady; MFA przy
blokadzie → 401; reset konta `PENDING` przejmuje je z powrotem; setup bez hasła/ze złym/przy włączonym MFA →
400/401/409; reuse bez użycia następcy → WARN, po użyciu → HIGH; odpowiedź rejestracji < 1 s przy mocku maila
z opóźnieniem 2 s; obie ścieżki rejestracji liczą hash.

Dopisane w przeglądzie E1 (2026-12-23): rollback po zaplanowaniu zadania → brak maila (A3); 3 złe Origin w minucie →
1 wiersz od razu i podsumowanie `count = 3` po flushu (R2); token weryfikacji i resetu po zablokowaniu konta → 400,
bez zmian (R3); próg części lokalnej e-maila w haśle (R4); testy `frontend/lib` w Jest: VX09, jedno odświeżenie,
walidacja `next` (R5); inwentarz tras D14/D20 na prawdziwej tabeli tras (401 bez sesji, zgodność z `06`); helper
e2e przesyłający ciasteczka `Secure` jawnie w nagłówku `Cookie` (agent supertest nie odsyła ich po `http://`).

## 8. Podział między etapami (przegląd E1, S2)

- **E1**: rejestracja, `verify-email`, `resend-verification`, logowanie bez gałęzi MFA (przed E2 `mfa_enabled` nie może
  być `true`, a konta admina nie istnieją, bo `create-admin` powstaje w E2), refresh, logout, `forgot-password`,
  `reset-password`, `GET /auth/me`, guard 4.6, zdarzenia z §5 poza `MFA_*`.
- **E2**: kroki 4.2 p.6-8 (licznik przy MFA, wyzwanie MFA, admin bez MFA), 4.3, 4.8, 4.9, 4.10, `LockoutService`,
  e-maile `mfa-enabled`, `mfa-disabled`, `mfa-recovery-code-used` (3/h na odbiorcę), ekrany `/login/mfa`
  i `/account/security`. Bez `MfaGuard` (D6 p.8).
- **E3** (dopisane w przeglądzie E2): reguła MFA w `RolesGuard` i druga połowa V20 (admin bez MFA → 403 na pierwszej
  trasie admina).
- **E3**: `POST /account/password` (druga połowa V10), blokada przez admina (endpoint do V08).
- W E1 V08 sprawdzamy, ustawiając `status = 'BLOCKED'` bezpośrednio w bazie testowej (guard 4.6 czyta status przy
  każdym żądaniu); V10 w E1 obejmuje tylko reset hasła.

## 9. Stan faktyczny po E1 (2026-12-23)

Kod: `backend/src/auth/`, `backend/src/common/auth/`, `backend/src/security-events/`, `backend/src/common/after-commit.ts`,
`backend/src/mail/`, `frontend/lib/`, `frontend/app/{login,register,verify-email,forgot-password,reset-password}`.
Doprecyzowania wobec projektu, wszystkie w obrębie decyzji D3, D15, D19, D22, D30:

1. **Bezwzględny czas sesji**: `sessions.expires_at` = logowanie + 7 dni; refresh wydaje nowy token, ale nie przesuwa
   `expires_at`, a `Max-Age` ciasteczka refresh to czas pozostały do końca sesji. Skradziony refresh token nie
   przedłuży sesji w nieskończoność.
2. **`ACCESS_DENIED` dla złego podpisu JWT i `LOGIN_FAILED` agregowane per IP** (mechanizm R2): pierwszy wiersz od
   razu, podsumowanie z licznikiem po oknie 60 s albo przy zamknięciu procesu.
3. **Limit maila „password changed”: 3/h na odbiorcę** (`MAIL_LIMITS_PER_WINDOW`), jak pozostałe maile resetu.
4. **Kolejność zamykania**: zdarzenia zagregowane i zadania po commicie spłukiwane w `beforeApplicationShutdown`,
   rozłączenie Prismy w `onApplicationShutdown` (Nest wywołuje haki modułów globalnych w kolejności, która
   rozłączyłaby bazę przed flushem).
5. **Baza testowa** czyszczona w `backend/test/global-setup.ts` (`TRUNCATE … CASCADE` rolą migratora) po
   `migrate deploy`; testy nie wyłączają limitów, tylko używają unikalnych IP w `X-Forwarded-For`.
6. **Lista 10k** (SecLists `10k-most-common.txt`, MIT, sha256 w `10-komponenty-i-cve.md`) ma tylko 10 haseł
   o długości ≥ 12, więc przy minimum 12 znaków chroni głównie przed popularnymi frazami w różnej wielkości liter.
   Uczciwe ograniczenie, opisane w `13-dlug-bezpieczenstwa.md`.
7. **Pomiar V14 wykonany w E8**: sama atrapa hasha nie wystarczała, dodany dolny próg czasu (D45, `12` §3.9).
8. **Alert e-mail o zdarzeniu `HIGH` (D15 p.5) nie powstał w E1**: `REFRESH_TOKEN_REUSE` jest zapisywany w dzienniku,
   powiadomienie administratora działa od E7 (D41, `SecurityAlertsService`).
9. **Frontend (poprawki po /qa)**: formularze są niekontrolowane, wartości czytane z `FormData` w chwili wysłania
   (`frontend/lib/use-submit.ts`). Pola są renderowane na serwerze, więc tekst wpisany albo autouzupełniony przed
   hydratacją zostawał w DOM, a do żądania szedł pusty stan Reacta. Token z fragmentu URL jest sprawdzany
   (`parseHashToken`, 43 znaki base64url); zły format od razu pokazuje „Link not valid” (VX13).

## Przegląd /plan-eng-review E1 (2026-12-23)

Cel przeglądu (stały): `docs/design/auth.md` razem z `design/notifications.md`, wierszem E1 w `14-plan-implementacji.md`,
decyzjami D3, D4, D5, D13, D14, D15, D19, D22, D29, D30 i kodem E0a na `feat/e0a-skeleton`. Raport, rejestr decyzji
i końcowy raport gstack trafiają do tego pliku.

### Zakres (Scope Challenge B)

feature answers: brak proponowanych cięć funkcji; structure: A Original arrangement (odpowiedź D1, 2026-12-23);
accepted scope: wiersz E1 z `14` bez zmian, podział: `auth/` (auth.controller, auth.service, sessions.service,
passwords.ts, cookies.ts, auth.constants.ts, dto/), `mail/` (module, service, templates), `security-events/` (module,
service), `common/after-commit.ts`, frontend `lib/api-client.ts`, `lib/code-to-message.ts`, `AuthProvider`, ekrany
auth; pending remedies: R1, R2, R3, R4, R5.

## Decision ledger

### R1: transport Resend przez SDK czy przez `fetch`
Finding: S1, P2, pewność 8/10, `docs/design/notifications.md:8` („`resend`: SDK Resend”), recenzent: Claude (plan-eng-review).
Plan baseline: oryginalna propozycja: SDK `resend` 6.x (`docs/10-komponenty-i-cve.md:58`), Mailpit przez zwykły `fetch`.
Runtime evidence: kodu jeszcze nie ma; Mailpit `POST /api/v1/send` istnieje (sonda: 400 na pustym ciele, v1.35.1);
API Resend to jedno `POST https://api.resend.com/emails` z nagłówkiem `Authorization: Bearer` (dokumentacja Resend,
niesprawdzone sondą, bo brak klucza).
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| R1 transport Resend | SDK `resend` (propozycja) | `fetch` do REST API, bez zależności | SDK `resend` |
| Wspólny kontrakt wysyłki (timeout 10 s, 1 ponowienie po 2 s, `EMAIL_FAILED`) | zatwierdzony (D22) | bez zmian | bez zmian |
| R2-R5 | pending | pending | pending |

Question D2:
D2: Wysyłać przez Resend SDK czy zwykłym `fetch`? Projekt/gałąź: GołąbEx, E1, moduł `mail`. ELI10: Mailpit i tak
dostaje `fetch`. Resend to jedno żądanie HTTP z kluczem w nagłówku, więc SDK dokłada zależność (wpis w `10`, możliwe
CVE, transytywne pakiety), a niczego nie zabezpiecza. Jedna ścieżka `fetch` daje jeden kod timeoutu i ponowienia dla
obu transportów. Stawka: przy SDK mamy dwa kody wysyłki do testowania i jeden pakiet więcej do analizy CVE.
Recommendation: A, bo CLAUDE.md §4 każe nie dodawać zależności, gdy wystarczy kilka linijek. Completeness: A=10/10,
B=10/10 (ten sam kontrakt). Net: mniej zależności i jeden kod wysyłki vs typowany klient od dostawcy.
Header: Transport mail
Options:
A) fetch bez SDK (recommended)
✅ Jeden kod wysyłki dla mailpit i resend (`fetch` + `AbortSignal.timeout(10_000)`, ponowienie po 2 s), jeden test kontraktu.
✅ Jeden pakiet mniej w `10` i w lockfile; wiersz `resend` 6.x usunięty z wykazu komponentów.
❌ Ręcznie zapisany kształt żądania i odpowiedzi Resend (około 15 linijek), bez typów od dostawcy (human: ~1 h / CC: ~5 min).
B) SDK resend
✅ Typowany klient utrzymywany przez dostawcę, zmiany API Resend przychodzą z aktualizacją pakietu.
✅ Zgodne z obecnym tekstem `notifications.md` i `10`, zero zmian w dokumentacji.
❌ Dwie ścieżki wysyłki (SDK i `fetch`) do testowania i dodatkowa zależność z transytywnymi pakietami do analizy CVE.

State: approved
Actual answer: A) fetch bez SDK (odpowiedź D2, 2026-12-23)
Accepted scope: oba transporty przez `fetch` z `AbortSignal.timeout(10_000)` i jednym ponowieniem po 2 s, wspólny
test kontraktu; `resend` usunięty z `notifications.md` §1, D22 i `10-komponenty-i-cve.md`.
History: brak

### R2: agregacja zdarzeń o dużym wolumenie przy dzienniku append-only
Finding: A1, P1, pewność 9/10, `docs/decisions.md:379-381` (D15 p.3: „jeden wiersz na typ i IP na minutę z licznikiem
w `details`”) wobec `backend/prisma/migrations/20261223000100_grants/migration.sql:7-12` (`BEFORE UPDATE OR DELETE …
RAISE EXCEPTION`, `REVOKE UPDATE, DELETE ON "security_events" … FROM golabex_app`), recenzent: Claude (plan-eng-review).
Plan baseline: D15 p.3 i ENG-13: jeden wiersz na typ i IP na minutę z licznikiem; mechanizm nieokreślony.
Runtime evidence: trigger i REVOKE istnieją od E0a (test `database-roles` 12/12); licznika w wierszu nie da się
podbić `UPDATE`em, więc dosłowna wersja D15 p.3 nie zadziała. E1 jest pierwszym piszącym (`ORIGIN_REJECTED`,
`LOGIN_FAILED` dla nieistniejącego konta).
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| R2 sposób agregacji | „licznik w wierszu” (niewykonalny) | pierwsze zdarzenie okna od razu `INSERT`, kolejne liczone w pamięci, przy zamknięciu okna jeden wiersz podsumowania, gdy było ich więcej | tylko licznik w pamięci, jeden `INSERT` na typ i IP po zamknięciu okna |
| Append-only (trigger, REVOKE) | zatwierdzony (D15 p.2) | bez zmian | bez zmian |
| Okno | 1 min na typ i IP (D15 p.3) | bez zmian | bez zmian |
| R1 transport | `fetch` (D2) | bez zmian | bez zmian |
| R3-R5 | pending | pending | pending |

Question D3:
D3: Jak agregować zdarzenia bez `UPDATE` w dzienniku? Projekt/gałąź: GołąbEx, E1, `security-events`. ELI10: D15
obiecuje jeden wiersz na minutę z licznikiem dla zalewu zdarzeń (zły Origin, logowanie na nieistniejące konto), ale
dziennik jest tylko do dopisywania: aplikacja nie może zmienić wiersza, więc licznika w wierszu nie podbije. Trzeba
liczyć w pamięci i dopisać wynik. Pytanie: czy pierwsze zdarzenie zapisać od razu, czy dopiero podsumowanie.
Stawka: przy B atak widać w panelu dopiero po minucie, a restart procesu gubi całe okno, łącznie z pierwszym śladem.
Recommendation: A, bo pierwszy ślad ataku jest w bazie od razu, a nadal najwyżej 2 wiersze na typ i IP na minutę.
Completeness: A=10/10, B=8/10. Net: pierwszy ślad od razu kosztem drugiego wiersza vs jeden wiersz i ślepa minuta.
Header: Agregacja zdarzeń
Options:
A) Pierwsze od razu + podsumowanie (recommended)
✅ Pierwsze zdarzenie okna trafia do bazy natychmiast (`details.count = 1`), widać je w panelu i w teście bez czekania.
✅ Kolejne liczone w pamięci; przy zamknięciu okna (timer 60 s i `beforeApplicationShutdown`) jeden wiersz `details: { count, windowStart, aggregated: true }`, gdy było ich więcej niż 1; zero `UPDATE`.
❌ Około 40 linijek i dwa wiersze na okno; restart w trakcie okna gubi licznik (pierwszy wiersz zostaje) (human: ~3 h / CC: ~15 min).
B) Tylko licznik w pamięci
✅ Dokładnie jeden wiersz na typ, IP i minutę, najmniej wierszy w tabeli.
✅ Trochę mniej kodu (bez rozróżnienia „pierwszy / podsumowanie”), też bez `UPDATE`.
❌ Do minuty opóźnienia, zanim zdarzenie pojawi się w bazie; restart procesu gubi całe okno, łącznie z pierwszym śladem ataku.

State: approved
Actual answer: A) Pierwsze od razu + podsumowanie (odpowiedź D3, 2026-12-23)
Accepted scope: `SecurityEventsService.recordAggregated(type, ip, …)`: pierwsze zdarzenie okna (typ, IP, minuta) od
razu `INSERT` z `details.count = 1`; kolejne liczone w pamięci procesu; przy zamknięciu okna (timer 60 s
i `beforeApplicationShutdown`) jeden `INSERT` z `details: { count, windowStart, aggregated: true }`, gdy count > 1;
mapa okien czyszczona przy flushu (ograniczona pamięć); zero `UPDATE`; D15 p.3 uściślone; testy: 3 złe Origin
w minucie → 1 wiersz od razu, po flushu drugi z `count = 3`; append-only bez zmian.
History: brak

### R3: przejścia statusu konta przy tokenach e-mail
Finding: A2, P2, pewność 7/10, `docs/design/auth.md:56-69` (4.1 opisuje tylko wysłanie linku, brak kroków
`verify-email`) i `:115-121` (4.7 „dla konta `PENDING_VERIFICATION` także `status = ACTIVE`”, bez warunku przy
zapisie), recenzent: Claude (plan-eng-review).
Plan baseline: oryginalna propozycja: `forgot-password` wydaje token tylko dla `ACTIVE` i `PENDING_VERIFICATION`;
przebieg `verify-email` i zachowanie dla konta zablokowanego po wydaniu tokenu nieokreślone.
Runtime evidence: kodu nie ma; schemat `users.status` (`schema.prisma:122-130`) dopuszcza `BLOCKED`, a token
żyje 24 h (weryfikacja) albo 30 min (reset), więc admin może zablokować konto, zanim token zostanie użyty.
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| R3 konto `BLOCKED` z ważnym tokenem | nieokreślone | `verify-email` i `reset-password` → 400 `INVALID_TOKEN`, konto bez zmian | `verify-email` bez zmiany statusu; `reset-password` zmienia hasło, status zostaje `BLOCKED` |
| Przejście do `ACTIVE` | bez warunku | tylko `UPDATE … WHERE status = 'PENDING_VERIFICATION'` | tylko `UPDATE … WHERE status = 'PENDING_VERIFICATION'` |
| `verify-email` dla konta już `ACTIVE` | nieokreślone | token zużyty, 204, bez zmian | token zużyty, 204, bez zmian |
| `resend-verification` dla konta nie `PENDING` | nieokreślone | 202, bez e-maila | 202, bez e-maila |
| R1, R2 | zatwierdzone (D2, D3) | bez zmian | bez zmian |
| R4, R5 | pending | pending | pending |

Question D4:
D4: Co robi ważny token e-mail, gdy konto zostało w międzyczasie zablokowane? Projekt/gałąź: GołąbEx, E1, `auth`.
ELI10: Link potwierdzający żyje 24 h, link resetu 30 min. Jeśli admin zablokuje konto w tym czasie, a kod
bezwarunkowo ustawi `ACTIVE`, właściciel (albo ktoś z dostępem do jego skrzynki) odblokuje się sam. Obie opcje
zamykają tę dziurę warunkiem `WHERE status = 'PENDING_VERIFICATION'`; różnią się tym, czy zablokowany może jeszcze
zmienić hasło. Stawka: przy złym wyborze zablokowane konto da się zmieniać samoobsługowo, co podważa blokadę (D29).
Recommendation: A, bo konto `BLOCKED` traktujemy jak nieistniejące (D29, D30), a ta sama odpowiedź 400 nic nie
zdradza. Completeness: A=10/10, B=9/10. Net: blokada zamraża konto w całości vs zablokowany może zmienić hasło.
Header: Token a blokada
Options:
A) Blokada zamraża konto (recommended)
✅ `verify-email` i `reset-password` na koncie `BLOCKED` → 400 `INVALID_TOKEN`, nic się nie zmienia; ta sama odpowiedź co dla złego tokenu, więc nie zdradza blokady.
✅ Przejście do `ACTIVE` tylko warunkowym `UPDATE … WHERE status = 'PENDING_VERIFICATION'`; test e2e: zablokuj po wydaniu tokenu → 400 i status bez zmian.
❌ Właściciel zablokowanego konta nie zmieni hasła, dopóki admin go nie odblokuje (human: ~2 h / CC: ~10 min).
B) Zablokowany zmienia hasło
✅ Ten sam warunkowy `UPDATE` statusu, więc zablokowany nie odblokuje się sam.
✅ Właściciel przejętego i zablokowanego konta może od razu zmienić hasło przed odblokowaniem.
❌ Konto `BLOCKED` jest modyfikowalne samoobsługowo (hasło, unieważnienie sesji), czyli zachowuje się inaczej niż nieistniejące; dodatkowa ścieżka do testu.

State: approved
Actual answer: A) Blokada zamraża konto (odpowiedź D4, 2026-12-23)
Accepted scope: nowy krok 4.1a `verify-email` i poprawiony 4.7: konto `BLOCKED` z ważnym tokenem → 400
`INVALID_TOKEN`, bez zmian; przejście do `ACTIVE` tylko `UPDATE … WHERE status = 'PENDING_VERIFICATION'`;
`verify-email` dla `ACTIVE` → token zużyty, 204; `resend-verification` dla konta nie `PENDING` → 202 bez e-maila;
uzupełnienie D29 p.3; testy e2e: blokada po wydaniu tokenu weryfikacji i resetu → 400, status i hasło bez zmian.
History: brak

### R4: reguła „hasło nie zawiera e-maila”
Finding: C4, P2, pewność 9/10, `docs/design/auth.md:58-59` („nie zawiera lokalnej części e-maila”) wobec
`docs/decisions.md:139-141` (D5 p.2: „nie może zawierać e-maila użytkownika”), recenzent: Claude (plan-eng-review).
Plan baseline: dwa sprzeczne teksty: D5 (cały e-mail) i `auth.md` 4.1 (część lokalna, bez progu długości).
Runtime evidence: kodu nie ma; dla adresu `a@x.pl` reguła z `auth.md` odrzuciłaby każde hasło z literą „a”;
reguła z D5 prawie nigdy nie zadziała (mało kto wpisuje w hasło cały adres).
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| R4 reguła e-maila w haśle | sprzeczna (D5 vs `auth.md`) | część lokalna, bez rozróżniania wielkości liter, tylko gdy ma ≥ 4 znaki | cały e-mail, bez rozróżniania wielkości liter |
| Długość 12-128 i lista 10k (D5) | zatwierdzone | bez zmian | bez zmian |
| R1-R3 | zatwierdzone (D2-D4) | bez zmian | bez zmian |
| R5 | pending | pending | pending |

Question D5:
D5: Którą wersję reguły „hasło nie zawiera e-maila” wdrożyć? Projekt/gałąź: GołąbEx, E1, polityka haseł.
ELI10: D5 mówi „cały e-mail”, `auth.md` mówi „część przed @”. Cały adres w haśle prawie się nie zdarza, więc ta wersja
niczego nie łapie. Część przed @ łapie typowe „jankowalski2024…”, ale bez progu długości adres `a@x.pl` odrzuci
każde hasło z literą „a”. Stawka: zła wersja albo nic nie chroni, albo blokuje rejestrację zwykłym hasłem.
Recommendation: A, bo NIST 800-63B każe sprawdzać słowa z kontekstu konta (nazwa użytkownika), a próg 4 znaków
usuwa fałszywe odrzucenia. Completeness: A=10/10, B=6/10. Net: realna ochrona z progiem vs zgodność z dosłownym D5.
Header: Hasło a e-mail
Options:
A) Część lokalna, ≥ 4 znaki (recommended)
✅ Odrzuca hasła zawierające część adresu przed @ (bez wielkości liter), np. `jankowalski` w `JanKowalski2024!x`; D5 p.2 poprawione na tę wersję.
✅ Próg 4 znaków: `a@x.pl` czy `jan@x.pl` nie blokuje zwykłych haseł; test unit: krótka część lokalna przepuszcza, długa odrzuca.
❌ Zmienia tekst zatwierdzonej D5 (najpierw `decisions.md`, potem kod), jedna stała więcej w `auth.constants.ts` (human: ~1 h / CC: ~5 min).
B) Cały e-mail
✅ Dosłownie zgodne z D5 p.2, bez zmiany decyzji, najprostszy kod (`includes` bez progu).
✅ Zero fałszywych odrzuceń: nie da się przypadkiem zawrzeć całego adresu.
❌ Praktycznie nie chroni: kontekstowe hasło `jankowalski…` przechodzi; `auth.md` 4.1 trzeba poprawić do tej wersji.

State: approved
Actual answer: A) Część lokalna, ≥ 4 znaki (odpowiedź D5, 2026-12-23)
Accepted scope: hasło odrzucane, gdy zawiera część lokalną e-maila (bez rozróżniania wielkości liter) mającą ≥ 4
znaki; stała `PASSWORD_EMAIL_LOCAL_PART_MIN = 4` w `auth.constants.ts`; D5 p.2 i `auth.md` 4.1 p.2 poprawione;
test unit V16: `a@x.pl` i `jan@x.pl` nie blokują zwykłego hasła, `jankowalski@x.pl` odrzuca `JanKowalski2024!x`.
History: pytanie D5 wysłane z literówką „haśo” w tytule reguły (treść opcji zgodna z zapisem); bez wpływu na wybór.

### R5: runner testów logiki frontendu
Finding: T1, P2, pewność 9/10, `frontend/package.json:4-9` (brak skryptu `test`) wobec `CLAUDE.md` §6.6
(`pnpm --filter frontend test`, logika `frontend/lib`) i wiersza E1 (`codeToMessage` z testem zgodności VX09, klient
API z jednym odświeżeniem), recenzent: Claude (plan-eng-review).
Plan baseline: oryginalna propozycja: testy `frontend/lib` bez Dockera (CLAUDE.md §6.6), runner nieokreślony.
Runtime evidence: `frontend/package.json` ma tylko `build`, `start`, `typecheck`, `lint`; backend używa Jest 30
z `ts-jest` 29 (`backend/package.json:8, 38, 41`), więc oba pakiety są już w lockfile; Node v24.15.0 lokalnie.
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| R5 runner `frontend/lib` | brak | Jest + `ts-jest` (te same wersje co backend), `testEnvironment: node` | `node --test` z natywnym usuwaniem typów Node 24 |
| Zakres testów (VX09, klient API: jedno odświeżenie, `next`) | wymagany (E1, P34) | bez zmian | bez zmian |
| R1-R4 | zatwierdzone (D2-D5) | bez zmian | bez zmian |

Question D6:
D6: Czym testować logikę `frontend/lib`? Projekt/gałąź: GołąbEx, E1, frontend. ELI10: E1 wprowadza pierwszą logikę
frontendu, którą trzeba testować: mapę kodów błędów (musi zgadzać się z backendem) i klienta API (jedno odświeżenie
sesji, bezpieczny `next` po logowaniu). Frontend nie ma dziś żadnego runnera testów, choć CLAUDE.md go obiecuje.
Stawka: bez runnera test zgodności VX09 i test przekierowania `next` (P34, open redirect) nie istnieją.
Recommendation: A, bo Jest jest w stosie (CLAUDE.md §4), pakiety są już w lockfile, a konfiguracja jest kopią
backendu. Completeness: A=10/10, B=9/10. Net: jeden runner w całym repo vs zero zależności i nowsza funkcja Node.
Header: Testy frontendu
Options:
A) Jest + ts-jest (recommended)
✅ Ten sam runner i te same wersje co backend (Jest 30, `ts-jest` 29, już w lockfile), jedna składnia testów w całym repo.
✅ Działa z `moduleResolution: bundler` Next.js bez zmiany importów; skrypt `test` w `frontend/package.json`, wchodzi do `pnpm -r test`.
❌ Dwa wpisy devDependencies we frontendzie i `jest.config.cjs` (około 10 linijek) (human: ~1 h / CC: ~5 min).
B) node --test bez zależności
✅ Zero nowych wpisów w `frontend/package.json`, ten sam mechanizm co `scripts/*.test.mjs`.
✅ Uruchamia pliki `.ts` wprost dzięki natywnemu usuwaniu typów w Node 24.
❌ Wymaga rozszerzeń `.ts` w importach (`allowImportingTsExtensions`) i tylko składni „wymazywalnej”; dwa różne runnery TS w repo.

State: approved
Actual answer: A) Jest + ts-jest (odpowiedź D6, 2026-12-23)
Accepted scope: `frontend/jest.config.cjs` (`ts-jest`, `testEnvironment: node`), devDependencies `jest` i `ts-jest`
w wersjach backendu, skrypt `test` w `frontend/package.json`; testy `frontend/lib/*.test.ts`: VX09 (zgodność
`codeToMessage` z `ErrorCode`), klient API (401 → jedno odświeżenie → powtórzenie; druga 401 → `/login?next=`),
walidacja `next` (P34: tylko ścieżka od jednego `/`, odrzuca `//evil`, `/\evil`, `https://…`).
History: brak

### R6: kolejność skryptu retencji wobec `security_events.user_id`
Finding: TODO-1, P3, pewność 8/10, `backend/prisma/migrations/20261223000000_init/migration.sql:343` (`FOREIGN KEY
("user_id") REFERENCES "users"("id") ON DELETE RESTRICT`) wobec `docs/11-scenariusz-wdrozenia.md:113-116` (usuwanie kont
`PENDING_VERIFICATION` starszych niż 7 dni) i nowego zdarzenia `REGISTER` z `user_id` (E1), recenzent: Claude
(plan-eng-review).
Plan baseline: `11` p.7: skrypt `db/maintenance/retention.sql` rolą superusera, trigger wyłączany w tej transakcji;
kolejność usuwania nieokreślona.
Runtime evidence: od E1 każde konto ma wiersz `REGISTER`, więc `DELETE FROM users` dla konta niepotwierdzonego
zatrzyma się na `RESTRICT`; usunięcie zdarzeń skróciłoby ich 90-dniową retencję.
Comparison grid:

| Wybór | Obecnie | A | B | C |
|---|---|---|---|---|
| R6 kolejność w skrypcie retencji | nieokreślona | zapis w `13`/`state.md` jako znany problem, poprawka w E8 | pomiń | dopisz teraz w `11` p.7: `email_tokens`, `refresh_tokens`, `sessions`, potem `UPDATE security_events SET user_id = NULL` dla tych kont (trigger wyłączony w transakcji), potem `DELETE FROM users` |
| Retencja zdarzeń 90 dni (D15 p.6) | zatwierdzona | bez zmian | bez zmian | bez zmian |
| R1-R5 | zatwierdzone (D2-D6) | bez zmian | bez zmian | bez zmian |

Question D7:
D7: Czy od razu poprawić opis skryptu retencji w `11`? Projekt/gałąź: GołąbEx, E1 (pierwsze zdarzenia z `user_id`).
ELI10: Skrypt retencji ma usuwać niepotwierdzone konta po 7 dniach. Od E1 każde konto ma w dzienniku wiersz
`REGISTER`, a klucz obcy nie pozwoli usunąć konta, do którego wskazuje dziennik. Kasowanie wpisów dziennika
skróciłoby obiecane 90 dni, więc trzeba je zanonimizować (`user_id = NULL`) przed usunięciem konta. To zmiana tylko
w dokumencie `11`; sam skrypt powstaje w E8. Stawka: bez tego pierwsze uruchomienie retencji w E8 kończy się błędem
klucza obcego.
Recommendation: C, bo to kilka zdań w `11` teraz, a kolejność wynika wprost z zatwierdzonych D15 p.6 i schematu.
Completeness: A=8/10, B=3/10, C=10/10. Net: poprawka dokumentu teraz vs zapamiętanie problemu na E8.
Header: Retencja kont
Options:
A) Zapisz jako znany problem
✅ Zero zmian w `11` teraz; wpis w `state.md` (znane problemy) i `13` z odnośnikiem do E8.
✅ Decyzja o anonimizacji zapada przy pisaniu skryptu, z pełnym kontekstem E8.
❌ Wiedza żyje w notatce, a nie w opisie skryptu; ryzyko, że E8 zacznie od błędu klucza obcego.
B) Pomiń
✅ Brak pracy teraz i brak nowego wpisu w dokumentacji.
✅ Problem i tak wyjdzie przy pierwszym uruchomieniu skryptu w E8.
❌ Pierwsze uruchomienie retencji kończy się błędem `RESTRICT`; ktoś pod presją może skasować zdarzenia (skrócenie retencji).
C) Popraw teraz w 11 (recommended)
✅ `11` p.7 dostaje kolejność: tokeny, sesje, anonimizacja `security_events.user_id`, potem konto; retencja 90 dni zachowana.
✅ Tylko dokumentacja, bez kodu w E1 (human: ~20 min / CC: ~2 min).
❌ Opis skryptu, którego jeszcze nie ma, może wymagać korekty w E8.

State: approved
Actual answer: C) Popraw teraz w 11 (odpowiedź D7, 2026-12-23)
Accepted scope: `11-scenariusz-wdrozenia.md` p.7 opisuje kolejność usuwania niepotwierdzonych kont: `email_tokens`,
`refresh_tokens` i `sessions` tych kont, `UPDATE security_events SET user_id = NULL` dla nich (trigger wyłączony
w transakcji), `DELETE FROM users`; retencja zdarzeń 90 dni bez zmian; tylko dokumentacja, skrypt w E8.
History: brak

Approval readiness: PASS — R1 (D2: A), R2 (D3: A), R3 (D4: A), R4 (D5: A), R5 (D6: A), R6 (D7: C); struktura: D1 A
(Original arrangement). Pozostałe ustalenia (A3, A5, C1, P1, helper ciasteczek e2e, inwentarz tras) to wykonanie
i dowód zatwierdzonych D3, D14, D15, D19, D20, bez nowej zgody.

### Poza zakresem E1

- Gałąź MFA logowania, `mfa/verify`, setup/enable/disable, `MfaGuard`, `create-admin`: E2 (§8).
- `POST /account/password` i blokada przez admina: E3 (V08 i V10 w E1 częściowo, §8).
- Skrypt `db/maintenance/retention.sql`: E8 (opis kolejności już w `11` p.7, R6).
- Outbox e-maili i liczniki limitów współdzielone między instancjami: dług SD04 w `13` (D22).
- Lista sesji i zdalne wylogowanie: `PROPOSED` w `13` (ENG-41).

### Co już istnieje (E0a)

- `OriginGuard` (`backend/src/common/auth/origin.guard.ts:11-20`): zostaje; E1 dokłada tylko zapis `ORIGIN_REJECTED`
  przez `SecurityEventsService` (agregacja R2).
- `JwtAuthGuard` (`jwt-auth.guard.ts:10-16`): dziś odrzuca wszystko poza `@Public()`; E1 przepisuje go na pełną
  weryfikację 4.6 (jedno zapytanie, §3 p.8), zachowując zachowanie dla tras publicznych.
- Rejestr `ErrorCode` (`error-codes.ts:1-36`): ma już `INVALID_TOKEN`, `INVALID_CREDENTIALS`, `EMAIL_NOT_VERIFIED`,
  `SERVICE_BUSY`; E1 nie dodaje kodów.
- Konfiguracja `MAIL_TRANSPORT`, `MAIL_DAILY_BUDGET`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` (`app-config.ts:87-110`):
  gotowa, moduł `mail` ją czyta.
- Schemat `users`, `sessions`, `refresh_tokens`, `email_tokens`, `security_events` (`schema.prisma:122-200, 396-412`):
  wystarcza bez migracji (A5).
- Harness e2e (`backend/test/create-app.ts`, `database.ts`) i reset throttlera: używane bez zmian, plus helper
  ciasteczek.

### Przepływ sesji (diagram)

```
login ──> passwords.verify (semafor 2/50) ──fail──> licznik (UPDATE…RETURNING, commit osobno) ──> 401
  │ ok                                                     └─ =5 → locked_until, ACCOUNT_LOCKED, mail po commicie
  └─> $transaction{ session + refresh_token + LOGIN_SUCCESS } ──> cookies (access 15 min, refresh 7 d) ──> 200
żądanie ──> JwtAuthGuard: JWT (HS256, iss, aud, exp) ──> session+user (1 zapytanie) ──> ACTIVE? ──> request.user
refresh ──> hash → token ──> warunkowe zużycie ──0 wierszy──> reuse: revoke session; następca użyty? HIGH : WARN ──> 401
              └─1 wiersz──> $transaction{ nowy token } ──> nowe cookies ──> 204
```

### Tryby awarii

| Ścieżka | Realna awaria | Test / obsługa | Widoczne dla użytkownika |
|---|---|---|---|
| wysyłka e-maila | Mailpit/Resend nie odpowiada | timeout 10 s, ponowienie, `EMAIL_FAILED`; test odrzuconego mocka | nie (202 jak zawsze), operator widzi zdarzenie |
| `runAfterCommit` | zadanie zaplanowane w callbacku transakcji | test rollback → brak maila (A3) | nie dotyczy (błąd programisty łapany testem) |
| agregacja zdarzeń | restart w trakcie okna | pierwszy wiersz zostaje, licznik ginie (R2, opisane) | nie; operator widzi pierwszy ślad |
| zapis zdarzenia sukcesu | błąd INSERT | rollback w tej samej transakcji (C1) | tak: 500 z `requestId`, sesja nie powstaje |
| logowanie pod zalewem | kolejka Argon2 pełna | 503 `SERVICE_BUSY` z `Retry-After`; test semafora | tak: komunikat „spróbuj za chwilę” |
| refresh w dwóch kartach | wyścig o ten sam token | Web Lock + warunkowe zużycie; test równoległy → 1 sukces | przy przegranej: ponowne logowanie (WARN, nie HIGH) |

Krytyczne luki (bez testu, bez obsługi i po cichu): brak.

### Równoległość

| Krok | Moduły | Zależy od |
|---|---|---|
| zdarzenia i after-commit | `backend/src/security-events/`, `backend/src/common/` | — |
| mail | `backend/src/mail/` | zdarzenia i after-commit |
| auth backend | `backend/src/auth/`, `backend/src/common/auth/` | zdarzenia, mail |
| frontend lib i Jest | `frontend/lib/`, `frontend/` (config) | — (kontrakt z `06`) |
| ekrany auth | `frontend/app/` | frontend lib, auth backend (do e2e/qa) |

Tor A: zdarzenia → mail → auth backend. Tor B: frontend lib → ekrany. Start A + B razem; ekrany scalają się po auth
backend. Konflikt: `backend/src/app.module.ts` (rejestracja modułów) tylko w torze A.

## Implementation Tasks
Synthesized from this review's findings. Each task derives from a specific finding above.

- [ ] **T1 (P1, human: ~3 h / CC: ~15 min)** — security-events — agregacja bez `UPDATE` (pierwszy wiersz + podsumowanie)
  - Surfaced by: Architecture — A1/R2, `migrations/…_grants/migration.sql:7-12`
  - Files: `backend/src/security-events/`
  - Verify: e2e 3 złe Origin → 1 wiersz, po flushu `count = 3`
- [ ] **T2 (P1, human: ~2 h / CC: ~10 min)** — auth — `verify-email` i `reset-password` z warunkowym przejściem statusu
  - Surfaced by: Architecture — A2/R3, `auth.md` 4.1a i 4.7
  - Files: `backend/src/auth/auth.service.ts`
  - Verify: e2e blokada po wydaniu tokenu → 400, status i hasło bez zmian
- [ ] **T3 (P1, human: ~1 h / CC: ~5 min)** — common — `runAfterCommit` wywoływany po `await $transaction`
  - Surfaced by: Architecture — A3, `decisions.md:493-496`
  - Files: `backend/src/common/after-commit.ts`, serwisy auth
  - Verify: unit rollback → mock maila nie wywołany
- [ ] **T4 (P2, human: ~1 h / CC: ~5 min)** — mail — oba transporty przez `fetch` z timeoutem i ponowieniem
  - Surfaced by: Scope — S1/R1, `notifications.md:8`
  - Files: `backend/src/mail/`
  - Verify: unit kontraktu wysyłki dla `mailpit` i `resend` (mock `fetch`)
- [ ] **T5 (P2, human: ~1 h / CC: ~5 min)** — auth — próg części lokalnej e-maila w polityce haseł
  - Surfaced by: Code Quality — C4/R4, `auth.md:72`
  - Files: `backend/src/auth/passwords.service.ts`, `auth.constants.ts`
  - Verify: unit V16 z przypadkami `a@`, `jan@`, `jankowalski@`
- [ ] **T6 (P2, human: ~1 h / CC: ~5 min)** — frontend — Jest + ts-jest i testy `frontend/lib`
  - Surfaced by: Tests — T1/R5, `frontend/package.json:4-9`
  - Files: `frontend/jest.config.cjs`, `frontend/package.json`, `frontend/lib/*.test.ts`
  - Verify: `pnpm --filter frontend test` (VX09, odświeżenie, `next`)
- [ ] **T7 (P2, human: ~1 h / CC: ~10 min)** — backend test — inwentarz tras D14/D20 i helper ciasteczek `Secure`
  - Surfaced by: Tests — `http-baseline.e2e-spec.ts:18`, agent supertest
  - Files: `backend/test/`
  - Verify: `pnpm --filter backend test:e2e -t "D14"`
- [ ] **T8 (P2, human: ~30 min / CC: ~5 min)** — auth — `LOGIN_SUCCESS` i zdarzenia sukcesu w transakcji skutku
  - Surfaced by: Code Quality — C1, `auth.md` 4.4
  - Files: `backend/src/auth/sessions.service.ts`
  - Verify: e2e z wymuszonym błędem zapisu zdarzenia → brak sesji
- [ ] **T9 (P3, human: ~20 min / CC: ~2 min)** — auth — guard jednym zapytaniem, mapy w pamięci czyszczone przy flushu
  - Surfaced by: Performance — §3 p.8, R2
  - Files: `backend/src/common/auth/jwt-auth.guard.ts`, `backend/src/mail/`, `backend/src/security-events/`
  - Verify: przegląd kodu w `/review`

### Nierozstrzygnięte decyzje

Brak.

### Podsumowanie przeglądu

- Step 0: Scope Challenge — scope accepted as-is (struktura: Original arrangement, D1)
- Reality rows: 7/7 applicable rows emitted (`PLAN_REALITY: phase=eng rows=7/7 verdict=complete`), 1 unverified premise (ciasteczko `Secure` na `http://localhost` w Firefoksie)
- Architecture Review: 4 issues found
- Code Quality Review: 2 issues found
- Test Review: diagram produced, 3 gaps identified
- Performance Review: 2 issues found
- NOT in scope: written
- What already exists: written
- TODOS.md updates: 1 item proposed to user (R6, zrobione od razu w `11`)
- Failure modes: 0 critical gaps flagged
- Unresolved decisions: 0 in this review
- Outside voice: codex, unavailable (CLI nie zainstalowany; zastępczy subagent nieuruchomiony bez prośby użytkownika)
- Parallelization: 2 lanes, 2 parallel / 3 sequential
- Lake Score: 6/6 = odpowiedzi z wyborem opcji 10/10 / odpowiedzi z oceną kompletności

## Przegląd /plan-eng-review E2 (2026-12-24)

Cel przeglądu (stały): części MFA tego pliku (§1-§8), wiersz E2 w `14-plan-implementacji.md`, decyzje D3, D6, D29, D30,
wiersze `/account/mfa/*` i `/auth/mfa/verify` w `06-rest-api.md`, wiersze V20, V21, VE03, VE04, VE12 w
`12-weryfikacja.md` i kod E1 na `feat/e2-mfa` (HEAD ce03f0e). Wejście z /office-hours (zatwierdzone):
`~/.gstack/projects/GolabEx/lukas-feat-e2-mfa-design-20261224-122655.md`. Założenia P1-P4 (odpowiedź D6 w /office-hours)
i podejście A (D7): wymuszenie MFA dla admina to reguła `RolesGuard` w E3, nie osobny `MfaGuard` w E2.

### Zakres E2 (Scope Challenge B)

feature answers: brak proponowanych cięć funkcji; structure: A Original arrangement (odpowiedź D9, 2026-12-24);
accepted scope: wiersz E2 z `14` z poprawką D7 (bez `MfaGuard`), układ: `backend/src/auth/` (`mfa.crypto.ts` czyste
funkcje, `mfa.service.ts`, `mfa.controller.ts` dla `/account/mfa/*`, `mfa/verify` w `auth.controller.ts`, DTO
w `auth.dto.ts`), `backend/src/cli/create-admin.ts`, 3 szablony w `backend/src/mail/` (P2), frontend `/login/mfa`
i `/account/security`; pending remedies: M1, M2, M3, M4.

### Decision ledger E2

### M1: błędne hasło i kod na trasach step-up a blokada konta
Finding: S1, P1, pewność 8/10, `docs/design/auth.md:150` („`setup { currentPassword }`: złe hasło → 401”), recenzent: Claude (plan-eng-review).
Plan baseline: oryginalna propozycja: `setup`/`enable`/`disable` sprawdzają `currentPassword` (i kod), błąd → 401; brak reguły licznika.
Runtime evidence: kod nie istnieje; blokada konta działa tylko w `/auth/login` (`backend/src/auth/auth.service.ts`).
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| M1 licznik blokady na step-up | brak, pending | złe hasło i zły kod liczone do `failed_login_count`, zapis commitowany osobno (3.2), przy 5 → `locked_until` i wylogowanie wszystkich sesji | tylko limit per IP |
| limit per IP tras `/account/mfa/*` | brak | 5/min/IP (wspólne dla A i B) | 5/min/IP |
| M2, M3, M4 | pending | pending | pending |

Question D10:
D10 — Czy błędne hasło i kod na trasach MFA liczą się do blokady konta? Złodziej sesji może zgadywać hasło przez `setup`.
Header: Step-up
Options:
A) Licz do blokady (recommended)
Złe `currentPassword` i zły kod w setup/enable/disable podnoszą ten sam licznik co logowanie; przy 5 w 15 min konto blokowane, sesje unieważnione, e-mail do właściciela. Do tego 5/min/IP. Test e2e: 5 złych haseł przez setup → `locked_until`.
B) Tylko limit per IP
5/min/IP bez licznika konta. Prostsze, ale złodziej sesji z wieloma IP zgaduje hasło bez końca.

State: approved
Actual answer: A) Licz do blokady (odpowiedź D10, 2026-12-24)
Accepted scope: złe `currentPassword` i zły kod w `setup`/`enable`/`disable` podnoszą `failed_login_count` (reguła 3.1), zapis commitowany osobno (3.2); przy 5 w 15 min `locked_until`, unieważnienie wszystkich sesji, e-mail `account-locked`; limit 5/min/IP na każdej trasie `/account/mfa/*`; test e2e VE25.
History: -

### M2: reset licznika prób po haśle, przed drugim składnikiem
Finding: S2, P1, pewność 9/10, `docs/design/auth.md:101` („6. Sukces: reset licznika i okna”) przed `:102` („7. MFA włączone → ciasteczko wyzwania”), recenzent: Claude (plan-eng-review).
Plan baseline: oryginalna propozycja: poprawne hasło zeruje licznik, potem wyzwanie MFA.
Runtime evidence: E1 zeruje licznik po haśle (`auth.service.ts`, gałąź sukcesu); gałęzi MFA jeszcze nie ma.
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| M2 moment zerowania licznika dla konta z MFA | po haśle | dopiero po udanym `mfa/verify` | po haśle (dług w `13`) |
| konto bez MFA | po haśle | po haśle (bez zmian) | po haśle |
| M1, M3, M4 | pending | pending | pending |

Question D11:
D11 — Kiedy zerować licznik prób dla konta z MFA? Teraz napastnik znający hasło zeruje licznik i dostaje nowe 5 prób kodu co 15 min.
Header: Licznik MFA
Options:
A) Zeruj po mfa/verify (recommended)
Dla konta z MFA licznik zeruje dopiero udane `mfa/verify`; poprawne hasło go nie rusza. Test e2e: hasło, 4 złe kody, hasło, 1 zły kod → blokada.
B) Zostaw, opisz jako dług
Bez zmian; ~480 prób kodu na dobę, przy 3 ważnych kodach w oknie ±1 to ~0,14% szans na dobę. Wpis SD w `13`.

State: approved
Actual answer: A) Zeruj po mfa/verify (odpowiedź D11, 2026-12-24)
Accepted scope: dla konta z `mfa_enabled` poprawne hasło nie zeruje licznika; zeruje go udane `mfa/verify` (w tej samej transakcji co sesja); konto bez MFA bez zmian; test e2e VE26.
History: -

### M3: odzyskanie MFA admina po utracie telefonu i kodów
Finding: S3, P2, pewność 8/10, `docs/design/auth.md:156` („`disable { currentPassword, code }`: zabronione dla `ADMIN`”), recenzent: Claude (plan-eng-review).
Plan baseline: oryginalna propozycja: admin nie wyłącza MFA; ścieżka odzyskania nieopisana.
Runtime evidence: brak `create-admin` i brak kodu MFA.
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| M3 odzyskanie MFA admina | brak | `create-admin --reset-mfa <email>` (tylko z dostępem do kontenera): czyści sekret i kody, `mfa_enabled = false`, unieważnia sesje, zdarzenie `MFA_DISABLED` (WARN, aktor CLI), e-mail do właściciela | brak ścieżki; ręczna zmiana w bazie opisana w `13` i runbooku |
| M1, M2, M4 | pending | pending | pending |

Question D12:
D12 — Jak admin odzyskuje dostęp po utracie telefonu i kodów zapasowych?
Header: Reset MFA
Options:
A) Tryb --reset-mfa w CLI (recommended)
Operator z dostępem do kontenera (ma już `.env`, więc nie zyskuje nowych uprawnień) czyści MFA admina; zdarzenie i e-mail. Test e2e funkcji serwisu wywoływanej przez CLI.
B) Brak, ręcznie w bazie
Zero kodu; operator pisze SQL ręcznie, bez zdarzenia i maila. Opis w `13` i runbooku.

State: approved
Actual answer: A) Tryb --reset-mfa w CLI (odpowiedź D12, 2026-12-24)
Accepted scope: `create-admin --reset-mfa <email>`: czyści `mfa_secret_enc`, `mfa_pending_secret_enc`, `mfa_last_step`, kody zapasowe, `mfa_enabled = false`, unieważnia sesje, zdarzenie `MFA_DISABLED` (WARN, `actor = cli`), e-mail `mfa-disabled`; jedna transakcja; test e2e funkcji serwisu VE27.
History: -

### M4: `qrcode` 1.5 ciągnie `yargs@15` do zależności runtime
Finding: S4, P3, pewność 9/10, `docs/10-komponenty-i-cve.md:52` („`qrcode` | 1.5.x | QR do konfiguracji MFA”); `qrcode@1.5.4/package.json` dependencies: `dijkstrajs`, `pngjs`, `yargs` [measured: jsdelivr], recenzent: Claude (plan-eng-review).
Plan baseline: oryginalna propozycja: `qrcode` 1.5.x w backendzie, QR jako data URL.
Runtime evidence: zależności nie ma jeszcze w `backend/package.json`.
Comparison grid:

| Wybór | Obecnie | A | B |
|---|---|---|---|
| M4 generowanie QR | `qrcode` w backendzie (plan) | `qrcode` w backendzie, `yargs`/`pngjs`/`dijkstrajs` wpisane do `10` z analizą CVE (`yargs` używany tylko przez bin, nie przez `toDataURL`) | bez QR: tylko `otpauthUri` i sekret do ręcznego wpisania; `qrcode` usunięty z `10` i `06` |
| M1, M2, M3 | pending | pending | pending |

Question D13:
D13 — Zostawić `qrcode` (z `yargs` w drzewie), czy zrezygnować z QR?
Header: QR
Options:
A) Zostaw qrcode (recommended)
QR jak w planie; 3 tranzytywne zależności wpisane do `10` z wynikiem `pnpm audit`. Skanowanie telefonem działa od razu.
B) Bez QR
Brak zależności; użytkownik przepisuje 32-znakowy sekret ręcznie. Gorsze UX i trudniejszy pokaz.

State: approved
Actual answer: A) Zostaw qrcode (odpowiedź D13, 2026-12-24)
Accepted scope: `qrcode` 1.5.x w backendzie, `toDataURL`; `dijkstrajs`, `pngjs`, `yargs` wpisane do `10` z wynikiem `pnpm audit` przy dodaniu zależności.
History: -

Approval readiness: PASS (M1 ← D10, M2 ← D11, M3 ← D12, M4 ← D13; wszystkie odpowiedzi 2026-12-24).

Ustalenia A1-A5, Q1-Q3 poniżej rozstrzygnięte auto-decyzją: opcja rekomendowana (preferencja użytkownika z 2026-12-24:
„nic mi sie nie pytaj, chyba ze cos jest naprawde wazne albo krytyczne”), zapisane w planie powyżej.

### Reality rows E2

| Założenie | Twierdzenie | Dowód | Werdykt |
|---|---|---|---|
| schemat ma pola MFA | bez migracji | `backend/prisma/schema.prisma:133-136`, `:162`, `:205-214` | prawda |
| klucz MFA walidowany przy starcie | fail closed | `backend/src/config/app-config.ts:64-67` | prawda |
| CSP pozwala QR jako data URL | `img-src data:` | `frontend/lib/csp.ts` (`contentSecurityPolicy`) | prawda |
| `/auth/me` zwraca stan MFA | `mfaEnabled`, `mfaSession` | `docs/06-rest-api.md:84` | prawda (kontrakt), kod E1 |
| rola aplikacji może kasować kody | `DELETE` na tabelach | `backend/prisma/migrations/20261223000100_grants/migration.sql:11` | prawda |
| otplib 13: `epochTolerance`, `timeStep` | async `verify` | `@otplib/totp@13.4.0/dist/index.d.ts` (jsdelivr) | prawda |
| brak tras `/admin/*` w E2 | `RolesGuard` w E3 | `docs/14-plan-implementacji.md:24`, `backend/src/app.module.ts:37-39` | prawda |

REALITY: premise-table pass 7 założeń, unverified=0 `docs/design/auth.md` (tabela wyżej)
REALITY: already-done pass brak remote; `git log -- backend/src/auth` bez commitów MFA po ce03f0e `backend/src/auth/auth.service.ts:273`
REALITY: surface-check pass trasy z `06-rest-api.md:79,95-97`, CLI `create-admin` nowe (brak w `package.json`), API otplib sprawdzone w d.ts `docs/10-komponenty-i-cve.md:51`
REALITY: binding-decisions pass D6 p.1-7 zachowane, p.8-13 dopisane przed kodem `docs/decisions.md` (D6)
REALITY: numbers pass ~480 prób/dobę [estimated: 5 na 15 min × 96]; ~20 plików [estimated] `docs/design/auth.md:101`
REALITY: deferred-asks pass brak powiązanego zgłoszenia; reguła MFA dla admina świadomie w E3 `docs/14-plan-implementacji.md:24`
REALITY: pr-count pass jeden commit na krok, jedna gałąź `feat/e2-mfa` (brak `.gstack/ship-policy.json`) `CLAUDE.md` §7

### 1. Architektura

- [P2] (confidence: 8/10) `docs/design/auth.md` §4.3 (przed przeglądem: „1. Ciasteczko wyzwania zweryfikowane … 2. `locked_until > now()` → 401”) — A1: `mfa/verify` nie sprawdzał statusu konta ani `mfa_enabled`; konto zablokowane albo z zresetowanym MFA w ciągu 5 min wyzwania dostałoby sesję. Dopisane do §4.3 p.2.
- [P2] (confidence: 8/10) §4.8 (przed: „poprawny kod z sekretu oczekującego → przeniesienie do `mfa_secret_enc`”) — A2: `enable` nie zapisywał `mfa_last_step`, więc ten sam kod logował w oknie ±1; stare kody zapasowe zostawały po ponownym włączeniu. Dopisane.
- [P2] (confidence: 9/10) `docs/04-rbac.md:55`, `docs/design/admin.md:8`, `docs/14-plan-implementacji.md:23`, §4.6, §8 — A3: odwołania do `MfaGuard` sprzeczne z D7. Poprawione na regułę w `RolesGuard` (D6 p.8).
- [P3] (confidence: 7/10) §4.8 (przed: „`disable { currentPassword, code }`: zabronione dla `ADMIN`.”) — A4: `disable` nie unieważniał innych sesji (niespójne z `enable` i resetem hasła). Dopisane.
- [P3] (confidence: 8/10) `docs/06-rest-api.md:95-97` — A5: brak kodów błędów dla `disable` przy wyłączonym MFA i `enable` bez `setup`. Dodane `MFA_NOT_ENABLED`, `MFA_SETUP_REQUIRED`; admin przy `disable` → 403 `FORBIDDEN`.

Dispositions: A1-A5 accepted (auto-decyzja: rekomendowana).

### 2. Jakość kodu

- [P2] (confidence: 8/10) `backend/src/auth/auth.service.ts:273` („`private async registerFailedLogin(user: LoginCandidate, context: RequestContext)`”) — Q1: licznik blokady potrzebny w 5 miejscach (login istniejący; `mfa/verify`, `setup`, `enable`, `disable` proponowane w §4.3 i §4.8). Wyciągnięcie do `backend/src/auth/lockout.service.ts` (`registerFailure` zwraca `locked`, `isLocked`, `reset(tx, userId)`); decyzja o unieważnieniu sesji zostaje u wywołującego (step-up tak, login nie). Linie: ~-30 w `auth.service.ts`, ~+45 w nowym pliku [estimated]; zysk to jedna reguła 3.1/3.2 zamiast trzech kopii. Ryzyko wspólnej awarii: błąd w liczniku psuje blokadę wszędzie, dlatego VE04, VE25, VE26 testują każdą ścieżkę.
- [P3] (confidence: 9/10) `@otplib/totp@13.4.0` `TOTPVerifyOptions` („`readonly epochTolerance?: number | [number, number]`”) — Q2: plan zakładał API v12 („okno ±1”). W v13 `verify` jest async, `epochTolerance: 30`, wynik ma `timeStep`. `afterTimeStep` nieużywane: warunkowy `UPDATE` w bazie jest jedynym źródłem prawdy. Poprawione w §4.3.
- [P3] (confidence: 7/10) `backend/src/auth/sessions.service.ts:13` („`export type AccessClaims = { sub: string; sid: string; mfa: boolean };`”) — Q3: claim `mfa` nikt nie czyta (`jwt-auth.guard.ts:55` bierze `session.mfa`), a po `enable` jest nieaktualny do refresh. Usunięcie claimu w E2 (§4.4).

Dispositions: Q1-Q3 accepted (auto-decyzja: rekomendowana).

### 3. Testy

Framework: Jest (unit z `--experimental-vm-modules`) + supertest na `golabex_test` (CLAUDE.md §6), frontend Jest dla `frontend/lib`.

```
ŚCIEŻKI KODU                                              PRZEPŁYWY UŻYTKOWNIKA
[+] auth/mfa.crypto.ts                                    [+] Konfiguracja MFA (/account/security)
  ├── encrypt/decrypt                                       ├── [GAP] [→E2E] setup → skan QR → enable → kody raz
  │   ├── [GAP] szyfrogram ≠ sekret, IV losowy (V21)        ├── [GAP]        złe hasło / zły kod → komunikat ogólny
  │   └── [GAP] zmiana bajtu → błąd tagu GCM (V21)          └── [GAP]        ponowny setup nadpisuje oczekujący
  ├── recoveryCodeHash: [GAP] normalizacja (VE28)         [+] Logowanie z MFA (/login → /login/mfa)
  └── generateRecoveryCodes: [GAP] 10 unikalnych, format    ├── [GAP] [→E2E] hasło → kod → sesja mfa=true (V20)
[+] auth/mfa.service.ts                                     ├── [GAP] [→E2E] kod zapasowy → sesja + e-mail (VE28)
  ├── setup: [GAP] 400/401/409, oczekujący (VE12)           ├── [GAP]        wyzwanie wygasłe → /login (UNAUTHENTICATED)
  ├── enable: [GAP] 409 x2, last_step, stare kody (A2)      └── [GAP]        podwójne kliknięcie → drugi 401 (powtórka)
  ├── disable: [GAP] 403 admin, 409, sesje (A4, A5)       [+] Admin bez MFA
  ├── verify: [GAP] TOTP, zapasowy, powtórka (V20, VE03)    └── [GAP] [→E2E] /me → przekierowanie na setup (UI, VX)
  │   ├── [GAP] blokada / status / mfa_enabled (VE04, A1)  [+] create-admin (CLI)
  │   └── [GAP] reset licznika po sukcesie (VE26)           ├── [GAP] istniejący e-mail → kod 1, bez zmian (VE27)
  └── step-up: [GAP] licznik + wylogowanie (VE25)           └── [GAP] --reset-mfa → sesje, zdarzenie (VE27)
[+] auth/lockout.service.ts
  └── [★★★ TESTED] login: VE04 (backend/test/auth.e2e-spec.ts) — po wyciągnięciu musi pozostać zielony
[+] auth.service.ts login (gałąź MFA)
  ├── [GAP] mfaRequired=true + ciasteczko wyzwania, bez sesji (V20)
  └── [GAP] licznik bez zmian dla konta z MFA (VE26)

COVERAGE: 1/24 ścieżek z testem (4%) | kod: 1/16 | przepływy: 0/8 (plan przed kodem)
QUALITY: ★★★:1 | GAPS: 23 (6 E2E)
```

Legend: ★★★ zachowanie + brzegi + błędy | ★★ szczęśliwa ścieżka | ★ smoke; [→E2E] test integracyjny.

Wymagane testy (zatwierdzone razem z zachowaniem):
- `backend/src/auth/mfa.crypto.spec.ts` (unit): V21, normalizacja kodów, 10 unikalnych kodów w formacie.
  Value: protects=sekret TOTP nieczytelny i nienaruszalny w bazie; fails_when=stały IV, brak tagu albo zła normalizacja; why_new=brak kodu MFA; seam=none; no_claim=zarządzanie kluczem
- `backend/test/mfa.e2e-spec.ts` (e2e): V20 (część E2), VE03 (równoległy kod TOTP i zapasowy → jeden sukces), VE04 (MFA przy blokadzie), VE12, VE25, VE26, VE27, VE28, A1, A2, A4, A5.
  Value: protects=drugi składnik i blokada konta na prawdziwym Postgresie; fails_when=odczyt-zapis zamiast warunkowego UPDATE albo zerowanie licznika po haśle; why_new=auth.e2e-spec nie zna MFA; seam=none; no_claim=aplikacja uwierzytelniająca w telefonie (kod liczony w teście tym samym otplib)
- Regresja (CRITICAL): po wyciągnięciu `LockoutService` istniejące VE04 i V12/V13 w `backend/test/auth.e2e-spec.ts` bez zmian w asercjach; blokada z `/auth/login` nie unieważnia sesji (nowa asercja w VE04).
- `frontend/lib`: przekierowanie admina bez MFA i obsługa `mfaRequired` w kliencie API (test w `frontend/lib/*.test.ts`, VX15).
Tests to retire: brak.

### 4. Wydajność

No issues found. Kody zapasowe: jedno `updateMany` z indeksem `mfa_recovery_codes(user_id)` (≤ 10 wierszy na użytkownika);
TOTP i AES-GCM to mikrosekundy; Argon2 na trasach step-up idzie przez istniejący semafor (3.4) i limit 5/min/IP; QR
generowany raz na `setup`.

### Outside voice

Outside voice unavailable: codex CLI nie jest zainstalowany; zastępczy subagent Plan nie został uruchomiony, bo
subagenty tylko na wyraźną prośbę użytkownika. Brak pokrycia, nie czysty wynik. (OUTSIDE_VOICE_UNAVAILABLE)

### NOT in scope (E2)

- Reguła MFA w `RolesGuard` i 403 dla admina bez MFA: E3 (D6 p.8, brak tras admina w E2).
- WebAuthn/passkeys: kierunek w `13` (D6 odrzucone).
- Regeneracja kodów zapasowych bez wyłączania MFA: brak endpointu w `06`; użytkownik wyłącza i włącza MFA ponownie (admin: `--reset-mfa`).
- `password_changed_at` dla wyzwania MFA: SD34.

### What already exists

- Warunkowe zużycie jednorazowych sekretów (3.1), zapisy ścieżki odrzucenia commitowane osobno (3.2), `AfterCommit`
  (3.5), semafor Argon2 (`passwords.service.ts`), agregacja zdarzeń (R2), limity maili na odbiorcę
  (`mail.constants.ts`), guard czytający `sessions.mfa` (`jwt-auth.guard.ts:55`), walidacja `MFA_ENCRYPTION_KEY`
  (`app-config.ts:64`), rejestr błędów (`common/errors/error-codes.ts`). Wszystko używane ponownie; nowe tylko
  `mfa.crypto.ts`, `mfa.service.ts`, `mfa.controller.ts`, `lockout.service.ts` (wyciągnięty z `auth.service.ts`),
  `cli/create-admin.ts`, 3 szablony maili, 2 ekrany.

### Przepływ logowania z MFA (diagram)

```
POST /auth/login ──► hasło ok? ──nie──► licznik++ (3.2) ──► 401
                        │ tak
                        ├── mfa_enabled = false ──► reset licznika ──► sesja mfa=false ──► 200 {mfaRequired:false}
                        └── mfa_enabled = true  ──► licznik BEZ zmian ──► __Host-gx_mfa (5 min) ──► 200 {mfaRequired:true}
POST /auth/mfa/verify ──► wyzwanie ważne? ──nie──► 401 UNAUTHENTICATED
                        ├── locked / nie ACTIVE / mfa wyłączone ──► 401
                        ├── TOTP: verify(epochTolerance 30) ─► UPDATE last_step < timeStep ─0 wierszy─► 401 (powtórka)
                        ├── zapasowy: updateMany(user_id, hash, used_at null) ─0─► 401
                        ├── błąd ──► licznik++ (3.2), przy 5 locked_until ──► 401
                        └── sukces ──► [tx] reset licznika + sesja mfa=true + zdarzenie ──► usunięcie wyzwania
```

### Tryby awarii

| Ścieżka | Realistyczna awaria | Test / obsługa | Widoczne dla użytkownika |
|---|---|---|---|
| `mfa/verify` | zmieniony `MFA_ENCRYPTION_KEY` → błąd tagu GCM dla wszystkich kont z MFA | V21 (unit), 500 bez sesji, log błędu, README; `--reset-mfa` | tak, błąd ogólny z `requestId` |
| `mfa/verify` | zegar serwera przesunięty > 30 s → każdy kod odrzucony | brak testu; wiersz w README (NTP w Dockerze) | tak, `INVALID_CREDENTIALS` |
| `enable` | dwa `setup` z dwóch kart → kod z pierwszego QR nie pasuje | VE12 (nadpisanie oczekującego) | tak, 401 i ponowny skan |
| e-mail MFA | Mailpit/Resend nie działa | istniejące `EMAIL_FAILED` (mail.service.spec) | nie (operacja się udaje, zdarzenie w dzienniku) |
| step-up | złodziej sesji celowo blokuje konto | VE25; e-mail `account-locked` | tak, właściciel dostaje e-mail |
| `create-admin` | literówka w e-mailu / istniejące konto | VE27, kod wyjścia 1 | tak, komunikat CLI |

Critical gaps: 0 (każda ścieżka ma test albo widoczny błąd).

### Równoległość

Sequential implementation, no parallelization opportunity (jeden moduł `auth/`, frontend zależy od kontraktu API).

## Implementation Tasks E2

- [x] **T1 (P1, human: ~3 h / CC: ~10 min)** — docs — poprawki planu (ten przegląd): D6 p.8-13, §4.2-§4.10, `04`, `06`, `09`, `10`, `12`, `13`, `14`, `admin.md`
  - Surfaced by: Scope Challenge, A3
  - Files: `docs/` (zrobione w tym przeglądzie)
  - Verify: rozjazd docs ↔ kod = 0 przy `/review`
- [x] **T2 (P1, human: ~3 h / CC: ~10 min)** — auth — `mfa.crypto.ts` + V21
  - Surfaced by: Code quality (układ D9), §4.9
  - Files: `backend/src/auth/mfa.crypto.ts`, `backend/src/auth/mfa.crypto.spec.ts`
  - Verify: `pnpm --filter backend test`
- [x] **T3 (P1, human: ~2 h / CC: ~10 min)** — auth — `LockoutService` wyciągnięty z `auth.service.ts`, regresja VE04
  - Surfaced by: Code quality Q1
  - Files: `backend/src/auth/lockout.service.ts`, `backend/src/auth/auth.service.ts`, `backend/src/auth/auth.module.ts`
  - Verify: `pnpm --filter backend test:e2e` (VE04, V12, V13 zielone bez zmian asercji)
- [x] **T4 (P1, human: ~1 d / CC: ~25 min)** — auth — `setup`/`enable`/`disable` z licznikiem i sesjami (M1, A2, A4, A5) + `otplib`, `qrcode`
  - Surfaced by: M1, A2, A4, A5, Q2, M4
  - Files: `backend/src/auth/mfa.service.ts`, `mfa.controller.ts`, `auth.dto.ts`, `auth.constants.ts`, `common/errors/error-codes.ts`, `backend/package.json`
  - Verify: e2e VE12, VE25, VE28; `pnpm audit` wpisany do `10`
- [x] **T5 (P1, human: ~1 d / CC: ~20 min)** — auth — gałąź MFA logowania i `mfa/verify` (M2, A1, Q3)
  - Surfaced by: M2, A1, Q3
  - Files: `backend/src/auth/auth.service.ts`, `auth.controller.ts`, `auth.cookies.ts`, `sessions.service.ts`, `mfa.service.ts`
  - Verify: e2e V20 (część E2), VE03, VE04 (MFA), VE26
- [x] **T6 (P2, human: ~2 h / CC: ~10 min)** — mail — szablony `mfa-enabled`, `mfa-disabled`, `mfa-recovery-code-used`, limit 3/h
  - Surfaced by: P2 z /office-hours
  - Files: `backend/src/mail/mail.templates.ts`, `mail.constants.ts`, `mail.service.spec.ts`
  - Verify: `pnpm --filter backend test`
- [x] **T7 (P1, human: ~3 h / CC: ~15 min)** — cli — `create-admin` i `--reset-mfa` (M3), zdarzenie `ADMIN_CREATED`
  - Surfaced by: M3, §4.10
  - Files: `backend/src/cli/create-admin.ts`, `backend/src/security-events/`, `README.md`
  - Verify: e2e VE27; ręcznie `docker compose exec backend node dist/cli/create-admin.js`
- [x] **T8 (P1, human: ~1 d / CC: ~30 min)** — frontend — `/login/mfa`, `/account/security` (setup, enable, kody raz, disable), przekierowanie admina
  - Surfaced by: Testy (przepływy), `design/ui.md` §6
  - Files: `frontend/app/login/mfa/`, `frontend/app/account/security/`, `frontend/lib/`
  - Verify: `pnpm --filter frontend test` (VX15), `/qa` na 375 i 1280 px
- [x] **T9 (P2, human: ~2 h / CC: ~10 min)** — docs — zamknięcie: `08`, `fragmenty-kodu.md`, `scenariusz-obrony.md` (trzy pokazy), `state.md`
  - Surfaced by: Definition of Done
  - Files: `docs/`
  - Verify: `/document-release`

### Nierozstrzygnięte decyzje E2

Brak.

### Podsumowanie przeglądu E2

- Step 0: Scope Challenge — scope accepted as-is (struktura: Original arrangement, D9)
- Reality rows: 7/7 applicable rows emitted, 0 unverified premises
- Architecture Review: 5 issues found
- Code Quality Review: 3 issues found
- Test Review: diagram produced, 23 gaps identified (plan przed kodem; wszystkie przypisane do T2-T8)
- Performance Review: 0 issues found
- NOT in scope: written
- What already exists: written
- TODOS.md updates: 0 items proposed to user (brak `TODOS.md`; zadania w planie i `13`)
- Failure modes: 0 critical gaps flagged
- Unresolved decisions: 0 in this review
- Outside voice: codex, unavailable (CLI nie zainstalowany; subagent nieuruchomiony bez prośby użytkownika)
- Parallelization: 1 lane, 0 parallel / 9 sequential
- Lake Score: 4/4 = odpowiedzi z wyborem opcji 10/10 (D10, D11) albo najwyższej oceny (D12, D13) / odpowiedzi z oceną kompletności (D9 bez oceny)

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Outside Review | codex (`/plan-eng-review` outside voice) | Independent 2nd opinion | 2 | unavailable | codex CLI not installed (E1, E2); no native substitute dispatched |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 2 | ISSUES OPEN | E2: 31 issues (5 arch, 3 code, 23 test gaps przed kodem), 0 critical gaps; E1: 11 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **OUTSIDE COVERAGE:** codex, plan-review, unavailable w E1 i E2 (CLI nie zainstalowany), brak ustaleń; to brak pokrycia, nie czysty wynik.
- **VERDICT:** brak przeglądów CLEAR; Eng Review E2 ma status ISSUES OPEN, bo ustalenia zamieniono w zmiany planu (D6 p.8-13, §4.2-§4.10) i zadania T1-T9, a luki testowe dotyczą kodu, który jeszcze nie istnieje; eng review required przed `/ship` (`/review` + `/cso` na kodzie E2).

NO UNRESOLVED DECISIONS
