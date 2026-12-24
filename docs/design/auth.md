# Design: uwierzytelnianie, sesje, MFA

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 (przed E1/E2). Decyzje: D3, D4, D5, D6, D13, D15, D19, D22, D29,
D30. Zagrożenia: T01-T07, T31, T33, T35.

## 1. Stałe (`backend/src/auth/auth.constants.ts`)

| Stała | Wartość |
|---|---|
| `ACCESS_TOKEN_TTL` | 15 min |
| `REFRESH_TOKEN_TTL` | 7 dni |
| `MFA_CHALLENGE_TTL` | 5 min |
| `EMAIL_VERIFICATION_TTL` | 24 h |
| `PASSWORD_RESET_TTL` | 30 min |
| `PASSWORD_MIN_LENGTH` / `MAX` | 12 / 128 |
| `MAX_FAILED_LOGINS` | 5 w oknie 15 min |
| `LOCKOUT_DURATION` | 15 min |
| `ARGON2` | `{ type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }` |
| `ARGON2_MAX_CONCURRENCY` / `ARGON2_MAX_QUEUE` | 2 / 50 (przepełnienie → 503 `SERVICE_BUSY`) |
| `TOKEN_BYTES` | 32 |
| `RECOVERY_CODES_COUNT` | 10 |
| `RECOVERY_CODE_FORMAT` | 4 grupy po 5 znaków base32 (`xxxxx-xxxxx-xxxxx-xxxxx`, 100 bitów) |
| `PENDING_ACCOUNT_RETENTION` | 7 dni (skrypt konserwacyjny, D15 p.6) |
| `JWT_ISSUER` / `JWT_AUDIENCE` / `JWT_MFA_AUDIENCE` | `golabex` / `golabex-api` / `golabex-mfa` |

## 2. Ciasteczka

| Nazwa | Zawartość | Atrybuty |
|---|---|---|
| `__Host-gx_access` | JWT sesji | `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=900` |
| `__Secure-gx_refresh` | losowy token 32 B (base64url) | `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=604800` |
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

## 4. Przepływy

### 4.1. Rejestracja
1. Walidacja DTO (`email` ≤ 254, `displayName` 3-40 znaków `[\p{L}\p{N} _.-]`, `password` wg polityki).
2. Polityka hasła: długość, lista 10k (`backend/src/auth/common-passwords.txt`, ładowana raz do `Set`), nie zawiera
   lokalnej części e-maila.
3. **Hash Argon2id liczony zawsze**, także gdy e-mail istnieje (ENG-10).
4. Jeśli e-mail istnieje: `runAfterCommit` wysyła „Someone tried to create an account with your email” (limit 1/h na
   odbiorcę, D22), odpowiedź jak niżej.
5. Inaczej: `users` (`PENDING_VERIFICATION`, hash) + `email_tokens` (`VERIFY_EMAIL`, hash) w transakcji; po commicie
   e-mail z linkiem `${APP_ORIGIN}/verify-email#token=…`.
6. `202 { message: "If the address can be registered, we sent a confirmation email." }`.

**Token we fragmencie URL** (ENG-20): `#token=…` nie trafia do żadnego żądania HTTP (ani do logu Caddy, ani do
nagłówka `Referer`). Strona `/verify-email` czyta `location.hash`, usuwa go z paska adresu (`history.replaceState`)
i wysyła token `POST`em. To samo dla `/reset-password#token=…`.

### 4.2. Logowanie
1. Throttling 5/min/IP. Wyszukanie użytkownika po e-mailu (`citext`).
2. Brak użytkownika → `argon2.verify(DUMMY_HASH, password)` → 401 `INVALID_CREDENTIALS` (zdarzenie agregowane per IP).
3. `locked_until > now()` → weryfikacja i tak liczona (czas stały) → 401 + zdarzenie `LOGIN_LOCKED`.
4. Złe hasło → licznik w oknie 15 min (reguła 3.1); przy 5 → `locked_until = now() + 15 min`, e-mail do właściciela
   (1/h), zdarzenie `ACCOUNT_LOCKED` (`WARN`) → 401. Zapisy commitowane przed odpowiedzią (3.2).
5. Status `BLOCKED` → 401 (ten sam komunikat). Status `PENDING_VERIFICATION` → 403 `EMAIL_NOT_VERIFIED`
   (tylko po poprawnym haśle, więc nie zdradza istnienia konta).
6. Sukces: reset licznika i okna; jeśli hash ma stare parametry → rehash.
7. MFA włączone → ciasteczko wyzwania, `200 { mfaRequired: true }`. Inaczej → sesja (4.4).
8. Admin bez MFA → sesja z `mfa=false`; frontend kieruje na `/account/security?setup=required`; `/admin/*` zwraca
   403 `MFA_REQUIRED`.

### 4.3. Weryfikacja MFA
1. Ciasteczko wyzwania zweryfikowane (`aud=golabex-mfa`). Wygasłe → 401 `UNAUTHENTICATED`.
2. **`locked_until > now()` → 401** (blokada obejmuje też drugi krok, ENG-25).
3. Kod 6 cyfr: odszyfrowanie sekretu, `otplib` z oknem ±1 krok; zapis kroku warunkowym `UPDATE` (3.1), 0 wierszy =
   powtórzony kod.
4. Albo kod zapasowy (`xxxxx-xxxxx-xxxxx-xxxxx`): `HMAC-SHA-256(klucz z MFA_ENCRYPTION_KEY, kod)` → warunkowe
   zużycie z `user_id` (ENG-28) → zdarzenie `MFA_RECOVERY_CODE_USED`.
