# GołąbEx: bezpieczna platforma aukcji gołębi

Raport końcowy z projektu

**Przedmiot:** Bezpieczeństwo aplikacji webowych

**Zespół:** Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik

**Repozytorium:** <https://github.com/JudiJudi6/golabex>

**Opisywana wersja kodu:** [commit `a3bda1b`](https://github.com/JudiJudi6/golabex/tree/a3bda1b9f3ed10c66fa579be40733352a7227831)

**Podstawa analizy:** OWASP Top 10:2025

26 grudnia 2026

<!-- toc -->

## 1. Wstęp

GołąbEx to aplikacja webowa do wystawiania i licytowania gołębi. Zweryfikowany hodowca wystawia ptaka na aukcję, zarejestrowani użytkownicy
składają oferty, a zwycięzca płaci przez Stripe w trybie testowym. Wybraliśmy ten temat, bo aukcja łączy typowe problemy aplikacji webowych
(konta, role, dane osobowe, pliki od użytkowników, płatności) z problemem, którego nie rozwiąże żadna gotowa biblioteka: wynik licytacji musi być
uczciwy także wtedy, gdy uczestnicy próbują oszukiwać i gdy wiele ofert przychodzi w tej samej chwili.

Raport opisuje bezpieczeństwo aplikacji z trzech stron: projektu, implementacji i wdrożenia. Dla każdego zabezpieczenia podajemy zagrożenie, przed
którym chroni, powód wyboru, miejsce w kodzie oraz sposób sprawdzenia.

### 1.1. Najważniejsze wyniki

- Działa pełna ścieżka aukcji: rejestracja, weryfikacja hodowcy, wystawienie ze zdjęciami, licytacja na żywo, zamknięcie, płatność i moderacja.
- Zidentyfikowaliśmy 38 zagrożeń. Przed zabezpieczeniami 22 z nich miały ryzyko wysokie (6-9 w skali do 9). Po zabezpieczeniach żadne nie ma
  ryzyka wysokiego, a najwyższą wartość, 4, mają trzy: licytowanie własnej aukcji z drugiego konta, zalew żądań oraz fałszywy numer obrączki.
- Zabezpieczenia sprawdza 909 testów automatycznych, w tym 464 testy całego API na prawdziwej bazie PostgreSQL. Wszystkie przechodzą, również w
  GitHub Actions.
- Aplikacja nie jest wdrożona publicznie. Scenariusz wdrożenia przećwiczyliśmy lokalnie, z konfiguracją produkcyjną. Przed publicznym
  uruchomieniem trzeba zamknąć sześć pozycji długu bezpieczeństwa o najwyższym priorytecie (rozdział 10).

### 1.2. Jak czytać raport

Każde rozwiązanie ma jeden z trzech statusów:

**Tabela 1.** Statusy używane w raporcie

| Status | Znaczenie |
|------------|------------------------------------------------|
| **Zrealizowane** | działa w opisywanej wersji kodu i zostało sprawdzone; podajemy miejsce w kodzie albo wiersz macierzy weryfikacji |
| **Proponowane** | rozszerzenie, którego nie ma w kodzie |
| **Etap wdrożenia** | rozwiązanie przewidziane dla serwera produkcyjnego; opisane w rozdziale 9, w kodzie jest najwyżej jego konfiguracja |

Odnośniki do kodu prowadzą do konkretnego commita, więc wskazują te same wiersze także po późniejszych zmianach w repozytorium. Identyfikatory w tekście
odsyłają do dokumentów w katalogu [`docs/`](../docs/): `D` to decyzja projektowa ([`decisions.md`](decisions.md)), `T` zagrożenie
([`07-model-zagrozen.md`](07-model-zagrozen.md)), `V`, `VE` i `VX` wiersz macierzy weryfikacji ([`12-weryfikacja.md`](12-weryfikacja.md)), a `SD`
pozycja długu bezpieczeństwa ([`13-dlug-bezpieczenstwa.md`](13-dlug-bezpieczenstwa.md)). Raport da się czytać bez nich.

## 2. Opis aplikacji

### 2.1. Przeznaczenie i cele bezpieczeństwa

Hodowca tworzy aukcję z opisem ptaka, zdjęciami, numerem obrączki, ceną wywoławczą i czasem trwania. Wygrywa najwyższa oferta złożona przed upływem
terminu. Z tego przeznaczenia wynika pięć celów bezpieczeństwa, do których odnosi się reszta raportu.

**Tabela 2.** Cele bezpieczeństwa

| Cel | Co znaczy w praktyce |
|---------------|---------------------------------------------|
| Uczciwy przebieg licytacji | nikt nie zmieni ceny, czasu ani wyniku poza regułami; równoczesne oferty nie giną; hodowca nie podbija własnej ceny |
| Ochrona kont | przejęcie konta jest trudne, a jego skutki ograniczone w czasie |
| Ochrona ofert i danych | użytkownik widzi tylko swoje dane prywatne; dane publiczne nie zdradzają, kto licytuje |
| Wiarygodność płatności | status „opłacone” ustawia wyłącznie podpisane powiadomienie Stripe z poprawną kwotą |
| Rozliczalność | zdarzenia bezpieczeństwa i działania administratora trafiają do dziennika, którego aplikacja nie może zmienić |

### 2.2. Funkcjonalności

Wszystkie funkcje z tabeli 3 są zrealizowane.

**Tabela 3.** Funkcje aplikacji

| Obszar | Zakres |
|------------|------------------------------------------------|
| Konto | rejestracja z potwierdzeniem e-maila, logowanie, reset i zmiana hasła, drugi składnik TOTP z kodami zapasowymi (dla administratora obowiązkowy), wniosek o status hodowcy |
| Katalog | lista aukcji, wyszukiwanie, filtry (rasa, płeć, rok wyklucia, cena), sortowanie, strona aukcji z historią ofert pod pseudonimami |
| Wystawianie | szkic, do 5 zdjęć (JPEG, PNG, WebP, do 5 MB każde), publikacja na czas od 1 godziny do 14 dni, edycja i anulowanie do pierwszej oferty |
| Licytacja | oferty zgodne z krokiem przebicia, przedłużenie o 2 minuty po ofercie w ostatnich 2 minutach, cena na żywo przez WebSocket |
| Płatność | automatyczne zamknięcie aukcji, Stripe Checkout w trybie testowym, 72 godziny na zapłatę |
| Zgłoszenia | zgłoszenie aukcji z powodem; jedno otwarte na użytkownika i aukcję |
| Panel administratora | użytkownicy, wnioski hodowców, aukcje, zgłoszenia, dziennik zdarzeń bezpieczeństwa |
| E-mail | potwierdzenia, reset hasła, przebicie oferty, wygrana, sprzedaż, blokady, alert bezpieczeństwa |

Świadomie poza zakresem zostały: przekazanie i wysyłka ptaka, wypłaty dla hodowców, płatności metodami opóźnionymi (BLIK, przelew), samodzielne usuwanie
konta, czat i wiele walut. Czat i wymiana danych kontaktowych oznaczałyby nowe dane osobowe do ochrony, a wypłaty wymagają weryfikacji tożsamości
sprzedawcy. Brak usuwania konta traktujemy jako dług bezpieczeństwa (rozdział 10).

### 2.3. Użytkownicy i przypadki użycia

Aplikacja ma cztery kategorie użytkowników: gościa, kupującego, hodowcę i administratora. Kupujący może wszystko to, co gość, a hodowca wszystko to, co
kupujący. Administrator jest osobną rolą: moderuje, ale nie licytuje i nie wystawia, więc nie ma interesu w wyniku aukcji. Aktorami systemowymi są Stripe
i harmonogram zamykający aukcje. Przypadki użycia pokazuje rysunek 1.

Do modelu zagrożeń opisaliśmy także przypadki nadużyć, czyli działania, których aplikacja ma nie dopuścić.

**Tabela 4.** Przypadki nadużyć i reakcja aplikacji

| Nadużycie | Reakcja |
|---------------------------|--------------------------------|
| Hodowca licytuje własną aukcję, także z drugiego konta | odmowa dla właściciela; wspólny adres IP sprzedawcy i licytującego daje zdarzenie `SUSPICIOUS_BID` dla administratora |
| Kupujący podmienia identyfikator w żądaniu, żeby zobaczyć cudze dane | warunek właściciela w zapytaniu do bazy, odpowiedź 404 |
| Kupujący dopisuje `"role": "ADMIN"` do zmiany profilu | nieznane pole odrzuca całe żądanie (400) |
| Bot składa setki ofert o grosz wyższych | krok przebicia, limit 10 ofert na minutę, zakaz przebijania samego siebie |
| Atakujący wysyła sfałszowane powiadomienie „zapłacono” | kontrola podpisu Stripe i kwoty |
| Atakujący wgrywa HTML albo SVG jako zdjęcie | kontrola pierwszych bajtów i przekodowanie do WebP |
| Automat sprawdza wyciekłe hasła | limit na adres IP, blokada konta, drugi składnik, jednakowy komunikat |
| Obca strona wysyła ofertę w imieniu zalogowanej ofiary | ciasteczka `SameSite=Strict`, kontrola nagłówka `Origin`, tylko JSON |
| Snajper składa ofertę w ostatniej sekundzie | przedłużenie aukcji |
| Przejęty administrator tworzy kolejnego | żaden endpoint nie nadaje roli administratora |

![Rysunek 1. Diagram przypadków użycia UML](diagrams/przypadki-uzycia.png){width=16.5cm}

## 3. Architektura

### 3.1. Komponenty i granice zaufania

Frontend i backend są osobnymi aplikacjami. Frontend (Next.js) pokazuje strony i nie ma ani sekretów, ani dostępu do bazy. Wszystkie decyzje: kto jest
zalogowany, co wolno, ile wynosi cena i kiedy kończy się aukcja, podejmuje backend (NestJS). Do sieci publicznej wystawiony jest tylko serwer Caddy, który
pod jedną domeną udostępnia frontend, REST API i WebSocket.

![Rysunek 2. Architektura systemu z przepływem danych i granicami zaufania. Czerwone przerywane linie to strefy zaufania, zewnętrzna ramka to host Dockera](diagrams/architektura.png){width=17cm}

Granica zaufania to miejsce, w którym dane przechodzą między częściami systemu o różnym poziomie zaufania. Wszystko, co przychodzi z przeglądarki,
traktujemy jak dane od atakującego, także wtedy, gdy wysłał je nasz własny frontend.

**Tabela 5.** Granice zaufania i kontrole na każdej z nich

| ID | Granica | Kontrole na granicy |
|---|------------|------------------------|
| TB1 | Internet → Caddy | TLS (prod), limit rozmiaru ciała, nagłówki bezpieczeństwa, jedyny publiczny port |
| TB2 | Caddy → Backend | throttling, OriginGuard (CSRF), JwtAuthGuard + sesja z bazy, RolesGuard, ValidationPipe, sprawdzanie właściciela w serwisie |
| TB3 | Backend → PostgreSQL | Prisma (parametry), rola `golabex_app` bez DDL, sieć `internal`, dziennik append-only |
| TB4 | Backend → Stripe/Resend/Supabase | stałe hosty z konfiguracji (brak SSRF), TLS, timeouty, klucze tylko w backendzie, walidacja odpowiedzi |
| TB5 | Stripe → webhook | podpis HMAC (`Stripe-Signature`), tolerancja czasu, idempotencja po `event.id`, kontrola krzyżowa kwoty |
| TB6 | Użytkownik → Administrator (logiczna) | rola z bazy, obowiązkowe MFA w sesji, brak nadawania roli ADMIN przez API, każda akcja w dzienniku |
| TB7 | Przeglądarka → Supabase (zdjęcia) | signed URL ważny 5 min, generowany tylko dla aukcji widocznych dla żądającego |

Dwie cechy tej architektury upraszczają obronę. Po pierwsze, jedna domena dla frontendu i API oznacza, że aplikacja w ogóle nie włącza CORS, a ciasteczka
sesji mogą mieć `SameSite=Strict`. Po drugie, WebSocket tylko wysyła dane do przeglądarki. Oferty przechodzą wyłącznie przez REST, więc walidacja, kontrola
dostępu, limity i zapis są w jednym miejscu.

### 3.2. Technologie i powody wyboru

**Tabela 6.** Główne technologie

| Warstwa | Technologia | Dlaczego |
|-----------|----------------|--------------------------------|
| Frontend | Next.js, React, TypeScript, Tailwind CSS | React domyślnie zamienia znaki specjalne w treściach użytkowników, a serwer Next.js generuje jednorazowy nonce dla polityki CSP |
| Backend | NestJS, TypeScript, REST API | globalne guardy, walidacja i filtr błędów działają dla każdej trasy bez pamiętania o nich w kontrolerze |
| Baza | PostgreSQL, Prisma | transakcje z blokadą wiersza, ograniczenia `CHECK` i `UNIQUE`, osobne role; Prisma wysyła wartości jako parametry |
| Na żywo | Socket.IO | pokoje na aukcję i automatyczne wznawianie połączenia |
| Uwierzytelnianie | JWT, Argon2id, TOTP | JWT wymaga treść zadania; każdy token wskazuje sesję w bazie, więc da się go natychmiast unieważnić |
| Brzeg | Caddy | automatyczne certyfikaty TLS i krótka konfiguracja, którą każdy z nas umie wyjaśnić |
| Usługi zewnętrzne | Stripe, Resend, Supabase Storage | dane kart nie przechodzą przez aplikację; zdjęcia leżą poza serwerem, w prywatnym zasobniku |
| Uruchomienie | Docker Compose | te same kontenery lokalnie, w testach i w scenariuszu produkcyjnym |

Odrzuciliśmy między innymi Express bez frameworka (więcej ręcznie pisanego kodu bezpieczeństwa), osobne domeny dla frontendu i API (CORS i słabsze
ciasteczka) oraz przechowywanie tokenów w `localStorage` (odczyta je każdy skrypt wstrzyknięty na stronę). Pełna lista decyzji z odrzuconymi opcjami jest w
[`decisions.md`](decisions.md).

### 3.3. Przepływy danych

Poniższe cztery przepływy przekraczają najwięcej granic zaufania.

![Rysunek 3. Logowanie z drugim składnikiem](diagrams/logowanie-mfa.png){width=15.5cm}

Po poprawnym haśle konto z włączonym MFA nie dostaje sesji, tylko ważne 5 minut wyzwanie w osobnym ciasteczku. Sesja powstaje dopiero po poprawnym kodzie.

![Rysunek 4. Złożenie oferty](diagrams/oferta.png){width=15cm}

Backend blokuje wiersz aukcji, dopiero potem odczytuje czas i cenę, a powiadomienie WebSocket wysyła po zatwierdzeniu transakcji.

![Rysunek 5. Płatność za wygraną aukcję](diagrams/platnosc.png){width=15.5cm}

Powrót kupującego ze strony Stripe niczego nie zmienia w bazie. Status zmienia tylko webhook, czyli żądanie, które Stripe wysyła bezpośrednio do backendu.

![Rysunek 6. Dodanie zdjęcia](diagrams/upload.png){width=16.5cm}

Oryginalny plik nigdy nie trafia do zasobnika. Zapisujemy wyłącznie obraz utworzony od nowa przez serwer.

## 4. Projekt bezpieczeństwa

### 4.1. Wymagania bezpieczeństwa

Wymagania ustaliliśmy przed kodem. Punktem odniesienia był standard OWASP ASVS 5.0.0 na poziomie 2, czyli zalecanym dla aplikacji przetwarzających dane
osobowe i płatności. Nie przeprowadziliśmy pełnego audytu zgodności z ASVS; standard służył do doboru wymagań. Rozdziały V10 (OAuth) i V17 (WebRTC) nas nie
dotyczą, bo aplikacja nie używa tych technologii.

**Tabela 7.** Wymagania bezpieczeństwa i element systemu, który je realizuje

| Wymaganie | Realizacja | ASVS |
|---------------------|---------------------------------------|------|
| Dostęp jest domyślnie zabroniony; wyjątki są jawne | globalne guardy w backendzie, dekoratory `@Public()` i `@Roles()` | V8 |
| Użytkownik widzi i zmienia tylko swoje zasoby | warunek właściciela w zapytaniu do bazy, odpowiedź 404 | V8 |
| Sesję można natychmiast unieważnić | sesja w bazie sprawdzana przy każdym żądaniu, krótki JWT, rotowany refresh token | V7, V9 |
| Hasła i sekrety nie dają się odczytać po wycieku bazy | Argon2id, skróty tokenów, AES-256-GCM dla sekretu TOTP | V6, V11 |
| Administrator zawsze używa drugiego składnika | reguła w `RolesGuard`, brak możliwości wyłączenia przez API | V6 |
| Cenę, czas i uprawnienia ustala serwer | DTO bez tych pól, czas z bazy, blokada wiersza | V2 |
| Wejście jest sprawdzane, a treść użytkownika nigdy nie jest kodem | globalna walidacja, parametry SQL, escaping w React, CSP | V1, V2, V3 |
| Plik od użytkownika nie trafia do innych bez przetworzenia | kontrola bajtów, przekodowanie, prywatny zasobnik | V5 |
| Zewnętrznemu powiadomieniu ufamy dopiero po weryfikacji | podpis Stripe, idempotencja, porównanie kwoty | V4 |
| Ruch jest szyfrowany | TLS i HSTS w Caddy (etap wdrożenia) | V12 |
| Błędna konfiguracja zatrzymuje start | walidacja zmiennych przed uruchomieniem serwera | V13 |
| Zdarzenia bezpieczeństwa są zapisywane, a dziennik niezmienny | tabela tylko do dopisywania, alerty e-mail | V16 |
| Błąd nie ujawnia szczegółów i nie zostawia połowy operacji | globalny filtr wyjątków, transakcje | V16 |
| Zależności są przypięte i sprawdzane | plik blokady, skróty obrazów, audyt w CI | V15 |

### 4.2. Model kontroli dostępu

Rola wynika wyłącznie z bazy danych. Token zawiera identyfikator użytkownika i sesji, a rolę oraz status konta backend czyta przy każdym żądaniu, więc
zablokowanie konta albo zmiana roli działa od następnego żądania. Rola to jednak za mało: prawo do edycji aukcji ma hodowca, ale tylko swojej i tylko do
pierwszej oferty. Ostatnia kolumna tabeli pokazuje takie warunki dodatkowe.

**Tabela 8.** Role i uprawnienia. ✔ dozwolone, ✘ zabronione i objęte testem odmowy, „-” nie dotyczy

| Uprawnienie | Gość | BUYER | BREEDER | ADMIN | Dodatkowy warunek (ABAC) |
|------------------------------------------------------------------------------|------------------------|------------------------------|---------------------------------|---------------------------|------------------------------------------------------------------------------------------------------------|
| `auction:browse` przeglądanie katalogu i aukcji | ✔ | ✔ | ✔ | ✔ | `canViewAuction`: `DRAFT` widzi tylko właściciel (admin w `/admin/auctions`); `BLOCKED`/`CANCELLED` właściciel i admin; reszta publicznie |
| `auth:register`, `auth:login`, `auth:reset` | ✔ | - | - | - | - |
| `account:manage` profil, hasło, MFA | - | ✔ | ✔ | ✔ | tylko własne konto; zmiany MFA wymagają `currentPassword`; admin nie wyłącza MFA |
| `bid:create` złożenie oferty | - | ✔ | ✔ | ✘ | aukcja `ACTIVE`, `clock_timestamp() < ends_at` po blokadzie, `seller != user`, użytkownik nie jest liderem |
| `bid:read-own` historia własnych ofert | - | ✔ | ✔ | - | `bidder_id = user` |
| `payment:checkout` opłacenie wygranej | - | ✔ | ✔ | ✘ | `winner_id = user`, płatność `PENDING`, ≥ 35 min przed terminem (albo otwarta sesja) |
| `report:create` zgłoszenie aukcji | - | ✔ | ✔ | ✘ | `seller != user`, brak otwartego zgłoszenia tego użytkownika |
| `breeder-application:create` | - | ✔ | - | ✘ | brak otwartego wniosku |
| `auction:create` (szkic) | - | ✘ | ✔ | ✘ | - |
| `auction:publish` | - | ✘ | ✔ | ✘ | `seller = user`, status `DRAFT` |
| `auction:update` tytuł, opis, zdjęcia | - | ✘ | ✔ | ✘ | `seller = user`, status `DRAFT` albo `ACTIVE` z `bid_count = 0` |
| `auction:cancel` | - | ✘ | ✔ | ✘ | `seller = user`, status `DRAFT` albo `ACTIVE` z `bid_count = 0` |
| `auction:read-own` lista własnych aukcji | - | ✘ | ✔ | - | `seller_id = user` |
| `admin:users` lista, blokowanie | - | ✘ | ✘ | ✔ | sesja z MFA; nie na sobie; nie na innym adminie |
| `admin:breeders` decyzja o wniosku | - | ✘ | ✘ | ✔ | sesja z MFA |
| `admin:auctions` blokowanie, historia zmian | - | ✘ | ✘ | ✔ | sesja z MFA; uzasadnienie wymagane |
| `admin:reports` rozpatrywanie zgłoszeń | - | ✘ | ✘ | ✔ | sesja z MFA |
| `admin:security-events` odczyt dziennika | - | ✘ | ✘ | ✔ | sesja z MFA; tylko odczyt |
| nadanie roli `ADMIN` | ✘ | ✘ | ✘ | ✘ | tylko CLI na serwerze |

Trzy zasady uzupełniają tabelę. Cudzy zasób daje odpowiedź 404, a nie 403, żeby nie potwierdzać, że istnieje. Żaden endpoint operujący na własnych danych nie
przyjmuje identyfikatora użytkownika od klienta. Roli administratora nie nadaje żaden endpoint; konto administratora powstaje tylko poleceniem uruchamianym na
serwerze.

### 4.3. Baza danych i dane wrażliwe

Schemat ma 16 tabel. Diagram podzieliliśmy na dwie części, żeby był czytelny: rysunek 8 pokazuje konta, a rysunek 9 aukcje. Na drugim pominęliśmy
tabelę `users`, do której prowadzą klucze `owner_id`, `seller_id`, `highest_bidder_id`, `winner_id`, `bidder_id`, `buyer_id`, `actor_id`, `reporter_id` i `resolved_by`.
Nie ma też tabeli `stripe_events`, która przechowuje identyfikatory już obsłużonych powiadomień Stripe i nie ma relacji z innymi tabelami. Stany aukcji i przejścia
między nimi pokazuje rysunek 7.

Dane podzieliliśmy na cztery klasy według skutków ujawnienia. Klasa decyduje o tym, jak dane są przechowywane i kto może je zobaczyć.

**Tabela 9.** Klasyfikacja danych

| Klasa | Dane | Ochrona |
|-----------|-------------------|--------------------------------|
| Krytyczne | hasła, sekrety TOTP, tokeny odświeżania i e-mail, kody zapasowe, klucze aplikacji | hasła: Argon2id; tokeny o 256 bitach losowości: skrót SHA-256; kody zapasowe: HMAC-SHA-256 z kluczem; sekret TOTP: AES-256-GCM; klucze tylko w `.env`, poza repozytorium |
| Poufne (dane osobowe) | e-mail, adresy IP, User-Agent, numer członkowski hodowcy, powiązanie użytkownika z ofertami | licytujący występują publicznie jako „Bidder 1”, „Bidder 2”; adres IP widzi tylko administrator; ograniczony czas przechowywania (sesje 30 dni po wygaśnięciu, zdarzenia 90 dni) |
| Wewnętrzne | płatności, zgłoszenia, historia zmian aukcji, dziennik zdarzeń | dostęp dla właściciela albo administratora według tabeli 8 |
| Publiczne | aukcje, dane ptaka, kwoty ofert | ważniejsza jest integralność: zmiany tylko przez reguły licytacji, z historią |

Niektórych danych nie przechowujemy w ogóle: numerów kart (podaje się je na stronie Stripe), oryginałów zdjęć ze współrzędnymi GPS, haseł i tokenów w
jawnej postaci oraz treści wysłanych e-maili.

Część reguł egzekwuje sama baza, więc działają one także przy błędzie w kodzie: unikalny e-mail bez rozróżniania wielkości liter, unikalny numer obrączki o
określonym formacie, jedna trwająca aukcja na gołębia, jedna płatność na aukcję, zakres kwot. Aplikacja łączy się z bazą jako rola `golabex_app`, która nie
może zmieniać schematu ani modyfikować ofert, historii zmian i dziennika. Schemat zmienia osobna rola używana tylko przez kontener z migracjami.

![Rysunek 7. Cykl życia aukcji](diagrams/stany-aukcji.png){width=15.5cm}

![Rysunek 8. Model danych: konta, sesje, wnioski i dziennik zdarzeń](diagrams/model-konta.png){width=17cm}

![Rysunek 9. Model danych: gołębie, aukcje, oferty, płatności i zgłoszenia](diagrams/model-aukcje.png){width=17cm}

### 4.4. REST API

API ma prefiks `/api/v1`, przyjmuje i zwraca JSON. Obowiązują w nim wspólne zasady: uwierzytelnianie w ciasteczkach, kontrola nagłówka `Origin` dla metod
zmieniających stan, identyfikatory UUID, kwoty w groszach, stronicowanie do 50 pozycji. Każdy błąd ma tę samą postać, z zamkniętej listy kodów:

```json
{ "error": { "code": "BID_TOO_LOW", "message": "Bid is below the minimum", "requestId": "5f0c…", "details": { "minNextBid": 13000 } } }
```

Tabela 10 pokazuje endpointy najważniejsze dla bezpieczeństwa. Pełna lista ze strukturą wszystkich żądań i odpowiedzi jest w
[`06-rest-api.md`](06-rest-api.md); test automatyczny pilnuje, żeby zgadzała się z trasami i rolami w kodzie.

**Tabela 10.** Wybrane endpointy REST API (prefiks `/api/v1`)

| Metoda i ścieżka | Kto | Żądanie | Odpowiedź i główne odmowy | Limit |
|---------------------|-----------|------------|------------------|---------|
| POST `/auth/register` | gość | e-mail, nazwa, hasło | 202, zawsze ta sama treść | 3/min/IP |
| POST `/auth/login` | gość | e-mail, hasło | 200 z `mfaRequired` i ciasteczkami; 401 | 5/min/IP, blokada konta |
| POST `/auth/mfa/verify` | wyzwanie MFA | kod | 200 i ciasteczka sesji; 401 | 5/min/IP, blokada konta |
| POST `/auth/refresh` | refresh token | brak | 204 i nowe ciasteczka; 401 | 30/min/IP |
| POST `/auth/reset-password` | token z e-maila | token, nowe hasło | 204, wszystkie sesje unieważnione; 400 | 5/min/IP |
| POST `/account/mfa/enable` | zalogowany | hasło, kod | 200 z 10 kodami zapasowymi; 401, 409 | 5/min/IP |
| GET `/auctions` | każdy | filtry, strona | 200 z listą i liczbą wyników | globalny |
| GET `/auctions/:id` | każdy | brak | 200; 404 dla aukcji niewidocznej | globalny |
| POST `/auctions` | hodowca | dane ptaka, cena, czas | 201, szkic; 409 zajęta obrączka | globalny |
| PATCH `/auctions/:id` | hodowca, właściciel | tytuł, opis | 200; 404 cudza; 409 są oferty | globalny |
| POST `/auctions/:id/photos` | hodowca, właściciel | 1-5 plików | 201; 413, 415, 409 | 20/h/konto |
| POST `/auctions/:id/bids` | kupujący, hodowca | kwota | 201 z nową ceną i czasem; 409 z powodem | 10/min/konto |
| POST `/auctions/:id/checkout` | zwycięzca | brak | 200 z adresem Stripe; 404, 409 | globalny |
| POST `/payments/stripe/webhook` | Stripe (podpis) | zdarzenie | 200; 400 zły podpis | globalny |
| POST `/admin/users/:id/block` | administrator po MFA | powód | 200; 403 dla innego administratora | globalny |
| GET `/admin/security-events` | administrator po MFA | filtry | 200, tylko odczyt | globalny |

### 4.5. Model zagrożeń

Zagrożenia zbieraliśmy metodą STRIDE dla każdego przepływu przez granicę zaufania i uzupełniliśmy o nadużycia wynikające z zasad licytacji. Litery w
tabeli 11 oznaczają: S podszycie się, T modyfikację, R zaprzeczenie, I ujawnienie informacji, D odmowę usługi, E podniesienie uprawnień.

Ryzyko to iloczyn prawdopodobieństwa i skutku, oba w skali 1-3:

- **prawdopodobieństwo:** 1 rzadkie warunki albo duże zasoby, 2 realne dla zmotywowanego atakującego, 3 typowy zautomatyzowany atak;
- **skutek:** 1 drobna niedogodność, 2 dane jednego użytkownika albo zakłócenie jednej aukcji, 3 przejęcie kont, oszustwo finansowe lub masowy wyciek;
- **ryzyko:** 1-2 niskie, 3-4 średnie, 6-9 wysokie.

Kolumna „Ryzyko” pokazuje wartość bez zabezpieczeń i po ich zastosowaniu. Wartość 3 po zabezpieczeniu oznacza zwykle najcięższy skutek przy najniższym
prawdopodobieństwie: ataku nie da się wykluczyć, ale wymaga rzadkich warunków. Wartość dla podsłuchu transmisji (T25) zakłada TLS, który przewidujemy na etapie wdrożenia.

**Tabela 11.** Rejestr zagrożeń z oceną ryzyka przed i po zabezpieczeniach

| ID | Zagrożenie i skutek | Zabezpieczenia | Ryzyko | OWASP |
|----|---------------|---------------------|------|------|
| T01 S | credential stuffing / brute force na logowaniu → przejęcie kont | Argon2id, throttling 5/min/IP, blokada konta 15 min, MFA, ogólny komunikat | 9 → 3 | A07 |
| T02 S | kradzież sesji przez XSS (odczyt tokenu) | tokeny w ciasteczkach `HttpOnly`, CSP z nonce, escaping | 6 → 3 | A07, A05 |
| T03 S | kradzież i ponowne użycie refresh tokenu | rotacja, wykrywanie reuse → unieważnienie rodziny, `Path=/api/v1/auth`, hash w bazie | 6 → 3 | A07 |
| T04 S | sfałszowanie JWT (`alg: none`, słaby sekret, pomylenie algorytmu) | przypięty HS256, sekret ≥256 bit walidowany przy starcie, `iss`/`aud`, sesja z bazy | 6 → 3 | A04, A07 |
| T05 S | sfałszowany webhook „zapłacono” | podpis HMAC Stripe na surowym ciele, tolerancja czasu, idempotencja, kontrola kwoty | 6 → 3 | A08 |
| T06 S | przejęcie konta przez reset hasła (przewidywalny token, host header, brak wygaśnięcia) | 32 B z CSPRNG, SHA-256 w bazie, 30 min, jednorazowy, link z `APP_ORIGIN`, unieważnienie sesji | 6 → 3 | A07 |
| T07 I | enumeracja kont (rejestracja, reset, czas odpowiedzi) | jednakowe odpowiedzi, dolny próg czasu odpowiedzi, e-mail tylko do właściciela adresu | 3 → 1 | A07 |
| T08 T | manipulacja ceną, czasem zakończenia lub zwycięzcą z klienta | wszystko liczone na serwerze, DTO bez tych pól, czas bazy | 9 → 3 | A06, A01 |
| T09 T | wyścig dwóch ofert w tej samej chwili (utracona oferta, cena niższa niż zaakceptowana) | transakcja + `SELECT … FOR UPDATE`, test 20 równoległych ofert | 6 → 3 | A06, A10 |
| T10 T | shill bidding: hodowca podbija własną aukcję z drugiego konta | `bidder ≠ seller`, wykrywanie wspólnego IP/nowych kont → `SUSPICIOUS_BID`, zgłoszenia, moderacja | 6 → 4 | A06 |
| T11 T/E | mass assignment (`role`, `status`, `sellerId` w ciele żądania) | `whitelist` + `forbidNonWhitelisted`, tożsamość z sesji | 6 → 3 | A08, A01 |
| T12 T/I | SQL injection w wyszukiwaniu i filtrach | Prisma z parametrami, zakaz `*Unsafe`, sortowanie z białej listy, rola bazy bez DDL | 6 → 2 | A05 |
| T13 T | stored XSS w opisie aukcji / nazwie | zwykły tekst, escaping Reacta, zakaz `dangerouslySetInnerHTML`, CSP bez `unsafe-inline` | 9 → 2 | A05 |
| T14 T | CSRF: oferta / zmiana hasła w imieniu zalogowanej ofiary | `SameSite=Strict`, OriginGuard, tylko JSON | 6 → 3 | A01 |
| T15 T | złośliwy plik jako zdjęcie (SVG/HTML, poliglota, bomba dekompresyjna, EXIF z GPS) | sygnatura bajtów, przekodowanie `sharp`, limit pikseli i rozmiaru, nazwa z serwera, prywatny bucket | 6 → 2 | A06, A05 |
| T16 T | zmiana kwoty płatności przez klienta | kwota z bazy w Checkout Session, kontrola `amount_total` w webhooku | 6 → 3 | A06, A08 |
| T17 T/R | zatarcie śladów w dzienniku po ataku | trigger append-only, brak `UPDATE/DELETE` dla roli aplikacji | 3 → 2 | A09 |
| T18 T/E | złośliwa lub podatna zależność npm / obraz Dockera | lockfile + frozen, `minimumReleaseAge`, blokada skryptów instalacyjnych, audit, SBOM, obrazy po digest | 6 → 3 | A03, A08 |
| T19 R | zaprzeczenie złożenia oferty / działania admina | oferty niezmienne (czas, IP), każda akcja admina w dzienniku | 4 → 2 | A09 |
| T20 I | IDOR: cudze oferty, płatności, wnioski, aukcje zablokowane | warunek właściciela w zapytaniu, 404, UUID, testy negatywne | 6 → 2 | A01 |
| T21 I | nadmierna ekspozycja danych (e-maile licytujących, hash hasła w odpowiedzi) | jawne mapowanie odpowiedzi, pseudonimy licytujących | 4 → 2 | A01 |
| T22 I | szczegółowe błędy, stack trace, wersje komponentów | globalny filtr wyjątków, `requestId`, brak nagłówka `X-Powered-By` | 4 → 1 | A02, A10 |
| T23 I | wyciek sekretów (repo, logi, bundle frontu) | `.env` poza repo, gitleaks w CI, redakcja logów, frontend bez sekretów | 6 → 3 | A02, A04 |
| T24 I | dostęp do zdjęć zablokowanych aukcji, dane GPS hodowcy w EXIF | prywatny bucket, signed URL 5 min, usunięcie metadanych | 4 → 1 | A01, A04 |
| T25 I | przechwycenie ruchu (HTTP, downgrade) | TLS 1.2+ w Caddy, HSTS, `Secure` na ciasteczkach | 6 → 3 | A04 |
| T26 I | SSRF przez URL podany przez użytkownika | aplikacja nie pobiera adresów od użytkownika; hosty usług stałe z konfiguracji | 3 → 1 | A01 |
| T27 D | zalew żądań (boty, masowe oferty) | throttling globalny i per endpoint, limity ciała, krok przebicia | 6 → 4 | A06, API4 |
| T28 D | żądania wyczerpujące zasoby (duże ciała, ReDoS, obrazy 30 000 px) | limit 100 KB JSON, limity Multera, `limitInputPixels`, walidacja długości przed regexem | 4 → 2 | A10 |
| T29 D | niedostępność Stripe/Resend/Supabase | timeouty, stan w bazie niezależny od usług, e-mail po commicie, ponowienie checkout | 4 → 2 | A10, API10 |
| T30 D | wyczerpanie połączeń WebSocket | sprawdzenie Origin, limit pokoi i rozmiaru wiadomości, tylko odczyt | 4 → 2 | A06 |
| T31 D | celowe blokowanie cudzych kont nieudanymi logowaniami | blokada czasowa 15 min, nie stała; e-mail do właściciela; throttling IP | 4 → 2 | A07 |
| T32 E | dostęp do funkcji administratora bez roli (function-level) | deny-by-default, `RolesGuard`, rola z bazy, test każdej trasy admina bez roli | 6 → 3 | A01 |
| T33 E | przejęcie konta administratora | obowiązkowe MFA, alert e-mail na zdarzenia `HIGH`, brak tworzenia adminów przez API | 6 → 3 | A07 |
| T34 E | eskalacja z kontenera na host | użytkownik nie-root, `cap_drop: ALL`, `no-new-privileges`, read-only FS | 3 → 2 | A02 |
| T35 S | powtórzenie przechwyconego kodu TOTP | zapamiętany ostatni krok czasowy | 2 → 1 | A07 |
| T36 S | open redirect po płatności / w linkach e-mail | adresy powrotu z `APP_ORIGIN`, frontend sprawdza host `checkout.stripe.com` | 4 → 1 | A01 |
| T37 T | „bait and switch”: zmiana opisu/zdjęć po ofertach | edycja tylko do pierwszej oferty, historia zmian | 4 → 1 | A06 |
| T38 S | fałszywy lub cudzy numer obrączki | weryfikacja hodowcy przez admina, unikalność, format, zgłoszenia | 4 → 4 | A06 |

Trzy zagrożenia z ryzykiem 4 wynikają z ograniczeń, których nie usuniemy samym kodem. Dwóch kont tej samej osoby korzystającej z różnych sieci nie odróżnimy od
dwóch ludzi (T10). Limity w jednej instancji nie zatrzymają dużego ataku rozproszonego (T27). Nie mamy też dostępu do rejestru związku hodowców, więc
prawdziwość obrączki sprawdza człowiek (T38). Omawiamy je w rozdziale 10.

## 5. Implementacja zabezpieczeń

Rozdział pokazuje najważniejsze zabezpieczenia w kodzie. Każda część zaczyna się od zagrożenia, a kończy sposobem sprawdzenia i ograniczeniem, jeśli je znamy.
Wszystko, co opisujemy w tym rozdziale, jest zrealizowane. Pełny katalog 81 pułapek z odnośnikami do kodu i testów jest w
[`09-katalog-podatnosci.md`](09-katalog-podatnosci.md), a dodatkowe fragmenty w [`fragmenty-kodu.md`](fragmenty-kodu.md).

Każde żądanie do API przechodzi przez ten sam ciąg kontroli: limit na adres IP, kontrola `Origin`, sesja, rola, limit na konto, walidacja danych. Dopiero potem działa kod
konkretnej funkcji, który sprawdza jeszcze właściciela zasobu i reguły biznesowe.

### 5.1. Sesje i tokeny

**Zagrożenie.** Token JWT jest ważny do końca swojego terminu. Gdyby backend ufał samemu tokenowi, wylogowanie, zmiana hasła albo zablokowanie konta nie działałyby od razu.

**Rozwiązanie.** Token dostępowy żyje 15 minut i zawiera tylko identyfikator użytkownika i sesji. Backend sprawdza podpis, a potem odczytuje sesję i użytkownika z bazy.

**Kod 1.** Kontrola sesji przy każdym żądaniu: [`backend/src/common/auth/jwt-auth.guard.ts`, wiersze 25-61](../backend/src/common/auth/jwt-auth.guard.ts#L25-L61)

```ts
async canActivate(context: ExecutionContext): Promise<boolean> {
  const targets = [context.getHandler(), context.getClass()];
  const optionalSession = this.reflector.getAllAndOverride<boolean>(OPTIONAL_SESSION, targets) === true;
  if (!optionalSession && this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) === true) {
    return true;
  }
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
  const token = (request.cookies as Record<string, unknown> | undefined)?.[ACCESS_COOKIE];
  if (typeof token !== 'string') {
    if (optionalSession) {
      return true;
    }
    throw new ApiError('UNAUTHENTICATED');
  }
  const claims = await this.verify(token, request);
  const session = await this.prisma.session.findUnique({
    where: { id: claims.sid },
    select: {
      userId: true,
      mfa: true,
      expiresAt: true,
      revokedAt: true,
      user: { select: { id: true, role: true, status: true } },
    },
  });
  if (
    session === null ||
    session.userId !== claims.sub ||
    session.revokedAt !== null ||
    session.expiresAt <= new Date() ||
    session.user.status !== 'ACTIVE'
  ) {
    throw new ApiError('UNAUTHENTICATED');
  }
  request.user = { id: session.user.id, role: session.user.role, sessionId: claims.sid, mfa: session.mfa };
  return true;
}
```

Guard jest globalny, więc nowa trasa od początku wymaga sesji; wyjątkiem są tylko trasy oznaczone `@Public()`. Metoda `verify` akceptuje wyłącznie algorytm HS256 oraz naszego wystawcę
i odbiorcę, dlatego token bez podpisu (`alg: none`) jest odrzucany. Warunek pod zapytaniem odrzuca sesję unieważnioną, wygasłą albo należącą do nieaktywnego konta. Rola pochodzi z bazy,
nigdy z tokenu. Kosztem jest jedno zapytanie do bazy na żądanie.

Sesję przedłuża token odświeżania. Można go użyć tylko raz.

**Kod 2.** Jednorazowe zużycie tokenu odświeżania: [`backend/src/auth/sessions.service.ts`, wiersze 60-73](../backend/src/auth/sessions.service.ts#L60-L73)

```ts
  const refreshToken = await this.prisma.$transaction(async (tx) => {
    const consumed = await tx.refreshToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    return consumed.count === 1 ? this.issueRefreshToken(session.id, tx) : null;
  });
  if (refreshToken === null) {
    await this.handleReuse(record, context);
    throw new ApiError('UNAUTHENTICATED');
  }
  const accessToken = await this.signAccess({ sub: session.userId, sid: session.id });
  return { accessToken, refreshToken, expiresAt: session.expiresAt };
}
```

Token zużywa jedna operacja `UPDATE` z warunkiem `usedAt: null`. Baza gwarantuje, że z dwóch równoczesnych prób powiedzie się dokładnie jedna. Druga oznacza, że token mógł zostać
skradziony, więc `handleReuse` unieważnia całą sesję i zapisuje zdarzenie. W bazie leży tylko skrót SHA-256 tokenu, więc wyciek tabeli nie daje działających tokenów.

**Kod 3.** Ciasteczka sesji: [`backend/src/auth/auth.cookies.ts`, wiersze 12-21](../backend/src/auth/auth.cookies.ts#L12-L21)

```ts
const BASE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict' };

export function setSessionCookies(response: Response, session: IssuedSession): void {
  response.cookie(ACCESS_COOKIE, session.accessToken, { ...BASE, path: '/', maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000 });
  response.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...BASE,
    path: REFRESH_COOKIE_PATH,
    maxAge: Math.max(0, session.expiresAt.getTime() - Date.now()),
  });
}
```

Ciasteczek `HttpOnly` nie odczyta JavaScript, więc udany atak XSS nie wyniesie tokenu poza przeglądarkę. `SameSite=Strict` blokuje wysłanie ciasteczka z obcej strony. Token odświeżania
przeglądarka wysyła tylko na ścieżkę `/api/v1/auth`.

**Sprawdzenie.** Testy wysyłają między innymi token bez podpisu, z innym algorytmem, wygasły, z cudzym odbiorcą oraz ponownie użyty token odświeżania (V07, V09, VE03). **Ograniczenie.**
Sesja trwa najwyżej 7 dni i nie ma listy urządzeń, na której użytkownik mógłby zakończyć wybraną sesję (SD21).

### 5.2. Hasła i ochrona logowania

**Zagrożenie.** Automaty sprawdzają na wielu serwisach pary e-mail i hasło z wycieków. Po wycieku bazy atakujący próbuje odgadnąć hasła ze skrótów.

**Rozwiązanie.** Hasła przechowujemy jako Argon2id z parametrami zalecanymi przez OWASP: 19 MiB pamięci, 2 iteracje, 1 wątek
([`passwords.service.ts`](../backend/src/auth/passwords.service.ts#L7-L31)). Hasło ma od 12 do 128 znaków i nie może być na liście popularnych haseł. Jednocześnie liczymy najwyżej dwa skróty,
bo inaczej seria logowań zajęłaby całą pamięć serwera. Logowanie ma limit 5 prób na minutę z jednego adresu, a po 5 nieudanych próbach konto blokuje się na 15 minut.

**Kod 4.** Liczenie prób w jednej transakcji z blokadą wiersza: [`backend/src/auth/lockout.service.ts`, wiersze 27-52](../backend/src/auth/lockout.service.ts#L27-L52)

```ts
async attempt<T>(
  subject: LockoutSubject,
  context: RequestContext,
  failure: AttemptFailure,
  check: (tx: Prisma.TransactionClient) => Promise<T | null>,
): Promise<AttemptOutcome<T>> {
  const outcome = await this.prisma.$transaction(async (tx): Promise<AttemptOutcome<T>> => {
    const rows = await tx.$queryRaw<{ locked_until: Date | null }[]>`
      SELECT locked_until FROM users WHERE id = ${subject.id}::uuid FOR UPDATE`;
    const lockedUntil = rows[0]?.locked_until ?? null;
    if (lockedUntil !== null && lockedUntil > new Date()) {
      return { status: 'locked' };
    }
    const value = await check(tx);
    if (value !== null) {
      return { status: 'passed', value };
    }
    return { status: 'failed', locked: await this.registerFailure(tx, subject, context, failure) };
  });
  if (outcome.status === 'failed' && outcome.locked) {
    this.afterCommit.run('account-locked-email', () =>
      this.mail.send({ to: subject.email, template: 'account-locked', data: { minutes: LOCKOUT_DURATION_MINUTES } }),
    );
  }
  return outcome;
}
```

Pierwsza wersja sprawdzała blokadę przed weryfikacją, a porażkę zapisywała po niej. Nasz przegląd pokazał, że setki równoległych żądań z różnych adresów mogły odczytać „konto
niezablokowane”, zanim zapisała się pierwsza porażka. Teraz `SELECT … FOR UPDATE` ustawia próby jednego konta w kolejce, a sprawdzenie i zapis są w jednej transakcji. Test wysyła 20 równoległych prób
i oczekuje, że dokładnie 5 zostanie ocenionych (VE30).

Logowanie, rejestracja i reset hasła nie zdradzają, czy konto istnieje. Odpowiedzi mają tę samą treść, a rejestracja, reset i odmowa logowania trwają co najmniej 300 ms
([`response-floor.ts`](../backend/src/common/http/response-floor.ts#L12-L29)). Bez tego progu nieistniejący adres dawało się rozpoznać po czasie; pomiary są w rozdziale 8.

**Ograniczenie.** Znając cudzy e-mail, można celowo blokować konto na 15 minut. Dlatego blokada jest czasowa, a właściciel dostaje e-mail. Próg czasu nie chroni, gdy obciążony serwer
liczy odpowiedź dłużej niż 300 ms (SD27).

### 5.3. Drugi składnik

**Zagrożenie.** Hasło administratora daje władzę nad całą platformą, a hasła wyciekają także poza naszą aplikacją.

**Rozwiązanie.** Konto może włączyć kody TOTP z aplikacji uwierzytelniającej. Administrator musi to zrobić: bez sesji potwierdzonej kodem dostaje 403 na każdej trasie poza czterema potrzebnymi do
konfiguracji. Kod jest jednorazowy.

**Kod 5.** Ochrona przed ponownym użyciem kodu TOTP: [`backend/src/auth/mfa.service.ts`, wiersze 167-177](../backend/src/auth/mfa.service.ts#L167-L177)

```ts
private async consumeTotp(tx: Prisma.TransactionClient, userId: string, secretEnc: Uint8Array, code: string): Promise<boolean> {
  const timeStep = await this.matchTotp(secretEnc, code);
  if (timeStep === null) {
    return false;
  }
  const step = BigInt(timeStep);
  const updated = await tx.$executeRaw`
    UPDATE users SET mfa_last_step = ${step}
    WHERE id = ${userId}::uuid AND (mfa_last_step IS NULL OR mfa_last_step < ${step})`;
  return updated === 1;
}
```

Kod TOTP jest ważny około 30 sekund, więc podejrzany kod można by użyć drugi raz. Zapamiętujemy numer kroku czasowego ostatniego przyjętego kodu. Warunkowy `UPDATE` przyjmuje tylko krok nowszy,
także przy dwóch równoczesnych żądaniach.

Sekretu TOTP nie można przechować jako skrótu, bo serwer potrzebuje go do obliczania kodów. Dlatego jest szyfrowany.

**Kod 6.** Szyfrowanie sekretu TOTP: [`backend/src/auth/mfa.crypto.ts`, wiersze 17-23](../backend/src/auth/mfa.crypto.ts#L17-L23)

```ts
export function encryptSecret(key: Buffer, secret: string): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(MFA_IV_BYTES);
  const cipher = createCipheriv(CIPHER, key, iv, { authTagLength: MFA_TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const sealed = Buffer.concat([Buffer.from([MFA_SECRET_FORMAT_VERSION]), iv, cipher.getAuthTag(), ciphertext]);
  return new Uint8Array(sealed);
}
```

AES-256-GCM szyfruje i jednocześnie wykrywa zmianę szyfrogramu. Każde szyfrowanie dostaje nowy, losowy wektor początkowy. Klucz jest w zmiennej środowiskowej, więc sama kopia bazy nie wystarczy do
odczytania sekretów.

**Sprawdzenie.** Testy powtarzają ten sam kod, używają go równolegle i próbują wejść na trasy administratora bez drugiego składnika (V20, VE03, VE31). **Ograniczenie.** TOTP można wyłudzić
na fałszywej stronie; odporne na to są klucze WebAuthn, które proponujemy jako rozszerzenie.

### 5.4. Kontrola dostępu

**Zagrożenie.** Użytkownik wywołuje API z pominięciem naszego interfejsu, na przykład programem `curl`, i podaje cudze identyfikatory albo adresy tras administratora.

**Kod 7.** Kontrola roli i drugiego składnika administratora: [`backend/src/common/auth/roles.guard.ts`, wiersze 21-42](../backend/src/common/auth/roles.guard.ts#L21-L42)

```ts
async canActivate(context: ExecutionContext): Promise<boolean> {
  const targets = [context.getHandler(), context.getClass()];
  if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) === true) {
    return true;
  }
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
  const user = request.user;
  if (user === undefined) {
    throw new ApiError('UNAUTHENTICATED');
  }
  const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES, targets);
  if (roles === undefined || roles.length === 0) {
    return this.deny(request, user, 'roles_missing', 'FORBIDDEN');
  }
  if (!roles.includes(user.role)) {
    return this.deny(request, user, 'role', 'FORBIDDEN');
  }
  if (user.role === 'ADMIN' && !user.mfa && this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_MFA, targets) !== true) {
    return this.deny(request, user, 'mfa_required', 'MFA_REQUIRED');
  }
  return true;
}
```

Trasa bez zadeklarowanych ról odmawia każdemu. Dzięki temu zapomniany dekorator powoduje widoczny błąd działania, a nie otwartą trasę. Każda odmowa trafia do dziennika.

Rola nie wystarcza do operacji na konkretnej aukcji. Warunek właściciela jest częścią zapytania:

**Kod 8.** Warunek właściciela i stanu przed każdą edycją: [`backend/src/auctions/editable-auction.ts`, wiersze 6-32](../backend/src/auctions/editable-auction.ts#L6-L32)

```ts
export async function lockEditableAuction(
  tx: Prisma.TransactionClient,
  auctionId: string,
  sellerId: string,
): Promise<EditableAuction> {
  const rows = await tx.$queryRaw<(EditableAuction & { bid_count: number; ended: boolean })[]>`
    SELECT status, title, description, bid_count, (ends_at IS NOT NULL AND ends_at <= clock_timestamp()) AS ended
    FROM auctions
    WHERE id = ${auctionId}::uuid AND seller_id = ${sellerId}::uuid
    FOR UPDATE`;
  const auction = rows[0];
  if (auction === undefined) {
    throw new ApiError('NOT_FOUND');
  }
  if (auction.status !== 'DRAFT') {
    if (auction.status !== 'ACTIVE') {
      throw new ApiError('AUCTION_NOT_ACTIVE');
    }
    if (auction.bid_count > 0) {
      throw new ApiError('AUCTION_HAS_BIDS');
    }
    if (auction.ended) {
      throw new ApiError('AUCTION_ENDED');
    }
  }
  return { status: auction.status, title: auction.title, description: auction.description };
}
```

Cudza i nieistniejąca aukcja dają ten sam wynik: brak wiersza i odpowiedź 404. Funkcja zakłada też blokadę wiersza, więc pierwsza oferta nie wejdzie między sprawdzeniem
`bid_count` a zapisem zmiany. Chroni to przed podmianą opisu lub zdjęć ptaka, na którego ktoś już złożył ofertę.

Przed żądaniami wysyłanymi z obcych stron (CSRF) chroni drugi, niezależny od ciasteczek mechanizm:

**Kod 9.** Kontrola nagłówka Origin: [`backend/src/common/auth/origin.guard.ts`, wiersze 19-29](../backend/src/common/auth/origin.guard.ts#L19-L29)

```ts
async canActivate(context: ExecutionContext): Promise<boolean> {
  const request = context.switchToHttp().getRequest<Request>();
  if (!STATE_CHANGING_METHODS.has(request.method) || this.reflector.get<boolean>(SKIP_ORIGIN_CHECK, context.getHandler()) === true) {
    return true;
  }
  if (request.headers.origin !== this.config.appOrigin) {
    await this.events.recordAggregated('ORIGIN_REJECTED', 'WARN', requestContext(request));
    throw new ApiError('ORIGIN_REJECTED');
  }
  return true;
}
```

Nagłówek `Origin` ustawia przeglądarka i strona atakującego nie może go zmienić. Brak nagłówka także oznacza odmowę. Jedynym wyjątkiem jest webhook Stripe, który nie używa ciasteczek i ma własną
weryfikację.

**Sprawdzenie.** Test przegląda wszystkie trasy aplikacji i porównuje ich role z dokumentacją API (VX16). Osobne testy sprawdzają cudze aukcje, płatności i oferty (V03) oraz trasy administratora
wywołane przez kupującego i hodowcę (V02, VE31).

### 5.5. Licytacja

**Zagrożenie.** Dwie oferty przychodzą w tej samej chwili, obie widzą starą cenę i jedna nadpisuje drugą. Albo oferta czeka na zapis i wchodzi już po końcu aukcji. Albo klient podaje własną cenę,
czas lub zwycięzcę.

**Kod 10.** Przyjęcie oferty (początek funkcji): [`backend/src/bids/place-bid.ts`, wiersze 69-101](../backend/src/bids/place-bid.ts#L69-L101)

```ts
export async function placeBid(
  tx: Prisma.TransactionClient,
  user: AuthUser,
  bid: { auctionId: string; amount: number; ip: string | null },
): Promise<BidOutcome> {
  const { auctionId, amount, ip } = bid;
  await lockActiveAccount(tx, user.id);
  const locked = await tx.$queryRaw<LockedAuction[]>`
    SELECT title, seller_id AS "sellerId", status, starting_price AS "startingPrice", current_price AS "currentPrice",
           bid_count AS "bidCount", ends_at AS "endsAt", highest_bidder_id AS "highestBidderId"
    FROM auctions
    WHERE id = ${auctionId}::uuid
    FOR UPDATE`;
  const clock = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  const auction = locked[0];
  const now = clock[0]?.now;
  if (now === undefined) {
    throw new Error('The database returned no time');
  }
  const rejected = rejectionOf(auction, user, amount, now);
  if (rejected !== null || auction === undefined || auction.endsAt === null) {
    return { rejected: rejected ?? { code: 'NOT_FOUND' } };
  }
  const created = await tx.bid.create({ data: { auctionId, bidderId: user.id, amount, ip, createdAt: now }, select: { id: true } });
  const endsAt = extendedEnd(auction.endsAt, now);
  const updated = await tx.$executeRaw`
    UPDATE auctions
    SET current_price = ${amount}, highest_bid_id = ${created.id}::uuid, highest_bidder_id = ${user.id}::uuid,
        bid_count = bid_count + 1, ends_at = ${endsAt}
    WHERE id = ${auctionId}::uuid AND status = 'ACTIVE' AND ends_at > clock_timestamp()`;
  if (updated === 0) {
    throw new AuctionEndedDuringBid();
  }
```

Kolejność jest tu najważniejsza. Najpierw blokujemy wiersz aukcji, dopiero potem odczytujemy czas i cenę. Gdyby czas był odczytany przed oczekiwaniem na blokadę, oferta mogłaby zostać przyjęta
po zakończeniu aukcji. Z tego samego powodu używamy `clock_timestamp()`, a nie `now()`: w PostgreSQL `now()` zwraca czas rozpoczęcia transakcji, więc nie uwzględnia oczekiwania. Warunek w `UPDATE` jeszcze raz sprawdza stan i czas.
Oferta i nowa cena zapisują się razem albo wcale.

Od klienta przyjmujemy tylko identyfikator aukcji i kwotę. Reguły są w jednym pliku ([`bid-rules.ts`](../backend/src/bids/bid-rules.ts#L1-L34)): krok przebicia od 5 do 100 zł zależnie
od ceny, oferta najwyżej dziesięciokrotnie wyższa od bieżącej ceny (chroni przed dopisanym zerem) i przedłużenie po ofercie w ostatnich dwóch minutach.

Reguł oszustwa nie da się w pełni zautomatyzować. Po zapisaniu oferty aplikacja szuka trzech wzorców: wspólny adres IP z aktywną sesją sprzedawcy, nowe konto licytujące u jednego hodowcy oraz konto, którego większość ofert
trafia do jednego hodowcy ([`suspicious-bids.service.ts`](../backend/src/bids/suspicious-bids.service.ts#L40-L70)). Znaleziony wzorzec nie blokuje oferty, tylko daje administratorowi sygnał do sprawdzenia.

Aktualizacje na żywo idą przez WebSocket, który przyjmuje tylko dołączenie do pokoju aukcji i wyjście z niego. Sprawdza przy tym widoczność aukcji i ma limity: 20 połączeń z jednego adresu, 10 pokoi na
połączenie, 1 KB na wiadomość ([`auctions.gateway.ts`](../backend/src/realtime/auctions.gateway.ts#L36-L56)).

**Sprawdzenie.** Test składa 20 ofert naraz na prawdziwej bazie i porównuje cenę, licznik i historię (V24). Po usunięciu blokady ten test nie przechodzi, więc rzeczywiście ją sprawdza. Inny test
przetrzymuje blokadę poza koniec aukcji i oczekuje odmowy (VE01).

### 5.6. Płatności

**Zagrożenie.** Kupujący zmienia kwotę, wysyła fałszywe potwierdzenie zapłaty albo powtarza prawdziwe.

**Rozwiązanie.** Kwotę do Stripe wysyła backend na podstawie bazy. Status zmienia tylko webhook, po trzech kontrolach.

**Kod 11.** Weryfikacja podpisu powiadomienia: [`backend/src/payments/stripe-webhook.controller.ts`, wiersze 21-35](../backend/src/payments/stripe-webhook.controller.ts#L21-L35)

```ts
@Public()
@SkipOriginCheck()
@HttpCode(200)
@Post('webhook')
async receive(@Req() request: RawBodyRequest<Request>, @Headers('stripe-signature') signature = ''): Promise<void> {
  const event = this.stripe.verifiedEvent(request.rawBody ?? Buffer.alloc(0), signature);
  if (event === null) {
    this.logger.warn(
      'Webhook signature rejected. Locally: STRIPE_WEBHOOK_SECRET does not match the forwarding stripe listen; run pnpm stripe:secret and restart backend',
    );
    await this.events.recordAggregated('WEBHOOK_SIGNATURE_INVALID', 'HIGH', requestContext(request));
    throw new ApiError('WEBHOOK_SIGNATURE_INVALID');
  }
  await this.webhook.process(event, requestContext(request));
}
```

Podpis obejmuje dokładne bajty żądania, dlatego sprawdzamy surowe ciało, a nie obiekt odtworzony z JSON. Biblioteka Stripe odrzuca także podpisy starsze niż 5 minut. Zły podpis daje zdarzenie o najwyższym poziomie, bo w normalnej
pracy nie występuje.

**Kod 12.** Jednokrotne przetworzenie zdarzenia: [`backend/src/payments/stripe-webhook.service.ts`, wiersze 79-85](../backend/src/payments/stripe-webhook.service.ts#L79-L85)

```ts
private once(event: Stripe.Event, work: (tx: Prisma.TransactionClient) => Promise<string | null>): Promise<string | null> {
  return lockingTransaction(this.prisma, async (tx) => {
    const { id, type } = event;
    const inserted = await tx.stripeEvent.createMany({ data: { id, type }, skipDuplicates: true });
    return inserted.count === 0 ? null : work(tx);
  });
}
```

Stripe może wysłać to samo zdarzenie wiele razy. Identyfikator zdarzenia jest kluczem głównym tabeli, a zapis identyfikatora i zmiana płatności są w jednej transakcji. Powtórka niczego nie zmieni, a
nieudane przetwarzanie nie oznaczy zdarzenia jako obsłużonego.

**Kod 13.** Porównanie powiadomienia z płatnością w bazie: [`backend/src/payments/stripe-webhook.service.ts`, wiersze 28-51](../backend/src/payments/stripe-webhook.service.ts#L28-L51)

```ts
function assess(session: PaidSession, payment: LockedPayment | null): { payable: LockedPayment } | { refusal: Refusal } {
  if (session.payment_status !== 'paid') {
    return { refusal: { type: 'PAYMENT_NOT_PAID', severity: 'WARN', reason: session.payment_status } };
  }
  if (payment === null) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'unknown_session' } };
  }
  if (session.metadata?.['paymentId'] !== payment.id) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'payment_id' } };
  }
  if (session.amount_total !== payment.amount || session.currency !== payment.currency) {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'amount' } };
  }
  if (payment.status === 'PAID') {
    return { refusal: { type: 'PAYMENT_MISMATCH', severity: 'HIGH', reason: 'already_paid' } };
  }
  if (payment.status === 'PENDING' && payment.auctionStatus === 'BLOCKED') {
    return { refusal: { type: 'PAID_AFTER_EXPIRY', severity: 'HIGH', reason: AUCTION_BLOCKED } };
  }
  if (payment.status !== 'PENDING' || payment.auctionStatus !== 'AWAITING_PAYMENT') {
    return { refusal: { type: 'PAID_AFTER_EXPIRY', severity: 'HIGH', reason: 'payment_closed' } };
  }
  return { payable: payment };
}
```

Poprawny podpis dowodzi, że wiadomość wysłał Stripe, ale nie że dotyczy tej płatności i tej kwoty. Funkcja sprawdza jedno i drugie. Pieniądze za aukcję zablokowaną albo po terminie nie zmieniają jej stanu; administrator dostaje alert,
bo zwrot trzeba wykonać ręcznie w panelu Stripe.

**Sprawdzenie.** Testy używają prawdziwej funkcji podpisu Stripe z testowym sekretem: brak podpisu, inny sekret, stary podpis, zmienione ciało, powtórzone zdarzenie i inna kwota (V26-V28). Pełną płatność kartą testową
wykonaliśmy też na koncie testowym Stripe. **Ograniczenie.** Aplikacja nie porównuje okresowo swoich płatności z listą w Stripe (SD41).

### 5.7. Zdjęcia

**Zagrożenie.** Plik udający zdjęcie zawiera skrypt, po dekompresji zajmuje gigabajty albo ma w metadanych współrzędne gołębnika.

**Kod 14.** Kontrola i przekodowanie zdjęcia: [`backend/src/auctions/image.ts`, wiersze 23-40](../backend/src/auctions/image.ts#L23-L40)

```ts
export async function toWebp(buffer: Buffer): Promise<Buffer | null> {
  if (!hasImageSignature(buffer)) {
    return null;
  }
  return transcoding.run(() => transcode(buffer));
}

async function transcode(buffer: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(buffer, { limitInputPixels: PHOTO_MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: PHOTO_MAX_DIMENSION, height: PHOTO_MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: PHOTO_WEBP_QUALITY })
      .toBuffer();
  } catch {
    return null;
  }
}
```

Nazwie pliku i nagłówkowi `Content-Type` nie ufamy, bo ustawia je klient. Pierwsze bajty muszą odpowiadać JPEG, PNG albo WebP. Biblioteka `sharp` odrzuca obrazy większe niż 25 milionów pikseli i tworzy nowy plik WebP o boku
do 2048 pikseli. Nowy plik zawiera tylko obraz: bez metadanych i bez danych doklejonych do oryginału. Nazwę losuje serwer.

Zasobnik w Supabase jest prywatny. Backend wydaje adres ważny 5 minut i tylko dla aukcji, którą pytający może zobaczyć. **Sprawdzenie.** Testy wysyłają HTML, SVG i PDF podpisane jako JPEG, za duże pliki, obraz 6000 × 6000 i zdjęcie z GPS (V29-V31).
**Ograniczenie.** Po zablokowaniu aukcji wydany wcześniej adres działa jeszcze do 5 minut (SD38).

### 5.8. Walidacja wejścia i XSS

**Zagrożenie.** Klient dopisuje pola, których formularz nie ma, albo umieszcza w opisie aukcji skrypt, który wykona się u innych użytkowników.

**Kod 15.** Globalna walidacja danych wejściowych: [`backend/src/app.module.ts`, wiersze 55-64](../backend/src/app.module.ts#L55-L64)

```ts
{
  provide: APP_PIPE,
  useValue: new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    transform: true,
    exceptionFactory: validationExceptionFactory,
  }),
},
```

Każda trasa ma klasę opisującą dozwolone pola, ich typy i długości. `whitelist` i `forbidNonWhitelisted` odrzucają całe żądanie, gdy zawiera pole spoza tej klasy, na przykład `role`.

Treści użytkowników są zwykłym tekstem i React wyświetla je jako tekst. Reguła lintera zakazuje `dangerouslySetInnerHTML`, czyli jedynego prostego sposobu ominięcia tej ochrony. Drugą warstwą jest polityka CSP:

**Kod 16.** Content Security Policy z jednorazowym nonce: [`frontend/lib/csp.ts`, wiersze 14-27](../frontend/lib/csp.ts#L14-L27)

```ts
export function contentSecurityPolicy(nonce: string, photos: string | null): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    photos === null ? "img-src 'self' blob: data:" : `img-src 'self' blob: data: ${photos}`,
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join('; ');
}
```

Przeglądarka uruchomi tylko skrypty z losową wartością, inną dla każdej odpowiedzi. Wstrzyknięty skrypt jej nie zna. `frame-ancestors 'none'` uniemożliwia osadzenie strony w ramce, czyli clickjacking.

Zapytania SQL buduje Prisma, a nieliczne zapytania pisane ręcznie przekazują wartości jako parametry. Funkcji przyjmujących gotowy tekst SQL zakazują reguła lintera i osobny test, który przeszukuje kod (V33).

### 5.9. Konfiguracja, kontenery i sieć

**Zagrożenie.** Aplikacja uruchomiona ze słabym albo pustym sekretem działa pozornie poprawnie, a każdy może podrobić token. Błąd w jednym kontenerze otwiera drogę do pozostałych.

**Kod 17.** Kontrola sekretu przed startem: [`backend/src/config/app-config.ts`, wiersze 76-79](../backend/src/config/app-config.ts#L76-L79)

```ts
const jwtAccessSecret = required('JWT_ACCESS_SECRET');
if (jwtAccessSecret !== '' && Buffer.byteLength(jwtAccessSecret) < MIN_JWT_SECRET_BYTES) {
  fail('JWT_ACCESS_SECRET', `must be at least ${MIN_JWT_SECRET_BYTES} bytes`, 'clear it and run pnpm env:init');
}
```

Podobnie sprawdzamy pozostałe zmienne. Błąd zatrzymuje start z nazwą zmiennej i wskazówką, ale bez jej wartości. Żaden sekret nie ma wartości domyślnej. Klucz Stripe musi być testowy, więc prawdziwa płatność jest niemożliwa nawet przez pomyłkę.

**Kod 18.** Wspólne ograniczenia kontenerów: [`docker-compose.yml`, wiersze 3-7](../docker-compose.yml#L3-L7)

```yaml
x-hardening: &hardening
  read_only: true
  cap_drop: [ALL]
  security_opt: ["no-new-privileges:true"]
  restart: unless-stopped
```

Kontenery mają system plików tylko do odczytu, nie mają uprawnień administracyjnych jądra i nie mogą ich zdobyć. Procesy działają bez roota, a obrazy aplikacji nie zawierają menedżerów pakietów. Port publikuje tylko Caddy. Frontend nie należy do
sieci, w której działa baza, więc nawet przejęty nie połączy się z nią.

W wersji produkcyjnej brakująca zmienna zatrzymuje samo uruchomienie Compose:

**Kod 19.** Konfiguracja produkcyjna backendu: [`docker-compose.prod.yml`, wiersze 49-67](../docker-compose.prod.yml#L49-L67)

```yaml
backend:
  image: golabex/backend:${APP_VERSION:?set the deployed git tag}
  environment:
    NODE_ENV: production
    APP_ORIGIN: https://${APP_DOMAIN:?set the public domain without scheme}
    MAIL_TRANSPORT: resend
    RESEND_API_KEY: ${RESEND_API_KEY:?required in production}
    MAIL_FROM: ${MAIL_FROM:?required in production}
    SECURITY_ALERT_EMAIL: ${SECURITY_ALERT_EMAIL:?required in production}
    SEED_DEMO_PASSWORD: !reset null
    SUPABASE_URL: ${SUPABASE_URL:?required in production}
    SUPABASE_SERVICE_ROLE_KEY: ${SUPABASE_SERVICE_ROLE_KEY:?required in production}
    SUPABASE_BUCKET: ${SUPABASE_BUCKET:?required in production}
    STRIPE_SECRET_KEY: ${STRIPE_SECRET_KEY:?required in production}
    STRIPE_WEBHOOK_SECRET: ${STRIPE_WEBHOOK_SECRET:?required in production}
  networks: !override [edge, data]
  cpus: 2
  pids_limit: 256
  logging: *logging
```

### 5.10. Uprawnienia w bazie i dziennik

**Zagrożenie.** Atakujący, który przejmie backend, próbuje zmienić historię ofert albo usunąć ślady.

**Kod 20.** Dziennik tylko do dopisywania i uprawnienia roli aplikacji: [`backend/prisma/migrations/20261223000100_grants/migration.sql`, wiersze 1-13](../backend/prisma/migrations/20261223000100_grants/migration.sql#L1-L13)

```sql
CREATE FUNCTION "security_events_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'security_events is append-only';
END;
$$;

CREATE TRIGGER "security_events_append_only"
  BEFORE UPDATE OR DELETE ON "security_events"
  FOR EACH ROW EXECUTE FUNCTION "security_events_append_only"();

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO golabex_app;
REVOKE UPDATE, DELETE ON "security_events", "bids", "auction_revisions", "stripe_events" FROM golabex_app;
REVOKE ALL ON "_prisma_migrations" FROM golabex_app;
```

Aplikacja może dopisywać zdarzenia i oferty, ale nie może ich zmieniać ani usuwać. Egzekwują to dwa mechanizmy: brak uprawnienia i trigger. Test łączy się jako rola aplikacji i próbuje obu operacji (V36, VX11). Właściciel bazy
nadal może wyłączyć trigger, więc pełna ochrona wymaga wysyłania dziennika na inny serwer (SD15).

Do dziennika trafiają logowania, zmiany MFA, odmowy dostępu, odrzucone i podejrzane oferty, błędne webhooki i każda akcja administratora. O zdarzeniach najwyższego poziomu aplikacja wysyła e-mail:

**Kod 21.** Alerty o zdarzeniach najwyższego poziomu: [`backend/src/security-events/security-alerts.service.ts`, wiersze 20-38](../backend/src/security-events/security-alerts.service.ts#L20-L38)

```ts
async sendPending(): Promise<void> {
  const now = Date.now();
  const recent = await this.prisma.securityEvent.findMany({
    where: { severity: 'HIGH', createdAt: { gte: new Date(now - SECURITY_ALERT_LOOKBACK_MS) } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, type: true, createdAt: true, requestId: true },
  });
  this.reported = new Set(recent.map(({ id }) => id).filter((id) => this.reported.has(id)));
  const pending = recent.filter(({ id }) => !this.reported.has(id));
  for (const type of new Set(pending.map((event) => event.type))) {
    if (now - (this.alertedAt.get(type) ?? 0) >= SECURITY_ALERT_COOLDOWN_MS) {
      await this.alert(
        type,
        pending.filter((event) => event.type === type),
        now,
      );
    }
  }
}
```

Kod czyta zdarzenia z bazy po zatwierdzeniu transakcji, więc wycofana operacja nie wywoła fałszywego alarmu. Jeden typ zdarzenia daje najwyżej jeden e-mail na 10 minut, z liczbą wystąpień. Inaczej atakujący mógłby zalać skrzynkę
administratora i ukryć w niej ważny sygnał.

### 5.11. Obsługa błędów

**Zagrożenie.** Komunikat z nazwą tabeli, ścieżką pliku lub wersją biblioteki ułatwia kolejny atak. Przerwana operacja zostawia dane w połowie zapisane.

**Kod 22.** Jeden format odpowiedzi dla każdego błędu: [`backend/src/common/errors/all-exceptions.filter.ts`, wiersze 34-57](../backend/src/common/errors/all-exceptions.filter.ts#L34-L57)

```ts
catch(exception: unknown, host: ArgumentsHost): void {
  const http = host.switchToHttp();
  const request = http.getRequest<Request>();
  const response = http.getResponse<Response>();
  const requestId = typeof request.id === 'string' ? request.id : 'unknown';
  const { code, fields, details } = this.classify(exception, response);
  if (ErrorCode[code].status === 500) {
    this.logger.error({ err: exception, requestId }, 'Unhandled error');
  }
  if (code === 'SERVICE_BUSY' && !(exception instanceof ApiError)) {
    this.logger.warn({ err: exception, requestId }, 'Database busy');
  }
  if (ErrorCode[code].status === 503 && !response.hasHeader('Retry-After')) {
    response.setHeader('Retry-After', String(SERVICE_BUSY_RETRY_AFTER_SECONDS));
  }
  const body: ErrorBody = { error: { code, message: ErrorCode[code].message, requestId } };
  if (fields !== undefined) {
    body.error.fields = fields;
  }
  if (details !== undefined) {
    body.error.details = details;
  }
  response.status(ErrorCode[code].status).json(body);
}
```

Klient dostaje kod z zamkniętej listy i identyfikator żądania. Szczegóły zostają w logu pod tym samym identyfikatorem. Operacje na aukcjach i płatnościach są transakcjami, więc błąd wycofuje całość. Za długie
oczekiwanie na blokadę daje odpowiedź 503 z informacją, kiedy ponowić. Awaria Stripe, Resend albo Supabase nie zmienia stanu aukcji, bo wywołania sieciowe są poza transakcją i mają limit czasu.

## 6. Analiza OWASP Top 10:2025

Dla każdej kategorii podajemy, co oznacza w naszej aplikacji, jakie zagrożenia widzimy, co zrobiliśmy i co nas nie dotyczy. Kolumna „Rodzaj” rozróżnia rozwiązania
projektowe (P), programistyczne (K) i konfiguracyjne (C). Ostatnia kolumna wskazuje wiersz macierzy weryfikacji z testem albo próbą ręczną.
Rozwiązania w tabelach są zrealizowane; brakujące opisujemy osobno pod tabelą.

Tabele zawierają rozwiązania najważniejsze. Pełna lista, z każdym plikiem i testem, jest w [`08-owasp-top10.md`](08-owasp-top10.md).

**Tabela 12.** Znaczenie kategorii OWASP Top 10:2025 dla GołąbEx

| Kategoria | Znaczenie | Dlaczego | Zagrożenia |
|------------------|-------|------------------------------|------------|
| A01 Broken Access Control | krytyczne | cztery role i zasoby mające właściciela | T08, T11, T14, T20, T21, T24, T26, T32, T36 |
| A02 Security Misconfiguration | wysokie | wiele warstw konfiguracji: proxy, dwie aplikacje, baza, kontenery | T22, T23, T25, T34 |
| A03 Software Supply Chain Failures | wysokie | 858 pakietów npm, obrazy Dockera, GitHub Actions | T18 |
| A04 Cryptographic Failures | wysokie | hasła, tokeny, sekret TOTP, podpisy | T02, T04, T05, T23, T25 |
| A05 Injection | wysokie | filtry katalogu, opisy aukcji, e-maile, logi | T12, T13, T15 |
| A06 Insecure Design | krytyczne | reguły licytacji i przepływ płatności | T08, T09, T10, T15, T16, T27, T37, T38 |
| A07 Authentication Failures | krytyczne | konto daje dostęp do ofert, płatności i panelu | T01, T03, T06, T07, T31, T33, T35 |
| A08 Software or Data Integrity Failures | wysokie | webhook płatności, pobierane zależności | T05, T11, T16, T18 |
| A09 Security Logging and Alerting Failures | wysokie | bez dziennika nie da się wyjaśnić sporu o aukcję | T17, T19 |
| A10 Mishandling of Exceptional Conditions | wysokie | transakcje i trzy usługi zewnętrzne, które mogą zawieść | T09, T22, T28, T29 |

### 6.1. A01: kontrola dostępu

**Znaczenie.** Kupujący nie może edytować cudzej aukcji, hodowca nie może licytować własnej, a trasy administratora muszą być zamknięte dla wszystkich innych. Atakujący nie używa
naszego interfejsu, więc liczy się tylko to, co sprawdza serwer. Od wydania 2025 kategoria obejmuje też CSRF i SSRF.

**Tabela 13.** Rozwiązania dla A01

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Każda trasa wymaga sesji, chyba że jest jawnie publiczna | P, K | [`jwt-auth.guard.ts`](../backend/src/common/auth/jwt-auth.guard.ts) | V01 |
| Trasa bez zadeklarowanej roli odmawia każdemu; administrator musi mieć sesję z MFA | K | [`roles.guard.ts`](../backend/src/common/auth/roles.guard.ts) | VE31, VX16 |
| Rola i status konta z bazy przy każdym żądaniu, więc blokada działa od razu | P, K | [`jwt-auth.guard.ts`](../backend/src/common/auth/jwt-auth.guard.ts) | V08, VE33 |
| Warunek właściciela w zapytaniu; cudzy zasób daje 404, nie 403 | K | [`editable-auction.ts`](../backend/src/auctions/editable-auction.ts), [`checkout.service.ts`](../backend/src/payments/checkout.service.ts) | V03 |
| Tożsamość tylko z sesji, nigdy z danych żądania | K | [`auth-user.ts`](../backend/src/common/auth/auth-user.ts) | V04 |
| Hodowca nie licytuje swoich aukcji, administrator nie handluje | P, K | [`place-bid.ts`](../backend/src/bids/place-bid.ts) | V22, VX16 |
| Żadna trasa nie nadaje roli administratora; konto tworzy polecenie w kontenerze | P | [`create-admin.ts`](../backend/src/cli/create-admin.ts) | VE27, VE32 |
| Ochrona przed CSRF: `SameSite=Strict`, kontrola `Origin`, tylko JSON | K, C | [`origin.guard.ts`](../backend/src/common/auth/origin.guard.ts) | V11, VE17 |
| Adres zdjęcia podpisywany dopiero po sprawdzeniu, czy użytkownik widzi aukcję | K | [`can-view-auction.ts`](../backend/src/auctions/can-view-auction.ts) | VX19, VE13 |
| Stan płatności widzą tylko strony transakcji i administrator | K | [`can-view-auction.ts`](../backend/src/auctions/can-view-auction.ts) | VX08 |

Dwa testy pilnują całego API, a nie pojedynczych tras: jeden wywołuje każdą niepubliczną trasę bez sesji i oczekuje 401, drugi porównuje role w kodzie z dokumentacją. Nowa trasa bez
ochrony spowoduje błąd testu.

**Nie dotyczy.** SSRF: serwer nie pobiera niczego spod adresu podanego przez użytkownika. Przeszukaliśmy kod backendu: są w nim tylko dwa wywołania `fetch`, do magazynu zdjęć i do
dostawcy poczty, a oba adresy pochodzą z konfiguracji. **Ograniczenie.** Podpisany adres zdjęcia działa do 5 minut także po zablokowaniu aukcji (SD38).

### 6.2. A02: konfiguracja

**Znaczenie.** Jeden błędny wpis, na przykład opublikowany port bazy albo włączona dokumentacja API, może ominąć dobrze napisany kod.

**Tabela 14.** Rozwiązania dla A02

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Aplikacja nie startuje bez kompletnej i poprawnej konfiguracji; sekrety nie mają wartości domyślnych | K | [`app-config.ts`](../backend/src/config/app-config.ts) | V38, VX01 |
| Nagłówki bezpieczeństwa w API, frontendzie i proxy | C | [`security-headers.ts`](../backend/src/common/http/security-headers.ts), [`Caddyfile`](../caddy/Caddyfile) | V41 |
| Ciasteczka `HttpOnly`, `Secure`, `SameSite=Strict`, z prefiksami `__Host-` i `__Secure-` | C | [`auth.cookies.ts`](../backend/src/auth/auth.cookies.ts) | V06, V20 |
| Swagger wyłączony w produkcji | C | [`app.setup.ts`](../backend/src/app.setup.ts) | V39 |
| Odpowiedź z błędem bez śladu stosu i szczegółów | K | [`all-exceptions.filter.ts`](../backend/src/common/errors/all-exceptions.filter.ts) | V34 |
| Kontenery bez roota, z systemem plików tylko do odczytu, bez dodatkowych uprawnień (`cap_drop: ALL`), z limitami | C | [`docker-compose.yml`](../docker-compose.yml) | V44 |
| Baza w sieci bez dostępu do internetu; w produkcji porty publikuje tylko Caddy | C | [`docker-compose.prod.yml`](../docker-compose.prod.yml) | VX12, VX27 |
| Osobne konta bazy do migracji i do pracy aplikacji | C | [`01-roles.sh`](../db/init/01-roles.sh) | VX11 |
| Brak kont domyślnych; dane przykładowe zablokowane w produkcji | P | [`dev-seed.service.ts`](../backend/src/cli/dev-seed.service.ts) | VX03, VE27 |
| Obrazy końcowe bez npm i narzędzi do budowania | C | [`Dockerfile`](../backend/Dockerfile) | VX28 |

**Nie dotyczy.** XXE: aplikacja nie przyjmuje ani nie przetwarza XML, a pliki SVG są odrzucane.

### 6.3. A03: łańcuch dostaw

**Znaczenie.** Własny kod to niewielka część tego, co uruchamiamy. Przejęty pakiet npm może działać już podczas instalacji, z dostępem do komputera programisty albo serwera CI.

**Tabela 15.** Rozwiązania dla A03

| Rozwiązanie | Rodzaj | Kod | Sprawdzenie |
|------------------------------|-----|------------------|------------|
| Instalacja dokładnie według pliku blokady wersji | C | [`pnpm-lock.yaml`](../pnpm-lock.yaml) | CI |
| Pakiet musi mieć co najmniej 3 dni; wersja o słabszym pochodzeniu niż poprzednia jest odrzucana | C | [`pnpm-workspace.yaml`](../pnpm-workspace.yaml) | instalacja |
| Skrypty instalacyjne zablokowane, wyjątki na jawnej liście | C | [`pnpm-workspace.yaml`](../pnpm-workspace.yaml) | instalacja |
| Obrazy przypięte skrótem, a GitHub Actions numerem commita | C | [`ci.yml`](../.github/workflows/ci.yml) | przegląd |
| W CI: `pnpm audit`, podpisy rejestru, wyszukiwanie sekretów i lista komponentów (SBOM) | C | [`ci.yml`](../.github/workflows/ci.yml) | V45 |
| Mało zależności; wywołania Supabase i Resend bez dodatkowych bibliotek | P | [`storage.service.ts`](../backend/src/auctions/storage.service.ts) | przegląd |
| Ocena znanych podatności każdego komponentu | P | rozdział 7 | 26.12.2026 |

Opóźnienie 3 dni wybraliśmy dlatego, że złośliwe wersje popularnych pakietów są zwykle wykrywane i usuwane w ciągu godzin lub dni. Kosztem jest późniejsze
dostanie zwykłych poprawek; pilną poprawkę bezpieczeństwa można dopuścić wyjątkiem.

**Proponowane.** Ochrona gałęzi `main` z wymaganymi kontrolami CI. To ustawienie właściciela repozytorium, a nie kod.

### 6.4. A04: kryptografia

**Znaczenie.** Baza zawiera skróty haseł, tokeny i sekrety TOTP. Zakładamy, że może wyciec, i tak dobieramy sposób przechowywania.

**Tabela 16.** Rozwiązania dla A04

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Hasła: Argon2id | K | [`passwords.service.ts`](../backend/src/auth/passwords.service.ts) | V17 |
| Tokeny sesji i e-mail: 256 losowych bitów, w bazie tylko skrót SHA-256 | K | [`tokens.ts`](../backend/src/auth/tokens.ts) | V18 |
| Kody zapasowe: 100 losowych bitów, w bazie HMAC-SHA-256 | K | [`mfa.crypto.ts`](../backend/src/auth/mfa.crypto.ts) | VE28 |
| Sekret TOTP: AES-256-GCM z losowym wektorem początkowym | K | [`mfa.crypto.ts`](../backend/src/auth/mfa.crypto.ts) | V21 |
| Osobne klucze do szyfrowania i do kodów zapasowych, wyprowadzone przez HKDF | K | [`mfa.crypto.ts`](../backend/src/auth/mfa.crypto.ts) | VE28 |
| JWT: jedyny dozwolony algorytm to HS256, sekret co najmniej 256 bitów | K | [`auth.module.ts`](../backend/src/auth/auth.module.ts) | V07 |
| Zakaz zapisywania odpowiedzi API w pamięci podręcznej | C | [`security-headers.ts`](../backend/src/common/http/security-headers.ts) | V41 |
| Dane karty wpisywane tylko na stronie Stripe | P | [`stripe.gateway.ts`](../backend/src/payments/stripe.gateway.ts) | VX24 |
| TLS 1.2 i 1.3 oraz HSTS w konfiguracji produkcyjnej | C | [`docker-compose.prod.yml`](../docker-compose.prod.yml) | VX27 |

Tokeny mają szybki skrót, a hasła wolny, i jest to celowe. Losowego 256-bitowego tokenu nie da się zgadnąć, więc spowalnianie nic nie daje. Hasło wymyśla człowiek, dlatego każda próba
zgadywania musi być kosztowna.

**Nie dotyczy.** Porównywanie sekretów w stałym czasie we własnym kodzie: tokeny wyszukujemy po skrócie, a resztę porównują biblioteki. **Etap wdrożenia.** TLS z certyfikatem Let's Encrypt
i szyfrowanie dysku; TLS sprawdziliśmy lokalnie z urzędem certyfikacji Caddy. **Ograniczenia.** Szyfrowanie sekretu TOTP chroni przed odczytem bazy, ale nie przed kimś, kto może w niej pisać (SD33). Nie używamy
kryptografii postkwantowej (SD13).

### 6.5. A05: wstrzykiwanie

**Znaczenie.** Tekst użytkownika trafia do zapytań SQL, stron innych użytkowników, e-maili i logów. W każdym z tych miejsc mógłby zostać potraktowany jak polecenie.

**Tabela 17.** Rozwiązania dla A05

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Zapytania z parametrami; reguła lintera i test blokują metody `Unsafe` | K | [`raw-sql.spec.ts`](../backend/src/prisma/raw-sql.spec.ts), [`eslint.config.mjs`](../eslint.config.mjs) | V33 |
| Sortowanie z listy dozwolonych wartości, nigdy nazwa kolumny od klienta | K | [`auctions.dto.ts`](../backend/src/auctions/auctions.dto.ts) | V33 |
| Walidacja typu, długości i formatu; nieznane pola są odrzucane | K | [`app.module.ts`](../backend/src/app.module.ts) | VX17 |
| Opisy jako zwykły tekst; React zamienia znaki specjalne, a wstawianie HTML jest zakazane | K | [`eslint.config.mjs`](../eslint.config.mjs) | V32 |
| CSP z jednorazową wartością `nonce`, bez `unsafe-inline` | C | [`csp.ts`](../frontend/lib/csp.ts) | V41 |
| Zamiana znaków specjalnych w szablonach e-maili | K | [`mail.templates.ts`](../backend/src/mail/mail.templates.ts) | test jednostkowy |
| Logi w JSON, wartości od użytkownika jako osobne pola | K | [`logger.options.ts`](../backend/src/common/logging/logger.options.ts) | przegląd |
| Procedury administratora serwera przyjmują tylko UUID | C | [`11-scenariusz-wdrozenia.md`](11-scenariusz-wdrozenia.md) | VX27 |

**Nie dotyczy.** Wstrzykiwanie poleceń systemowych: kod aplikacji nie uruchamia programów (brak `child_process`). LDAP, XPath i bazy NoSQL: nie używamy ich.

### 6.6. A06: projekt

**Znaczenie.** Błędu w regułach aukcji nie naprawi poprawny kod. Tu trafiają zagrożenia typowe dla naszego tematu: oferta w ostatniej sekundzie, podbijanie ceny z drugiego konta i dwie
oferty przyjęte za tę samą cenę.

**Tabela 18.** Rozwiązania dla A06

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Model zagrożeń powstał przed kodem i był poprawiany z każdą funkcją | P | [`07-model-zagrozen.md`](07-model-zagrozen.md) | przegląd |
| Minimalne i maksymalne przebicie, zakaz przebijania siebie | P | [`bid-rules.ts`](../backend/src/bids/bid-rules.ts) | V22, VE05 |
| Oferta w ostatnich 2 minutach przedłuża aukcję | P | [`bid-rules.ts`](../backend/src/bids/bid-rules.ts) | V23 |
| Oferta w transakcji z blokadą wiersza, z czasem bazy | P, K | [`place-bid.ts`](../backend/src/bids/place-bid.ts) | V24, VE01, VE22 |
| Zamknięcie aukcji można bezpiecznie powtórzyć | P | [`auction-closing.service.ts`](../backend/src/payments/auction-closing.service.ts) | V25, VE02 |
| Wykrywanie podejrzanych ofert i zgłoszenia użytkowników | P, K | [`suspicious-bids.service.ts`](../backend/src/bids/suspicious-bids.service.ts) | VX21, VE41 |
| Edycja ogłoszenia tylko do pierwszej oferty, z historią zmian | P | [`editable-auction.ts`](../backend/src/auctions/editable-auction.ts) | VX07 |
| Weryfikacja hodowcy i unikalny numer obrączki | P | [`breeder-applications.service.ts`](../backend/src/breeder-applications/breeder-applications.service.ts) | VE33, VX07 |
| Zdjęcie rozpoznawane po zawartości i kodowane od nowa | P, K | [`image.ts`](../backend/src/auctions/image.ts) | V29, V30, V31 |
| Płatność potwierdza tylko podpisany webhook, a kwotę podaje serwer | P | [`stripe-webhook.service.ts`](../backend/src/payments/stripe-webhook.service.ts) | V26, V28 |
| Limity połączeń i wiadomości WebSocket | K | [`realtime.adapter.ts`](../backend/src/realtime/realtime.adapter.ts) | VX10, V42 |

**Ograniczenie.** Wykrywanie podbijania ceny wskazuje administratorowi podejrzane pary kont, ale nie dowodzi oszustwa. Osoba z dwoma kontami, dwoma adresami e-mail i dwoma łączami może pozostać
niezauważona. Dlatego T10 ma po zabezpieczeniach nadal ryzyko 4.

### 6.7. A07: uwierzytelnianie

**Znaczenie.** Przejęte konto kupującego pozwala składać wiążące oferty, a przejęte konto administratora daje władzę nad platformą.

**Tabela 19.** Rozwiązania dla A07

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| TOTP: obowiązkowe dla administratora, dostępne dla każdego | P, K | [`mfa.service.ts`](../backend/src/auth/mfa.service.ts) | V20, VE31 |
| Jednorazowość kodów TOTP i kodów zapasowych | K | [`mfa.service.ts`](../backend/src/auth/mfa.service.ts) | VE03, VE28 |
| Hasło 12-128 znaków, spoza listy 10 tysięcy popularnych | K | [`password-policy.ts`](../backend/src/auth/password-policy.ts) | V16 |
| Ta sama odpowiedź dla konta istniejącego i nieistniejącego | K | [`auth.service.ts`](../backend/src/auth/auth.service.ts) | V13, V14 |
| Limit na adres IP i czasowa blokada konta, odporna na próby równoległe | K, C | [`lockout.service.ts`](../backend/src/auth/lockout.service.ts) | V15, VE04, VE30 |
| Krótki token dostępowy, jednorazowy token odświeżania | K | [`sessions.service.ts`](../backend/src/auth/sessions.service.ts) | V09, VE03, VE20 |
| Unieważnienie sesji po wylogowaniu, zmianie hasła i blokadzie | K | [`sessions.service.ts`](../backend/src/auth/sessions.service.ts) | V08, V10, VE29 |
| Potwierdzenie e-maila przed pierwszym logowaniem | P | [`auth.service.ts`](../backend/src/auth/auth.service.ts) | V13, V18 |
| Ponowne hasło przy zmianie hasła i ustawień MFA | K | [`step-up.service.ts`](../backend/src/auth/step-up.service.ts) | VE12, VE34 |
| E-mail do właściciela po blokadzie, zmianie hasła i zmianie MFA | K | [`mail.templates.ts`](../backend/src/mail/mail.templates.ts) | V10, VE29 |

Zgodnie z zaleceniami NIST SP 800-63B nie wymuszamy okresowej zmiany hasła ani znaków specjalnych. Takie reguły skłaniają do przewidywalnych haseł, na przykład ze zmienianą cyfrą na końcu.

**Proponowane.** Sprawdzanie haseł w bazie znanych wycieków (SD05). **Ograniczenia.** Czasową blokadą konta można dokuczać właścicielowi (rozdział 5.2). Lista popularnych haseł zawiera
niewiele haseł o długości co najmniej 12 znaków, więc przed słabym hasłem chroni głównie minimalna długość (SD26).

### 6.8. A08: integralność oprogramowania i danych

**Znaczenie.** Webhook Stripe jest publicznym adresem, który zmienia status płatności. Gdyby przyjmował niepodpisane dane, każdy mógłby „zapłacić” za ptaka jednym żądaniem.

**Tabela 20.** Rozwiązania dla A08

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Podpis webhooka sprawdzany na niezmienionej treści, z limitem czasu | K | [`stripe.gateway.ts`](../backend/src/payments/stripe.gateway.ts) | V26 |
| Powtórzone zdarzenie nie działa drugi raz; kwota i waluta muszą się zgadzać z bazą | K | [`stripe-webhook.service.ts`](../backend/src/payments/stripe-webhook.service.ts) | V27, V28 |
| Nadmiarowe pola w żądaniu (na przykład `role`) powodują odrzucenie | K | [`app.module.ts`](../backend/src/app.module.ts) | V04 |
| Skrypty i fonty tylko z własnej domeny | C | [`csp.ts`](../frontend/lib/csp.ts) | V41 |
| Kopia bazy sprawdzana w całości przed odtworzeniem; odtworzenie do nowej bazy | C | [`11-scenariusz-wdrozenia.md`](11-scenariusz-wdrozenia.md) | VX27 |

**Nie dotyczy.** Deserializacja niezaufanych obiektów: używamy tylko `JSON.parse`, który nie uruchamia kodu. **Proponowane.** Ochrona gałęzi `main` i podpisywanie obrazów kontenerów.

### 6.9. A09: dziennik i alerty

**Znaczenie.** Po sporze o aukcję administrator musi ustalić, kto, kiedy i skąd składał oferty. Po ataku trzeba wiedzieć, których kont dotyczył.

**Tabela 21.** Rozwiązania dla A09

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Dziennik zdarzeń w bazie: typ, poziom, użytkownik, adres IP, identyfikator żądania | K | [`security-events.service.ts`](../backend/src/security-events/security-events.service.ts) | VE18, V37 |
| Aplikacja może tylko dopisywać; zmianę i usunięcie blokuje baza | C | [`database-roles.e2e-spec.ts`](../backend/test/database-roles.e2e-spec.ts) | V36, VX11 |
| Hasła, tokeny i ciasteczka usuwane z logów | K, C | [`logger.options.ts`](../backend/src/common/logging/logger.options.ts) | V35 |
| E-mail do administratorów przy zdarzeniu o poziomie `HIGH` | K | [`security-alerts.service.ts`](../backend/src/security-events/security-alerts.service.ts) | VE43 |
| Przeglądanie dziennika z filtrami w panelu | K | [`security-log.service.ts`](../backend/src/security-events/security-log.service.ts) | VX26 |
| Ten sam identyfikator żądania w odpowiedzi z błędem, logu i dzienniku | K | [`request-id.ts`](../backend/src/common/http/request-id.ts) | V34 |

Zapisujemy logowania i ich niepowodzenia, zmiany haseł i MFA, odmowy dostępu, odrzucone i podejrzane oferty, błędne podpisy webhooka, niezgodności płatności oraz każdą decyzję administratora.

**Etap wdrożenia.** Skrypt usuwający zdarzenia po 90 dniach działa, ale na serwerze trzeba go dodać do harmonogramu (SD16). **Proponowane.** Centralny system logów (SD10).

### 6.10. A10: sytuacje wyjątkowe

**Znaczenie.** Operacja przerwana w połowie mogłaby zapisać ofertę bez zmiany ceny albo płatność bez zmiany stanu aukcji. Błąd podczas kontroli nie może oznaczać zgody.

**Tabela 22.** Rozwiązania dla A10

| Rozwiązanie | Rodzaj | Kod | Test |
|------------------------------|-----|------------------|--------|
| Wspólna obsługa wyjątków: ogólny komunikat i identyfikator żądania | K | [`all-exceptions.filter.ts`](../backend/src/common/errors/all-exceptions.filter.ts) | V34 |
| Błąd konfiguracji zatrzymuje start, a błąd weryfikacji oznacza odmowę | K | [`app-config.ts`](../backend/src/config/app-config.ts) | V38, V21 |
| Oferta, zamknięcie i webhook zapisują się w całości albo wcale | K | [`locking-transaction.ts`](../backend/src/prisma/locking-transaction.ts) | V24, V27, VE22 |
| Limit czasu wywołań Stripe, Resend i Supabase; wywołania poza transakcją | K | [`stripe.gateway.ts`](../backend/src/payments/stripe.gateway.ts) | VE09, VE14, VE37 |
| Limity rozmiaru żądania, pliku i liczby pikseli | C | [`image.ts`](../backend/src/auctions/image.ts) | V31, VE24 |
| Brakujące lub błędne parametry dają 400, a nie 500 | K | [`validation-exception.factory.ts`](../backend/src/common/errors/validation-exception.factory.ts) | test API |
| Nieobsłużony wyjątek kończy proces, a Docker uruchamia go od nowa | K | [`main.ts`](../backend/src/main.ts) | brak testu |

Gdy nie uda się zapisać zdarzenia o udanym logowaniu albo innej zmianie konta, cofa się cała operacja. Ostatni wiersz tabeli sprawdziliśmy tylko przeglądem kodu.

### 6.11. Zagrożenia spoza Top 10

**Tabela 23.** Zagrożenia spoza OWASP Top 10

| Zagrożenie | Źródło | Rozwiązanie |
|------------------|------------|------------------------------|
| Automaty licytujące i oferty w ostatniej sekundzie | API Security API6:2023 | przedłużanie aukcji, minimalne przebicie, limity, wykrywanie podejrzanych ofert |
| Zbytnie zaufanie do odpowiedzi usług zewnętrznych | API10:2023 | podpis, porównanie kwoty, limity czasu, sprawdzanie odpowiedzi |
| Wyczerpanie płatnych limitów poczty i magazynu | API4:2023 | limity rejestracji, resetu hasła, wysyłki e-maili i zdjęć |
| Zapomniane trasy API | API9:2023 | test porównujący trasy z dokumentacją (V40), jedna wersja API |
| Naruszenie prywatności (RODO) | dziedzina | pseudonimy zamiast nazwisk, usuwanie danych EXIF (w tym lokalizacji) ze zdjęć, retencja dziennika |
| Oszustwa sprzedażowe i podbijanie ceny | dziedzina | weryfikacja hodowców, zgłoszenia, moderacja |
| Osadzenie naszej strony w cudzej (clickjacking) | ASVS | `frame-ancestors 'none'` |

## 7. Komponenty i znane podatności

### 7.1. Wykaz komponentów

Tabela zawiera komponenty, które działają w aplikacji albo ją budują, oraz zależności pośrednie na drodze żądania. Pełny wykaz ze skrótami obrazów i narzędziami CI jest w
[`10-komponenty-i-cve.md`](10-komponenty-i-cve.md), a dokładne wersje wszystkich 858 pakietów npm w [`pnpm-lock.yaml`](../pnpm-lock.yaml).

**Tabela 24.** Komponenty i wersje (stan na 26 grudnia 2026)

| Warstwa | Komponent i wersja | Rola |
|----------|------------------------------|------------------------|
| Środowisko | Node.js 24.24.0, pnpm 12.30.1, Docker Engine 27.5.1, Compose 2.32.4 | uruchamianie i instalacja |
| Infrastruktura | PostgreSQL 18.7, Caddy 2.11.9 | baza danych, reverse proxy i TLS |
| Backend | NestJS 12.7.3 (`websockets` 12.7.6, `jwt` 12.0.5, `throttler` 6.8.0, `swagger` 12.1.3), Socket.IO 4.8.4 | API, tokeny, limity, dokumentacja, aktualizacje na żywo |
| Backend: dane | Prisma 7.9.1, pg 8.23.1, class-validator 0.15.1, class-transformer 0.5.1 | dostęp do bazy, walidacja |
| Backend: bezpieczeństwo | argon2 0.45.3, otplib 13.6.0, qrcode 1.5.4, helmet 9.0.0, cookie-parser 1.4.7 | hasła, TOTP, nagłówki, ciasteczka |
| Backend: pozostałe | stripe 23.4.0, sharp 0.35.6, nestjs-pino 5.3.2, pino 10.4.0 | płatności, zdjęcia, logi |
| Zależności pośrednie | express 5.3.0, multer 2.5.0, jsonwebtoken 9.0.3, ws 8.23.4, engine.io 6.6.13, validator 13.15.35 | obsługa żądań, plików i tokenów |
| Frontend | Next.js 16.5.3, React 19.3.1, socket.io-client 4.8.4, Tailwind CSS 4.3.5 | interfejs |
| Narzędzia | TypeScript 6.0.3, ESLint 10.17.0, Jest 30.5.2, supertest 7.3.2 | budowanie, reguły, testy |
| Tylko lokalnie | Mailpit 1.35.1, Stripe CLI 1.57.0 | przechwytywanie poczty, przekazywanie webhooków |
| Usługi zewnętrzne | Stripe (tryb testowy), Supabase Storage, Resend | płatności, zdjęcia, poczta |

### 7.2. Sposób sprawdzenia

Podatności sprawdziliśmy 26 grudnia 2026 w kilku źródłach, bo żadne nie jest kompletne: w bazie GitHub Advisory (GHSA), NVD, OSV, bazie podatności Go oraz w komunikatach producentów.
Do tego uruchomiliśmy `pnpm audit`, OSV i skaner obrazów Trivy.

Dla każdej podatności odpowiadamy na dwa pytania. Czy nasza wersja zawiera podatny kod? Jeśli tak, czy używamy go w sposób, który da się wykorzystać? Oceny wynikają z porównania wersji i
przeglądu kodu. Nie próbowaliśmy przeprowadzać ataków.

**Tabela 25.** Wyniki narzędzi

| Narzędzie | Wynik | Ocena |
|------------------|------------------------|------------------------------|
| `pnpm audit --prod` | 0 podatności | zależności działającej aplikacji bez znanych podatności |
| `pnpm audit`, OSV | 9 (4 wysokie, 5 średnich) w 858 pakietach | tylko narzędzia: Prisma CLI, Jest, ESLint; nie przetwarzają żądań użytkowników |
| Podpisy rejestru npm | 858 z 858 poprawnych | pakiety pochodzą z rejestru npm |
| Trivy, obrazy backendu i frontendu | 0 podatności w pakietach npm; wcześniej 29 | pomogło usunięcie npm i innych zbędnych narzędzi z obrazów |
| Trivy, obraz migracji | 9; wcześniej 34 | te same narzędzia Prisma; kontener działa tylko podczas wdrożenia |
| Trivy, obraz PostgreSQL | 66 w programie `gosu` | program nie jest używany, bo kontener od początku działa bez roota |

### 7.3. Podatności, które nas dotyczą

Dotyczą nas dwie podatności. Obie są w bibliotekach języka Go, z którymi zbudowano oficjalny obraz Caddy, i obie zagrażają tylko dostępności.

**Tabela 26.** Podatności dotyczące GołąbEx

| Podatność | Dlaczego nas dotyczy | Skutek |
|------------------|------------------------------|------------------|
| [CVE-2026-97054](https://pkg.go.dev/vuln/GO-2026-6859): wyścig w serwerze HTTP/1 z limitem rozmiaru żądania | Caddy ogranicza u nas rozmiar żądania właśnie tym mechanizmem | serwer może się zatrzymać do czasu restartu |
| [CVE-2026-97044](https://pkg.go.dev/vuln/GO-2026-7051): kosztowna zamiana długich nazw hosta w Unicode | Caddy zamienia nazwę podczas nawiązywania połączenia TLS, zanim zadziałają limity aplikacji | nadmierne użycie procesora |

**Decyzja.** Lokalnie akceptujemy ryzyko, bo Caddy słucha tylko na adresie `127.0.0.1`. Przed publicznym wdrożeniem trzeba je usunąć (SD31). 26 grudnia 2026 nie było jeszcze oficjalnego obrazu Caddy
zbudowanego z poprawionym Go (1.27.5) i biblioteką `golang.org/x/net` (0.64.0). Jeśli się nie pojawi, trzeba będzie zbudować Caddy samodzielnie. Limitu rozmiaru żądania nie usuwamy, bo chroni przed innym, łatwiejszym
atakiem.

### 7.4. Podatności, które nas nie dotyczą

Tabela pokazuje przykłady, w których ocena wymagała zastanowienia. Pozostałe są w [`10-komponenty-i-cve.md`](10-komponenty-i-cve.md).

**Tabela 27.** Wybrane podatności ocenione jako niedotyczące GołąbEx

| Podatność | Komponent | Uzasadnienie |
|------------------|------------|------------------------------|
| [CVE-2025-55182](https://github.com/advisories/GHSA-fv66-9v8q-g76r) (React2Shell): zdalne wykonanie kodu | React, Next.js | poprawione w Next.js 16.0.7, mamy 16.5.3 |
| [CVE-2025-29927](https://github.com/advisories/GHSA-f82v-jwr5-mffw): ominięcie middleware | Next.js | poprawione w 15.2.3; poza tym frontend nie decyduje o uprawnieniach, robi to API |
| [CVE-2026-126187](https://github.com/advisories/GHSA-xqc2-xf4c-x3h3): zdalne wykonanie kodu | React wbudowany w Next.js | Next.js ma własną kopię React, więc sama wersja pakietu `react` nie wystarcza; porównaliśmy commity i kopia zawiera poprawkę |
| [CVE-2026-96889](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw): zdalne wykonanie kodu przy optymalizacji obrazów | Next.js | wersja z poprawką, a optymalizacja obrazów jest u nas wyłączona |
| [CVE-2025-65945](https://github.com/advisories/GHSA-869p-cjfg-cm3x): błędna weryfikacja podpisu HMAC | jws | używamy HS256, więc decyduje sama wersja; mamy pierwszą poprawioną, 4.0.1 |
| [CVE-2022-23540](https://github.com/advisories/GHSA-qwph-4952-7xr6): niebezpieczny algorytm domyślny | jsonwebtoken | wersja z poprawką, a algorytm jest podany jawnie |
| [CVE-2026-113872](https://github.com/advisories/GHSA-q7qp-rjg7-q26m): odmowa usługi przy wysyłaniu pliku | multer | mamy pierwszą poprawioną wersję, 2.5.0 |
| [CVE-2023-4863](https://github.com/advisories/GHSA-54xq-cgqr-rpm3): przepełnienie pamięci przy dekodowaniu WebP | sharp (libwebp) | mamy libwebp 1.6.0, poprawka była w 1.3.2; zdjęcia dekoduje kontener bez uprawnień |
| [CVE-2026-116322](https://www.postgresql.org/support/security/CVE-2026-116322/): blokada serwera bez logowania | PostgreSQL | poprawione w 18.7, której używamy; baza nie jest dostępna z internetu |

Dwa identyfikatory znalezione w starszych opracowaniach pominęliśmy, bo NVD je odrzuciło: CVE-2022-23529 i CVE-2025-66478.

**Ograniczenia analizy.** Wynik jest prawdziwy na dzień sprawdzenia. Baza GHSA nie zawierała wtedy ośmiu ostrzeżeń dla Next.js z 15 grudnia 2026, które opublikował producent, dlatego samo `pnpm audit` nie wystarcza. Trivy nie rozpoznaje
wersji Caddy, więc Caddy sprawdziliśmy ręcznie.

## 8. Weryfikacja zabezpieczeń

Zabezpieczenie uznajemy za zrealizowane dopiero wtedy, gdy umiemy pokazać, że odrzuca niedozwolone działanie. Dlatego większość testów sprawdza odmowy: cudze zasoby, złą rolę,
wygasły token, sfałszowany podpis, ofertę po czasie.

### 8.1. Metody

**Tabela 28.** Metody weryfikacji i ich wyniki

| Metoda | Zakres | Wynik |
|------------------|------------------------------|------------------|
| Testy jednostkowe backendu | reguły licytacji, kryptografia, walidacja konfiguracji | 264 z 264 |
| Testy API (e2e) | prawdziwe żądania HTTP i WebSocket, prawdziwy PostgreSQL | 464 z 464 |
| Testy logiki frontendu | przekierowania, ponawianie żądań, formatowanie | 181 z 181 |
| Testy skryptów | generowanie konfiguracji, skanowanie plików | 45, w tym 1 pominięty w systemie Windows |
| GitHub Actions | wszystkie powyższe, analiza statyczna, zależności, sekrety, obrazy | [7 z 7 zadań](https://github.com/JudiJudi6/golabex/actions/runs/51970636932) na opisywanym commicie |
| Testy w przeglądarce | pełne ścieżki użytkownika, konsola, CSP, próby XSS | usterki poprawione albo opisane jako dług |
| Przeglądy kodu | zmiany związane z bezpieczeństwem | rozdział 8.4 |
| Próby ręczne | konfiguracja produkcyjna, kopie zapasowe, konto testowe Stripe | rozdziały 8.5 i 9.6 |

Testy API nie łączą się z usługami zewnętrznymi. Stripe, Resend i Supabase są zastąpione atrapami, ale podpis webhooka sprawdza prawdziwa funkcja biblioteki Stripe. Testy działają z włączonymi limitami żądań.

### 8.2. Najważniejsze testy

Cała macierz, z nazwą pliku dla każdego wiersza, jest w [`12-weryfikacja.md`](12-weryfikacja.md).

**Tabela 29.** Wybrane wiersze macierzy weryfikacji

| ID | Próba | Oczekiwany i uzyskany wynik |
|-----|------------------------------|------------------------------|
| V03 | użytkownik odczytuje lub zmienia cudzą aukcję albo płatność | 404, stan bez zmian |
| V07 | token bez podpisu, z obcym sekretem, z innym odbiorcą, wygasły | 401 |
| V09 | ponowne użycie zużytego tokenu odświeżania | 401, unieważniona sesja, zdarzenie w dzienniku |
| V11 | żądanie z obcym `Origin` albo jako `text/plain` | 403 albo 415 |
| V24 | 20 użytkowników licytuje jednocześnie | cena i licznik zgodne z ofertami w bazie |
| V26 | webhook bez podpisu, ze złym lub starym podpisem, ze zmienioną treścią | 400, płatność bez zmian |
| V27 | to samo zdarzenie Stripe wysłane pięć razy równolegle i raz później | jedna zmiana, jeden e-mail |
| V28 | podpisane zdarzenie z inną kwotą lub walutą | płatność bez zmian, zdarzenie `HIGH` |
| V29 | HTML, SVG i PDF podpisane jako JPEG | 415 |
| V30 | zdjęcie ze współrzędnymi GPS | zapisany plik bez metadanych |
| VE01 | oferta czekała na blokadę i dostała ją po końcu aukcji | 409 `AUCTION_ENDED` |
| VE03 | równoczesne użycie jednorazowego tokenu lub kodu | dokładnie jeden sukces |
| VE30 | 20 równoległych prób zgadnięcia hasła z różnych adresów | dokładnie 5 ocenionych prób |
| VE31 | kupujący, hodowca i administrator bez MFA na trasach administratora | 403 |
| VX11 | konto bazy aplikacji zmienia ofertę albo usuwa zdarzenie z dziennika | odmowa bazy danych |
| VX16 | porównanie ról wszystkich tras z dokumentacją | pełna zgodność |

Test mógłby przechodzić także wtedy, gdy niczego nie sprawdza. Dlatego przy wybranych zabezpieczeniach usunęliśmy je na próbę. Bez `FOR UPDATE` nie przechodzi test V24, bez warunku właściciela test V03, a bez deklaracji
ról test VX16.

### 8.3. Pomiar czasu odpowiedzi

Jednakowy komunikat nie wystarcza, jeśli serwer odpowiada wolniej dla istniejącego konta. Zmierzyliśmy to przed wprowadzeniem minimalnego czasu odpowiedzi 300 ms i po nim.
„Trafność” mówi, jak często da się poprawnie odgadnąć po samym czasie, czy konto istnieje; 50% to zgadywanie losowe.

**Tabela 30.** Mediana czasu odpowiedzi dla konta istniejącego i nieistniejącego

| Operacja | Przed: istnieje / nie istnieje | Trafność | Po: istnieje / nie istnieje | Trafność |
|------------------|------------------|--------|------------------|--------|
| Nieudane logowanie | 33,0 / 27,7 ms | 69% | 308,9 / 307,6 ms | 50% |
| Reset hasła | 14,8 / 4,4 ms | 99,8% | 309,9 / 308,0 ms | 56% |
| Rejestracja | 31,3 / 44,5 ms | 91% | 308,3 / 308,7 ms | 50% |

Po zmianie wykonaliśmy 120 par pomiarów dla logowania i po 60 dla pozostałych operacji. Przy 60 parach błąd wynosi około 5 punktów procentowych, więc 56% nie różni się istotnie od zgadywania. Mierzyliśmy na
nieobciążonym komputerze.

### 8.4. Przeglądy kodu

Zmiany w logowaniu, uprawnieniach, ofertach, płatnościach i plikach przeglądaliśmy pod kątem błędów oraz osobno pod kątem bezpieczeństwa. Na końcu backend i frontend sprawdziły jeszcze dwie niezależne sesje asystenta AI, które
nie brały udziału w pisaniu i mogły tylko czytać. To nie zastępuje testu penetracyjnego wykonanego przez człowieka.

Sesje zgłosiły 15 problemów. Po poprawkach powtórzyły przegląd i znalazły 8 kolejnych, a następnie 4. Wszystkie poprawiliśmy. Najważniejsze:

**Tabela 31.** Wybrane błędy znalezione w końcowym przeglądzie

| Błąd | Możliwy skutek | Poprawka |
|------------------------|------------------------|------------------------|
| Dla jednej płatności mogły istnieć dwie sesje Stripe | kupujący mógł zapłacić dwa razy | nowa sesja dopiero po wygaszeniu poprzedniej |
| Parametr `next` po logowaniu przyjmował adres `/..//` | przekierowanie na obcą stronę | ścisłe sprawdzanie ścieżki |
| Prośby obcej osoby unieważniały kolejne linki do resetu | właściciel nie mógł odzyskać konta | osobne limity, działający link nie jest unieważniany |
| Logowanie zdradzało, że adres czeka na potwierdzenie | wykrywanie istniejących kont | ta sama odpowiedź 401 |
| Limity liczyły każdy adres IPv6 osobno | obejście limitu z jednej sieci | wspólny limit dla prefiksu /64 |

### 8.5. Próba z prawdziwym Stripe

Pełną płatność sprawdziliśmy na koncie testowym Stripe, z kartą testową `4242 4242 4242 4242`. Webhook z prawidłowym podpisem oznaczył aukcję jako opłaconą, sfałszowany podpis dostał 400, a płatność po terminie została
wygaszona. Nie sprawdziliśmy na żywo karty odrzuconej,
potwierdzenia 3-D Secure ani zapłaty po terminie. Dwa pierwsze przypadki obsługuje strona Stripe, a trzeci sprawdza test z atrapą (VE06).

### 8.6. Czego weryfikacja nie obejmuje

- Nie było testu penetracyjnego ani automatycznego skanu działającej aplikacji (DAST) (SD14).
- Aplikacja nie działała na publicznym serwerze, więc nie sprawdziliśmy prawdziwego certyfikatu, ochrony przed atakiem z internetu ani wysyłki przez Resend.
- Nie wykonaliśmy testów obciążeniowych. Współbieżność sprawdziliśmy dla 20 jednoczesnych ofert.

## 9. Scenariusz wdrożenia produkcyjnego

Aplikacja działa tylko lokalnie. Ten rozdział opisuje, jak wdrożylibyśmy ją publicznie. Konfiguracja produkcyjna ([`docker-compose.prod.yml`](../docker-compose.prod.yml)) istnieje i została uruchomiona lokalnie; elementy
zależne od prawdziwego serwera są oznaczone jako proponowane. Gotowe polecenia są w [`11-scenariusz-wdrozenia.md`](11-scenariusz-wdrozenia.md).

### 9.1. Infrastruktura i rozmieszczenie

Wybieramy jedną maszynę wirtualną w Unii Europejskiej z Docker Compose. Przy tej skali prostota jest zaletą także dla bezpieczeństwa: jest mniej elementów do skonfigurowania i aktualizowania, a lokalnie i w produkcji działa ten sam
opis kontenerów. Ceną jest pojedynczy punkt awarii.

![Rysunek 10. Rozmieszczenie komponentów w środowisku produkcyjnym](diagrams/wdrozenie.png){width=15cm}

**Tabela 32.** Elementy infrastruktury

| Element | Rozwiązanie | Status |
|------------------|------------------------------|------------|
| Serwer | maszyna wirtualna, 4 vCPU, 8 GB RAM, dysk SSD, Ubuntu Server 24.04 LTS | proponowane |
| Uruchomienie | Docker Compose: plik podstawowy i nadpisanie produkcyjne | zrealizowane |
| TLS | Caddy: automatyczny certyfikat, TLS 1.2 i 1.3, przekierowanie na HTTPS, HSTS na rok | zrealizowane, sprawdzone z lokalnym certyfikatem |
| Baza danych | PostgreSQL w kontenerze, na szyfrowanym dysku | kontener zrealizowany, szyfrowanie proponowane |
| Kopie zapasowe | co noc, szyfrowane kluczem publicznym, przechowywane 30 dni | polecenia zrealizowane, kopia poza serwerem proponowana |
| Monitoring | zewnętrzne sprawdzanie dostępności, metryki, eksport logów | proponowane |
| Ochrona przed zalewem żądań | Cloudflare przed serwerem | proponowane |

### 9.2. Sieć

**Tabela 33.** Dozwolony ruch sieciowy

| Ruch | Zasada |
|------------------------|------------------------------|
| Internet → port 443 | dozwolony, kończy się w Caddy |
| Internet → port 80 | tylko przekierowanie na HTTPS i wydanie certyfikatu |
| Internet → SSH | zabroniony; administrator łączy się przez VPN kluczem, bez hasła i bez konta root |
| Caddy → backend, Caddy → frontend | osobne sieci; frontend nie widzi backendu ani bazy |
| Backend → baza | sieć wewnętrzna bez dostępu do internetu |
| Backend → Stripe, Supabase, Resend | wychodzące HTTPS |

Uwzględniamy dwie pułapki. Docker otwiera opublikowane porty z pominięciem zapory UFW, dlatego dostęp musi ograniczać zapora dostawcy serwera. Cloudflare wymaga z kolei zmiany
konfiguracji Caddy, bo inaczej wszyscy użytkownicy mieliby dla aplikacji jeden adres IP, a więc wspólny limit logowania.

### 9.3. Konfiguracja produkcyjna i ochrona infrastruktury

- Swagger, konta przykładowe i lokalna skrzynka pocztowa są wyłączone i nie da się ich włączyć zmienną środowiskową.
- Brak którejkolwiek z 16 wymaganych zmiennych zatrzymuje uruchomienie. Sekrety są inne niż lokalne, a plik `.env` może czytać tylko root.
- Klucze Stripe do prawdziwych płatności są odrzucane. Ich dopuszczenie wymagałoby osobnej decyzji i zmiany w kodzie.
- Kontenery działają bez roota i z systemem plików tylko do odczytu, mają limity pamięci, procesora i liczby procesów oraz ograniczony rozmiar logów. Wyjątkiem jest jednorazowy kontener bez sieci, który ustawia właściciela katalogu Caddy.
- Migracje wykonuje osobny kontener z własnym kontem bazy. Backend nie zna jego hasła.
- Klucz szyfrujący sekrety TOTP trzeba przechowywać także poza serwerem i osobno od kopii bazy. Bez niego odtworzona baza nie pozwoli zalogować się kontom z MFA, a przechowywany razem z kopią odsłoniłby ich sekrety.

### 9.4. Administrowanie i utrzymanie

**Aktualizacja.** Administrator robi kopię bazy, buduje nowe obrazy i uruchamia migrację, gdy stara wersja jeszcze działa. Dopiero po udanej migracji podmienia kontenery; przerwa trwała w próbie około 15 sekund. Powrót do poprzedniej wersji używa starych
obrazów, ale nie cofa migracji, więc migracje muszą być zgodne z poprzednią wersją aplikacji. Krytyczne poprawki bezpieczeństwa instalujemy w 48 godzin, a wysokie w 7 dni.

**Kopie zapasowe.** Serwer ma tylko klucz publiczny, dlatego ktoś, kto przejmie serwer, nie odszyfruje starych kopii. Kopię odtwarzamy do nowej bazy obok działającej, więc uszkodzony plik nie zniszczy danych. Odtworzenie unieważnia
wszystkie sesje, a administrator powtarza blokady kont i aukcji wykonane po zrobieniu kopii. Bez tego kroku zablokowany oszust odzyskałby dostęp razem ze starą bazą.

**Sekrety.** Klucz podpisujący tokeny zmieniamy co 90 dni i po incydencie, a klucze usług zewnętrznych po incydencie i po zmianie składu zespołu.

### 9.5. Awarie i incydenty

Plan opiera się na NIST SP 800-61: przygotowanie, wykrycie, ograniczenie skutków, usunięcie przyczyny, odtworzenie i wnioski.

**Tabela 34.** Postępowanie w wybranych sytuacjach

| Sytuacja | Wykrycie | Pierwsze działania |
|------------------|------------------|------------------------------|
| Przejęte konto użytkownika | ponowne użycie tokenu, zgłoszenie | blokada konta, reset hasła, przegląd ofert |
| Przejęte konto administratora | alert e-mail | blokada konta, wylogowanie wszystkich, zmiana klucza tokenów, przegląd decyzji administratora |
| Wyciek bazy | anomalie, zgłoszenie z zewnątrz | ocena zakresu, wylogowanie wszystkich, zmiana sekretów, zgłoszenie do Prezesa UODO w 72 godziny (art. 33 RODO), powiadomienie użytkowników |
| Wyciek klucza usługi | skan sekretów, alert dostawcy | natychmiastowa wymiana klucza, przegląd logów dostawcy |
| Fałszywe webhooki | zdarzenia o błędnym podpisie | zmiana sekretu webhooka, porównanie płatności z panelem Stripe |
| Awaria serwera | monitoring | nowa maszyna, odtworzenie kopii |
| Krytyczna podatność w zależności | Dependabot, komunikaty producentów | ocena, przyspieszona poprawka, w razie potrzeby wyłączenie funkcji |

Po awarii serwera tracimy dane najwyżej z ostatniej doby (RPO 24 godziny). Czas odtworzenia szacujemy na 2-4 godziny, ale go nie zmierzyliśmy.

### 9.6. Wynik próby lokalnej

Uruchomiliśmy konfigurację produkcyjną lokalnie, z certyfikatem wydanym przez lokalny urząd Caddy i zastępczymi kluczami usług. Polecenia z procedur wykonaliśmy w kontenerze Linux.

**Tabela 35.** Wyniki lokalnej próby wdrożenia

| Sprawdzenie | Wynik |
|------------------------|------------------------------|
| HTTPS | HTTP przekierowuje na HTTPS; TLS 1.0 i 1.1 odrzucone; HSTS obecne |
| Porty | publikuje je tylko Caddy |
| Brak zmiennej | każda z 16 zatrzymuje uruchomienie |
| Podrobiony nagłówek `X-Forwarded-For` | ignorowany, limit logowania działa |
| Uszkodzona kopia bazy | odtwarzanie zatrzymuje się, działająca baza bez zmian |
| Dobra kopia bazy | te same klucze, indeksy i uprawnienia; żadna sesja nie jest ważna |
| Nieudana migracja | stara wersja działa dalej |
| Usuwanie starych zdarzeń z dziennika | 60 000 usuniętych przy 25 225 równoczesnych zapisach bez błędu |

Próba miała wartość: znalazła błędy, których nie pokazały testy. Nieudana migracja początkowo wyłączała stronę, a domena podana z numerem portu powodowała działanie bez HTTPS. Oba poprawiliśmy.

**Nie sprawdziliśmy:** prawdziwej domeny i certyfikatu Let's Encrypt, wysyłki przez Resend, webhooka Stripe na publiczny adres, prawdziwego serwera Linux z zaporą, kopii poza serwerem, szyfrowania dysku ani czasu odtworzenia.

### 9.7. Zagrożenia samego wdrożenia

**Tabela 36.** Zagrożenia związane z proponowanym wdrożeniem

| Zagrożenie | Skutek | Ocena i ograniczenie |
|------------------|------------------|------------------------------|
| Jedna maszyna | awaria przerywa trwające aukcje | akceptowane przy tej skali; dalej: druga maszyna i zarządzana baza |
| Brak ochrony przed zalewem żądań | przeciążenie serwera | limity w Caddy i aplikacji; docelowo Cloudflare |
| Zależność od Stripe, Resend i Supabase | brak płatności, poczty lub zdjęć | oferty i wyniki są w naszej bazie, a usługi zewnętrzne nie decydują o wyniku licytacji |
| Baza na tej samej maszynie | przejęcie maszyny daje dostęp do bazy | osobne sieci i konta bazy, sekrety TOTP zaszyfrowane |
| Ręczne czynności administratora | pomyłka | bloki poleceń przerywają się na pierwszym błędzie; docelowo wdrożenie z CI |
| Długi czas HSTS | przy problemie z certyfikatem strona jest niedostępna | świadomy wybór: lepsza niedostępność niż połączenie bez szyfrowania |

## 10. Krytyczna ocena i dług bezpieczeństwa

### 10.1. Mocne strony

- Zasady, od których zależy uczciwość aukcji, działają w bazie danych: blokada wiersza, czas bazy, unikalne indeksy i zakaz modyfikowania historii. Nie zależą więc od jednego miejsca w kodzie.
- Zapomnienie o zabezpieczeniu powoduje odmowę, a nie dostęp. Dotyczy to sesji, ról i konfiguracji.
- Zabezpieczenia mają testy, które sprawdzają odmowę.

### 10.2. Słabe strony

- **Jedna instancja.** Limity żądań i liczniki są w pamięci jednego procesu. Restart je zeruje, a druga instancja miałaby własne.
- **Podbijanie ceny.** Wykrywamy powiązania po adresie IP i historii ofert. Ostrożny oszust z drugim łączem i kontem pozostanie niewidoczny.
- **Blokada konta jest narzędziem dokuczania.** Kto zna e-mail użytkownika, może co jakiś czas blokować mu logowanie na 15 minut.
- **CSP ogranicza skutki XSS, ale ich nie usuwa.** Skrypt działający na naszej stronie mógłby wysyłać żądania w imieniu zalogowanego użytkownika, choć nie odczyta tokenu.
- **Zaufanie do proxy.** Adres IP klienta podaje Caddy. Każda zmiana warstwy przed backendem, na przykład dodanie Cloudflare, wymaga ponownego sprawdzenia limitów i dziennika.
- **Sprawdzenie bez udziału niezależnego człowieka.** Testy pisali ci sami ludzie i to samo narzędzie, co kod. Test penetracyjny mógłby znaleźć błędy, których nie przewidzieliśmy.

### 10.3. Rejestr długu

Ryzyko oceniamy w skali 1-9 jako iloczyn prawdopodobieństwa i skutku (rozdział 4.5). Priorytet P1 oznacza, że pozycję trzeba zamknąć przed publicznym wdrożeniem, P2 kolejny etap rozwoju, a P3 to możliwe
ulepszenia. O priorytecie decyduje nie tylko ryzyko, ale też to, czy problem pojawi się dopiero na publicznym serwerze. Dlatego SD16 z ryzykiem 2 ma P1: bez harmonogramu dane osobowe w dzienniku byłyby przechowywane bez końca.

**Tabela 37.** Dług o najwyższym priorytecie (P1)

| ID | Problem | Ryzyko | Powód | Rozwiązanie |
|------|------------------|------|------------------|------------------------|
| SD02 | brak ochrony przed zalewem żądań przed serwerem | 4 | jedna instancja, działanie lokalne | Cloudflare, limity w Redisie |
| SD31 | dwie podatności w obrazie Caddy | 4 | nie ma jeszcze poprawionego obrazu | nowy albo własny obraz |
| SD09 | użytkownik nie może usunąć konta (art. 17 RODO) | 3 | konflikt z historią ofert i płatności | anonimizacja konta z zachowaniem transakcji |
| SD22 | liczniki w pamięci procesu | 3 | jedna instancja | Redis |
| SD45 | kopia raz na dobę, a jej braku nikt nie zauważy | 3 | skala projektu | ciągła archiwizacja bazy, alarm, próbne odtwarzanie co miesiąc |
| SD16 | usuwanie starych danych nie ma harmonogramu | 2 | nie ma serwera | cron i alarm przy braku przebiegu |

**Tabela 38.** Dług do zamknięcia w kolejnym etapie (P2)

| ID | Problem | Ryzyko | Rozwiązanie |
|------|------------------------------|------|------------------------------|
| SD01 | podbijanie ceny z różnych sieci jest niewykrywalne | 4 | weryfikacja tożsamości, analiza powiązań kont |
| SD03 | numeru obrączki nie sprawdzamy w rejestrze związku | 4 | integracja z rejestrem albo dokumenty |
| SD12 | jedna maszyna, brak wysokiej dostępności | 4 | druga instancja, zarządzana baza |
| SD05 | hasła nie są sprawdzane w bazie wycieków | 3 | Have I Been Pwned bez wysyłania hasła |
| SD10 | brak centralnego systemu logów | 3 | Loki lub ELK z regułami alertów |
| SD14 | brak automatycznych skanów bezpieczeństwa kodu i aplikacji | 3 | CodeQL lub Semgrep oraz OWASP ZAP w CI |
| SD15 | administrator bazy może zmienić dziennik | 3 | wysyłanie zdarzeń do zewnętrznego, niezmiennego magazynu |
| SD17 | zwroty wykonuje się ręcznie w panelu Stripe | 2 | zwrot przez API za zgodą administratora |
| SD21 | brak listy aktywnych sesji i zdalnego wylogowania wybranej | 2 | lista sesji w ustawieniach konta |
| SD26 | lista popularnych haseł zawiera mało długich haseł | 2 | większa lista albo SD05 |
| SD32 | przed pierwszym logowaniem administratora MFA może skonfigurować ktoś, kto zna jego hasło | 2 | jednorazowy kod konfiguracji |
| SD41 | po zgubionym webhooku płatność czeka na ponowienie | 2 | okresowe porównywanie ze Stripe |
| SD43 | ktoś może założyć konto na cudzy e-mail, a właściciel przez pomyłkę je potwierdzić | 2 | hasło ustawiane po potwierdzeniu adresu |
| SD44 | można wyczerpać dzienną pulę e-maili rejestracyjnych | 2 | CAPTCHA po przekroczeniu progu |

Do P2 należy też SD11, brak wypłat dla hodowców. To brakująca funkcja, a nie luka. Pozostałe pozycje mają priorytet P3 i ryzyko 1-2, między innymi brak kluczy WebAuthn (SD06), kolejki e-maili (SD04) i kryptografii postkwantowej (SD13). Pełny rejestr jest
w [`13-dlug-bezpieczenstwa.md`](13-dlug-bezpieczenstwa.md).

### 10.4. Co zrealizowano, a co jest propozycją

**Tabela 39.** Podział na rozwiązania zrealizowane, proponowane i związane z wdrożeniem

| Obszar | Zrealizowane | Proponowane | Etap wdrożenia |
|------------|------------------------|------------------|------------------|
| Konta | Argon2id, TOTP, rotacja tokenów, blokada konta | WebAuthn, sprawdzanie wycieków haseł, usuwanie konta | - |
| Dostęp | role, właściciel w zapytaniu, wymuszone MFA administratora | - | SSH przez VPN |
| Licytacja | blokady, czas bazy, przedłużanie, wykrywanie podejrzanych ofert | weryfikacja tożsamości | - |
| Płatności | Stripe Checkout, podpisany webhook, tryb testowy | wypłaty, automatyczne zwroty | publiczny adres webhooka |
| Dane | uprawnienia bazy, szyfrowane sekrety TOTP, zdjęcia bez metadanych | zewnętrzny magazyn dziennika | szyfrowanie dysku, kopie poza serwerem, harmonogram usuwania |
| Infrastruktura | utwardzone kontenery, osobne sieci, konfiguracja TLS | podpisane obrazy, druga instancja | domena i certyfikat, zapora, Cloudflare, monitoring |
| Proces | testy, CI, SBOM, przeglądy | DAST i SAST, ochrona gałęzi `main` | - |

## 11. Podział prac w zespole

Projekt dzieli się na trzy obszary bezpieczeństwa. Każdy obejmuje backend, frontend, testy i dokumentację. Osoba przypisana do obszaru omawia jego zabezpieczenia na obronie.

**Tabela 40.** Obszary odpowiedzialności

| Obszar | Zakres | Kategorie OWASP | Osoba |
|------------------|------------------------------|------------|------------|
| Uwierzytelnianie | konta, sesje, hasła, MFA, reset hasła | A04, A07 | do uzupełnienia |
| Aukcje i licytacja | reguły ofert, współbieżność, WebSocket, zdjęcia | A05, A06, A10 | do uzupełnienia |
| Uprawnienia i infrastruktura | role, panel administratora, płatności, dziennik, wdrożenie | A01, A02, A03, A08, A09 | do uzupełnienia |
| Część wspólna | model zagrożeń, weryfikacja, raport | wszystkie | cały zespół |

Przy pisaniu kodu, testów i dokumentacji korzystaliśmy z asystenta AI Claude Code. Widać to w historii repozytorium: commity powstałe z jego udziałem mają dopisek `Co-Authored-By`. Za decyzje projektowe i treść
raportu odpowiada zespół.

Repozytorium: <https://github.com/JudiJudi6/golabex>. Scenariusz pokazu na obronie, z poleceniami testów i krokami w przeglądarce, jest w [`scenariusz-obrony.md`](scenariusz-obrony.md).

## 12. Źródła

**OWASP**

- OWASP Top 10:2025, <https://top10.owasp.org/2025/>
- OWASP Application Security Verification Standard, <https://owasp.org/www-project-application-security-verification-standard/>
- OWASP API Security Top 10 2023, <https://owasp.org/API-Security/>
- OWASP Cheat Sheet Series, <https://cheatsheetseries.owasp.org/>

**Normy i zalecenia**

- NIST SP 800-63B, Digital Identity Guidelines: Authentication, <https://pages.nist.gov/800-63-4/sp800-63b.html>
- NIST SP 800-61, Incident Response, <https://csrc.nist.gov/pubs/sp/800/61/r3/final>
- Rozporządzenie (UE) 2016/679 (RODO), <https://eur-lex.europa.eu/eli/reg/2016/679/oj>

**Podatności** (dostęp 26 grudnia 2026)

- GitHub Advisory Database, <https://github.com/advisories>
- National Vulnerability Database, <https://nvd.nist.gov/>
- OSV, <https://osv.dev/>
- Go Vulnerability Database, <https://pkg.go.dev/vuln/>

**Dokumentacja techniczna**

- Stripe: podpisy webhooków, <https://docs.stripe.com/webhooks>
- Next.js: Content Security Policy, <https://nextjs.org/docs/app/guides/content-security-policy>
- NestJS: Guards, <https://docs.nestjs.com/guards>
- Prisma: zapytania SQL, <https://www.prisma.io/docs/orm/prisma-client/using-raw-sql/raw-queries>
- PostgreSQL 18: blokady jawne, <https://www.postgresql.org/docs/18/explicit-locking.html>
- Caddy: automatyczne HTTPS, <https://caddyserver.com/docs/automatic-https>
