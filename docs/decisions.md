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
żądania. W produkcji Caddy robi TLS (Let's Encrypt).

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
   `SameSite=Strict`, `Path=/`). Claimy: `sub` (UUID użytkownika), `sid` (id sesji), `mfa` (czy sesja przeszła
   MFA), `iss`, `aud`, `iat`, `exp`. **Bez roli w tokenie.**
2. Weryfikacja: algorytm przypięty (`algorithms: ['HS256']`), sprawdzane `iss` i `aud`, sekret ≥ 256 bitów
   z `.env`, walidowany przy starcie (D19).
3. **Guard przy każdym żądaniu pobiera użytkownika i sesję z bazy** (`status`, `role`, sesja nie unieważniona).
   Rola pochodzi z bazy, nie z tokenu: zmiana roli albo blokada konta działa natychmiast, nie po 15 minutach.
   Koszt: jedno zapytanie po kluczu głównym na żądanie, pomijalny przy tej skali.
4. **Refresh token**: losowe 32 bajty (nie JWT), w ciasteczku `__Secure-gx_refresh` (`HttpOnly`, `Secure`,
   `SameSite=Strict`, `Path=/api/v1/auth`), w bazie wyłącznie jako SHA-256. Ważny 7 dni. **Rotacja przy każdym
   użyciu**; ponowne użycie starego tokenu = kradzież → unieważnienie całej rodziny sesji + zdarzenie `HIGH`.
5. Wylogowanie unieważnia sesję w bazie. Zmiana i reset hasła unieważniają wszystkie sesje użytkownika.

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
   starcie) i nie może zawierać e-maila użytkownika.
3. Weryfikacja przy logowaniu w czasie stałym względem istnienia konta: gdy konta nie ma, i tak liczymy
   Argon2id na stałym, fałszywym hashu (brak wycieku istnienia konta przez czas odpowiedzi).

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
4. 10 kodów zapasowych, pokazywanych raz, w bazie jako SHA-256, jednorazowe.
5. Logowanie z MFA dwuetapowe: po haśle krótkie ciasteczko wyzwania (JWT `aud = mfa`, 5 min), dopiero po kodzie
   pełna sesja. Próby kodu MFA liczą się do limitu jak próby hasła.
6. Wyłączenie MFA wymaga hasła i aktualnego kodu. Administrator nie może wyłączyć MFA.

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
1. Kwoty w groszach (`int`), PLN. Cena wywoławcza 1-1 000 000 zł.
2. Pierwsza oferta ≥ cena wywoławcza. Kolejna ≥ bieżąca cena + krok:
   bieżąca < 100 zł → 5 zł; < 1 000 zł → 10 zł; < 10 000 zł → 50 zł; wyżej → 100 zł.
3. Górny limit pojedynczej oferty: 10 × bieżąca cena i nie więcej niż 1 000 000 zł (ochrona przed pomyłką
   i absurdalnym podbiciem, które blokuje aukcję).
4. **Anti-sniping**: oferta przyjęta, gdy do końca zostało mniej niż 2 min, przesuwa koniec na `teraz + 2 min`.
5. Nie można licytować własnej aukcji, nie można przebić samego siebie, administrator nie licytuje (D13).
6. Wszystkie progi w jednym pliku stałych modułu `bids`.

**Dlaczego.** Logika biznesowa jest przedmiotem A06 Insecure Design: bez progu można podbijać cenę o 1 grosz
tysiącami żądań, bez anti-snipingu wygrywa bot w ostatniej sekundzie.

**OWASP.** A06 (CWE-841), API6:2023.

---

## D9 - Współbieżne oferty: transakcja + blokada wiersza aukcji, czas z bazy -> PRZYJĘTE (2026-12-23)

**Problem.** Dwie oferty w tej samej chwili czytają tę samą bieżącą cenę; bez blokady obie przechodzą walidację
i jedna nadpisuje drugą (race condition, CWE-362).

**Decyzja.** Składanie oferty w jednej transakcji Prismy (`$transaction`, poziom `READ COMMITTED`):
1. `SELECT ... FROM auctions WHERE id = $1 FOR UPDATE` (`$queryRaw` z tagged template),
2. walidacja reguł D8 na zablokowanym wierszu, **czas porównywany z `now()` bazy**, nie z zegarem klienta ani
   procesu,
3. `INSERT` oferty, `UPDATE` aukcji (cena, najwyższa oferta, licznik, ewentualnie nowy koniec),
4. commit; dopiero po commicie broadcast WebSocket i e-mail o przebiciu.
Druga oferta czeka na zwolnienie blokady i waliduje się względem nowej ceny.

