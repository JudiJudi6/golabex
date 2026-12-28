# GołąbEx: raport końcowy z bezpieczeństwa aplikacji

Bezpieczeństwo aplikacji webowych. Zespół: Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik. Repozytorium: <https://github.com/JudiJudi6/golabex>

<!-- body -->

# Streszczenie

GołąbEx to internetowa platforma aukcji gołębi. Hodowcy wystawiają ptaki, zarejestrowani użytkownicy licytują, a zwycięzca płaci kartą przez Stripe. Aukcja ma jedną cenę, jeden termin i jednego zwycięzcę, dlatego projekt podporządkowaliśmy pytaniu: czy ktoś może zmienić którąkolwiek z tych trzech rzeczy poza regułami?

Najpoważniejsze zagrożenia to przejęcie konta (T01), manipulacja ceną lub czasem z przeglądarki (T08) oraz skrypt wstrzyknięty w opis aukcji (T13). Bez zabezpieczeń każde z nich dostaje najwyższą ocenę ryzyka, 9 w skali 1-9. Konta chronią limity prób logowania i drugi składnik. O wyniku licytacji decyduje transakcja w bazie danych, więc wartości z przeglądarki nie mają na niego wpływu. Treści użytkowników wyświetlamy wyłącznie jako tekst, a dodatkowo ogranicza je polityka CSP (ang. *Content Security Policy*).

Trzech problemów nie rozwiązaliśmy w pełni. Hodowca może podbijać cenę z drugiego konta w innej sieci. Numeru obrączki nie sprawdzamy w rejestrze związku, a duży zalew żądań zatrzymałaby dopiero ochrona przed serwerem. Przed publicznym uruchomieniem trzeba też wymienić obraz serwera Caddy, bo zawiera dwie znane podatności. Te braki i ich priorytety opisuje rozdział 8.

Przy rozwiązaniach podajemy ich stan:

- **Zrealizowane**: działa w kodzie lub konfiguracji w repozytorium;
- **Wdrożenie**: przewidziane w scenariuszu wdrożenia, wymaga prawdziwego serwera;
- **Propozycja**: możliwe rozszerzenie, którego nie ma.

