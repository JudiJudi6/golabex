# 12 - Weryfikacja zastosowanych rozwiązań

Wymaganie: PDF §7: „zweryfikować poprawność działania zaimplementowanych mechanizmów bezpieczeństwa w ramach
prac programistycznych i uruchomieniowych”. Testy penetracyjne nie są wymagane.

## 1. Metody

| Metoda | Narzędzie | Co sprawdza |
|---|---|---|
| testy jednostkowe | Jest | reguły (krok przebicia, polityka haseł, szyfrowanie MFA, mapowanie odpowiedzi) |
| testy e2e API | Jest + supertest + Postgres z compose | kontrola dostępu, walidacja, przepływy auth, transakcje, webhook, nagłówki, ciasteczka |
| testy współbieżności | Jest + równoległe żądania na prawdziwym Postgresie | D9 |
| testy w przeglądarce | gstack `/qa`, `/browse` | CSP w działaniu, XSS w UI, przepływy użytkownika, wygląd |
| przegląd kodu | gstack `/review`, `/cso` | błędy logiki, OWASP/STRIDE na diffie |
| statyczne reguły | ESLint (`react/no-danger`, zakaz `*Unsafe`), test grep | klasy błędów, które łatwo wprowadzić ponownie |
| analiza zależności | `pnpm audit`, OSV-Scanner, Trivy | `10-komponenty-i-cve.md` |
| skan sekretów | gitleaks | sekrety w repo i historii |
| ręczna weryfikacja | curl, Burp/ZAP (opcjonalnie), DevTools | nagłówki, ciasteczka, manipulacja żądaniami |

## 2. Macierz weryfikacji

Status: `PLAN` / `W TOKU` (część zrobiona, reszta w etapie podanym w opisie) / `ZROBIONE` (z plikiem testu; nazwa testu zaczyna się od ID wiersza) / `CZERWONY` (z opisem).