**Odrzucone.** Blokada w pamięci procesu (nie działa przy więcej niż jednej instancji); optymistyczna wersja z
ponawianiem (więcej kodu, ten sam efekt przy tej skali); `SERIALIZABLE` (wymaga obsługi ponowień).

**Weryfikacja.** Test e2e: 20 równoległych ofert na prawdziwym Postgresie → spójny stan (cena = najwyższa
przyjęta oferta, każda przyjęta oferta spełnia krok względem poprzedniej).

**OWASP.** A06 (CWE-362), A10.

---

## D10 - WebSocket tylko do odczytu, oferty wyłącznie przez REST -> PRZYJĘTE (2026-12-23)

**Decyzja.** Gateway Socket.IO w backendzie, przestrzeń `/auctions`. Klient może tylko dołączyć do pokoju aukcji
(`join` z UUID walidowanym) i odbierać zdarzenia `bid.placed` / `auction.ended`. Treść zdarzeń to dane publiczne
(kwota, liczba ofert, nowy koniec, pseudonim licytującego „Bidder 3”), więc gateway nie wymaga logowania.
Handshake sprawdza nagłówek `Origin`; limity: rozmiar wiadomości 1 KB, do 10 pokoi na połączenie.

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
   (`limitInputPixels`) chroni przed bombą dekompresyjną.
4. Nazwa obiektu generowana przez serwer (`<auctionId>/<uuid>.webp`); nazwa pliku od klienta nigdzie nie trafia.
5. Bucket prywatny; backend zwraca signed URL ważne 5 min. Zdjęcia aukcji zablokowanej przestają być dostępne.
6. Klucz `service_role` Supabase tylko w backendzie.

**Odrzucone.** Upload bezpośrednio z przeglądarki do Supabase (klient decyduje o pliku, trudno wymusić walidację);
publiczny bucket (zdjęcia zablokowanych aukcji pod stałym adresem); przechowywanie oryginału.

**OWASP.** A06 (CWE-434), A01 (CWE-22: brak ścieżek od klienta), A10 (zasoby przy błędzie), ASVS V5.

---

## D12 - Płatności: Stripe Checkout, podpisany webhook, idempotencja, kwota z serwera -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Zwycięzca wywołuje `POST /api/v1/auctions/:id/checkout`. Backend sprawdza, że to zwycięzca i płatność jest
   `PENDING`, tworzy **Stripe Checkout Session** z kwotą i walutą **z bazy**, `metadata.paymentId`, kluczem
   idempotencji równym id płatności i adresami powrotu z `APP_ORIGIN`. Zwraca URL; frontend przekierowuje tylko,
   jeśli host to `checkout.stripe.com`.
2. Aplikacja nigdy nie widzi danych karty (formularz na stronie Stripe, PCI DSS po stronie Stripe).
3. Strona powrotu „success” niczego nie zmienia: pokazuje „payment processing” i odpytuje status.
4. **Status zmienia wyłącznie webhook** `checkout.session.completed`: surowe ciało żądania +
   `stripe.webhooks.constructEvent` z `STRIPE_WEBHOOK_SECRET` (podpis HMAC + tolerancja czasu 5 min).
   Zły podpis = 400 + zdarzenie `HIGH`.
5. Idempotencja: tabela `stripe_events` z unikalnym `event.id`; zdarzenie przetworzone drugi raz jest pomijane.
6. Kontrola krzyżowa: `amount_total`, `currency` i `metadata.paymentId` muszą zgadzać się z rekordem płatności;
   rozjazd = odrzucenie + zdarzenie `HIGH`.
7. Wersja API Stripe przypięta w kodzie klienta; timeout wywołań 10 s.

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
5. Brak kont domyślnych. Konto admina powstaje z hasłem podanym przy uruchomieniu CLI; dane demonstracyjne
   (`seed:dev`) odmawiają uruchomienia przy `NODE_ENV=production`.

**OWASP.** A01 (CWE-269, CWE-285), A07 (CWE-798 brak domyślnych poświadczeń), API5:2023.

---

## D14 - Deny by default: globalne guardy i jawne `@Public()` -> PRZYJĘTE (2026-12-23)

**Decyzja.** Kolejność globalnych guardów: `ThrottlerGuard` → `OriginGuard` (D4) → `JwtAuthGuard` → `RolesGuard`.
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
2. **Append-only wymuszone w bazie**: rola aplikacji ma tylko `INSERT` i `SELECT` na tej tabeli, a trigger
   odrzuca `UPDATE`/`DELETE` także dla właściciela. Usunięcie śladów wymaga uprawnień superużytkownika bazy.
3. Logowane m.in.: logowanie udane/nieudane, blokada konta, reset hasła, MFA włączone/wyłączone/nieudane,
   reuse refresh tokenu, odmowa dostępu (401/403 na chronionych zasobach), błąd Origin, odrzucona oferta z powodu
   reguł, podejrzana oferta (D8, shill bidding), zły podpis webhooka, rozjazd kwoty płatności, każda akcja admina.
