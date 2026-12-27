# Design: wygląd interfejsu

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 (przed E0a); ekrany auth z §6 ZROBIONE w E1/E2; ekrany E3 (§9.1)
po /plan-design-review 2026-12-24; ekrany E4 (katalog, strona aukcji bez ofert, szkic i zdjęcia, moje aukcje, admin
aukcji) po /plan-design-review 2026-12-24 w `auctions.md` §12 (DE1-DE16); ekrany E5 (licytacja, „My bids”) ZROBIONE,
`bidding.md` §12 (DB1-DB12). Decyzje: D7 (UI po angielsku), D18 (CSP, brak
zewnętrznych zasobów), D31 (szkic aukcji).

Wygląd nie jest przedmiotem oceny, ale aplikacja ma wyglądać spójnie i czytelnie na obronie. Zasada: prosto,
jasno, dużo powietrza, jeden kolor akcji. **Wszystko w tym dokumencie to UX; uprawnienia egzekwuje serwer**
(CLAUDE.md §1.2).

## 1. Paleta „gołębia szarość + opalizująca szyja”

Neutralne szarości jak upierzenie gołębia, kolor główny: zieleń-turkus z połysku szyi, akcent: fiolet z tego
samego połysku (tylko do elementów „na żywo”). Jeden tryb jasny.

| Token | Hex | Użycie | Kontrast na `surface` / `background` |
|---|---|---|---|
| `background` | `#F6F7F9` | tło strony | - |
| `surface` | `#FFFFFF` | karty, formularze | - |
| `border` | `#E1E5EA` | obramowania, separatory | dekoracyjny |
| `text` | `#1C2430` | tekst główny | 15.62:1 / 14.57:1 |
| `muted` | `#5D6776` | tekst pomocniczy, etykiety | 5.73:1 / 5.34:1 |
| `primary` | `#2E6F73` | przyciski główne, linki, focus | 5.77:1 / 5.39:1 (biały tekst na `primary`: 5.77:1) |
| `primary-hover` | `#255B5F` | hover, odwiedzone linki w treści | 7.66:1 / 7.15:1 |
| `primary-soft` | `#E3F0F0` | tła wyróżnień, `::selection`, placeholder zdjęcia | tło |
| `accent` | `#6B4AA6` | znacznik LIVE, błysk nowej oferty | 6.66:1 / 6.21:1 |
| `success` | `#276749` | opłacone, zaakceptowane | 6.73:1 / 6.27:1 |
| `warning` | `#975A16` | kończy się, oczekuje na płatność | 5.54:1 / 5.17:1 |
| `danger` | `#C53030` | błędy, zablokowane, ostatnie 2 min | 5.47:1 / 5.10:1 |

Wartości policzone wzorem WCAG 2.x (luminancja względna); wszystkie kolory tekstu spełniają AA (≥ 4.5:1) na obu
tłach. `warning` i `success` zmienione przy przeglądzie (DES-17). `/design-review` po E4 sprawdza je na żywych ekranach. Kolor nigdy nie jest jedynym nośnikiem znaczenia: zawsze obok tekst (DES-14).

## 2. Typografia, kształt, ruch

- **IBM Plex Sans** (UI i treść) i **IBM Plex Mono** (kody odzyskiwania, numery obrączek) przez `next/font/google`:
  pliki pobierane przy buildzie i serwowane z własnej domeny, zgodne z CSP (DES-17).
- Skala: 14 px pomocniczy, 16 px treść, 20/24/32 px nagłówki; cena na stronie aukcji 32 px. Cyfry tabelaryczne dla
  cen i czasu.
- Zaokrąglenia: 6 px pola i przyciski, 10 px karty i panele, pełne dla odznak.
- Karty bez cienia, tylko `border`; cień (`0 4px 12px` w odcieniu `text` o niskiej przezroczystości) wyłącznie dla
  nakładek (modal, szuflada, toast).
- Powierzchnie przeglądarki: pierścień focusu 2 px `primary` z odsunięciem 2 px, `::selection` na `primary-soft`,
  `caret-color` `primary`.
- Znak marki w nagłówku: „GołąbEx” tekstem 20 px półgruby w kolorze `primary`.
- Jeden autorski ruch: błysk nowej oferty w historii (tło `accent` 10% → przezroczyste, 600 ms, ease-out),
  wyłączony przy `prefers-reduced-motion`.
- Style wyłącznie klasami Tailwind; props `style` w TSX zakazany regułą lint (CSP `style-src` z nonce, ENG-21).

## 3. Komponenty

Przycisk (primary/secondary/danger), pole formularza z widoczną etykietą i błędem pod polem, karta aukcji (zdjęcie
4:3, tytuł, cena, licznik czasu, liczba ofert), odznaka statusu, licznik czasu, tabela (panel admina), toast
(`role="status"`), modal (pułapka focusu, powrót focusu), szkielety ładowania kart i tabel. Placeholder zdjęcia:
inline SVG sylwetki gołębia na `primary-soft`, 4:3, `alt="No photo"` (DES-11). Kadr 4:3 trzyma się góry zdjęcia
(`object-position: 50% 10%`), bo w pionowych zdjęciach głowa gołębia jest wysoko, a środek kadru ją ucinał. Zdjęcia zwykłym `<img>`, bez
`next/image`; `onError` → jedno ponowne pobranie `GET /auctions/:id` i podmiana URL (DES-12).

