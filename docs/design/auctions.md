# Design: aukcje i katalog

Status: PROJEKT po przeglądzie /autoplan 2026-12-23, /plan-eng-review E4 2026-12-24 (§8-§11) i /plan-design-review E4
2026-12-24 (§12, ekrany). Decyzje: D8, D11, D14, D17,
D26, D27, D28, D31, D36, D37.
Zagrożenia: T08, T12, T13, T20, T37, T38.

## 1. Widoczność: `canViewAuction(auction, viewer)` (ENG-19)

Jedna czysta funkcja w module `auctions`, używana przez szczegóły, `GET /:id/bids`, podpisywanie zdjęć, WS `join`,
checkout i katalog:

| Status | Kto widzi |
|---|---|
| `DRAFT` | tylko właściciel (admin przez `/admin/auctions`) |
| `BLOCKED`, `CANCELLED` | właściciel i admin |
| pozostałe | wszyscy |

Niewidoczna = 404 `NOT_FOUND` (REST) albo ack `NOT_FOUND` (WS). Test tabelaryczny funkcji pokrywa każdą parę
status × widz (gość, inny użytkownik, właściciel, admin z MFA, admin bez MFA). Admin bez sesji po MFA jest dla tej
funkcji zwykłym widzem (D36 p.3).

## 2. Tworzenie szkicu (`POST /api/v1/auctions`, rola `BREEDER`)

| Pole | Walidacja |
|---|---|
| `ringNumber` | `^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$`, normalizacja do wielkich liter, unikalny (409 `RING_NUMBER_TAKEN`) |
| `breed` | enum `pigeon_breed` |
| `sex` | enum `pigeon_sex` |
| `hatchYear` | int, 1990 ≤ x ≤ bieżący rok |
| `title` | 5-100 znaków, zwykły tekst |
| `description` | 0-2000 znaków, zwykły tekst |
| `startingPrice` | int grosze, 200-99 999 999 (D8) |
| `durationHours` | int 1-336 (UI: presety 24 / 72 / 168 i „Custom”) |

Klient nie podaje daty końca (D31, CLAUDE.md §1.5). W transakcji: `pigeons` (owner = użytkownik) + `auctions`
(`DRAFT`, `duration_hours`, `ends_at = NULL`, `current_price = starting_price`, `bid_count = 0`) + `auction_revisions`
(`changes = { created: … }`). Gołąb istniejący (ten sam numer, ten sam właściciel, poprzednia aukcja
`ENDED_NO_BIDS`, `UNPAID` albo `CANCELLED`) → ponowne wystawienie; numer innego właściciela albo gołąb w aukcji
`DRAFT`/`ACTIVE`/`AWAITING_PAYMENT` → 409 (częściowy `UNIQUE`, `05` §3). Przy ponownym wystawieniu `breed`, `sex`,
`hatchYear` z żądania muszą być równe zapisanym (gołąb się nie zmienia), inaczej 409 `PIGEON_DATA_MISMATCH` (R6).
`hatchYear` ≤ bieżący rok sprawdza serwis przy każdym żądaniu, nie stała w dekoratorze liczona przy starcie (R13).

## 3. Publikacja (`POST /api/v1/auctions/:id/publish`)

`UPDATE auctions SET status = 'ACTIVE', ends_at = clock_timestamp() + make_interval(hours => duration_hours)
WHERE id = $1 AND seller_id = $u AND status = 'DRAFT'` + rewizja. 0 wierszy: brak/cudza → 404, inny status → 409
`AUCTION_NOT_DRAFT`. Przed tym w tej samej transakcji `lockActiveAccount` (`FOR SHARE` na koncie, nieaktywne → 401;
D31 p.7), żeby publikacja nie minęła się z równoległą blokadą konta. Szkic może leżeć dowolnie długo, bo czas trwania liczy się od publikacji.

## 4. Edycja i anulowanie

- `PATCH /:id` tylko `title`, `description` (pole można pominąć, `null` → 400); w transakcji `lockEditableAuction` (§9 R2: `SELECT … FOR UPDATE`, właściciel,
  `DRAFT` albo `ACTIVE` z `bid_count = 0` i `ends_at > clock_timestamp()`) + rewizja z różnicą pól. Błędy: brak/cudza
  → 404, oferty → 409 `AUCTION_HAS_BIDS`, po `ends_at` → 409 `AUCTION_ENDED`, inny status → 409 `AUCTION_NOT_ACTIVE`.
- Zdjęcia: `design/uploads.md` (te same warunki).
- `POST /:id/cancel`: ten sam warunek (`lockEditableAuction`) → `CANCELLED` z `ends_at = clock_timestamp()` (wymaga tego
  `CHECK (status = 'DRAFT' OR ends_at IS NOT NULL)`) + rewizja; broadcast `auction.ended` dla
  `ACTIVE` dochodzi w E5 (moduł `realtime`).
- Niezmienne po utworzeniu: numer obrączki, rasa, płeć, rok, cena wywoławcza, czas trwania (zmiana = anulowanie
  szkicu i nowy szkic).

## 5. Katalog (`GET /api/v1/auctions`)

- Domyślnie `status=ACTIVE`, `sort=ENDING_SOON` (DES-11). `ACTIVE` = status `ACTIVE` i `ends_at > teraz`; `ENDED` =
  `AWAITING_PAYMENT|PAID|UNPAID|ENDED_NO_BIDS` oraz `ACTIVE` po `ends_at` (do 15 s, zanim zamknie je harmonogram, D28;
  R5). Nigdy `DRAFT`/`BLOCKED`/`CANCELLED`.
