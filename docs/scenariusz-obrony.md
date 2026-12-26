# Scenariusz obrony

Wymaganie: PDF §10, każdy członek zespołu omawia szczegółowo swoje rozwiązania. Teorię i uzasadnienia ma [`raport.docx`](raport.docx),
tutaj jest to, co trzeba pokazać na żywo.

Każdy wiersz wskazuje **istniejący test** (polecenie) albo krok w UI z dowodem `/qa` w `12-weryfikacja.md`
i oczekiwane odrzucenie. Przypisanie osób do obszarów: `14-plan-implementacji.md` (do decyzji zespołu).

## 0. Przebieg pokazu

Wspólna część idzie jednym ciągiem na danych z `pnpm cli:seed-dev`; potem każda osoba pokazuje 2-3 zabezpieczenia ze swojej tabeli.

| Krok | Co pokazać | O czym powiedzieć | Rozdział raportu |
|---|---|---|---|
| 1 | diagram architektury | komponenty, granice zaufania, dlaczego jedna domena i brak CORS | 3 |
| 2 | rejestracja, link z Mailpit, logowanie | sesja w ciasteczkach, ta sama odpowiedź dla istniejącego konta | 5.1, 5.2 |
| 3 | administrator z kodem TOTP zatwierdza hodowcę | role z bazy, obowiązkowe MFA administratora | 5.3, 5.4 |
| 4 | hodowca wystawia aukcję ze zdjęciem | przekodowanie zdjęcia, prywatny zasobnik | 5.7 |
| 5 | licytacja w dwóch oknach | blokada wiersza, czas bazy, przedłużenie, WebSocket tylko do odczytu | 5.5 |
| 6 | koniec aukcji i płatność kartą testową 4242 | status zmienia tylko podpisany webhook | 5.6 |
| 7 | dziennik zdarzeń i alert w Mailpit | dziennik tylko do dopisywania | 5.10 |
| 8 | scenariusz wdrożenia, dług bezpieczeństwa | co zrealizowane, co proponowane, sześć pozycji P1 | 9, 10 |

Krok 6 wymaga przekazywania webhooków (`docker compose --profile stripe up -d`, README) i aukcji kończącej się w trakcie pokazu: `pnpm cli:seed-dev --ending-in 3`.

## 1. Pokaz per osoba