## 4. Tailwind 4

Tokeny w `frontend/app/globals.css` w `@theme` (`--color-primary: #2E6F73;` itd.), bez zewnętrznych bibliotek UI.

## 5. Trasy (tabela autorytatywna, DES-1)

`auth.md` §6 i `payments.md` §6 odwołują się do tej tabeli. Przekierowanie przy braku sesji: `/login?next=<ścieżka>`;
przy złej roli: `/`; admin bez MFA: `/account/security?setup=required`.

| Ścieżka | Ekran | Rola | Źródło danych |
|---|---|---|---|
| `/` | katalog z filtrami (desktop po lewej, mobile w szufladzie) | wszyscy | `GET /auctions` |
| `/auctions/[id]` | strona aukcji (§7) | wszyscy | `GET /auctions/:id`, `GET /:id/bids`, WS |
| `/login`, `/login/mfa`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | auth (§6) | gość | `/auth/*` |
| `/account` | profil | U | `/me`, `PATCH /account/profile` |
| `/account/security` | hasło, MFA | U | `/account/password`, `/account/mfa/*` |
| `/account/bids` | moje oferty | B | `GET /account/bids` |
| `/account/won` | wygrane i płatności | B | `GET /account/won` |
| `/account/breeder-application` | wniosek hodowcy (§9) | BUYER | `/account/breeder-application` |
| `/breeder/auctions` | moje aukcje ze stanem płatności | H | `GET /account/auctions` |
| `/breeder/auctions/new` | krok 1: szczegóły, „Save draft” zapisuje szkic (`auctions.md` §12, DE2) | H | `POST /auctions` |
| `/breeder/auctions/[id]/edit` | szkic albo aukcja bez ofert: 1 Details, 2 Photos (0-5), 3 Publish | H + właściciel | `PATCH /auctions/:id`, `/photos`, `/publish`, `/cancel` |
| `/admin` | przekierowanie do `/admin/reports` | A | - |
| `/admin/users`, `/admin/applications`, `/admin/auctions`, `/admin/reports`, `/admin/events` | panel admina | A | `/admin/*` |
| `/admin/auctions/[id]` | rewizje pole po polu (przed/po) | A | `GET /admin/auctions/:id/revisions` |
| `not-found`, `error` | strony błędu (`error` pokazuje `requestId`) | wszyscy | - |

Nawigacja wg roli: gość (Browse, Log in, Register); BUYER (Browse, My bids, Won, Account); BREEDER (to samo + My
auctions; „New auction” jako przycisk na `/breeder/auctions`, DE3); ADMIN (Reports, Applications, Users, Auctions, Events, Account, bez linków handlowych, D13);
ADMIN bez MFA (tylko „Set up MFA” i „Log out”). Linki pojawiają się razem z ekranem, do którego prowadzą (stan E3:
§9.1). Jeden kliencki `AuthProvider` (jedno współdzielone pobranie `/me`, ponawiane
przy powrocie focusu okna i po 403 z powodu roli) i jeden wrapper `RequireRole` (role, opcjonalnie MFA) ze
szkieletem w czasie ładowania, więc treść admina nie mignie BUYER-owi. `next` walidowany: tylko ścieżka względna
zaczynająca się od jednego `/` (odrzuca `//evil`, `https://`).

## 6. Ekrany auth (DES-9)

- Login: 401 zawsze ten sam tekst (D30, D47), a pod nim rozwijana podpowiedź „Just registered? Confirm your email first” z ponownym wysłaniem linku; 429 z
  czasem. Nieudane wylogowanie zostawia użytkownika zalogowanego i pokazuje błąd w nagłówku.
- `/login/mfa`: pole 6 cyfr `autocomplete="one-time-code"`, przełącznik „Use a recovery code”
  (`xxxxx-xxxxx-xxxxx-xxxxx`); wygasłe wyzwanie → `/login` z „Session timed out, sign in again”.
- Rejestracja: ekran „Check your inbox” identyczny dla nowego i istniejącego adresu, z ponownym wysłaniem.
- `/verify-email`, `/reset-password`: token z `location.hash` (ENG-20), stany verifying → sukces → nieważny/wygasły
  token z formularzem ponownego wysłania; podpowiedź „12-128 characters”, błędy `fields` pod polami.
- Token z hasha ma ściśle sprawdzany kształt (43 znaki base64url, `frontend/lib/url-token.ts`); zły kształt to od
  razu ekran „Link not valid”, bez żądania do API (VX13, /qa E1).
- **Formularze są niekontrolowane** (stan E1): pola mają `name` i ewentualnie `defaultValue`, a `useSubmit`
  (`frontend/lib/use-submit.ts`) czyta wartości z `FormData` w chwili wysłania. Powód: strona renderuje się po stronie
  serwera, a kontrolowany `<input value>` przy hydratacji nadpisywał tekst wpisany przed załadowaniem JS (/qa E1,
  ISSUE-001). Ostatnio wysłane wartości są dostępne jako `values` (np. e-mail w „Check your inbox”).