- `q` (1-100 znaków): `ILIKE` przez Prismę (`contains`, `mode: 'insensitive'`) na tytule i numerze obrączki; znaki
  `\`, `%`, `_` z ucieczką, bo Prisma ich nie ucieka (P64).
- Filtry jako typowane pola DTO; `sort` enum → stały `orderBy`; `pageSize` ≤ 50.
- Okładka: signed URL pierwszego zdjęcia z cache'u (`uploads.md` §2); brak albo błąd storage → `coverPhotoUrl: null`.
- Katalog nie jest na żywo: frontend odświeża go przy powrocie focusu i co 60 s (DES-11).

## 6. Szczegóły (`GET /api/v1/auctions/:id`)

- Niewidoczna wg §1 → 404.
- `minNextBid` liczone przez serwer z reguł D8; `serverNow` = czas bazy w chwili odpowiedzi (do licznika w UI).
- `isOwner`, `isLeading` tylko przy sesji: trasa `@OptionalSession()` (D36). Brak ciasteczka → gość; ciasteczko
  nieważne, wygasłe albo z unieważnionej sesji → 401 (klient odświeża sesję i powtarza żądanie).
- `myAlias` i `GET /:id/bids` (historia ofert z pseudonimami `Bidder N`) w E5, `myPayment` w E6; do tego czasu pola
  mają wartość `null` (R7).

## 7. Testy

V03 (IDOR edycji/anulowania/publikacji), V04 (pola spoza DTO, w tym `endsAt`), V32 (XSS w tytule/opisie), V33
(SQLi w `q`, `sort`), test tabelaryczny `canViewAuction`; e2e: inny użytkownik dostaje 404 na `GET`, `GET /:id/bids`
i `POST /bids` dla `DRAFT`; `publish` przez nie-właściciela → 404; `publish` z `ACTIVE` → 409; publikacja 3 dni po
utworzeniu daje `ends_at` = czas publikacji + `durationHours`; `durationHours` 0 albo 337 → 400 z `fields`; szkic
nie pojawia się w katalogu; unikalność obrączki; edycja po pierwszej ofercie → 409; `startingPrice` 199 → 400, 200 → 201.

## 8. Zakres E4 i zadania (po /plan-eng-review 2026-12-24)

Kolejność: backend T1-T9 (jeden moduł `auctions`), potem `/plan-design-review` ekranów i frontend T10, na końcu T11
(dokumentacja, `/review` + `/cso`). Jeden commit na zadanie. `[→E2E]` = test e2e na `golabex_test`.

- [x] **T1 (P1)** D36 opcjonalna sesja: `@OptionalSession()` w `common/auth`, `JwtAuthGuard` (brak ciasteczka → gość,
  złe ciasteczko → 401), `RolesGuard` traktuje trasę jak publiczną; `AuthUser.mfa` przekazywane do `canViewAuction`.
  Klient API frontu: po nieudanym odświeżeniu jedno ponowne wysłanie żądania (ciasteczka już wyczyszczone).
  Testy: VX18 (gość, złe ciasteczko → 401, po wylogowaniu trasa działa jako gość), test jednostkowy klienta.
- [x] **T2 (P1)** szkielet modułu: `auctions.constants.ts` (limity pól, presety, `PHOTO_LIMIT = 5`, czasy podpisu, `minNextBid`
  wg D8 jako czysta funkcja do ponownego użycia w E5), `can-view-auction.ts` + test tabelaryczny (5 widzów × 8 statusów),
  DTO (`@Trim()` D35, `ringNumber` do wielkich liter, `hatchYear` w serwisie), mapowanie wyjścia `auctionSummary`/`auctionDetail`.
- [x] **T3 (P1)** szkic i publikacja: `POST /auctions` (gołąb + aukcja + rewizja w transakcji, ponowne wystawienie,
  `RING_NUMBER_TAKEN`, `PIGEON_DATA_MISMATCH`), `POST /:id/publish` (jedno `UPDATE` z `clock_timestamp()`, `$executeRaw`
  z tagiem). Testy: VX07, V04 (`endsAt`, `sellerId`, `currentPrice`, `status` w ciele → 400), granice D8/D31 [→E2E].
- [x] **T4 (P1)** edycja i anulowanie przez `lockEditableAuction` (R2), rewizje z różnicą pól. Testy: V03 (cudza → 404),
  oferta istnieje (wstawiona w teście bezpośrednio do `bids` i `bid_count`) → 409, po `ends_at` → 409 [→E2E].
- [x] **T5 (P1)** katalog i szczegóły: filtry jako DTO, `sort` enum → stały `orderBy`, `pageSize` 1-50, `ACTIVE`/`ENDED` wg
  R5, okładka z cache podpisów. Testy: V33 (`q` z ładunkami SQL, `sort` spoza enum → 400), szkic/`BLOCKED`/`CANCELLED`
  nie w katalogu, `ACTIVE` po `ends_at` w `ENDED`, VX08 (część E4: brak pól płatności i aliasu) [→E2E].
- [x] **T6 (P1)** `StorageService` (D37: `fetch` do Storage API z limitami czasu, bez `@supabase/supabase-js`), konfiguracja
  `SUPABASE_*` fail closed, cache podpisów ograniczony rozmiarem (R11). Testy jednostkowe: cache (drugie żądanie w ciągu
  minuty nie woła podpisu, wygasły wpis woła), błąd/timeout podpisu → `null`.
- [x] **T7 (P1)** upload: trasa multipart (wyjątek w `JsonOnlyMiddleware` tylko dla `^/api/v1/auctions/[^/]+/photos$`),
  `FilesInterceptor` po guardach, mapowanie błędów Multera (R8), semafor 2 żądań, `image.ts` (sygnatura, `sharp` z
  `cache(false)`, `concurrency(1)`, `limitInputPixels`, `rotate`, WebP), etap 1 wstępne sprawdzenie, etap 3 ponowne
  pod blokadą (R3); `DELETE` z usunięciem obiektu po commicie. Testy: V29, V30, V31, „wszystko albo nic”, wyścig dwóch
  uploadów (suma ≤ 5), szóste zdjęcie, upload po ofercie [→E2E]; Caddy 27 MB → 413 ręcznie w `/qa` (R8).
- [x] **T8 (P1)** `/account/auctions` (lista własnych, także `DRAFT`; `payment: null` do E6) oraz admin: `GET /admin/auctions`
  i `GET /admin/auctions/:id/revisions` (tylko odczyt; blokada aukcji od E7: `admin.md` §12). Blokada użytkownika: w tej samej transakcji
  `ACTIVE` → `BLOCKED` z `blocked_reason = 'Seller account blocked'` + rewizja na aukcję; `DRAFT` bez zmian (R9).
  Testy: VE32 rozszerzony, V03 (lista własnych nie zwraca cudzych), admin bez MFA → 403 [→E2E].
  Stan: `account-auctions.controller.ts`, `admin-auctions.controller.ts`, `seller-block.ts` (od E7 `block-auctions.ts`; `updateManyAndReturn` +
  rewizje, wołane z `AdminAccountsService.block` w tej samej transakcji, liczba w `ADMIN_ACTION.details.blockedAuctions`);
  zablokowane są wszystkie `ACTIVE`, także po `ends_at` przed zamknięciem (E6 nie zamknie ich jako sprzedanych).
- [x] **T9 (P2)** `seed-dev` część E4 (`DRAFT`, `ACTIVE`, `ENDED_NO_BIDS`, `CANCELLED`, `BLOCKED`, bez zdjęć; `created_at`
  ustawiane jawnie przed `ends_at`, CHECK `auctions_ends_after_created`). Test: `dev-seed.service.spec.ts`.
  Stan: `DevSeedService.seedAuctions` (siedem aukcji, obrączki `PL-0420-…-9001`…`9007`, rewizje z czasami zgodnymi z
  przebiegiem, blokada moderacyjna z powodem `Misleading description (seed-dev)`), wołane przez `seed-dev.ts` po kontach;
  testy `dev-seed.service.spec.ts` i `backend/test/seed-dev.e2e-spec.ts`.
- [x] **T10 (P1)** frontend wg §12 (po `/plan-design-review` 2026-12-24, DE1-DE16), jeden commit na podzadanie:
  - [x] **T10a** `frontend/lib`: `formatPln`, `parsePln`, `formatTimeLeft`, `clockOffset`, `displayStatus`, `describeRevision`,
    etykiety w `models.ts`, kody E4 w `codeToMessage`; `api-client` z `delete` i `postForm` (`FormData` bez nagłówka
    `Content-Type`); testy Jest.
  - [x] **T10b** CSP: `img-src` z originem `SUPABASE_URL` (env kontenera frontu, tylko origin `https:`; brak albo zły
    adres → bez dodatkowego originu, czyli placeholdery zamiast zdjęć, nigdy szersza polityka) + test funkcji polityki;
    komponenty §12.11.
  - [x] **T10c** katalog `/` (§12.3) i nagłówek wg DE3.
  - [x] **T10d** strona aukcji `/auctions/[id]` (§12.4): galeria, licznik, blok właściciela, dialogi publikacji i anulowania.
  - [x] **T10e** `/breeder/auctions/new` i `/breeder/auctions/[id]/edit` (§12.5, §12.6) z `PhotoManager`.
  - [x] **T10f** `/breeder/auctions` (§12.7), `/admin/auctions` i `/admin/auctions/[id]` (§12.8), tekst modala blokady.
  - [x] **T10g** `/qa` na przebudowanym stosie (375 i 1280 px, konta syntetyczne, zdjęcia wygenerowane zamiast CC): V32 i
    27 MB → 413 (VE24) potwierdzone. Naprawione: strona aukcji szersza niż ekran 375 px; strona listy za końcem
    (`useExistingPage`, wspólne dla wszystkich list) i zły identyfikator w adresie (400 pokazywane jak 404). Nieodtworzone
    w przeglądarce stany z §12.9: 429, `STORAGE_UNAVAILABLE`, `SERVICE_BUSY`, brak sieci, szkielety, `url: null`.
- [x] **T11 (P1)** zamknięcie: `/review` + `/cso`, `08`, `09`, `12`, `fragmenty-kodu.md`, `scenariusz-obrony.md`, `raport.md`,
  `state.md`, `/document-release`.

Klucze Supabase są w `.env` użytkownika (sprawdzone 2026-12-24: bucket prywatny, limit 5 MB, tylko `image/webp`, upload,
podpis i usuwanie działają); bez nich backend z E4 nie wystartuje (fail closed, D19). Testy nie potrzebują kluczy:
`StorageService` jest podmieniany w module testowym.

## 9. Przegląd /plan-eng-review E4 (2026-12-24)

Cel: `docs/design/auctions.md` + `docs/design/uploads.md` + wiersz E4 w `14`. Użytkownik nieobecny, polecenie
stałe: „bierz rekomendowane”; każda decyzja poniżej jest rekomendowaną opcją (Decision ledger, auto-decyzje).
Bramka złożoności: ~20 nowych plików backendu i frontu, 2 nowe serwisy (`AuctionsService`, `StorageService`) →
zakres bez cięć, mniejszy układ: jeden moduł `auctions`, przetwarzanie obrazu i widoczność jako czyste funkcje, bez
osobnych modułów admina i zdjęć.

### Ustalenia

Architektura:
- [P1] (9/10) `common/auth/jwt-auth.guard.ts:28-31`: `if (isPublic === true) { return true; }`. Trasa `@Public()` nie czyta
  sesji, a `auctions.md` §6 wymaga `isOwner`/`isLeading` i widoczności szkicu dla właściciela na publicznym `GET /:id`.
  Naiwne „spróbuj sesji, przy błędzie gość” daje właścicielowi 404 na własnym szkicu po wygaśnięciu access tokenu
  (15 min), a klient nie odświeża sesji, bo dostał 404, nie 401. → R1/D36.
- [P1] (8/10) `uploads.md` §1 krok 3 sprawdza warunki aukcji raz, przed `sharp` i uploadem; etap 3 tylko zapisuje.
  Między krokami mija czas uploadu: wpada pierwsza oferta albo drugi upload. Dwa równoległe żądania po 3 zdjęcia
  widzą po 2 zdjęcia i oba przechodzą (7 > 5); `@@unique([auctionId, position])` (`schema.prisma:297`) daje wtedy 500
  zamiast 409. → R2/R3.
- [P1] (8/10) `14` wiersz E6: harmonogram zamykania powstaje w E6, a katalog `status=ACTIVE` (§5) pokazuje aukcje po
  `ends_at` jako aktywne do tego czasu; edycja/anulowanie/zdjęcia po `ends_at` z 0 ofert byłyby możliwe. → R5.
- [P2] (8/10) `uploads.md` §2: „usunięcie zdjęcia usuwa obiekt i rekord” bez kolejności; awaria między krokami daje
  rekord bez obiektu (placeholder na zawsze) albo obiekt bez rekordu. Awaria procesu między etapem 2 a 3 zostawia
  obiekty bez rekordów. → R3 + wpis SD37.
- [P2] (7/10) `10-komponenty-i-cve.md:58` `@supabase/supabase-js` 2.x: biblioteka ciągnie klientów auth, realtime,
  postgrest i functions, a używamy trzech wywołań Storage API (upload, remove, sign). CLAUDE.md §4: „czy da się to
  zrobić kilkoma linijkami kodu?”. → R4/D37.
- [P2] (7/10) `admin.md` §2: blokada użytkownika ma blokować „aktywne aukcje” w tej samej transakcji, bez ustalenia
  statusów, uzasadnienia i rewizji; uzasadnienie blokady konta nie może wyciec do aukcji (e-mail go pomija). → R9.
- [P3] (7/10) `decisions.md` D11 p.5: „Zdjęcia aukcji zablokowanej przestają być dostępne” — podpisany URL z cache
  działa do 300 s po blokadzie. → R10 (sformułowanie + SD38).
- [P2] (8/10) `frontend/proxy.ts:13` `"img-src 'self' blob: data:"` i `security-headers.ts:21`: bez originu Supabase
  przeglądarka zablokuje każde zdjęcie. → T10.

Jakość kodu:
- [P2] (8/10) `auctions.md` §2/§6 vs `14` wiersz E5: `myAlias` i historia ofert to E5, `myPayment` to E6. → R7.
- [P2] (7/10) `auctions.md` §2: ponowne wystawienie nie mówi, co z `breed`/`sex`/`hatchYear` różnymi od zapisanych. → R6.
- [P2] (7/10) `uploads.md` §1 p.2: limity Multera bez mapowania błędów (`LIMIT_FILE_SIZE`, `LIMIT_FILE_COUNT`,
  `LIMIT_UNEXPECTED_FILE`, `LIMIT_PART_COUNT`); domyślnie Nest zwraca je jako 413/400 z własnym kształtem, poza rejestrem
  `ErrorCode`; `json-only.middleware.ts:9` odrzuca każdy multipart. → R8.
- [P3] (8/10) `hatchYear ≤ bieżący rok` jako `@Max(new Date().getFullYear())` liczy się raz przy starcie procesu. → R13.
- [P3] (7/10) `frontend/lib/api-client.ts:65-69` ma tylko `get`/`post`/`patch` z JSON: brak `delete` i `FormData`. → T10.

Testy: §11 (macierz); luki: wyścig uploadów, `ACTIVE` po `ends_at`, opcjonalna sesja, admin bez MFA jako widz,
413 z Caddy (poza jest, ręcznie).

Wydajność:
- [P2] (7/10) `uploads.md` §2 cache podpisów bez limitu rozmiaru: rośnie z liczbą zdjęć przez życie procesu. → R11.
- [P2] (6/10) `sharp` domyślnie trzyma cache libvips; dwa równoległe uploady po 25 Mpx (≈100 MB RGBA każdy) przy
  `mem_limit: 512m` backendu (`docker-compose.yml`) zostawiają mały zapas. Średnia pewność: zweryfikować pomiarem w `/qa`.
  → `sharp.cache(false)` w T7.
- [P3] (6/10) `q` jako `OR` po `auctions.title` i `pigeons.ring_number` przez złączenie może pominąć indeksy trigramowe;
  skala projektu (setki aukcji) to nieistotne, bez zmian.
- [P2] (7/10) wywołania Supabase bez limitu czasu: wolny storage zawiesza katalog. → D37 p.3.

### Przepływ uploadu (po R2/R3)

```
POST /auctions/:id/photos
  guardy (IP throttle → Origin → JWT → Roles BREEDER) → UserThrottle 20/h → semafor 2 (inaczej 503)
  → Multer (memory, 5×5 MB, tylko `photos`) ──błąd──> 413 / 400 (R8)
  → wstępnie: aukcja edytowalna i liczba zdjęć + N ≤ 5 (bez blokady) ──> 404 / 409
  → etap 1: każdy plik: sygnatura → sharp → WebP ──błąd──> 415, nic nie wysłane
  → etap 2: upload wszystkich ──błąd──> usuń wysłane, 503 STORAGE_UNAVAILABLE
  → etap 3: transakcja: lockEditableAuction (FOR UPDATE) → ponownie liczba ≤ 5 → pozycje max+1… → rewizja
       ──błąd/409──> usuń wysłane obiekty, zwróć 409/503
  → 201 { photos } z podpisanymi URL