5. Porażka liczona do tego samego licznika co hasło (blokada), zapis commitowany osobno.
6. Sukces: usunięcie ciasteczka wyzwania, sesja z `mfa=true`. Ciasteczko wyzwania może być użyte kilka razy w ciągu
   5 min (akceptowane, `13`, ENG-29).

### 4.4. Utworzenie sesji
`sessions` (user, `mfa`, IP, user-agent obcięty do 200 znaków, `expires_at`) + `refresh_tokens` (hash) →
access JWT `{ sub, sid, mfa }` → ciasteczka → zdarzenie `LOGIN_SUCCESS`.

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

### 4.6. Guard na każdym żądaniu
JWT (alg, iss, aud, exp) → `sessions` po `sid` (nieunieważniona, niewygasła, `user_id = sub`) → `users`
(`ACTIVE`) → `request.user = { id, role, sessionId, mfa }`, gdzie `mfa` pochodzi z `sessions.mfa`, nie z claimu
(`MfaGuard`, ENG-29).

### 4.7. Reset hasła
`forgot-password`: zawsze 202; jeśli konto `ACTIVE` **albo `PENDING_VERIFICATION`** (ENG-11) → token `RESET_PASSWORD`
(poprzednie nieużyte unieważnione), e-mail (`runAfterCommit`, limit 3/h) z `${APP_ORIGIN}/reset-password#token=…`.
`reset-password`: warunkowe zużycie tokenu → nowe hasło (polityka) → dla konta `PENDING_VERIFICATION` także
`status = ACTIVE` i `email_verified_at = now()` → unieważnienie wszystkich sesji → reset licznika blokady → e-mail
„password changed” → zdarzenie. Dzięki temu cudza rejestracja na mój adres jest odwracalna: reset z mojej skrzynki
nadpisuje hasło atakującego.

### 4.8. MFA: konfiguracja (ENG-12)
- `setup { currentPassword }`: złe hasło → 401; `mfa_enabled = true` → 409 `MFA_ALREADY_ENABLED`; nowy sekret (20 B)
  zaszyfrowany do `mfa_pending_secret_enc` (aktywny sekret nietknięty), zwraca
  `otpauth://totp/GolabEx:<email>?secret=…&issuer=GolabEx`, QR jako data URL i sekret do ręcznego wpisania.
- `enable { currentPassword, code }`: poprawny kod z sekretu oczekującego → przeniesienie do `mfa_secret_enc`,
  `mfa_enabled = true`, 10 kodów zapasowych (pokazane raz), unieważnienie innych sesji, bieżąca sesja `mfa = true`.
  Nieudane `enable` nie zmienia aktywnego sekretu.
- `disable { currentPassword, code }`: zabronione dla `ADMIN`.

### 4.9. Szyfrowanie sekretu TOTP
`AES-256-GCM`, klucz 32 B z `MFA_ENCRYPTION_KEY` (base64), IV 12 B losowy, zapis `version(1) || iv(12) || tag(16) ||
ciphertext` w `bytea`. Bajt wersji pozwala na rotację klucza. Klucz HMAC kodów zapasowych wyprowadzany z tego samego
sekretu przez HKDF-SHA-256 z inną etykietą (`golabex-recovery-codes`), więc jeden sekret w `.env` nie służy do dwóch
celów bezpośrednio.

## 5. Zdarzenia bezpieczeństwa

`REGISTER`, `EMAIL_VERIFIED`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_LOCKED`, `ACCOUNT_LOCKED`, `LOGOUT`,
`REFRESH_TOKEN_REUSE` (HIGH), `REFRESH_TOKEN_REUSE_UNCONFIRMED` (WARN), `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET`,
`PASSWORD_CHANGED`, `MFA_ENABLED`, `MFA_DISABLED`, `MFA_FAILED`, `MFA_RECOVERY_CODE_USED`, `ORIGIN_REJECTED`
(agregowane), `ACCESS_DENIED` (403 i zły podpis JWT, nie brak/wygaśnięcie tokenu).

## 6. Frontend

Trasy i ich role: autorytatywna tabela w `design/ui.md` §5. Strony auth: `/login`, `/login/mfa`, `/register`,
`/verify-email`, `/forgot-password`, `/reset-password`, `/account/security`. Stany ekranów: `ui.md` §6 (DES-9).
Klient API: przy 401 jedno odświeżenie (`POST /auth/refresh` pod Web Lock), potem powtórzenie żądania; druga 401 →
`/login?next=<ścieżka względna>` (walidacja `next`: tylko ścieżka zaczynająca się od jednego `/`, P34). 403
`MFA_REQUIRED` → `/account/security?setup=required`.

## 7. Testy (wiersze w `12-weryfikacja.md`)

V06-V21 oraz z przeglądu: równoległe zużycie refresh, kodu zapasowego, kodu TOTP, tokenu resetu i weryfikacji →
dokładnie jeden sukces; 5 równoległych złych haseł → `locked_until`; 4 złe, 16 min, 1 złe → brak blokady; MFA przy
blokadzie → 401; reset konta `PENDING` przejmuje je z powrotem; setup bez hasła/ze złym/przy włączonym MFA →
400/401/409; reuse bez użycia następcy → WARN, po użyciu → HIGH; odpowiedź rejestracji < 1 s przy mocku maila
z opóźnieniem 2 s; obie ścieżki rejestracji liczą hash.