- Konfiguracja MFA (wymaga hasła): QR jako `<img src="data:…">`, sekret tekstem, pole kodu; po włączeniu pełnoekranowe
  kody odzyskiwania w siatce Plex Mono (jedna kolumna poniżej `sm`, dwie od `sm`), „Copy” i „Download .txt” (Blob po
  stronie klienta); gdy przeglądarka odmówi zapisu do schowka, komunikat „The browser blocked copying…” (/qa
  2026-12-24, ISSUE-001), wymagany checkbox „I saved these codes”, ostrzeżenie `beforeunload`.
- Po zmianie hasła i włączeniu MFA: „Other devices were signed out”.
- Admin bez MFA: zamknięta powłoka (logo, „Set up MFA”, Log out), „Administrators must enable two-factor
  authentication”; po zapisaniu kodów zostaje na `/account/security` z pełnym nagłówkiem, przejście do `/admin`
  dochodzi w E3 razem z panelem.
- Nagłówek na wąskim ekranie: nazwa użytkownika ukryta poniżej `sm`, linki nie zawijają się (/qa 2026-12-24).

## 7. Strona aukcji (DES-2, DES-3, DES-5, DES-6)

Blok oferty, historia i `/account/bids` po przeglądzie E5: `bidding.md` §12 (DB1-DB12); treść niżej jest z nim zgodna.

**Układ.** Desktop w dwóch kolumnach. Lewa: galeria (4:3, miniatury, przyciski i strzałki; klik w zdjęcie otwiera je
w całości, bez przycięcia, w `Dialog` z `lightbox`: Esc, „Close” i klik w tło zamykają, strzałki zmieniają zdjęcie), dane gołębia (numer
obrączki w Plex Mono, rasa, płeć, rok wylęgu, `displayName` sprzedawcy), opis jako zwykły tekst. Prawa, przyklejona:
odznaka statusu, cena (32 px), licznik i liczba ofert, blok oferty, podpowiedź „Bids in the last 2 min extend the
auction by 2 min”, historia na żywo (5 ostatnich, „Show all N bids” w dialogu). Mobile: galeria pierwsza, dolny
przyklejony pasek (cena + licznik + „Bid” przewijający do formularza), ukryty, gdy formularz oferty widać (DB5, DB6).

**Warianty bloku oferty.** Gość: „Log in to bid” → `/login?next=/auctions/<id>`. Właściciel: Edit / Photos /
Cancel, przy `bidCount > 0` „Locked: auction has bids”. ADMIN: „Admins don't bid” + Block / History. Zwycięzca po
zakończeniu: blok „Pay now” (§8). Inni po zakończeniu: cena końcowa.

**Czas.** `serverNow` z `auctionDetail`, odpowiedzi 201 i `bid.placed`; offset `serverNow - Date.now()` liczony przy
każdym odbiorze; licznik = `endsAt - (Date.now() + offset)`. Stany: `LIVE` → `ENDING` (< 2 min, `danger`, podpowiedź
wyróżniona) → `CLOSING` (lokalne zero przed `auction.ended`: „Auction is closing…”, formularz wyłączony) → `ENDED`;
brak `auction.ended` w 30 s od zera → ponowne pobranie REST. Późniejszy `endsAt` w `bid.placed` → notka 5 s
„Extended to <HH:MM:SS> after a late bid”. Format licznika: > 24 h „Ends Tue 24 Dec, 18:00”, < 24 h „5h 12m”, < 1 h
„mm:ss”. Serwer rozstrzyga czas wyłącznie sam (D9).

**Połączenie WS.** Odznaka LIVE (`accent`) tylko przy połączeniu; rozłączenie: „Reconnecting…”, cena wyszarzona,
„Price may be outdated”; formularz zostaje włączony (DB8); po połączeniu pobranie REST (odświeża też URL-e zdjęć).
Pierwsze łączenie jest ciche, ostrzeżenie dopiero po 5 s (DB7).

**Formularz oferty (stany).**

| Stan / odpowiedź | Zachowanie |
|---|---|
| idle | pole z `minNextBid`, podpowiedź „Minimum bid X”; pod przyciskiem „Bids are binding” (DB2) |
| kwota > 2× `minNextBid` | dialog „Bid <kwota>? Current price is <cena>” |
| submitting | „Placing bid…”, pole zablokowane |
| 201 | trwałe „You're the highest bidder.” zamiast formularza (DB4) |
| `BID_TOO_LOW` | „Someone bid first. Minimum is now X” i przycisk „Use X”; kwota w polu bez zmian (DB1) |
| `BID_TOO_HIGH` | błąd inline z `details.maxBid` |
| `ALREADY_LEADING` | stan prowadzenia (także po ponowieniu) |
| `AUCTION_ENDED` / `AUCTION_NOT_ACTIVE` | stan zakończenia |
| `OWN_AUCTION` | wariant właściciela |
| 429 | „Too many bids, wait a moment” z `Retry-After` |
| 401 | jedno odświeżenie, potem `/login?next=/auctions/<id>`; oferta nigdy nie jest wysyłana ponownie po logowaniu |
| 404 | nakładka niedostępności (§9) |
| 503 | „The service is busy. Your bid was not placed.” |
| 500 / timeout / sieć | pobranie `GET /auctions/:id`; `isLeading` → sukces (DX-10) |
| `bid.placed` w trakcie pisania | gdy wpisana kwota < nowe minimum: ostrzeżenie pod polem, wartość nienadpisana |