```

### Co już istnieje (ponowne użycie)

`AfterCommit` (usunięcie obiektu po commicie), `PageQueryDto`/`toPage` (lista własnych i admina; katalog dostaje
własne `pageSize` ≤ 50), `@Trim()` + wzorce tekstu z `common/http`, `ApiError` + rejestr kodów (kody aukcji już są
w `error-codes.ts:15-38`), wzorzec warunkowego `updateMany` z E3 (publikacja), `SecurityEventsService`, `RolesGuard`
z `@Roles`, harness e2e z resetem throttlera, `seed-dev` z E3. Schemat jest zamrożony i ma już wszystkie tabele i
CHECK-i aukcji (`20261223000000_init`); E4 nie zmienia schematu.

### Poza zakresem E4

- historia ofert, `myAlias`, broadcast `auction.ended`/`auction.blocked` → E5 (moduł `realtime`),
- `myPayment`, płatność na liście własnych, harmonogram zamykania → E6,
- blokada/odblokowanie aukcji przez admina i ekran admina aukcji → E7 (zrobione, `admin.md` §12),
- sprzątanie osieroconych obiektów w storage → dług SD37 (zadanie okresowe porównujące bucket z `auction_photos`).

### Równoległość

| Krok | Moduły | Zależy od |
|---|---|---|
| T1 | `common/auth`, `frontend/lib` | - |
| T2-T5, T8, T9 | `backend/src/auctions`, `auth` (blokada), `cli` | T1 (T5), T2 |
| T6-T7 | `backend/src/auctions` (storage, zdjęcia), `common/http` | T2 |
| T10 | `frontend/app`, `frontend/components` | T1-T8, `/plan-design-review` |

Wspólny moduł `backend/src/auctions`: implementacja sekwencyjna, bez równoległych gałęzi.

## 10. Tryby awarii (E4)

| Ścieżka | Awaria | Obsługa | Test | Widoczne dla użytkownika |
|---|---|---|---|---|
| szczegóły z sesją | access token wygasł | 401 → odświeżenie → ponowienie | VX18 | nie (przezroczyste) |
| szczegóły | refresh nieudany | ciasteczka czyszczone, ponowienie jako gość | VX18 + test klienta | widok gościa |
| publikacja | dwie publikacje naraz | jedno `UPDATE … WHERE status = 'DRAFT'` | e2e (druga → 409) | 409 `AUCTION_NOT_DRAFT` |
| edycja/anulowanie | oferta w tej samej chwili | blokada wiersza, `bid_count` pod blokadą | e2e (oferta wstawiona przed) | 409 `AUCTION_HAS_BIDS` |
| upload | dwa uploady naraz | blokada + ponowne liczenie w etapie 3 | e2e równoległy | drugi 409 `PHOTO_LIMIT`, obiekty usunięte |
| upload | plik 3 z 5 zły | etap 1 przed uploadem | e2e (0 wywołań mocka) | 415 z `photos[2]` |
| upload | storage pada w etapie 2 | usunięcie wysłanych, 503 | e2e z mockiem | 503 `STORAGE_UNAVAILABLE` |
| upload | proces pada między 2 a 3 | brak | - (SD37) | nic; obiekt osierocony w prywatnym bucketcie |
| upload | obraz 25+ Mpx / bomba | `limitInputPixels`, 415 | V31 | 415 |
| usunięcie zdjęcia | storage pada po commicie | log z `storageKey`, rekord już usunięty | test jednostkowy (log, 204) | nie (204) |
| katalog/szczegóły | podpis: błąd albo timeout 3 s | `url: null` | test jednostkowy + e2e | placeholder |
| start backendu | brak/niepoprawne `SUPABASE_*` | `CONFIG_INVALID`, exit | `app-config.spec.ts` | stack nie startuje (README) |
| blokada użytkownika | oferta na jego aukcji w trakcie | blokady wierszy, jedna transakcja | VE32 rozszerzony | aukcja `BLOCKED` |

Brak trybu awarii bez obsługi, bez testu i cichego jednocześnie poza SD37 (świadomy dług, brak skutku dla
użytkownika ani wycieku: bucket prywatny, klucz obiektu losowy).

## 11. Macierz testów E4

| ID | Co | Rodzaj | Wartość (fails_when) |
|---|---|---|---|
| tabela `canViewAuction` | 8 statusów × 5 widzów | unit | zmiana reguły widoczności |
| VX07 | szkic: obcy 404 na `GET`, brak w katalogu, `publish` obcego 404, z `ACTIVE` 409 | e2e | wyciek szkicu |
| VX18 | opcjonalna sesja: gość, złe ciasteczko 401, admin bez MFA nie widzi `BLOCKED` | e2e | owner dostaje 404 / admin bez MFA widzi więcej |
| V03 | edycja, anulowanie, publikacja, zdjęcia, `DELETE` zdjęcia cudzej aukcji → 404; lista własnych bez cudzych | e2e | IDOR |
| V04 | `endsAt`, `sellerId`, `currentPrice`, `status`, `bidCount` w ciele → 400 | e2e | mass assignment |
| granice | `startingPrice` 199/200, `durationHours` 0/337/1/336, `hatchYear` 1989/rok+1, obrączka małymi literami → wielkie | e2e | rozjazd walidacji z D8/D31 |
| publikacja | `ends_at` = czas publikacji + `durationHours` (szkic z cofniętym `created_at`) | e2e | czas z klienta / od utworzenia |
| edycja | po ofercie 409, po `ends_at` 409, rewizja z różnicą pól | e2e | edycja po licytacji (T37) |
| R6 | ponowne wystawienie po `ENDED_NO_BIDS` działa; inne dane → 409; cudzy numer → 409 | e2e | podmiana gołębia |
| V33 | `q` z `' OR 1=1 --` i `%` nie zmienia wyniku; `sort=title;drop` → 400; grep `Unsafe(` (VX05) | e2e | SQLi |
| R5 | `ACTIVE` po `ends_at` w `ENDED`, nie w `ACTIVE` | e2e | aukcja po czasie w katalogu |
| V29 | HTML/SVG/PDF jako `image/jpeg` → 415 | e2e | upload aktywnej treści |
| V30 | JPEG z GPS → WebP bez EXIF (odczyt `sharp().metadata()`) | e2e | wyciek lokalizacji |
| V31 | plik 6 MB → 413; 6 plików → 400; 6000×6000 → 415 | e2e | DoS |
| wszystko albo nic | zły plik 3 z 5 → 0 uploadów, 0 wierszy; storage 503 → usunięte, 0 wierszy | e2e | częściowy zapis |
| wyścig | dwa równoległe uploady po 3 przy 2 zdjęciach → suma ≤ 5, jeden 409 | e2e | przekroczenie limitu / 500 |
| storage | błąd podpisu → 200 z `null`; cache bez drugiego wywołania | unit + e2e | 500 przy awarii Supabase |
| R9 | blokada sprzedawcy: `ACTIVE` → `BLOCKED` + rewizja, `DRAFT` bez zmian, powód konta nie w aukcji | e2e (VE32) | aktywna aukcja zablokowanego |
| admin | `/admin/auctions` widzi `DRAFT`; bez MFA → 403; nie-admin → 403 | e2e | dostęp do szkiców |
| V32 | `<script>` w tytule/opisie jako tekst | `/qa` | XSS |
| Caddy | 27 MB na `/photos` → 413 | `/qa` (ręcznie) | brak limitu proxy |