| ID | Zabezpieczenie | Test / sposób | Pułapka | Zagrożenie | Status |
|---|---|---|---|---|---|
| V01 | deny by default | e2e: każda trasa bez `@Public()` → 401 bez sesji | P05 | T32 | ZROBIONE dla tras E1 (`backend/test/route-inventory.e2e-spec.ts` „D14 answers 401…”: każda trasa spoza `@Public()` w `06` → 401 bez sesji); nowe trasy wchodzą automatycznie |
| V02 | macierz RBAC | e2e: każdy ✘ z `04-rbac.md` → 403/404 | P05 | T32 | ZROBIONE (E3: `backend/test/roles.e2e-spec.ts` VE31 kupujący i hodowca na trasach admina → 403; `route-inventory.e2e-spec.ts` VX16 role każdej trasy = `06`; `breeder-applications.e2e-spec.ts` VE33 hodowca i admin nie złożą wniosku → 403; E4-E6: `auctions.e2e-spec.ts` i `photos.e2e-spec.ts` VX16, `bids.e2e-spec.ts` V22, `checkout.e2e-spec.ts` i `won-auctions.e2e-spec.ts` V03: admin nie płaci i nie ma listy wygranych; E7: `auction-moderation.e2e-spec.ts`, `reports.e2e-spec.ts` i `security-log.e2e-spec.ts` V02: blokada, odblokowanie, zgłoszenia i dziennik tylko dla admina, zgłosić może tylko BUYER i BREEDER) |
| V03 | IDOR | e2e: użytkownik B na zasobach A (aukcja, oferty, płatność, wniosek) → 404 | P04 | T20 | ZROBIONE (E4 T4: `backend/test/auctions.e2e-spec.ts` V03: inny hodowca na `PATCH` i `cancel` cudzej aukcji → 404, stan bez zmian; bez warunku `seller_id` w `lockEditableAuction` test pada; T5: `GET /:id` cudzego szkicu → 404 (VX07); T7: `backend/test/photos.e2e-spec.ts` V03 ×6: upload i `DELETE` zdjęcia na cudzej aukcji → 404 bez wywołania storage, zdjęcie innej aukcji → 404, usunięcie obiektu dopiero po commicie, awaria usuwania → 204 z logiem; T8: `backend/test/auction-lists.e2e-spec.ts` V03 ×2: `GET /account/auctions` zwraca tylko własne (także `DRAFT`) z `payment: null`, filtr `status`, zły `status`/`page`/obce pole → 400; E5 T4: `backend/test/bids.e2e-spec.ts` V03 ×4: historia tylko z pseudonimem, `myAlias` tylko dla licytującego, `/account/bids` tylko własne; E6: `checkout.e2e-spec.ts` V03 ×4: sprzedawca, obcy, aukcja bez płatności lub zablokowana → 404 bez wywołania Stripe, admin → 403, konto zablokowane po zalogowaniu odrzucone; `won-auctions.e2e-spec.ts` V03 ×2: `/account/won` tylko własne) |
| V04 | mass assignment | e2e: pola `role`, `status`, `sellerId`, `currentPrice` w ciele → 400 | P06 | T11 | ZROBIONE (E3: `backend/test/account.e2e-spec.ts` V04: `role` w ciele `PATCH /account/profile` → 400, rola bez zmian; E4 T3: `backend/test/auctions.e2e-spec.ts` V04 ×4: `endsAt`, `sellerId`, `currentPrice`, `status` w ciele `POST /auctions` → 400 z polem, aukcja nie powstaje; T4: V04 ×5: `ringNumber`, `startingPrice`, `durationHours`, `endsAt`, `status` w `PATCH /auctions/:id` → 400; E5: obce pole w `POST /:id/bids` → 400 w `bids.e2e-spec.ts` V22; E6: checkout nie czyta ciała, `amount` od klienta bez wpływu na kwotę, `checkout.e2e-spec.ts` V28) |
| V05 | brak wycieku pól | e2e: klucze odpowiedzi `/auth/me`, `/auctions/:id`, listy | P07 | T21 | ZROBIONE dla tras E1-E6 (E3: `backend/test/admin-users.e2e-spec.ts` V05: klucze elementu `/admin/users` dokładnie `id, email, displayName, role, status, mfaEnabled, createdAt`; `account.e2e-spec.ts` V04 kształt odpowiedzi profilu = `/me`; `backend/src/auctions/auctions.view.spec.ts` V05 ×2: klucze `auctionSummary` i `auctionDetail` dokładnie wg `06` §4, bez `sellerId`, `highestBidderId` i kluczy storage; T5: e2e V05: element katalogu dokładnie pola `auctionSummary`; E6: `won-auctions.e2e-spec.ts` V03 i VX08: dokładny kształt `/account/won` i `payment` w `/account/auctions`, bez kupującego i numeru płatności) |
| V06 | ciasteczka | e2e: `Set-Cookie` z `HttpOnly; Secure; SameSite=Strict`, prefiksy, ścieżka refresh | P01 | T02 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V06) |
| V07 | JWT | unit/e2e: `alg: none`, zły `aud`, wygasły, obcy sekret → 401 | P02 | T04 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V07 ×3: obcy sekret, `alg: none`, zły `aud`, wygasły; sesja innego użytkownika; `ACCESS_DENIED` tylko dla złego podpisu) |
| V08 | rola i status z bazy | e2e: blokada konta → następne żądanie 401 | P03 | T32 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V08) |
| V09 | refresh rotation + reuse | e2e: stary refresh po rotacji → 401 + cała rodzina unieważniona + zdarzenie `HIGH` | - | T03 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V09; poziom zdarzenia VE20) |
| V10 | unieważnianie sesji | e2e: zmiana/reset hasła → inne sesje 401 | P25 | T03 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V10: reset unieważnia wszystkie sesje; zmiana hasła zalogowanego w E3, `design/auth.md` §8) |
| V11 | CSRF | e2e: zły/brak `Origin` → 403; `text/plain` → 415 | P11 | T14 | ZROBIONE (`backend/test/http-baseline.e2e-spec.ts` D4: brak i obcy `Origin` → 403, `text/plain` → 415; `route-inventory.e2e-spec.ts` VX23: każda trasa zmieniająca stan) |
| V12 | brak CORS | e2e: brak `Access-Control-Allow-Origin` dla obcego origin | P12 | T14 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V12) |
| V13 | enumeracja | e2e: identyczne odpowiedzi rejestracji/resetu/logowania dla istniejącego i nieistniejącego konta | P21 | T07 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V13 ×4: rejestracja, logowanie, rejestracja i próba logowania na ten sam adres (D47), forgot-password); /qa 2026-12-23: ten sam komunikat w UI dla złego hasła i nieznanego adresu |
| V14 | czas odpowiedzi nie zdradza konta (D45) | unit/e2e: odpowiedź nie wcześniej niż próg, także przy błędzie; pomiar median dla istniejącego i nieistniejącego konta | P22, P49 | T07 | ZROBIONE (`backend/src/common/http/response-floor.spec.ts` ×4, `backend/test/auth.e2e-spec.ts` V14; pomiar: §3.9) |
| V15 | throttling + blokada | e2e: 6. logowanie w minucie → 429; 5 złych haseł → blokada 15 min mimo zmiany `X-Forwarded-For` | P30 | T01 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V15 ×2: 429 przy 6. próbie, blokada mimo zmiany `X-Forwarded-For`) |
| V16 | polityka haseł | unit: < 12 znaków, z listy 10k, zawiera e-mail → odrzucone | - | T01 | ZROBIONE (`backend/src/auth/password-policy.spec.ts` V16 ×6; e2e V16 ×2: odrzucenie przed zapisem i bez zużycia tokenu resetu) |
| V17 | Argon2id | unit: hash zaczyna się od `$argon2id$v=19$m=19456,t=2,p=1` | - | T01 | ZROBIONE (`backend/src/auth/passwords.service.spec.ts` V17 ×2: prefiks parametrów, `needsRehash`) |
| V18 | tokeny e-mail | e2e: token jednorazowy, wygasa, w bazie tylko hash | P23 | T06 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V18 ×2: w bazie tylko hash, jednorazowy, wygasły odrzucony; po użyciu jednego linku pozostałe nie działają: VE45) |
| V19 | link resetu | e2e: `Host: evil.example` → link z `APP_ORIGIN` | P24 | T06 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V19: `Host: evil.example`; `backend/src/mail/mail.service.spec.ts` V19: link z `APP_ORIGIN`, token we fragmencie) |
| V20 | MFA | e2e: bez kodu brak sesji; powtórzony kod → 401; kod użyty w `enable` nie loguje; wyzwanie po zablokowaniu konta albo `--reset-mfa` → 401 (E2); admin bez MFA → 403 `MFA_REQUIRED` na pierwszej trasie admina (E3, reguła w `RolesGuard`) | P40, P56 | T33, T35 | ZROBIONE (E2: `backend/test/mfa.e2e-spec.ts` V20 ×5: wyzwanie bez sesji, sesja `mfa = true` po kodzie, powtórzony kod i kod z `enable`, brak wyzwania i zamiana tokenów, konto zablokowane albo z resetem MFA; E3: `backend/test/roles.e2e-spec.ts` VE31: admin bez MFA → 403 `MFA_REQUIRED` na `/admin/users`, a po `enable` ta sama sesja przechodzi) |
| V21 | szyfrowanie sekretu MFA | unit: szyfrogram ≠ sekret, zmiana bajtu → błąd odszyfrowania (tag GCM) | P54 | T23 | ZROBIONE (`backend/src/auth/mfa.crypto.spec.ts` V21 ×3: szyfrogram bez sekretu i inny przy każdym wywołaniu, bajt wersji `1`; zmieniony bajt → błąd tagu GCM; inny klucz i nieznana wersja → błąd) |
| V22 | reguły licytacji | unit + e2e: za niska, własna aukcja, już lider, po czasie, admin → 409/403 | P14 | T08 | ZROBIONE (E4 T2: `backend/src/bids/bid-rules.spec.ts` V22: pierwsza oferta ≥ cena wywoławcza, krok D8 na każdej granicy progu, brak dalszej oferty powyżej `MAX_BID_AMOUNT`; `auctions.view.spec.ts` V22: `minNextBid` liczone przez serwer; E5 T3: `backend/test/bids.e2e-spec.ts` V22 ×8: cena wywoławcza i krok, już lider, własna aukcja, admin i gość, ×10, po końcu i nieaktywna, złe kwoty i obce pola, `BID_REJECTED` INFO/WARN od 20.) |
| V23 | anti-sniping | e2e: oferta 60 s przed końcem → `ends_at` = teraz + 2 min | - | MUC9 | ZROBIONE (`backend/test/bids.e2e-spec.ts` V23: oferta 60 s przed końcem → koniec = czas oferty + 2 min; oferta 5 min przed końcem nie zmienia końca; granica w `bid-rules.spec.ts`) |
| V24 | współbieżność | e2e: 20 równoległych ofert → spójny stan | P13 | T09 | ZROBIONE (`backend/test/bids.e2e-spec.ts` V24: 20 użytkowników naraz, tylko 201/409, cena i licznik zgodne z wierszami ofert, czasy rosną z kwotą; bez `FOR UPDATE` test pada) |
| V25 | zamykanie aukcji | e2e: idempotentne (dwa przebiegi = jeden wynik), płatność utworzona raz | - | T09 | ZROBIONE (`backend/test/auction-closing.e2e-spec.ts` V25 ×7: zwycięzca, kwota z bazy i 72 h na zapłatę; brak ofert → bez płatności; kilka przebiegów naraz i ponownie → jedna płatność; `DRAFT`, `BLOCKED`, `CANCELLED` bez zmian; błąd jednej aukcji nie zatrzymuje pozostałych) |
| V26 | webhook podpis | e2e: brak/zły/stary podpis → 400; poprawny → 200 | P16 | T05 | ZROBIONE (`backend/test/stripe-webhook.e2e-spec.ts` V26 ×7, prawdziwa funkcja podpisu Stripe z sekretem testowym: brak podpisu, śmieć, inny sekret, podpis starszy niż 5 minut, podpis innego ciała → 400, płatność bez zmian, `WEBHOOK_SIGNATURE_INVALID` HIGH; poprawny → `PAID` i e-mail do obu stron) |
| V27 | webhook idempotencja | e2e: to samo zdarzenie 2× → jedna zmiana | P17 | T05 | ZROBIONE (`backend/test/stripe-webhook.e2e-spec.ts` V27 ×2: pięć równoległych dostaw i szósta później → jedna zmiana i jeden e-mail; dostawa zakończona 503 nie zostaje zapamiętana, ponowiona działa) |
| V28 | webhook kwota | e2e: `amount_total` ≠ płatność → odrzucone + `HIGH` | P15 | T16 | ZROBIONE (`backend/test/stripe-webhook.e2e-spec.ts` V28 ×4: inna kwota, waluta, numer płatności w metadanych, nieznana sesja → 200, płatność bez zmian, `PAYMENT_MISMATCH` HIGH z powodem; `checkout.e2e-spec.ts` V28: `amount` w ciele checkoutu bez wpływu, do Stripe idzie kwota z bazy) |
| V29 | upload typ | e2e: HTML/SVG/PDF z `Content-Type: image/jpeg` → 415 | P19 | T15 | ZROBIONE (`backend/test/photos.e2e-spec.ts` V29 ×5: trzy typy, nazwa `../../x.webp` nie wpływa na klucz obiektu + multipart poza trasą zdjęć i `text/plain` → 415; `backend/src/auctions/image.spec.ts` V29 ×5) |
| V30 | upload metadane | e2e: JPEG z EXIF GPS → zapisany WebP bez EXIF | - | T24 | ZROBIONE (`backend/test/photos.e2e-spec.ts` V30: obiekt w atrapie storage bez EXIF/XMP, orientacja zastosowana; `image.spec.ts` V30 ×2) |
| V31 | upload limity | e2e: 6 MB → 413; 6 plików → 400; obraz 20 000² → odrzucony | P36 | T28 | ZROBIONE (`backend/test/photos.e2e-spec.ts` V31 ×3: 6 MB → 413; 6 plików, obce pole, pole tekstowe, brak plików → 400; 6000×6000 → 415; `image.spec.ts` V31 ×2: zmniejszenie do 2048 px, nagłówek PNG 20 000² → odrzucony) |
| V32 | XSS | e2e/qa: opis z `<script>`/`onerror` wyświetlany jako tekst; CSP w nagłówku | P09, P10 | T13 | ZROBIONE (`/qa` 2026-12-25 na żywym stosie: tytuł z `<script>alert(1)</script>` i opis z `<img src=x onerror=alert(2)>` widoczne jako tekst na stronie aukcji, w edycji i na listach, bez elementu `script`/`img` z ładunku; nagłówek CSP obecny, konsola bez naruszeń; `frontend/lib/csp.test.ts`) |
| V33 | SQLi | e2e: `q` z ładunkami SQL nie zmienia wyniku; `sort` spoza enum → 400; test grep `Unsafe(` | P08, P64 | T12 | ZROBIONE (E4 T5: `backend/test/auctions.e2e-spec.ts` V33 ×15: `q` z `' OR 1=1 --`, `'; DROP TABLE auctions; --`, `%`, `_`, `\` zwraca tylko tytuły z tym tekstem, a tytuł z tym tekstem się znajduje; `sort`/`status`/`pageSize`/`page`/ceny/rok/rasa spoza zakresu, nieznany parametr i pusty `q` → 400 z polem; T11: `backend/src/prisma/raw-sql.spec.ts` V33 ×4: w źródłach backendu nie ma `$queryRawUnsafe`, `$executeRawUnsafe` ani `Prisma.raw(`) |
| V34 | błędy | e2e: wymuszony wyjątek → 500 bez stosu, z `requestId` | P27 | T22 | ZROBIONE (`backend/test/http-baseline.e2e-spec.ts`, `backend/src/config/app-config.spec.ts`) |
| V35 | logi bez sekretów | e2e: hasło, tokeny z linków e-mail i tokeny sesji nie występują w przechwyconych logach; unit: lista redakcji zasłania każde pole i nagłówek z listy | P28 | T23 | ZROBIONE (`backend/test/auth.e2e-spec.ts` V35: przechwycone `fs.write`/`fs.writeSync` pino; `backend/src/common/logging/logger.options.spec.ts` V35 ×10) |
| V36 | dziennik append-only | e2e (SQL jako `golabex_app`): `UPDATE`/`DELETE security_events` → błąd | - | T17 | ZROBIONE (`backend/test/database-roles.e2e-spec.ts`: brak uprawnień `golabex_app` i trigger także dla właściciela) |
| V37 | zdarzenia logowane | e2e: każdy typ z D15 p. 3 powstaje w odpowiedniej sytuacji | - | T19 | ZROBIONE (E1: REGISTER, EMAIL_VERIFIED, LOGIN_SUCCESS/FAILED, ACCOUNT_LOCKED, REFRESH_TOKEN_REUSE(_UNCONFIRMED), PASSWORD_RESET(_REQUESTED), ORIGIN_REJECTED, ACCESS_DENIED, EMAIL_FAILED/SUPPRESSED, AFTER_COMMIT_FAILED sprawdzane w testach V07, V09, V10, V15, VE14, VE18, VE19, VE20, A3, C1; E2: MFA_ENABLED, MFA_DISABLED (także z `actor = cli`), MFA_FAILED, MFA_RECOVERY_CODE_USED, ADMIN_CREATED, ACCOUNT_LOCKED ze step-upu sprawdzane w `backend/test/mfa.e2e-spec.ts` VE03, VE25, VE26, VE28, VE29 i `backend/test/admin-cli.e2e-spec.ts` VE27; E5: BID_REJECTED, SUSPICIOUS_BID w `backend/test/bids.e2e-spec.ts` V22, VX21; E6: WEBHOOK_SIGNATURE_INVALID, PAYMENT_NOT_PAID, PAYMENT_MISMATCH, PAID_AFTER_EXPIRY w `stripe-webhook.e2e-spec.ts`, PAYMENT_EXPIRED w `payment-expiry.e2e-spec.ts`; E7: `block_auction`, `unblock_auction` i `resolve_report` w `auction-moderation.e2e-spec.ts` VE38, VE39 i `reports.e2e-spec.ts` VE42; każdy z 32 typów z `SECURITY_EVENT_TYPES` występuje w co najmniej jednym teście, sprawdzone ręcznie 2026-12-25) |
| V38 | konfiguracja fail closed | e2e: start bez `JWT_ACCESS_SECRET` → proces kończy się błędem | P32 | T04 | ZROBIONE (`backend/test/http-baseline.e2e-spec.ts`, `backend/src/config/app-config.spec.ts`; E4 T6: V38 ×3: brak `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_BUCKET` → błąd z nazwą każdej zmiennej, `http://`, ścieżka w URL, krótki klucz i zła nazwa bucketu odrzucone, klucz nie trafia do komunikatu) |
| V39 | Swagger w produkcji | e2e: `NODE_ENV=production` → `/api/docs` 404 | P35 | - | ZROBIONE (`backend/test/http-baseline.e2e-spec.ts`, `backend/src/config/app-config.spec.ts`) |
| V40 | inwentarz tras | e2e: lista tras = `06-rest-api.md` | - | API9 | ZROBIONE (`backend/test/route-inventory.e2e-spec.ts` „D14 documents every API route…”: trasy Express ↔ `06-rest-api.md` w obie strony) |
| V41 | nagłówki | e2e/curl: CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`, brak `X-Powered-By` | - | T22 | ZROBIONE dla API (`http-baseline.e2e-spec.ts`); nagłówki Caddy i CSP frontendu sprawdzone curl i /browse w E0a, test automatyczny w E8 |
| V42 | WebSocket | e2e: zły Origin → odrzucony handshake; `join` z nie-UUID → błąd; > 10 pokoi → odmowa | - | T30 | ZROBIONE (`backend/test/realtime.e2e-spec.ts` V42 ×7: obcy Origin odrzucony ze zdarzeniem, polling odrzucony, wiadomość > 1 KB zamyka połączenie, nie-UUID → `INVALID_ROOM`, `bid.placed` tylko do właściwego pokoju i bez danych licytującego, nic po odrzuconej ofercie, `auction.ended` i `auction.blocked`; na żywo przez Caddy 2026-12-25: to samo dla Origin i pollingu, ciało 2 KB na `/socket.io/` → 413) |
| V43 | sekrety w buildzie frontu | skan `.next/static` na wzorce kluczy | P38 | T23 | ZROBIONE (skan `.next/static` w kontenerze frontendu 2026-12-26: 59 plików, 0 trafień; ten sam wzorzec znajduje 6 z 6 sztucznych sekretów; szczegóły §3.9) |
| V44 | kontenery | `docker inspect`: użytkownik nie-root, `ReadonlyRootfs`, `CapDrop` | - | T34 | ZROBIONE ręcznie 2026-12-23: wszystkie usługi profilu domyślnego nie-root (`stripe` z profilu `stripe` od E6 jako użytkownik 65534 z limitem 128 MB, sprawdzony 2026-12-25 z kluczem testowym), `ReadonlyRootfs=true`, `CapDrop=[ALL]`, `no-new-privileges`, limit pamięci; automatycznie w E8 |
| V45 | zależności i sekrety | `pnpm audit`, OSV, Trivy bez nierozpatrzonych `high`/`critical`; gitleaks na commitach i na bieżących plikach | - | T18, T23 | ZROBIONE (CI 2026-12-26: [przebieg 51970636932](https://github.com/JudiJudi6/golabex/actions/runs/51970636932), 7 z 7 zadań na `a3bda1b`; OSV i Trivy uruchamiane ręcznie; lokalnie: produkcja 0 podatności; całość 4 `high` z listy wyjątków i 5 `moderate`; dodany `lodash` 4.17.20 z wyjątkiem na liście → krok `--prod` kończy się błędem; 858 podpisów rejestru poprawnych; OSV te same 9 identyfikatorów; gitleaks 140 commitów bez wycieku, a klucz dodany i usunięty w kopii repo → błąd; po poprawce E8 oba polecenia z `ci.yml` na kopiach repo: czyste drzewo → 0, klucz tylko w commicie scalającym → błąd `dir`, klucz za `gitleaks:allow` → błąd; Trivy na obrazach: `10` §4.3, z oceną każdego znaleziska) |

### 2.1. Wiersze z przeglądu /autoplan 2026-12-23

Każdy test bezpieczeństwa ma w nazwie identyfikator wiersza (np. `VE01 rejects bid that acquired lock after ends_at`),
więc `grep` nazw testów pokrywa wszystkie wiersze ze statusem `ZIELONY` (CEO-9). Plan testów: artefakt Eng
(`~/.gstack/projects/GolabEx/…-eng-review-test-plan-*.md`).

| ID | Zabezpieczenie | Test / sposób | Pułapka | Zagrożenie | Status |
|---|---|---|---|---|---|
| VE01 | czas oferty po blokadzie (D9, ENG-1) | e2e: transakcja A trzyma blokadę przez `ends_at`, oferta B rozpoczęta wcześniej → 409 `AUCTION_ENDED` | - | T08, T09 | ZROBIONE (`backend/test/bids.e2e-spec.ts` VE01 ×2: czekanie na blokadę przez `ends_at` → 409; oferta po czekaniu ma czas nie wcześniejszy niż zwolnienie blokady, z `now()` test pada) |
| VE02 | zamknięcie nie nadpisuje przedłużenia (D28, ENG-2) | e2e: oferta przedłużająca między wyborem kandydatów a zamknięciem → aukcja `ACTIVE`; unit: przebiegi harmonogramu się nie nakładają, błąd nie zatrzymuje następnych (D40) | - | T09 | ZROBIONE (`backend/test/auction-closing.e2e-spec.ts` VE02 ×2: oferta zatwierdzona po pierwotnym końcu zostawia aukcję `ACTIVE`; aukcja zajęta przez inną transakcję pominięta i zamknięta w następnym przebiegu; `backend/src/scheduler/scheduler.service.spec.ts` VE02 ×4) |
| VE03 | jednorazowe sekrety (ENG-3) | e2e: równoległe refresh, kod zapasowy, kod TOTP, token resetu i weryfikacji → dokładnie jeden sukces | P42 | T03, T06, T35 | ZROBIONE (`backend/test/auth.e2e-spec.ts` VE03 ×3: refresh, token weryfikacji, token resetu; `backend/test/mfa.e2e-spec.ts` VE03 ×3: równoległy `disable` z kodem zapasowym i z TOTP, równoległe `mfa/verify` z TOTP i z kodem zapasowym) |
| VE04 | blokada konta przetrwa 401 (ENG-4, ENG-25) | e2e: 5 równoległych złych haseł → `locked_until` w bazie; 4 złe + 16 min + 1 → brak blokady; MFA przy blokadzie → 401 | - | T01 | ZROBIONE (`backend/test/auth.e2e-spec.ts` VE04 ×3: 5 równoległych złych haseł → blokada; blokada z logowania nie unieważnia sesji; porażki starsze niż 15 min nie liczą się; `backend/test/mfa.e2e-spec.ts` VE04 ×2: step-up i `mfa/verify` przy blokadzie → 401) |
| VE05 | granice kwot Stripe (D8, ENG-5) | unit + e2e: 99 999 999 przyjęte, 100 000 000 → 400; cena 199 → 400, 200 → 201 | - | T16 | ZROBIONE (E4 T3: `backend/test/auctions.e2e-spec.ts` VE05 ×4: cena wywoławcza 199 → 400, 200 i 99 999 999 → 201, 100 000 000 → 400; E5 T3: `backend/test/bids.e2e-spec.ts` VE05: oferta 99 999 999 → 201 i `minNextBid: null`, 100 000 000 → 400; E6: kwota oferty trafia bez zmian do płatności i Stripe, `auction-closing.e2e-spec.ts` V25, `stripe.gateway.spec.ts` VE09) |
| VE06 | zapłata po terminie (D12, ENG-6) | e2e: `completed` dla `EXPIRED` → `PAID_AFTER_EXPIRY` HIGH, stan bez zmian; checkout 34 min przed terminem → 409 | - | T05, T16 | ZROBIONE (`stripe-webhook.e2e-spec.ts` VE06 ×2: płatność wygasła albo aukcja zablokowana → `PAID_AFTER_EXPIRY` HIGH, bez zmian i bez e-maila; `checkout.e2e-spec.ts` VE06 ×3: `PAID`, `EXPIRED` → 409 `PAYMENT_NOT_PENDING`, 34 min przed terminem → 409 `PAYMENT_WINDOW_CLOSING` z `dueAt`) |
| VE07 | PAID tylko po zapłacie (ENG-7) | e2e: `completed` z `payment_status = 'unpaid'` → bez zmiany, WARN | - | T05 | ZROBIONE (`stripe-webhook.e2e-spec.ts` VE07: `PAYMENT_NOT_PAID` WARN, płatność `PENDING`) |
| VE08 | wiele sesji jednej płatności (ENG-8) | e2e: `completed` starszej sesji → PAID; `expired` starej nie dotyka bieżącej; dwa równoległe checkouty → ten sam URL | - | T05 | ZROBIONE (`stripe-webhook.e2e-spec.ts` VE08 ×3, `checkout.e2e-spec.ts` VE08 ×3: pięć równoległych checkoutów → jedna próba i jeden adres; otwarta sesja zwracana także blisko terminu) |
| VE09 | idempotencja checkoutu (ENG-8, DX-10) | e2e: timeout mocka → 503; ponowienie z identycznym kluczem i parametrami | P75 | T29 | ZROBIONE (`checkout.e2e-spec.ts` VE09: 503, potem ta sama próba z identycznymi parametrami; nowa próba dopiero po zamknięciu poprzedniej sesji w Stripe, opłacona poprzednia → 409 `PAYMENT_PROCESSING`, brak odpowiedzi → 503, dwa żądania naraz → jedna nowa sesja, adres zapisany w trakcie checkoutu → 503 bez nowej sesji (D46); `backend/src/payments/stripe.gateway.spec.ts` VE09: klucz `checkout-<id próby>`, kwota w PLN, tylko karta, komunikat dostawcy nie wycieka) |
| VE10 | limit per użytkownik (ENG-9) | e2e: dwóch użytkowników za jednym IP ma osobne limity ofert | - | T27 | ZROBIONE (`backend/test/bids.e2e-spec.ts` VE10: 11. oferta użytkownika → 429 z `Retry-After`, drugi użytkownik z tego samego IP → 201; `photos.e2e-spec.ts` VE10: to samo dla uploadu) |
| VE11 | odzyskanie zajętego adresu (ENG-11) | e2e: konto PENDING z hasłem atakującego → reset przez właściciela → loguje hasło właściciela, atakującego nie | - | T06 | ZROBIONE (`backend/test/auth.e2e-spec.ts` VE11) |
| VE12 | step-up przy MFA (ENG-12) | e2e: setup bez hasła → 400, złe hasło → 401, przy włączonym → 409; nieudane `enable` nie zmienia sekretu | - | T33 | ZROBIONE (`backend/test/mfa.e2e-spec.ts` VE12 ×3) |
| VE13 | jedna reguła widoczności (ENG-19) | unit tabelaryczny `canViewAuction`; e2e: `GET /:id/bids` i WS `join` dla DRAFT/BLOCKED/CANCELLED → 404 / `NOT_FOUND` | P03 | T20 | ZROBIONE (E4 T2: `backend/src/auctions/can-view-auction.spec.ts` VE13 ×41: 8 statusów × 5 widzów i pełność listy statusów; E5 T3-T4: `backend/test/bids.e2e-spec.ts` VE13: `GET` i `POST /:id/bids` dla DRAFT/BLOCKED/CANCELLED → 404, sprzedawca widzi historię; `backend/test/realtime.e2e-spec.ts` VE13: WS `join` do DRAFT/BLOCKED/CANCELLED → `NOT_FOUND`) |
| VE14 | praca po commicie nie zabija procesu (ENG-22) | e2e: odrzucony mock maila po commicie → proces działa, `EMAIL_FAILED` | - | T29 | ZROBIONE jako unit (`backend/src/common/after-commit.spec.ts` VE14 ×2, `backend/src/mail/mail.service.spec.ts` VE14: ponowienie, `EMAIL_FAILED` bez tokenu; E5 T6: `backend/test/bids.e2e-spec.ts` VE14 ×2: `outbid` tylko do poprzedniego lidera, nic po odrzuconej ofercie, awaria poczty nie cofa oferty; E6: `backend/test/auction-closing.e2e-spec.ts` VE14 ×3) |
| VE15 | błędy blokad bez 500 (ENG-15) | e2e: wymuszony lock timeout → 503 + `Retry-After` | - | T27 | ZROBIONE (`backend/test/bids.e2e-spec.ts` VX20: 503 z `Retry-After`; `stripe-webhook.e2e-spec.ts` V27: zajęta płatność → 503 `SERVICE_BUSY`, dostawa do ponowienia) |
| VE16 | kolejność blokad (ENG-15) | e2e: równolegle blokada admina + webhook + wygaszanie → brak 500, stan spójny | - | T09 | ZROBIONE (`backend/test/payment-expiry.e2e-spec.ts` VE23 „ends in one consistent state…”: cztery rundy wygaszania, blokady i webhooka naraz → bez 500, zawsze `PAID`/`PAID` albo `EXPIRED`/`UNPAID` z jednym `PAID_AFTER_EXPIRY`) |
| VE17 | tylko JSON (D4, ENG-34) | e2e: `text/plain` → 415; `application/json; charset=utf-8` przyjęty; webhook z `charset` przyjęty | - | T14 | ZROBIONE (`backend/test/http-baseline.e2e-spec.ts`, `backend/src/config/app-config.spec.ts`) |
| VE18 | dziennik bez szumu (ENG-13) | e2e: wygasły token → brak `ACCESS_DENIED`; 403 → jest; 100 złych Origin z IP w minutę → 1 wiersz z licznikiem | - | T17, T27 | ZROBIONE (`backend/test/security-events.e2e-spec.ts` VE18 ×2: pierwszy zły Origin od razu, podsumowanie po oknie, brak podsumowania dla jednego zdarzenia; `backend/test/auth.e2e-spec.ts` V07: wygasły token bez `ACCESS_DENIED`; 403 zalogowanego użytkownika: `backend/test/roles.e2e-spec.ts` VE50) |
| VE19 | limity maili (ENG-14) | unit: druga blokada w godzinie bez maila, `EMAIL_SUPPRESSED` | - | T31 | ZROBIONE (`backend/src/mail/mail.service.spec.ts` VE19 ×2: drugi mail o blokadzie w godzinie wstrzymany, dzienny budżet) |
| VE20 | poziom reuse (ENG-37) | e2e: reuse bez użycia następcy → 401 + WARN; po użyciu następcy → HIGH | - | T03 | ZROBIONE (`backend/test/auth.e2e-spec.ts` VE20) |
| VE21 | pełny cykl aukcji | e2e + /qa: rejestracja → Mailpit → login → MFA → oferta → przebicie → zamknięcie → checkout 4242 → webhook → PAID | - | - | ZROBIONE częściami, nie w jednym przebiegu (/qa 2026-12-23 część auth: rejestracja → Mailpit → weryfikacja → logowanie → wylogowanie → reset → logowanie nowym hasłem, 375 i 1280 px; raport `.gstack/qa-reports/run-20261223T171916Z/`; /qa 2026-12-24 część MFA: admin bez MFA → konfiguracja, setup z QR, enable, kody zapasowe, logowanie kodem TOTP i kodem zapasowym, step-up i wyłączenie, 375 i 1280 px, raport `.gstack/qa-reports/run-20261224T123701Z/`; E5 i E6: oferta, przebicie, zamknięcie, webhook → `PAID` osobno w /qa, §3.6 i §3.7; płatność kartą testową 4242 na stronie Stripe 2026-12-25, §3.7) |
| VE22 | współbieżność przy granicy czasu | e2e: 20 równoległych ofert z wymuszonym czekaniem na blokadę → tylko 201/409, cena = najwyższa przyjęta | - | T09 | ZROBIONE (`backend/test/bids.e2e-spec.ts` VE22: 20 ofert czeka na blokadę tuż przed końcem aukcji) |
| VE23 | wygaszanie z otwartą sesją (CEO-12, ENG-6) | e2e: wygaszenie i blokada wołają `sessions.expire`; sesja `complete` zostawia `PENDING` | - | T05 | ZROBIONE (`payment-expiry.e2e-spec.ts` VE23 ×7: przeterminowana wygaszana po zamknięciu sesji w Stripe, przed terminem nietknięta, sesja `complete` albo Stripe niedostępny → `PENDING`, sesja otwarta w trakcie wywołania → czeka na następny przebieg; `stripe.gateway.spec.ts`, `scheduler.service.spec.ts` VE23) |
| VE24 | upload wszystko albo nic (ENG-17, DX-10) | e2e: błąd pliku 3 z 5 → 0 obiektów i 0 wierszy; 27 MB → 413; 6000×6000 → 415; 200 KB JSON → 413 | P29 | T15, T28 | ZROBIONE (`backend/test/photos.e2e-spec.ts` VE24 ×6: plik 3 z 5 → 415 `photos[2]`, 0 wywołań storage i 0 wierszy; awaria storage przy 2. pliku → 503 i usunięcie wysłanych; dwa równoległe uploady po 3 przy 2 zdjęciach → 201 + 409, suma 5, obiekty przegranego usunięte; szóste zdjęcie → 409 bez uploadu; 21. żądanie użytkownika → 429 z innego IP, inny użytkownik bez limitu; odpowiedź bez kluczy; `upload-slot.interceptor.spec.ts` VE24 ×3: trzecie równoległe → `SERVICE_BUSY`, jedno miejsce na użytkownika, żądanie bez użytkownika → odmowa; /cso E4: e2e drugi równoległy upload tego samego hodowcy → 503, inny hodowca obsłużony (P67); 27 MB → 413 z Caddy ręcznie w `/qa` 2026-12-25, żądanie nie dotarło do backendu) |
| VE25 | step-up nie jest wyrocznią hasła (D6 p.9, M1) | e2e: 5 złych `currentPassword` przez `mfa/setup` → `locked_until` w bazie, wszystkie sesje unieważnione; zły kod w `enable`/`disable` liczony tak samo; 6. żądanie w minucie z jednego IP → 429 | P52 | T01, T33 | ZROBIONE (`backend/test/mfa.e2e-spec.ts` VE25 ×4: blokada przez `setup` z unieważnieniem wszystkich sesji, złe kody w `enable` i `disable`, 429) |
| VE26 | licznik prób przy MFA (D6 p.10, M2) | e2e: hasło, 4 złe kody, ponowne hasło, 1 zły kod → blokada; udane `mfa/verify` zeruje licznik | P53 | T01, T35 | ZROBIONE (`backend/test/mfa.e2e-spec.ts` VE26 ×2) |
| VE27 | `create-admin` i `--reset-mfa` (D6 p.11, M3) | e2e funkcji serwisu: istniejący e-mail → błąd bez zmiany roli; hasło spoza polityki → błąd; reset czyści sekrety i kody, unieważnia sesje, zapisuje `MFA_DISABLED` z `actor = cli`; reset przy wyłączonym MFA → błąd bez zmian, zdarzenia i e-maila | - | T32 | ZROBIONE (`backend/test/admin-cli.e2e-spec.ts` VE27 ×6; binarka `dist/cli/create-admin.js` sprawdzona ręcznie 2026-12-24: kody wyjścia 0/1/2, hasło z potoku) |
| VE28 | kody zapasowe (D6 p.4) | e2e: kod z małymi literami i bez myślników działa; ten sam kod drugi raz → 401; kod innego użytkownika → 401; `enable` po `disable` unieważnia stare kody | P55 | T35 | ZROBIONE (`backend/test/mfa.e2e-spec.ts` VE28 ×3: kod bez myślników, kod innego użytkownika, stare kody po ponownym `enable`, drugi użyty kod przy logowaniu → 401, mail z liczbą pozostałych kodów; `backend/src/auth/mfa.crypto.spec.ts` VE28 ×3: format i unikalność, normalizacja, klucz HMAC pochodny) |
| VE29 | konfiguracja MFA: kody błędów i sesje (A2, A4, A5 z /plan-eng-review E2) | e2e: `enable` bez `setup` → 409 `MFA_SETUP_REQUIRED`; `enable` zapisuje krok kodu, unieważnia inne sesje, wysyła e-mail, a jego kod nie przejdzie drugi raz; `disable` przy wyłączonym MFA → 409 `MFA_NOT_ENABLED`, admin → 403 `FORBIDDEN`; `disable` czyści sekrety, krok i kody, zostawia tylko bieżącą sesję | P58 | T33, T35 | ZROBIONE (`backend/test/mfa.e2e-spec.ts` VE29 ×5; przed przeglądem E2 te testy nosiły nazwy A2, A4, A5) |
| VE30 | atomowa blokada konta (D33, /cso E2: CSO-E2-01, CSO-E2-02) | e2e: 20 równoległych złych haseł do `/auth/login`, 20 haseł step-up do `mfa/setup` i 20 kodów do `mfa/verify` z różnych IP → dokładnie 5 porażek, reszta odrzucona bez oceny, jedna blokada; blokada z `mfa/verify` nie wylogowuje właściciela; reset hasła konta z MFA nie zdejmuje blokady (logowanie nowym hasłem → 401); pusty albo zły format kodu → 400 bez liczenia | P59 | T01, T35 | ZROBIONE (`backend/test/auth.e2e-spec.ts` VE30 ×1; `backend/test/mfa.e2e-spec.ts` VE30 ×5) |
| VE31 | reguła MFA admina z wyjątkami (D6 p.8, D34) | e2e: kupujący na trasie admina → 403 `FORBIDDEN`, nie `MFA_REQUIRED`; admin bez MFA: trasa admina i `PATCH /account/profile` → 403 `MFA_REQUIRED`, `/auth/me`, `logout`, `mfa/setup`, `mfa/enable` działają; po `enable` trasa admina → 200 w tej samej sesji; każde 403 → `ACCESS_DENIED` | P60 | T32, T33 | ZROBIONE (`backend/test/roles.e2e-spec.ts` VE31 ×5 na kontrolerze testowym `@Roles('ADMIN')`/`ALL_ROLES`/bez `@Roles`, `mfa/disable`, `/auth/me`, `logout`, `enable` podnosi tę samą sesję; `PATCH /account/profile` i `/admin/users` → 403 `MFA_REQUIRED`, kupujący na `/admin/users` → `FORBIDDEN`) |
| VE32 | blokada i odblokowanie użytkownika (D29, D34) | e2e: blokada unieważnia sesje celu (następne żądanie 401), `ADMIN_ACTION`, e-mail; drugie „block” 200 bez zdarzenia; admin i sam admin jako cel → 403; zły UUID → 400, nieznany → 404; odblokowanie konta bez potwierdzonego e-maila → `PENDING_VERIFICATION` | P61 | T32 | ZROBIONE (`backend/test/admin-users.e2e-spec.ts` VE32 ×6: blokada wylogowuje cel i wysyła jeden e-mail bez powodu, powtórka 200 bez zdarzenia; admin i sam admin → 403; zły UUID → 400, nieznany → 404; `reason` 4/501 → 400; odblokowanie → `ACTIVE` albo `PENDING_VERIFICATION`, powtórka bez zdarzenia; `roles.e2e-spec.ts` VE31 dla `/admin/users`; E4 T8, R9: `backend/test/auction-lists.e2e-spec.ts` VE32 ×2: blokada konta w tej samej transakcji przełącza jego `ACTIVE` na `BLOCKED` z `Seller account blocked` i rewizją admina, `DRAFT`, `CANCELLED` i cudze bez zmian, `blockedAuctions` w `ADMIN_ACTION`, powód konta nie trafia do aukcji ani rewizji; odblokowanie konta nie odblokowuje aukcji, druga blokada bez drugiej rewizji; mutacja „bez `blockSellerAuctions`” wykryta; /review E4: publikacja szkicu w trakcie blokady konta → 401, szkic bez zmian (D31 p.7, P65)); E5 T3: `backend/test/bids.e2e-spec.ts` VE32: konto zablokowane w trakcie oferty → 401 i brak wiersza, bez `FOR SHARE` test pada |
| VE33 | decyzja o wniosku hodowcy (D27) | e2e: równoległe `approve` i `reject` → dokładnie jedno 200, drugie 409 `APPLICATION_NOT_PENDING`; rola `BREEDER` od następnego żądania bez ponownego logowania; drugi otwarty wniosek → 409 `APPLICATION_OPEN` | - | T32 | ZROBIONE (`backend/test/breeder-applications.e2e-spec.ts` VE33 ×11: jeden otwarty wniosek i 409, `null` bez wniosku, 403 dla hodowcy i admina, limit 429, zatwierdzenie → `BREEDER` w tej samej sesji + `ADMIN_ACTION` + e-mail, równoległe `approve`/`reject` → [200, 409], odrzucenie z powodem i nowy wniosek, `reason` 4/501 → 400, zły UUID → 400, nieznany → 404, lista ze stronicowaniem; V04 ×4 dla pól wniosku) |
| VE34 | zmiana hasła (D5, D6 p.9) | e2e: złe `currentPassword` → 401 liczone do blokady, piąte blokuje i unieważnia wszystkie sesje; poprawna zmiana unieważnia inne sesje, bieżąca działa, stare hasło nie loguje; słabe nowe hasło → 400 | - | T01, T03 | ZROBIONE (`backend/test/account.e2e-spec.ts` VE34 ×4: zmiana z zachowaniem bieżącej sesji i e-mailem, pięć złych haseł → blokada i wylogowanie wszystkich sesji, słabe hasło → 400, limit 5/min/IP → 429) |
| VE35 | płatność wygasa w trakcie checkoutu (D12, E6 R3) | e2e: wygaszenie w czasie wywołania Stripe → świeża sesja wygaszona, 409 `PAYMENT_NOT_PENDING`, adres nie wraca | - | T05 | ZROBIONE (`checkout.e2e-spec.ts` VE35) |
| VE36 | druga zapłata (E6 R2) | e2e: `completed` innej sesji dla `PAID` → `PAYMENT_MISMATCH` HIGH `already_paid`, stan bez zmian | - | T05 | ZROBIONE (`stripe-webhook.e2e-spec.ts` VE36) |
| VE37 | blokada kupującego nie zależy od Stripe (D29 p.2, E6 R4) | e2e: Stripe nie odpowiada → konto i tak `BLOCKED`, płatność `PENDING`; następny przebieg → `EXPIRED`, aukcja `UNPAID` | - | T05 | ZROBIONE (`payment-expiry.e2e-spec.ts` VE37 ×3: blokada wygasza płatności od razu; Stripe nie działa → konto i tak zablokowane, płatność w następnym przebiegu; błąd jednej płatności nie zatrzymuje pozostałych) |
| VE38 | blokada pojedynczej aukcji (D42) | e2e: aukcja znika z katalogu i ze strony, oferty odrzucone, powód widzi tylko właściciel i admin; powtórka bez drugiego zdarzenia; `DRAFT` i `CANCELLED` → 409 `AUCTION_NOT_BLOCKABLE`; powód spoza 5-500 znaków → 400 | - | T10, T19 | ZROBIONE (`backend/test/auction-moderation.e2e-spec.ts` VE38: także `PAID`, `UNPAID` i `ENDED_NO_BIDS`, broadcast, e-mail do sprzedawcy, nieznana aukcja → 404, zły UUID → 400) |
| VE39 | warunki odblokowania (D42 p.2) | e2e: przed końcem wraca do `ACTIVE` z tym samym `ends_at`; po końcu → 409 `UNBLOCK_AFTER_END`; sprzedawca zablokowany → 409 `SELLER_NOT_ACTIVE`; inny status bez zmian | - | T10 | ZROBIONE (`auction-moderation.e2e-spec.ts` VE39) |
| VE40 | blokada aukcji z otwartą płatnością (D42 p.3-p.5) | e2e: sesja Stripe zamknięta, płatność `EXPIRED`; Stripe nie działa → aukcja i tak zablokowana, płatność w następnym przebiegu; zapłata tuż przed → `PAID_AFTER_EXPIRY`, płatność zamknięta; blokada i webhook naraz → spójny stan | P72 | T05 | ZROBIONE (`auction-moderation.e2e-spec.ts` VE40 ×6: także opłacona aukcja zachowuje płatność, a blokada konta sprzedawcy anuluje nieopłaconą sprzedaż bez ujawnienia powodu) |
| VE41 | zgłoszenie aukcji (D42 p.9) | e2e: jedno otwarte na osobę i aukcję, także przy dwóch żądaniach naraz; własna aukcja → 409; niewidoczna → 404; złe ciało → 400; 11. zgłoszenie w ciągu doby → 429 | - | T10, T38 | ZROBIONE (`backend/test/reports.e2e-spec.ts` VE41) |
| VE42 | decyzja o zgłoszeniu (D42 p.6-p.8) | e2e: z dwóch decyzji naraz wygrywa jedna, druga → 409 `REPORT_NOT_OPEN`; blokada zamyka wszystkie otwarte zgłoszenia; sprzedawca nie dowiaduje się, kto zgłosił; zgłoszenie i blokada naraz nie zostawiają otwartego zgłoszenia | - | T19 | ZROBIONE (`reports.e2e-spec.ts` VE42) |
| VE43 | alerty e-mail `HIGH` (D41) | unit/e2e: jeden e-mail na typ na 10 min z liczbą zdarzeń; zdarzenie z wycofanej transakcji nie wysyła nic; treść bez IP i danych użytkownika; błąd wysyłki albo e-mail nieprzyjęty przez dostawcę → ponowienie (D48); nieudana wysyłka nie zużywa limitu godzinowego ani puli; wyczerpany budżet poczty nie wstrzymuje alertu | P71 | T17 | ZROBIONE (`security-alerts.service.spec.ts`, `scheduler.service.spec.ts`, `mail.service.spec.ts`, `backend/test/security-log.e2e-spec.ts` VE43) |
| VE44 | oferta i blokada naraz (D9, D42 p.8) | e2e: wykonują się po kolei; po blokadzie nie ma nowej oferty, cena i liczba ofert spójne | P13 | T08 | ZROBIONE (`auction-moderation.e2e-spec.ts` VE44) |
| VE45 | link z e-maila odporny na obcego (D47 p.2) | e2e: kolejne prośby o reset nie psują dostarczonego linku; użycie jednego linku unieważnia pozostałe, dla resetu i weryfikacji; dwa linki użyte naraz → jeden 204, drugi 400, bez zakleszczenia; unit: czwarty reset odrzucony tylko dopóki działają trzy dostarczone linki (D47 p.5-6) | P74 | T06 | ZROBIONE (`backend/test/auth.e2e-spec.ts` VE45 ×4; `backend/src/mail/mail.service.spec.ts` VE45) |
| VE46 | konto zmienione w trakcie sprawdzania hasła (D47 p.3) | e2e: reset hasła, blokada konta i włączenie MFA w czasie liczenia Argon2id → brak sesji; zmiana hasła w czasie przeliczania hasha nie jest nadpisywana | P76 | T01 | ZROBIONE (`backend/test/auth.e2e-spec.ts` VE46 ×4) |
| VE47 | rezerwa w budżecie e-maili (D48) | unit: trzy rozłączne pule; po wyczerpaniu puli masowej rejestracjami i ostrzeżeniami o blokadzie resety i powiadomienia idą dalej; unit: budżet poniżej 4 zatrzymuje start; e2e: reset konta niepotwierdzonego liczy się do puli rejestracji | P78 | - | ZROBIONE (`backend/src/mail/mail.service.spec.ts` VE47; `backend/src/config/app-config.spec.ts` VE47; `backend/test/auth.e2e-spec.ts` VE47) |
| VE48 | jeden obraz naraz (D25, D49 p.1) | unit: dwa równoległe `toWebp` nie przetwarzają obrazów jednocześnie | P36 | T28 | ZROBIONE (`backend/src/auctions/image.spec.ts` VE48) |
| VE49 | klucz limitu dla IPv6 (D49 p.2) | unit: adresy z jednego /64 mają wspólny klucz, sąsiednie sieci osobne, IPv4 bez zmian; e2e: dwa adresy z jednego /64 mają wspólny 429 na logowaniu | P77 | T27 | ZROBIONE (`backend/src/common/http/client-key.spec.ts` VE49; `backend/test/auth.e2e-spec.ts` VE49) |
| VE50 | dziennik nie rośnie na życzenie użytkownika (D49 p.3) | e2e: wiele odmów 403 tego samego użytkownika w minucie → jeden wiersz i podsumowanie; różne trasy → osobny wiersz dla każdej | - | T27 | ZROBIONE (`backend/test/roles.e2e-spec.ts` VE50 ×2) |
| VE51 | `https` w produkcji (D49 p.4) | unit: `APP_ORIGIN` z `http`, z portem, z listą domen, `*`, adresem IP, nazwą bez kropki albo kropką na końcu przy `NODE_ENV=production` zatrzymuje start | - | T23 | ZROBIONE (`backend/src/config/app-config.spec.ts` VE51) |
| VE52 | miejsce uploadu po zerwanym połączeniu (D11, P67) | e2e: klient zrywa połączenie w środku ciała → miejsce wolne, następny upload 201 | P67 | T28 | ZROBIONE (`backend/test/photos.e2e-spec.ts` VE52) |
| VX01 | konfiguracja fail closed (D19, D22, DX-2, ENG-36) | unit: `mailpit` + `production` → błąd; brak `NODE_ENV` → błąd; `sk_live_` odrzucony; dwa braki w jednym przebiegu; wartość nie pojawia się w wyjściu | - | T23 | ZROBIONE (E0a: `mailpit`+`production`, brak `NODE_ENV`, wiele błędów naraz, brak wartości w wyjściu zrobione w `app-config.spec.ts`; E6: brak klucza Stripe i sekretu webhooka → brak startu, `sk_live_` i `rk_live_` odrzucone bez wypisania wartości, sekret webhooka musi zaczynać się od `whsec_`) |
| VX02 | init-env (D32, DX-1) | unit: drugie uruchomienie nie zmienia pliku; istniejąca wartość zachowana; wyjście bez wygenerowanych wartości; wartości przechodzą walidację; `.env` z prawami `0600` | - | T23 | ZROBIONE (`scripts/init-env.test.mjs`, `node --test`; test praw pliku pomijany na Windowsie, przechodzi w kontenerze Linux 2026-12-23) |
| VX03 | seed-dev (D13, D32) | unit/e2e: odmowa przy `production` i bez `NODE_ENV`; bez admina błąd; słabe `SEED_DEMO_PASSWORD` błąd; idempotencja | - | T32 | ZROBIONE (E3: `backend/src/cli/dev-seed.service.spec.ts` VX03 ×4 grupy: `NODE_ENV` poza `development`/`test`, słabe hasło, brak admina; `backend/test/seed-dev.e2e-spec.ts` VX03: konta raz, hodowca przez wniosek `APPROVED`, drugie uruchomienie bez `SEED_EXECUTED`; E4 T9: VX03 e2e: siedem aukcji raz, każdy status, `ends_at` > `created_at`, aktywne w przyszłości, zakończone w przeszłości, historia zmian, gość widzi tylko `ACTIVE` i `ENDED_NO_BIDS`, szkic poza katalogiem; unit VX03 ×3: odmowa aukcji bez hodowcy demo, z kontem demo nie-hodowcą, bez admina; E6: VX03 e2e: po jednej sprzedaży w każdym stanie płatności, raz, także na starszych danych demo) |
| VX04 | create-admin (D13, DX-7) | e2e procesu CLI: hasło z pierwszej linii stdin tworzy admina i nie pojawia się w wyjściu; nieznana flaga albo brak `--email` → exit 2; istniejący e-mail → exit 1, rola bez zmian; puste wejście → exit 1 | - | T32 | ZROBIONE (`backend/test/create-admin-process.e2e-spec.ts` VX04 ×6: zbudowany program uruchamiany jako osobny proces; ukryte wpisywanie w TTY sprawdzone ręcznie 2026-12-24). Test powstał po tym, jak komenda od E5 nie startowała, a VE27 (sam serwis) tego nie wykrył: §3.9 |
| VX05 | frontend bez logiki serwerowej (D2, CEO-3, ENG-40, DES-12) | CI: błąd przy `route.ts`, `pages/api`, `next/headers`, `'use server'`, `instrumentation.*`, generowanych trasach metadanych, `cookies` w `proxy.ts`, `next/image` (test celowo złym plikiem) | - | T23 | ZROBIONE (`scripts/check-frontend.test.mjs` VX05 ×26, `scripts/eslint-rules.test.mjs` VX05 ×3; kontrola jest częścią `pnpm lint`, także w CI: [przebieg 51970636932](https://github.com/JudiJudi6/golabex/actions/runs/51970636932)) |
| VX06 | CSP bez wyjątków (D18, ENG-21) | CI: reguły lint propsa `style` i surowego HTML; /qa: brak naruszeń CSP w konsoli na każdej trasie buildu produkcyjnego | P31 | T13 | ZROBIONE (`frontend/lib/csp.test.ts` VX06: `proxy.ts` obejmuje każdą stronę, także `/favicon.icox`; E0b: `scripts/eslint-rules.test.mjs` VX06 ×11: `style`, `dangerouslySetInnerHTML` (atrybut, spread, pole obiektu), przypisanie do `innerHTML`/`outerHTML`, `insertAdjacentHTML` i `/* eslint-disable */` nie przechodzą; /qa bez naruszeń CSP na `/` i 404; E1 /qa 2026-12-23: brak naruszeń CSP na `/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`; E8 /qa 2026-12-26 na odchudzonych obrazach (kod `1ca4b92`): wszystkie trasy z `frontend/app` jako gość, hodowca i admin oraz 404, zero naruszeń CSP w konsoli; próba kontrolna: wstawiony ręcznie atrybut `style` daje błąd CSP w tej samej konsoli) |
| VX07 | szkic niewidoczny (D31) | e2e: obcy → 404 na `GET` i `POST /bids` dla DRAFT; szkic nie w katalogu; `publish` obcego → 404, z ACTIVE → 409 | P03 | T20 | ZROBIONE (oferta na szkic → 404: `backend/test/bids.e2e-spec.ts` VE13; E4 T3: `backend/test/auctions.e2e-spec.ts` VX07 ×14: szkic bez `ends_at` z rewizją, `publish` obcego → 404 bez zmiany, nieznany → 404, nie-UUID → 400, z `ACTIVE` → 409 `AUCTION_NOT_DRAFT`, czas trwania liczony od publikacji (szkic sprzed 3 dni), granice `durationHours` i `hatchYear`, obrączka: format, cudza i w szkicu → 409, dwa równoległe wystawienia → jedno 201, ponowne wystawienie po `CANCELLED` i `PIGEON_DATA_MISMATCH`; T4: VX07 ×6: edycja szkicu z rewizją tylko zmienionych pól, edycja `ACTIVE` bez ofert, oferta → 409 `AUCTION_HAS_BIDS`, po `ends_at` → 409 `AUCTION_ENDED`, anulowanie szkicu i `ACTIVE`, drugie anulowanie i edycja po nim → 409 `AUCTION_NOT_ACTIVE`; T7 (`photos.e2e-spec.ts` VX07 ×2): zdjęcia po ofercie → 409 przy dodaniu i usunięciu, `photoId` nie-UUID → 400; T8 (`auction-lists.e2e-spec.ts` VX07 ×3): `/admin/auctions` pokazuje `DRAFT` z obrączką i sprzedawcą bez e-maila, okładka podpisywana tylko dla aukcji widocznych dla admina (`DRAFT` → `null`, mutacja wykryta), historia zmian od najnowszych z aktorem, nieznana aukcja → 404, nie-UUID → 400, admin bez MFA → 403 `MFA_REQUIRED`; T5: VX07 ×6: katalog domyślnie bez szkicu, `BLOCKED`, `CANCELLED` i `ACTIVE` po `ends_at`, `status=ENDED` z `ACTIVE` po `ends_at`, filtry i sortowanie, szkic w `GET /:id` tylko dla właściciela, nieznany → 404, nie-UUID → 400; /review E4 ×2: `title` albo `description` równe `null` → 400 (P66); E5: `POST /bids` na `DRAFT` → 404 w `bids.e2e-spec.ts` VE13) |
| VX08 | dane tylko dla właściwego widza (DES-6, DES-7, DES-14) | e2e: `myAlias` i `myPayment` nie wracają gościowi, innemu użytkownikowi ani sprzedawcy; stan płatności w `status` tylko dla sprzedawcy, zwycięzcy i admina po MFA, inni widzą `ENDED` (D39) | P68 | T21 | ZROBIONE (`backend/test/auctions.e2e-spec.ts` VX08: `myAlias` i `myPayment` nie wracają obcym; każdy z trzech stanów płatności wobec gościa, obcego, sprzedawcy, zwycięzcy i admina; `bids.e2e-spec.ts` VX08: przebity licytujący widzi `ENDED`; `can-view-auction.spec.ts` VX08; przed poprawką testy padały; E6: `won-auctions.e2e-spec.ts` VX08 ×2: `myPayment` tylko dla zwycięzcy, sprzedawca widzi stan bez kupującego i numeru płatności) |
| VX09 | rejestr kodów błędów (D19, DX-9) | unit: `ErrorCode` ↔ `06` §1.1 ↔ `codeToMessage`; e2e: 409 ma `details.minNextBid`, 429 ma `Retry-After` | - | T22 | ZROBIONE dla rejestru (`error-codes.spec.ts` `ErrorCode` ↔ `06`; `frontend/lib/error-messages.test.ts` `codeToMessage` ↔ `06`; 429 z `Retry-After` w e2e); `details.minNextBid` w `bids.e2e-spec.ts` V22 |
| VX10 | limity WebSocket (D10, ENG-24, DX-10) | unit/e2e: 21. połączenie z IP odrzucone; 11. pokój → `ROOM_LIMIT`; 101. `join` w minucie z jednego IP → `ROOM_LIMIT`, także po ponownym połączeniu | P69 | T30 | ZROBIONE (`backend/test/realtime.e2e-spec.ts` VX10 ×3: 21. połączenie, 11 równoległych `join` → dokładnie 10 pokoi, limit `join` per IP przeżywa ponowne połączenie (przed poprawką test padał); `backend/src/realtime/client-ip.spec.ts` ×5; na żywo przez Caddy: 21 połączeń z podrobionym `X-Forwarded-For` → przyjęte 20) |
| VX11 | role bazy (D16, ENG-27) | e2e: `golabex_app` nie wykona `UPDATE bids`, `DELETE FROM auction_revisions`, `UPDATE security_events`, odczytu `_prisma_migrations` | - | T17, T19 | ZROBIONE (`backend/test/database-roles.e2e-spec.ts`) |
| VX12 | sieci Dockera (D25, ENG-33, ENG-39) | ręcznie: z kontenera mailpit `postgres:5432` i `frontend:3000` nieosiągalne; z frontendu brak wyjścia do internetu i do `backend:4000`; bez override port 5432 zamknięty; restart zachowuje dane | - | T34 | ZROBIONE ręcznie 2026-12-23: z mailpit `postgres` i `frontend` nieosiągalne, `backend:4000` tylko API; z frontendu brak `backend` i internetu; bez override brak portu 5432; restart zachowuje dane |
| VX13 | token z linku e-mail (D22, D30, /qa 2026-12-23) | unit: `parseHashToken` przyjmuje tylko 43 znaki base64url; ucięty, za długi, ze złym znakiem → `null` (strona pokazuje „Link not valid” zamiast cichego 400) | - | T06 | ZROBIONE (`frontend/lib/url-token.test.ts`) |
| VX14 | wylogowanie po wygaśnięciu access tokenu (D3, /review 2026-12-23) | unit: `POST /auth/logout` z odpowiedzią 401 → klient robi refresh i powtarza logout; e2e ręcznie (curl): logout bez access 401, refresh 204, logout 204, refresh po wylogowaniu 401; unit: refresh zatrzymany przez 429 albo 503 → błąd, nie „wylogowano”; nieudane sprawdzenie sesji nie robi z użytkownika gościa, a inne konto za tymi samymi ciasteczkami przeładowuje stronę | - | T06 | ZROBIONE (`frontend/lib/api-client.test.ts`, `frontend/lib/session-state.test.ts`; powtórka curl 2026-12-23) |
| VX15 | routing MFA i ponowienia klienta (D6, D30, E2 T8) | unit: `afterLoginPath` przy `mfaRequired` → `/login/mfa?next=…`; admin bez MFA → `/account/security?setup=required` z każdej trasy poza nią; 401 `INVALID_CREDENTIALS` ze step-upu i z `/auth/mfa/verify` nie wywołuje refreshu ani ponowienia (jedna próba = jeden licznik blokady); `/qa` 2026-12-24 na 375 i 1280 px | P57 | T8 | ZROBIONE (`frontend/lib/auth-routing.test.ts`, `frontend/lib/api-client.test.ts`; raport `/qa` 2026-12-24) |
| VX16 | `@Roles` na każdej trasie (D14, D34) | e2e metadanych: każda trasa spoza `@Public()` ma `@Roles`; zbiór ról = kolumna „Upr.” w `06`; `@AllowWithoutMfa()` dokładnie na 4 trasach z D34 p.2 | P62 | T32 | ZROBIONE (`backend/test/route-inventory.e2e-spec.ts` VX16 ×2; mutacja „usuń `@Roles` z `MfaController`” wykryta) |
| VX17 | tekst wolny przycinany na serwerze (D35, /review E3) | e2e: nazwa wyświetlana z samych spacji (profil, rejestracja), powód blokady i odrzucenia z samych spacji/nowych linii albo krótszy niż 5 znaków po przycięciu, pola wniosku z samych spacji → 400; nazwa zapisana bez okalających spacji | P63 | T12 | ZROBIONE (`backend/test/account.e2e-spec.ts` VX17 ×4, `admin-users.e2e-spec.ts` VE32 VX17, `breeder-applications.e2e-spec.ts` V04 (VX17) ×2 i VE33 VX17; bez poprawki pada 10 z 11 nowych przypadków) |
| VX18 | opcjonalna sesja na odczytach aukcji (D36, /plan-eng-review E4) | e2e: gość dostaje widok publiczny; nieważne/wygasłe ciasteczko → 401, nie widok gościa; admin bez MFA nie widzi aukcji `BLOCKED`; właściciel widzi swój szkic | - | T20 | ZROBIONE (T1: `backend/src/common/auth/jwt-auth.guard.spec.ts` VX18 ×6: brak ciasteczka → gość, nieważne ciasteczko i sesja odwołana → 401, ważna sesja dołącza użytkownika z flagą MFA, `@Public()` bez zmian, trasa chroniona bez ciasteczka → 401; `frontend/lib/api-client.test.ts` VX18 ×2: jedno ponowienie jako gość po nieudanym odświeżeniu; T5: `backend/test/auctions.e2e-spec.ts` VX18 ×2: `BLOCKED` widzi właściciel i admin z MFA, nie gość, kupujący ani admin bez MFA; gość bez ciasteczka dostaje widok, nieważne ciasteczko na `GET /:id` i katalogu → 401) |
| VX19 | klient Storage i podpisy zdjęć (D37, R11, `uploads.md` §2) | unit: klucz tylko w nagłówkach, `x-upsert: false`, błąd/timeout zapisu → `STORAGE_UNAVAILABLE`, podpis ponownie użyty w ciągu minuty i odnowiony przed wygaśnięciem, cache ≤ 1000 wpisów, ścieżki spoza żądania ignorowane; e2e: awaria storage → odczyt 200 z `null`, niewidoczna aukcja nie jest podpisywana | - | T15, T21 | ZROBIONE (`backend/src/auctions/storage.service.spec.ts` VX19 ×7; `backend/test/auctions.e2e-spec.ts` VX19 ×3: podpis w katalogu i szczegółach jednym wywołaniem, awaria → 200 z `null`, szkic obcego → 404 bez wywołania storage) |
| VX20 | zajęta baza (D9, R7, D49 p.7) | e2e: blokada aukcji > 2 s → 503 `SERVICE_BUSY` z `Retry-After: 5`, nic nie zapisane, dla oferty i dla edycji aukcji; unit: klasyfikacja błędów blokady, zakleszczenia i puli, mapowanie w globalnym filtrze i zapis przyczyny w logu | - | T27 | ZROBIONE (`backend/test/bids.e2e-spec.ts`, `backend/test/auctions.e2e-spec.ts` VX20; `backend/src/common/errors/database-errors.spec.ts`, `all-exceptions.filter.spec.ts`) |
| VX21 | podejrzane oferty (D8, R8) | e2e: każda z trzech reguł zapisuje `SUSPICIOUS_BID` od właściwego progu, raz na regułę dla pary licytujący + aukcja; konto starsze niż 24 h i inny adres nie dają zdarzenia | - | T10 | ZROBIONE (`backend/test/bids.e2e-spec.ts` VX21 ×3) |
| VX22 | `seed-dev --ending-in` (D32) | unit: tylko 2-60 minut, inaczej błąd użycia; e2e: każde uruchomienie dodaje nową aukcję z właściwym końcem | - | - | ZROBIONE (`dev-seed.service.spec.ts` VX22 ×8, `backend/test/seed-dev.e2e-spec.ts` VX22) |
| VX23 | wyjątek od kontroli `Origin` (D12, E6 R6) | e2e: inwentarz tras: `@SkipOriginCheck` tylko na webhooku; żądanie bez `Origin` na innej trasie nadal 403 | - | T05 | ZROBIONE (`backend/test/route-inventory.e2e-spec.ts` VX23: wyjątek ma tylko webhook, każda inna trasa zmieniająca stan bez `Origin` → 403 `ORIGIN_REJECTED`) |
| VX24 | przekierowanie tylko do Stripe (P34, D12) | unit: frontend otwiera wyłącznie `https://checkout.stripe.com`; inny host, `http`, `javascript:` → komunikat, bez przejścia | P34 | T05 | ZROBIONE (`frontend/lib/payments.test.ts` VX24 ×12) |
| VX25 | strona powrotu niczego nie potwierdza sama (P18, DP5) | unit: „Payment received” tylko przy `PAID` z serwera; `?paid=` cudzej aukcji nic nie pokazuje | P18 | T05 | ZROBIONE (`frontend/lib/payments.test.ts` VX25 ×2) |
| VX26 | przegląd dziennika (D15 p.6) | e2e: filtry typu, poziomu, użytkownika i czasu, od najnowszych; odpowiedź bez e-maila i `User-Agent`; zły filtr → 400; frontend: lista typów równa liście z API | - | T17 | ZROBIONE (`backend/test/security-log.e2e-spec.ts` VX26, `frontend/lib/security-events.test.ts`) |
| VX27 | stos produkcyjny (D44) | ręcznie: `docker-compose.prod.yml` jako osobny projekt z CA Caddy: 308 na HTTPS, HSTS, CSP, TLS ≥ 1.2, `/api/docs` 404, porty tylko Caddy, brak mailpit, prefiksy i `Secure` ciasteczek, odmowa startu bez zmiennej, `seed-dev`; `11` §7 blok po bloku: kopia, ucięta kopia nie rusza żywej bazy, odtworzenie do nowej bazy bez starych sesji i z powtórzonymi blokadami kont i aukcji, aktualizacja, nieudana migracja, wycofanie, polecenia tylko z UUID, rotacja, retencja przy równoległych zapisach | P30, P31, P35, P80, P81 | T25, T34 | ZROBIONE ręcznie 2026-12-26 (wyniki i zakres niesprawdzony: `11` §10); §7 powtórzony po poprawkach przeglądu; przy okazji naprawiony `create-admin`, który nie startował poza testami (D44 p.13, VX04) |
| VX28 | obrazy bez menedżerów pakietów (D50) | CI i ręcznie: w obrazach `backend`, `migrate`, `frontend` nie ma `npm`, `npx`, `corepack`, `yarn`, `yarnpkg`, `pnpm`, `pnpx`, a proces nie jest rootem | P79 | T18, T34 | ZROBIONE 2026-12-26, w CI ([przebieg 51970636932](https://github.com/JudiJudi6/golabex/actions/runs/51970636932)) i ręcznie: to samo polecenie co w `ci.yml` przechodzi na nowych obrazach i kończy się błędem na trzech poprzednich; stos lokalny z nowymi obrazami: migracje wykonane, backend i frontend `healthy`, `create-admin` bez argumentów → kod 2, `sharp` i `argon2` działają; Trivy przed i po: `10` §4.3 |
| VX29 | `seed-dev`: aukcje ze zdjęciami (D32) | e2e: pięć aktywnych aukcji, każda z jednym zdjęciem WebP pod kluczem `<aukcja>/<uuid>.webp`, drugie uruchomienie nic nie dodaje; błąd Storage → `SeedError`, bez aukcji i bez pozostawionych obiektów | - | - | ZROBIONE (`backend/test/seed-dev.e2e-spec.ts` VX29 ×2) |

## 3. Wyniki pomiarów

(uzupełniane w trakcie: V14 czas logowania, V24 wynik testu współbieżności, wyniki skanerów)

### 3.1. /qa E1 (2026-12-23)

Przeglądarka bez głowy (gstack `$B`, Chromium 151), stos Docker na `http://localhost:8080`, Mailpit. Wszystkie
10 kart testowych przeszło (rejestracja, mail, weryfikacja, logowanie, nagłówek, wylogowanie, forgot/reset, stare
hasło odrzucone, nowe przyjęte, 375 i 1280 px bez przewijania w poziomie, brak naruszeń CSP). Dwa błędy UI
znalezione i poprawione w tym samym etapie:

| Błąd | Przyczyna | Poprawka | Test |
|---|---|---|---|
| e-mail wpisany przed hydratacją (autouzupełnianie menedżera haseł) nie trafia do żądania logowania | formularze kontrolowane: SSR renderuje pola, wartość wpisana przed hydratacją zostaje w DOM, ale nie w stanie Reacta | formularze niekontrolowane, wartości z `FormData` w chwili wysłania (`frontend/lib/use-submit.ts`) | powtórzenie scenariusza /qa po poprawce |
| zły token resetu → 400 bez komunikatu | błąd walidacji pola `token`, które nie ma pola w formularzu, więc nic się nie wyświetla | walidacja formatu tokenu w `parseHashToken` + błąd pola `token` traktowany jak nieważny link | VX13 |

### 3.2. /review E1 (2026-12-23)

Przegląd diffu E1 (`feat/e1-auth` względem `feat/e0a-skeleton`) z funkcjonalnym smoke testem API. Jeden błąd
krytyczny, odtworzony dwukrotnie i poprawiony:

| Błąd | Przyczyna | Poprawka | Test |
|---|---|---|---|
| „Log out” po 15 min bezczynności nie kończy sesji: sesja w bazie i ciasteczko refresh zostają, następne wejście loguje ponownie | `/auth/logout` był na liście ścieżek bez ponowienia w kliencie, a endpoint wymaga ważnego access tokenu; 401 połknięte w `logout()` | usunięcie `/auth/logout` z `NO_RETRY_PATHS` w `frontend/lib/api-client.ts`: klient odświeża i powtarza wylogowanie | VX14 |

### 3.3. /qa E3 (2026-12-24)

Przeglądarka bez głowy (gstack `$B`, Chromium 151), stos Docker na `http://localhost:8080`, Mailpit, konta
syntetyczne `qa-*@example.test` (admin z `create-admin`, kupujący z rejestracji i linku z Mailpit). Sprawdzone przy
375 i 1280 px: nawigacja wg roli (BUYER, BREEDER, ADMIN bez MFA, ADMIN z MFA), BUYER i BREEDER na `/admin/*` →
`/` bez treści admina (SSR pokazuje tylko „Loading…”), profil (błąd pola i zapis), zmiana hasła (złe hasło, sukces
z wyczyszczeniem pól), wniosek hodowcy (błędy pól, PENDING, REJECTED z przyczyną i „Apply again” z poprzednimi
wartościami, APPROVED, 409 `APPLICATION_OPEN` → stan oczekujący, ADMIN → „Breeder applications are for buyer
accounts.”), `/admin` → `/admin/users`, filtry w adresie i nieznane parametry ignorowane, stronicowanie (23 konta),
blokada (walidacja przyczyny w kliencie, sesje celu unieważnione: `/auth/me` i `/auth/refresh` → 401, logowanie →
401, e-mail bez przyczyny), odblokowanie, zakładki wniosków, zatwierdzenie i odrzucenie. Konsola bez naruszeń CSP i
błędów hydratacji. Ocena zdrowia 95 → 99. Raport: `.gstack/qa-reports/run-20261224T181736Z/`. Trzy błędy
poprawione w tym samym etapie:

| Błąd | Przyczyna | Poprawka | Test |
|---|---|---|---|
| `/admin/users` przy 375 px przewija się w poziomie (dokument 696 px) | tekst `sr-only` w komórce akcji ma `position: absolute`, a kontener `TableScroll` nie był pozycjonowany, więc tekst wychodził poza obcięcie regionu | `relative` na `TableScroll` (`frontend/components/ui.tsx`) | powtórzenie /qa: szerokość dokumentu 375 |
| po „Unblock” fokus spada na `body` (wbrew `ui.md` §9.1: fokus na nowy przycisk wiersza) | `disabled` na przycisku, który ma fokus | `aria-disabled` i blokada kliknięcia w trakcie żądania (`frontend/app/admin/users/page.tsx`) | powtórzenie /qa kliknięciem i klawiaturą |
| po „Reject” w dialogu, „Back” i „Apply again” fokus spada na `body` | kliknięty przycisk znika z DOM przy zamianie widoku | `autoFocus` na polu przyczyny, na „Reject” po „Back” i na „Farm name” tylko w ścieżce „Apply again” | powtórzenie /qa; zwykłe wejście na stronę bez autofokusu |

Odłożone (niski priorytet, dostępność i UX, nie zabezpieczenia; w `state.md` „Znane problemy”): po zatwierdzeniu
lub odrzuceniu fokus wraca na `body`, bo wyzwalacz znika z listy oczekujących (luka w `ui.md`); ręcznie wpisane
`?page=7` ląduje na stronie 1 zamiast ostatniej (scenariusz DR13 po mutacji działa); przyczyna odrzucenia w tabeli
ucięta do jednej linii, pełny tekst w `title` i w DOM.

### 3.4. /design-review E3 (2026-12-24)

Te same ekrany co w §3.3, przy 375 i 1280 px, wobec `docs/design/ui.md` §2 i §9.1 (przeglądarka bez głowy, konta
syntetyczne). Tryb aplikacji: tabele i formularze, bez mozaiki kart, Plex Sans i Plex Mono, tokeny z `@theme`, brak
wzorców „AI slop”. Sześć ustaleń średniej wagi, każde poprawione osobnym commitem i sprawdzone w przeglądarce
(pomiar w DOM i zrzut po przebudowie kontenera):

| Ustalenie | Przyczyna | Poprawka | Sprawdzenie |
|---|---|---|---|
| nagłówki sekcji konta 18 px, poza skalą 20/24/32 z `ui.md` §2 i inne niż h2 dialogów (20 px) | `text-lg` | `text-xl` w Profile, Security (2×), Breeder application | h2 = 20 px |
| nagłówek „Two-factor authentication” wisi między formularzami (16 px nad i pod) | jeden `gap-4` dla obu sekcji | `mt-4` nad nagłówkiem, gdy sekcja hasła jest widoczna | 32 px nad, 16 px pod |
| po „Apply again” znika przyczyna odrzucenia, użytkownik poprawia wniosek na ślepo | formularz zastępował cały stan `REJECTED` | `RejectionNotice` nad formularzem zamiast zdania wstępnego | przyczyna widoczna nad polami, fokus na „Farm name” |
| odznaka „Pending verification” łamie się na dwie linie w wąskiej kolumnie | brak `whitespace-nowrap` w `StatusBadge` | `whitespace-nowrap` | wysokość odznaki 26 px |
| tabele admina przy 375 px: e-maile cięte w środku słowa, „QA Loft North” po słowie w linii, numer rejestru i nagłówki łamane | `break-all` i obcięta przyczyna zaniżają minimalne szerokości, więc układ tabeli ściskał kolumny tekstowe | `whitespace-nowrap` w `TH`, minimalne szerokości kolumn User/Applicant, Farm, Registry no., Region | tabele 845 i 1082 px w `TableScroll`, dokument 375 px; na 1280 px tabela wniosków mieści się bez przewijania |
| „Block” i „Reject” miały czerwony tekst, a wyświetlały się w kolorze tekstu | klasa `text-danger` z wywołania przegrywała z `text-text` wariantu `secondary` (kolejność w CSS) | wariant `secondary-danger` w `Button` | kolor obliczony `rgb(197, 48, 48)` = `danger` |

Odłożone (kosmetyka): nazwa użytkownika w nagłówku w kolorze `muted` wygląda jak nieaktywny link; znak marki ma
28 px wysokości (cel dotyku); komórki tabeli wyrównane do góry, a przycisk akcji ma 44 px; e-mail w dialogu
przeglądu łamany w środku (`break-all`); komunikat dla ADMIN na zakładce wniosku bez nagłówka.

### 3.5. /design-review E4 (2026-12-25)

Katalog z filtrami, strona aukcji (szkic, zablokowana, anulowana ze zdjęciami), nowa aukcja, edycja, „My auctions” i lista
aukcji admina, przy 375 i 1280 px (szkic i anulowana obejrzane tylko przy 375), wobec `docs/design/ui.md` i `auctions.md` §12
(przeglądarka bez głowy, konta syntetyczne). Pięć ekranów hodowcy zmierzonych w DOM nie jest szerszych od okna. Dwa ustalenia, każde
poprawione osobnym commitem i sprawdzone po przebudowie kontenera:

| Ustalenie | Przyczyna | Poprawka | Sprawdzenie |
|---|---|---|---|
| dialog filtrów na telefonie bez widocznego zamknięcia | formularz miał tylko „Apply” i „Clear filters” | przycisk „Close” wyłącznie w dialogu | trzy przyciski po 44 px w jednej linii przy 375 px; po „Close” dialog zamknięty, fokus na „Filters” |
| zablokowana aukcja pokazuje „Ended” z datą w przyszłości | blokada nie zmienia `ends_at`, a ekran każdą nieaktywną aukcję podpisywał „Ended” | brak daty końca przy `BLOCKED` | blok ceny: „Blocked”, cena, „No bids”, komunikat o blokadzie |

Nie uruchomiono: automatycznego detektora wzorców i zewnętrznych recenzentów. Kolumna „Ends” w „My auctions” nadal
pokazuje planowany koniec zablokowanej aukcji.

### 3.6. /qa, /design-review, /review i /cso E5 (2026-12-25)

**/qa** licytacji w dwóch przeglądarkach bez głowy (kupujący i hodowca, konta syntetyczne), 375 i 1280 px: oferta, przebicie na
żywo, za niska kwota, przedłużenie, zakończenie, zerwane połączenie, `/account/bids`. Pięć ustaleń poprawionych; jedno niskie
odłożone (pierwsza oferta złożona w innej karcie jest podpisana „Bidder N” do odświeżenia). Po poprawkach z przeglądu stos
przebudowany i sprawdzony ponownie: oferta 100, odrzucone 105 z podpowiedzią 110, przebicie widoczne w drugiej przeglądarce.

**/design-review** strony aukcji (gość, licytujący, prowadzący, przebity, za niska kwota, zakończona) i „My bids” wobec
`docs/design/ui.md`:

| Ustalenie | Poprawka | Sprawdzenie |
|---|---|---|
| data w tabelach wyżej niż reszta wiersza | `text-sm/6` w sześciu tabelach | „My bids”: środki tekstu 247-248 px we wszystkich kolumnach; tabel admina i hodowcy nie zmierzono |
| logo w nagłówku miało 28 px wysokości (cel dotyku) | `min-h-11` | 44 px |

**/review** (cały diff E5, jeden recenzent, autor kodu): stan płatności w publicznym `status` (P68, D39), naprawiony.
**/cso** (przebieg częściowy, tylko statyczny, bez skanerów): limit `join` zerowany ponownym połączeniem (P69), naprawiony; ponowny
`/cso --recheck` nie był uruchomiony, poprawkę potwierdza test VX10.

Wynik na końcowym kodzie backendu (`f688861`): unit 189/189, e2e 311/311, `pnpm audit --prod` bez podatności. Frontend 115/115.
Nie sprawdzono w przeglądarce: paneli admina i hodowcy po zmianach E5 oraz komunikatu po ofercie złożonej w czasie awarii.

### 3.7. /qa, /design-review, /review i /cso E6 (2026-12-25)

**Próba na prawdziwym koncie testowym Stripe** (2026-12-25, ograniczony klucz `rk_test_`, po zamknięciu przeglądów):

| Krok | Wynik |
|---|---|
| `pnpm stripe:secret` i log kontenera forwardującego | ten sam sekret, równy wartości w `.env` |
| „Pay 100.00 PLN” → `checkout.stripe.com`, karta `4242 4242 4242 4242` | powrót na `/account/won` z „Payment received. You paid 100.00 PLN.” |
| `checkout.session.completed` przez Stripe CLI | 200, płatność i aukcja `PAID`, e-mail do kupującego i do sprzedawcy |
| żądanie z podrobionym podpisem | 400, zdarzenie `WEBHOOK_SIGNATURE_INVALID` (`HIGH`) |
| druga aukcja: otwarta sesja, `due_at` cofnięty w bazie dev | harmonogram zamknął sesję w Stripe, potem `EXPIRED` i `UNPAID`; `checkout.session.expired` → 200 |

Pierwszy start z prawdziwym kluczem ujawnił błąd konfiguracji: `stripe listen` wymaga listy zdarzeń (`--events`). Klucz zastępczy
odpadał wcześniej, więc nie mógł tego pokazać. Nie sprawdzono: kart odrzuconych, 3-D Secure i zapłaty po terminie na żywo.

**Przeglądy na wartościach zastępczych** (przed otrzymaniem klucza):

**/qa** na stosie lokalnym, 375 i 1280 px, konta syntetyczne: harmonogram zamknął aukcję i wysłał e-maile, baner nieopłaconej
wygranej, blok zwycięzcy, strona powrotu, komunikaty po nieudanym „Pay”, widok sprzedawcy, admina i gościa. Webhook wywołany z
prawdziwym HMAC: brak, zły, stary i przerobiony podpis → 400; zła kwota → `PENDING`; poprawne zdarzenie → `PAID`; powtórka bez
efektu. Wygaszanie po terminie i po blokadzie kupującego.

| Źródło | Ustalenie | Poprawka | Sprawdzenie |
|---|---|---|---|
| /qa | zakup anulowany przed terminem miał opis „Payment window closed” z przyszłą datą | `closedNote` (`3ba2460`) | test w `payments.test.ts` i przeglądarka |
| /design-review | po „Check again” fokus spadał na `body` | fokus na komunikacie (`3d50eaf`) | klawiatura: komunikat, potem pierwsza aukcja na liście |
| /review | kontener Stripe CLI działał jako root i bez limitu pamięci | użytkownik 65534, 128 MB (`022b4a9`) | start kontenera z kluczem zastępczym |

**/review** (cały diff E6, jeden recenzent, autor kodu, bez osobnego przebiegu adwersarza): bez potwierdzonych defektów w logice
płatności. Zapisany jako niekompletny, bo żywa płatność była możliwa dopiero później. **/cso** (diff wobec E5, częściowy: tylko statyczny, bez
skanerów i historii gita): 0 ustaleń.

Wynik na końcowym kodzie: backend unit 210/210, e2e 373/373 (dwa shardy: 169 i 204), frontend 149/149, lint i typecheck czyste.

### 3.8. /qa, /design-review, /review i /cso E7 (2026-12-25)

**/qa** na stosie lokalnym, 375 i 1280 px, konta syntetyczne: zgłoszenie aukcji, lista i decyzja (oddalenie, blokada), blokada i odblokowanie
ze strony aukcji, dziennik z filtrami, e-mail z alertem w Mailpit i link z niego do przefiltrowanego dziennika.

| Źródło | Ustalenie | Poprawka | Sprawdzenie |
|---|---|---|---|
| /qa | ekran dziennika wołał `/admin/events` zamiast `/admin/security-events`, więc był pusty z błędem | poprawna ścieżka (`0187724`) | przeglądarka |
| /qa | kolumny dziennika zwężone do jednego słowa, licznik łamał się na 375 px | minimalne szerokości (`0187724`) | szerokość dokumentu 375/375 px |
| /review | dialog blokady nie mówił, że zakończonej aukcji nie da się odblokować | zdanie zależne od statusu (DR27, `5bff7c4`) | `moderation.test.ts` i przeglądarka |

**/design-review** (lekki przebieg, bez detektora i bez zewnętrznych głosów): bez dalszych ustaleń. **/review** (cały diff E7, jeden recenzent, autor
kodu; zapisany jako niekompletny): 0 krytycznych, 1 informacyjne, poprawione. **/cso** (diff wobec `main`, częściowy: tylko statyczny,
bez skanerów): 0 ustaleń.

Wynik: backend unit 216/216, e2e 438/438 (dwa shardy: 211 i 227), frontend 163/163, lint i typecheck czyste. Testy backendu uruchomiono przed
`5bff7c4`, który zmienia tylko frontend.

Dogrywka w przeglądarce (2026-12-26): blokada aukcji `AWAITING_PAYMENT` → aukcja `BLOCKED`, płatność `EXPIRED`, zwycięzca widzi „Cancelled” i dostaje
e-mail bez powodu, sprzedawca z powodem; jedenaste zgłoszenie w ciągu doby → „You can send 10 reports a day”; odblokowanie aukcji zablokowanego
sprzedawcy → „The seller's account isn't active, so the auction can't be unblocked.”, aukcja nadal `BLOCKED`. Sprzedaż przygotowano wprost w bazie dev.

### 3.9. Niezależny przegląd i pomiary E8 (2026-12-26)

Dwóch niezależnych recenzentów (osobne sesje, tylko odczyt, bez kontaktu z autorem kodu) przejrzało backend i frontend w dwóch zakresach:
konto i dostęp oraz aukcje, pieniądze i infrastruktura. Każde ustalenie z tabeli autor potwierdził w kodzie przed poprawką.

| Ustalenie | Skutek | Poprawka | Test |
|---|---|---|---|
| nowa sesja Stripe bez sprawdzenia poprzedniej | podwójna zapłata albo opłacona aukcja jako `UNPAID` | D46, P75 | VE09 |
| `create-admin` nie startował od E5 (brak providera w module CLI) | nie dało się założyć administratora | CLI korzysta z `AppModule` zamiast własnej listy modułów (D44 p.13) | VX04 |
| `next=/..//evil.host/` przechodził kontrolę | przekierowanie na obcy host po logowaniu | parsowanie przez `URL`, P34 | `next-path.test.ts` |
| cztery prośby o reset unieważniały dostarczony link | trwałe odcięcie właściciela od odzyskania konta | D47, P74 | VE45 |
| rejestracja, a potem logowanie zdradzały, czy adres był wolny | enumeracja kont | D47, P73 | V13 |
| logowanie w toku przeżywało reset hasła | sesja na stare hasło | D47, P76 | VE46 |
| rejestracje zużywały cały budżet e-maili | brak ostrzeżeń o bezpieczeństwie do północy UTC | D48, P78 | VE47 |
| alert `HIGH` uznany za wysłany mimo błędu dostawcy | utracony alert | D48 | VE43 |
| dwa duże obrazy naraz: 571 MB przy limicie 512 MB | zabicie procesu backendu | D49 p.1 | VE48 |
| limity na pełny adres IPv6 | limity do ominięcia z jednego łącza | D49 p.2, P77 | VE49 |
| `ACCESS_DENIED` bez agregacji | dziennik rośnie na życzenie użytkownika | D49 p.3 | VE50 |
| `http` w `APP_ORIGIN` produkcji | tokeny z linków bez szyfrowania | D49 p.4 | VE51 |
| strony bez CSP przy nagłówku `purpose: prefetch` | brak ochrony CSP na takiej odpowiedzi | D49 p.5 | przeglądarka |
| nieudane wylogowanie wyglądało jak udane | użytkownik zostawia otwartą sesję | D47 p.4 | przeglądarka |
| 500 zamiast 503 przy zajętej bazie poza ofertami i płatnością | mylący błąd bez `Retry-After` | D49 p.7 | VX20 |

Ci sami recenzenci sprawdzili potem poprawki. Większość zamyka problem; reszta miała luki, które naprawiła druga runda. Testy z tej
tabeli, poza VX20, uruchomiono też na kodzie sprzed poprawki i wtedy padają.

| Luka po pierwszej rundzie | Skutek | Poprawka | Test |
|---|---|---|---|
| reset konta niepotwierdzonego i ostrzeżenie o blokadzie poza pulą masową | jeden klient bez logowania wyczerpywał cały budżet e-maili w 90-250 min | D48 p.1 | VE47 |
| okno limitu resetów (60 min) dłuższe niż życie linku (30 min) | właściciel przez pół godziny bez działającego linku | D47 p.5 | VE45 |
| nieudane wysyłki zużywały limit alertów 60/h i pulę resetów | cisza po powrocie dostawcy poczty | D48 p.2 | VE43 |
| adres sesji zapisany w trakcie checkoutu | druga otwarta sesja Stripe | D46 p.3 | VE09 |
| dwa linki z e-maila użyte naraz | zakleszczenie i 503 | D47 p.6 | VE45 |
| `ACCESS_DENIED` bez trasy w kluczu agregacji | w dzienniku tylko pierwsza z wielu prób | D49 p.3 | VE50 |
| 503 bez przyczyny w logu | operator nie wie, co zawiodło | D49 p.7 | VX20 |
| 429 lub 503 z odświeżania udawało wylogowanie | użytkownik zostawia otwartą sesję | D47 p.4 | VX14 |

Trzecie sprawdzenie (tylko poprawki drugiej rundy) potwierdziło rozdzielenie pul i znalazło drobne braki, skutek niski:

| Brak | Skutek | Poprawka | Test |
|---|---|---|---|
| dane poprzedniego konta zostawały na ekranie po zalogowaniu na inne konto, także w drugiej karcie | użytkownik B widzi oferty A z tej samej przeglądarki | D47 p.4 | VX14, przeglądarka |
| nieudane pierwsze sprawdzenie sesji odsyłało do logowania | zalogowany użytkownik widzi się jako gość | D47 p.4 | VX14, przeglądarka |
| `MAIL_DAILY_BUDGET` od 1 do 3 dawał puste pule | resety i ostrzeżenia nigdy nie wychodzą | D48 | VE47 |
| brak testu na wysyłkę nieudaną po północy UTC | regresja oddałaby miejsce w puli nowego dnia | - | VE43 |

**Czas odpowiedzi (V14).** Aplikacja uruchomiona w procesie testu na prawdziwym Postgresie, żądania na przemian dla istniejącego i nieistniejącego
konta. Wartości to mediany w ms. „Trafność” to prawdopodobieństwo, że jedno losowe porównanie dwóch czasów wskaże właściwe konto: 50% to
zgadywanie.

| Trasa | Przed: istnieje / nie istnieje | Przed: trafność | Po: istnieje / nie istnieje | Po: trafność |
|---|---|---|---|---|
| nieudane logowanie | 33,0 / 27,7 (n = 200) | 69% | 308,9 / 307,6 (n = 120) | 50% |
| `forgot-password` | 14,8 / 4,4 (n = 100) | 99,8% | 309,9 / 308,0 (n = 60) | 56% |
| rejestracja | 31,3 / 44,5 (n = 100) | 91% | 308,3 / 308,7 (n = 60) | 50% |

Przy n = 60 błąd standardowy trafności to około 5 punktów, więc 56% nie różni się istotnie od zgadywania. Pomiar robiono na komputerze deweloperskim bez obciążenia;
pod obciążeniem próg może nie wystarczyć (SD27). Skrypt pomiarowy nie jest w repozytorium, na stałe pilnuje tego test V14.

**Sekrety w buildzie frontendu (V43).** Wzorce: klucze Stripe, Resend i Supabase, JWT, adres bazy i nazwy zmiennych z sekretami. 59 plików w `.next/static`,
0 trafień; kontrola: ten sam wzorzec znalazł 6 z 6 sztucznych wpisów.