**Ja w historii.** „You” wszędzie, gdzie `bidderAlias === myAlias` (także w zdarzeniach WS). `bid.placed` z innym
aliasem, gdy widz prowadził: „You've been outbid. The price is now X” jako `alert`, bez przenoszenia focusu (DB3).

## 8. Płatność i stany po zakończeniu (DES-7, DES-8, DES-14)

Po przeglądzie E6: `payments.md` §14 (DP1-DP13); treść niżej jest z nim zgodna.

- Kupujący z płatnością `PENDING`: globalny baner pod nagłówkiem „You won <title>. Pay <kwota> by <data> (<pozostało>).”
  z linkiem „Review and pay” do strony aukcji (kilka płatności: do `/account/won`); ukryty tam, gdzie jest przycisk zapłaty.
  Po logowaniu bez `?next=` pierwszy ekran to `/account/won`.
- Powrót z `success_url`: „Payment processing…”, odpytywanie co 3 s przez 60 s (stan z serwera, nie z adresu), potem „Still processing. Stripe
  hasn't confirmed the payment yet. Reference: <paymentId>.” z przyciskiem „Check again” (DX-10); w tym czasie wiersz nie ma „Pay now”.
- Powrót z `cancel_url`: „Payment not completed. You can still pay.”.
- Płatność `EXPIRED`: „The payment window closed on <data>. The sale was cancelled.”; odpowiedzi na „Pay”: `payments.md` §14.4.
- `PAID` dla kupującego: „You paid <kwota>. Handover is arranged outside GołąbEx.”, na `/account/won` „Paid on <data>”.
- Macierz status × widz (zawsze tekst obok koloru): odznaka ma jeden tekst na status, zdanie obok zależy od widza (DP8):

| Status | Publicznie | Sprzedawca | Zwycięzca | Admin |
|---|---|---|---|---|
| `DRAFT` | 404 | „Draft” (neutralny) | - | „Draft” |
| `ACTIVE` | „Live” (`accent`) | „Live” | - | „Live” |
| `AWAITING_PAYMENT` | „Ended” (neutralny) | „Awaiting payment” (`warning`), „Until <data>” | „Awaiting payment”, „You won this auction. Pay by <data>” | „Awaiting payment” |
| `PAID` | „Ended” | „Paid” (`success`), „On <data>” | „Paid”, „You paid <kwota>” | „Paid” |
| `UNPAID` | „Ended” (API zwraca `ENDED`, D39) | „Unpaid” (`danger`), „The buyer didn't pay in time” | „Unpaid”, „The payment window closed on <data>” | „Unpaid” |
| `ENDED_NO_BIDS` | „Ended, no bids” | „Ended, no bids” | - | to samo |
| `CANCELLED` | 404 | „Cancelled” | - | „Cancelled” |
| `BLOCKED` | 404 | „Blocked: <reason>” (`danger`) | „This auction is no longer available” | „Blocked” |

## 9. Konto, moderacja, nakładki (DES-10, DES-13)

- `/account/breeder-application`: brak wniosku (formularz), oczekujący (data), zaakceptowany, odrzucony
  (`decisionReason` i „Apply again”). Po zmianie roli jednorazowo „You're now a breeder. List your first pigeon”.
- `auction.blocked` albo anulowanie oglądanej aukcji: nakładka „This auction is no longer available” z linkiem do
  katalogu i wyłączonym formularzem; właściciel widzi „Blocked by moderator: <reason>”.
- Akcje destrukcyjne admina (blokada użytkownika, aukcji, odrzucenie wniosku): modal z wymaganym powodem (5-500
  znaków, licznik), opisem skutków („This signs the user out, blocks their active auctions and expires pending
  payments.”) i jednym przyciskiem `danger`; bez powodu żądanie nie jest wysyłane. Tekst skutków opisuje tylko to,
  co serwer naprawdę robi w danym etapie (DR6): w E3 blokada użytkownika to „This signs the user out of every device
  and stops them from signing in. They get an email without your reason.”; zdania o aukcjach i płatnościach dochodzą
  w E4 i E6 razem z kodem. Tekst E4: `auctions.md` §12.8.

## 9.1. Konto i panel admina w E3 (po /plan-design-review 2026-12-24)

Tryb: aplikacja (zadanie do wykonania, nie prezentacja). Tabele i formularze, bez kart jako układu, język użytkowy
(co to jest, co zrobić). Decyzje DR1-DR15 w `admin.md` §11.

**Nawigacja (DR1).** Nagłówek w E3: BUYER i BREEDER: Browse, Account (My bids, Won, My auctions dochodzą w E4-E6);
ADMIN: Users, Applications, Account (od E7 kolejność z §9.2); ADMIN bez MFA bez zmian (§6). „Account”
zastępuje dzisiejszy link „Security”. Bieżąca sekcja: `aria-current="page"`, tekst `primary` i podkreślenie.