Testy nie wołają Supabase: `StorageService` podmieniany przez `overrideProvider` (CLAUDE.md §6 p.4); `sharp` działa
naprawdę (to biblioteka lokalna), obrazy testowe generowane w teście, bez plików binarnych w repo.

## 12. Ekrany E4 (po /plan-design-review 2026-12-24)

Tryb: katalog i strona aukcji to przeglądanie towaru (karta jest tu interakcją: cała karta to jeden link), ekrany
hodowcy i admina to aplikacja (tabele, formularze, język użytkowy). Bez hero, bez sekcji marketingowych. Tokeny,
komponenty i zasady z `ui.md` §1-§4, §9.1 obowiązują bez zmian. Generator makiet gstack bez klucza OpenAI, więc
przegląd tekstowy; żywe ekrany sprawdza `/design-review` w T11. Decyzje DE1-DE16 niżej.

### 12.1. Zakres E4 strony aukcji (DE1)

E4 nie ma ofert ani WebSocketu. Strona aukcji w E4 pokazuje tylko to, co serwer naprawdę robi (zasada DR6): bez
bloku oferty, bez odznaki LIVE, bez historii. Blok oferty, historia, pasek mobilny i stany połączenia z `ui.md` §7
dochodzą w E5. Licznik czasu działa już w E4 (liczony z `serverNow`, bez WS).

### 12.2. Trasy i nawigacja (DE2, DE3)

| Ścieżka | Ekran | Kto | API |
|---|---|---|---|
| `/` | katalog | wszyscy | `GET /auctions` |
| `/auctions/[id]` | strona aukcji (wariant E4) | wszyscy (widoczność wg `canViewAuction`) | `GET /auctions/:id`, `publish`, `cancel` |
| `/breeder/auctions` | moje aukcje | BREEDER | `GET /account/auctions` |
| `/breeder/auctions/new` | formularz szczegółów (krok 1) | BREEDER | `POST /auctions` |
| `/breeder/auctions/[id]/edit` | szkic albo edycja: Details, Photos, Publish | BREEDER (właściciel rozstrzyga serwer) | `GET /auctions/:id`, `PATCH`, `/photos`, `publish`, `cancel` |
| `/admin/auctions` | lista aukcji (tylko odczyt) | ADMIN z MFA | `GET /admin/auctions` |
| `/admin/auctions/[id]` | historia zmian | ADMIN z MFA | `GET /admin/auctions/:id/revisions`, `GET /auctions/:id` |

Kreator z `ui.md` §5 to nie osobny stan w przeglądarce (DE2): `/new` zbiera tylko szczegóły, „Save draft” zapisuje
szkic (`POST`) i przenosi na `/breeder/auctions/<id>/edit`, gdzie trzy sekcje w kolejności 1 Details, 2 Photos,
3 Publish robią za kroki. Odświeżenie i powrót niczego nie gubią, bo szkic jest w bazie od pierwszego kroku.

Nagłówek (DE3): BREEDER: Browse, My auctions, Account; BUYER bez zmian (Browse, Account); ADMIN: Users, Applications,
Auctions, Account. „New auction” nie jest linkiem w nagłówku (zawijałby się na 375 px), tylko głównym przyciskiem na
`/breeder/auctions` i w stanie pustym. Bieżąca sekcja jak w §9.1 (`aria-current`).