4. Logi aplikacyjne: `nestjs-pino`, JSON, redakcja `cookie`, `authorization`, `stripe-signature`, pól `password`,
   `token`, `code`, `secret`. Wartości od użytkownika w logach są polami JSON, nie sklejanym tekstem (log injection,
   CWE-117).
5. **Alerting**: zdarzenie `HIGH` wysyła e-mail na `SECURITY_ALERT_EMAIL` (najwyżej jeden na typ na 10 min).
   Panel admina pokazuje zdarzenia z filtrem.
6. Retencja: 90 dni (zadanie czyszczące uruchamiane rolą migratora, nie aplikacji).

**OWASP.** A09 (CWE-778, CWE-117, CWE-532, CWE-223), ASVS V16.

---

## D16 - Najmniejsze uprawnienia w bazie: rola migratora i rola aplikacji -> PRZYJĘTE (2026-12-23)

**Decyzja.** Skrypt inicjujący Postgresa tworzy:
- `golabex_migrator`: właściciel schematu, używany wyłącznie przez jednorazowy kontener `migrate`
  (`prisma migrate deploy`),
- `golabex_app`: `SELECT/INSERT/UPDATE/DELETE` na tabelach aplikacji, `INSERT/SELECT` na `security_events`,
  bez DDL, bez `TRUNCATE`, bez dostępu do innych baz.