```
/account, /account/security, /account/breeder-application     /admin/users (/admin: do E7 tutaj)
┌ GołąbEx            Browse  Account  Log out ┐   ┌ GołąbEx        Users  Applications  Account  Log out ┐
│ Account                               (h1)  │   │ Users                                        (h1)   │
│ Profile | Security | Breeder application    │   │ [Search e-mail or name    ] [Role ▾] [Status ▾] [Search]
│ ─────────────────────────────────────────── │   │ 42 users                             (role=status) │
│ zawartość zakładki, jedna kolumna ≤ 640 px  │   │ ┌ tabela (przewijana poziomo) ───────────────────┐ │
│  h2 sekcji, pola z etykietą, przycisk       │   │ │ User │ Role │ Status │ MFA │ Joined │ Action    │ │
└─────────────────────────────────────────────┘   │ └────────────────────────────────────────────────┘ │
                                                  │ [Previous]        Page 2 of 3          [Next]      │
                                                  └────────────────────────────────────────────────────┘
```

**Konto (DR1).** `frontend/app/account/layout.tsx`: h1 „Account”, pasek zakładek-linków (Profile `/account`, Security
`/account/security`, Breeder application `/account/breeder-application`, ta ostatnia tylko BUYER i BREEDER). Strony
zakładek mają h2. Ekran kodów odzyskiwania (§6) zostaje pełnoekranowy. Kolejność na ekranach:
- Profile: e-mail i rola tylko do odczytu („Buyer”, „Breeder”, „Administrator”), potem pole „Display name”
  (`defaultValue` z `/me`, podpowiedź „3-40 letters, digits, spaces, dots, dashes or underscores”, `maxLength` 40),
  „Save”.
- Security: najpierw h2 „Password”, potem h2 „Two-factor authentication” (istniejące komponenty E2). Formularz hasła
  (DR7): „Current password”, „New password” (`autocomplete="new-password"`, podpowiedź „12-128 characters”), „Change
  password”; bez pola powtórzenia (spójnie z rejestracją, menedżer haseł i reset hasła pokrywają literówkę).
- Breeder application: stany w tabeli niżej; pola „Farm name”, „Registry number” (Plex Mono w odczycie), „Region”,
  „Why do you want to sell?” (textarea, licznik `n / 1000`).

**Admin (DR2, DR3).** `/admin` przekierowuje do `/admin/users` (od E7 do `/admin/reports`, §9.2). Każdy ekran: h1, pasek filtrów, licznik
wyników w regionie `role="status"`, tabela, stronicowanie „Previous / Page X of Y / Next” (20 na stronę).
- Users: wyszukiwanie (etykieta „Search”, maks. 100 znaków), „Role” (Any role, Buyer, Breeder, Administrator),
  „Status” (Any status, Active, Pending verification, Blocked), przycisk „Search”. Kolumny: User (nazwa nad e-mailem),
  Role, Status (odznaka), MFA („On”/„Off”), Joined, Action. Akcja: wiersz z rolą `ADMIN` (także własny) bez przycisku
  („-” i tekst dla czytnika „No actions for administrators”); `ACTIVE` i `PENDING_VERIFICATION` → „Block” (modal §9);
  `BLOCKED` → „Unblock” bez modala (przywrócenie, nie akcja destrukcyjna).
- Applications: zakładki-linki Pending (domyślnie), Approved, Rejected (`?status`). Kolumny: Applicant (nazwa nad
  e-mailem), Farm, Registry no., Region, Submitted, oraz „Review” (Pending) albo Decision (odznaka i powód obcięty do
  jednej linii z pełnym tekstem w `title`). „Review” otwiera dialog z wszystkimi polami (motywacja
  `whitespace-pre-wrap break-words`) i przyciskami „Approve” (primary), „Reject” (danger, rozwija w tym samym dialogu
  pole powodu 5-500 z licznikiem i przycisk „Reject application”), „Cancel”. Tabela zamiast kart: motywacja do 1000
  znaków nie mieści się w komórce, a decyzja wymaga przeczytania całości (DR3).

**Stany (DR4, DR5, DR7).** Każdy błąd biznesowy inline w miejscu akcji (§10), 500 z `requestId`.

| Ekran / akcja | Ładowanie | Pusto | Błąd | Sukces |
|---|---|---|---|---|
| Profile: zapis | przycisk „Saving…”, pole zablokowane | - | `fields` pod polem | „Profile saved.”, `reload()` (nazwa w nagłówku) |
| Hasło: zmiana | „Changing…” | - | `INVALID_CREDENTIALS` → „The current password is not correct.” i `reload()` (blokada z D6 p.9 unieważniła sesję → `/login?next=`); słabe hasło → reguła pod polem | formularz wyczyszczony, „Password changed. Other devices were signed out.” |
| Wniosek: odczyt | szkielet formularza | brak wniosku → formularz z jednym zdaniem „Breeders can list pigeons for auction. An administrator reviews each application.” | błąd ogólny z „Try again” | - |
| Wniosek: stan | - | - | - | `PENDING`: „Submitted on <data>. An administrator will review it.” i pola tylko do odczytu; `APPROVED`: „You're a breeder.” (wejście do aukcji w E4); `REJECTED`: „Not approved: <decisionReason>” (zwykły tekst, `whitespace-pre-wrap`) i „Apply again” (formularz z poprzednimi wartościami) |
| Wniosek: wysłanie | „Submitting…” | - | `APPLICATION_OPEN` → stan oczekujący po ponownym `GET`; `fields` pod polami | stan `PENDING` |
| Wniosek: ADMIN (wejście z adresu) | - | „Breeder applications are for buyer accounts.” | - | - |
| Users: lista | 5 wierszy szkieletu w tabeli | „No users match.” + „Clear filters” | błąd ogólny z „Try again”; `FORBIDDEN` → `reload()` (DR15) | licznik „42 users” |
| Users: Block | w modalu „Blocking…” | - | błąd w modalu, modal otwarty | modal zamknięty, wiersz z odpowiedzi (`BLOCKED`), komunikat „Blocked <e-mail>. Their sessions were signed out.”, focus na „Unblock” |
| Users: Unblock | „Unblocking…” w wierszu | - | błąd pod tabelą | wiersz z odpowiedzi; „Unblocked <e-mail>.” albo przy `PENDING_VERIFICATION` „Unblocked. <e-mail> still has to verify their email.” |
| Applications: lista | szkielet | Pending: „No pending applications.”; inne: „No approved applications.” / „No rejected applications.” | jak Users | licznik |
| Applications: decyzja | „Approving…” / „Rejecting…” | - | `APPLICATION_NOT_PENDING` w dialogu („…Refresh the list.”), zamknięcie dialogu odświeża listę | dialog zamknięty, lista odświeżona, „Approved. <nazwa> is now a breeder.” / „Rejected. <nazwa> was emailed the reason.” |