```
/  (desktop ≥ 1024 px)                                   /  (375 px)
┌ GołąbEx                 Browse  My auctions  Account ┐  ┌ GołąbEx      Browse  My auctions … ┐
│ Pigeon auctions                                (h1) │  │ Pigeon auctions               (h1) │
│ [Live] [Ended]                    Sort [Ending soon▾]│  │ [Live] [Ended]                     │
│ ┌ Filters ───────┐ 12 live auctions   (role=status) │  │ [Filters (2)]   Sort [Ending soon▾] │
│ │ Search         │ ┌──────┐ ┌──────┐ ┌──────┐       │  │ 12 live auctions                    │
│ │ Breed  ▾       │ │ 4:3  │ │ 4:3  │ │ 4:3  │       │  │ ┌────────────────────────────────┐ │
│ │ Sex    ▾       │ │title │ │title │ │title │       │  │ │ 4:3                            │ │
│ │ Hatch year     │ │breed·│ │      │ │      │       │  │ │ title (2 lines)                │ │
│ │ Price (PLN)    │ │price │ │      │ │      │       │  │ │ Racing Homer · Male · 2023     │ │
│ │ [Apply] Clear  │ │5h 12m│ │      │ │      │       │  │ │ 250.00 PLN        5h 12m · 3 bids│ │
│ └────────────────┘ └──────┘ └──────┘ └──────┘       │  │ └────────────────────────────────┘ │
│                    [Previous] Page 1 of 2 [Next]    │  │ [Previous]  Page 1 of 2   [Next]   │
└─────────────────────────────────────────────────────┘  └────────────────────────────────────┘

/auctions/[id]  (desktop)                               /breeder/auctions/[id]/edit  (szkic)
┌──────────────────────────────┬─────────────────────┐  ┌ ← My auctions                        ┐
│ ┌ zdjęcie 4:3 ─────────────┐ │ [Live]  (odznaka)   │  │ Draft: <title>                  (h1)│
│ │                    ‹  ›  │ │ Current price       │  │ 1 Details                       (h2)│
│ └──────────────────────────┘ │ 1,250.00 PLN (32px) │  │   Ring PL-0420-24-1234 · Racing …   │
│ [▢][▢][▢][▢] miniatury       │ Ends in 5h 12m      │  │   Title [               ]           │
│ <title>                 (h1) │ Tue 24 Dec, 18:00 CET│  │   Description [        ] 0 / 2000   │
│ Ring   PL-0420-24-1234 (mono)│ 3 bids              │  │   [Save changes]                    │
│ Breed  Racing Homer          │ ─────────────────── │  │ 2 Photos            3 of 5      (h2)│
│ Sex    Male · Hatched 2023   │ blok właściciela:   │  │   [▢ Cover][▢][▢]  Remove na każdym │
│ Seller Kowalski Loft         │ [Edit] [Cancel …]   │  │   [Choose photos] [Upload 2 photos] │
│ Description (zwykły tekst)   │                     │  │ 3 Publish                       (h2)│
└──────────────────────────────┴─────────────────────┘  │   Runs 72 hours from publishing.    │
                                                         │   [Publish auction]  [Cancel draft] │
                                                         └─────────────────────────────────────┘
```

### 12.3. Katalog `/` (DE4, DE5)

- Pierwsze: h1 „Pigeon auctions”, zakładki-linki „Live” / „Ended” (`?status`), sortowanie. Drugie: wyniki. Trzecie:
  filtry (desktop lewa kolumna 240 px, poniżej `lg` przycisk „Filters” z liczbą aktywnych filtrów otwierający
  `Dialog` z tymi samymi polami, przyciskiem „Apply” i zamykającym bez zmian „Close”).
- Filtry (DE4, wzorzec DR13): „Search” (tytuł albo numer obrączki, maks. 100), „Breed” (Any breed + 11 ras),
  „Sex” (Any, Male, Female, Unknown), „Hatch year” od/do (`inputmode="numeric"`), „Price (PLN)” od/do (parser kwot
  z `ui.md` §10, wartości w groszach do API). Stan w adresie, `router.replace`, wysyłka przyciskiem „Apply” albo Enterem,
  zmiana filtra zeruje stronę. „Clear filters” zostawia status i sortowanie. Sortowanie: Ending soon, Newest,
  Price: low to high, Price: high to low (zmiana od razu, bez „Apply”).
- Karta (DE5): cała karta jednym `<a>` (nazwa dostępna = tytuł), zdjęcie 4:3 `object-cover` albo placeholder, tytuł
  16 px półgruby w 2 liniach (`line-clamp-2`, `break-words`), linia `muted` „Racing Homer · Male · 2023”, cena 20 px
  `tabular-nums`, pod nią „5h 12m · 3 bids” (albo „No bids yet”). Zakładka Ended: cena z podpisem „Final price”
  (`ENDED_NO_BIDS`: „Ended, no bids” i cena wywoławcza). Siatka 1 kolumna < 640, 2 od `sm`, 3 od `lg` (z kolumną
  filtrów; 4 kolumny z `ui.md` §11 tylko bez filtrów, więc nie w E4). Hover: obramowanie `primary`, bez cienia i
  bez powiększania zdjęcia.
- Czas na karcie: zegar klienta (lista nie ma `serverNow`; rozjazd zegara zmienia tylko napis, o końcu rozstrzyga
  serwer). Lokalne zero → „Ending…” i odświeżenie listy. Odświeżanie co 60 s i przy powrocie focusu (DES-11), bez
  migotania: stare karty zostają do czasu nowej odpowiedzi.

### 12.4. Strona aukcji `/auctions/[id]` (DE1, DE6, DE7, DE8)

- Kolejność: zdjęcie, tytuł, cena i czas, potem dane gołębia i opis. Desktop: lewa kolumna 2/3 (galeria, h1, `<dl>`
  z danymi, opis), prawa 1/3 przyklejona (`sticky top-4`): odznaka, podpis ceny („Starting price” przy 0 ofert,
  „Current price”, po końcu „Final price”), cena 32 px, licznik („Ends in 5h 12m”, format z `ui.md` §7), pełna data z
  strefą, liczba ofert, blok właściciela. Mobile: galeria, h1, blok ceny i właściciela, dane, opis (bez paska
  przyklejonego w E4).
- Galeria (DE6): główne zdjęcie 4:3, przyciski „Previous photo” / „Next photo” (44 px, tylko przy > 1 zdjęciu),
  miniatury jako przyciski (`aria-label="Show photo 2 of 4"`, `aria-current` na bieżącej), strzałki ← → gdy fokus jest
  w galerii. `alt` zdjęcia: „<title>, photo 2 of 4”. `onError` (DES-12): od razu placeholder i jedno ponowne pobranie szczegółów
  na wejście na stronę; nowy adres zdejmuje placeholder, ten sam nie, więc bez pętli.
- Opis i tytuł zwykłym tekstem (`whitespace-pre-wrap break-words`), nigdy jako HTML (V32). Numer obrączki Plex Mono.
- Status wyświetlany (DE7): `ACTIVE` z `endsAt` w przeszłości (wg `serverNow`) pokazuje „Ended”, jak katalog (R5);
  akcje właściciela znikają, serwer i tak zwraca 409 `AUCTION_ENDED`. Odznaki: Live (`accent`, tekst), Draft
  (neutralna), Ended / Ended, no bids (neutralna), Cancelled (neutralna), Blocked (`danger`). `AWAITING_PAYMENT`,
  `PAID`, `UNPAID` pokazują „Ended” publicznie (macierz `ui.md` §8; warianty zwycięzcy i sprzedawcy w E6).
- Blok właściciela (DE8): `DRAFT`: notka „Draft. Only you can see it.”, „Runs <n> hours from publishing.”, przyciski
  „Edit draft” (link do edycji), „Publish auction” (primary, `Dialog`), „Cancel draft” (secondary-danger, `Dialog`).
  `ACTIVE`, 0 ofert, przed końcem: „Edit” (link), „Cancel auction”. Z ofertami: „Locked: the auction has bids.” bez
  przycisków. `BLOCKED`: „This auction was blocked by a moderator.” (`danger`, bez powodu w E4, DE15), bez daty końca
  (blokada nie zmienia `ends_at`, więc planowany termin wyglądałby jak data zakończenia). `CANCELLED`:
  „You cancelled this auction.”.
- Dialog publikacji: tytuł „Publish this auction?”, treść „It goes live now and ends <n> hours later. You can edit the
  title, description and photos until the first bid. Pigeon data and the starting price can't change.”, przyciski
  „Publish auction” (primary) i „Not yet”. Dialog anulowania: „Cancel this auction?” / „It's removed from the catalog.
  This can't be undone.”, „Cancel auction” (danger) i „Keep auction”.
- 404 (obca szkic, `BLOCKED`, `CANCELLED`, brak): jedna karta „This auction is not available” z linkiem „Browse
  auctions”, ten sam tekst dla każdej przyczyny (brak wycieku istnienia, D17).

### 12.5. Formularz szczegółów `/breeder/auctions/new` (DE9)

Jedna kolumna ≤ 640 px, sekcje „Pigeon” i „Listing”, pola niekontrolowane (`useSubmit`, `ui.md` §6):

| Pole | Kontrolka | Podpowiedź / atrybuty |
|---|---|---|
| Ring number | `TextField`, Plex Mono, `autocapitalize="characters"`, `spellcheck=false` | „Like PL-0420-24-1234. Can't be changed later.” |
| Breed | `SelectField` (pierwsza opcja „Choose a breed”, wymagana) | etykiety ras po angielsku: Racing Homer, King, Fantail, … Other |
| Sex | trzy przyciski radiowe Male / Female / Unknown | - |
| Hatch year | `TextField` `inputmode="numeric"`, `min` 1990, `max` bieżący rok | „Between 1990 and <rok>.” |
| Title | `TextField` `maxLength` 100 | „5-100 characters.” |
| Description | `TextArea` 2000 | „Plain text. Optional.” |
| Starting price | `TextField` „Starting price (PLN)” (jak filtr katalogu), `inputmode="decimal"` | „At least 2.00 PLN.” (parser `ui.md` §10; zła kwota → błąd pod polem bez żądania) |
| Duration | radio: 1 day, 3 days, 7 days, Custom (wtedy pole „Hours”, 1-336) | „Counts from publishing, not from now.” |