### Osoba A: uwierzytelnianie, sesje, MFA (A04, A07)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| ciasteczka sesji `HttpOnly`, `Secure`, `SameSite=Strict`, prefiksy | `pnpm --filter backend test:e2e -t "V06"`; na żywo: zaloguj się, DevTools → Application → Cookies, w konsoli `document.cookie` | flagi i ścieżki jak w F09; `document.cookie` nie pokazuje tokenów | V06 |
| JWT z przypiętym algorytmem, `iss`, `aud` | `pnpm --filter backend test:e2e -t "V07"` | obcy sekret, `alg: none`, zły `aud`, wygasły token, obca sesja → 401 | V07 |
| sesja i status konta z bazy przy każdym żądaniu | `pnpm --filter backend test:e2e -t "V08"`; na żywo: zaloguj się, w bazie `UPDATE users SET status='BLOCKED'`, odśwież stronę | następne żądanie → 401, nagłówek strony pokazuje gościa | V08 |
| rotacja refresh tokenu i wykrycie ponownego użycia | `pnpm --filter backend test:e2e -t "V09\|VE20"` | stary token po użyciu następcy → 401, sesja odwołana, zdarzenie `REFRESH_TOKEN_REUSE` `HIGH` | V09, VE20 |
| brak enumeracji kont | `pnpm --filter backend test:e2e -t "V13"`; na żywo: logowanie na nieistniejący e-mail i na istniejący ze złym hasłem | identyczne `401 Invalid email or password`; rejestracja i reset zawsze 202 z tym samym tekstem | V13 |
| czas odpowiedzi nie zdradza konta (D45) | `pnpm --filter backend test -t "V14"`, `pnpm --filter backend test:e2e -t "V14"`; na żywo: DevTools → Network przy złym logowaniu na istniejący i nieistniejący adres | obie odpowiedzi po ok. 300 ms; tabela pomiarów przed i po w `12` §3.9 | V14 |
| obcy nie zablokuje odzyskania konta (D47) | `pnpm --filter backend test:e2e -t "VE45"` | pierwszy dostarczony link działa mimo kolejnych próśb; po użyciu jednego reszta nieważna | VE45 |
| logowanie nie przeżywa resetu hasła (D47) | `pnpm --filter backend test:e2e -t "VE46"` | hasło, status albo MFA zmienione w trakcie sprawdzania → 401 i brak sesji | VE46 |
| polityka haseł | `pnpm --filter backend test -t "V16"`; na żywo: rejestracja z `unbelievable` (12 znaków, z listy popularnych) i z `short` | 400 `VALIDATION_FAILED`, pod polem hasła komunikat o popularnym albo za krótkim haśle (kody `passwordTooCommon`, `passwordTooShort`) | V16 |
| Argon2id z parametrami OWASP | `pnpm --filter backend test -t "V17"`; w bazie `SELECT password_hash FROM users LIMIT 1` | `$argon2id$v=19$m=19456,t=2,p=1$...` | V17 |
| limit logowań per IP i blokada konta | `pnpm --filter backend test:e2e -t "V15\|VE04"`; na żywo: 5 złych haseł, potem poprawne | 6. próba z IP → 429; po 5 złych hasłach poprawne też dostaje 401, e-mail o blokadzie w Mailpit | V15, VE04 |
| tokeny e-mail: tylko hash w bazie, jednorazowe, równoległe użycie | `pnpm --filter backend test:e2e -t "V18\|VE03"` | w bazie 32 bajty SHA-256; drugie użycie i wygasły token → 400 `INVALID_TOKEN`; z dwóch równoległych przechodzi jedno | V18, VE03 |
| reset hasła odwołuje wszystkie sesje | `pnpm --filter backend test:e2e -t "V10"`; na żywo: dwa okna zalogowane, reset w trzecim | oba okna po odświeżeniu → gość; e-mail „Your GolabEx password was changed” | V10 |
| link z `APP_ORIGIN`, token we fragmencie | `pnpm --filter backend test:e2e -t "V19"`; na żywo: link z Mailpit, pasek adresu po wejściu | podrobiony `Host` nie zmienia linku; `#token=` znika z paska adresu od razu po wejściu | V19, VX13 |
| hasła i tokeny nie trafiają do logów | `pnpm --filter backend test -t "V35"`, `pnpm --filter backend test:e2e -t "V35"`; na żywo: `docker compose logs backend \| grep -c <hasło>` | 0 trafień; ciasteczka i `set-cookie` jako `[REDACTED]` | V35 |
| wylogowanie kończy sesję także po wygaśnięciu access tokenu | `pnpm --filter frontend test -t "VX14"`; na żywo: w DevTools usuń ciasteczko `__Host-gx_access`, kliknij „Log out”, odśwież stronę | w Network: `logout` 401 → `refresh` 204 → `logout` 204; po odświeżeniu stan gościa, nie zalogowany | VX14 |
| e-mail po commicie, błąd nie zabija procesu | `pnpm --filter backend test -t "VE14"` | zadanie, które rzuca, zapisuje `AFTER_COMMIT_FAILED`, proces działa dalej | VE14 |
| logowanie dwuetapowe: samo hasło nie daje sesji | `pnpm --filter backend test:e2e -t "V20"`; na żywo: konto z MFA, `/login` → `/login/mfa`, DevTools → Application → Cookies, potem zły kod | po haśle tylko `__Host-gx_mfa` (5 min), bez `__Host-gx_access`; zły kod → „The code is not correct.”; wyzwanie podane jako access token → 401 | V20 |
| powtórzony i równoległy kod TOTP | `pnpm --filter backend test:e2e -t "V20\|VE03"` | ten sam kod drugi raz i kod użyty w `enable` → 401 `INVALID_CREDENTIALS`; z dwóch równoległych `mfa/verify` tym samym kodem jeden 200, drugi 401 | V20, VE03 |
| sekret TOTP zaszyfrowany AES-256-GCM | `pnpm --filter backend test -t "V21"`; w bazie `SELECT encode(mfa_secret_enc, 'hex') FROM users WHERE mfa_enabled LIMIT 1` | szyfrogram zaczyna się bajtem wersji `01` i nie zawiera sekretu; zmieniony bajt, inny klucz, nieznana wersja → błąd odszyfrowania | V21 |
| kody zapasowe: jednorazowe, tylko HMAC w bazie | `pnpm --filter backend test -t "VE28"`, `pnpm --filter backend test:e2e -t "VE28"`; na żywo: `/login/mfa` → „Use a recovery code”, kod wielkimi literami, potem ten sam kod drugi raz; Mailpit | pierwszy raz sesja i e-mail „A recovery code was used to sign in” z liczbą pozostałych kodów; drugi raz → 401; w `mfa_recovery_codes.code_hash` 32 bajty HMAC, nie kod | VE28 |
| step-up nie jest wyrocznią hasła | `pnpm --filter backend test:e2e -t "VE25"` | 5 złych haseł w `mfa/setup` → `locked_until`, wszystkie sesje konta 401, e-mail o blokadzie; złe kody w `enable`/`disable` liczone tak samo; 6. żądanie z IP w minucie → 429 | VE25 |
| licznik prób zeruje dopiero drugi składnik; blokada obejmuje kod | `pnpm --filter backend test:e2e -t "VE26\|VE04"` | hasło, 4 złe kody, ponowne hasło, 1 zły kod → blokada; poprawny kod przy blokadzie → 401, kod zapasowy nie zużyty | VE26, VE04 |
| atomowa blokada: równoległa seria nie omija limitu (D33, z /cso) | `pnpm --filter backend test:e2e -t "VE30"` | 20 równoległych złych haseł albo kodów z 20 różnych IP → dokładnie 5 `LOGIN_FAILED`/`MFA_FAILED` w dzienniku, reszta 401 bez oceny (`LOGIN_LOCKED`), jedna blokada; reset hasła konta z MFA nie zdejmuje blokady; pusty kod → 400 bez liczenia | VE30 |
| włączenie i wyłączenie MFA wylogowuje inne urządzenia; admin nie wyłączy MFA | `pnpm --filter backend test:e2e -t "VE29"`; na żywo: dwa okna zalogowane, włączenie MFA w jednym, odświeżenie drugiego; konto admina na `/account/security` | drugie okno → gość; admin: brak formularza wyłączenia, a `POST /account/mfa/disable` → 403 `FORBIDDEN` | VE29 |
| `create-admin` i `--reset-mfa` | `pnpm --filter backend test:e2e admin-cli create-admin-process`; na żywo: `docker compose exec backend node dist/cli/create-admin.js --email <e-mail admina> --reset-mfa` | istniejący e-mail przy tworzeniu → kod wyjścia 1, rola bez zmian; reset → wszystkie sesje admina 401, zdarzenie `MFA_DISABLED` z `actor = cli`, e-mail „Two-factor authentication is off” | VE27 |
| klient nie ponawia odrzuconej próby; admin bez MFA kierowany na konfigurację | `pnpm --filter frontend test -t "VX15"`; na żywo: admin bez MFA loguje się i wpisuje `/`; złe hasło w step-upie z otwartą zakładką Network | admin trafia na `/account/security?setup=required` (to tylko UX, serwer egzekwuje od E3); złe hasło: jedno żądanie 401, bez `refresh` i ponowienia | VX15 |

