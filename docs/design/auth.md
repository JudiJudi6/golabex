# Design: uwierzytelnianie, sesje, MFA

Status: PROJEKT (przed E1/E2). Decyzje: D3, D4, D5, D6, D13, D19, D22, D29, D30. Zagrożenia: T01-T07, T31, T33, T35.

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
| `TOKEN_BYTES` | 32 |
| `RECOVERY_CODES_COUNT` | 10 |
| `JWT_ISSUER` / `JWT_AUDIENCE` / `JWT_MFA_AUDIENCE` | `golabex` / `golabex-api` / `golabex-mfa` |

## 2. Ciasteczka

| Nazwa | Zawartość | Atrybuty |
|---|---|---|
| `__Host-gx_access` | JWT sesji | `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=900` |
| `__Secure-gx_refresh` | losowy token 32 B (base64url) | `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=604800` |
| `__Host-gx_mfa` | JWT wyzwania MFA (`aud=golabex-mfa`, `sub`) | `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=300` |

## 3. Przepływy

### 3.1. Rejestracja
1. Walidacja DTO (`email` ≤ 254, `displayName` 3-40 znaków `[\p{L}\p{N} _.-]`, `password` wg polityki).
2. Polityka hasła: długość, lista 10k (`backend/src/auth/common-passwords.txt`, ładowana raz do `Set`), nie zawiera
   lokalnej części e-maila.
3. Jeśli e-mail istnieje: wyślij „Someone tried to create an account with your email”, zwróć to samo co niżej.
4. Inaczej: `users` (`PENDING_VERIFICATION`, hash Argon2id) + `email_tokens` (`VERIFY_EMAIL`, hash) w transakcji;
   po commicie e-mail z linkiem `${APP_ORIGIN}/verify-email?token=…`.
5. `202 { message: "If the address can be registered, we sent a confirmation email." }`.

Token w URL: strona `/verify-email` odczytuje token i wysyła go `POST`em (token nie ląduje w logach Caddy jako
część żądania API; `Referrer-Policy: no-referrer` na tej stronie).

### 3.2. Logowanie
1. Throttling 5/min/IP. Wyszukanie użytkownika po e-mailu (`citext`).
2. Brak użytkownika → `argon2.verify(DUMMY_HASH, password)` → 401.
3. `locked_until > now()` → weryfikacja i tak liczona (czas stały) → 401 + zdarzenie `LOGIN_LOCKED`.
4. Złe hasło → `failed_login_count++`; przy 5 → `locked_until = now() + 15 min`, e-mail do właściciela,
   zdarzenie `ACCOUNT_LOCKED` (`WARN`) → 401.
5. Status `BLOCKED` → 401 (ten sam komunikat). Status `PENDING_VERIFICATION` → 403 `EMAIL_NOT_VERIFIED`
   (tylko po poprawnym haśle, więc nie zdradza istnienia konta).
6. Sukces: reset licznika; jeśli hash ma stare parametry → rehash.
7. MFA włączone → ciasteczko wyzwania, `200 { mfaRequired: true }`. Inaczej → sesja (3.4).
8. Admin bez MFA → sesja z `mfa=false`; frontend kieruje na konfigurację; `/admin/*` zwraca 403 `MFA_REQUIRED`.

### 3.3. Weryfikacja MFA
1. Ciasteczko wyzwania zweryfikowane (`aud=golabex-mfa`).
2. Kod 6 cyfr: odszyfrowanie sekretu, `otplib` z oknem ±1 krok; krok ≤ `mfa_last_step` → odrzucenie.
3. Albo kod zapasowy (format `xxxxx-xxxxx`): `sha256` → wyszukanie nieużytego → oznaczenie `used_at`.
4. Porażka liczona jak złe hasło (licznik i blokada).
5. Sukces: zapis `mfa_last_step`, usunięcie ciasteczka wyzwania, sesja z `mfa=true`.

### 3.4. Utworzenie sesji
`sessions` (user, `mfa`, IP, user-agent obcięty do 200 znaków, `expires_at`) + `refresh_tokens` (hash) →
access JWT `{ sub, sid, mfa }` → ciasteczka → zdarzenie `LOGIN_SUCCESS`.

### 3.5. Refresh
1. Hash ciasteczka → `refresh_tokens` z sesją.
2. Brak → 401. Sesja unieważniona/wygasła → 401.
3. **`used_at` ustawione → reuse**: unieważnij sesję (`revoked_reason = 'refresh_reuse'`), zdarzenie
   `REFRESH_TOKEN_REUSE` (`HIGH`), 401.
4. Inaczej w transakcji: `used_at = now()`, nowy token, nowy access JWT.
Wyścig dwóch kart odświeżających naraz: drugi refresh zobaczy `used_at` → wylogowanie tej sesji. Akceptujemy
(bezpieczniejsza strona); frontend serializuje refresh (jedno żądanie naraz).

### 3.6. Guard na każdym żądaniu
JWT (alg, iss, aud, exp) → `sessions` po `sid` (nieunieważniona, niewygasła, `user_id = sub`) → `users`
(`ACTIVE`) → `request.user = { id, role, sessionId, mfa }`.

### 3.7. Reset hasła
`forgot-password`: zawsze 202; jeśli konto `ACTIVE` → token `RESET_PASSWORD` (poprzednie nieużyte unieważnione),
e-mail z `${APP_ORIGIN}/reset-password?token=…`. `reset-password`: token ważny i nieużyty → nowe hasło (polityka)
→ `used_at` → unieważnienie wszystkich sesji → reset licznika blokady → e-mail „password changed” → zdarzenie.

### 3.8. MFA: konfiguracja
`setup`: nowy sekret (20 B) zaszyfrowany i zapisany jako **oczekujący** (`mfa_enabled=false`), zwraca
`otpauth://totp/GolabEx:<email>?secret=…&issuer=GolabEx` i QR jako data URL. `enable`: poprawny kod →
`mfa_enabled=true`, 10 kodów zapasowych (pokazane raz), unieważnienie innych sesji, bieżąca sesja `mfa=true`.
`disable`: hasło + kod; zabronione dla `ADMIN`.

### 3.9. Szyfrowanie sekretu TOTP
`AES-256-GCM`, klucz 32 B z `MFA_ENCRYPTION_KEY` (base64), IV 12 B losowy, zapis `version(1) || iv(12) || tag(16) || ciphertext`
w `bytea`. Bajt wersji pozwala na rotację klucza.

## 4. Zdarzenia bezpieczeństwa

`REGISTER`, `EMAIL_VERIFIED`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_LOCKED`, `ACCOUNT_LOCKED`, `LOGOUT`,
`REFRESH_TOKEN_REUSE` (HIGH), `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET`, `PASSWORD_CHANGED`, `MFA_ENABLED`,
`MFA_DISABLED`, `MFA_FAILED`, `MFA_RECOVERY_CODE_USED`, `ORIGIN_REJECTED`, `ACCESS_DENIED`.

## 5. Frontend
Strony: `/login`, `/login/mfa`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/account/security`.
Klient API: przy 401 jedna próba `POST /auth/refresh` (serializowana), potem powtórzenie żądania; druga 401 →
przekierowanie do `/login?next=<ścieżka względna>` (walidacja `next`, P34).
