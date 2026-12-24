# Design: upload i serwowanie zdjęć

Status: PROJEKT po przeglądzie /autoplan 2026-12-23 (przed E4). Decyzje: D11, D25, D31. Zagrożenia: T15, T24, T28; MUC6.

## 1. Przepływ (`POST /api/v1/auctions/:id/photos`)

1. Caddy: limit ciała 26 MB tylko dla `/api/v1/auctions/*/photos` (100 KB dla reszty `/api`). Backend: middleware
   415 przepuszcza `multipart/form-data` tylko na tej trasie (ENG-34).
2. `UserThrottlerGuard` 20/h/użytkownik. Guard: `BREEDER`. Limit równoległych żądań uploadu w procesie: 2 (nadmiar →
   503 `SERVICE_BUSY`). Multer: `memoryStorage`, `limits: { fileSize: 5 MB, files: 5, fields: 0, parts: 6 }`, tylko
   pole `photos`.
3. Aukcja: `where: { id, sellerId, OR: [{ status: DRAFT }, { status: ACTIVE, bidCount: 0 }] }`; liczba zdjęć po
   dodaniu ≤ 5 (inaczej 409 `PHOTO_LIMIT`).
4. **Etap 1, walidacja i przekodowanie wszystkich plików, sekwencyjnie** (`sharp.concurrency(1)`, ENG-17):
   - sygnatura: JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF????WEBP`; inaczej 415 `UNSUPPORTED_IMAGE`
     z `fields: [{ field: "photos[<i>]", code: "UNSUPPORTED_IMAGE" }]`,
   - `sharp(buffer, { limitInputPixels: 25_000_000, failOn: 'error' }).rotate().resize({ width: 2048, height: 2048,
     fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()`; `sharp` domyślnie nie przenosi
     metadanych, `rotate()` stosuje orientację EXIF przed jej usunięciem,
   - błąd dekodowania albo obraz ponad 25 Mpx (np. 6000×6000) → 415.
5. **Etap 2, upload wszystkich** do Supabase: `storage.from(bucket).upload(\`${auctionId}/${randomUUID()}.webp\`,
   buffer, { contentType: 'image/webp', upsert: false })`.
6. **Etap 3, jedna transakcja**: `auction_photos` ×N + `auction_revisions`.
7. Błąd na etapie 2 albo 3 → usunięcie wszystkich obiektów wgranych w tym żądaniu; awaria Supabase (także wstrzymany
   projekt) → 503 `STORAGE_UNAVAILABLE`, nic nie zapisane (DX-10, A10).

## 2. Serwowanie

- Signed URL (`createSignedUrls(keys, 300)`) tylko dla aukcji, które `canViewAuction` pokazuje żądającemu.
- Cache w pamięci procesu po `storage_key`: URL używany ponownie, dopóki zostało ponad 60 s z 300 s ważności;
  katalog generuje najwyżej 50 URL-i jednym wywołaniem (ENG-18).
- Błąd podpisu albo awaria Supabase → `url: null` / `coverPhotoUrl: null`, odczyt aukcji nadal 200; frontend pokazuje
  placeholder (DES-11). Nigdy 500 dla odczytu.
- Frontend używa zwykłego `<img>`; `onError` wywołuje jedno ponowne pobranie `GET /auctions/:id` (świeży URL, DES-12).
- `img-src` w CSP zawiera host Supabase.
- Usunięcie zdjęcia (`DELETE /:id/photos/:photoId`, te same warunki co dodawanie) usuwa obiekt i rekord.

## 3. Konfiguracja Supabase

- Bucket `pigeon-photos`, **prywatny**, limit rozmiaru pliku 5 MB, dozwolony typ `image/webp`.
- Backend używa klucza `service_role`; klucz nigdy we froncie. Wymagany od E4 (D19).
- Darmowy projekt Supabase zasypia po tygodniu bez ruchu: runbook obrony budzi go dzień wcześniej (CEO-9).

## 4. Testy

V29-V31; zdjęcie do cudzej aukcji → 404; szóste zdjęcie → 409 `PHOTO_LIMIT`; po pierwszej ofercie → 409; upload do
`DRAFT` działa; błąd pliku 3 z 5 → 0 obiektów w zamockowanym storage i 0 wierszy; żądanie 27 MB → 413; obraz
6000×6000 → 415; mock storage zwracający błąd → katalog i szczegóły 200 z `null`; drugie żądanie w ciągu minuty nie
woła mocka podpisu.