Po mutacji, która opróżniła stronę > 1, lista przechodzi na stronę poprzednią (DR13).

**Podróż (storyboard).**

| Krok | Użytkownik robi | Czuje | Co to wspiera |
|---|---|---|---|
| 1 | kupujący otwiera Account → Breeder application | ciekawość, „ile to roboty?” | jedno zdanie celu, cztery pola, licznik motywacji |
| 2 | wysyła wniosek | niepewność | stan `PENDING` z datą i zapowiedzią przeglądu |
| 3 | admin otwiera Applications | rutyna | domyślnie Pending, licznik, jedna akcja na wiersz |
| 4 | admin czyta i odrzuca | odpowiedzialność | cały tekst w dialogu, powód obowiązkowy, widoczne „wyśle e-mail” |
| 5 | kupujący wraca | rozczarowanie | powód zwykłym tekstem i „Apply again” z poprzednimi wartościami |
| 6 | admin blokuje konto | napięcie, ryzyko błędu | modal: skutki prawdziwe dla etapu, powód, jeden przycisk `danger`, e-mail celu w tytule |

**Komponenty (DR8, DR9).** Rozszerzenie `frontend/components/ui.tsx`, bez bibliotek UI: `Button` wariant `danger`;
`TextArea` (etykieta, podpowiedź, błąd, licznik `n / max` powiązany `aria-describedby`); `SelectField` (natywny
`<select>`); `StatusBadge` (pigułka `rounded-full`, obramowanie i tekst w kolorze tokenu, zawsze z tekstem: Active
`success`, Pending verification `warning`, Blocked `danger`, Pending `warning`, Approved `success`, Rejected `danger`);
`Dialog` (natywny `<dialog>` z `showModal()`: tło nieaktywne, Esc zamyka; `aria-labelledby`, focus na pierwszym polu,
powrót focusu do wyzwalacza; cień z §2); `Pagination`; `TableScroll` (kontener `overflow-x-auto`, `role="region"`,
`aria-label`, `tabIndex={0}`); `RequireRole` (§5, szkielet w czasie ładowania, zła rola → `/`, gość →
`/login?next=`). Daty: `frontend/lib/format.ts` `formatDateTime` (`en-GB`, data średnia, godzina krótka, strefa
krótka), test Jest (DR14).

**Komunikaty pól (DR10).** Backend zwraca tylko kod reguły (`isLength`, `matches`), a dzisiejsza mapa
`field-messages.ts` ma jeden tekst na kod (dla `matches` tekst o nazwie wyświetlanej). `fieldErrors` dostaje mapę
nadpisań per formularz, kluczowaną nazwą pola: „Use 3-100 characters on one line.” (farmName), „Use 3-40 characters
on one line.” (registryNumber), „Use 2-60 characters on one line.” (region), „Use 20-1000 characters.” (motivation),
„Use 5-500 characters.” (reason). Pola powtarzają limity atrybutami `minLength`/`maxLength` (wygoda; rozstrzyga serwer).

**Filtry (DR13).** Stan filtrów i strony w adresie (`?q&role&status&page`, `router.replace`), więc odświeżenie i
„Wstecz” zachowują widok; zmiana filtra zeruje stronę do 1; wyszukiwanie wysyła się przyciskiem albo Enterem, nie
przy każdym znaku (bez lawiny żądań na limitach).

**Responsywność i dostępność (DR11, DR12).** Poniżej `md` pasek filtrów w jednej kolumnie (pola na pełną szerokość),
od `md` w jednym wierszu. Tabele `min-w-[760px]` w `TableScroll`. Dialog `w-[calc(100%-2rem)] max-w-lg`, `max-h-[90vh]`
z przewijaniem treści. Przyciski i linki zakładek ≥ 44 px. Tabela z `<caption class="sr-only">` i `<th scope="col">`;
przyciski akcji z nazwą zawierającą e-mail celu („Block buyer1@example.test”); licznik wyników i komunikaty po
akcjach w regionie `role="status"`; po zamknięciu dialogu focus wraca do wyzwalacza, po blokadzie i odblokowaniu na
nowy przycisk wiersza.