Przycisk „Save draft” (primary) i link „Cancel”. Błędy: `fields` pod polami (mapa nadpisań DR10), `RING_NUMBER_TAKEN`
pod numerem („This ring number is already listed.”), `PIGEON_DATA_MISMATCH` przy przycisku zapisu („This ring number was
listed before with a different breed, sex or hatch year. Use the same pigeon data.”). Sukces → edycja z notką
„Draft saved. Add photos, then publish.” (DE14).

### 12.6. Edycja `/breeder/auctions/[id]/edit` (DE2, DE10, DE11)

- Nagłówek: link „← My auctions”, h1 „Draft: <title>” albo „Edit: <title>”, odznaka statusu.
- 1 Details: dane niezmienne jako `<dl>` tylko do odczytu (numer obrączki, rasa, płeć, rok, cena wywoławcza, czas),
  pola „Title” i „Description” z wartościami z API, „Save changes”. Sukces: „Changes saved.”; bez zmian serwer nie
  tworzy rewizji, UI i tak pokazuje „Changes saved.”.
- 2 Photos (DE10): licznik „3 of 5 photos”, siatka miniatur 4:3 w kolejności `position`, pierwsza z etykietą „Cover”,
  pod każdą „Remove” (secondary-danger, `aria-label="Remove photo 2"`, bez dialogu, stan „Removing…”). Pod siatką
  natywne `<input type="file" multiple accept="image/jpeg,image/png,image/webp">` z etykietą „Choose photos”, lista
  wybranych plików (nazwa, rozmiar) i „Upload <n> photos”. Podpowiedź: „JPEG, PNG or WebP, up to 5 MB each. The first
  photo is the cover. Location data is removed.”. Brak zmiany kolejności (API jej nie ma): okładkę zmienia się usunięciem
  i ponownym dodaniem. Wstępne sprawdzenie w przeglądarce (liczba wolnych miejsc, 5 MB, typ) tylko jako wygoda,
  bez wysyłki; rozstrzyga serwer. Przy 5 zdjęciach wybór plików wyłączony z tekstem „Photo limit reached”.
- 3 Publish (tylko `DRAFT`): „Runs <n> hours from publishing.”, „Publish auction” (ten sam dialog co na stronie
  aukcji), „Cancel draft”. Niezapisane zmiany w Details wyłączają „Publish auction” z tekstem „Save your changes in
  Details before you publish.”. Dla `ACTIVE` bez ofert sekcja nazywa się „Auction” i ma tylko „Cancel auction”.
