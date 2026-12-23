# Design: upload i serwowanie zdjęć

Status: PROJEKT (przed E4). Decyzje: D11. Zagrożenia: T15, T24, T28; MUC6.

## 1. Przepływ (`POST /api/v1/auctions/:id/photos`)
1. Throttling 20/h/użytkownik. Guard: `BREEDER`. Multer: `memoryStorage`, `limits: { fileSize: 5 MB, files: 5,
   fields: 0, parts: 6 }`, tylko pole `photos`.
2. Aukcja: `where: { id, sellerId, bidCount: 0, status: ACTIVE }`; liczba zdjęć po dodaniu ≤ 5.
3. Każdy plik:
   - sygnatura: JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF????WEBP`; inaczej 415,
   - `sharp(buffer, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate().resize({ width: 2048, height: 2048,
     fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()`; `sharp` domyślnie nie
     przenosi metadanych, `rotate()` stosuje orientację EXIF przed jej usunięciem,
   - błąd dekodowania → 415.
4. Upload do Supabase: `storage.from(bucket).upload(\`${auctionId}/${randomUUID()}.webp\`, buffer,
   { contentType: 'image/webp', upsert: false })`.
5. W transakcji: `auction_photos` + `auction_revisions`. Gdy zapis w bazie się nie uda → usunięcie obiektu
   z Supabase (sprzątanie, A10).

## 2. Serwowanie
- Signed URL (`createSignedUrl(key, 300)`) generowany przy każdym odczycie aukcji, tylko jeśli aukcja jest
  widoczna dla żądającego.
- `img-src` w CSP zawiera host Supabase.
- Usunięcie zdjęcia (`DELETE /:id/photos/:photoId`) usuwa obiekt i rekord.

## 3. Konfiguracja Supabase
- Bucket `pigeon-photos`, **prywatny**, limit rozmiaru pliku 5 MB, dozwolony typ `image/webp`.
- Backend używa klucza `service_role`; klucz nigdy we froncie.

## 4. Testy
V29-V31; zdjęcie do cudzej aukcji → 404; szóste zdjęcie → 409; po pierwszej ofercie → 409.