**403 w panelu (DR15).** `FORBIDDEN` z listy albo akcji admina → `reload()` (rola mogła się zmienić; `RequireRole`
przekieruje), `MFA_REQUIRED` → `AdminMfaGate` po `reload()`.

## 9.2. Moderacja i dziennik w E7 (po /plan-design-review 2026-12-25)

Tryb: aplikacja, jak §9.1 (tabele, dialogi, bez kart). Decyzje DR16-DR27 w `admin.md` §13. Wszystko, czego tu nie ma, działa jak w §9.1.

```
nagłówek ADMIN: Reports · Applications · Users · Auctions · Events · Account
/admin ──► /admin/reports ──► dialog Review ──► Dismiss report | Block auction (powód)
                 └── tytuł aukcji (nowa karta) ──► /auctions/[id] ── Block / Unblock + View history
/admin/auctions/[id]: tytuł, odznaka, Block / Unblock, historia zmian
/admin/events: filtry w adresie ◄── link z e-maila o alercie (?severity=HIGH&type=…)
```

**Reports (DR16, DR17).** h1 „Reports”, zakładki Open / Dismissed / Action taken (jak Applications), licznik, tabela od najnowszych: Auction (tytuł,
pod nim odznaka statusu), Reason, Details (do 2 wierszy), Reporter, Reported, Action albo Decision (odznaka i notatka). „Review” otwiera dialog
„Report: <powód>”: aukcja z linkiem „Open auction (new tab)”, status, zgłaszający, data, pełny opis (`whitespace-pre-wrap`). Przyciski: Cancel, „Dismiss”
(zwykły), „Block auction” (`secondary-danger`). Po wyborze ten sam dialog pokazuje jedno pole i jeden przycisk potwierdzenia:
- Dismiss: „Note (visible to administrators only)”, „Dismiss report”;
- Block: tekst skutków (niżej), „Reason (sent to the seller)” z podpowiedzią „Don't mention the report or who sent it.”, „Block auction” (`danger`).
Aukcja `CANCELLED`: bez „Block auction”, zdanie „The auction is cancelled, so there's nothing to block.”

**Skutki blokady (DR18)** zależą od statusu i mówią tylko to, co robi serwer (D42):
- zawsze: „The auction disappears for everyone except the seller, and its open reports are closed. The seller gets an email with your reason.”
- `ACTIVE`: „Bidding stops.”; `AWAITING_PAYMENT`: „The winner can no longer pay and gets an email without your reason.”; `PAID`: „The payment stays
  as it is. A refund has to be made in Stripe.”;
- na końcu, czy da się to cofnąć (DR27, D42 p.2): `ACTIVE` „You can unblock it only until it ends.”, pozostałe „This can't be undone.”

