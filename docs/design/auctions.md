# Design: aukcje i katalog

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 i /plan-eng-review E4 2026-12-24 (§8-§12). Decyzje: D8, D11, D14, D17,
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
`AUCTION_NOT_DRAFT`. Szkic może leżeć dowolnie długo, bo czas trwania liczy się od publikacji.

## 4. Edycja i anulowanie

- `PATCH /:id` tylko `title`, `description`; w transakcji `lockEditableAuction` (§9 R2: `SELECT … FOR UPDATE`, właściciel,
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
  `AWAITING_PAYMENT|PAID|UNPAID|ENDED_NO_BIDS` oraz `ACTIVE` po `ends_at` (do E6 nie ma harmonogramu zamykania, D28;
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
  i `GET /admin/auctions/:id/revisions` (tylko odczyt; blokada aukcji w E7). Blokada użytkownika: w tej samej transakcji
  `ACTIVE` → `BLOCKED` z `blocked_reason = 'Seller account blocked'` + rewizja na aukcję; `DRAFT` bez zmian (R9).
  Testy: VE32 rozszerzony, V03 (lista własnych nie zwraca cudzych), admin bez MFA → 403 [→E2E].
  Stan: `account-auctions.controller.ts`, `admin-auctions.controller.ts`, `seller-block.ts` (`updateManyAndReturn` +
  rewizje, wołane z `AdminAccountsService.block` w tej samej transakcji, liczba w `ADMIN_ACTION.details.blockedAuctions`);
  zablokowane są wszystkie `ACTIVE`, także po `ends_at` przed zamknięciem (E6 nie zamknie ich jako sprzedanych).
- [x] **T9 (P2)** `seed-dev` część E4 (`DRAFT`, `ACTIVE`, `ENDED_NO_BIDS`, `CANCELLED`, `BLOCKED`, bez zdjęć; `created_at`
  ustawiane jawnie przed `ends_at`, CHECK `auctions_ends_after_created`). Test: `dev-seed.service.spec.ts`.
  Stan: `DevSeedService.seedAuctions` (siedem aukcji, obrączki `PL-0420-…-9001`…`9007`, rewizje z czasami zgodnymi z
  przebiegiem, blokada moderacyjna z powodem `Misleading description (seed-dev)`), wołane przez `seed-dev.ts` po kontach;
  testy `dev-seed.service.spec.ts` i `backend/test/seed-dev.e2e-spec.ts`.
- [ ] **T10 (P1)** frontend po `/plan-design-review`: katalog (`/`), szczegóły (`/auctions/[id]`), szkic i edycja ze zdjęciami,
  „moje aukcje”; `api-client` z `delete` i wysyłką `FormData`; CSP `img-src` z originem `SUPABASE_URL` (env frontu); `<img>`
  z jednym ponownym pobraniem przy błędzie. Testy `frontend/lib` + `/qa` + V32.
- [ ] **T11 (P1)** zamknięcie: `/review` + `/cso`, `08`, `09`, `12`, `fragmenty-kodu.md`, `scenariusz-obrony.md`, `raport.md`,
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
- blokada/odblokowanie aukcji przez admina i ekran admina aukcji → E7,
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

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | - | - |
| Outside Review | codex (`/plan-eng-review` outside voice) | Independent 2nd opinion | 1 | unavailable | Codex niezainstalowany; natywny fallback nieuruchomiony |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | issues_open (E4 PLAN) | 22 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | - | wymagany przed T10 (ekrany aukcji) |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | - | - |

- **OUTSIDE COVERAGE:** eng: codex, plan-review, unavailable (CLI niezainstalowany, agenty tylko na prośbę użytkownika), brak ustaleń.
- **VERDICT:** ENG REVIEW E4 ukończony: 22 ustalenia → R1-R13 (auto-decyzje), D36, D37, SD37, SD38, VX18, zadania T1-T11 (§8). Backend gotowy do implementacji; frontend T10 po `/plan-design-review`.

NO UNRESOLVED DECISIONS
