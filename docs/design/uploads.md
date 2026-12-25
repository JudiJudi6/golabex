# Design: upload i serwowanie zdjęć

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 i /plan-eng-review E4 2026-12-24 (`auctions.md` §9). Decyzje: D11,
D25, D31, D37. Zagrożenia: T15, T24, T28; MUC6.

## 1. Przepływ (`POST /api/v1/auctions/:id/photos`)

1. Caddy: limit ciała 26 MB tylko dla `/api/v1/auctions/*/photos` (100 KB dla reszty `/api`). Backend: middleware
   415 przepuszcza `multipart/form-data` tylko na tej trasie (ENG-34). Multer działa jako interceptor, czyli po
   guardach: ciało nie jest parsowane przed uwierzytelnieniem i sprawdzeniem roli.
2. `UserThrottlerGuard` 20/h/użytkownik (`common/auth/user-throttler.guard.ts`: klucz `user:<id>`, więc zmiana adresu
   IP limitu nie zeruje; globalny limit per IP działa niezależnie). Guard: `BREEDER`. Limit równoległych żądań uploadu
   w procesie: 2, w tym 1 na użytkownika (`UploadSlotInterceptor`, nadmiar → 503 `SERVICE_BUSY`; slot zwalniany
   w `finalize`, także po błędzie; D11 p.3).
   Multer: domyślny `memoryStorage` (backend nie importuje `multer`, który pnpm trzyma jako zależność
   `@nestjs/platform-express`), `limits: { fileSize: 5 MB, files: 5, fields: 0, parts: 6 }`, tylko pole `photos`.
   Błędy Multera: rozmiar pliku → 413 `PAYLOAD_TOO_LARGE`; liczba plików, części, pole spoza `photos`, pole tekstowe
   → 400 `VALIDATION_FAILED` (R8, mapowanie Nest + `AllExceptionsFilter`, bez własnego kodu). Brak plików → 400 z
   `fields: [{ field: "photos" }]`.
3. Wstępne sprawdzenie (szybka odmowa przed `sharp`): krótka transakcja z `lockEditableAuction` (`auctions.md` §4) i
   liczbą zdjęć po dodaniu ≤ 5 (inaczej 409 `PHOTO_LIMIT` z `details: { limit, existing }`); blokada jest zwalniana
   przed przekodowaniem, więc długi `sharp` nie trzyma wiersza aukcji.