Backend łączy się jako `golabex_app`. Superużytkownik `postgres` istnieje tylko do inicjalizacji. Postgres jest
w sieci Dockera `internal` bez publikacji portu (lokalnie opcjonalnie na `127.0.0.1` do podglądu).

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
`default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self'; img-src 'self' blob: data:
<host Supabase>; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'`.
API odpowiada z `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (helmet).
Fonty przez `next/font` (pliki serwowane z własnej domeny, bez CDN).

**Odrzucone.** Bogaty edytor/markdown w opisach (wymagałby sanitizacji HTML i nowej zależności); CSP z
`'unsafe-inline'`.

**OWASP.** A05 (CWE-79), A08 (CWE-829/830 brak skryptów z obcych źródeł), A02 (nagłówki).

---

## D19 - Obsługa błędów i konfiguracji: fail closed, requestId, walidacja `.env` przy starcie -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Konfiguracja czytana przez `@nestjs/config` i walidowana schematem przy starcie: brakujący albo za krótki
   sekret, zły URL, zły tryb = proces kończy się błędem z nazwą zmiennej (bez jej wartości).
2. Globalny filtr wyjątków: znane `HttpException` → kod i bezpieczny komunikat; błędy Prismy mapowane
   (`P2002` → 409 bez nazwy ograniczenia); wszystko inne → 500 `Internal server error`. Każda odpowiedź błędu
   ma `requestId`; pełny błąd ze stosem tylko w logu serwera.
3. Format błędu: `{ "error": { "code": "...", "message": "...", "requestId": "...", "fields": [...] } }`.
4. Operacje wieloetapowe (oferta, zamknięcie aukcji, webhook) w transakcji; błąd = rollback całości.
5. Wywołania zewnętrzne z timeoutem; błąd e-maila nie wycofuje oferty (e-mail wysyłany po commicie), błąd
   zapisu zdarzenia bezpieczeństwa jest logowany, a operacja chroniona (np. logowanie) kończy się odmową.
6. `process.on('unhandledRejection')` loguje i kończy proces (Docker go podniesie), zamiast działać
   w nieznanym stanie.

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
   `prisma`, silniki Prismy).
4. Obrazy Dockera przypięte po digest; GitHub Actions przypięte po SHA commita; `permissions: contents: read`.
5. CI: `pnpm audit --audit-level=high`, skan sekretów (gitleaks), SBOM CycloneDX jako artefakt, Dependabot.
6. Każda zależność w `docs/10-komponenty-i-cve.md` z wersją i wynikiem analizy CVE.

**OWASP.** A03 (cała kategoria), A08 (CWE-494, CWE-829).

---

## D22 - E-maile przez Resend, wysyłane po commicie, bez outboxa -> PRZYJĘTE (2026-12-23)

**Decyzja.** Moduł `mail` z jedną funkcją wysyłki (SDK Resend, timeout 10 s, jedno ponowienie). Wywoływany po
zatwierdzeniu transakcji. Błąd wysyłki logowany jako zdarzenie `WARN`, nie wpływa na wynik operacji.
Treść e-maili: szablony tekstowe + prosty HTML budowany z escapowanych wartości; linki budowane wyłącznie
z `APP_ORIGIN` (nigdy z nagłówka `Host`, CWE-640 / host header injection w resecie hasła).
Rejestracja istniejącego e-maila wysyła e-mail „ktoś próbował założyć konto”, odpowiedź API identyczna (D30).

**Ograniczenie.** Bez tabeli outbox e-mail utracony przy awarii Resend nie zostanie wysłany ponownie
(`13-dlug-bezpieczenstwa.md`). W trybie testowym Resend bez zweryfikowanej domeny dostarcza tylko na adres
właściciela konta Resend.

**OWASP.** A10, API10:2023, A07 (CWE-640).

---

## D23 - Konwencje: kod po angielsku, zero komentarzy, dokumentacja po polsku -> PRZYJĘTE (2026-12-23, decyzja użytkownika)

Cały kod po angielsku. Zero komentarzy w kodzie (także nagłówków plików). Uzasadnienia w `docs/`. Diagramy UML
i dokumentacja po polsku. Kod ma być prosty, bez nadmiarowych warstw i martwych fragmentów.

---

## D24 - Diagramy: Mermaid, a diagram przypadków użycia w PlantUML -> PRZYJĘTE (2026-12-23)

Mermaid renderuje się na GitHubie i w podglądzie VS Code, więc architektura, ERD i sekwencje są w Mermaid
w dokumentach. Diagram przypadków użycia UML wymaga notacji UML (aktorzy, granica systemu, `include/extend`),
której Mermaid nie ma, więc jest w PlantUML (`docs/diagrams/*.puml`) i renderowany do PNG do raportu
(`docker run plantuml/plantuml`).

---

## D25 - Utwardzenie kontenerów -> PRZYJĘTE (2026-12-23)

Obrazy wieloetapowe na `node:24-alpine` (po digest), proces jako użytkownik `node` (nie root), `read_only: true`
z `tmpfs` na `/tmp`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, limity pamięci, healthchecki.
Dwie sieci: `edge` (caddy, frontend, backend) i `data` (`internal: true`: backend, postgres, migrate).
Publikowany jest tylko port Caddy na `127.0.0.1`.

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

**Decyzja.** Zadanie `@nestjs/schedule` co 15 s zamyka aukcje z `ends_at <= now()`: w transakcji z blokadą wiersza
ustawia `AWAITING_PAYMENT` + zwycięzcę + rekord płatności (termin 72 h) albo `ENDED_NO_BIDS`. Niezależnie od
opóźnienia harmonogramu oferta po `ends_at` jest odrzucana w transakcji oferty (D9). Nieopłacona w terminie
płatność → `EXPIRED`, aukcja `UNPAID`, zdarzenie `WARN` widoczne dla admina. Zamknięcie jest idempotentne
(warunek na statusie `ACTIVE` w `UPDATE`).

**OWASP.** A06, A10.

---

## D29 - Status konta i sprawdzanie użytkownika przy każdym żądaniu -> PRZYJĘTE (2026-12-23)

Konto ma status `PENDING_VERIFICATION`, `ACTIVE` albo `BLOCKED`. Zablokowanie przez admina unieważnia wszystkie
sesje i działa natychmiast (D3 p. 3). Zablokowany nie zaloguje się (ten sam ogólny komunikat co przy złym haśle).
Niepotwierdzony e-mail: logowanie zwraca ogólny błąd z prośbą o potwierdzenie dopiero po poprawnym haśle.

**OWASP.** A01, A07.

---

## D30 - Odporność na enumerację kont i limity prób -> PRZYJĘTE (2026-12-23)

**Decyzja.**
1. Rejestracja, „zapomniałem hasła”, ponowne wysłanie weryfikacji: zawsze ta sama odpowiedź `202` niezależnie od
   istnienia konta; różnica idzie wyłącznie e-mailem do właściciela adresu.
2. Logowanie: zawsze `Invalid email or password` (zły e-mail, złe hasło, zablokowane konto); czas stały (D5 p. 3).
3. Limity (`@nestjs/throttler`, pamięć procesu, IP brane z `X-Forwarded-For` ustawianego **tylko** przez Caddy,
   `trust proxy` = 1 hop): globalnie 100 żądań/min/IP; `/auth/login`, `/auth/mfa/verify` 5/min/IP;
   rejestracja i reset 3/min/IP; oferty 10/min/użytkownik; upload 20/h/użytkownik; zgłoszenia 10/dzień.
4. Blokada konta po 5 nieudanych próbach w 15 min na 15 min (licznik w bazie, odporny na zmianę IP), e-mail
   do właściciela, zdarzenie `WARN`. Blokada czasowa, nie stała (nie robimy z niej narzędzia DoS na cudze konta).

**OWASP.** A07 (CWE-307, CWE-204), API4:2023, API6:2023.
