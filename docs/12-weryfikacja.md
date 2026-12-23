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

Status: `PLAN` / `ZIELONY` (z nazwą testu i datą) / `CZERWONY` (z opisem).

| ID | Zabezpieczenie | Test / sposób | Pułapka | Zagrożenie | Status |
|---|---|---|---|---|---|
| V01 | deny by default | e2e: każda trasa bez `@Public()` → 401 bez sesji | P05 | T32 | PLAN |
| V02 | macierz RBAC | e2e: każdy ✘ z `04-rbac.md` → 403/404 | P05 | T32 | PLAN |
| V03 | IDOR | e2e: użytkownik B na zasobach A (aukcja, oferty, płatność, wniosek) → 404 | P04 | T20 | PLAN |
| V04 | mass assignment | e2e: pola `role`, `status`, `sellerId`, `currentPrice` w ciele → 400 | P06 | T11 | PLAN |
| V05 | brak wycieku pól | e2e: klucze odpowiedzi `/auth/me`, `/auctions/:id`, listy | P07 | T21 | PLAN |
| V06 | ciasteczka | e2e: `Set-Cookie` z `HttpOnly; Secure; SameSite=Strict`, prefiksy, ścieżka refresh | P01 | T02 | PLAN |
| V07 | JWT | unit/e2e: `alg: none`, zły `aud`, wygasły, obcy sekret → 401 | P02 | T04 | PLAN |
| V08 | rola i status z bazy | e2e: blokada konta → następne żądanie 401 | P03 | T32 | PLAN |
| V09 | refresh rotation + reuse | e2e: stary refresh po rotacji → 401 + cała rodzina unieważniona + zdarzenie `HIGH` | - | T03 | PLAN |
| V10 | unieważnianie sesji | e2e: zmiana/reset hasła → inne sesje 401 | P25 | T03 | PLAN |
| V11 | CSRF | e2e: zły/brak `Origin` → 403; `text/plain` → 415 | P11 | T14 | PLAN |
| V12 | brak CORS | e2e: brak `Access-Control-Allow-Origin` dla obcego origin | P12 | T14 | PLAN |
| V13 | enumeracja | e2e: identyczne odpowiedzi rejestracji/resetu/logowania dla istniejącego i nieistniejącego konta | P21 | T07 | PLAN |
| V14 | czas stały logowania | pomiar median czasu (wynik w tym pliku) | P22 | T07 | PLAN |
| V15 | throttling + blokada | e2e: 6. logowanie w minucie → 429; 5 złych haseł → blokada 15 min mimo zmiany `X-Forwarded-For` | P30 | T01 | PLAN |
| V16 | polityka haseł | unit: < 12 znaków, z listy 10k, zawiera e-mail → odrzucone | - | T01 | PLAN |
| V17 | Argon2id | unit: hash zaczyna się od `$argon2id$v=19$m=19456,t=2,p=1` | - | T01 | PLAN |
| V18 | tokeny e-mail | e2e: token jednorazowy, wygasa, w bazie tylko hash | P23 | T06 | PLAN |
| V19 | link resetu | e2e: `Host: evil.example` → link z `APP_ORIGIN` | P24 | T06 | PLAN |
| V20 | MFA | e2e: bez kodu brak sesji; powtórzony kod → 401; admin bez MFA → 403 `MFA_REQUIRED` na `/admin/*` | P40 | T33, T35 | PLAN |
| V21 | szyfrowanie sekretu MFA | unit: szyfrogram ≠ sekret, zmiana bajtu → błąd odszyfrowania (tag GCM) | - | T23 | PLAN |
| V22 | reguły licytacji | unit + e2e: za niska, własna aukcja, już lider, po czasie, admin → 409/403 | P14 | T08 | PLAN |
| V23 | anti-sniping | e2e: oferta 60 s przed końcem → `ends_at` = teraz + 2 min | - | MUC9 | PLAN |
| V24 | współbieżność | e2e: 20 równoległych ofert → spójny stan | P13 | T09 | PLAN |
| V25 | zamykanie aukcji | e2e: idempotentne (dwa przebiegi = jeden wynik), płatność utworzona raz | - | T09 | PLAN |
| V26 | webhook podpis | e2e: brak/zły/stary podpis → 400; poprawny → 200 | P16 | T05 | PLAN |
| V27 | webhook idempotencja | e2e: to samo zdarzenie 2× → jedna zmiana | P17 | T05 | PLAN |
| V28 | webhook kwota | e2e: `amount_total` ≠ płatność → odrzucone + `HIGH` | P15 | T16 | PLAN |
| V29 | upload typ | e2e: HTML/SVG/PDF z `Content-Type: image/jpeg` → 415 | P19 | T15 | PLAN |
| V30 | upload metadane | e2e: JPEG z EXIF GPS → zapisany WebP bez EXIF | - | T24 | PLAN |
| V31 | upload limity | e2e: 6 MB → 413; 6 plików → 400; obraz 20 000² → odrzucony | P36 | T28 | PLAN |
| V32 | XSS | e2e/qa: opis z `<script>`/`onerror` wyświetlany jako tekst; CSP w nagłówku | P09, P10 | T13 | PLAN |
| V33 | SQLi | e2e: `q` z ładunkami SQL nie zmienia wyniku; `sort` spoza enum → 400; test grep `Unsafe(` | P08 | T12 | PLAN |
| V34 | błędy | e2e: wymuszony wyjątek → 500 bez stosu, z `requestId` | P27 | T22 | PLAN |
| V35 | logi bez sekretów | e2e: hasło-kanarek nie występuje w przechwyconych logach | P28 | T23 | PLAN |
| V36 | dziennik append-only | e2e (SQL jako `golabex_app`): `UPDATE`/`DELETE security_events` → błąd | - | T17 | PLAN |
| V37 | zdarzenia logowane | e2e: każdy typ z D15 p. 3 powstaje w odpowiedniej sytuacji | - | T19 | PLAN |
| V38 | konfiguracja fail closed | e2e: start bez `JWT_ACCESS_SECRET` → proces kończy się błędem | P32 | T04 | PLAN |
| V39 | Swagger w produkcji | e2e: `NODE_ENV=production` → `/api/docs` 404 | P35 | - | PLAN |
| V40 | inwentarz tras | e2e: lista tras = `06-rest-api.md` | - | API9 | PLAN |
| V41 | nagłówki | e2e/curl: CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`, brak `X-Powered-By` | - | T22 | PLAN |
| V42 | WebSocket | e2e: zły Origin → odrzucony handshake; `join` z nie-UUID → błąd; > 10 pokoi → odmowa | - | T30 | PLAN |
| V43 | sekrety w buildzie frontu | skan `.next/static` na wzorce kluczy | P38 | T23 | PLAN |
| V44 | kontenery | `docker inspect`: użytkownik nie-root, `ReadonlyRootfs`, `CapDrop` | - | T34 | PLAN |
| V45 | zależności | `pnpm audit`, OSV, Trivy bez nierozpatrzonych `high`/`critical` | - | T18 | PLAN |

## 3. Wyniki pomiarów

(uzupełniane w trakcie: V14 czas logowania, V24 wynik testu współbieżności, wyniki skanerów)
