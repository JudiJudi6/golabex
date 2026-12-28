# Decyzje projektowe

Ten dokument istnieje po to, żeby nie wracać do rozstrzygniętych sporów i żeby na obronie umieć powiedzieć
**dlaczego** coś jest zrobione tak, a nie inaczej. Każda decyzja ma: problem, decyzję, odrzucone opcje
i powiązanie z OWASP Top 10:2025 / ASVS 5.0.

Zmiana decyzji jest dozwolona, ale wymaga aktualizacji tego pliku z uzasadnieniem **zanim** powstanie kod.
Numery decyzji są stałe; decyzja zastąpiona dostaje status `ZASTĄPIONA PRZEZ Dn` i zostaje na miejscu.

Format nagłówka: `## Dn - tytuł -> STATUS (data)`.

---

## D1 - Stack technologiczny i monorepo pnpm -> PRZYJĘTE (2026-12-23)

**Problem.** Zadanie wymaga frontendu, REST API, RDBMS, JWT i zewnętrznego API; technologię wybiera zespół.
Opis projektu (`GołąbEx_opis_projektu.docx`) ustala stack.

**Decyzja.** Next.js + React + TypeScript + Tailwind (frontend), NestJS + TypeScript (backend), PostgreSQL + Prisma,
Socket.IO (aktualizacje ofert), Jest, Docker Compose. Jedno repozytorium, pnpm workspace z dwoma pakietami:
`backend/`, `frontend/`. Node 24 LTS. Wersje przypinane przy scaffoldzie i spisywane w `docs/10-komponenty-i-cve.md`.

**Dlaczego.** Ten sam język (TypeScript) po obu stronach zmniejsza powierzchnię wiedzy, której zespół musi bronić.
NestJS daje gotowe, dobrze znane mechanizmy bezpieczeństwa (guardy, pipe'y walidacji, filtry wyjątków,
`@nestjs/throttler`), Prisma parametryzuje zapytania. pnpm: patrz D21.

**Odrzucone.** Osobne repozytoria frontu i backendu (PDF wymaga jednego repo); Express bez frameworka (więcej
ręcznego kodu bezpieczeństwa = więcej miejsc na błąd); TypeORM (Prisma ma prostszy, typowany model i migracje).

**OWASP.** A03 (świadomy dobór komponentów), A06.

---

## D2 - Jedna domena przez reverse proxy Caddy, brak CORS -> PRZYJĘTE (2026-12-23)

**Problem.** Frontend (Next.js) i backend (NestJS) to dwa procesy. Jeśli przeglądarka rozmawia z nimi pod różnymi
originami, potrzebny jest CORS z `credentials: true`, a ciasteczka sesyjne stają się ciasteczkami cross-origin.
Źle skonfigurowany CORS to jedna z typowych dziur A01/A02.