Raport dotyczy commita `5be0831` i do tej wersji prowadzą odnośniki do kodu. Skróty w tekście odsyłają do pełnych rejestrów w repozytorium: **T** to zagrożenie ([07-model-zagrozen.md](https://github.com/JudiJudi6/golabex/blob/5be0831/docs/07-model-zagrozen.md)), **V**, **VE** i **VX** to test ([12-weryfikacja.md](https://github.com/JudiJudi6/golabex/blob/5be0831/docs/12-weryfikacja.md)), a **SD** to pozycja długu bezpieczeństwa ([13-dlug-bezpieczenstwa.md](https://github.com/JudiJudi6/golabex/blob/5be0831/docs/13-dlug-bezpieczenstwa.md)).

# 1. Aplikacja i architektura

## 1.1. Do czego służy aplikacja

Aplikacja ma cztery kategorie użytkowników. **Gość** przegląda katalog i historię ofert. **Kupujący** licytuje, płaci za wygrane aukcje i zgłasza podejrzane ogłoszenia. **Hodowca** ma prawa kupującego i dodatkowo wystawia własne ptaki, ale dopiero po zatwierdzeniu wniosku przez administratora. **Administrator** rozpatruje wnioski i zgłoszenia, blokuje konta oraz aukcje i przegląda dziennik zdarzeń. Nie może handlować, żeby osoba moderująca aukcje nie miała w nich interesu.

Typowa aukcja przebiega tak: hodowca tworzy szkic i dodaje zdjęcia, publikuje ogłoszenie, użytkownicy licytują, serwer zamyka aukcję po terminie i wyznacza zwycięzcę, a ten ma 72 godziny na zapłatę.

Korzystamy z trzech usług: **Stripe** obsługuje płatności (tylko tryb testowy), **Resend** wysyła e-maile, a **Supabase Storage** przechowuje zdjęcia. Żadna z nich nie decyduje o wyniku licytacji. Oferty, terminy i zwycięzcy są w naszej bazie, więc awaria dostawcy opóźni płatność lub e-mail, ale nie zmieni wyniku.

<!-- cm: 10.8 -->
![Rysunek 1. Diagram przypadków użycia UML](diagrams/przypadki-uzycia.png)

## 1.2. Architektura i granice zaufania

Cały ruch wchodzi przez Caddy, jedyny kontener z opublikowanym portem. Frontend (Next.js) i API (NestJS) działają pod jedną domeną, dzięki czemu przeglądarka nie potrzebuje zgody na żądania między domenami (CORS, ang. *Cross-Origin Resource Sharing*).

Decyzje bezpieczeństwa podejmuje wyłącznie backend. Frontend nie zna żadnych sekretów i nie ma dostępu do bazy, która stoi w osobnej, wewnętrznej sieci Dockera. Jeśli ukrywa przycisk, robi to tylko dla wygody użytkownika.

**Tabela 1.** Granice zaufania i kontrola na każdej z nich

<!-- w: 9,27,64 -->
| Granica | Co ją przekracza | Kontrola |
|---|---|---|
| TB1 | internet → Caddy | limit rozmiaru żądania, nagłówki; TLS w konfiguracji produkcyjnej |
| TB2 | Caddy → backend | limity żądań, kontrola `Origin`, token i sesja, rola, walidacja, właściciel zasobu |
| TB3 | backend → PostgreSQL | zapytania z parametrami, rola bez prawa zmiany schematu |
| TB4 | backend → Stripe, Resend, Supabase | stałe adresy z konfiguracji, limity czasu, klucze tylko w backendzie |
| TB5 | Stripe → webhook | podpis HMAC, jednokrotna obsługa zdarzenia, kontrola kwoty |
| TB6 | użytkownik → administrator | rola z bazy, obowiązkowe MFA, dziennik działań |
| TB7 | przeglądarka → zdjęcia | podpisany adres ważny 5 minut |

<!-- cm: 13 -->
![Rysunek 2. Architektura, przepływ danych i granice zaufania (TB1-TB7)](diagrams/architektura.png)

## 1.3. Dane i API

Baza PostgreSQL ma 16 tabel. Pełne diagramy i opis kolumn są w pliku [05-baza-danych.md](https://github.com/JudiJudi6/golabex/blob/5be0831/docs/05-baza-danych.md). Część reguł egzekwuje sama baza, więc obowiązują nawet przy błędzie w kodzie aplikacji:

- numer obrączki jest unikalny, a ptak może być tylko w jednej otwartej aukcji;
- na aukcję przypada najwyżej jedna płatność, a zdarzenie Stripe zapisuje się raz;
- kwoty i czas trwania mieszczą się w dozwolonych zakresach (`CHECK`);
- ofert i wpisów dziennika aplikacja nie może zmienić ani usunąć.

**Tabela 2.** Dane wymagające ochrony

<!-- w: 15,41,44 -->
| Klasa | Dane | Ochrona |
|---|---|---|
| Krytyczne | hasła, sekrety TOTP, tokeny, kody zapasowe | Argon2id dla haseł, SHA-256 dla losowych tokenów, HMAC-SHA-256 dla kodów zapasowych, AES-256-GCM dla sekretów TOTP |
| Osobowe | e-mail, adres IP, numer członkowski hodowcy, powiązanie osoby z ofertami | pseudonimy w historii ofert, wgląd tylko dla administratora, retencja |
| Wewnętrzne | płatności, zgłoszenia, wnioski, dziennik | dostęp właściciela lub administratora |

Numerów kart nie przechowujemy, bo użytkownik wpisuje je na stronie Stripe.

API typu REST działa pod adresem `/api/v1` i przyjmuje dane w formacie JSON. Wyjątkiem są zdjęcia, wysyłane jako `multipart/form-data`. Najważniejsze zasoby są w tabeli 3, a pełna lista w pliku [06-rest-api.md](https://github.com/JudiJudi6/golabex/blob/5be0831/docs/06-rest-api.md).

**Tabela 3.** Najważniejsze punkty końcowe

<!-- w: 47,24,29 -->
| Metoda i ścieżka | Dostęp | Odpowiedź |
|---|---|---|
| POST `/auth/register`, `/auth/forgot-password` | publiczny | 202, zawsze ta sama treść |
| POST `/auth/login`, `/auth/mfa/verify` | publiczny | 200 lub 401 |
| GET `/auctions`, `/auctions/:id` | publiczny | 200; 404, gdy niewidoczna |
| POST `/auctions`; PATCH `/auctions/:id` | hodowca; właściciel | 201; 200, 404 lub 409 |
| POST `/auctions/:id/photos` | właściciel | 201, 413 lub 415 |
| POST `/auctions/:id/bids` | kupujący, hodowca | 201 lub 409 z powodem |
| POST `/auctions/:id/checkout` | zwycięzca | adres strony Stripe |
| POST `/payments/stripe/webhook` | podpis Stripe | 200 lub 400 |
| `/admin/...` (konta, wnioski, aukcje, zgłoszenia, dziennik) | administrator po MFA | 200, 403 lub 409 |

# 2. Model zagrożeń i ryzyko

## 2.1. Co chronimy i przed kim

Najcenniejsze są: wynik licytacji, płatności, konta (zwłaszcza administratora), dane osobowe i sekrety aplikacji. Ważna jest też dostępność, bo aukcja kończy się o konkretnej godzinie i przerwa w ostatnich minutach to realna strata.

Zakładamy pięć typów atakujących: automat z listą wykradzionych haseł, nieuczciwego kupującego, nieuczciwego hodowcę z drugim kontem, autora złośliwej strony lub opisu aukcji oraz przejętą zależność albo usługę zewnętrzną. Część z nich ma prawidłowe konta, więc samo logowanie nie wystarcza.

## 2.2. Metoda

Dla każdego elementu przekraczającego granicę zaufania przeszliśmy sześć kategorii metody STRIDE: podszycie się, modyfikację, zaprzeczenie, ujawnienie informacji, odmowę usługi i podniesienie uprawnień. Potem dopisaliśmy nadużycia, które wynikają z samej idei aukcji. Ryzyko to iloczyn prawdopodobieństwa (P) i skutku (S), oba w skali 1-3:

- **P**: 1 wymaga rzadkich warunków, 2 jest realne dla zmotywowanej osoby, 3 to atak typowy lub zautomatyzowany;
- **S**: 1 to niedogodność, 2 dotyczy jednego użytkownika lub aukcji, 3 oznacza przejęcie konta, oszustwo finansowe albo masowy wyciek.

Wynik 1-2 oznacza ryzyko niskie, 3-4 średnie, a 6-9 wysokie. Oceny są naszym osądem, więc inny zespół mógłby je ustawić trochę inaczej.

## 2.3. Najważniejsze zagrożenia

Pełny rejestr ma 38 pozycji. Przed zabezpieczeniami 22 z nich miały ryzyko wysokie, po nich żadna. W tabeli 4 jest 11 zagrożeń, które najmocniej wpłynęły na projekt.

**Tabela 4.** Najważniejsze zagrożenia, ryzyko przed zabezpieczeniami i po nich

<!-- w: 7,36,8,34,6,9 -->
| ID | Zagrożenie i skutek | Przed | Główne zabezpieczenie | Po | Opis |
|---|---|---|---|---|---|
| T01 | zgadywanie haseł lub użycie haseł z wycieków → przejęcie konta | 9 | Argon2id, limity prób, blokada konta, MFA | 3 | 3.1 |
| T08 | zmiana ceny, terminu lub zwycięzcy w żądaniu | 9 | wszystkie wartości liczy serwer | 3 | 3.3 |
| T13 | skrypt w opisie aukcji → działanie w imieniu ofiary | 9 | zwykły tekst, CSP z nonce | 2 | 3.5 |
| T05 | sfałszowane powiadomienie „zapłacono” | 6 | podpis Stripe, kontrola kwoty | 3 | 3.4 |
| T09 | dwie oferty w tej samej chwili → utrata oferty, zła cena | 6 | transakcja z blokadą aukcji | 3 | 3.3 |
| T10 | hodowca podbija cenę z drugiego konta | 6 | wykrywanie wzorców, zgłoszenia, moderacja | **4** | 3.3, 8 |
| T15 | złośliwy plik jako zdjęcie | 6 | kontrola sygnatury, przekodowanie | 2 | 3.5 |
| T18 | podatna lub przejęta zależność | 6 | lockfile, opóźnienie nowych wersji, audyt | 3 | 3.6, 5 |
| T20 | dostęp do cudzych ofert, płatności, szkiców | 6 | właściciel w warunku zapytania | 2 | 3.2 |
| T33 | przejęcie konta administratora | 6 | obowiązkowe MFA, alerty, brak nadawania roli przez API | 3 | 3.1, 3.2 |
| T38 | fałszywy lub cudzy numer obrączki | 4 | weryfikacja hodowcy, unikalność numeru | **4** | 3.3, 8 |

Wiele pozycji kończy z wynikiem 3, bo zabezpieczenia zwykle zmniejszają prawdopodobieństwo, a skutek udanego ataku zostaje ten sam. Poziom 4 zachowały trzy zagrożenia: T10, T38 oraz zalew żądań (T27). Omawiamy je w rozdziale 8.

# 3. Zabezpieczenia

Wszystko, co opisujemy w tym rozdziale, jest **zrealizowane**, chyba że zaznaczono inaczej.

## 3.1. Konta i sesje

Konto można przejąć na kilka sposobów. Automat sprawdza hasła z wycieków (T01), skrypt lub złośliwe oprogramowanie kradnie sesję (T02, T03), ktoś podrabia token dostępu (T04) albo wykorzystuje reset hasła (T06).

### Hasła i limity prób

Hasła przechowujemy jako skróty Argon2id (19 MiB pamięci, 2 przebiegi). Rozważaliśmy też bcrypt, ale bierze on pod uwagę tylko pierwsze 72 bajty hasła i nie wymaga dużej pamięci, przez co łatwiej go łamać na kartach graficznych. Hasło musi mieć 12-128 znaków i nie może być na liście 10 tysięcy popularnych haseł. Zgodnie z zaleceniami NIST SP 800-63B nie wymagamy znaków specjalnych ani okresowej zmiany.

Próby logowania ograniczamy na dwa sposoby. Z jednego adresu IP można wykonać 5 prób na minutę, co zatrzymuje pojedynczy komputer. Po 5 błędach konto blokuje się na 15 minut i to działa także wtedy, gdy atak idzie z wielu adresów. Blokada musi przy tym wytrzymać próby równoległe. Gdyby serwer najpierw odczytał licznik, a dopiero potem sprawdził hasło, 20 jednoczesnych żądań zobaczyłoby licznik równy zero i sprawdziłoby 20 haseł.

**Fragment K1.** Sprawdzenie blokady, hasła i zapis porażki w jednej transakcji. Plik `src/auth/lockout.service.ts`, wiersze [33-45](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/auth/lockout.service.ts#L33-L45)

```ts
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
```

`FOR UPDATE` ustawia próby dla jednego konta w kolejce, więc każda widzi wynik poprzedniej. Hasło i kod z drugiego składnika mają wspólny licznik, dlatego osoba znająca hasło nie dostaje osobnej puli prób na odgadnięcie kodu. W teście VE30 wysyłamy naraz 20 błędnych haseł z różnych adresów i oczekujemy dokładnie 5 ocenionych prób ([auth.e2e-spec.ts:371](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/test/auth.e2e-spec.ts#L371)).

### Token dostępu i sesja

Po zalogowaniu przeglądarka dostaje dwa ciasteczka: token dostępu JWT (ang. *JSON Web Token*) ważny 15 minut i losowy token odświeżania. Oba mają atrybuty `HttpOnly`, `Secure` i `SameSite=Strict`, więc skrypt na stronie ich nie odczyta. Gdybyśmy trzymali je w `localStorage`, do wyniesienia sesji wystarczyłby jeden udany atak XSS (ang. *cross-site scripting*), czyli wykonanie obcego skryptu na naszej stronie.

Sam JWT jest ważny do wygaśnięcia, nawet jeśli w tym czasie zablokowano konto. Dlatego przy każdym żądaniu sprawdzamy w bazie także sesję, konto i rolę ([jwt-auth.guard.ts:50-60](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/common/auth/jwt-auth.guard.ts#L50-L60)). Kosztuje to jedno dodatkowe zapytanie, ale zablokowany użytkownik traci dostęp już przy następnym żądaniu (V08). Algorytm podpisu jest przypięty do HS256, więc token z `alg: none` lub podpisany obcym kluczem dostaje 401 (V07).

Token odświeżania działa jeden raz. Przy każdym użyciu serwer wydaje następny i zapisuje w bazie tylko jego skrót SHA-256. Warunek „jeszcze nieużyty” jest częścią samego zapisu ([sessions.service.ts:60-70](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/auth/sessions.service.ts#L60-L70)), więc z dwóch równoczesnych prób udaje się tylko jedna (VE03). Powtórne użycie oznacza, że token ma ktoś jeszcze. Nie wiemy wtedy, kto jest właścicielem, a kto złodziejem, więc unieważniamy całą sesję i zapisujemy zdarzenie (V09, VE20).

### Drugi składnik i odzyskiwanie konta

Drugi składnik (MFA, ang. *multi-factor authentication*) to jednorazowy kod TOTP z aplikacji w telefonie. Administrator musi go mieć, pozostali mogą go włączyć. SMS odrzuciliśmy ze względu na przejęcia numerów, a kod wysyłany e-mailem dlatego, że e-mail służy już do resetu hasła. Sekret, z którego powstają kody, leży w bazie zaszyfrowany AES-256-GCM, a klucz do niego trzymamy poza bazą. Użyty kod nie zadziała drugi raz (V20, V21).

Link do resetu hasła zawiera 256 losowych bitów i działa raz, przez 30 minut. Jego adres powstaje z konfiguracji, więc podmiana nagłówka `Host` nic nie da (V18, V19). Rejestracja, logowanie i reset odpowiadają tak samo dla istniejącego i nieistniejącego konta. Sama treść jednak nie wystarczała: z czasu odpowiedzi na prośbę o reset dało się rozpoznać istniejące konto z trafnością 99,8%. Po wyrównaniu czasu do co najmniej 300 ms trafność spadła do 56%, co w granicach błędu oznacza zgadywanie.

Blokada konta ma też złą stronę, bo można nią złośliwie zamykać komuś dostęp na 15 minut (T31). Zwykły użytkownik może nie włączyć MFA, a haseł nie sprawdzamy w bazach wycieków (SD05). Próg 300 ms ukrywa różnicę tylko wtedy, gdy serwer nie jest przeciążony (SD27).

## 3.2. Kontrola dostępu

Tu atakujący ma zwykle prawidłowe konto. Zmienia identyfikator w adresie i czyta cudze dane (T20), wywołuje funkcję administratora (T32) albo dopisuje do żądania pole `role` (T11). Może też działać przez obcą stronę, która wysyła żądanie w imieniu zalogowanej ofiary (T14).

### Role i uprawnienia

**Tabela 5.** Role i uprawnienia (✔ dozwolone, ✘ zabronione, - nie dotyczy)

<!-- w: 31,8,11,11,9,30 -->
| Operacja | Gość | Kupujący | Hodowca | Admin | Dodatkowy warunek |
|---|---|---|---|---|---|
| przeglądanie aukcji | ✔ | ✔ | ✔ | ✔ | szkic widzi właściciel, zablokowaną także admin |
| złożenie oferty | - | ✔ | ✔ | ✘ | aukcja trwa, nie własna, użytkownik nie prowadzi |
| opłacenie wygranej | - | ✔ | ✔ | ✘ | zwycięzca, płatność oczekuje |
| zgłoszenie aukcji | - | ✔ | ✔ | ✘ | nie własna, jedno otwarte zgłoszenie |
| wniosek o rolę hodowcy | - | ✔ | - | ✘ | brak otwartego wniosku |
| utworzenie i publikacja aukcji | - | ✘ | ✔ | ✘ | publikuje właściciel szkicu |
| edycja, zdjęcia, anulowanie | - | ✘ | ✔ | ✘ | właściciel, brak ofert |
| blokady, wnioski, zgłoszenia, dziennik | - | ✘ | ✘ | ✔ | po MFA |
| nadanie roli administratora | ✘ | ✘ | ✘ | ✘ | tylko polecenie na serwerze |

### Domyślna odmowa

Każde żądanie przechodzi kolejno przez limit adresu IP, kontrolę `Origin`, token z sesją, rolę, limit użytkownika i walidację. Te kontrole są globalne i wyjątek trzeba wskazać jawnie.

**Fragment K2.** Brak zadeklarowanej roli oznacza odmowę, a administrator potrzebuje MFA. Plik `src/common/auth/roles.guard.ts`, wiersze [31-41](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/common/auth/roles.guard.ts#L31-L41)

```ts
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
```

Najważniejszy jest pierwszy warunek. Jeśli ktoś doda endpoint i zapomni o roli, trasa odpowie 403. Odrzuciliśmy wariant „bez deklaracji wystarczy zalogowanie”, bo wtedy ten sam błąd na trasie administratora dawałby dostęp każdemu. Osobny test pobiera listę wszystkich tras z działającej aplikacji i sprawdza, że każda niepubliczna zwraca 401 bez sesji, więc obejmie także trasy dodane w przyszłości ([route-inventory.e2e-spec.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/test/route-inventory.e2e-spec.ts)).

### Właściciel zasobu

Sama rola nie wystarcza, bo hodowca nie może edytować aukcji innego hodowcy. Właściciela sprawdzamy w tym samym zapytaniu, które pobiera zasób.

**Fragment K3.** Cudza aukcja jest nie do odróżnienia od nieistniejącej. Plik `src/auctions/editable-auction.ts`, wiersze [11-19](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/auctions/editable-auction.ts#L11-L19)

```ts
const rows = await tx.$queryRaw<(EditableAuction & { bid_count: number; ended: boolean })[]>`
  SELECT status, title, description, bid_count, (ends_at IS NOT NULL AND ends_at <= clock_timestamp()) AS ended
  FROM auctions
  WHERE id = ${auctionId}::uuid AND seller_id = ${sellerId}::uuid
  FOR UPDATE`;
const auction = rows[0];
if (auction === undefined) {
  throw new ApiError('NOT_FOUND');
}
```

Cudza aukcja daje odpowiedź 404. Gdyby serwer zwracał 403, potwierdzałby, że zasób istnieje. Testy V03 wykonują te operacje jako inny użytkownik i przestają przechodzić, gdy z zapytania usunie się warunek `seller_id` ([auctions.e2e-spec.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/test/auctions.e2e-spec.ts)).

O tym, kto widzi aukcję, rozstrzyga jedna funkcja `canViewAuction`, wspólna dla REST, historii ofert i WebSocket ([can-view-auction.ts:16-27](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/auctions/can-view-auction.ts#L16-L27)).

### Dane wejściowe, wyjściowe i CSRF

Nieznane pole w żądaniu powoduje błąd 400 (V04). Odpowiedzi budujemy z jawnej listy pól, dlatego nowa kolumna w bazie sama nie trafi do API (V05). Nazw i e-maili licytujących nie pokazujemy, publicznie widać tylko pseudonimy w rodzaju „Bidder 3”.

Przed żądaniem z obcej strony, czyli atakiem CSRF (ang. *cross-site request forgery*), chroni atrybut ciasteczek `SameSite=Strict`. Przy każdej zmianie stanu wymagamy też zgodnego nagłówka `Origin` ([origin.guard.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/common/auth/origin.guard.ts), V11). Do tego serwer przyjmuje tylko JSON, którego zwykły formularz HTML nie wyśle. Osobnego tokenu CSRF nie dodaliśmy, bo przy jednej domenie niewiele by już wniósł (SD07).

Zostały dwa drobne braki. Podpisany adres zdjęcia działa do 5 minut po zablokowaniu aukcji (SD38), a użytkownik nie widzi listy swoich sesji i nie może wylogować wybranego urządzenia (SD21).

## 3.3. Licytacja

W licytacji oszukiwać może każda ze stron. Kupujący podaje własną cenę lub termin (T08) albo przebija w ostatniej sekundzie. Hodowca podbija cenę własnej aukcji (T10) lub podmienia opis po pierwszych ofertach (T37). Nawet bez złej woli dwie oferty mogą trafić na serwer jednocześnie (T09).

### Reguły po stronie serwera

Żądanie oferty zawiera tylko kwotę. Licytującego bierzemy z sesji, a cenę, stan i termin z bazy. Kwoty zapisujemy w groszach jako liczby całkowite, żeby uniknąć błędów zaokrągleń.

**Tabela 6.** Reguły licytacji i ich cel

<!-- w: 45,55 -->
| Reguła | Po co |
|---|---|
| krok 5, 10, 50 lub 100 zł, zależnie od ceny | utrudnia przeciąganie aukcji groszowymi przebiciami |
| oferta najwyżej 10 razy wyższa od obecnej ceny | chroni przed pomyłką i blokowaniem aukcji absurdalną kwotą |
| oferta w ostatnich 2 minutach ustawia koniec na 2 minuty od jej złożenia | odbiera przewagę automatom czekającym na ostatnią sekundę |
| zakaz licytowania własnej aukcji i przebijania siebie | usuwa najprostsze podbijanie ceny |
| 10 ofert na minutę na użytkownika | ogranicza automaty |
| edycja ogłoszenia tylko przed pierwszą ofertą | licytujący dostaje to, co widział |

Progi i obliczenia są w jednym pliku ([bid-rules.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/bids/bid-rules.ts)). Stany aukcji i dozwolone przejścia opisuje diagram w pliku [05-baza-danych.md](https://github.com/JudiJudi6/golabex/blob/5be0831/docs/05-baza-danych.md).

### Podbijanie ceny i fałszywe obrączki

Po każdej ofercie trzy reguły szukają typowych śladów zmowy: ten sam adres IP co aktywna sesja sprzedawcy z ostatnich 7 dni, konto młodsze niż doba z co najmniej trzema ofertami u jednego hodowcy oraz ponad połowa ofert skierowana do jednego hodowcy ([suspicious-bids.service.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/bids/suspicious-bids.service.ts), VX21). Po trafieniu administrator dostaje zdarzenie `SUSPICIOUS_BID`. Automatycznie niczego nie blokujemy, bo wspólny adres IP może mieć też rodzina albo akademik.

Hodowca musi przejść weryfikację. Numer obrączki ma stały format i jest unikalny, dlatego ptaka już obecnego w systemie nikt nie wystawi drugi raz (VX07).

### Oferty równoczesne

Bez blokady dwa żądania mogłyby odczytać cenę 100 zł i oba zapisać swoją ofertę jako najwyższą. Druga, być może niższa, nadpisałaby pierwszą.

**Fragment K4.** Blokada aukcji, czas bazy pobrany po blokadzie i warunkowy zapis. Plik `src/bids/place-bid.ts`, wiersze [76-82](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/bids/place-bid.ts#L76-L82), [88-91](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/bids/place-bid.ts#L88-L91), [94-101](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/bids/place-bid.ts#L94-L101)

```ts
const locked = await tx.$queryRaw<LockedAuction[]>`
  SELECT title, seller_id AS "sellerId", status, starting_price AS "startingPrice", current_price AS "currentPrice",
         bid_count AS "bidCount", ends_at AS "endsAt", highest_bidder_id AS "highestBidderId"
  FROM auctions
  WHERE id = ${auctionId}::uuid
  FOR UPDATE`;
const clock = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
...
const rejected = rejectionOf(auction, user, amount, now);
if (rejected !== null || auction === undefined || auction.endsAt === null) {
  return { rejected: rejected ?? { code: 'NOT_FOUND' } };
}
...
const updated = await tx.$executeRaw`
  UPDATE auctions
  SET current_price = ${amount}, highest_bid_id = ${created.id}::uuid, highest_bidder_id = ${user.id}::uuid,
      bid_count = bid_count + 1, ends_at = ${endsAt}
  WHERE id = ${auctionId}::uuid AND status = 'ACTIVE' AND ends_at > clock_timestamp()`;
if (updated === 0) {
  throw new AuctionEndedDuringBid();
}
```

Każdy z trzech kroków zamyka inną lukę:

1. `FOR UPDATE` blokuje wiersz aukcji. Druga oferta czeka i dopiero potem czyta aktualną cenę.
2. `clock_timestamp()` pobieramy dopiero po uzyskaniu blokady. Zwykłe `now()` w PostgreSQL zwraca początek transakcji, więc oferta, która czekała na blokadę, mogłaby zostać przyjęta po końcu aukcji.
3. Ostatni zapis jeszcze raz sprawdza stan i termin. Jeśli aukcja skończyła się w trakcie, cała transakcja jest wycofywana.

Rozważaliśmy blokadę w pamięci procesu, ale nie działałaby przy dwóch instancjach backendu. Poziom izolacji `SERIALIZABLE` wymagałby z kolei ponawiania transakcji i nic by nie dał, bo rywalizacja dotyczy jednego wiersza.

W teście V24 oferty 20 użytkowników trafiają naraz do prawdziwego PostgreSQL, a potem porównujemy cenę i licznik z zapisanymi ofertami. Bez `FOR UPDATE` ten test nie przechodzi. Test VE01 przetrzymuje blokadę do końca aukcji i sprawdza, że czekająca oferta zostaje odrzucona ([bids.e2e-spec.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/test/bids.e2e-spec.ts)).

Nowe oferty przeglądarka dostaje na żywo przez WebSocket. Tym kanałem nie da się licytować, więc cała kontrola jest w jednym miejscu.

Nie wykryjemy wszystkiego. Dwa konta z różnych sieci i z rozłożoną w czasie aktywnością wyglądają jak dwie osoby (SD01), a poprawny format numeru nie dowodzi, że obrączka istnieje (SD03). Brakuje też limitu łącznego przedłużenia aukcji (SD19).

## 3.4. Płatności

O zapłacie informuje nas webhook, czyli żądanie, które Stripe wysyła do naszego serwera. Ktoś może wysłać w jego imieniu fałszywe „zapłacono” (T05), zmienić kwotę (T16) lub skierować kupującego na podstawioną stronę (T36). Osobnym problemem jest awaria Stripe, po której nie może zostać niespójny stan (T29).

### Kto decyduje, że zapłacono

Kupujący płaci na stronie Stripe Checkout. Własny formularz karty odrzuciliśmy, bo wtedy dane kart przechodziłyby przez naszą stronę. Kwota pochodzi z bazy. Powrót na stronę „sukces” niczego nie zmienia, bo ten adres może otworzyć każdy, więc aukcję oznacza jako opłaconą wyłącznie podpisane powiadomienie od Stripe.

Podpis to kod HMAC liczony z surowych bajtów żądania i wspólnego sekretu. Funkcja Stripe sprawdza też znacznik czasu, dlatego stare powiadomienie również zostanie odrzucone ([stripe.gateway.ts:80-89](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/payments/stripe.gateway.ts#L80-L89)). Zły podpis daje 400 i zdarzenie wysokiej wagi. W testach V26 sprawdzamy brak podpisu, zły sekret, podpis starszy niż 5 minut i podpis innej treści.

Podpis dowodzi tylko, kto wysłał powiadomienie. Czy płatność pasuje do naszej aukcji, sprawdzamy osobno.

**Fragment K5.** Zgodność statusu, sesji, płatności, kwoty i waluty. Plik `src/payments/stripe-webhook.service.ts`, wiersze [28-40](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/payments/stripe-webhook.service.ts#L28-L40)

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
```

Stripe może dostarczyć to samo zdarzenie kilka razy. Jego identyfikator zapisujemy w tej samej transakcji co zmianę płatności, dzięki czemu powtórka nic nie zmienia. Jeśli obsługa się nie uda, wycofuje się także ten zapis i zdarzenie można obsłużyć ponownie (V27, V28, [stripe-webhook.e2e-spec.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/test/stripe-webhook.e2e-spec.ts)).

### Podwójna i spóźniona płatność

Podczas przeglądu kodu okazało się, że kupujący mógł otworzyć dwie strony płatności i zapłacić dwa razy. Teraz nowa sesja powstaje dopiero wtedy, gdy Stripe potwierdzi zamknięcie poprzedniej (VE09). Zapłata po terminie nie zmienia wyniku aukcji. Powstaje zdarzenie `PAID_AFTER_EXPIRY` i administrator zwraca pieniądze w panelu Stripe (VE06).

Stripe wywołujemy poza transakcją i z limitem 10 sekund, żeby cudzy serwer nie blokował naszej bazy. Frontend przed przekierowaniem sprawdza, czy adres należy do `checkout.stripe.com`.

Zwroty są ręczne (SD17). Jeśli powiadomienie nigdy nie dotrze, opłacona aukcja będzie czekać na ręczne ponowienie (SD41). Obsługujemy tylko karty i tryb testowy, a z kluczem produkcyjnym Stripe aplikacja w ogóle się nie uruchomi.

## 3.5. Zdjęcia i treści użytkowników

Wszystko, co wpisze lub wyśle użytkownik, zobaczą potem inni. Hodowca może wstawić w opis skrypt (T13), wysłać HTML lub SVG jako zdjęcie (T15) albo nieświadomie opublikować współrzędne gołębnika w metadanych (T24). Pole wyszukiwarki to z kolei typowe miejsce na wstrzyknięcie SQL (T12).

### Zdjęcia

Nazwa pliku i nagłówek `Content-Type` pochodzą od użytkownika, więc nie są dowodem typu. Sprawdzamy pierwsze bajty, a potem tworzymy plik od nowa.

**Fragment K6.** Kontrola sygnatury i ponowne zakodowanie zdjęcia. Plik `src/auctions/image.ts`, wiersze [23-40](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/auctions/image.ts#L23-L40)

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

Do magazynu trafia nowy plik WebP. Znikają przy tym metadane z pozycją GPS i ewentualna treść doklejona do obrazu. Mały plik mógłby po rozpakowaniu zająć gigabajty pamięci, dlatego obowiązuje limit 25 megapikseli i przetwarzamy tylko jeden obraz naraz. Nazwę nadaje serwer, a zasobnik jest prywatny. Jeśli choć jeden z pięciu plików jest zły, nie zapisujemy żadnego (V29-V31, VE24, [photos.e2e-spec.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/test/photos.e2e-spec.ts)).

### Tekst i zapytania

Opisy są zwykłym tekstem, bez HTML i Markdown. React zamienia znaki specjalne przy wyświetlaniu, a reguła lintera zabrania obejścia tego mechanizmu. Gdyby mimo to ktoś wstrzyknął znacznik `<script>`, przeglądarka go nie wykona. Polityka CSP dopuszcza tylko skrypty z losową wartością nonce, inną dla każdego żądania ([proxy.ts:9-19](https://github.com/JudiJudi6/golabex/blob/5be0831/frontend/proxy.ts#L9-L19), [csp.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/frontend/lib/csp.ts)). Próby XSS powtórzyliśmy w przeglądarce i wyświetlały się jako tekst (V32).

Zapytania SQL mają parametry, sortowanie wybiera się z zamkniętej listy, a test przeszukuje kod pod kątem niebezpiecznych funkcji Prismy (V33).

Część ryzyka zostaje w bibliotece `sharp`. Dekoduje ona niezaufane pliki, a w takich parserach regularnie pojawiają się błędy. Lista trzech formatów i kontener bez uprawnień zmniejszają skutki, ale ryzyka nie usuwają. CSP nie zatrzyma też wstrzyknięcia bez skryptu. Przed nim chroni samo kodowanie znaków.

## 3.6. Konfiguracja, błędy i dziennik

Część ryzyka nie zależy od kodu poszczególnych funkcji. Sekret może trafić do repozytorium lub logów (T23), a komunikat błędu zdradzić budowę systemu (T22). Po włamaniu atakujący spróbuje usunąć ślady (T17) i przejść z procesu aplikacji na host (T34).

### Konfiguracja i kontenery

Aplikacja sprawdza zmienne środowiskowe przed startem. Brak sekretu JWT, zbyt krótki klucz lub adres bez HTTPS w produkcji kończą proces, a w komunikacie jest tylko nazwa zmiennej, bez wartości ([app-config.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/src/config/app-config.ts), V38). Wartości domyślnej celowo nie ma, bo każdy mógłby ją odczytać z repozytorium. Samo repozytorium przy każdej zmianie skanuje gitleaks.

Kontenery działają bez roota, z systemem plików tylko do odczytu i bez dodatkowych uprawnień systemowych ([docker-compose.yml](https://github.com/JudiJudi6/golabex/blob/5be0831/docker-compose.yml), V44). Obrazy uruchomieniowe nie zawierają npm ani innych menedżerów pakietów. Limity żądań obejmują każdą trasę (100 na minutę z adresu IP) i ostrzej te wrażliwe.

Zależności instalujemy dokładnie według pliku lockfile. Nowe wersje dopuszczamy dopiero 3 dni po publikacji, a skrypty instalacyjne pakietów są domyślnie zablokowane ([pnpm-workspace.yaml](https://github.com/JudiJudi6/golabex/blob/5be0831/pnpm-workspace.yaml)).

### Błędy i dziennik zdarzeń

Nieobsłużony wyjątek zwraca ogólny komunikat i identyfikator żądania. Szczegóły zostają w logach serwera, w których hasła i tokeny są zasłonięte (V34, V35).

Do dziennika bezpieczeństwa trafiają logowania, odmowy dostępu, zdarzenia płatności, podejrzane oferty i działania administratora. Nawet ktoś, kto przejmie aplikację, nie powinien móc go wyczyścić.

**Fragment K7.** Dziennik tylko do dopisywania, egzekwowany przez bazę. Plik `prisma/migrations/20261223000100_grants/migration.sql`, wiersze [1-12](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/prisma/migrations/20261223000100_grants/migration.sql#L1-L12)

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
```

Aplikacja łączy się z bazą rolą, która nie ma prawa zmieniać ani usuwać wpisów. Gdyby spróbowała tego inna rola, operację odrzuci wyzwalacz. Uprawnienia są tak samo ograniczone dla ofert, więc złożonej oferty nie da się później zmienić przez aplikację (V36, VX11, [database-roles.e2e-spec.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/backend/test/database-roles.e2e-spec.ts)). O zdarzeniach wysokiej wagi administrator dostaje e-mail.

Właściciel bazy nadal może wyłączyć wyzwalacz (SD15). Pełną ochronę dałaby dopiero kopia dziennika poza serwerem. Alert e-mailem nie zastąpi też stałego monitoringu (SD10).

# 4. OWASP Top 10:2025

W tabeli 7 odnosimy do GołąbEx wszystkie kategorie wydania 2025. Ostatnia kolumna wskazuje podrozdział ze szczegółami.

**Tabela 7.** Kategorie OWASP Top 10:2025 w aplikacji GołąbEx

<!-- w: 18,30,42,10 -->
| Kategoria | Znaczenie i zagrożenia | Rozwiązania i stan | Opis |
|---|---|---|---|
| **A01** Broken Access Control | krytyczne: cztery role, zasoby z właścicielem, panel administratora (T14, T20, T32) | domyślna odmowa, rola z bazy, właściciel w zapytaniu, kontrola `Origin`. **Zrealizowane** | 3.2 |
| **A02** Security Misconfiguration | wysokie: Caddy, Next.js, NestJS, PostgreSQL i Docker mają osobne ustawienia (T22, T34) | kontrola konfiguracji przy starcie, nagłówki, ograniczone kontenery, Swagger tylko poza produkcją. **Zrealizowane** | 3.6 |
| **A03** Software Supply Chain Failures | wysokie: 858 wpisów w lockfile, obrazy i akcje CI (T18) | lockfile, opóźnienie wersji, obrazy i akcje przypięte skrótem, audyt, SBOM. **Zrealizowane**. Ochrona gałęzi `main`: **Propozycja** | 3.6, 5 |
| **A04** Cryptographic Failures | wysokie: hasła, tokeny, sekrety MFA, transmisja (T04, T23, T25) | Argon2id, AES-256-GCM, SHA-256 dla losowych tokenów, konfiguracja TLS i HSTS. **Zrealizowane**. Szyfrowanie dysku: **Wdrożenie** | 3.1, 7 |
| **A05** Injection | wysokie: opisy aukcji i wyszukiwarka (T12, T13) | parametry SQL, zwykły tekst, CSP z nonce, walidacja. **Zrealizowane** | 3.5 |
| **A06** Insecure Design | krytyczne: błąd reguł licytacji psuje sens aplikacji (T08-T10, T15, T37) | reguły na serwerze, blokada aukcji, przedłużanie, weryfikacja hodowców. **Zrealizowane**, ryzyko T10 i T38 częściowo pozostaje | 3.3-3.5 |
| **A07** Authentication Failures | krytyczne: konto pozwala licytować i moderować (T01, T03, T06, T33) | MFA, limity, blokada, rotacja tokenów, jednakowe odpowiedzi. **Zrealizowane**. Baza wycieków haseł: **Propozycja** | 3.1 |
| **A08** Software or Data Integrity Failures | wysokie: powiadomienia o płatności i treść żądań (T05, T11, T16) | podpis, jednokrotna obsługa, kontrola kwoty, odrzucanie nieznanych pól. **Zrealizowane**. Podpisywanie obrazów: **Propozycja** | 3.2, 3.4 |
| **A09** Security Logging and Alerting Failures | wysokie: bez śladów nie rozstrzygniemy sporu o ofertę (T17, T19) | dziennik tylko do dopisywania, alerty, panel z filtrami. **Zrealizowane**. Centralny system logów: **Propozycja** | 3.6 |
| **A10** Mishandling of Exceptional Conditions | wysokie: przerwana oferta, awaria Stripe (T09, T28, T29) | wycofanie transakcji, limity czasu, 503 z czasem ponowienia, ogólny komunikat błędu. **Zrealizowane** | 3.3, 3.4, 3.6 |

Kilka znanych ataków nas nie dotyczy. Backend nie pobiera adresów podanych przez użytkownika, a jego wywołania sieciowe prowadzą do stałych hostów Stripe, Resend i Supabase, więc nie ma miejsca na SSRF (ang. *server-side request forgery*). Nie przetwarzamy XML, a pliki SVG odrzucamy, co wyklucza XXE (ang. *XML external entity*). Kod nie uruchamia poleceń systemowych i nie korzysta z NoSQL ani LDAP. Dane z zewnątrz czytamy tylko jako JSON, dlatego nie grozi nam też niebezpieczna deserializacja.

Lista OWASP nie obejmuje za to zagrożeń, które wynikają z samej aukcji: podbijania ceny (T10), fałszywych obrączek (T38), podmiany opisu po ofertach (T37) i przebijania w ostatniej sekundzie. Skaner ich nie znajdzie, bo każde pojedyncze żądanie jest poprawne.

# 5. Komponenty i znane podatności

## 5.1. Metoda

Wersje spisaliśmy z pliku `pnpm-lock.yaml` i z uruchomionych obrazów. 26 grudnia 2026 r. sprawdziliśmy je w GitHub Advisory Database, NVD i OSV, narzędziami `pnpm audit`, osv-scanner i Trivy oraz w komunikatach producentów. Same bazy by nie wystarczyły, bo ośmiu ostrzeżeń Next.js z 15 grudnia nie było jeszcze w globalnej bazie GitHuba. Przy każdej podatności pytaliśmy, czy dotyczy naszej wersji i czy używamy podatnej funkcji.

**Tabela 8.** Komponenty i wersje (stan na 26 grudnia 2026 r.)

<!-- w: 22,78 -->
| Obszar | Komponenty |
|---|---|
| Infrastruktura | Node.js 24.24.0, PostgreSQL 18.7, Caddy 2.11.9 (Go 1.27.3) |
| Frontend | Next.js 16.5.3, React 19.3.1, socket.io-client 4.8.4, Tailwind CSS 4.3.5 |
| Backend | NestJS 12.7.3 (WebSocket 12.7.6, Swagger 12.1.3), Express 5.3.0, Socket.IO 4.8.4, Prisma 7.9.1, pg 8.23.1, pino 10.4.0 |
| Bezpieczeństwo | argon2 0.45.3, otplib 13.6.0, `@nestjs/jwt` 12.0.5, jsonwebtoken 9.0.3, helmet 9.0.0, `@nestjs/throttler` 6.8.0 |
| Dane z zewnątrz | class-validator 0.15.1, class-transformer 0.5.1, multer 2.5.0, sharp 0.35.6, stripe 23.4.0 |
| Narzędzia | pnpm 12.30.1, TypeScript 6.0.3, ESLint 10.17.0, Jest 30.5.2, Mailpit 1.35.1, Stripe CLI 1.57.0 |

Pozostałe biblioteki, także przechodnie, i wszystkie oceny podatności są w pliku [10-komponenty-i-cve.md](https://github.com/JudiJudi6/golabex/blob/5be0831/docs/10-komponenty-i-cve.md). Pełny spis składników (SBOM, ang. *software bill of materials*) powstaje przy każdym przebiegu CI, czyli automatycznych testów na GitHubie.

## 5.2. Wynik

**Tabela 9.** Podatności wymagające decyzji

<!-- w: 32,34,34 -->
| Podatność | Czy nas dotyczy | Decyzja |
|---|---|---|
| CVE-2026-97054, wyścig w `net/http` (Caddy, Go 1.27.3) | **tak**: limit rozmiaru żądania używa podatnej funkcji; skutkiem jest zatrzymanie serwera | lokalnie zaakceptowana, bo port jest tylko na `127.0.0.1`; **do usunięcia przed wdrożeniem** (SD31) |
| CVE-2026-97044, wysokie zużycie CPU przez nazwę hosta (Caddy) | **tak**: w produkcji osiągalna przed zalogowaniem, przy nawiązaniu TLS | jak wyżej |
| 9 ostrzeżeń w narzędziach (`mysql2`, `effect`, `glob` i inne) | **nie w użyciu**: tylko migracje, testy i lint, bez danych użytkowników | 4 o wysokiej wadze są jawnymi wyjątkami w CI, do usunięcia przy aktualizacji |
| CVE-2025-55182 „React2Shell”, CVE-2025-29927 (Next.js), CVE-2026-113872 (`multer`), CVE-2025-65945 (`jws`), CVE-2023-4863 (libwebp w `sharp`) | **nie**: używamy poprawionych wersji | brak działań |

`pnpm audit --prod` nie zgłosił podatności w zależnościach produkcyjnych. Obu błędów Caddy nie usuwa aktualizacja, bo w dniu sprawdzenia nie było obrazu z poprawioną wersją Go. Potrzebny jest obraz z Go co najmniej 1.27.5 i `golang.org/x/net` 0.64.0 albo własna kompilacja.

Oceny „nie w użyciu” opierają się na czytaniu kodu i konfiguracji. Samych ataków na te podatności nie próbowaliśmy. Analizę trzeba powtórzyć przy każdej aktualizacji i przed wdrożeniem.

# 6. Weryfikacja

Zabezpieczenia sprawdzaliśmy głównie testami automatycznymi. Testy API działają na prawdziwym PostgreSQL, bo blokad wierszy nie da się wiarygodnie zasymulować. Stripe, Resend i Supabase są zastąpione atrapami, ale podpis webhooka liczy prawdziwa biblioteka Stripe.

**Tabela 10.** Wyniki testów i kontroli

<!-- w: 34,13,53 -->
| Kontrola | Data | Wynik |
|---|---|---|
| testy automatyczne | 27.12.2026 | zaliczone: 466 e2e, 264 jednostkowe backendu, 181 frontendu |
| próba na koncie testowym Stripe | 25.12.2026 | płatność kartą testową oznaczyła aukcję jako opłaconą, sfałszowany podpis dostał 400 |
| CI dla commita `5be0831` ([przebieg](https://github.com/JudiJudi6/golabex/actions/runs/52109734458)) | 27.12.2026 | 7 z 7 zadań: typy i lint, testy jednostkowe, e2e (2 części), audyt i SBOM, skan sekretów, obrazy |
| lokalna próba konfiguracji produkcyjnej | 26.12.2026 | TLS, nagłówki, porty, kopia i odtworzenie zgodne z założeniami |

Najwięcej mówią testy, które próbują złamać regułę. Dziesięć z nich jest w tabeli 11.

**Tabela 11.** Wybrane testy odrzucenia ataku

<!-- w: 9,49,42 -->
| Test | Atak | Oczekiwany wynik |
|---|---|---|
| V03 | użytkownik B otwiera lub zmienia zasób użytkownika A | 404, stan bez zmian |
| V07 | token z `alg: none`, obcym podpisem lub po terminie | 401 |
| V09 | ponowne użycie tokenu odświeżania | 401 i unieważnienie sesji |
| VE30 | 20 błędnych haseł jednocześnie | 5 ocenionych prób, jedna blokada |
| V24 | 20 ofert w tej samej chwili | cena i licznik zgodne z zapisanymi ofertami |
| VE01 | oferta czekała na blokadę dłużej niż do końca aukcji | 409, aukcja zakończona |
| V26 | webhook bez podpisu, ze starym lub cudzym podpisem | 400, płatność bez zmian |
| V28 | prawidłowy podpis, inna kwota lub waluta | płatność bez zmian, zdarzenie o wysokiej wadze |
| V29 | HTML, SVG lub PDF wysłany jako JPEG | 415, nic nie zapisano |
| V36 | rola aplikacji zmienia wpis w dzienniku | błąd bazy |

Przegląd kodu znalazł błędy, których testy początkowo nie obejmowały. Do każdego dopisaliśmy test:

- kupujący mógł zapłacić dwa razy za tę samą aukcję (VE09);
- sesja mogła przetrwać reset hasła wykonany w trakcie logowania (VE46);
- adres `/..//` w parametrze `next` przekierowywał po logowaniu na obcą stronę ([next-path.test.ts](https://github.com/JudiJudi6/golabex/blob/5be0831/frontend/lib/next-path.test.ts));
- limity liczyły każdy adres IPv6 osobno, więc jedna sieć mogła je obejść; teraz wspólny limit ma prefiks /64 (VE49).

Nie wykonaliśmy testów penetracyjnych ani obciążeniowych, a w CI nie ma skanera działającej aplikacji (SD14). XSS i konfigurację kontenerów sprawdzaliśmy ręcznie. Certyfikatu Let's Encrypt nie dało się przetestować bez publicznej domeny.

# 7. Scenariusz wdrożenia

Aplikacja nie działa na publicznym serwerze. W repozytorium jest gotowa konfiguracja produkcyjna ([docker-compose.prod.yml](https://github.com/JudiJudi6/golabex/blob/5be0831/docker-compose.prod.yml), [Caddyfile](https://github.com/JudiJudi6/golabex/blob/5be0831/caddy/Caddyfile)), którą uruchomiliśmy lokalnie. Serwer, domena, firewall, VPN i monitoring należą do etapu **Wdrożenie**.

## 7.1. Infrastruktura i rozmieszczenie

Zakładamy kilka tysięcy użytkowników i dziesiątki równoczesnych aukcji. Wystarczy jedna maszyna wirtualna w Unii Europejskiej (4 vCPU, 8 GB RAM, Ubuntu Server 24.04 LTS) z Docker Compose.

Lokalnie i w produkcji działa ten sam zestaw kontenerów, a plik produkcyjny tylko nadpisuje różnice. Dzięki temu zabezpieczenia sprawdzone lokalnie nie znikają na serwerze.

## 7.2. Sieć

**Tabela 12.** Dozwolony ruch sieciowy

<!-- w: 34,22,44 -->
| Ruch | Dozwolony | Zabezpieczenie |
|---|---|---|
| internet → 443 | tak | Caddy, TLS 1.2 i 1.3, HSTS |
| internet → 80 | tylko przekierowanie | 308 na HTTPS i odnowienie certyfikatu |
| internet → SSH | nie | tylko przez VPN, klucze zamiast haseł |
| internet → backend, baza | nie | brak opublikowanych portów |
| backend → baza | tak | wewnętrzna sieć bez wyjścia do internetu |
| frontend → baza, internet | nie | osobna sieć wewnętrzna |
| backend → Stripe, Resend, Supabase | tak | HTTPS do stałych hostów |

Porty trzeba zamknąć na firewallu dostawcy. UFW na serwerze nie wystarczy, bo Docker dodaje własne reguły przed regułami UFW i `ufw deny` nie zamknąłby portu opublikowanego przez kontener.

<!-- cm: 9.5 -->
![Rysunek 3. Rozmieszczenie komponentów w proponowanym wdrożeniu](diagrams/wdrozenie.png)

## 7.3. Konfiguracja i ochrona danych

Produkcja ma własne sekrety, osobny projekt Supabase i osobny klucz Stripe. Plik `.env` należy do roota i ma prawa `600`. Konfiguracja produkcyjna wymusza HTTPS, wyłącza dokumentację Swagger i Mailpit oraz odmawia załadowania danych demonstracyjnych. Migracje wykonuje jednorazowy kontener z osobną rolą, a backend nie zna jej hasła.

Dysk serwera powinien być szyfrowany. Klucz szyfrujący sekrety MFA trzeba przechowywać poza serwerem i osobno od kopii bazy, bo razem pozwalałyby odtworzyć kody użytkowników. Ochronę przed dużym zalewem żądań dałby Cloudflare. Po jego włączeniu trzeba by zmienić sposób odczytu adresu klienta, inaczej wszyscy użytkownicy mieliby wspólny limit logowania.

## 7.4. Utrzymanie

Co noc powstaje zrzut bazy szyfrowany narzędziem `age`. Klucz prywatny nie trafia na serwer, więc włamywacz nie odczyta starych kopii. Przechowujemy je 30 dni, także poza maszyną.

Przy odtwarzaniu kopia trafia najpierw do nowej bazy, a stara zostaje do czasu sprawdzenia. Wszystkie sesje są unieważniane. Blokady kont i aukcji wprowadzone po wykonaniu kopii trzeba powtórzyć. Możemy stracić dane z 24 godzin, a przywrócenie działania szacujemy na 2-4 godziny.

Poprawki krytyczne instalujemy w 48 godzin, wysokie w 7 dni. Przed aktualizacją powstaje kopia, a w razie problemów wracamy do poprzednich obrazów.

Wpisy dziennika usuwamy po 90 dniach, zakończone sesje po 30, a niepotwierdzone konta po 7. Administratorzy serwera mają imienne konta i co kwartał przeglądamy ich uprawnienia.

Procedury kopii, odtworzenia, aktualizacji i wycofania wykonaliśmy lokalnie, łącznie z uszkodzoną kopią i nieudaną migracją.

## 7.5. Awaria i incydent

**Tabela 13.** Reakcja na wybrane incydenty

<!-- w: 21,27,52 -->
| Zdarzenie | Jak je zauważymy | Pierwsze działania |
|---|---|---|
| przejęte konto administratora | alert e-mail o działaniach administratora | blokada konta poleceniem na serwerze, unieważnienie sesji, zmiana sekretu JWT, przegląd dziennika |
| wyciek bazy | zgłoszenie, nietypowy ruch | ocena zakresu, wylogowanie wszystkich, wymiana sekretów, zgłoszenie do PUODO w 72 godziny, informacja dla użytkowników |
| fałszywe webhooki | zdarzenia o złym podpisie | wymiana sekretu webhooka, porównanie płatności z panelem Stripe |
| awaria Stripe | błędy 503 przy płatności | wyniki aukcji są bezpieczne w bazie, ręczne przedłużenie terminu zapłaty |
| awaria serwera | zewnętrzny monitoring | nowa maszyna z tej samej konfiguracji i odtworzenie kopii |

## 7.6. Zagrożenia samego wdrożenia

Jedna maszyna oznacza jeden punkt awarii, a przejęcie hosta daje dostęp także do bazy. Przy tej skali to akceptujemy. Kolejnym krokiem byłaby zarządzana baza i druga instancja aplikacji. Kto ma dostęp do Dockera, ma w praktyce uprawnienia roota, dlatego krąg administratorów musi być mały.

# 8. Krytyczna ocena i dług bezpieczeństwa

## 8.1. Najsłabsze strony

Nie potrafimy udowodnić, że licytacja jest uczciwa. Chronimy aukcję przed ofertą spoza reguł, ale nie przed dwiema osobami w zmowie. Nasze reguły wykryją nieostrożnego oszusta. Kto użyje drugiej sieci i starszego konta, przejdzie niezauważony. Podobnie jest z obrączką: administrator ocenia wniosek hodowcy, ale nie może porównać numeru z rejestrem związku. W obu przypadkach potrzebne są dane spoza aplikacji.

Słabiej niż poufność i integralność wypada dostępność. Działa jedna instancja, liczniki limitów są w jej pamięci, a przed serwerem nie ma ochrony brzegowej. Restart zeruje liczniki żądań (blokada konta zostaje, bo jest w bazie). Do tego dochodzą dwie podatności Caddy, które pozwalają zakłócić działanie serwera bez logowania. Na aukcji kończącej się o ustalonej godzinie nawet krótka przerwa może zmienić wynik.

Niepełna jest też obsługa danych po wdrożeniu. Użytkownik nie może sam usunąć konta, choć RODO daje mu prawo żądania usunięcia danych. Kopia powstaje raz na dobę, a jej brak nie wywołuje alarmu. Po awarii moglibyśmy stracić oferty z całego dnia.

## 8.2. Granice zastosowanych zabezpieczeń

- MFA oparte na TOTP nie chroni przed fałszywą stroną, która od razu przekazuje kod dalej. Odporne na to są klucze WebAuthn (SD06).
- Szyfrowanie sekretu MFA chroni przy odczycie bazy. Kto może ją zmieniać, po prostu wyłączy MFA (SD33).
- Dziennik jest odporny na przejęcie aplikacji, ale nie na przejęcie serwera bazy (SD15).
- Limity według adresu IP utrudniają atak z jednego miejsca, a słabiej działają przeciw sieci wielu komputerów. Mogą też objąć wiele osób za wspólnym adresem.

## 8.3. Dług bezpieczeństwa

Dług to braki, które znamy i świadomie odkładamy. O priorytecie decyduje ryzyko oraz to, czy brak zaczyna szkodzić z chwilą uruchomienia. **P1** oznacza naprawę przed publicznym uruchomieniem, **P2** w pierwszym kwartale działania, a **P3** przy dalszym rozwoju.

**Tabela 14.** Najważniejsze pozycje długu

<!-- w: 7,43,8,32,10 -->
| ID | Brak i skutek | Ryzyko | Naprawa | Priorytet |
|---|---|---|---|---|
| SD31 | dwie podatności w obrazie Caddy → przerwa w działaniu | 4 | obraz z Go ≥ 1.27.5 lub własna kompilacja | **P1** |
| SD02 | brak ochrony brzegowej → zalew żądań | 4 | Cloudflare lub inny WAF | **P1** |
| SD22 | liczniki limitów w pamięci → zerowane po restarcie, osobne dla każdej instancji | 3 | wspólny magazyn, np. Redis | **P1** |
| SD09 | brak usuwania konta → niepełna realizacja praw z RODO | 3 | anonimizacja konta z zachowaniem transakcji | **P1** |
| SD45 | kopia raz na dobę, bez alarmu → utrata ofert i płatności | 3 | ciągła archiwizacja, alarm, próbne odtworzenia | **P1** |
| SD16 | retencja nie uruchamia się sama → dane przechowywane za długo | 2 | zadanie cykliczne z alarmem | **P1** |
| SD01 | niewykrywalna zmowa z różnych sieci | 4 | weryfikacja tożsamości | **P2** |
| SD03 | obrączka bez kontroli w rejestrze → sprzedaż nieistniejącego ptaka | 4 | współpraca ze związkiem lub kontrola dokumentów | **P2** |
| SD12 | jeden serwer → przerwa przy awarii | 4 | druga instancja, zarządzana baza | **P2** |
| SD05 | hasła niesprawdzane w wyciekach → łatwiejsze przejęcie konta bez MFA | 3 | Have I Been Pwned bez wysyłania hasła | **P2** |
| SD10 | brak centralnych logów → późne wykrycie ataku | 3 | logi poza serwerem, alerty | **P2** |
| SD14 | brak automatycznych skanów bezpieczeństwa w CI | 3 | OWASP ZAP, Semgrep lub CodeQL | **P2** |

Zaczęlibyśmy od obrazu Caddy, bo naprawa jest mała. Potem ochrona brzegowa z limitami, kopie i retencja, a na końcu usuwanie konta, które wymaga najwięcej zmian w kodzie.

## 8.4. Czego brakuje do uruchomienia

Najlepiej wypadają miejsca, w których regułę egzekwuje jeden mechanizm, a test próbuje ją złamać: składanie ofert, webhook płatności i kontrola dostępu. Gorzej jest tam, gdzie sama technika nie wystarcza, bo chodzi o uczciwość ludzi, albo gdzie potrzebna jest działająca infrastruktura. Do publicznego uruchomienia brakuje sześciu działań z priorytetem P1.

# 9. Podział prac, repozytorium i źródła

**Tabela 15.** Podział prac w zespole

<!-- w: 24,41,17,18 -->
| Obszar | Zakres | OWASP | Osoba |
|---|---|---|---|
| Uwierzytelnianie | konta, sesje, hasła, MFA, reset hasła | A04, A07 | **[DO UZUPEŁNIENIA]** |
| Aukcje i licytacja | reguły ofert, współbieżność, WebSocket, zdjęcia | A05, A06, A10 | **[DO UZUPEŁNIENIA]** |
| Uprawnienia i infrastruktura | role, panel admina, płatności, dziennik, wdrożenie | A01-A03, A08, A09 | **[DO UZUPEŁNIENIA]** |
| Część wspólna | model zagrożeń, weryfikacja, raport | wszystkie | cały zespół |

**Repozytorium:** [github.com/JudiJudi6/golabex](https://github.com/JudiJudi6/golabex). Instrukcja uruchomienia jest w pliku [README.md](https://github.com/JudiJudi6/golabex/blob/5be0831/README.md).

**Źródła:** [OWASP Top 10:2025](https://top10.owasp.org/2025/), [OWASP ASVS 5.0.0](https://owasp.org/www-project-application-security-verification-standard/), [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/), [OWASP API Security Top 10:2023](https://owasp.org/API-Security/), [NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html), [GitHub Advisory Database](https://github.com/advisories), [NVD](https://nvd.nist.gov/), [OSV](https://osv.dev/).