4. **Etap 1, walidacja i przekodowanie wszystkich plików, sekwencyjnie** (`sharp.concurrency(1)`, ENG-17):
   - sygnatura: JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF????WEBP`; inaczej 415 `UNSUPPORTED_IMAGE`
     z `fields: [{ field: "photos[<i>]", code: "UNSUPPORTED_IMAGE" }]`,
   - `sharp.cache(false)` i `sharp.concurrency(1)` ustawione raz przy starcie modułu (pamięć przy `mem_limit` 512 MB),
   - `sharp(buffer, { limitInputPixels: 25_000_000, failOn: 'error' }).rotate().resize({ width: 2048, height: 2048,
     fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()`; `sharp` domyślnie nie przenosi
     metadanych, `rotate()` stosuje orientację EXIF przed jej usunięciem,
   - błąd dekodowania albo obraz ponad 25 Mpx (np. 6000×6000) → 415,
   - libvips w `sharp` 0.35.6 ma wkompilowane loadery SVG (librsvg), TIFF i HEIF: sprawdzenie sygnatury przed
     `sharp` jest bramką, która je odcina (test V29 z SVG). Kod: `backend/src/auctions/image.ts`.
5. **Etap 2, upload wszystkich** do Supabase: `storage.from(bucket).upload(\`${auctionId}/${randomUUID()}.webp\`,
   buffer, { contentType: 'image/webp', upsert: false })`.
6. **Etap 3, jedna transakcja**: `lockEditableAuction` (`FOR UPDATE`) i **ponowne** sprawdzenie stanu oraz liczby zdjęć
   (między krokiem 3 a etapem 3 mogła wpaść oferta albo drugi upload), pozycje od `max(position) + 1`,
   `auction_photos` ×N + `auction_revisions` (R2, R3).
7. Błąd na etapie 2 albo 3 (także 409 z ponownego sprawdzenia) → usunięcie wszystkich obiektów wgranych w tym
   żądaniu; awaria Supabase (także wstrzymany projekt) → 503 `STORAGE_UNAVAILABLE`, nic nie zapisane (DX-10, A10).
   Nieudane usunięcie → log `Storage objects left behind` z kluczami. Awaria procesu między etapem 2 a 3 zostawia
   obiekty bez rekordów: dług SD37. Kod: `backend/src/auctions/photos.service.ts`, trasy w `auctions.controller.ts`.

## 2. Serwowanie

- Signed URL (`createSignedUrls(keys, 300)`) tylko dla aukcji, które `canViewAuction` pokazuje żądającemu.
- Cache w pamięci procesu po `storage_key`: URL używany ponownie, dopóki zostało ponad 60 s z 300 s ważności;
  najwyżej 1000 wpisów (pełny → wypada najstarszy, wygasłe usuwane przy dostępie, R11); katalog generuje najwyżej
  50 URL-i jednym wywołaniem (ENG-18). URL wydany przed blokadą aukcji działa do końca ważności (≤ 5 min, SD38).
- Błąd podpisu albo awaria Supabase → `url: null` / `coverPhotoUrl: null`, odczyt aukcji nadal 200; frontend pokazuje
  placeholder (DES-11). Nigdy 500 dla odczytu.
- Frontend używa zwykłego `<img>`; `onError` wywołuje jedno ponowne pobranie `GET /auctions/:id` (świeży URL, DES-12).
- `img-src` w CSP zawiera host Supabase.
- Usunięcie zdjęcia (`DELETE /:id/photos/:photoId`, te same warunki co dodawanie): rekord i rewizja w transakcji pod
  `lockEditableAuction`, obiekt usuwany po commicie (`AfterCommit`); błąd storage → log z `storageKey`, odpowiedź 204.

## 2a. Klient Storage (D37)

`StorageService` woła Storage API przez `fetch` z nagłówkami `Authorization: Bearer <service_role>` i `apikey`:
upload `POST /storage/v1/object/<bucket>/<key>` (`x-upsert: false`, `content-type: image/webp`), usunięcie
`DELETE /storage/v1/object/<bucket>` z `{ prefixes }`, podpis `POST /storage/v1/object/sign/<bucket>` z
`{ expiresIn, paths }`. Limity czasu (`AbortSignal.timeout`): upload 15 s, usunięcie 10 s, podpis 3 s. Odpowiedź
inna niż 2xx albo przekroczenie czasu → `STORAGE_UNAVAILABLE` (zapis) albo `null` (odczyt). Logowane tylko
`storageKey`, status HTTP i czas, nigdy nagłówki ani klucz. Ścieżki potwierdzone na żywym projekcie 2026-12-24:
podpis zwraca `[{ error, path, signedURL }]`, a `signedURL` jest względny (`/object/sign/…`), więc pełny URL to
`${SUPABASE_URL}/storage/v1${signedURL}`; podpis dla ścieżki spoza żądania jest ignorowany. Kod:
`backend/src/auctions/storage.service.ts`.

## 3. Konfiguracja Supabase

- Bucket `pigeon-photos`, **prywatny**, limit rozmiaru pliku 5 MB, dozwolony typ `image/webp`.
- Backend używa klucza `service_role`; klucz nigdy we froncie. Wymagany od E4 (D19): `SUPABASE_URL` (https),
  `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` sprawdzane przy starcie, brak → `CONFIG_INVALID`. Frontend dostaje
  tylko origin `SUPABASE_URL` do `img-src` w CSP.
- Darmowy projekt Supabase zasypia po tygodniu bez ruchu: runbook obrony budzi go dzień wcześniej (CEO-9).

## 4. Testy

Zrobione w T7: `backend/test/photos.e2e-spec.ts` (atrapa `StorageService` przez `createApp(…, customize)`),
`backend/src/auctions/image.spec.ts`, `upload-slot.interceptor.spec.ts`. Plan:
V29-V31; zdjęcie do cudzej aukcji → 404; szóste zdjęcie → 409 `PHOTO_LIMIT`; po pierwszej ofercie → 409; upload do
`DRAFT` działa; błąd pliku 3 z 5 → 0 obiektów w zamockowanym storage i 0 wierszy; dwa równoległe uploady po 3 przy
2 zdjęciach → suma ≤ 5, jeden 409, jego obiekty usunięte; obraz 6000×6000 → 415; mock storage zwracający błąd →
katalog i szczegóły 200 z `null`; drugie żądanie w ciągu minuty nie woła mocka podpisu. Żądanie 27 MB → 413 z Caddy
sprawdzane ręcznie w `/qa` (testy e2e omijają proxy). Pełna macierz: `auctions.md` §11.