**Aukcja u admina (DR19).** Ten sam blok akcji na `/auctions/[id]` i `/admin/auctions/[id]`: „Block auction” dla statusów publicznych; `BLOCKED`: „Reason:
<powód>” i „Unblock auction” bez dialogu (przywrócenie), a po końcu aukcji zamiast przycisku „It ended <data>, so it can't be unblocked.” Szkic i anulowana: brak akcji.
Po akcji komunikat `role="status"` („Auction blocked.” / „Auction unblocked. It's live again.”) i odświeżona historia.

**Events (DR20, DR21).** h1 „Security events”, filtry: Type (nazwy z kodu, te same co w e-mailu i w D15), Severity, From, To (`datetime-local`, czas lokalny; w adresie ISO UTC),
„Apply”. Filtr użytkownika włącza kliknięcie nazwy w wierszu; nad tabelą „Only events of <nazwa>” i „Show all users”. Tabela: When (z sekundami), Event
(typ `font-mono`, pod nim odznaka: `INFO` neutralna, `WARN` `warning`, `HIGH` `danger`), User („-” gdy brak), IP, Details. Details: natywne `<details>` „Show details”
z `requestId` i sformatowanym JSON-em w `<pre>` (`whitespace-pre-wrap break-all`, jako tekst). Brak akcji: dziennik jest tylko do odczytu.

**Zgłoszenie aukcji (DR22, DR23).** Na dole opisu aukcji dyskretny przycisk „Report this auction”: BUYER i BREEDER, nie na własnej; gość dostaje link do logowania z powrotem.
Dialog „Report this auction”: „A moderator will check it. The seller won't see who reported it.”, lista Reason (Fake ring number, Fraud, Inappropriate content, Something else),
pole „Details” z podpowiedzią „10-1000 characters. Required for “Something else”.”, przycisk „Send report”. Po wysłaniu dialog się zamyka, przycisk zastępuje zdanie
„Thanks. A moderator will check this auction.” (`role="status"`, dostaje focus). `REPORT_OPEN` → błąd w dialogu. 429 → „You can send 10 reports a day.” z czasem w godzinach.

**Sprzedawca i zwycięzca (DR24, DR25).** Właściciel: „Blocked by a moderator: <powód>” (`danger`, `break-words`). `/account/won` przy `auctionBlocked`: tytuł bez linku (strona
dałaby 404), odznaka „Cancelled” i „A moderator removed this auction. The sale is cancelled.”; gdy zapłacone: odznaka „Paid” i „A moderator has since removed this auction.”

| Ekran | Ładowanie | Pusto | Błąd | Sukces |
|---|---|---|---|---|
| Reports | szkielet tabeli | „No open reports.” / „No dismissed reports.” / „No auctions blocked after a report.” | §9.1 z „Try again” | „Report dismissed.” / „Auction blocked. The seller was emailed your reason.” |
| Review | „Dismissing…” / „Blocking…” | - | w dialogu; `REPORT_NOT_OPEN` „This report was already closed. Refresh the list.” | dialog zamknięty, lista odświeżona |
| Block / Unblock | „Blocking…” / „Unblocking…” | - | przy przycisku; `SELLER_NOT_ACTIVE`, `UNBLOCK_AFTER_END`, `AUCTION_NOT_BLOCKABLE` | komunikat, nowa odznaka |
| Events | szkielet tabeli | „No events match.” + „Clear filters” | §9.1; `From` po `To` → błąd przy polu | licznik |
| Report | „Sending…” | - | w dialogu | zdanie z podziękowaniem |

| Krok | Użytkownik | Czuje | Co to wspiera |
|---|---|---|---|
| 1 | kupujący widzi fałszywą obrączkę | niepewność, obawa przed odwetem | „The seller won't see who reported it.” |
| 2 | admin dostaje e-mail o `HIGH` | pilność | link prosto do przefiltrowanego dziennika |
| 3 | admin rozpatruje zgłoszenie | odpowiedzialność | pełny opis, podgląd aukcji w nowej karcie, prawdziwe skutki |
| 4 | sprzedawca widzi blokadę | złość, chęć wyjaśnienia | konkretny powód na stronie i w e-mailu |
| 5 | zwycięzca zablokowanej aukcji | strach o pieniądze | jasne „The sale is cancelled”, brak martwego linku |

Responsywność i dostępność jak §9.1 i §11: filtry Events w dwóch kolumnach od `md`, w czterech od `lg`; tabele przewijane w regionie z nazwą; cele 44 px;
„Review” ma nazwę z tytułem aukcji; odznaki zawsze z tekstem; focus wraca na przycisk otwierający.

## 10. Katalog, stany puste, formaty (DES-11, DES-15, DES-16)

- Katalog domyślnie `ACTIVE` + `ENDING_SOON`; zakładka zakończonych z ceną końcową i odznaką „Ended”; odświeżanie przy
  powrocie focusu i co 60 s; karta z lokalnym zerem: „Ending…” i odświeżenie. Do pokoju WS dołącza tylko
  `/auctions/[id]`.
- Stany puste z akcją: „No live auctions yet”, „No auctions match” + „Clear filters”, „You haven't bid yet” + „Browse
  auctions”, „List your first pigeon” + „New auction”, „No open reports”.
- Kwoty: jeden formatter „1,250.00 PLN”; pole kwoty przyjmuje złote z najwyżej 2 miejscami, parser zamienia tekst na
  grosze bez arytmetyki zmiennoprzecinkowej (`"6.37"` → 637; `"6.375"`, `"1e3"`, `"-1"` → błąd).
- Czas w strefie lokalnej z etykietą strefy.
- Błędy (koperta D19): `fields[]` pod polami z focusem na pierwszym; biznesowe 403/409 inline w komponencie, który
  je wywołał; 500 i nieznane: strona błędu albo toast „Something went wrong. Reference: <requestId>”. Jedna mapa
  `codeToMessage` w `frontend/lib` z tekstem dla każdego kodu z `06` §1.1 (test kompletności).

## 11. Responsywność i dostępność (DES-18)

- Katalog 1/2/3/4 kolumny, filtry w szufladzie poniżej 1024 px; formularze w jednej kolumnie, maks. 640 px; tabele
  admina w kontenerze z przewijaniem poziomym (projekt od 1024 px, używalne od 375 px); zakładki konta jako
  przewijana lista na mobile.
- Landmarki `header`/`nav`/`main`, link „Skip to content”, widoczne etykiety (placeholder nigdy jedyną etykietą), cele
  dotyku ≥ 44 px, galeria z klawiatury.
- Licznik nie jest regionem `aria-live`; progi (2 min, przedłużenie, koniec) i nowe oferty („New bid 450.00 PLN by
  Bidder 4”) ogłasza jeden region `polite`.

## 12. Praca nad frontendem (DX-14)

Pętla: `docker compose up -d --build frontend` (build produkcyjny, ścisłe CSP, czas przebudowy mierzony w E0a i zapisany
w README). Logika `frontend/lib` (formatter, parser, offset czasu, `codeToMessage`, walidacja `next`) ma testy Jest
uruchamiane na hoście bez Dockera: `pnpm --filter frontend test`.

## 13. Weryfikacja

/qa przy 375 px i 1280 px kontami z `seed-dev`; wejście na trasę admina jako BUYER bez mignięcia treści; licznik przy
zegarze systemowym przesuniętym o 2 min; stan Reconnecting; notka przedłużenia; każdy stan formularza oferty;
płatność z `stripe listen` i bez (komunikat po 60 s); macierz statusów; modal admina; strona otwarta > 5 min (zdjęcia
działają); /design-review po E4 i E5 (kontrast). Testy jednostkowe: walidacja `next`, parser i formatter, offset
czasu, kompletność `codeToMessage`. Testy e2e: `myAlias`/`myPayment` nie wracają innym; publiczny `auctionDetail`
aukcji `UNPAID` bez stanu płatności.
