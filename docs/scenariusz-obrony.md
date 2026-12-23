# Scenariusz obrony

Wymaganie: PDF §10, każdy członek zespołu omawia szczegółowo swoje rozwiązania. Ten plik rośnie od E1 (CEO-4,
CEO-9): gdy zabezpieczenie powstaje, właściciel obszaru dopisuje wiersz. W E9 tylko go domykamy.

Każdy wiersz wskazuje **istniejący test** (polecenie) albo krok w UI z dowodem `/qa` w `12-weryfikacja.md`
i oczekiwane odrzucenie. Przypisanie osób do obszarów: `14-plan-implementacji.md` (do decyzji zespołu).

## 1. Pokaz per osoba

### Osoba A: uwierzytelnianie, sesje, MFA (A04, A07)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| ciasteczka sesji `HttpOnly`, `Secure`, `SameSite=Strict`, prefiksy | `pnpm --filter backend test:e2e -t "V06"`; na żywo: zaloguj się, DevTools → Application → Cookies, w konsoli `document.cookie` | flagi i ścieżki jak w F09; `document.cookie` nie pokazuje tokenów | V06 |
| JWT z przypiętym algorytmem, `iss`, `aud` | `pnpm --filter backend test:e2e -t "V07"` | obcy sekret, `alg: none`, zły `aud`, wygasły token, obca sesja → 401 | V07 |
| sesja i status konta z bazy przy każdym żądaniu | `pnpm --filter backend test:e2e -t "V08"`; na żywo: zaloguj się, w bazie `UPDATE users SET status='BLOCKED'`, odśwież stronę | następne żądanie → 401, nagłówek strony pokazuje gościa | V08 |
| rotacja refresh tokenu i wykrycie ponownego użycia | `pnpm --filter backend test:e2e -t "V09\|VE20"` | stary token po użyciu następcy → 401, sesja odwołana, zdarzenie `REFRESH_TOKEN_REUSE` `HIGH` | V09, VE20 |
| brak enumeracji kont | `pnpm --filter backend test:e2e -t "V13"`; na żywo: logowanie na nieistniejący e-mail i na istniejący ze złym hasłem | identyczne `401 Invalid email or password`; rejestracja i reset zawsze 202 z tym samym tekstem | V13 |
| polityka haseł | `pnpm --filter backend test -t "V16"`; na żywo: rejestracja z `unbelievable` (12 znaków, z listy popularnych) i z `short` | 400 `VALIDATION_FAILED`, pod polem hasła komunikat o popularnym albo za krótkim haśle (kody `passwordTooCommon`, `passwordTooShort`) | V16 |
| Argon2id z parametrami OWASP | `pnpm --filter backend test -t "V17"`; w bazie `SELECT password_hash FROM users LIMIT 1` | `$argon2id$v=19$m=19456,t=2,p=1$...` | V17 |
| limit logowań per IP i blokada konta | `pnpm --filter backend test:e2e -t "V15\|VE04"`; na żywo: 5 złych haseł, potem poprawne | 6. próba z IP → 429; po 5 złych hasłach poprawne też dostaje 401, e-mail o blokadzie w Mailpit | V15, VE04 |
| tokeny e-mail: tylko hash w bazie, jednorazowe, równoległe użycie | `pnpm --filter backend test:e2e -t "V18\|VE03"` | w bazie 32 bajty SHA-256; drugie użycie i wygasły token → 400 `INVALID_TOKEN`; z dwóch równoległych przechodzi jedno | V18, VE03 |
| reset hasła odwołuje wszystkie sesje | `pnpm --filter backend test:e2e -t "V10"`; na żywo: dwa okna zalogowane, reset w trzecim | oba okna po odświeżeniu → gość; e-mail „Your GolabEx password was changed” | V10 |
| link z `APP_ORIGIN`, token we fragmencie | `pnpm --filter backend test:e2e -t "V19"`; na żywo: link z Mailpit, pasek adresu po wejściu | podrobiony `Host` nie zmienia linku; `#token=` znika z paska adresu od razu po wejściu | V19, VX13 |
| hasło nie trafia do logów | `pnpm --filter backend test:e2e -t "V35"`; na żywo: `docker compose logs backend \| grep -c <hasło>` | 0 trafień; ciasteczka i `set-cookie` jako `[REDACTED]` | V35 |
| wylogowanie kończy sesję także po wygaśnięciu access tokenu | `pnpm --filter frontend test -t "VX14"`; na żywo: w DevTools usuń ciasteczko `__Host-gx_access`, kliknij „Log out”, odśwież stronę | w Network: `logout` 401 → `refresh` 204 → `logout` 204; po odświeżeniu stan gościa, nie zalogowany | VX14 |
| e-mail po commicie, błąd nie zabija procesu | `pnpm --filter backend test -t "VE14"` | zadanie, które rzuca, zapisuje `AFTER_COMMIT_FAILED`, proces działa dalej | VE14 |