**Decyzja.** Caddy jako jedyny publiczny punkt wejścia:
- `/api/*` i `/socket.io/*` → backend,
- wszystko inne → frontend.
Przeglądarka widzi jeden origin (`APP_ORIGIN`, lokalnie `http://localhost:8080`). Backend **nie włącza CORS w ogóle**.
Frontend nie ma żadnych sekretów i nie łączy się z bazą: tylko serwuje strony, dane pobiera przeglądarka z `/api`.
Caddy dokłada nagłówki wspólne (HSTS w produkcji, `X-Content-Type-Options`, `Referrer-Policy`) i limit rozmiaru
żądania: 26 MB wyłącznie dla `/api/v1/auctions/*/photos`, 100 KB dla pozostałych `/api/*` (przegląd 2026-12-23, ENG-17).
W produkcji Caddy robi TLS (Let's Encrypt). Backend nasłuchuje na porcie 4000 wyłącznie w sieci Dockera; nigdy nie jest
publikowany poza Caddy, więc `X-Forwarded-For` pochodzi zawsze z jednego zaufanego hopa.

**Uzupełnienie (przegląd 2026-12-23, CEO-3).** Frontend Next.js nie ma Server Actions ani Route Handlers (zakaz
całkowity): brak plików `route.{ts,tsx,js,jsx,mjs}`, katalogu `pages/api`, importów z `next/headers` i dyrektywy
`'use server'`; `proxy.ts` nie czyta ciasteczek (ENG-40). Od E8 także brak `instrumentation.*` i generowanych tras metadanych
(`sitemap.ts`, `robots.ts`, `manifest.ts`, `opengraph-image.tsx` itp.; pliki statyczne są dozwolone). Pilnuje tego krok CI, poza stroną
`async`, która sama woła `fetch` na serwerze: tej kontrola nie wykrywa (D43). Uzasadnienie: frontend bez logiki
i sekretów (granica zaufania TB2 jest tylko jedna). Podatności React Server Components (CVE-2025-55182 i pokrewne)
łagodzi wersja react/next, nie ten zakaz (`10-komponenty-i-cve.md`).

**Uzupełnienie (E0a, 2026-12-23).** Nagłówki Caddy: `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
`Permissions-Policy` wyłączające kamerę, mikrofon, geolokalizację, płatności i USB, usunięte `Server` i `Via`; panel
administracyjny Caddy wyłączony (`admin off`). `same-origin` zamiast `no-referrer`: przy `no-referrer` przeglądarka
wysyła `Origin: null` w żądaniach POST trybu innego niż `cors` (Fetch, „serializing a request origin”), co
utrudniłoby OriginGuard (D4); `same-origin` nie wysyła adresu do Stripe ani Supabase, a własny origin zostaje.
Caddy bez `trusted_proxies` zastępuje `X-Forwarded-For` z żądania adresem klienta, więc backend ufa jednemu hopowi
(`trust proxy` = 1, P30). Backend dostaje w compose wyłącznie potrzebne zmienne (bez `POSTGRES_PASSWORD`
i `DB_MIGRATOR_PASSWORD`), a `.env` jest w `.dockerignore`, więc nie trafia do obrazu.

**Odrzucone.** CORS z listą dozwolonych originów (działa, ale to dodatkowa konfiguracja do zepsucia i do opisania
jako ryzyko); rewrites w Next.js (nie obsługują stabilnie WebSocketów i robią z serwera Next pośrednika
z dostępem do ciasteczek); nginx (Caddy: krótsza konfiguracja, automatyczne TLS).

**OWASP.** A01 (CWE-942 permisywny CORS nie istnieje), A02, A04 (TLS w produkcji).

---

## D3 - JWT w ciasteczkach httpOnly, krótki access token, refresh token w bazie z rotacją -> PRZYJĘTE (2026-12-23)

**Problem.** Zadanie wymaga JWT. JWT trzymany w `localStorage` jest do odczytu dla każdego skryptu (XSS = kradzież
sesji). Bezstanowy JWT nie da się unieważnić przed wygaśnięciem (wylogowanie, blokada konta, zmiana roli).

**Decyzja.**
1. **Access token**: JWT, HS256, ważny 15 min, w ciasteczku `__Host-gx_access` (`HttpOnly`, `Secure`,
   `SameSite=Strict`, `Path=/`). Claimy: `sub` (UUID użytkownika), `sid` (id sesji), `iss`, `aud`, `iat`, `exp`.
   **Bez roli w tokenie.** (Poprawka E2, Q3: claim `mfa` usunięty; o MFA sesji decyduje wyłącznie `sessions.mfa`
   w bazie, p.6.)
2. Weryfikacja: algorytm przypięty (`algorithms: ['HS256']`), sprawdzane `iss` i `aud`, sekret ≥ 256 bitów
   z `.env`, walidowany przy starcie (D19).
3. **Guard przy każdym żądaniu pobiera użytkownika i sesję z bazy** (`status`, `role`, sesja nie unieważniona).
   Rola pochodzi z bazy, nie z tokenu: zmiana roli albo blokada konta działa natychmiast, nie po 15 minutach.
   Koszt: jedno zapytanie po kluczu głównym na żądanie, pomijalny przy tej skali.
4. **Refresh token**: losowe 32 bajty (nie JWT), w ciasteczku `__Secure-gx_refresh` (`HttpOnly`, `Secure`,
   `SameSite=Strict`, `Path=/api/v1/auth`), w bazie wyłącznie jako SHA-256. Ważny 7 dni. **Rotacja przy każdym
   użyciu**; ponowne użycie starego tokenu = kradzież → unieważnienie całej rodziny sesji. Poziom zdarzenia: `HIGH`
   (`REFRESH_TOKEN_REUSE`), gdy następca był już użyty; `WARN` (`REFRESH_TOKEN_REUSE_UNCONFIRMED`), gdy następca nigdy
   nie został użyty (typowo wyścig kart albo utracona odpowiedź), sesja i tak jest unieważniana (ENG-37). Zużycie
   tokenu to jedno warunkowe `UPDATE … SET used_at = now() WHERE id = $1 AND used_at IS NULL` z kontrolą liczby
   wierszy (ENG-3). Frontend serializuje odświeżanie między kartami przez Web Locks API (`navigator.locks.request`),
   bez nowej zależności (CEO-11).
5. Wylogowanie unieważnia sesję w bazie. Reset hasła unieważnia wszystkie sesje użytkownika, zmiana hasła wszystkie poza
   bieżącą (użytkownik właśnie podał w niej stare hasło).
6. O MFA sesji decyduje `sessions.mfa` z bazy, czytane przez guard przy każdym żądaniu (`request.user.mfa`), więc po
   `mfa/enable` bieżąca sesja od razu ma dostęp do tras admina (ENG-29). Regułę „admin bez MFA → 403 `MFA_REQUIRED`”
   egzekwuje `RolesGuard` od E3 (poprawka E2: zamiast osobnego `MfaGuard`, D6 p.8).

**Uwaga środowiskowa.** `Secure` jest ustawiane zawsze. Chrome, Edge i Firefox traktują `http://localhost` jako
bezpieczny kontekst i przyjmują takie ciasteczka; Safari może nie przyjąć. Lokalnie używamy Chrome/Firefox.

**Odrzucone.** `localStorage`/`sessionStorage` (XSS → przejęcie konta); nagłówek `Authorization` z tokenem w pamięci
JS (znika po odświeżeniu, wymaga i tak refresh w ciasteczku, więcej kodu); rola w JWT (nieaktualna do 15 min po
zmianie); RS256/EdDSA (jeden serwis podpisuje i weryfikuje, asymetria nic nie daje, a dokłada zarządzanie kluczami;
opisane w `13-dlug-bezpieczenstwa.md` jako krok przy podziale na mikroserwisy); długi access token bez refresh.

**OWASP.** A07 (CWE-613, CWE-384), A01, A04 (CWE-347 weryfikacja podpisu), ASVS V7, V9.

---

## D4 - Ochrona przed CSRF: SameSite=Strict + weryfikacja Origin + tylko JSON -> PRZYJĘTE (2026-12-23)

**Problem.** Uwierzytelnianie ciasteczkami oznacza, że przeglądarka dołącza je automatycznie, także do żądań
wywołanych przez obcą stronę (CSRF, CWE-352).

**Decyzja.** Trzy niezależne warstwy:
1. Ciasteczka sesyjne `SameSite=Strict`: przeglądarka nie wyśle ich w żądaniu zainicjowanym z innej strony.
2. `OriginGuard` w backendzie: każde żądanie zmieniające stan (`POST`, `PUT`, `PATCH`, `DELETE`) musi mieć nagłówek
   `Origin` równy `APP_ORIGIN`; brak nagłówka albo inny origin = 403 i zdarzenie bezpieczeństwa. Wyjątek:
   webhook Stripe (nie używa ciasteczek, uwierzytelnia go podpis, D12).
3. Endpointy zmieniające stan przyjmują tylko `Content-Type: application/json` (oraz `multipart/form-data` dla
   uploadu zdjęć, chroniony warstwami 1-2). Formularz HTML z obcej strony nie wyśle JSON-a bez preflightu,
   a preflight bez CORS zostanie odrzucony.

**Odrzucone.** Token synchronizujący / double-submit cookie (OWASP CSRF Cheat Sheet zaleca go jako główną obronę
w aplikacjach stanowych; przy jednej domenie, SameSite=Strict i weryfikacji Origin dokłada kod bez realnej nowej
ochrony; zapisane w `13-dlug-bezpieczenstwa.md` jako opcja wzmocnienia).

**OWASP.** A01 (CWE-352), ASVS V3.5.

---

## D5 - Hasła: Argon2id, polityka zgodna z NIST SP 800-63B, lokalna lista słabych haseł -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Hash: Argon2id (biblioteka `argon2`), parametry z OWASP Password Storage Cheat Sheet: `memoryCost = 19456`
   (19 MiB), `timeCost = 2`, `parallelism = 1`. Sól generuje biblioteka. Parametry zapisane w hashu, więc można
   je podnieść bez migracji (rehash przy następnym logowaniu).
2. Polityka: długość 12-128 znaków, dowolne znaki Unicode, bez wymogów „wielka litera + cyfra + znak”, bez
   okresowej zmiany. Hasło nie może być na liście 10 000 najpopularniejszych haseł (plik w repo, ładowany przy
   starcie) i nie może zawierać części lokalnej e-maila użytkownika (bez rozróżniania wielkości liter), gdy ta ma co
   najmniej 4 znaki; krótsza nie jest sprawdzana, bo odrzucałaby zwykłe hasła (uściślenie z przeglądu E1, R4).
3. Weryfikacja przy logowaniu w czasie stałym względem istnienia konta: gdy konta nie ma, i tak liczymy
   Argon2id na stałym, fałszywym hashu. Samo to nie wystarcza: pomiar w E8 pokazał różnicę z pracy w bazie, więc nieudane
   odpowiedzi mają dolny próg czasu (D45).

**Odrzucone.** bcrypt (limit 72 bajtów, OWASP wskazuje Argon2id jako pierwszy wybór); reguły złożoności
(NIST 800-63B odradza); sprawdzanie w Have I Been Pwned (dodatkowa zależność zewnętrzna i decyzja „co gdy API nie
działa”; zapisane jako rozszerzenie w `13-dlug-bezpieczenstwa.md`).

**OWASP.** A04 (CWE-916, CWE-759), A07 (CWE-521), ASVS V6.2, V11.4.

---

## D6 - MFA TOTP: obowiązkowe dla administratora, opcjonalne dla pozostałych -> PRZYJĘTE (2026-12-23, decyzja użytkownika)

**Decyzja.**
1. TOTP (RFC 6238, 30 s, 6 cyfr, SHA-1 jako standard aplikacji uwierzytelniających) z biblioteką `otplib`.
   Każdy użytkownik może włączyć MFA w ustawieniach konta. **Administrator musi**: endpointy `/api/v1/admin/*`
   wymagają sesji z `mfa = true`; admin bez skonfigurowanego TOTP po zalogowaniu widzi tylko ekran konfiguracji.
2. Sekret TOTP zaszyfrowany w bazie AES-256-GCM (Node `crypto`), klucz `MFA_ENCRYPTION_KEY` z `.env`, losowy
   IV 12 bajtów na rekord, tag uwierzytelniający przechowywany razem z szyfrogramem.
3. Ochrona przed powtórzeniem kodu: zapamiętujemy ostatni użyty krok czasowy; ten sam kod nie przejdzie dwa razy.
   Zapis jednym warunkowym `UPDATE users SET mfa_last_step = $s WHERE id = $u AND (mfa_last_step IS NULL OR
   mfa_last_step < $s)`, więc dwa równoległe żądania z tym samym kodem nie przejdą oba (ENG-3).
4. 10 kodów zapasowych, pokazywanych raz, jednorazowe. Każdy ma ≥ 80 bitów entropii (4 grupy po 5 znaków base32)
   i jest przechowywany jako HMAC-SHA-256 z kluczem wyprowadzonym z `MFA_ENCRYPTION_KEY` (krótszy niż token sekret
   potrzebuje klucza, sam SHA-256 nie wystarczy); wyszukiwanie zawsze z `user_id` (ENG-28).
5. Logowanie z MFA dwuetapowe: po haśle krótkie ciasteczko wyzwania (JWT `aud = mfa`, 5 min), dopiero po kodzie
   pełna sesja. Próby kodu MFA liczą się do limitu jak próby hasła.
6. `mfa/setup`, `mfa/enable` i `mfa/disable` wymagają `currentPassword` (przejęta sesja nie podmieni drugiego
   składnika). `setup` przy włączonym MFA → 409. Sekret oczekujący trzymany w osobnej kolumnie
   `mfa_pending_secret_enc`, aktywny sekret nie jest nadpisywany do udanego `enable` (ENG-12). Wyłączenie wymaga
   też aktualnego kodu. Administrator nie może wyłączyć MFA.
7. `mfa/verify` sprawdza `locked_until` i liczy porażki do tego samego licznika co hasło (ENG-25).

**Doprecyzowanie po /office-hours i /plan-eng-review E2 (2026-12-24).**
8. Wymuszenie MFA dla admina to reguła w `RolesGuard` (E3): trasa wymagająca roli `ADMIN` bez `sessions.mfa = true`
   → 403 `MFA_REQUIRED`. Osobny `MfaGuard` odrzucony: w E2 nie ma żadnej trasy admina (martwy kod), a dopasowanie po
   prefiksie ścieżki da się obejść inną pisownią; reguła przy `@Roles` jest fail closed z konstrukcji (D14). Punkt 1
   („`/api/v1/admin/*` wymagają sesji z `mfa = true`”) obowiązuje bez zmian, zmienia się tylko miejsce w kodzie.
9. Złe `currentPassword` i zły kod w `setup`/`enable`/`disable` liczą się do licznika blokady konta; blokada
   osiągnięta z tej ścieżki unieważnia wszystkie sesje (przejęta sesja nie jest wyrocznią hasła). Limit 5/min/IP.
10. Dla konta z MFA poprawne hasło nie zeruje licznika prób; zeruje go dopiero udane `mfa/verify`.
11. `create-admin` czyta hasło tylko ze stdin; tryb `--reset-mfa` (z dostępem do kontenera) zastępuje ręczny SQL
    z ENG-30, zostawia zdarzenie i e-mail.
12. E-mail do właściciela przy włączeniu i wyłączeniu MFA oraz przy użyciu kodu zapasowego (wykrycie przejęcia).
13. Okno pierwszej konfiguracji admina (D6 p.1: konfiguracja po pierwszym logowaniu) zostaje świadomie; SD32 w `13`.
Szczegóły: `design/auth.md` §4.2-§4.10, rejestr M1-M4.

**Odrzucone.** SMS (podatny na SIM swap, koszt); e-mail jako drugi składnik (to samo konto, które często jest celem);
WebAuthn/passkeys (najlepsza ochrona, ale znacznie więcej kodu; rozszerzenie w `13-dlug-bezpieczenstwa.md`).

**OWASP.** A07 (MFA jako pierwszy punkt „How to prevent”), A04 (szyfrowanie sekretu), ASVS V6.5, V6.6.

---

## D7 - Interfejs i e-maile po angielsku -> PRZYJĘTE (2026-12-23, decyzja użytkownika)

Teksty UI, komunikaty błędów i treść e-maili po angielsku, spójnie z regułą „cały kod po angielsku”.
Dokumentacja i raport po polsku.

---

## D8 - Reguły licytacji: minimalne przebicie progowe + anti-sniping -> PRZYJĘTE (2026-12-23, decyzja użytkownika)

**Decyzja.**
1. Kwoty w groszach (`int`), PLN. Cena wywoławcza 2,00-999 999,99 zł (200-99 999 999 gr): dolna granica to minimum
   Stripe dla PLN (2,00 zł), górna mieści się w limicie kwoty Stripe (ENG-5; limit potwierdzany w E6 i zapisany w `10`).
2. Pierwsza oferta ≥ cena wywoławcza. Kolejna ≥ bieżąca cena + krok:
   bieżąca < 100 zł → 5 zł; < 1 000 zł → 10 zł; < 10 000 zł → 50 zł; wyżej → 100 zł.
3. Górny limit pojedynczej oferty: 10 × bieżąca cena i nie więcej niż `MAX_BID_AMOUNT = 99 999 999` gr (ochrona przed
   pomyłką i absurdalnym podbiciem, które blokuje aukcję). Po osiągnięciu limitu dalsza oferta jest niemożliwa
   (`BID_TOO_HIGH`).
4. **Anti-sniping**: oferta przyjęta, gdy do końca zostało mniej niż 2 min, przesuwa koniec na `teraz + 2 min`.
5. Nie można licytować własnej aukcji (409 `OWN_AUCTION`: reguła biznesowa na znanym zasobie, ENG-38), nie można
   przebić samego siebie (`auctions.highest_bidder_id` sprawdzane pod blokadą), administrator nie licytuje (D13).
6. Wszystkie progi w jednym pliku stałych modułu `bids`.
7. Brak sufitu łącznego przedłużenia: kroki przebicia rosną, a wojnę botów kończy limit kwoty i throttling; świadomy
   dług w `13` (ENG-32).

**Dlaczego.** Logika biznesowa jest przedmiotem A06 Insecure Design: bez progu można podbijać cenę o 1 grosz
tysiącami żądań, bez anti-snipingu wygrywa bot w ostatniej sekundzie.

**OWASP.** A06 (CWE-841), API6:2023.

---

## D9 - Współbieżne oferty: transakcja + blokada wiersza aukcji, czas z bazy -> PRZYJĘTE (2026-12-23)

**Problem.** Dwie oferty w tej samej chwili czytają tę samą bieżącą cenę; bez blokady obie przechodzą walidację
i jedna nadpisuje drugą (race condition, CWE-362).

**Decyzja.** Składanie oferty w jednej transakcji Prismy (`$transaction`, poziom `READ COMMITTED`, `SET LOCAL lock_timeout = '2s'`):
1. `SELECT ... FROM auctions WHERE id = $1 FOR UPDATE` (`$queryRaw` z tagged template),
2. **dopiero po uzyskaniu blokady** odczyt czasu osobnym zapytaniem `SELECT clock_timestamp()`; nie `now()`, bo
   `now()` to czas startu transakcji, a oferta mogła czekać na blokadę dłużej niż do `ends_at` (ENG-1),
3. walidacja reguł D8 na zablokowanym wierszu względem tego odczytu (nigdy zegar klienta ani procesu),
4. `INSERT` oferty, `UPDATE auctions … WHERE id = $1 AND status = 'ACTIVE' AND ends_at > clock_timestamp()` z kontrolą
   liczby wierszy (0 → 409 `AUCTION_ENDED`); cena, `highest_bid_id`, `highest_bidder_id`, licznik, ewentualnie nowy koniec,
5. commit; dopiero po commicie (`runAfterCommit`, D19) broadcast WebSocket i e-mail o przebiciu.
Druga oferta czeka na zwolnienie blokady i waliduje się względem nowej ceny. Odrzucenie z powodu reguły nie rzuca
wyjątku z wnętrza transakcji: callback zwraca obiekt wyniku, a zdarzenie `BID_REJECTED` jest zapisywane osobno po
wycofaniu (ENG-4). Przekroczenie `lock_timeout` albo `transaction timeout` → 503 `SERVICE_BUSY` z `Retry-After`;
deadlock (40P01) → jedno ponowienie, potem 503 (ENG-15). Stała kolejność blokad w transakcjach wielu wierszy:
użytkownik → aukcja → płatność → sesje płatności (użytkownik dodany w E4: blokada konta i publikacja szkicu, D31).

**Uzupełnienie (przegląd E5, 2026-12-25).** Przed blokadą aukcji transakcja bierze `FOR SHARE` na koncie licytującego
(konto zablokowane w trakcie → 401, jak przy publikacji, P65). `bids.created_at` to czas odczytany po blokadzie, a nie
`DEFAULT now()` (start transakcji), inaczej historia miałaby złą kolejność. Pula: 10 połączeń, najwyżej 5 s czekania na
połączenie, `maxWait` 2 s, `timeout` 5 s (`backend/src/common/database.constants.ts`).

**Odrzucone.** Blokada w pamięci procesu (nie działa przy więcej niż jednej instancji); optymistyczna wersja z
ponawianiem (więcej kodu, ten sam efekt przy tej skali); `SERIALIZABLE` (wymaga obsługi ponowień).

**Weryfikacja.** Test e2e: 20 równoległych ofert na prawdziwym Postgresie → spójny stan (cena = najwyższa
przyjęta oferta, każda przyjęta oferta spełnia krok względem poprzedniej), odpowiedzi wyłącznie 201 albo 409, nigdy
500 (CEO-14f). Test: transakcja A trzyma blokadę przez `ends_at`, oferta B rozpoczęta przed `ends_at` dostaje 409
`AUCTION_ENDED` (ENG-1).

**OWASP.** A06 (CWE-362), A10.

---

## D10 - WebSocket tylko do odczytu, oferty wyłącznie przez REST -> PRZYJĘTE (2026-12-23)

**Decyzja.** Gateway Socket.IO w backendzie, przestrzeń `/auctions`. Klient może tylko dołączyć do pokoju aukcji
(`join` z UUID walidowanym) i odbierać zdarzenia `bid.placed` / `auction.ended`. Treść zdarzeń to dane publiczne
(kwota, liczba ofert, nowy koniec, pseudonim licytującego „Bidder 3”), więc gateway nie wymaga logowania.
Handshake sprawdza nagłówek `Origin`; limity: rozmiar wiadomości 1 KB, do 10 pokoi na połączenie, do 20 połączeń
na IP, do 100 `join` na IP na minutę, tylko transport `websocket` (ENG-24). `join`/`leave` zwracają ack
`{ ok: true }` albo `{ ok: false, code: "INVALID_ROOM" | "ROOM_LIMIT" | "NOT_FOUND" }` (DX-10); widoczność pokoju
rozstrzyga ta sama funkcja `canViewAuction` co REST (ENG-19). Gateway i serwis emisji są w osobnym module
`realtime`, importowanym przez `bids`, `auctions`, `admin`, `scheduler` (ENG-35).

**Zmiana limitu `join` (/cso E5, 2026-12-25).** Wcześniej: 30 `join` na połączenie na minutę. Licznik żył w `socket.data`, więc
rozłączenie i ponowne połączenie go zerowało, a każde `join` to zapytanie do bazy bez logowania: jeden adres mógł ominąć limit,
który chroni odczyty REST. Teraz licznik jest na adres IP, w tym samym magazynie `@nestjs/throttler` i z tym samym progiem co REST
(`GLOBAL_THROTTLE`, 100/min): strona aukcji i tak wysyła co najmniej jedno żądanie REST na każde `join`. Odrzucone: osobny licznik
w adapterze (własne sprzątanie wygasłych wpisów) i limit samych połączeń w czasie (utrudnia powrót po zerwaniu sieci).

**Uzupełnienie (przegląd i budowa E5, 2026-12-25).** Globalne guardy (`APP_GUARD`) obejmują też gateway (Nest 12.7.6, sprawdzone
testem: `join` bez adnotacji jest odrzucany), więc „deny by default” działa również dla WebSocketu. Gateway jest jawnie
`@Public()`, bo wysyła tylko dane publiczne, i `@SkipThrottle()`, bo limit HTTP na IP nie zna adresu z handshake; limity WS są
osobne. Globalny filtr wyjątków gatewaya nie obejmuje. Guardy działają dopiero przy wiadomości, dlatego Origin, limit
połączeń i rozmiar wiadomości ustawia `RealtimeAdapter` już przy handshake, a UUID sprawdza jawnie gateway, żeby zwrócić ack. IP klienta to
ostatni wpis `X-Forwarded-For`, dopisany przez Caddy (port backendu nie jest publikowany). Caddy ogranicza ciało
`/socket.io/*` do 1 KB. `auction.blocked` i `auction.ended` idą też po blokadzie konta sprzedawcy i anulowaniu aukcji.

**Dlaczego.** Jedna ścieżka zapisu (REST) = jedno miejsce z walidacją, autoryzacją, limitem i logowaniem.
Drugi kanał zapisu przez WebSocket podwoiłby powierzchnię ataku i ominąłby guardy HTTP.

**Odrzucone.** Składanie ofert przez WebSocket; uwierzytelniony WebSocket z danymi osobowymi licytujących.

**OWASP.** A01, A06, A05 (dane przez socket też są walidowane).

---

## D11 - Zdjęcia: prywatny bucket Supabase, signed URL, przekodowanie w backendzie -> PRZYJĘTE (2026-12-23, decyzja użytkownika)

**Decyzja.**
1. Upload wyłącznie przez backend (`multipart/form-data`), limity Multera: 5 MB na plik, 5 plików, tylko pole
   `photos`.
2. Typ rozpoznawany po **sygnaturze bajtów** (JPEG, PNG, WebP), nie po rozszerzeniu ani `Content-Type`.
3. Każde zdjęcie **przekodowane biblioteką `sharp`** do WebP, maks. 2048 px, bez metadanych (EXIF/GPS znika,
   plik-poliglota przestaje istnieć, bo zapisujemy nowe piksele, nie oryginalne bajty). Limit pikseli wejścia
   (`limitInputPixels: 25 000 000`) chroni przed bombą dekompresyjną; pliki przetwarzane sekwencyjnie,
   `sharp.concurrency(1)`, najwyżej 2 równoległe żądania uploadu w procesie, w tym **najwyżej 1 na użytkownika** (nadmiar → 503
   `SERVICE_BUSY`) (ENG-17). Miejsce jest zajęte już podczas odbierania ciała, więc bez limitu na użytkownika jeden
   hodowca, wysyłając dane bardzo wolno, zajmowałby oba miejsca i blokował zdjęcia innym (/cso E4; reszta ryzyka: SD39).
   Żądanie jest „wszystko albo nic”: najpierw walidacja i przekodowanie wszystkich plików, potem upload, potem jedna
   transakcja; każdy błąd usuwa obiekty wgrane w tym żądaniu (DX-10).
4. Nazwa obiektu generowana przez serwer (`<auctionId>/<uuid>.webp`); nazwa pliku od klienta nigdzie nie trafia.
5. Bucket prywatny; backend zwraca signed URL ważne 5 min, tylko gdy `canViewAuction` przepuszcza żądającego.
   Zdjęcia aukcji zablokowanej przestają być dostępne najpóźniej po 5 min (URL wydany wcześniej działa do końca
   ważności; SD38, przegląd /plan-eng-review E4). URL-e są cache'owane w pamięci po `storage_key`, dopóki zostało
   ponad 60 s ważności; błąd podpisu albo awaria Supabase daje `url: null` (placeholder w UI), nigdy 500 (ENG-18).
   Frontend używa zwykłego `<img>`, nie `next/image` (serwer Next nie proxy'uje ani nie cache'uje podpisanych URL).
6. Klucz `service_role` Supabase tylko w backendzie.

**Odrzucone.** Upload bezpośrednio z przeglądarki do Supabase (klient decyduje o pliku, trudno wymusić walidację);
publiczny bucket (zdjęcia zablokowanych aukcji pod stałym adresem); przechowywanie oryginału.

**OWASP.** A06 (CWE-434), A01 (CWE-22: brak ścieżek od klienta), A10 (zasoby przy błędzie), ASVS V5.

---

## D12 - Płatności: Stripe Checkout, podpisany webhook, idempotencja, kwota z serwera -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Zwycięzca wywołuje `POST /api/v1/auctions/:id/checkout`. Backend sprawdza, że to zwycięzca i płatność jest
   `PENDING`, tworzy **Stripe Checkout Session** z kwotą i walutą **z bazy**, `metadata.paymentId`,
   `allowed_payment_method_types: ['card']` (bez metod opóźnionych, ENG-7; w API `2026-12-16` zastąpiło
   `payment_method_types` i jest filtrem: gdy konto nie ma włączonych kart, sesja nie powstaje) i adresami powrotu z `APP_ORIGIN`. Zwraca URL;
   frontend przekierowuje tylko, jeśli host to `checkout.stripe.com`.
   - Próby checkoutu są w tabeli `payment_checkout_sessions` (ENG-8). W transakcji z blokadą płatności backend zwraca
     URL istniejącej otwartej sesji (CEO-12) albo zapisuje nową próbę z wyliczonym `expires_at`; wywołanie Stripe
     odbywa się **poza transakcją**, z kluczem idempotencji `checkout-<id próby>` i parametrami z zapisanej próby;
     potem `UPDATE … SET stripe_session_id … WHERE id = $1 AND stripe_session_id IS NULL`. Awaria transportu
     (timeout, 5xx Stripe) → 503 `PAYMENT_PROVIDER_UNAVAILABLE`; ponowienie używa tej samej próby i klucza (DX-10).
   - Sesja ma `expires_at = now() + 30 min` (minimum Stripe). Nowa sesja nie powstaje, gdy do `due_at` zostało mniej
     niż 30 min: 409 `PAYMENT_WINDOW_CLOSING` (ENG-6).
2. Aplikacja nigdy nie widzi danych karty (formularz na stronie Stripe, PCI DSS po stronie Stripe).
3. Strona powrotu „success” niczego nie zmienia: pokazuje „payment processing” i odpytuje status.
4. **Status zmienia wyłącznie webhook** `checkout.session.completed`: surowe ciało żądania +
   `stripe.webhooks.constructEvent` z `STRIPE_WEBHOOK_SECRET` (podpis HMAC + tolerancja czasu 5 min).
   Zły podpis = 400 + zdarzenie `HIGH` (agregowane per IP na minutę, D15). Płatność przechodzi w `PAID` tylko przy
   `payment_status = 'paid'`; inaczej zdarzenie `WARN` bez zmiany stanu (ENG-7). Webhook akceptuje `completed` dla
   każdej sesji tej płatności, dopóki płatność jest `PENDING`; `checkout.session.expired` zmienia tylko wiersz tej
   sesji (ENG-8).
5. Idempotencja: tabela `stripe_events` z unikalnym `event.id`; zdarzenie przetworzone drugi raz jest pomijane.
6. Kontrola krzyżowa: `amount_total`, `currency` i `metadata.paymentId` muszą zgadzać się z rekordem płatności;
   rozjazd = odrzucenie + zdarzenie `HIGH`.
7. Wersja API Stripe przypięta w kodzie klienta; timeout wywołań 10 s.
8. Wygaszenie nieopłaconej płatności i blokada aukcji przez admina najpierw wołają `checkout.sessions.expire` dla
   otwartych sesji; gdy Stripe zwraca sesję `complete`, płatność zostaje `PENDING` i kończy ją webhook. Webhook
   `completed` dla płatności `EXPIRED` albo aukcji `BLOCKED`: stan bez zmian, zdarzenie `PAID_AFTER_EXPIRY` (`HIGH`,
   `paymentId`, `auctionId`), zwrot wykonywany ręcznie w panelu Stripe (`13-dlug-bezpieczenstwa.md`) (ENG-6, CEO-12).
   Zmienione w D42: blokada nie czeka na Stripe, a płatność `PENDING` opłacona na aukcji `BLOCKED` przechodzi w `EXPIRED`.
9. Przekazanie gołębia po płatności i wypłata dla hodowcy (Stripe Connect) są poza zakresem (DES-8, CEO-15).

**Uzupełnienie (przegląd E6, 2026-12-25).**
1. Sesja żyje 35 min, nie 30. Stripe liczy minimum 30 min od chwili utworzenia sesji u siebie, a my zapisujemy
   `expires_at` wcześniej, więc „dokładnie 30” byłoby odrzucane przy każdym opóźnieniu i przy każdym ponowieniu.
2. (Zmienione w D46: próba z adresem jest zastępowana dopiero po zamknięciu jej w Stripe.) Próba bez `stripe_session_id` jest ponawiana (ten sam klucz i parametry), dopóki zostało jej co najmniej 31 min.
   Potem dostaje `EXPIRED` i powstaje nowa. Ewentualna sesja po stronie Stripe jest nieszkodliwa: jej adres nie
   trafił do kupującego.
3. Kolejność: otwarta sesja z adresem wraca zawsze; dopiero przed założeniem nowej sprawdzamy, czy do `due_at` zostało
   co najmniej 35 min (`PAYMENT_WINDOW_CLOSING`). Żadna sesja nie przeżywa więc terminu płatności.
4. Zapis sesji ma warunek `stripe_session_id IS NULL AND status = 'OPEN'`. Gdy w trakcie wywołania płatność wygasła, świeża
   sesja jest od razu wygaszana, a kupujący dostaje 409 `PAYMENT_NOT_PENDING`.
5. `completed` z innej sesji dla płatności już `PAID` (podwójna zapłata): stan bez zmian, `PAYMENT_MISMATCH` (`HIGH`,
   `reason: 'already_paid'`), zwrot ręczny jak przy `PAID_AFTER_EXPIRY`.
6. `STRIPE_SECRET_KEY` musi być kluczem testowym (`sk_test_`, `rk_test_`), a `STRIPE_WEBHOOK_SECRET` zaczynać się od `whsec_`;
   inaczej aplikacja nie startuje. Klucz `sk_live_` jest błędem konfiguracji.
7. Webhook jest jedyną trasą zwolnioną z `OriginGuard`, przez dekorator `@SkipOriginCheck()` na metodzie: żądanie wysyła
   serwer Stripe, nie przeglądarka, a pochodzenie potwierdza podpis. Wyjątek od 415 nie jest potrzebny (Stripe wysyła
   `application/json`). `stripe listen` przekazuje przez Caddy, jak w produkcji, żeby `request.ip` był prawdziwy.

**Odrzucone.** Payment Intents z własnym formularzem (więcej kodu frontu, Stripe Elements w CSP); zmiana statusu na
podstawie strony powrotu (każdy może wejść na `/success`); zaufanie do kwoty z klienta.

**OWASP.** A08 (CWE-345 integralność danych z zewnątrz), A06, A04 (CWE-347), API10:2023.

---

## D13 - Role: BUYER, BREEDER, ADMIN; admin nie handluje; rolę ADMIN nadaje tylko CLI -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Gość = brak sesji. Każdy zarejestrowany użytkownik zaczyna jako `BUYER`.
2. `BREEDER` = uprawnienia `BUYER` + własne aukcje. Nadawane wyłącznie przez zatwierdzenie wniosku hodowcy przez
   administratora (D27).
3. `ADMIN` nie licytuje i nie wystawia (rozdział obowiązków: moderator nie jest stroną transakcji).
4. **Rolę `ADMIN` nadaje wyłącznie komenda CLI** uruchamiana na serwerze (`create-admin`). API nie ma endpointu,
   który nadaje rolę `ADMIN`; administrator nie może zmienić własnej roli ani statusu. Przejęta sesja admina nie
   wytworzy kolejnego admina.
5. Brak kont domyślnych. Konto admina powstaje z hasłem podanym przy uruchomieniu CLI (TTY: bez echa i dwukrotnie;
   bez TTY: pierwsza linia stdin; opcji `--password` w argumentach nie ma, DX-7). Poprawka E2: flaga
   `--password-stdin` z projektu odpadła, bo brak TTY jednoznacznie oznacza potok, a hasło i tak nigdy nie jest
   argumentem; nieznana flaga kończy się kodem 2 (`parseArgs` w trybie `strict`). CLI `seed-dev` działa tylko przy `NODE_ENV`
   z listy {`development`, `test`}, nie tworzy administratora (wymaga istniejącego z `create-admin`), rolę `BREEDER`
   nadaje wyłącznie przez wstawiony wniosek `APPROVED` z `decided_by` = istniejący admin, a hasło kont demo bierze
   z `SEED_DEMO_PASSWORD` generowanego lokalnie (CEO-2, D32).
6. Odzyskanie konta admina po utracie TOTP: `create-admin --email <e-mail> --reset-mfa` (poprawka E2, D6 p.11,
   zastępuje pierwotne „polecenia SQL superusera” z ENG-30): jedna transakcja, zdarzenie `MFA_DISABLED` z
   `actor = cli`, unieważnienie sesji, e-mail. Przejęte konto: blokada przez SQL superusera
   (`11-scenariusz-wdrozenia.md`), do czasu panelu admina z E3.

**OWASP.** A01 (CWE-269, CWE-285), A07 (CWE-798 brak domyślnych poświadczeń), API5:2023.

---

## D14 - Deny by default: globalne guardy i jawne `@Public()` -> PRZYJĘTE (2026-12-23)

**Decyzja.** Kolejność globalnych guardów: `IpThrottlerGuard` (globalny limit per IP) → `OriginGuard` (D4) →
`JwtAuthGuard` → `RolesGuard` → `UserThrottlerGuard` (klucz = `user.id`, tylko na trasach ofert, uploadu i zgłoszeń).
Limity per użytkownik z D30 egzekwuje wyłącznie drugi throttler, bo dopiero po `JwtAuthGuard` znamy użytkownika
(ENG-9). Wymuszenie MFA admina to reguła w `RolesGuard` (D6 p.8, D34), bez osobnego `MfaGuard`.
`JwtAuthGuard` przepuszcza tylko endpointy oznaczone `@Public()`. `RolesGuard` wymaga `@Roles(...)` na każdym
endpoincie chronionym; brak dekoratora na chronionym endpoincie = 403 (nie „dowolna rola”).
Sprawdzanie **właściciela zasobu** robi serwis: zapytanie zawsze filtruje po `id` **i** właścicielu
(`where: { id, sellerId: user.id }`); brak rekordu = 404 (nie 403, żeby nie potwierdzać istnienia cudzego zasobu).
Test e2e przechodzi po liście wszystkich tras i sprawdza, że każda bez `@Public()` zwraca 401 bez sesji.

**OWASP.** A01 (CWE-862, CWE-639), API1:2023, API5:2023.

---

## D15 - Dziennik zdarzeń bezpieczeństwa w bazie, append-only, alert e-mail -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Tabela `security_events`: typ, poziom (`INFO`/`WARN`/`HIGH`), użytkownik, IP, user-agent (obcięty), `requestId`,
   szczegóły JSON bez sekretów.
2. **Append-only wobec roli aplikacji**: `golabex_app` ma tylko `INSERT` i `SELECT` na tej tabeli, a trigger
   odrzuca `UPDATE`/`DELETE`. Uczciwie: właściciel schematu i superużytkownik mogą trigger wyłączyć albo zrobić
   `TRUNCATE`, więc gwarancja dotyczy przejętej aplikacji, nie przejętego serwera bazy; ograniczenie w `13` (CEO-13).
3. Logowane m.in.: logowanie udane/nieudane, blokada konta, reset hasła, MFA włączone/wyłączone/nieudane,
   reuse refresh tokenu, odmowa dostępu, błąd Origin, odrzucona oferta z powodu reguł, podejrzana oferta (D8, shill
   bidding), zły podpis webhooka, rozjazd kwoty płatności, każda akcja admina, wstrzymany e-mail.
   `ACCESS_DENIED` zapisywane dla 403 i dla JWT ze złym podpisem, nie dla brakującego ani wygasłego tokenu (to zwykły
   ruch). Zdarzenia bez uwierzytelnienia o dużym wolumenie (`ORIGIN_REJECTED`, `LOGIN_FAILED` dla nieistniejącego
   konta, `WEBHOOK_SIGNATURE_INVALID`) są agregowane (ENG-13): pierwsze zdarzenie okna (typ, IP, minuta) zapisywane od
   razu, kolejne liczone w pamięci procesu, a po zamknięciu okna jeden wiersz podsumowania `details: { count,
   windowStart, aggregated: true }`, gdy było ich więcej (uściślenie z przeglądu E1, R2: trigger append-only nie
   pozwala podbijać licznika w istniejącym wierszu). Zapisy ścieżki odrzucenia są commitowane osobno, przed zwróceniem błędu (ENG-4).
4. Logi aplikacyjne: `nestjs-pino`, JSON, redakcja `cookie`, `authorization`, `stripe-signature`, pól `password`,
   `token`, `code`, `secret` oraz nagłówka odpowiedzi `set-cookie` (ENG-20). Wartości od użytkownika w logach są
   polami JSON, nie sklejanym tekstem (log injection, CWE-117).
5. **Alerting**: zdarzenie `HIGH` wysyła e-mail na `SECURITY_ALERT_EMAIL` (najwyżej jeden na typ na 10 min; mechanizm: D41).
   Panel admina pokazuje zdarzenia z filtrem.
6. Retencja: 90 dni zdarzeń, 30 dni sesji po wygaśnięciu, usunięcie kont `PENDING_VERIFICATION` starszych niż 7 dni.
   To skrypt konserwacyjny uruchamiany ręcznie rolą superusera według `11-scenariusz-wdrozenia.md`, nie zadanie
   aplikacji: trigger blokuje `DELETE` także właścicielowi, a aplikacja nie powinna móc kasować dziennika (CEO-13,
   ENG-11).

**OWASP.** A09 (CWE-778, CWE-117, CWE-532, CWE-223), ASVS V16.

---

## D16 - Najmniejsze uprawnienia w bazie: rola migratora i rola aplikacji -> PRZYJĘTE (2026-12-23)

**Decyzja.** Skrypt inicjujący Postgresa tworzy:
- `golabex_migrator`: właściciel schematu, używany wyłącznie przez jednorazowy kontener `migrate`
  (`prisma migrate deploy`),
- `golabex_app`: `SELECT/INSERT/UPDATE/DELETE` na tabelach aplikacji, `INSERT/SELECT` na `security_events`, `bids`,
  `auction_revisions`, `stripe_events` (rekordy niezmienne), żadnych uprawnień do `_prisma_migrations`, bez DDL,
  bez `TRUNCATE`, bez dostępu do innych baz (ENG-27).
Backend łączy się jako `golabex_app`. Superużytkownik `postgres` istnieje tylko do inicjalizacji. Skrypt ról tworzy też
bazy `golabex_test` (e2e, `CONNECT` dla `golabex_app`) i `golabex_shadow` (shadow database `prisma migrate dev`);
migrator nie dostaje `CREATEDB` (DX-5). Rozszerzenia `citext` i `pg_trgm` tworzy pierwsza migracja (ENG-33).
Postgres jest w sieci Dockera `data` (`internal: true`) bez publikacji portu. Lokalny dostęp z hosta tylko przez
gitignorowany `docker-compose.override.yml` (kopia `docker-compose.override.example.yml`), który dołącza Postgresa
do osobnej sieci `devdb` i publikuje `127.0.0.1:5432`; sieć `data` zostaje wewnętrzna (ENG-39).

**OWASP.** A02, A05 (SQLi ma mniejszy zasięg), A09 (integralność dziennika).

---

## D17 - Walidacja wejścia DTO i jawne mapowanie wyjścia -> PRZYJĘTE (2026-12-23)

**Decyzja.** Globalny `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
forbidUnknownValues: true })`. Każde pole ma typ, długość/zakres i format (`@IsUUID`, `@IsEmail`, `@Length`,
`@IsInt`, `@Min/@Max`, `@IsEnum`, `@Matches` dla numeru obrączki). Pole spoza DTO = 400 (ochrona przed mass
assignment: `role`, `status`, `sellerId` nie dadzą się „dorzucić”). Limity ciała: JSON 100 KB.
Odpowiedzi budują funkcje mapujące (`toAuctionResponse`) z jawną listą pól; nigdy `return prismaEntity`
(hash hasła, sekret MFA i e-maile innych użytkowników nie mają drogi do odpowiedzi).

**Odrzucone.** Zod (drugi mechanizm walidacji obok natywnego dla Nest); `ClassSerializerInterceptor` z `@Exclude`
(czarna lista pól: nowe pole w modelu domyślnie wycieka; mapowanie to biała lista).

**OWASP.** A05 (CWE-20), A08 (CWE-915 mass assignment), API3:2023.

---

## D18 - Treści użytkownika jako zwykły tekst, escaping Reacta, CSP z nonce -> PRZYJĘTE (2026-12-23)

**Decyzja.** Opisy aukcji, nazwy, uzasadnienia zgłoszeń to zwykły tekst. React escapuje je przy renderowaniu.
`dangerouslySetInnerHTML` zakazany (reguła lint). Nie ma markdownu ani HTML w treściach, więc nie potrzebujemy
biblioteki sanitizującej. Druga warstwa: CSP z nonce generowanym per żądanie w `proxy.ts` Next.js:
`default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'nonce-…'; img-src 'self' blob: data:
<host Supabase>; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'`.
API odpowiada z `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (helmet); `/api/docs` (tylko poza
produkcją) dostaje własne CSP dla Swagger UI.
Fonty przez `next/font` (pliki serwowane z własnej domeny, bez CDN).

**Uzupełnienie (przegląd 2026-12-23, CEO-14, ENG-21, DX-14).**
1. CSP z nonce wymusza renderowanie dynamiczne: `export const dynamic = 'force-dynamic'` (albo `connection()`),
   bez `next/headers` (D2). Statyczny HTML nie może nieść nonce'a.
2. `style-src` z nonce, a reguła lint zakazuje propsa `style` w TSX (style inline bez nonce'a złamałyby CSP).
3. Compose zawsze uruchamia produkcyjny build Next (`next build` + `next start`) ze ścisłym CSP; w repo nie ma
   trybu dev z osłabionym CSP (`'unsafe-eval'`). Logikę `frontend/lib` testujemy jednostkowo na hoście.
4. Zdjęcia przez zwykły `<img>`, nie `next/image` (D11); kontrola w CI razem z zakazem z D2.
5. Wynik spike'a E0a (2026-12-23, Next 16.5.3, Tailwind 4.3.5, build produkcyjny): nonce trafia do każdego
   `<script>` i `<link rel="stylesheet">`, fonty `next/font` serwowane z własnej domeny, strona główna bez naruszeń
   CSP w konsoli. **Domyślne strony błędów Next (404, błąd renderowania) używają inline `style` i łamią
   `style-src`** (3 naruszenia na 404). Dlatego aplikacja ma własne `not-found.tsx`, `error.tsx` i
   `global-error.tsx` ostylowane klasami; po zmianie 404 też bez naruszeń. `'unsafe-inline'` niepotrzebne,
   decyzja bez zmian.

**Odrzucone.** Bogaty edytor/markdown w opisach (wymagałby sanitizacji HTML i nowej zależności); CSP z
`'unsafe-inline'`.

**OWASP.** A05 (CWE-79), A08 (CWE-829/830 brak skryptów z obcych źródeł), A02 (nagłówki).

---

## D19 - Obsługa błędów i konfiguracji: fail closed, requestId, walidacja `.env` przy starcie -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Konfiguracja czytana funkcją `parseConfig` (`backend/src/config/app-config.ts`) w `main.ts` przed utworzeniem
   aplikacji i udostępniana jako globalny provider `AppConfig` (uściślenie przy E0a: `@nestjs/config` waliduje przy
   imporcie modułu i kończy się stosem wyjątku zamiast czytelnych wierszy, a niczego więcej nie dawał; o jedną
   zależność mniej). Walidacja przy starcie: brakujący albo za krótki
   sekret, zły URL, zły tryb = proces kończy się błędem z nazwą zmiennej (bez jej wartości). Walidacja zbiera
   wszystkie błędy w jednym przebiegu i wypisuje po jednym wierszu `CONFIG_INVALID <ZMIENNA>: <reguła>. Fix:
   <wskazówka>`, potem exit 1 (DX-2). `STRIPE_SECRET_KEY` musi zaczynać się od `sk_test_` albo `rk_test_`
   (CLAUDE.md §1.6), `STRIPE_WEBHOOK_SECRET` od `whsec_`. Klucze zewnętrzne są wymagane od etapu, który wprowadza
   moduł (Supabase od E4, Stripe od E6, Resend przy `MAIL_TRANSPORT=resend`), a przy `NODE_ENV=production` zawsze;
   brak wymaganego klucza zatrzymuje start, nie ma trybu „funkcja wyłączona” (ENG-36, CEO-5).
2. Globalny filtr wyjątków: znane `HttpException` → kod i bezpieczny komunikat; błędy Prismy mapowane
   (`P2002` → 409 bez nazwy ograniczenia); wszystko inne → 500 `Internal server error`. Każda odpowiedź błędu
   ma `requestId`; pełny błąd ze stosem tylko w logu serwera.
3. Format błędu: `{ "error": { "code": "...", "message": "...", "requestId": "...", "fields": [...], "details": {...} } }`.
   Jeden obiekt `ErrorCode` w `backend/src/common/errors/error-codes.ts` jest źródłem prawdy; `06-rest-api.md` §1 to
   zamknięta tabela tych kodów (test synchronizacji w obie strony i z mapą `codeToMessage` frontendu). `details` jest
   typowany per kod (`BID_TOO_LOW: { minNextBid }`, `BID_TOO_HIGH: { maxBid }`, `TOO_MANY_REQUESTS:
   { retryAfterSeconds }`); każda odpowiedź 429 i 503 ma nagłówek `Retry-After`. Walidacja zawsze 400
   `VALIDATION_FAILED` z `fields`, API nie używa 422 (DX-9).
   Koperta zostaje zamiast `application/problem+json` (RFC 9457), bo frontend i 06 są na niej zbudowane, a znaczenie
   pól się pokrywa: `code` → `type`, `message` → `detail`, `requestId` → `instance`, status HTTP → `status`.
4. Operacje wieloetapowe (oferta, zamknięcie aukcji, webhook) w transakcji; błąd = rollback całości. Odrzucenie
   z powodu reguły nie jest wyjątkiem z wnętrza callbacku: transakcja zwraca obiekt wyniku, wyjątek HTTP powstaje po
   niej, a zapisy ścieżki odrzucenia (licznik prób, `locked_until`, zdarzenia) są commitowane osobno (ENG-4).
   Błędy blokad: P2028 i 55P03 → 503 `SERVICE_BUSY` z `Retry-After` na każdej trasie (globalny filtr, D49 p.7), 40P01 → jedno
   ponowienie w `lockingTransaction`, potem 503 (ENG-15).
5. Wywołania zewnętrzne z timeoutem; błąd e-maila nie wycofuje oferty (e-mail wysyłany po commicie), błąd
   zapisu zdarzenia bezpieczeństwa jest logowany, a operacja chroniona (np. logowanie) kończy się odmową.
6. `process.on('unhandledRejection')` loguje i kończy proces (Docker go podniesie), zamiast działać
   w nieznanym stanie. Dlatego praca po commicie (e-maile, broadcast, ocena `SUSPICIOUS_BID`, alert `HIGH`) idzie
   wyłącznie przez helper `runAfterCommit(fn)`, który zawsze łapie błąd i zapisuje log + zdarzenie `WARN`, a ESLint
   `@typescript-eslint/no-floating-promises` jest błędem (ENG-22).

**OWASP.** A10 (CWE-209, CWE-636, CWE-755), A02 (verbose errors).

---

## D20 - Wersjonowanie `/api/v1`, Swagger tylko poza produkcją -> PRZYJĘTE (2026-12-23)

Prefiks `/api/v1`. Dokumentacja OpenAPI generowana z dekoratorów (`@nestjs/swagger`) i dostępna pod
`/api/docs` wyłącznie przy `NODE_ENV !== 'production'`. Jedyna wersja API, brak starych endpointów, brak tras
debugowych. Lista tras utrzymywana w `docs/06-rest-api.md` i sprawdzana testem (D14).

**OWASP.** A02, API9:2023 (inventory).

---

## D21 - Łańcuch dostaw: pnpm, lockfile, opóźnienie świeżych wersji, blokada skryptów instalacyjnych -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. pnpm z `pnpm-lock.yaml` w repo; instalacja w Dockerze i CI wyłącznie `--frozen-lockfile`.
2. `minimumReleaseAge` w `pnpm-workspace.yaml`: nie instalujemy wersji opublikowanej w ostatnich 3 dniach
   (robak npm „Shai-Hulud” 2025 publikował złośliwe wersje, wykrywane zwykle w ciągu godzin-dni).
3. Skrypty instalacyjne zablokowane domyślnie; jawna lista pakietów, które mogą je uruchomić (`argon2`, `sharp`,
   `prisma`, silniki Prismy). pnpm 12: mapa `allowBuilds` w `pnpm-workspace.yaml` i `strictDepBuilds: true` (pakiet
   ze skryptem spoza mapy przerywa instalację). Jawnie odrzucone: `@scarf/scarf` (telemetria instalacji ze
   `swagger-ui-dist`) i `@parcel/watcher` (natywny watcher Jesta, niepotrzebny bez trybu watch). Dodatkowo
   `blockExoticSubdeps`, `trustPolicy: no-downgrade`, `engineStrict` (E0a).
4. Obrazy Dockera przypięte po digest; GitHub Actions przypięte po SHA commita; `permissions: contents: read`.
5. CI: `pnpm audit --audit-level=high`, skan sekretów (gitleaks), SBOM CycloneDX jako artefakt, Dependabot.
6. Każda zależność w `docs/10-komponenty-i-cve.md` z wersją i wynikiem analizy CVE.
7. Wersje narzędzi przypięte: `packageManager: "pnpm@<wersja ≥ 10.16>"` z corepack, `engines.node` `>=24 <25`,
   `.nvmrc` = `24`; CI używa tych samych (DX-6).

**Procedura wyjątku od `minimumReleaseAge` (pilna poprawka CVE, CEO-14d, DX-13).**
1. Sprawdź advisory (GHSA/OSV) i wersję naprawiającą; upewnij się, że wydał ją właściciel pakietu.
2. Dopisz pakiet do `minimumReleaseAgeExclude` w `pnpm-workspace.yaml` z dokładną nazwą.
3. `pnpm install`, przejrzyj diff `pnpm-lock.yaml` (tylko oczekiwany pakiet i jego zależności).
4. Wpis w `10-komponenty-i-cve.md`: CVE, wersja, data, uzasadnienie wyjątku.
5. Po 3 dniach usuń wyjątek osobnym commitem.

**OWASP.** A03 (cała kategoria), A08 (CWE-494, CWE-829).

---

## D22 - E-maile przez Resend, wysyłane po commicie, bez outboxa -> PRZYJĘTE (2026-12-23)

**Decyzja.** Moduł `mail` z jedną funkcją wysyłki (REST API Resend zwykłym `fetch`, bez SDK; timeout 10 s, jedno
ponowienie; uściślenie z przeglądu E1, R1: jeden kod wysyłki dla obu transportów i jedna zależność mniej). Wywoływany po
zatwierdzeniu transakcji przez `runAfterCommit`, bez czekania przed odpowiedzią HTTP (ENG-10, ENG-22). Błąd wysyłki
logowany jako zdarzenie `WARN` (`EMAIL_FAILED`, bez tokenów i linków), nie wpływa na wynik operacji.
Limity: per odbiorca i szablon (`account-locked` 1/h, `registration-attempt` 1/h, `password-reset` 3 na 30 min, `outbid` 10/h)
oraz dzienny budżet całkowity z konfiguracji; przekroczenie → brak wysyłki i zdarzenie `EMAIL_SUPPRESSED` (`WARN`),
żeby aplikacji nie dało się użyć do spamowania cudzej skrzynki (ENG-14). Od D48 budżet dzieli się na trzy osobne pule,
a e-maile, które da się wywołać masowo, mają najwyżej połowę.
Treść e-maili: szablony tekstowe + prosty HTML budowany z escapowanych wartości; linki budowane wyłącznie
z `APP_ORIGIN` (nigdy z nagłówka `Host`, CWE-640 / host header injection w resecie hasła).
Rejestracja istniejącego e-maila wysyła e-mail „ktoś próbował założyć konto”, odpowiedź API identyczna (D30).

**Ograniczenie.** Bez tabeli outbox e-mail utracony przy awarii Resend nie zostanie wysłany ponownie
(`13-dlug-bezpieczenstwa.md`). W trybie testowym Resend bez zweryfikowanej domeny dostarcza tylko na adres
właściciela konta Resend.

**Uzupełnienie: transport lokalny Mailpit (przegląd 2026-12-23, CEO-1).** Przez to ograniczenie zespół i prowadzący
nie zobaczyliby lokalnie własnych e-maili. Konfiguracja `MAIL_TRANSPORT` jest wymagana, bez wartości domyślnej:
`resend` albo `mailpit`. `mailpit` jest dozwolony tylko przy `NODE_ENV` z listy {`development`, `test`}; każda inna
wartość (także brak i literówka) kończy start błędem. Przy `mailpit` backend wysyła `POST http://mailpit:8025/api/v1/send`
zwykłym `fetch`, bez nowej zależności npm, z tym samym kontraktem (timeout, ponowienie, `EMAIL_FAILED`). UI i API
Mailpit nie mają uwierzytelnienia i pokazują tokeny, więc Mailpit istnieje tylko w lokalnym `docker-compose.yml`
(UI na `127.0.0.1:8025`, osobna sieć `mail` tylko z backendem); `docker-compose.prod.yml` go nie zawiera.

**OWASP.** A10, API10:2023, A07 (CWE-640).

---

## D23 - Konwencje: kod po angielsku, zero komentarzy, dokumentacja po polsku -> PRZYJĘTE (2026-12-23, decyzja użytkownika)

Cały kod po angielsku. Zero komentarzy w kodzie (także nagłówków plików). Uzasadnienia w `docs/`. Diagramy UML
i dokumentacja po polsku. Kod ma być prosty, bez nadmiarowych warstw i martwych fragmentów.

**Zmiana (2026-12-24, decyzja użytkownika).** `README.md`, opisy commitów i PR po angielsku; w README żadnych danych
osobowych (repozytorium jest publiczne).

---

## D24 - Diagramy: Mermaid, a diagram przypadków użycia w PlantUML -> PRZYJĘTE (2026-12-23)

Mermaid renderuje się na GitHubie i w podglądzie VS Code, więc architektura, ERD i sekwencje są w Mermaid
w dokumentach. Diagram przypadków użycia UML wymaga notacji UML (aktorzy, granica systemu, `include/extend`),
której Mermaid nie ma, więc jest w PlantUML (`docs/diagrams/*.puml`) i renderowany do PNG do raportu
(`docker run plantuml/plantuml`).

---

## D25 - Utwardzenie kontenerów -> PRZYJĘTE (2026-12-23)

Obrazy wieloetapowe na `node:24-alpine` (po digest), proces jako użytkownik `node` (nie root), `read_only: true`
z `tmpfs` na katalogi zapisu (`/tmp`, `.next/cache`), `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`,
limity pamięci, healthchecki. Budżet pamięci backendu uwzględnia Argon2id (19 MiB na hash, najwyżej 2 równoległe
hashe przez semafor w procesie, kolejka do 50, przepełnienie → 503 `SERVICE_BUSY`, jawne `UV_THREADPOOL_SIZE`;
ENG-16) i `sharp` (jeden obraz naraz, ENG-17).
Sieci (ENG-33):
- `edge`: caddy (publikuje port) i backend (wychodzi do Stripe, Resend, Supabase),
- `web` (`internal: true`): caddy i frontend; frontend nie ma dostępu wychodzącego ani do backendu i bazy
  (uściślenie przy E0a: sieć z publikowanym portem nie może być `internal`, więc frontend nie może dzielić `edge`),
- `data` (`internal: true`): backend, postgres, migrate,
- `mail` (tylko lokalnie): backend i mailpit; zwykła sieć, bo Docker nie publikuje portu UI z sieci `internal`;
  z mailpit osiągalny jest tylko port API backendu (te same guardy co dla Caddy), nie baza ani frontend,
- `devdb` (tylko z override, ENG-39): postgres i port hosta.
Wolumen Postgresa 18 montowany pod `/var/lib/postgresql` (nowy `PGDATA` obrazu: `/var/lib/postgresql/18/docker`).
Kolejność startu: `migrate` czeka na `postgres: service_healthy`, backend na `postgres: service_healthy`
i `migrate: service_completed_successfully` (DX-4).
Publikowane lokalnie wyłącznie na `127.0.0.1`: port Caddy, UI Mailpit `8025` (D22) i opcjonalnie Postgres `5432` przez
gitignorowany override (D16). Produkcja (`docker-compose.prod.yml`) publikuje tylko Caddy.

**OWASP.** A02, A06 (segmentacja warstw).

---

## D26 - UUID jako identyfikatory publiczne -> PRZYJĘTE (2026-12-23)

Wszystkie klucze główne to UUID generowane w bazie. Nie zastępuje to kontroli dostępu (D14), ale utrudnia
enumerację zasobów i nie zdradza wolumenu (liczby użytkowników, aukcji).

**OWASP.** A01 (obrona w głąb przy CWE-639).

---

## D27 - Hodowca przez wniosek i weryfikację administratora -> PRZYJĘTE (2026-12-23)

`BUYER` składa wniosek: nazwa hodowli, numer członkowski związku hodowców, region, krótki opis. Administrator
zatwierdza (rola → `BREEDER`, sesje użytkownika odświeżają rolę natychmiast dzięki D3 p. 3) albo odrzuca
z uzasadnieniem. Jeden otwarty wniosek na użytkownika. Numer obrączki gołębia jest unikalny w systemie, a zmiany
ogłoszenia trafiają do historii (`auction_revisions`).

**OWASP.** A01 (eskalacja uprawnień tylko przez kontrolowany proces), A06.

---

## D28 - Zamykanie aukcji: harmonogram + twardy warunek czasu przy ofercie; 72 h na płatność -> PRZYJĘTE (2026-12-23)

**Decyzja.** Zadanie `@nestjs/schedule` co 15 s zamyka aukcje z `ends_at <= clock_timestamp()`:
1. kandydaci wybierani `FOR UPDATE SKIP LOCKED` (aukcja z trwającą ofertą nie blokuje przebiegu),
2. każda aukcja w osobnej transakcji: `UPDATE … WHERE id = $1 AND status = 'ACTIVE' AND ends_at <= clock_timestamp()`
   z kontrolą liczby wierszy; oferta przedłużająca zatwierdzona między wyborem a zamknięciem zostawia aukcję
   `ACTIVE` (ENG-2),
3. ustawia `AWAITING_PAYMENT` + zwycięzcę + rekord płatności (termin 72 h) albo `ENDED_NO_BIDS`,
4. flaga reentrancji w procesie: przebieg dłuższy niż 15 s nie nakłada się na następny (pominięcie z logiem).
Niezależnie od opóźnienia harmonogramu oferta po `ends_at` jest odrzucana w transakcji oferty (D9). Nieopłacona
w terminie płatność → najpierw `checkout.sessions.expire` (D12 p.8), potem `EXPIRED`, aukcja `UNPAID`, zdarzenie
`WARN` widoczne dla admina. Zamknięcie jest idempotentne. Aukcja `BLOCKED` po `ends_at` zostaje `BLOCKED` (stan
końcowy). Log i zdarzenie błędu zawierają `auctionId` i `paymentId`.

**Uzupełnienie (przegląd E6, 2026-12-25).** Harmonogram bez `@nestjs/schedule` (D40). Kandydatów wybiera zwykły `SELECT`
(najwyżej 100, od najstarszych), a `FOR UPDATE SKIP LOCKED` stoi w transakcji pojedynczej aukcji: blokada z osobnego
zapytania i tak zniknęłaby przed zamknięciem. Kwota płatności to `current_price` z zablokowanego wiersza.

**OWASP.** A06, A10.

---

## D29 - Status konta i sprawdzanie użytkownika przy każdym żądaniu -> PRZYJĘTE (2026-12-23)

Konto ma status `PENDING_VERIFICATION`, `ACTIVE` albo `BLOCKED`. Zablokowanie przez admina unieważnia wszystkie
sesje i działa natychmiast (D3 p. 3). Zablokowany nie zaloguje się (ten sam ogólny komunikat co przy złym haśle).
Niepotwierdzony e-mail: ten sam ogólny błąd (zmienione w D47; osobny komunikat zdradzał, czy adres był wolny).

**Uzupełnienie (przegląd 2026-12-23).**
1. `forgot-password` działa także dla konta `PENDING_VERIFICATION`; udany reset ustawia `ACTIVE`,
   `email_verified_at` i nowe hasło oraz unieważnia sesje. Zajęcie cudzego adresu niepotwierdzoną rejestracją jest
   więc odwracalne przez właściciela adresu; takie konta starsze niż 7 dni usuwa skrypt retencji (ENG-11, D15 p.6).
2. Zablokowanie użytkownika: jego płatności `PENDING` → `EXPIRED` (z `sessions.expire`), jego aktywne aukcje →
   `BLOCKED`; aukcje, w których prowadzi, kończą się normalnie i bez płatności przechodzą w `UNPAID` po terminie
   (ENG-31). Endpointy: `POST /admin/users/:id/block` i `/unblock` (DX-12). Zmiana z przeglądu E6 (2026-12-25): blokada konta
   nie czeka na Stripe. Konto, sesje i aukcje są blokowane w transakcji, a płatności wygasza po commicie ta sama funkcja,
   której używa harmonogram; kandydatem jest płatność po terminie **albo** kupującego `BLOCKED`, więc awaria Stripe jest
   nadrabiana w następnym przebiegu. Aukcja wygrana przez zablokowanego przechodzi w `UNPAID` w ok. 5 min, nie po 72 h.
   Od D42 blokada sprzedawcy obejmuje też jego aukcje `AWAITING_PAYMENT`.
3. Blokada zamraża konto także wobec tokenów e-mail wydanych wcześniej: `verify-email` i `reset-password` na koncie
   `BLOCKED` → 400 `INVALID_TOKEN` bez zmian, a przejście do `ACTIVE` jest wyłącznie warunkowym `UPDATE … WHERE
   status = 'PENDING_VERIFICATION'` (przegląd E1, R3).

**OWASP.** A01, A07.

---

## D30 - Odporność na enumerację kont i limity prób -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Rejestracja, „zapomniałem hasła”, ponowne wysłanie weryfikacji: zawsze ta sama odpowiedź `202` niezależnie od
   istnienia konta; różnica idzie wyłącznie e-mailem do właściciela adresu.
2. Logowanie: zawsze `Invalid email or password` (zły e-mail, złe hasło, konto zablokowane albo niepotwierdzone, D47); dolny próg
   czasu odpowiedzi (D45).
3. Limity (`@nestjs/throttler`, pamięć procesu, IP brane z `X-Forwarded-For` ustawianego **tylko** przez Caddy,
   `trust proxy` = 1 hop, dla IPv6 prefiks /64, D49): domyślnie 100 żądań/min na trasę i IP; `/auth/login`, `/auth/mfa/verify` 5/min/IP;
   rejestracja i reset 3/min/IP; oferty 10/min/użytkownik; upload 20/h/użytkownik; zgłoszenia 10/dzień. Limity per
   użytkownik liczy `UserThrottlerGuard` po uwierzytelnieniu (D14), więc dwóch użytkowników za jednym IP ma osobne
   limity ofert (ENG-9). Testy e2e nie wyłączają throttlera: magazyn limitów resetowany między testami, osobne testy
   sprawdzają 429 (CEO-14e).
4. Blokada konta po 5 nieudanych próbach w 15 min na 15 min (licznik w bazie, odporny na zmianę IP), e-mail
   do właściciela, zdarzenie `WARN`. Blokada czasowa, nie stała (nie robimy z niej narzędzia DoS na cudze konta).
   Okno liczone od `users.failed_login_window_start`: gdy starsze niż 15 min, licznik startuje od zera; inkrementacja
   jednym `UPDATE … RETURNING` (ENG-3, ENG-25). Porażki MFA liczą się do tego samego licznika.
5. Rejestracja na istniejący e-mail też liczy Argon2id hasła, a e-maile nie są wysyłane przed odpowiedzią. Pozostałą różnicę
   (zapis do bazy) zakrywa dolny próg czasu odpowiedzi (D45, ENG-10).

**OWASP.** A07 (CWE-307, CWE-204), API4:2023, API6:2023.

---

## D31 - Szkic aukcji (DRAFT), publikacja i czas trwania zamiast daty końca -> PRZYJĘTE (2026-12-23, przegląd /autoplan)

**Problem.** Aukcja tworzona od razu jako `ACTIVE` trafia do katalogu bez zdjęć (zdjęcia to osobne żądanie
multipart), a pierwsza oferta blokuje dodawanie zdjęć na zawsze (T37). Bezwzględna data końca podana przy tworzeniu
staje się nieważna, gdy szkic leży kilka dni, i oznacza czas wybrany przez klienta (CLAUDE.md §1.5).

**Decyzja.** (DES-4, DX-11)
1. Nowy status `DRAFT`. `POST /auctions` tworzy aukcję `DRAFT` z `duration_hours` (int 1-336), `ends_at` NULL;
   niewidoczna w katalogu, nielicytowalna, `GET /auctions/:id` → 404 dla wszystkich poza właścicielem (admin widzi
   ją w `/admin/auctions`).
2. Zdjęcia można dodawać i usuwać w `DRAFT` oraz w `ACTIVE` przy `bid_count = 0`.
3. `POST /auctions/:id/publish` (tylko właściciel, tylko z `DRAFT`, Origin, throttling jak edycja) ustawia
   `ends_at = clock_timestamp() + duration_hours` czasem bazy, status `ACTIVE` i zapisuje rewizję. Publikacja
   z innego stanu → 409.
4. Właściciel może anulować `DRAFT` (`CANCELLED`). Oferta na `DRAFT` → 404 jak dla aukcji niewidocznej.
5. Schemat: `CHECK (status = 'DRAFT' OR ends_at IS NOT NULL)`; częściowy `UNIQUE (pigeon_id)` obejmuje `DRAFT`,
   `ACTIVE`, `AWAITING_PAYMENT`.
6. Widoczność rozstrzyga jedna czysta funkcja `canViewAuction(auction, viewer)` (DRAFT tylko właściciel; BLOCKED
   i CANCELLED właściciel i admin; reszta publicznie), używana przez szczegóły, historię ofert, podpisywanie zdjęć,
   WS `join`, checkout i katalog (ENG-19). Wyjątek: `GET /account/bids` i `GET /account/won` pokazują licytującemu i zwycięzcy tytuł i
   status ich własnej aukcji także po blokadzie lub anulowaniu, bez zdjęć i opisu; inaczej wpis znikałby bez wyjaśnienia.
7. Publikacja najpierw blokuje wiersz sprzedawcy (`SELECT status FROM users … FOR SHARE`) i odmawia 401, gdy konto
   nie jest `ACTIVE` (/review E4). Guard sprawdza konto przed transakcją, a blokada konta (D29, D34) przełącza tylko
   aukcje `ACTIVE`. Bez wspólnej blokady szkic opublikowany w trakcie blokady konta zostawał aktywną aukcją
   zablokowanego hodowcy. `FOR SHARE` koliduje z `UPDATE users` w `block`: albo publikacja czeka i widzi `BLOCKED`,
   albo blokada czeka i widzi aukcję `ACTIVE`. Kolejność blokad: D9.

**Odrzucone.** Tworzenie aukcji razem ze zdjęciami w jednym żądaniu multipart (poluzowałoby D4 dla zwykłej
operacji); dodawanie zdjęć po pierwszej ofercie (bait and switch, T37); bezwzględny `endsAt` sprawdzany przy
publikacji (czas wybrany przez klienta, szkic się przeterminowuje).

**OWASP.** A01 (CWE-639: widoczność szkicu), A06 (CWE-841: stan przed publikacją), API3:2023.

---

## D32 - Lokalne środowisko: init-env, seed-dev, osobne bazy testowe -> PRZYJĘTE (2026-12-23, przegląd /autoplan)

**Problem.** Projekt ma uruchamiać każdy członek zespołu i prowadzący. Ręczne generowanie sześciu sekretów, ręczne
dane testowe i e2e na tej samej bazie co aplikacja to długi czas do pierwszego działania (TTHW 30-45 min) i ryzyko,
że ktoś „na chwilę” wpisze słaby sekret.

**Decyzja.**
1. `scripts/init-env.mjs` (Node 24, tylko `crypto` i `fs`, bez zależności): gdy `.env` nie istnieje, kopiuje
   `.env.example`; wypełnia wyłącznie puste, lokalnie generowane sekrety (`POSTGRES_PASSWORD`,
   `DB_MIGRATOR_PASSWORD`, `DB_APP_PASSWORD`: 24 B base64url; `JWT_ACCESS_SECRET`: 48 B; `MFA_ENCRYPTION_KEY`: 32 B;
   `SEED_DEMO_PASSWORD`: 20 znaków zgodnych z D5) i deweloperskie wartości bez sekretów; nigdy nie nadpisuje
   niepustej wartości i nigdy nie wypisuje wartości, tylko nazwy zmiennych, które nadal wymagają człowieka (DX-1).
   `.env.example` zostaje z pustymi wartościami (CLAUDE.md §1.1).
2. `seed-dev` (D13 p.5): dane demonstracyjne per etap (E3 konta, E4 aukcje w różnych stanach bez zdjęć, E6
   płatności), idempotentny per część, każda część w jednej transakcji; opcja `--ending-in <minuty>` (2-60) dodaje przy
   każdym uruchomieniu nową aukcję „kończącą się wkrótce” (bez opcji nie powstaje: jednorazowa byłaby po kilku minutach
   nieprzydatna do pokazu, zmiana w E5); zapisuje `SEED_EXECUTED`, nie wypisuje haseł (CEO-2, DX-7, DX-8).
   Zmiana 2026-12-27: osobna część dodaje pięć aukcji ze zdjęciami. Pliki są w `backend/seed-photos` (publiczne, bez metadanych) i idą tą samą
   drogą co upload użytkownika: `toWebp`, a potem prywatny bucket z `.env` danej osoby. Wspólne obiekty w jednym buckecie odrzucone: wymagałyby
   tych samych kluczy u wszystkich, a usunięcie zdjęcia u jednej osoby kasowałoby je u reszty. Błąd Storage nie zostawia aukcji ani obiektów.
3. Bazy `golabex_test` i `golabex_shadow` (D16); konfiguracja e2e odmawia startu, gdy baza nie jest `golabex_test`
   (DX-5). `golabex_test_2` (E5) pozwala uruchomić drugą połowę e2e równolegle: `E2E_SECOND_SHARD=1 … --shard=2/2`.
4. Kody wyjścia CLI: 0 sukces, 1 błąd wykonania, 2 błąd użycia; aliasy `env:init`, `cli:create-admin`,
   `cli:seed-dev`, `stripe:secret` w głównym `package.json` (DX-7).
5. Sekret webhooka lokalnie: jednorazowe `stripe listen --print-secret` (alias `pnpm stripe:secret`) przed
   `docker compose up`; zły podpis daje operatorowi wskazówkę w logu i `details`, bez wartości (DX-3, ENG-42).

**Odrzucone.** Domyślne sekrety w `.env.example` albo w compose (wspólna wartość = brak sekretu, CLAUDE.md §1.4);
konta demo z hasłem zapisanym w repo; seed tworzący administratora (omijałby D13).

**OWASP.** A02 (CWE-1188 bezpieczne wartości domyślne), A07 (CWE-798), A04 (CWE-330 losowość sekretów).

---

## D33 - Blokada konta: sprawdzenie i zapis porażki atomowo; reset hasła nie zdejmuje blokady konta z MFA -> PRZYJĘTE (2026-12-24, przegląd /cso E2)

**Problem.** Logowanie, `/auth/mfa/verify` i step-up czytały `locked_until` jednym zapytaniem, a porażkę zapisywały
osobnym `UPDATE` dopiero po weryfikacji (D30 p.4). Napastnik znający hasło, z challenge MFA (JWT ważny 5 min) i wieloma
adresami IP (limit 5/min jest per IP), wysyła naraz setki kodów: każde żądanie przechodzi sprawdzenie blokady, zanim
pierwsza porażka się zapisze, więc w jednym cyklu blokady zgaduje setki kodów TOTP zamiast 5 (CSO-E2-01, CWE-367,
CWE-307). Drugi problem: reset hasła zerował licznik i `locked_until`, a porażki MFA liczą się do tego samego
licznika, więc ktoś z dostępem do skrzynki ofiary mógł po każdej blokadzie zrobić reset i zgadywać dalej
(CSO-E2-02). To dokładnie ten scenariusz, przed którym MFA ma chronić.

**Decyzja.**
1. `LockoutService.attempt()` wykonuje w jednej transakcji: `SELECT … FROM users … FOR UPDATE` (blokada wiersza
   użytkownika), sprawdzenie `locked_until`, właściwą weryfikację (przekazaną jako funkcja) i, przy porażce,
   inkrementację licznika oraz ewentualne ustawienie blokady. Równoległe próby na tym samym koncie są szeregowane
   przez Postgresa, więc po piątej porażce każda następna widzi blokadę i nie jest oceniana.
2. Argon2id hasła liczy się **przed** transakcją (blokada wiersza nie trwa przez kosztowne hashowanie, a stały czas
   odpowiedzi z D5 p.3 zostaje); weryfikacja TOTP i kodu zapasowego, krótka, dzieje się w transakcji, bo musi być
   atomowa razem ze zużyciem kodu.
3. Z `attempt()` korzystają wszystkie ścieżki liczące porażki: logowanie, `/auth/mfa/verify`, step-up
   (setup/enable/disable) oraz kod TOTP przy `enable`/`disable`. Mail o blokadzie idzie po zakończeniu transakcji.
4. Reset hasła konta z włączonym MFA zmienia hasło i unieważnia sesje, ale nie zeruje licznika ani `locked_until`.
   Konto bez MFA zachowuje dotychczasowe zachowanie (reset jest drogą wyjścia z blokady hasła, D30).

**Odrzucone.**
- Challenge MFA jednorazowy i zapisany w bazie (`jti` + licznik prób): domyka też ponowne użycie challenge, ale
  wymaga nowej tabeli i endpointowej logiki, a limit prób na konto i tak daje atomowa blokada z p.1. Ryzyko
  resztkowe opisane w `13`.
- Rezerwacja próby przez inkrementację przed weryfikacją i cofanie przy sukcesie: działa bez blokady wiersza, ale
  miesza „próba” z „porażką” i zmienia semantykę okna z D30.
- Osobny licznik porażek MFA: zmiana schematu przy tym samym efekcie co p.4.

**OWASP.** A07 (CWE-307, CWE-367), A06 Insecure Design (wyścig check-then-act).

---

## D34 - `RolesGuard`: jawne `@Roles` na każdej trasie chronionej, MFA admina z jawnymi wyjątkami; moduły E3 -> PRZYJĘTE (2026-12-24, przegląd /plan-eng-review E3)

**Problem.** D6 p.8 mówi: „trasa wymagająca roli `ADMIN` bez `sessions.mfa = true` → 403 `MFA_REQUIRED`”, a D14:
„brak `@Roles` na chronionym endpoincie = 403”. Złożone dosłownie dają dwa błędy. (1) Trasy z E1 i E2 chronione
sesją (`GET /auth/me`, `POST /auth/logout`, `POST /account/mfa/setup|enable|disable`) nie mają `@Roles`, więc
włączenie `RolesGuard` odcięłoby wszystkich od własnego konta. (2) Jeśli te trasy dostaną `@Roles` z `ADMIN`, reguła
MFA odcina admina bez MFA od `mfa/setup` i `mfa/enable`, czyli od jedynej drogi do spełnienia reguły (zakleszczenie),
oraz od `/auth/me`, z którego frontend wie, że trzeba przekierować do konfiguracji. Z kolei zawężenie reguły do tras
„tylko dla `ADMIN`” zostawia adminowi bez MFA wszystkie trasy wspólne (profil, hasło, a w przyszłości każdą nową),
więc nowa trasa byłaby domyślnie otwarta: fail open.

**Decyzja.**
1. Każda trasa bez `@Public()` ma `@Roles(...)` z jawną listą ról, bez hierarchii (`BREEDER` nie dziedziczy po
   `BUYER` w kodzie, lista wymienia obie). Trasy „dowolny zalogowany” dostają stałą `ALL_ROLES` (`BUYER`, `BREEDER`,
   `ADMIN`). Brak `@Roles` na trasie chronionej → 403 `FORBIDDEN` i zdarzenie `ACCESS_DENIED` (fail closed).
2. Reguła MFA działa po roli **użytkownika**, nie trasy: `user.role = ADMIN` i `session.mfa = false` → 403
   `MFA_REQUIRED` na każdej trasie z `@Roles`, chyba że trasa ma `@AllowWithoutMfa()`. Wyjątki są dokładnie cztery:
   `GET /auth/me`, `POST /auth/logout`, `POST /account/mfa/setup`, `POST /account/mfa/enable`. Nowa trasa bez
   dekoratora jest więc dla admina bez MFA zamknięta. Kolejność w `RolesGuard`: najpierw rola (403 `FORBIDDEN`),
   potem MFA (403 `MFA_REQUIRED`), żeby kupujący nie dowiadywał się o regule MFA trasy admina.
3. Po `mfa/enable` bieżąca sesja ma `mfa = true` (E2), więc trasy admina działają bez ponownego logowania.
4. Test metadanych w `route-inventory.e2e-spec.ts`: każda trasa spoza `@Public()` ma `@Roles`, zbiór ról zgadza się
   z kolumną „Upr.” w `06`, a `@AllowWithoutMfa()` ma dokładnie cztery trasy z p.2 (VX16).
5. Moduły E3 (zamiast `users/` i `admin/` z pierwotnego `02` §5): profil i zmiana hasła w module `auth`
   (`account.controller.ts`, `account.service.ts`), bo korzystają z `SessionsService`, `PasswordsService`,
   `LockoutService` i potwierdzenia hasłem z E2; potwierdzenie hasłem (`stepUp` + `settle` z `mfa.service.ts`)
   wydzielone do `step-up.service.ts` dla dwóch wywołujących. Blokowanie użytkowników w `auth`
   (`admin-users.controller.ts` + istniejący `AdminAccountsService`). Wnioski hodowcy z obu stron w module
   `breeder-applications`. Trasy admina aukcji i zgłoszeń (E4, E7) trafią do modułów `auctions` i `reports`.
   Ochronę daje `@Roles('ADMIN')` na kontrolerze, nie katalog `admin/`.

**Odrzucone.**
- Reguła MFA tylko na trasach z `@Roles('ADMIN')` jako jedyną rolą: fail open dla tras wspólnych i każdej nowej.
- `MfaGuard` dopasowany po prefiksie `/admin`: odrzucony już w D6 p.8 (obejście inną pisownią, martwy kod).
- `@Roles` opcjonalne z domyślnym „dowolny zalogowany”: zapomniany dekorator na trasie admina daje dostęp każdemu.
- Osobny moduł `admin/` z serwisem sięgającym do cudzych tabel: logika domeny rozjeżdża się na dwa miejsca.

**OWASP.** A01 (CWE-862, CWE-285), A07 (wymuszenie MFA), ASVS V8.2, V6.3.


## D35 - Tekst wolny przycinany na serwerze przed walidacją; pusty po przycięciu = 400 -> PRZYJĘTE (2026-12-24, przegląd /review E3)

**Problem.** `ReasonDto.reason` (blokada konta, odrzucenie wniosku), `displayName` (rejestracja, profil) i pola
wniosku hodowcy sprawdzały długość i znaki sterujące na surowym tekście. Powód z 10 spacji albo 10 znaków nowej
linii przechodził `Length(5, 500)`, nazwa `"     "` przechodziła `DISPLAY_NAME_PATTERN`. Przycinanie robił tylko
formularz (`frontend`), czyli zabezpieczenie istniało wyłącznie po stronie klienta (CLAUDE.md §1 p.2). Skutki:
akcja admina z pustym uzasadnieniem w dzienniku (`ADMIN_ACTION.details.reason`), odrzucenie wniosku bez powodu
widocznego dla wnioskodawcy, użytkownik bez widocznej nazwy (podszywanie się pod „puste” konto w UI).

**Decyzja.**
1. Dekorator `@Trim()` (`backend/src/common/http/trim.ts`, `Transform` z `class-transformer`) na każdym polu tekstu
   wolnego: `displayName` (`RegisterDto`, `ProfileDto`), `reason` (`ReasonDto`), `farmName`, `registryNumber`,
   `region`, `motivation` (`BreederApplicationDto`), `q` (`UsersQueryDto`). `ValidationPipe` ma `transform: true`,
   więc przycięcie następuje przed walidacją, a długość i wzorzec liczą się na tekście po przycięciu.
2. Do bazy trafia tekst przycięty (np. `"  Racing Loft 7  "` → `"Racing Loft 7"`).
3. Hasła, kody TOTP, tokeny i e-mail nie są przycinane: hasło ze spacją na końcu to inne hasło, a pozostałe pola
   mają ścisły wzorzec, który spacji nie przyjmuje.

**Odrzucone.**
- Wzorzec „co najmniej jeden znak niebiały” bez przycinania: `"  a  "` spełnia minimum 5 znaków powodu, a dane
  w bazie zostają z wiodącymi spacjami.
- Przycinanie w serwisach: łatwo pominąć przy nowym polu; dekorator stoi obok reszty reguł pola w DTO.
- Globalne przycinanie wszystkich stringów w `ValidationPipe`: zmieniłoby hasła.

**OWASP.** A06 (walidacja wejścia po stronie serwera), A09 (pusty powód w dzienniku akcji admina), ASVS V2.2.1.

---

## D36 - Opcjonalna sesja na publicznych odczytach aukcji: brak ciasteczka = gość, złe ciasteczko = 401 -> PRZYJĘTE (2026-12-24, przegląd /plan-eng-review E4)

**Problem.** `GET /auctions` i `GET /auctions/:id` są publiczne (gość przegląda katalog), ale odpowiedź zależy od
widza: właściciel widzi własny szkic, `isOwner` i `isLeading` istnieją tylko przy sesji, admin widzi aukcje
`BLOCKED`/`CANCELLED` (`canViewAuction`, D31 p.6). `JwtAuthGuard` dla `@Public()` w ogóle nie czyta ciasteczka. Gdyby
nieważne albo wygasłe ciasteczko traktować jak brak sesji, właściciel z access tokenem po 15 minutach dostałby 404 na
własnym szkicu, a klient frontu nie odświeżyłby sesji, bo odświeża tylko po 401.

**Decyzja.**
1. Dekorator `@OptionalSession()` (`backend/src/common/auth`) oznacza trasę jako dostępną bez sesji, ale z odczytem
   sesji. `JwtAuthGuard`: brak ciasteczka access → `request.user` puste (gość); ciasteczko obecne, ale z błędnym
   podpisem, wygasłe, z unieważnionej sesji albo konta nie `ACTIVE` → 401 `UNAUTHENTICATED`, dokładnie jak na trasie
   chronionej (te same zdarzenia `ACCESS_DENIED`). `RolesGuard` traktuje trasę jak publiczną.
2. Klient frontu po 401 odświeża sesję; gdy odświeżenie się nie uda, serwer czyści ciasteczka, a klient wysyła
   oryginalne żądanie jeszcze raz (raz), już jako gość.
3. `canViewAuction` dostaje widza z rolą i flagą MFA sesji: admin bez sesji po MFA jest zwykłym widzem (spójnie z
   D34: bez MFA admin nie ma uprawnień admina).
4. Używają go tylko odczyty aukcji (`GET /auctions`, `GET /auctions/:id`, w E5 `GET /auctions/:id/bids` i WS `join`).
   Zapisy zawsze wymagają sesji.

**Odrzucone.**
- Złe ciasteczko = gość: właściciel dostaje 404 na swoim szkicu i nie wie dlaczego; błąd uwierzytelnienia jest
  maskowany.
- Osobny chroniony `GET /account/auctions/:id` dla właściciela: drugi endpoint z tym samym mapowaniem, a `isLeading`
  kupującego nadal wymaga sesji na trasie publicznej.
- Czytanie sesji na każdej trasie `@Public()`: logowanie, rejestracja i reset hasła nie powinny zależeć od starego
  ciasteczka.

**OWASP.** A01 (CWE-639: szkic i aukcje zablokowane tylko dla właściwego widza), A07 (brak maskowania błędu sesji),
ASVS V8.2.

---

## D37 - Supabase Storage przez `fetch`, bez `@supabase/supabase-js`; limity czasu wywołań -> PRZYJĘTE (2026-12-24, przegląd /plan-eng-review E4)

**Problem.** Backend potrzebuje trzech operacji Storage API: upload obiektu, usunięcie obiektów i podpisanie listy
ścieżek (D11). `@supabase/supabase-js` (`10` §2) dociąga klientów auth, realtime, postgrest i functions, których nie
używamy: każda z tych paczek to kod w ścieżce uruchomieniowej i potencjalny CVE (CLAUDE.md §4). Biblioteka nie
ustawia też limitu czasu, a wolny storage zawiesiłby katalog, który ma odpowiadać zawsze (D11 p.5).

**Decyzja.**
1. `StorageService` (`backend/src/auctions`) woła Storage API wbudowanym `fetch` (Node 24): `POST
   /storage/v1/object/<bucket>/<key>` (`x-upsert: false`), `DELETE /storage/v1/object/<bucket>` z `{ prefixes }`,
   `POST /storage/v1/object/sign/<bucket>` z `{ expiresIn, paths }`; nagłówki `Authorization: Bearer` i `apikey` z
   kluczem `service_role`.
2. `StorageService` jest jedyną granicą z Supabase: testy podmieniają go w module testowym (CLAUDE.md §6 p.4).
3. Limity czasu `AbortSignal.timeout`: upload 15 s, usunięcie 10 s, podpis 3 s. Przekroczenie albo odpowiedź spoza 2xx
   → 503 `STORAGE_UNAVAILABLE` przy zapisie, `null` przy odczycie.
4. Logowane są wyłącznie `storageKey`, status HTTP i czas; nigdy nagłówki żądania ani klucz.
5. `SUPABASE_URL` musi być adresem `https://`; razem z kluczem i nazwą bucketu sprawdzany przy starcie (D19).

**Odrzucone.** `@supabase/supabase-js` (nadmiarowa powierzchnia, brak limitu czasu); `@supabase/storage-js` (mniejsza,
ale nadal zależność na trzy wywołania HTTP); upload z przeglądarki (odrzucony w D11).

**OWASP.** A03 (mniej zależności w łańcuchu dostaw), A10 (limity czasu i obsługa awarii zewnętrznej usługi), A09
(brak sekretów w logach).

---

## D38 - Limit per użytkownik jako osobny throttler `user` -> PRZYJĘTE (2026-12-25, przegląd /plan-eng-review E5)

**Problem.** `IpThrottlerGuard` i `UserThrottlerGuard` (D14) używały tego samego throttlera `default` z `@nestjs/throttler`,
a `@Throttle({ default: … })` na trasie zmienia limit w obu. Limit „20 uploadów na godzinę na użytkownika” był więc także
limitem 20 na godzinę na adres IP. Przy ofertach dziesięć ofert jednej osoby blokowałoby wszystkich za tym samym NAT-em:
łatwy sposób na wykluczenie konkurenta z końcówki aukcji.

**Decyzja.** `UserThrottlerGuard` ma jeden własny throttler o nazwie `user`, a trasy ustawiają limit przez
`@Throttle({ user: … })`. `IpThrottlerGuard` zna tylko `default` (100/min na IP) i tych metadanych nie czyta. Trasa z
`UserThrottlerGuard` bez `@Throttle({ user })` dostaje limit ogólny, nie brak limitu.

**Odrzucone.** Drugi throttler w `ThrottlerModule.forRoot` (oba guardy liczyłyby oba); osobny guard z własnym magazynem
(więcej kodu, ten sam efekt).

**Weryfikacja.** VE10: dwóch użytkowników z jednego IP ma osobne limity uploadu i ofert; użytkownik po zmianie IP nadal
ma swój limit.

**OWASP.** A06 (CWE-770, CWE-799), API4:2023.

---

## D39 - Stan płatności ukryty w polu `status`; publicznie `ENDED` -> PRZYJĘTE (2026-12-25, przegląd /review E5)

**Problem.** `06` §4 i `design/ui.md` §8 obiecują, że publicznie nie widać, czy zwycięzca zapłacił. API oddawało jednak
każdemu surowy `status` aukcji (`AWAITING_PAYMENT`, `PAID`, `UNPAID`) w katalogu, w `GET /auctions/:id` i przegranym w
`GET /account/bids`. Ukrywał go dopiero frontend, a frontend niczego nie egzekwuje (CLAUDE.md §1 p.2). Razem z aliasem
zwycięzcy z historii ofert była to informacja, że konkretny licytujący nie zapłacił.

**Decyzja.**
1. Reguła w jednym miejscu, obok `canViewAuction` (`backend/src/auctions/can-view-auction.ts`): `visibleStatus(aukcja,
   widz)` zwraca prawdziwy status sprzedawcy, zwycięzcy (`highest_bidder_id`) i adminowi po MFA. Pozostali dostają
   `ENDED` zamiast `AWAITING_PAYMENT`, `PAID` i `UNPAID`.
2. `ENDED` istnieje tylko w odpowiedzi API, nie w enumie bazy. `ENDED_NO_BIDS` zostaje jawny: liczba ofert jest publiczna.
3. Podstawowe mapowanie (`toAuctionSummary`) jest publiczne; prawdziwy status dodają jawnie tylko listy „moje aukcje”
   i admina. Zapomniane sprawdzenie ukrywa więc dane, a nie je ujawnia.
4. Zdarzenie WebSocket `auction.ended` trafia do wszystkich, więc jego typ dopuszcza tylko status publiczny.

**Odrzucone.** Ukrywanie w interfejsie (dane i tak są w odpowiedzi HTTP); nowy status w bazie (dubluje stan i komplikuje
przejścia); osobny endpoint dla uczestników (drugie mapowanie tych samych danych, jak w D36).

**Weryfikacja.** VX08.

**OWASP.** A01 (CWE-200, CWE-213), API3:2023 (nadmiarowe dane w odpowiedzi).

---

## D40 - Harmonogram na `setTimeout` zamiast `@nestjs/schedule` -> PRZYJĘTE (2026-12-25, przegląd E6)

**Problem.** D28 zakładał `@nestjs/schedule`. To nowa zależność (z `cron` w środku) dla dwóch zadań o stałym odstępie, a jej
`@Interval` nie pilnuje, żeby przebiegi się nie nakładały: flagę reentrancji i tak trzeba dopisać.

**Decyzja.**
1. `backend/src/scheduler/scheduler.service.ts`: każde zadanie po zakończeniu przebiegu samo planuje następny (`setTimeout`).
   Drugi przebieg nie może zacząć się przed końcem pierwszego, więc flaga nie jest potrzebna.
2. Harmonogram uruchamia jawnie `main.ts`. Narzędzia CLI i testy e2e go nie startują; testy wołają zadania wprost.
3. Wyjątek z przebiegu jest logowany i nie zatrzymuje kolejnych. Przy zamykaniu aplikacji nowe przebiegi nie ruszają, a
   trwający kończy się przed zamknięciem połączenia z bazą.
4. Przy wielu instancjach zadania są bezpieczne dzięki `SKIP LOCKED` i warunkom w transakcji, nie dzięki harmonogramowi.

**Odrzucone.** `@nestjs/schedule` (dwa pakiety do wykazu i analizy CVE za kilkanaście linijek); `pg_cron` (rozszerzenie
bazy, e-maile i Stripe i tak w aplikacji); zamykanie dopiero przy odczycie aukcji (brak e-maili, wynik zależny od ruchu).

**Weryfikacja.** VE02 (unit), V25.

**OWASP.** A03 (mniej komponentów), A10.

---

## D41 - Alerty `HIGH` z odczytu dziennika co 30 s, nie z miejsca zapisu -> PRZYJĘTE (2026-12-25, przegląd E7)

**Problem.** D15 p.5 i `admin.md` §5 zakładały wysyłkę przez `runAfterCommit` tam, gdzie zdarzenie powstaje. To ma cztery
wady: każde nowe miejsce zapisu `HIGH` musi pamiętać o alercie; zdarzenie z CLI (`ADMIN_CREATED`) powstaje w innym procesie;
zapis wewnątrz transakcji mógłby wysłać alert o czymś, co się potem wycofało; `MailService` zależy od `SecurityEventsService`,
więc odwrotna zależność tworzy cykl.

**Decyzja.**
1. `SecurityAlertsService.sendPending()` uruchamiany przez harmonogram (D40) co 30 s czyta z `security_events` zdarzenia `HIGH`
   z ostatnich 15 min. Widzi tylko wiersze zatwierdzone, z każdego procesu.
2. Zgłoszone id są pamiętane w procesie. Na każdy typ najwyżej jeden e-mail na 10 min; zdarzenia z tego czasu trafiają do
   następnego e-maila jako liczba, więc żadne nie ginie.
3. Treść: typ (stała z kodu), liczba, czas pierwszego i ostatniego, `requestId` ostatniego, link do panelu z filtrem. Bez `details`, IP
   i danych użytkownika: skrzynka pocztowa nie jest drugim dziennikiem.
4. `security-alert` nie zużywa dziennego budżetu e-maili i nie jest przez niego wstrzymywany. Inaczej atakujący najpierw
   wyczerpałby budżet (np. rejestracjami), a potem działał bez alertu. Własny limit: 10 min na typ i 60 dostarczonych/h na skrzynkę (D48).
5. Odbiorca: `SECURITY_ALERT_EMAIL` przy `resend` (wymagany), stały adres lokalny przy `mailpit`.
6. `EMAIL_FAILED` ma poziom `WARN`, więc nieudany alert nie tworzy następnego alertu.

**Ograniczenia (SD42).** Pamięć zgłoszonych id znika przy restarcie: możliwy jeden powtórzony alert z ostatnich 15 min. Przy wielu
instancjach alerty się powielają. Backend albo dostawca poczty niedostępny ponad 15 min oznacza brak alertu o starszych zdarzeniach
(zostają w dzienniku).

**Odrzucone.** Wysyłka w `record()` (zdarzenia wycofane i z CLI); trigger `NOTIFY` w bazie (drugi mechanizm obok harmonogramu);
tabela wysłanych alertów (zmiana schematu dla jednego możliwego duplikatu).

**Weryfikacja.** VE43.

**OWASP.** A09 (CWE-778), A10.

---

## D42 - Moderacja aukcji: co można zablokować i co się dzieje z płatnością -> PRZYJĘTE (2026-12-25, przegląd E7)

**Decyzja.**
1. Zablokować można każdą aukcję widoczną publicznie: `ACTIVE`, `AWAITING_PAYMENT`, `PAID`, `UNPAID`, `ENDED_NO_BIDS`. Zakończona aukcja
   nadal ma publiczną stronę, więc bez tego treści z niej nie dałoby się usunąć. `DRAFT` i `CANCELLED` nie są publiczne → 409
   `AUCTION_NOT_BLOCKABLE`. Blokada opłaconej aukcji nie zmienia płatności `PAID`.
2. Odblokowanie przywraca tylko `ACTIVE` i tylko przed `ends_at` (409 `UNBLOCK_AFTER_END`); `ends_at` się nie przesuwa. Konto
   sprzedawcy musi być `ACTIVE` (409 `SELLER_NOT_ACTIVE`), inaczej aukcja oszusta wróciłaby do katalogu.
3. Blokada nie czeka na Stripe, jak blokada konta (D29 p.2): status w transakcji, wygaszenie płatności po commicie i ponownie w
   harmonogramie. `PaymentExpiryService` przyjmuje też płatność `PENDING` aukcji `BLOCKED`; aukcja zostaje `BLOCKED`.
4. Zmiana D12 p.8: `completed` dla płatności `PENDING` aukcji `BLOCKED` zapisuje `PAID_AFTER_EXPIRY` **i** przenosi płatność w `EXPIRED`.
   Bez tego płatność zostałaby `PENDING` na zawsze: sesji `complete` nie da się wygasić, a harmonogram próbowałby co 5 min.
5. Zmiana D29 p.2: blokada konta sprzedawcy obejmuje też jego aukcje `AWAITING_PAYMENT`. Kupujący nie powinien płacić
   sprzedawcy, którego właśnie zablokowaliśmy za oszustwo.
6. Każda blokada zamyka wszystkie otwarte zgłoszenia aukcji jako `ACTION_TAKEN` w tej samej transakcji.
7. Powód blokady widzi właściciel aukcji (strona aukcji, e-mail `auction-blocked`); zwycięzca dostaje e-mail bez powodu. Przy
   rozpatrzeniu zgłoszenia przez blokadę powodem jest `note`. Autor zgłoszenia nigdy nie jest ujawniany sprzedawcy.
8. Kolejność blokad wierszy: użytkownik → aukcja → zgłoszenia → płatność → sesje. Zgłoszenie bierze aukcję `FOR SHARE`, więc nie powstanie
   na aukcji właśnie blokowanej. Decyzja o zgłoszeniu: blokada wiersza i warunek `OPEN`, druga → 409 `REPORT_NOT_OPEN`.
9. Zgłoszenie: `BUYER` i `BREEDER`, nie własna aukcja, jedno otwarte na parę, 10 na dobę na użytkownika (D38). Przy `OTHER` opis jest wymagany.

**Odrzucone.** Blokada tylko `ACTIVE` i `AWAITING_PAYMENT` (publiczne treści bez moderacji); przywracanie `AWAITING_PAYMENT` (termin i
sesje już wygasły); automatyczna blokada po N zgłoszeniach (zmowa konkurencji zdejmowałaby cudze aukcje); osobne pole na notatkę
wewnętrzną (kolejna treść, która może wyciec do sprzedawcy przez pomyłkę).

**Weryfikacja.** VE38-VE42, VE44.

**OWASP.** A01, A06, A09.

---

## D43 - CI na GitHub Actions: co blokuje scalenie i jak traktujemy znane podatności narzędzi -> PRZYJĘTE (2026-12-26, etap E0b)

**Problem.** D21 p.5 wymaga `pnpm audit --audit-level=high`. Cztery ostrzeżenia `high` są znane i dotyczą tylko CLI Prismy (SD31), więc
kontrola albo zawsze świeci na czerwono (i nikt jej nie czyta), albo ktoś ją wyłącza w całości. Drugi problem: samo CI jest celem
ataku na łańcuch dostaw. Podmieniony tag akcji albo narzędzia wykonuje kod z dostępem do repozytorium.

**Decyzja.**
1. **Audyt w dwóch krokach.** `pnpm audit --prod --ignore-workspace`: zależności produkcyjne, każdy poziom blokuje, a
   `--ignore-workspace` pomija listę wyjątków, więc wyjątek dla narzędzia nigdy nie zasłoni podatności w produkcji. Potem
   `pnpm audit --audit-level=high`: całość, `high` i `critical` blokują poza listą `audit.ignore` w `pnpm-workspace.yaml`. Na liście są
   wyłącznie identyfikatory GHSA (nigdy pakiet ani poziom), każdy z oceną w `10` §4 i terminem w SD31. Log podaje liczbę pominiętych.
   `moderate` w narzędziach wypisujemy, ale nie blokują (D21 p.5).
2. `pnpm audit signatures`: podpisy rejestru npm dla wszystkich pakietów z lockfile'a. SBOM CycloneDX z `pnpm sbom`, bez nowego narzędzia.
3. **Uprawnienia.** `permissions: contents: read` dla całego workflow, `persist-credentials: false`, zdarzenia `pull_request` i `push` na `main`.
   Żadnych sekretów repozytorium i nigdy `pull_request_target`: PR z forka wykonuje cudzy kod, więc nie może dostać nic wartościowego.
4. **Tylko akcje z organizacji `actions`**, przypięte po pełnym SHA (tabela w `10` §2.5). gitleaks to obraz po digest, uruchamiany bez sieci i z
   repozytorium tylko do odczytu. Bez pamięci podręcznej zależności: zatruty cache przenosi się między przebiegami.
5. `packageManager` ma skrót sha512, więc corepack odrzuca podmienioną paczkę `pnpm`, a nie tylko inną wersję. Skrót obejmuje tylko tę paczkę:
   od pnpm 12 to program startowy, który osobno pobiera binarkę (`@pnpm/exe.*`) i sam sprawdza jej sumę i podpis rejestru npm.
6. **E2e na bazie z `docker-compose.yml`**, nie na `services:` w workflow: ten sam digest, skrypt ról i utwardzenie, bez drugiej kopii digestu.
   Hasła losuje `pnpm env:init` na maszynie CI. Dwa shardy to dwie osobne maszyny, każda ze swoim Postgresem.
   Healthcheck Postgresa pyta po TCP (`-h 127.0.0.1`): w czasie inicjalizacji obraz uruchamia tymczasowy serwer tylko na gnieździe, więc
   dotychczasowa kontrola zgłaszała gotowość, zanim baza przyjmowała połączenia.
   E2e nie wychodzi do sieci: `backend/test/block-fetch.ts` zastępuje `fetch` odrzuceniem, a testy podstawiają własne odpowiedzi. Wcześniej
   testy bez atrapy poczty pytały DNS o `mailpit`; w kontenerze trwało to ponad 2 s na e-mail i 11 testów padało na limicie 5 s.
7. **VX05 i VX06**: `scripts/check-frontend.mjs` jako część `pnpm lint` odrzuca to, czego ESLint nie widzi: pliki `route.*`, `pages/`,
   `middleware.*`, `instrumentation.*`, generowane trasy metadanych, ciasteczka w `proxy.ts`, dynamiczny import `next/headers` i pliki
   JavaScript, których reguły ESLint nie obejmują. ESLint odrzuca surowy HTML nie tylko jako atrybut JSX: także `dangerouslySetInnerHTML` jako
   pole obiektu (spread, `createElement`), przypisanie do `innerHTML`/`outerHTML` i `insertAdjacentHTML`. ESLint dostaje `noInlineConfig`: bez tego `/* eslint-disable */` wyłączał wszystkie reguły bezpieczeństwa razem z zakazem komentarzy.
8. **gitleaks działa dwa razy:** `git` na wszystkich zwykłych commitach i `dir` na bieżących plikach. Tryb `git` nie widzi zmian zrobionych dopiero w
   commicie scalającym (np. klucz wklejony przy rozwiązywaniu konfliktu), a `dir` je widzi, dopóki są w plikach.
   `--ignore-gitleaks-allow` wyłącza dopisek `gitleaks:allow`, więc wyjątki są tylko w `.gitleaksignore`. Jest tam jeden fałszywy alarm (sam
   nagłówek JWT w przykładach z `06`), po dokładnym odcisku (plik + reguła + wiersz, w historii także commit), a nie jako wyjątek dla pliku lub reguły.
   Gdy wiersz w `06` się przesunie, skan `dir` zgłosi go ponownie: wtedy poprawiamy numer.
9. Dependabot: npm, Actions, Dockerfile i compose, raz w tygodniu, `cooldown` 3 dni jak `minimumReleaseAge`. Wersje główne obrazów `node` i `postgres`
   pominięte: Node jest przypięty w `engines`, a zmiana wersji Postgresa wymaga migracji danych.

**Ograniczenia.** SBOM i audyt obejmują npm, nie pakiety systemowe w obrazach (Trivy i OSV w E8, V45). Dependabot nie widzi digestu gitleaksa w
poleceniu `docker run`: aktualizacja ręczna. Workflow nie wymusza sam siebie: blokadę scalenia daje dopiero ochrona gałęzi `main`
z wymaganymi kontrolami, ustawiana przez właściciela repozytorium. Poprawki bezpieczeństwa Dependabota omijają `cooldown`, ale nie
`minimumReleaseAge`: świeża wersja nadal wymaga procedury wyjątku z D21.
Sekret dodany w jednym commicie scalającym i usunięty przed uruchomieniem CI nie zostanie wykryty przez żaden z dwóch skanów.
Reguły frontu to analiza składni: nie wykryją strony `async` wołającej `fetch` na serwerze ani nazwy właściwości złożonej w trakcie działania.
Skutek ogranicza brak sekretów we froncie i sieć `web` bez wyjścia (D2, D25) oraz CSP (D18).

**Ryzyko resztkowe.** PR może zmienić sam `ci.yml`, `.gitleaksignore`, `audit.ignore` albo skrypty kontroli i w ten sposób zazielenić własne
kontrole; wymagane kontrole tego nie zatrzymają. Chroni przed tym tylko przegląd: zmiana w tych plikach wymaga osobnego uzasadnienia w PR.
`CODEOWNERS` nie dodajemy, bo scala jedno konto, więc wymóg zgody właściciela nie dałby drugiej pary oczu.

**Odrzucone.** `--audit-level=critical` albo `continue-on-error` (ukrywa też nowe podatności); sam `--prod` (narzędzia budują obraz, więc nowa
podatność w nich też ma zatrzymać scalenie); `pnpm/action-setup`, `gitleaks-action`, generatory SBOM (kolejne akcje firm trzecich, a
wystarcza corepack, obraz i pnpm); nadpisanie wersji `mysql2` i `effect` przez `overrides` (inne wersje niż te, z którymi wydano Prismę).

**Weryfikacja.** V45, VX05, VX06.

**OWASP.** A03 (CWE-1395, CWE-1104), A08 (CWE-494, CWE-829), A02 (CWE-798 przez skan sekretów).

---

## D44 - Produkcja jako nadpisanie compose: jedna domena, TLS i HSTS w Caddy, tylko porty 80/443 -> PRZYJĘTE (2026-12-26, E8)

**Problem.** `docker-compose.yml` jest lokalny: HTTP na `127.0.0.1`, Mailpit bez uwierzytelnienia, certyfikaty w tmpfs, tryb i origin
z `.env`. Produkcja ma używać tych samych obrazów, sieci i ról, ale żadna z lokalnych wartości nie może do niej przejść.

**Decyzja.**
1. `docker-compose.prod.yml` jest nadpisaniem `docker-compose.yml`, nie kopią: utwardzenie, sieci, role bazy i kolejność startu (D25) mają
   jedno źródło. `mailpit`, `stripe` i sieć `mail` są usunięte (`!reset`), więc nie włączy ich nawet `--profile stripe`.
   Wymaga Compose ≥ 2.24.4 (`!override`).
2. `NODE_ENV=production` i `MAIL_TRANSPORT=resend` są wpisane na stałe. `.env` skopiowany z komputera deweloperskiego nie włączy
   Swaggera, `seed-dev` ani Mailpit (D13, D20, D22). `SEED_DEMO_PASSWORD` nie trafia do kontenera.
3. **Jedna zmienna na domenę:** `APP_DOMAIN` daje i adres witryny Caddy, i `APP_ORIGIN=https://<domena>`. `http://…` albo ścieżka w
   `APP_DOMAIN` daje zły `APP_ORIGIN`, backend odmawia startu (D19), a Caddy czeka na zdrowy backend. W produkcji przechodzi tylko
   `https://` i jedna nazwa domeny z kropką: lista po przecinku, `*`, adres IP i kropka na końcu dawałyby linki w e-mailach pod zły adres.
   **Port też jest odrzucany:** przy `<domena>:80` Caddy podawał stronę po HTTP, bez TLS i HSTS (zmierzone, `11` §10). Zalogować się nie dało (`Origin` z
   `http://` → 403, ciasteczka `Secure`), ale formularz wysyłał hasło otwartym tekstem. Chroni to pierwszy start: gdy backend już działa, a
   ktoś odtworzy sam kontener Caddy z innym adresem, backend tego nie zobaczy, więc smoke test z `11` §7.1 sprawdza przekierowanie i HSTS.
4. Każda zmienna wymagana w produkcji ma `${ZMIENNA:?}`: brak zatrzymuje `docker compose` przed zmianą czegokolwiek. Drugą
   warstwą jest `parseConfig` (D19), który sprawdza też format.
5. **Jeden `Caddyfile`** dla obu środowisk. Z nazwą domeny Caddy sam pobiera certyfikat (ACME), przekierowuje HTTP → HTTPS (308) i przyjmuje
   tylko TLS 1.2 i 1.3. HSTS `max-age=31536000; includeSubDomains` jest dodawany warunkowo (`protocol https`), bo RFC 6797 §7.2
   zabrania wysyłać go po HTTP; lokalnie nagłówka nie ma. Bez `preload`: wpis na listę przeglądarek trudno cofnąć.
6. Tylko HTTP/1.1 i HTTP/2. HTTP/3 wymagałby otwarcia 443/udp i nic nam nie daje.
7. Publikowane są tylko `0.0.0.0:80` i `0.0.0.0:443`. Jawny IPv4: sieci Dockera są IPv4, więc ruch IPv6 przeszedłby przez proxy
   Dockera i wszyscy klienci IPv6 mieliby adres bramy, czyli wspólny limit per IP (D30). Domena ma tylko rekord A.
8. Caddy nadal działa jako 65534 bez capabilities. Klucze TLS i konto ACME są w wolumenie `caddy_data` (w tmpfs każdy restart prosiłby o nowy
   certyfikat i wyczerpał limity Let's Encrypt). Nowy wolumen należy do roota, więc jednorazowy kontener `caddy-data` bez sieci, tylko z
   `CAP_CHOWN`, zmienia właściciela.
9. Obrazy mają tag `APP_VERSION` (tag gita), żeby wycofanie było uruchomieniem poprzedniego obrazu, a nie budowaniem.
10. Limity `cpus` i `pids_limit` obok `mem_limit`; logi `json-file` 5 × 10 MB na kontener, żeby zalew żądań nie zapełnił dysku bazy.
    Dziennik bezpieczeństwa jest w bazie (D15), więc rotacja go nie skraca.
11. Caddy nie zapisuje logu dostępu: żądania API loguje backend z `requestId` i redakcją (D15 p.4).
12. Retencja z D15 p.6 to `db/maintenance/retention.sql`: jedna transakcja, trigger dziennika wyłączony tylko w niej, uruchamiana z
    crona hosta przez superusera w kontenerze bazy. Rola aplikacji nadal nie może kasować dziennika; `golabex_migrator` jako właściciel
    tabeli może wyłączyć trigger (SD15), dlatego backend nie zna jego hasła (D16).
13. `create-admin` uruchamia się z `AppModule`, a nie z własną listą modułów. Poprzednia lista nie miała `ThrottlerModule`, którego od E5
    wymaga gateway WebSocket, więc polecenie nie startowało i nie dało się założyć pierwszego administratora. Zadania cykliczne nie ruszają w
    poleceniu, bo `SchedulerService.start()` woła tylko `main.ts`. Przed powtórką chroni test, który uruchamia zbudowany program (VX04).
14. **Kopię odtwarza się do nowej bazy**, a nazwy zamienia dopiero po pełnym odczycie pliku i udanym `pg_restore --exit-on-error`. Odtwarzanie na
    żywą bazę najpierw kasuje tabele, więc ucięta kopia zostawiała pustą bazę bez triggera i kluczy obcych (P80). Przed startem backendu
    wszystkie sesje są unieważnione, a blokady kont i aukcji, zmiany haseł i MFA od czasu kopii powtórzone: kopia pamięta stan sprzed nich.
    Blokad aukcji nie można odłożyć do panelu: harmonogram zamyka zaległe aukcje od razu po starcie, więc zablokowane oszustwo mogłoby
    znaleźć zwycięzcę i zostać opłacone. **Polecenia utrzymania dostają z bazy tylko UUID**, nigdy e-mail, tytuł ani powód: poprawny
    adres może zawierać `` ` `` albo `$(…)`, a polecenia wkleja się w powłoce roota (P81).
15. Polecenia utrzymania to bloki `( set -euo pipefail … )` w `11` §7, nie skrypty: przerywają się na pierwszym błędzie, a czytelnik widzi każdy
    krok. Aktualizacja i wycofanie odtwarzają kontener Caddy, bo Compose nie zauważa zmiany treści montowanego `Caddyfile`.
16. **Migracja rusza przed podmianą kontenerów**, na działającej starej wersji. `docker compose up` najpierw usuwa stary backend, a dopiero potem
    czeka na `migrate`, więc nieudana migracja kładła stronę, a wycofanie też się nie udawało: Prisma odmawia pracy (`P3009`), dopóki
    nieudana migracja nie jest oznaczona. Prisma nie cofa też częściowo wykonanego pliku, więc każda nowa migracja ma własne `BEGIN` i
    `COMMIT`. Zmierzone na osobnym stosie (`11` §10).

**Odrzucone.** Osobny `Caddyfile` produkcyjny (dwie kopie tras i limitów ciała, które się rozjadą); `APP_ORIGIN` jako osobna zmienna w
produkcji (rozjazd z domeną albo `http://` po cichu wyłącza HTTPS); Caddy jako root z `NET_BIND_SERVICE` (niepotrzebne: Docker pozwala zwykłym
użytkownikom otwierać niskie porty w kontenerze); własny obraz Caddy tylko dla właściciela katalogu (kolejny obraz do aktualizowania);
Cloudflare przed Caddy w tej konfiguracji (bez `trusted_proxies` wszyscy klienci mieliby adres Cloudflare; warunki w `11` §4);
`pg_restore --clean` na żywej bazie (nie ma powrotu po błędzie w połowie); `docker system prune` po aktualizacji (usuwa obrazy do wycofania).

**Weryfikacja.** VX27, VX04; kroki i wyniki w `11` §10.

**OWASP.** A02 (CWE-1188), A04 (CWE-319, CWE-523), A09.

---

## D45 - Dolny próg czasu odpowiedzi zamiast „prawie stałego" czasu -> PRZYJĘTE (2026-12-26, pomiar E8)

**Problem.** D5 p.3 i D30 p.5 zakładały, że atrapa Argon2id i e-mail po odpowiedzi wystarczą, żeby czas nie zdradzał istnienia
konta. Pomiar (V14, `12` §3.9) pokazał, że nie: `forgot-password` 14,8 ms dla istniejącego i 4,4 ms dla nieistniejącego adresu
(jedna próba rozróżnia je w 99,8% przypadków), rejestracja 31 i 44 ms (91%), nieudane logowanie 33 i 28 ms (69%). Różnicę robi praca
w bazie: transakcja, blokada wiersza, zapis zdarzenia.

**Decyzja.**
1. `register`, `resend-verification` i `forgot-password` odpowiadają nie wcześniej niż 300 ms od startu, także przy błędzie
   (`withResponseFloor`, `common/http/response-floor.ts`).
2. `login` trzyma tak samo tylko **nieudane** odpowiedzi (`withFailureFloor`). Udane logowanie samo mówi, że konto istnieje,
   więc opóźnianie go niczego nie chroni.
3. Atrapa Argon2id zostaje. Bez niej praca dla nieistniejącego konta byłaby dużo krótsza i pod obciążeniem różnica wychodziłaby
   ponad próg.
4. Próg to stała w kodzie, około 7 razy większa niż najwolniejsza mediana z pomiaru. Żądanie czekające kosztuje jeden
   timer, a limity per IP (D30 p.3) działają przed nim.

**Ograniczenie (SD27).** Gdy sama praca trwa dłużej niż próg (kolejka Argon2id przy ataku, wolna baza), różnica znów jest widoczna.

**Odrzucone.** Losowe opóźnienie (uśrednia się po kilkudziesięciu próbach); wykonywanie całej pracy po odpowiedzi (`202` mimo
niedziałającej bazy, a logowania i tak nie da się tak zrobić); sztuczne zapisy do bazy dla nieistniejących kont (zaśmiecają dziennik i
trzeba je utrzymywać zgodne z prawdziwą ścieżką).

**Weryfikacja.** V14.

**OWASP.** A07 (CWE-208, CWE-204).

---

## D46 - Nowa sesja Stripe dopiero po potwierdzeniu, że poprzednia jest zamknięta -> PRZYJĘTE (2026-12-26, niezależny przegląd E8)

**Problem.** Gdy poprzedniej sesji zostawało najwyżej 60 s, checkout oznaczał ją w bazie jako `EXPIRED` i tworzył następną, nie pytając
Stripe. Jeśli kupujący zapłacił poprzednią, a webhook się spóźnił, mógł zapłacić drugi raz. Jeśli nie zapłacił drugi raz,
wygaszanie pytało już tylko o nową sesję i opłacona aukcja kończyła jako `UNPAID`.

**Decyzja.** (uzupełnia D12)
1. Przed utworzeniem następnej sesji `CheckoutService` wygasza poprzednią w Stripe, poza transakcją. `expired` → zapis `EXPIRED` i nowa
   sesja. `complete` → 409 `PAYMENT_PROCESSING`, bez nowej sesji. Brak odpowiedzi → 503 `PAYMENT_PROVIDER_UNAVAILABLE`.
2. Niezmiennik: `EXPIRED` przy próbie z `stripe_session_id` znaczy, że zamknięcie potwierdził Stripe. Dlatego wygaszanie płatności może
   pytać tylko o próby `OPEN`.
3. Próba bez `stripe_session_id` jest zastępowana od razu: jej adresu nikt nie dostał, więc nikt jej nie opłaci. Jeśli równoległe
   żądanie zdąży w tej chwili zapisać jej sesję, zamknięcie nie trafia w żaden wiersz i checkout odpowiada 503 `SERVICE_BUSY` bez nowej
   sesji. Ponowione żądanie zwróci adres z zapisanej próby.

**Odrzucone.** Pytanie Stripe tylko przy wygaszaniu płatności (naprawia `UNPAID`, zostawia podwójną zapłatę); wywołanie Stripe w
transakcji (blokada wiersza na czas żądania do cudzego serwera).

**Weryfikacja.** VE09. **OWASP.** A06 (CWE-367, CWE-841), A10.

---

## D47 - Odzyskiwanie i zakładanie konta bez wycieku i bez blokowania cudzego konta -> PRZYJĘTE (2026-12-26, niezależny przegląd E8)

**Decyzja.** (zmienia D29 p.1, D30 p.1-2; uzupełnia D33)
1. **Logowanie na niepotwierdzone konto daje zwykłe 401 `INVALID_CREDENTIALS`.** Wcześniej 403 `EMAIL_NOT_VERIFIED` po poprawnym haśle
   zdradzało istnienie konta: atakujący rejestrował cudzy adres z własnym hasłem i logował się nim. 403 znaczyło „adres był wolny",
   401 „konto już było". Kod znika z rejestru, zdarzenie `LOGIN_FAILED` ma `reason: pending`. Ekran logowania przy każdym 401 podpowiada
   potwierdzenie adresu.
2. **Nowy link nie unieważnia poprzednich.** Wcześniej cztery prośby o reset dla cudzego adresu unieważniały ostatni dostarczony link, a
   czwarty e-mail zatrzymywał limit 3/h, więc obcy człowiek mógł trwale odciąć właściciela od odzyskania konta. Linki wygasają po
   30 min (reset) i 24 h (weryfikacja); użycie jednego unieważnia wszystkie tego samego rodzaju.
3. **Sesja z hasła powstaje po ponownym sprawdzeniu konta pod blokadą wiersza.** Hash hasła, status `ACTIVE` i brak MFA muszą być takie
   same jak przy weryfikacji. Bez tego logowanie czekające w kolejce Argon2id przeżywało reset hasła. Zapis przeliczonego hasha
   jest warunkowy względem starego.
   Zmiana hasha w trakcie logowania zawsze kończy się 401, także wtedy, gdy zmieniło go równoległe logowanie po zmianie parametrów
   Argon2id. Ponowna próba się powiedzie.
4. Wylogowanie, które się nie powiodło, nie udaje sukcesu: interfejs zostaje zalogowany i pokazuje błąd. Brak sesji oznacza tylko 401
   z odświeżania; 429, 503 i brak sieci to błąd, nie wylogowanie, także przy sprawdzaniu sesji po powrocie do karty. Gdy nie uda się już pierwsze
   sprawdzenie, strona wymagająca konta pokazuje „Try again” zamiast odsyłać do logowania. Po zalogowaniu i po wykryciu innego konta
   w tej samej przeglądarce strona ładuje się od nowa, żeby dane poprzedniego użytkownika nie zostały na ekranie.
5. **Okno limitu e-maili z resetem jest równe życiu linku (30 min).** Przy oknie 60 min trzy obce prośby co godzinę zostawiały właściciela
   przez pół godziny bez ważnego linku i bez możliwości zamówienia nowego. Teraz odmowa wysyłki znaczy, że w skrzynce są trzy linki,
   które jeszcze działają. E-mail, którego dostawca nie przyjął, nie zużywa limitu.
6. Użycie linku zaczyna się od blokady wiersza konta, więc dwa linki użyte naraz czekają na siebie, zamiast się zakleszczyć.

**Ograniczenie (SD43).** Właściciel adresu, który kliknie link weryfikacyjny do konta założonego przez kogoś innego, aktywuje konto z
hasłem tej osoby. Odzyska je resetem hasła, o ile tamta osoba nie włączyła wcześniej MFA; wtedy pomoże tylko operator (`create-admin --reset-mfa` działa dla
każdego konta). Podpowiedź na ekranie logowania („potwierdź adres”) może
do takiego kliknięcia zachęcić.

**Odrzucone.** Hasło na stronie weryfikacji (dodatkowy krok dla każdego użytkownika; do rozważenia razem z SD43).

**Weryfikacja.** V13, V18, VE45, VE46, VX14. **OWASP.** A07 (CWE-204, CWE-640, CWE-367).

---

## D48 - Budżet e-maili z rezerwą i alert zgłoszony dopiero po dostarczeniu -> PRZYJĘTE (2026-12-26, niezależny przegląd E8)

**Problem.** Rejestracje z obcych adresów zużywały wspólny budżet dzienny i do północy UTC uciszały e-maile o zmianie hasła, wyłączeniu MFA
i wygranej aukcji. `SecurityAlertsService` uznawał alert za wysłany także wtedy, gdy `MailService` zapisał `EMAIL_FAILED`.

**Decyzja.** (zmienia D22, uzupełnia D41)
1. Budżet dzieli się na trzy rozłączne pule, z których żadna nie sięga do cudzej:
   - **masowa, 50%**: wszystko, co obcy wywoła bez logowania poza resetem potwierdzonego konta (`verify-email`, `registration-attempt`,
     `account-locked`), `outbid` oraz reset dla konta niepotwierdzonego (takie konta każdy może założyć);
   - **odzyskiwanie, 25%**: `password-reset` dla kont potwierdzonych;
   - **powiadomienia, 25%**: reszta, czyli e-maile o bezpieczeństwie konta i sprzedaży.

   Sam limit na e-maile masowe nie wystarczał. Jeden klient zakładał konta i blokował je złym hasłem, a ostrzeżenia `account-locked` spoza
   limitu zjadały pozostałe pule w 250 minut (symulacja na `MailService`).
2. `MailService.send` zwraca, czy e-mail został przyjęty przez dostawcę. Alert, który nie wyszedł, wraca w następnym przebiegu (30 s),
   dopóki zdarzenie mieści się w oknie 15 min. Nieudana wysyłka nie zużywa ani limitu na skrzynkę, ani puli; inaczej awaria dostawcy
   wyciszałaby alerty na następną godzinę, a resety do północy.

**Ograniczenie (SD44).** Atakujący nadal może wyczerpać pierwszą pulę rejestracjami, więc do północy UTC nowe konta nie dostaną linku.
Zginą wtedy też ostrzeżenia o blokadzie konta, a blokada zostaje w dzienniku. Pulę resetów może wyczerpać tylko prośbami dla istniejących,
potwierdzonych kont (3 na konto na 30 min), a pulę powiadomień tylko z własnych potwierdzonych kont: jedno konto wywoła zmianami hasła i MFA do 12
e-maili na godzinę, więc pulę 125 (budżet 500) zużyje w około 10 godzin, a 11 kont w godzinę. Dzienny limit na adres tylko podniósłby liczbę
potrzebnych kont, a każde z nich zakłada się za darmo.
Wszystko to zobaczy administrator (`EMAIL_SUPPRESSED`). Budżet poniżej 4 zatrzymuje start aplikacji, bo któraś pula miałaby zero.

**Odrzucone.** Reset w pierwszej puli dla wszystkich (rejestracje blokowałyby odzyskanie konta).

**Weryfikacja.** VE43, VE47. **OWASP.** A09, A07; API4:2023.

---

## D49 - Drobne utwardzenia po niezależnym przeglądzie -> PRZYJĘTE (2026-12-26)

1. **Jeden obraz naraz** (przywraca D25): `toWebp` przechodzi przez semafor 1. Dwa obrazy 25 Mpx RGBA 16 bit zajmowały razem 571 MB przy
   limicie kontenera 512 MB. Dwa równoległe uploady (D11) zostają, ale obrabiają obrazy po kolei.
2. **Klucz limitów dla IPv6 to prefiks /64**: jeden abonent dostaje zwykle całe /64, więc pełny adres nie ogranicza nikogo. Dotyczy
   throttlera, WebSocket i agregacji zdarzeń. W dzienniku zostaje pełny adres.
3. **`ACCESS_DENIED` zalogowanego użytkownika jest agregowane** (jeden wiersz na użytkownika, powód i trasę na minutę, potem podsumowanie):
   dziennika nie da się czyścić z aplikacji, więc nie może rosnąć na życzenie użytkownika. Trasa to szablon z kodu, więc liczba wierszy
   ma stałą górną granicę, a przegląd wielu tras administratora zostawia każdą z nich w dzienniku.
4. **`APP_ORIGIN` w produkcji to `https://` i sama nazwa domeny, bez portu** (D44 p.3), inaczej start się zatrzymuje (linki w e-mailach niosą tokeny).
5. **CSP na każdej odpowiedzi strony**, także na żądania z nagłówkiem `purpose: prefetch`. `frontend/proxy.ts` pomija tylko
   `/_next/static/` i dokładnie `/favicon.ico`.
6. **`next` po logowaniu jest parsowany przez `URL`**, a nie porównywany z listą prefiksów: `/..//evil.host/` przechodziło listę i po
   normalizacji wskazywało obcy host.
7. **Zajęta baza to 503, nie 500**: filtr błędów mapuje przekroczenie czasu blokady i puli na `SERVICE_BUSY` dla każdej trasy. Zapisy aukcji
   i zdjęć używają `lockingTransaction` jak oferty i płatności. Przyczyna trafia do logu (`warn` z `requestId`), bo sam kod 503 nie
   mówi operatorowi, czy zawiodła blokada, zakleszczenie czy pula.

**Weryfikacja.** VE48-VE51, V34, P34, VX06. **OWASP.** A01 (CWE-601), A02, A09, A10; API4:2023.

## D50 - Obrazy uruchomieniowe bez menedżerów pakietów -> PRZYJĘTE (2026-12-26, E8)

**Problem.** Obraz bazowy `node:24-alpine` zawiera npm, npx, corepack i yarn. Aplikacja ich nie uruchamia, a Trivy znajduje w pakietach
npm 29 znanych podatności na obraz (`10` §4.3). Są też gotowym narzędziem dla kogoś, kto wykona kod w kontenerze backendu: ten kontener ma
wyjście do internetu, a `/tmp` jest zapisywalne. Obraz `migrate` powstawał z etapu budowania, więc miał dodatkowo pnpm, jego magazyn
i pamięć podręczną oraz kod źródłowy.

**Decyzja.**
1. Ostatnie etapy obu Dockerfile usuwają `/usr/local/lib/node_modules`, `/opt/yarn-*` i polecenia `npm`, `npx`, `corepack`, `yarn`, `yarnpkg`.
   Obraz bazowy i jego digest zostają te same co w etapie budowania.
2. `migrate` ma własny etap z tej samej okrojonej bazy. Kopiuje z etapu budowania tylko `node_modules`, `package.json`, `prisma.config.ts`
   i katalog `prisma`. Polecenie `prisma migrate deploy` nie potrzebuje menedżera pakietów, bo silniki Prismy są już w `node_modules`.
3. Powłoka i busybox zostają: korzystają z nich `HEALTHCHECK` (`wget`), skrypt startowy obrazu Node i skrypt `.bin/prisma`.
4. CI po zbudowaniu każdego obrazu sprawdza, że nie ma w nim tych poleceń i że proces nie działa jako root.

**Ograniczenia.** Usunięcie w późniejszej warstwie nie zmniejsza obrazu: pliki zostają w warstwie bazowej, ale działający kontener ich nie widzi
i nie może ich odzyskać. Atakujący, który wykonuje kod w Node, nadal może pobrać pliki przez `fetch`; decyzja usuwa gotowe narzędzia i podatny
kod, a nie samą możliwość. CLI Prismy w `migrate` zachowuje ostrzeżenia z SD31.

**Odrzucone.** Czysty Alpine ze skopiowanym plikiem `node` (drugi obraz z osobnym digestem i ręczne pilnowanie zgodności `libstdc++` i musl z
wersją Node; oszczędza kilkadziesiąt MB); spłaszczenie przez `FROM scratch` i `COPY / /` (gubi zmienne i skrypt startowy obrazu, a
backend i frontend przestają współdzielić warstwy); obraz distroless (glibc: inne binaria `sharp` i `argon2`, brak `wget` do healthchecku);
usunięcie busyboksa (psuje punkt 3).

**Weryfikacja.** VX28; Trivy przed i po w `10` §4.3.

**OWASP.** A02 (CWE-1188), A03 (CWE-1395, CWE-1104).

---

## D51 - Raport Word generowany w kontenerach z `docs/raport.md` -> PRZYJĘTE (2026-12-26, E9)

**Problem.** Raport końcowy ma być edytowalnym plikiem Word (PDF §9), z fragmentami kodu albo dokładnymi odnośnikami do wierszy na GitHubie.
Ręcznie prowadzony plik `.docx` rozjeżdża się z kodem: wiersze się przesuwają, a wklejony fragment przestaje odpowiadać temu, co działa.
Pliku binarnego nie da się też sensownie przejrzeć w diffie.

**Decyzja.**
1. Treść raportu ma jedno źródło: `docs/raport.md`. `docs/raport.docx` i obrazy w `docs/diagrams/` powstają poleceniem
   `node docs/report/build.mjs`.
2. Narzędzia działają w kontenerach bez sieci (`--network none`): pandoc, mermaid-cli i PlantUML z obrazów przypiętych po digest, LibreOffice
   z obrazu budowanego z `docs/report/Dockerfile`. Aplikacja i `package.json` nie dostają żadnej nowej zależności.
3. Raport wskazuje jeden opisywany commit. Skrypt porównuje każdy fragment kodu z plikiem w tym commicie i sprawdza, czy istnieje każdy
   wskazany plik i wiersz; przy różnicy, a także gdy podpisu „Kod N.” nie da się powiązać z fragmentem, kończy się błędem. Odnośniki do kodu prowadzą do tego commita, więc nie przesuną się po zmianach.
4. Diagramy powstają z tych samych bloków Mermaid i PlantUML, które są w dokumentach `02`, `03`, `05` i `11`.
5. LibreOffice służy do policzenia stron spisu treści i do kontroli wyglądu. Zespół może dalej edytować plik w Wordzie; po takiej edycji
   aktualizuje spis treści, a zmianę merytoryczną wpisuje też do `raport.md`.

**Ograniczenia.** Numery stron liczy LibreOffice, więc w Wordzie mogą różnić się o jedną stronę do czasu aktualizacji spisu. Zmiana wprowadzona
tylko w Wordzie ginie przy następnym generowaniu. Pakiety w obrazie LibreOffice pochodzą z repozytorium Debiana z dnia budowy, bez przypięcia
wersji; obraz nie trafia do aplikacji. Skrypt uruchamiano tylko na Windows z Docker Desktop: na Linuksie użytkownik `nobody` z obrazu LibreOffice
może nie mieć prawa zapisu w katalogu roboczym.

**Odrzucone.** Ręczne pisanie w Wordzie (rozjazd z kodem, brak diffu); pakiet npm `docx` (nowa zależność w lockfile i druga kopia treści w kodzie);
instalacja pandoc i LibreOffice na komputerze każdego członka zespołu (różne wersje, różny wynik).

**Weryfikacja.** Kontrola fragmentów i odnośników w `build.mjs` przy każdym uruchomieniu; przegląd wszystkich stron po wyrenderowaniu do PDF.

**OWASP.** A03 (narzędzia przypięte i odcięte od sieci).

---

## D52 - Nowy, krótszy raport końcowy obok dotychczasowego -> PRZYJĘTE (2026-12-28, decyzja użytkownika)

**Problem.** Dotychczasowy raport (D51) ma 52 strony. Potrzebny jest krótszy tekst napisany od nowa, ułożony według zagrożeń.

**Decyzja.**
1. Nowy raport to `docs/raport-koncowy.md` i `docs/raport-koncowy.docx`: około 20 stron w sumie, bez załączników. Najważniejsze tabele są w tekście, pełne rejestry zostają w `docs/`.
2. `docs/raport.md`, `docs/raport.docx` i generator z D51 zostają bez zmian. D51 dotyczy tylko ich.
3. Odnośniki do kodu wskazują commit `5be0831`. Po zmianie opisywanego kodu trzeba zaktualizować fragmenty i odnośniki.
4. Plik Word zbudowano jednorazowo skryptem spoza repozytorium. Dalsze poprawki trzeba wprowadzać w obu plikach.
5. Przed oddaniem w repozytorium zostaje jeden raport (PDF §9).

**Odrzucone.** Zastąpienie starego raportu od razu (użytkownik chce na razie nowy plik). Pełne tabele w załącznikach A-H: razem 42 strony, za długo.

**Weryfikacja.** Liczba stron z Worda, przegląd stron po eksporcie do PDF, kontrola istnienia plików i zakresów wierszy w commicie `5be0831`.

---