### Osoba B: aukcje, licytacja, współbieżność, WebSocket, upload (A05, A06, A10)

| Zabezpieczenie | Jak pokazać | Oczekiwany wynik | Wiersz V |
|---|---|---|---|
| cudza aukcja (IDOR) | `pnpm --filter backend test:e2e -t "V03"`; na żywo: hodowca B wkleja adres edycji aukcji hodowcy A | 404 na edycję, anulowanie i zdjęcia, aukcja bez zmian | V03 |
| szkic i zablokowana aukcja niewidoczne | `pnpm --filter backend test -t "VE13"`, `pnpm --filter backend test:e2e -t "VX18"`; na żywo: adres szkicu w oknie prywatnym | 404; szkicu nie otworzy nawet admin, zablokowaną widzi właściciel i admin po MFA | VE13, VX18 |
| pola liczone przez serwer (mass assignment) | `pnpm --filter backend test:e2e -t "V04"` | `status`, `sellerId`, `currentPrice`, `endsAt` w ciele → 400, aukcja nie powstaje | V04 |
| czas zakończenia z bazy, liczony od publikacji | `pnpm --filter backend test:e2e -t "VX07"` | szkic bez `endsAt`; edycja po ofercie albo po końcu → 409 | VX07 |
| SQL injection w wyszukiwarce | `pnpm --filter backend test:e2e -t "V33"`; na żywo: `' OR 1=1 --` i `%` w polu szukania | zero wyników zamiast całego katalogu; `sort` spoza listy → 400 | V33 |
| XSS w opisie aukcji | na żywo: aukcja z opisem `<img src=x onerror=alert(1)>` | widoczny tekst, brak `alert`, konsola bez naruszeń CSP | V32 |
| plik udający JPEG | `pnpm --filter backend test:e2e -t "V29"`; na żywo: plik HTML z nazwą `.jpg` | 415 `UNSUPPORTED_IMAGE` ze wskazaniem pliku | V29 |
| metadane GPS usunięte | `pnpm --filter backend test -t "V30"` | zapisany WebP bez EXIF, orientacja zachowana | V30 |
| limity uploadu | `pnpm --filter backend test:e2e -t "V31\|VE24"` | 6 MB → 413, szósty plik → 400, 6000×6000 → 415, 21. żądanie w godzinie → 429, drugi równoległy upload hodowcy → 503 | V31, VE24 |
| jeden duży obraz naraz, miejsce wolne po zerwaniu (D49) | `pnpm --filter backend test -t "VE48"`, `pnpm --filter backend test:e2e photos -t "VE52"` | obrazy przetwarzane po kolei; po zerwanym połączeniu następny upload → 201 | VE48, VE52 |
| wszystko albo nic | `pnpm --filter backend test:e2e -t "VE24"` | zły plik 3 z 5 → 0 obiektów i 0 wierszy | VE24 |
| zdjęcia tylko przez podpisany URL | `pnpm --filter backend test:e2e -t "VX19"`; na żywo: adres zdjęcia otwarty po 5 minutach | adres wygasa; dla aukcji niewidocznej nie powstaje | VX19 |
| blokada konta blokuje aukcje, także publikowaną w tej chwili (z /review) | `pnpm --filter backend test:e2e -t "VE32"` | aktywne aukcje → `BLOCKED` w tej samej transakcji; publikacja w trakcie blokady → 401, szkic bez zmian | VE32 |
| równoległe oferty (wyścig) | `pnpm --filter backend test:e2e -t "V24\|VE22"` | 20 ofert naraz: tylko 201 i 409, cena i licznik zgodne z zapisanymi ofertami | V24, VE22 |
| czas oferty liczony po blokadzie | `pnpm --filter backend test:e2e -t "VE01"` | oferta, która czekała na blokadę do końca aukcji → 409 `AUCTION_ENDED` | VE01 |
| reguły licytacji na serwerze | `pnpm --filter backend test:e2e -t "V22"`; na żywo: kwota niższa od minimum | za niska, własna aukcja, już prowadzi, ponad 10× cena → 409; admin → 403; w UI „Minimum is now …” i przycisk „Use …” | V22 |
| anti-sniping | `pnpm --filter backend test:e2e -t "V23"`; na żywo: `pnpm cli:seed-dev --ending-in 3` i oferta w ostatnich 2 minutach | koniec przesunięty na 2 minuty od oferty | V23 |
| WebSocket tylko do odczytu, z kontrolą `Origin` | `pnpm --filter backend test:e2e -t "V42"`; na żywo: dwie przeglądarki, oferta w jednej | obcy `Origin` odrzucony; zdarzenia od klienta ignorowane; cena w drugiej zmienia się bez odświeżenia i bez danych licytującego | V42 |
| limity WebSocket per IP (z /cso) | `pnpm --filter backend test:e2e -t "VX10"` | 21. połączenie odrzucone, 11. pokój i 101. `join` → `ROOM_LIMIT`, ponowne połączenie nie zeruje licznika | VX10 |
| stan płatności tylko dla stron transakcji (z /review) | `pnpm --filter backend test:e2e -t "VX08"` | gość i przebity licytujący dostają `ENDED`, sprzedawca, zwycięzca i admin po MFA prawdziwy status | VX08 |
| podejrzane oferty | `pnpm --filter backend test:e2e -t "VX21"` | `SUSPICIOUS_BID` raz na regułę dla pary licytujący i aukcja | VX21 |
| zamykanie aukcji raz i nigdy za wcześnie | `pnpm --filter backend test:e2e -t "V25\|VE02"`; na żywo: `pnpm cli:seed-dev --ending-in 2`, oferta i czekanie na koniec | kilka przebiegów naraz → jedna płatność; oferta przedłużająca w ostatniej chwili zostawia aukcję `ACTIVE`; na żywo zamknięcie do 15 s po końcu, e-maile w Mailpit | V25, VE02 |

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
| dziennika nie da się zalać odmowami (D49) | `pnpm --filter backend test:e2e roles -t "VE50"` | wiele 403 tego samego użytkownika w minucie → jeden wiersz i podsumowanie | VE50 |
| limity dla IPv6 per sieć /64 (D49) | `pnpm --filter backend test -t "VE49"` | adresy z jednego /64 mają wspólny limit | VE49 |
| limity e-maili per odbiorca | `pnpm --filter backend test -t "VE19"` | druga wiadomość o blokadzie w ciągu godziny nie wychodzi, zdarzenie `EMAIL_SUPPRESSED` | VE19 |
| rezerwa w budżecie e-maili (D48) | `pnpm --filter backend test -t "VE47"` | rejestracje zatrzymują się na połowie budżetu, e-mail o zmianie hasła wychodzi dalej | VE47 |
| inwentarz tras | `pnpm --filter backend test:e2e route-inventory` | każda trasa opisana w `06-rest-api.md`; każda niepubliczna bez sesji → 401 | D14 |
| brak CORS | `pnpm --filter backend test:e2e -t "V12"` | odpowiedź na obcy `Origin` bez `Access-Control-Allow-Origin` | V12 |
| RBAC: brak `@Roles` = 403, kupujący na trasie admina (D34) | `pnpm --filter backend test:e2e -t "VE31\|VX16"`; na żywo: kupujący wpisuje `/admin/users` | 403 `FORBIDDEN` (nie `MFA_REQUIRED`) i `ACCESS_DENIED` w dzienniku; trasa bez `@Roles` zamknięta dla wszystkich; UI wraca na `/` bez mignięcia treści admina | VE31, VX16 |
| admin bez MFA odcięty na serwerze (D6 p.8, D34) | `pnpm --filter backend test:e2e -t "VE31"`; na żywo: `curl` z ciasteczkiem admina zalogowanego bez kodu na `/api/v1/admin/users` | 403 `MFA_REQUIRED`; `/auth/me`, `logout`, `mfa/setup`, `mfa/enable` działają; po `enable` ta sama sesja wchodzi | VE31, V20 |
| blokada konta przez admina (D29, D34) | `pnpm --filter backend test:e2e -t "VE32"`; na żywo: admin blokuje kupującego zalogowanego w drugiej przeglądarce | następne żądanie kupującego → 401; drugi admin i on sam niezablokowalni (403); odblokowanie konta bez potwierdzonego e-maila → `PENDING_VERIFICATION` | VE32 |
| wniosek hodowcy i zmiana roli przez serwer (D27) | `pnpm --filter backend test:e2e -t "VE33"`; na żywo: kupujący składa wniosek, admin zatwierdza | równoległe `approve` i `reject` → jedno 200, drugie 409; rola `BREEDER` od następnego żądania tej samej sesji; pole `status` w ciele wniosku → 400 | VE33, V04 |
| zmiana hasła ze step-upem (D6 p.9) | `pnpm --filter backend test:e2e -t "VE34"` | inne sesje 401, bieżąca działa; 5 złych bieżących haseł → blokada i wszystkie sesje 401 | VE34 |
| walidacja tekstu po stronie serwera (D35, z /review) | `pnpm --filter backend test:e2e -t "VX17"`; na żywo: `curl` blokady z `{"reason":"          "}` | 400 `VALIDATION_FAILED`, użytkownik nadal `ACTIVE` | VX17 |
| podpis webhooka Stripe | `pnpm --filter backend test:e2e -t "V26"`; na żywo: `curl -X POST http://localhost:8080/api/v1/payments/stripe/webhook -H "Content-Type: application/json" -d "{}"` | brak, zły, stary podpis i podpis innego ciała → 400 `WEBHOOK_SIGNATURE_INVALID`, płatność bez zmian, zdarzenie `HIGH` | V26 |
| to samo zdarzenie działa raz | `pnpm --filter backend test:e2e -t "V27"` | pięć dostaw naraz → jedna zmiana i jeden e-mail; po 503 ponowiona dostawa nadal działa | V27 |
| kwota tylko z bazy | `pnpm --filter backend test:e2e -t "V28"` | `amount` w ciele checkoutu bez wpływu; podpisane zdarzenie z inną kwotą, walutą albo sesją → `PENDING` i `PAYMENT_MISMATCH` | V28 |
| cudza płatność (IDOR) | `pnpm --filter backend test:e2e checkout -t "V03"` | sprzedawca i obcy → 404 bez wywołania Stripe, admin → 403 | V03 |
| zapłata po terminie i druga zapłata | `pnpm --filter backend test:e2e -t "VE06\|VE36"` | stan bez zmian, zdarzenie `HIGH` (`PAID_AFTER_EXPIRY`, `already_paid`); zwrot ręczny w panelu Stripe (SD17) | VE06, VE36 |
| brak podwójnej zapłaty przy spóźnionym webhooku (D46) | `pnpm --filter backend test:e2e checkout -t "VE09"` | poprzednia sesja opłacona → 409 `PAYMENT_PROCESSING`, Stripe nie odpowiada → 503, nowa sesja dopiero po zamknięciu poprzedniej | VE09 |
| wygaszanie i blokada kupującego | `pnpm --filter backend test:e2e -t "VE23\|VE37"` | najpierw zamknięta sesja w Stripe, potem `EXPIRED`; awaria Stripe nie wstrzymuje blokady konta | VE23, VE37 |
| jedyny wyjątek od kontroli `Origin` | `pnpm --filter backend test:e2e route-inventory -t "VX23"` | wyjątek ma tylko webhook; każda inna trasa zmieniająca stan bez `Origin` → 403 | VX23 |
| strona powrotu nie potwierdza płatności | `pnpm --filter frontend test -t "VX25"`; na żywo: wpisz `/account/won?paid=<id nieopłaconej aukcji>` | „Payment processing”, nigdy „Payment received”, dopóki webhook nie ustawi `PAID` | VX25 |
| live klucz Stripe odrzucony przy starcie | `pnpm --filter backend test -t "VX01"` | `CONFIG_INVALID STRIPE_SECRET_KEY`, bez wartości klucza w komunikacie | VX01 |
| blokada aukcji przez admina (D42) | `pnpm --filter backend test:e2e auction-moderation -t "VE38\|VE40"`; na żywo: admin blokuje aukcję otwartą w drugim oknie | aukcja znika (404 dla gościa), oferty odrzucone, powód widzi tylko sprzedawca i admin; nieopłacona płatność `EXPIRED`, nawet gdy Stripe chwilowo nie działa | VE38, VE40 |
| warunki odblokowania | `pnpm --filter backend test:e2e auction-moderation -t "VE39"` | po końcu → 409 `UNBLOCK_AFTER_END`; zablokowany sprzedawca → 409 `SELLER_NOT_ACTIVE` | VE39 |
| oferta i blokada naraz | `pnpm --filter backend test:e2e auction-moderation -t "VE44"` | wykonują się po kolei, po blokadzie nie ma nowej oferty | VE44 |
| zgłoszenia i jedna decyzja | `pnpm --filter backend test:e2e reports -t "VE41\|VE42"`; na żywo: kupujący zgłasza aukcję dwa razy | drugie zgłoszenie → 409 `REPORT_OPEN`; druga decyzja → 409 `REPORT_NOT_OPEN`; sprzedawca nie widzi, kto zgłosił | VE41, VE42 |
| moderacja i dziennik tylko dla admina | `pnpm --filter backend test:e2e -t "V02"` | kupujący, hodowca i właściciel aukcji → 403, gość → 401 | V02 |
| alert e-mail o zdarzeniu `HIGH` (D41) | `pnpm --filter backend test -t "VE43"`; na żywo: webhook z fałszywym podpisem (wiersz V26), po najwyżej 30 s Mailpit | jeden e-mail na typ na 10 min, bez IP i danych użytkownika; link otwiera przefiltrowany `/admin/events` | VE43 |
| dziennik bez danych osobowych | `pnpm --filter backend test:e2e security-log -t "VX26"` | odpowiedź bez e-maila i `User-Agent`; zły filtr → 400 | VX26 |
| produkcja nie wystartuje bez wymaganych zmiennych (D44) | `docker compose -f docker-compose.yml -f docker-compose.prod.yml config -q` z lokalnym `.env` | `required variable … is missing a value`, nic się nie uruchamia | VX27 |
| obrazy bez menedżerów pakietów i bez roota (D50) | `docker compose exec backend npm -v`, potem `docker compose exec backend id` | `executable file not found`; `uid=1000(node)` | V44 |
| frontend bez logiki serwerowej i CSP bez wyjątków (D2, D18) | `node --test "scripts/*.test.mjs"`; na żywo: pusty plik `frontend/app/route.ts` i `pnpm lint` | testy odrzucają złe pliki; `pnpm lint` kończy się błędem (plik potem usunąć) | VX05, VX06 |
| zależności bez nierozpatrzonych podatności (D21, D43) | `pnpm audit --prod --ignore-workspace`, potem `pnpm audit --audit-level=high` | produkcja: brak podatności; całość: 4 `high` z listy wyjątków z uzasadnieniem w `10` | V45 |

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
| Dlaczego backend przekodowuje zdjęcia, zamiast sprawdzić typ? | typ i rozszerzenie podaje klient; po przekodowaniu w storage leży tylko obraz utworzony przez nas, bez GPS i doklejonych danych (D11, F17). |
| Skąd wiadomo, że płatność jest prawdziwa? | tylko podpisany webhook zmienia stan; kwota, waluta i id płatności z bazy; idempotencja po `event.id` (D12). |
| Dlaczego webhook nie sprawdza `Origin` ani sesji? | wywołuje go serwer Stripe, nie przeglądarka; autoryzacją jest podpis HMAC surowego ciała z limitem 5 minut (D12, VX23). |
| Co, gdy klient zapłaci dwa razy albo po terminie? | nie zmieniamy stanu, zapisujemy zdarzenie `HIGH`, zwrot robi człowiek w panelu Stripe (SD17). |
| Dlaczego alert nie wychodzi od razu przy zapisie zdarzenia? | zdarzenie z wycofanej transakcji alarmowałoby bez powodu, a zdarzenie z CLI nie alarmowałoby wcale; zadanie czyta zatwierdzony dziennik co 30 s (D41, P71). |
| Co, jeśli zwycięzca zapłacił w chwili blokady aukcji? | jeśli webhook był pierwszy, płatność zostaje `PAID`; jeśli blokada, zapisujemy `PAID_AFTER_EXPIRY` (`HIGH`) i zamykamy płatność; zwrot robi człowiek w panelu Stripe (D42, SD17, VE40). |
| Dlaczego logowanie nie mówi „potwierdź e-mail”? | ten komunikat zdradzał, czy adres był wolny: wystarczyło zarejestrować cudzy adres i spróbować się zalogować; podpowiedź jest teraz przy każdym błędzie (D47, P73). |
| Czy próg 300 ms nie jest sztuczką? | nie zastępuje równej pracy, tylko zakrywa resztę różnicy z bazy; zmierzyliśmy ją przed i po, a ograniczenie pod obciążeniem opisuje SD27 (D45). |
| Co jest najsłabszym punktem? | jedna instancja: limity w pamięci i brak ochrony przed dużym zalewem żądań (SD02, SD22); podbijanie ceny z dwóch kont w różnych sieciach (SD01); brak testu przez niezależną osobę (raport, rozdział 10). |
| Dlaczego Caddy ma znane podatności? | dotyczą bibliotek Go w oficjalnym obrazie i zagrażają tylko dostępności; lokalnie port słucha na 127.0.0.1, a przed publicznym wdrożeniem obraz trzeba wymienić (SD31). |
| Co jest potrzebne do prawdziwego wdrożenia? | domena, serwer z zaporą, klucz Resend i zweryfikowana domena nadawcy, harmonogram kopii i retencji; konfiguracja produkcyjna jest gotowa i sprawdzona lokalnie (`11`). |
| Jak korzystaliście z AI? | kod, testy i dokumentacja powstawały z asystentem Claude Code, co widać w commitach i w rozdziale 11 raportu; uzasadnienia decyzji są w `decisions.md`, a każdy z nas omawia kod swojego obszaru. |
| Czy rotacja klucza JWT wylogowuje? | nie: unieważnia tokeny dostępu, ale refresh token jest losowy i sprawdzany w bazie; wylogowanie wszystkich to unieważnienie sesji w bazie (`11` §7.5). |