- Zablokowana edycja (DE11): odpowiedź 409 `AUCTION_HAS_BIDS` / `AUCTION_ENDED` / `AUCTION_NOT_ACTIVE` na dowolną akcję,
  albo wejście na edycję aukcji, która nie spełnia warunków (wg `GET`), daje jeden ekran „This auction can't be edited
  anymore” z przyczyną („It has bids.” / „It has ended.” / „It's <status>.”) i linkiem do strony aukcji; formularze
  znikają, żeby nie zostawiać martwych przycisków. 404 → karta jak w §12.4.

### 12.7. Moje aukcje `/breeder/auctions` (DE12)

Wzorzec listy admina (§9.1): h1 „My auctions” i obok przycisk „New auction” (primary), filtr „Status” (Any status,
Draft, Live, Awaiting payment, Paid, Unpaid, Ended, no bids, Cancelled, Blocked; `?status`), licznik w `role="status"`,
tabela w `TableScroll`, stronicowanie 20. Kolumny: Auction (miniatura 64×48 albo placeholder, tytuł jako link do
strony aukcji; numeru obrączki lista własna w API nie niesie), Status (odznaka wg DE7), Price, Bids, Ends (data z strefą;
szkic: „Not published”), Action („Edit” dla szkicu i `ACTIVE` bez ofert przed końcem, inaczej „View”).
Puste bez filtra: „List your first pigeon” + „New auction”; z filtrem: „No auctions with this status.” + „Show all”.
Notki po akcjach (DE14): „Auction cancelled.” po anulowaniu z edycji.

### 12.8. Admin: aukcje (DE13)

Odczyty z T8 dostają ekrany w E4, bo bez nich moderacja nie ma czego pokazać na obronie; blokada i odblokowanie
aukcji w E7 (zrobione, `ui.md` §9.2).
- `/admin/auctions`: wyszukiwanie „Search title or ring number”, „Status” (Any + 8 statusów), licznik, tabela:
  Auction (miniatura, tytuł, numer obrączki), Seller (nazwa), Status (odznaka; przy `BLOCKED` powód w jednej linii z
  pełnym tekstem w `title`), Price, Bids, Created, Action „History”. `DRAFT` bez linku do strony publicznej
  (`canViewAuction` go nie pokazuje adminowi), pozostałe z linkiem.
- `/admin/auctions/[id]`: h1 „History: <title>” (tytuł z `GET /auctions/:id`; dla szkicu z najnowszej
  rewizji z tytułem, `titleFromHistory`; gdy nieznany: „Auction history”), tabela When, Who („<nazwa> (Breeder)”), Change. Opis zmiany z czystej funkcji
  `describeRevision(changes)` w `frontend/lib` (test Jest): `created` → „Created draft” + numer, tytuł, cena, czas;
  `published` → „Published, ends <data>”; `updated` → pole: „before” → „after” (tekst zwykły, obcięty do 3 linii z
  „Show more”); `photosAdded` → „Added <n> photos”; `photoRemoved` → „Removed a photo”; `cancelled` → „Cancelled
  (was <status>)”; `blocked` → „Blocked (was <status>): <reason>”; nieznany klucz → „Changed <klucz>” (bez
  renderowania JSON jako HTML). Stronicowanie 20.
- Modal blokady użytkownika (`ui.md` §9, DR6): w E4 serwer blokuje też aktywne aukcje, więc tekst skutków staje się
  „This signs the user out of every device, stops them from signing in and blocks their live auctions. They get an
  email without your reason.”; komunikat po sukcesie: „Blocked <e-mail>. Their sessions were signed out and live
  auctions blocked.” (odpowiedź `adminUser` nie niesie liczby aukcji; liczba jest w `ADMIN_ACTION.details`).

### 12.9. Stany (DE14)

| Ekran / akcja | Ładowanie | Pusto | Błąd | Sukces | Częściowo |
|---|---|---|---|---|---|
| Katalog: lista | 6 szkieletów kart (blok 4:3 + 3 linie, `animate-pulse` tylko przy `motion-safe`) | Live bez filtrów: „No live auctions yet” + dla BREEDER „New auction”, dla reszty „Check back soon.”; z filtrami: „No auctions match” + „Clear filters”; Ended: „No ended auctions yet” | „Couldn't load auctions.” + „Try again”; 429 z czasem | licznik „12 live auctions” / „1 ended auction” | odświeżenie w tle się nie udało: stare karty zostają, bez komunikatu (następna próba za 60 s) |
| Katalog: zdjęcie | tło `primary-soft` | brak zdjęcia → placeholder | `onError` → placeholder (katalog nie pobiera ponownie) | zdjęcie | - |
| Aukcja: odczyt | szkielet dwóch kolumn | - | 404 → karta „not available”; inne → „Couldn't load this auction.” + „Try again” | strona | zdjęcie z `url: null` → placeholder w tym slocie |
| Aukcja: publikacja | „Publishing…” w dialogu | - | 409 `AUCTION_NOT_DRAFT` → „This draft was already published or cancelled.” i odświeżenie; inne w dialogu | dialog zamknięty, odznaka Live, notka „Your auction is live. It ends <data>.” | - |
| Aukcja/edycja: anulowanie | „Cancelling…” | - | 409 → ekran DE11 | strona aukcji: odznaka Cancelled; z edycji → `/breeder/auctions` z notką | - |
| Nowa: zapis | „Saving…”, przycisk wyłączony (pola nie, bo fokus wraca na błędne pole) | - | `fields` z fokusem na pierwszym, kody jak §12.5, 429 | edycja z notką „Draft saved…” | - |
| Edycja: Details | „Saving…” | - | `fields`; 409 → DE11 | „Changes saved.” | - |
| Edycja: upload | „Uploading <n> photos…”, przyciski wyłączone, lista plików zostaje | 0 zdjęć: „No photos yet. Listings with photos get more bids.” | `PHOTO_LIMIT` → „You can add <limit − existing> more (limit 5). Nothing was uploaded.”; `UNSUPPORTED_IMAGE` → „<nazwa pliku> isn't a JPEG, PNG or WebP image. Nothing was uploaded.” (indeks z `fields`); 413 → „Each photo must be 5 MB or smaller. Nothing was uploaded.”; `STORAGE_UNAVAILABLE` → „Photo storage is unavailable. Nothing was uploaded. Try again in a moment.”; `SERVICE_BUSY` → „The server is busy with other uploads. Try again in a moment.”; 429 → „Upload limit reached (20 per hour). Try again in about <n> min.”; 409 stanu → DE11 | siatka z odpowiedzi 201 (wszystkie zdjęcia), wybór plików wyczyszczony, „<n> photos added.” | nie istnieje: serwer zapisuje wszystko albo nic, każdy błąd mówi „Nothing was uploaded.”; wyjątek: zerwane połączenie albo 5xx bez kodu, gdy wynik jest nieznany → „We couldn't confirm the upload. Check the photos above before you try again.” i ponowne pobranie |
| Edycja: usunięcie | „Removing…” na przycisku | - | błąd pod siatką; 409 → DE11 | miniatura znika, fokus na następnym „Remove” albo na „Choose photos” | - |
| Moje aukcje | 5 wierszy szkieletu | §12.7 | „Try again”; `FORBIDDEN` → `reload()` (rola mogła się zmienić, DR15) | licznik | - |
| Admin: aukcje / historia | szkielet tabeli | „No auctions match.” + „Clear filters” / „No changes recorded.” | jak listy E3; 404 historii → „This auction doesn't exist.” | licznik | - |

Notki po przejściu (DE14): stały klucz w adresie (`?done=created|published|cancelled`) zamieniany na tekst ze stałej
mapy, nieznany klucz ignorowany, potem `router.replace` bez parametru; żadnej treści użytkownika w adresie.

### 12.10. Podróż hodowcy (storyboard)

| Krok | Użytkownik robi | Czuje | Co to wspiera |
|---|---|---|---|
| 1 | hodowca klika „New auction” | „ile tego jest?” | jedna strona, dwie sekcje, każde pole z przykładem; czas „liczy się od publikacji” |
| 2 | zapisuje szkic | ulga, że nic nie przepadnie | szkic w bazie od razu, notka „Add photos, then publish” |
| 3 | dodaje zdjęcia | niepewność, czy się wgrały | licznik 3 of 5, okładka oznaczona, każdy błąd mówi „Nothing was uploaded” |
| 4 | publikuje | napięcie, decyzja nieodwracalna | dialog mówi, co zostaje edytowalne, a co nie, i kiedy aukcja się skończy |
| 5 | widzi aukcję na żywo | duma | strona aukcji z odznaką Live, licznikiem i notką z datą końca |
| 6 | wraca do „My auctions” | kontrola | tabela ze statusem i końcem, „Edit” znika po pierwszej ofercie |

Horyzonty: 5 s (katalog: zdjęcie, cena, czas na każdej karcie), 5 min (szkic → zdjęcia → publikacja bez instrukcji),
długo (te same wzorce co konto i admin z E3: jedna nauka, wszędzie).

### 12.11. Komponenty i biblioteki (DE16)

Nowe, w `frontend/components` (bez bibliotek UI): `AuctionCard`, `PhotoPlaceholder` (inline SVG sylwetki z jednej
ścieżki w `primary` 40% na `primary-soft`, `role="img"`, `aria-label="No photo"`, DES-11), `AuctionImage` (`<img>` z
jednym ponownym pobraniem przez callback, DES-12), `Gallery`, `PhotoManager`, `StatusBadge` z nowym tonem `accent`
(Live), `FilterPanel`. Logika w `frontend/lib` z testami Jest: `formatPln` („1,250.00 PLN”), `parsePln` (tekst →
grosze bez liczb zmiennoprzecinkowych), `formatTimeLeft` i `clockOffset` (`ui.md` §7), `displayStatus` (DE7),
`describeRevision` (DE13), etykiety ras/płci/statusów w `models.ts`, kody błędów E4 w `codeToMessage`.

### 12.12. Responsywność i dostępność (DE6, DE12)

- Katalog: 1/2/3 kolumny (§12.3); filtry w `Dialog` poniżej `lg`, przycisk „Filters (2)” 44 px; cel dotyku karty to
  cała karta. Strona aukcji: jedna kolumna poniżej `lg`, galeria na pełną szerokość. Formularze ≤ 640 px. Tabele
  hodowcy i admina `min-w-[760px]` w `TableScroll` (DR11).
- Klawiatura: karta to jeden przystanek Tab; galeria: przyciski + strzałki; dialogi z `Dialog` (§9.1); po usunięciu
  zdjęcia fokus przechodzi dalej (§12.9); po błędzie formularza fokus na pierwszym błędnym polu.
- Czytniki: licznik nie jest `aria-live` (`ui.md` §11); zmiana wyników katalogu ogłasza licznik `role="status"`;
  upload ogłasza stan w regionie `role="status"`; zdjęcia mają `alt` z tytułem i numerem; odznaki zawsze z tekstem.
- Kontrast: tylko tokeny z `ui.md` §1 (AA). `accent` na odznace Live 6.21:1 na `surface`.

### 12.13. Decyzje DE (auto-decyzje wg stałego polecenia użytkownika, opcja rekomendowana)

| ID | Problem | Decyzja | Odrzucone |
|---|---|---|---|
| DE1 | `ui.md` §7 opisuje stronę aukcji z E5 | wariant E4 bez bloku oferty i WS, licznik już działa | martwy formularz oferty „coming soon” (UI obiecuje to, czego serwer nie robi) |
| DE2 | kreator 3 kroków bez opisu stanu | `/new` tylko szczegóły, potem edycja z sekcjami-krokami | kreator w pamięci przeglądarki (gubi dane przy odświeżeniu, drugi stan obok bazy) |
| DE3 | nawigacja hodowcy i admina | My auctions i Auctions w nagłówku, „New auction” jako przycisk | link „New auction” w nagłówku (zawija się na 375 px) |
| DE4 | filtry katalogu | pola typowane, stan w adresie, wysyłka przyciskiem, Dialog poniżej `lg` | wyszukiwanie przy każdym znaku (lawina żądań na limitach), osobna szuflada z własną pułapką fokusu |
| DE5 | wygląd karty | jedna karta = jeden link, bez cienia, 3 kolumny z filtrami | karty z wieloma linkami i przyciskami (kilka przystanków Tab na kartę) |
| DE6 | galeria i ponowne pobranie | przyciski + miniatury + strzałki; jedno ponowne pobranie na wejście | karuzela z autoprzewijaniem; pętla ponownych pobrań |
| DE7 | `ACTIVE` po `ends_at` do E6 | UI pokazuje „Ended”, akcje znikają | „Closing…” bez końca (do E6 nie ma zamknięcia) |
| DE8 | akcje właściciela | dialogi publikacji i anulowania z prawdziwymi skutkami | publikacja jednym kliknięciem (nieodwracalna) |
| DE9 | pola formularza | tabela §12.5, parser PLN, presety czasu | pole daty końca (D31 zabrania), cena w groszach w UI |
| DE10 | zarządzanie zdjęciami | siatka + wybór wielu plików, bez zmiany kolejności | przeciąganie kolejności (brak API), upload pojedynczo (łamie „wszystko albo nic” z punktu widzenia użytkownika) |
| DE11 | edycja po pierwszej ofercie | jeden ekran „can't be edited anymore” z przyczyną | błąd przy każdym przycisku osobno |
| DE12 | moje aukcje | tabela jak w adminie, filtr statusu | karty (tabela lepiej porównuje status, cenę i koniec) |
| DE13 | ekrany admina aukcji | lista i historia w E4 (tylko odczyt) | odłożenie do E7 (odczyty z T8 bez ekranu na obronie) |
| DE14 | notki po przejściu | stały klucz `?done=` → tekst ze stałej mapy | treść komunikatu w adresie (wstrzykiwanie tekstu), `sessionStorage` |
| DE15 | powód blokady dla właściciela | E4 bez powodu („blocked by a moderator”), `blockedReason` właścicielowi w E7 razem z blokadą aukcji | zmiana `auctionDetail` w E4 (jedyne blokady E4 to blokada konta, którego właściciel i tak nie zaloguje, oraz seed) |
| DE16 | nowe komponenty | lista §12.11, logika w `frontend/lib` z testami | biblioteka UI albo karuzeli (nowa zależność i CVE do analizy) |


## Decision ledger

Wszystkie odpowiedzi: auto-decyzja wg stałego polecenia użytkownika („bierz rekomendowane”, 2026-12-23), opcja
rekomendowana; Completeness rekomendowanych opcji 10/10.

### R1: opcjonalna sesja na publicznych odczytach aukcji
Finding: P1 (9/10) `jwt-auth.guard.ts:28-31`, przegląd eng. Opcje: A) `@OptionalSession()`: brak ciasteczka → gość, złe
→ 401 (rekomendowana); B) złe ciasteczko → gość (właściciel dostaje 404 na swoim szkicu); C) osobny chroniony
`GET /account/auctions/:id` dla właściciela (duplikat mapowania). State: approved. Accepted scope: D36 + T1.