### Osoba B: aukcje, licytacja, współbieżność, WebSocket, upload (A05, A06, A10)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| (uzupełniane od E4) | | | |

### Osoba C: RBAC, admin, płatności, dziennik, infrastruktura (A01, A02, A03, A08, A09)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| deny by default: trasa bez `@Public()` | `pnpm --filter backend test:e2e -t "D14"` | 401 `UNAUTHENTICATED` | D14 (`http-baseline`) |
| CSRF: obcy albo brak `Origin` | `pnpm --filter backend test:e2e -t "D4"` | 403 `ORIGIN_REJECTED` | D4 |
| tylko JSON | `pnpm --filter backend test:e2e -t "VE17"` | 415 `UNSUPPORTED_MEDIA_TYPE` | VE17 |
| limit ciała 100 KB | `pnpm --filter backend test:e2e -t "413"` | 413 `PAYLOAD_TOO_LARGE` z `requestId` | D17 |
| throttling per IP | `pnpm --filter backend test:e2e -t "VX09"` | 101. żądanie → 429 z `Retry-After` | VX09 |
| brak szczegółów błędu | `pnpm --filter backend test:e2e -t "V34"` | 500 tylko z kodem i `requestId`, stack w logu serwera | V34 |
| Swagger tylko poza produkcją | `pnpm --filter backend test:e2e -t "V39"` | `/api/docs` w produkcji → 404 | V39 |
| fail closed konfiguracji | `pnpm --filter backend test -t "V38"`; na żywo pusty `JWT_ACCESS_SECRET` w `.env` i `docker compose up backend` | `CONFIG_INVALID JWT_ACCESS_SECRET: is required`, kontener nie startuje | V38 |
| role bazy i dziennik append-only | `pnpm --filter backend test:e2e database-roles` | `permission denied` dla `golabex_app`; trigger odrzuca `UPDATE` nawet właściciela | VX11, V36 |
| CSP z nonce | przeglądarka: DevTools → nagłówek `Content-Security-Policy` na `/`; w konsoli `document.body.insertAdjacentHTML('beforeend', '<img src=x onerror=alert(1)>')` | brak `alert`, w konsoli naruszenie `script-src` (handler inline bez nonce) | P10 |
| izolacja kontenerów | `docker compose exec frontend wget -qO- http://postgres:5432` | `bad address 'postgres:5432'` (frontend nie widzi sieci `data`) | VX12 |
| uprawnienia kontenerów | `docker inspect golabex-backend-1 --format "{{.Config.User}} {{.HostConfig.ReadonlyRootfs}} {{.HostConfig.CapDrop}}"` | `node true [ALL]` | V44 |
| agregacja zdarzeń bezpieczeństwa | `pnpm --filter backend test:e2e -t "VE18"` | pierwszy odrzucony `Origin` zapisany od razu, jeden wiersz podsumowania z `count` po oknie 60 s | VE18 |
| limity e-maili per odbiorca | `pnpm --filter backend test -t "VE19"` | druga wiadomość o blokadzie w ciągu godziny nie wychodzi, zdarzenie `EMAIL_SUPPRESSED` | VE19 |
| inwentarz tras | `pnpm --filter backend test:e2e route-inventory` | każda trasa opisana w `06-rest-api.md`; każda niepubliczna bez sesji → 401 | D14 |
| brak CORS | `pnpm --filter backend test:e2e -t "V12"` | odpowiedź na obcy `Origin` bez `Access-Control-Allow-Origin` | V12 |

## 2. Runbook dnia obrony

| Kiedy | Co | Kto |
|---|---|---|
| dzień wcześniej | wybudzić projekt Supabase (darmowy projekt zasypia po tygodniu bez ruchu) i sprawdzić bucket | właściciel konta Supabase |
| dzień wcześniej | świeży klon na maszynie obrony, pomiar TTHW według README (DX-15), wynik w `state.md` | osoba, która nie budowała E0a |
| dzień wcześniej | `pnpm stripe:secret`, sekret webhooka w `.env`, płatność testowa 4242 przechodzi do PAID | właściciel konta Stripe |
| dzień wcześniej | nagranie zapasowe przepływów zależnych od SaaS (płatność, zdjęcia) | zespół |
| przed pokazem | `docker compose up -d`, `pnpm cli:seed-dev`, dwa okna przeglądarki (zwykłe i prywatne) | zespół |
| przed pokazem testów e2e | baza musi mieć port na hoście: `docker compose -f docker-compose.yml -f docker-compose.override.example.yml up -d postgres` (`DEV_DB_PORT` w `.env`, gdy 5432 jest zajęty) | osoba pokazująca testy |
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