### R2: warunek edycji jako blokada wiersza
Finding: P1 (8/10) `uploads.md` §1. Opcje: A) `lockEditableAuction` (`FOR UPDATE`, jawne błędy) dla PATCH, cancel, upload
etap 3 i DELETE zdjęcia (rekomendowana); B) warunkowy `updateMany` (P04) i drugi odczyt do rozróżnienia błędu (nie
chroni liczby zdjęć). State: approved. Accepted scope: T4, T7; publikacja zostaje jednym `UPDATE`.

### R3: upload ponownie sprawdza warunki w etapie 3; usuwanie obiektu po commicie
Finding: P1/P2 (8/10). A) ponowne sprawdzenie pod blokadą, pozycja `max+1`, sprzątanie obiektów przy 409; `DELETE`:
rekord w transakcji, obiekt po commicie z logiem (rekomendowana); B) bez zmian. State: approved. Scope: T7, SD37.

### R4: Storage API przez `fetch`
Finding: P2 (7/10) `10:58`. A) `fetch` (Node 24) do trzech endpointów Storage, limity czasu, bez nowej zależności
(rekomendowana); B) `@supabase/supabase-js`; C) `@supabase/storage-js`. State: approved. Scope: D37, T6, `10`.

### R5: czas końca w katalogu i warunkach zapisu
Finding: P1 (8/10). A) `ACTIVE` = `ends_at > teraz`, `ENDED` obejmuje `ACTIVE` po czasie; zapisy po `ends_at` → 409
`AUCTION_ENDED` (czas bazy) (rekomendowana); B) czekać na E6. State: approved. Scope: T4, T5, T7.

### R6: ponowne wystawienie z innymi danymi gołębia
A) 409 `PIGEON_DATA_MISMATCH` (nowy kod w `06` i `codeToMessage`) (rekomendowana); B) cicho użyć zapisanych danych;
C) nadpisać gołębia (zmienia historię). State: approved. Scope: T3.

### R7: zakres pól zależnych od E5/E6
A) `myAlias`, `GET /:id/bids` → E5; `myPayment`, płatność na liście → E6; pola `null` (rekomendowana); B) wszystko w E4
na pustych danych. State: approved. Scope: §6, `06` (stan tras).

### R8: multipart i błędy Multera
A) wyjątek w `JsonOnlyMiddleware` tylko dla ścieżki zdjęć, interceptor po guardach, mapowanie: rozmiar → 413
`PAYLOAD_TOO_LARGE`, liczba plików/części/nieoczekiwane pole → 400 `VALIDATION_FAILED`; 413 z Caddy w `/qa`
(rekomendowana); B) domyślne błędy Nest. State: approved. Scope: T7.

### R9: blokada użytkownika a jego aukcje
A) `ACTIVE` → `BLOCKED`, `blocked_reason = 'Seller account blocked'`, rewizja z aktorem-adminem, `DRAFT` bez zmian,
odblokowanie konta nie odblokowuje aukcji (decyzja per aukcja w E7) (rekomendowana); B) kopiować powód konta;
C) blokować też `DRAFT`. State: approved. Scope: T8, `admin.md` §2.

### R10: dostępność zdjęć po blokadzie
A) poprawić D11 p.5 na „najpóźniej po 5 min” + SD38 (rekomendowana); B) czyścić cache przy blokadzie (nie unieważnia
URL-a już wydanego). State: approved. Scope: D11, `13`.

### R11: cache podpisów ograniczony
A) `Map` z limitem 1000 wpisów, wygasłe usuwane przy dostępie, przy pełnym najstarszy wpis wypada (rekomendowana);
B) bez limitu. State: approved. Scope: T6.

### R12: struktura
A) jeden moduł `auctions` (kontrolery: publiczny, `account`, `admin`; serwisy `AuctionsService`, `PhotosService`,
`StorageService`; czyste `can-view-auction.ts`, `image.ts`) (rekomendowana: mniejszy układ, ten sam zakres);
B) osobne moduły `photos` i `admin-auctions`. State: approved.

### R13: rok wyklucia
A) sprawdzenie w serwisie przy żądaniu (`VALIDATION_FAILED` z `fields`) (rekomendowana); B) dekorator ze stałą.
State: approved. Scope: T2/T3.

Approval readiness: PASS (R1-R13, auto-decyzje 2026-12-24).

### Podsumowanie przeglądu E4

- Scope Challenge: scope accepted as-is (mniejszy układ R12 bez cięcia funkcji; zakres E5/E6/E7 rozdzielony wg `14`, R7).
- Architektura: 8 ustaleń; jakość kodu: 5; testy: diagram w §11, 5 luk; wydajność: 4.
- Tryby awarii: 0 krytycznych luk (SD37 świadomie, bez skutku dla użytkownika).
- Outside voice: codex niedostępny (CLI niezainstalowany), natywny recenzent nie uruchomiony (agenty tylko na wyraźną
  prośbę użytkownika); brak zewnętrznego pokrycia.
- Równoległość: 1 tor sekwencyjny (wspólny moduł `auctions`), frontend po backendzie i `/plan-design-review`.
- TODOS.md: brak pliku w repo; odroczenia w „Poza zakresem E4” i `13` (SD37, SD38).
- Suppressed findings: brak.
- Lake Score: 13/13.

### Podsumowanie przeglądu designu E4 (/plan-design-review 2026-12-24)

| Przejście | Przed | Po | Co zostało |
|---|---|---|---|
| 1. Architektura informacji | 5 | 9 | układ opisany szkicem ASCII, nie makietą |
| 2. Stany | 3 | 9 | tabela §12.9; żywe ekrany sprawdzi `/qa` |
| 3. Podróż | 4 | 8 | storyboard hodowcy; podróż kupującego dopiero z ofertami w E5 |
| 4. Ryzyko „AI slop” | 7 | 9 | brak twardych odrzuceń: karta jest interakcją katalogu, bez hero, bez siatki ikon |
| 5. System designu | 7 | 9 | nowe komponenty §12.11 w słowniku `ui.md`; brak `DESIGN.md` (tokeny w `ui.md` §1-§4) |
| 6. Responsywność i dostępność | 5 | 9 | 375/1280 px w §12.2, §12.12; kontrast na żywo w `/design-review` |
| 7. Decyzje | 16 otwartych | 0 | DE1-DE16 |

Ogólnie 5/10 → 9/10. Żadne przejście nie ma 10, bo bez makiet (generator bez klucza OpenAI) układ jest opisany, a
nie pokazany; zamyka to `/design-review` po T10. Litmus: marka w pierwszym ekranie TAK (nagłówek GołąbEx), jedna
kotwica TAK (zdjęcie i cena), skan po nagłówkach TAK, jedna rola sekcji TAK, karty potrzebne TAK (tylko katalog),
ruch poprawia hierarchię NIE DOTYCZY w E4 (błysk oferty w E5), bez cieni wygląda dobrze TAK. Approval readiness: PASS
(DE1-DE16, auto-decyzje wg stałego polecenia użytkownika).

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | - | - |
| Outside Review | codex (`/plan-eng-review` outside voice) | Independent 2nd opinion | 1 | unavailable | Codex niezainstalowany; natywny fallback nieuruchomiony |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | issues_open (E4 PLAN) | 22 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | clean (T10) | score: 5/10 → 9/10, 16 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | - | - |

- **OUTSIDE COVERAGE:** eng: codex, plan-review, unavailable (CLI niezainstalowany, agenty tylko na prośbę użytkownika), brak ustaleń.
  design: pominięte (Codex niezainstalowany, agenty tylko na prośbę użytkownika), brak zewnętrznego pokrycia.
- **VERDICT:** ENG REVIEW E4 ukończony: 22 ustalenia → R1-R13 (auto-decyzje), D36, D37, SD37, SD38, VX18, zadania T1-T11 (§8). Backend T1-T9 zrobiony. DESIGN REVIEW E4 CLEAR: 16 decyzji DE1-DE16 (§12), T10 rozbite na T10a-T10g, gotowe do implementacji.

NO UNRESOLVED DECISIONS
