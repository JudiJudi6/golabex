# GołąbEx: raport bezpieczeństwa (wersja robocza)

Robocza wersja raportu końcowego (PDF §9). Na końcu projektu przenosimy ją do `.docx` (jeden wspólny dokument
Word, wymóg PDF) i skracamy. Rozdziały odsyłają do dokumentów źródłowych w `docs/`, z których bierzemy treść;
tu trzymamy strukturę, wnioski i stan kompletności.

**Zespół:** Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik
**Repozytorium:** https://github.com/JudiJudi6/golabex
**Podstawa analizy:** OWASP Top 10:2025, OWASP ASVS 5.0.0, OWASP API Security Top 10:2023, OWASP Cheat Sheet Series

## Stan kompletności

| Rozdział | Źródło | Stan |
|---|---|---|
| 1. Przeznaczenie i funkcjonalności | `01-opis-funkcjonalnosci.md` | gotowe, E1-E7 zrealizowane |
| 2. Architektura, przepływy, granice zaufania | `02-architektura.md` | gotowe, diagramy do PNG |
| 3. Przypadki użycia | `03-przypadki-uzycia.md`, `diagrams/` | gotowe, PNG do wygenerowania |
| 4. Model kontroli dostępu | `04-rbac.md` | gotowe, zgodność z trasami pilnuje test (VX16) |
| 5. Baza danych i dane wrażliwe | `05-baza-danych.md` | gotowe |
| 6. REST API | `06-rest-api.md` | gotowe, zgodność z trasami pilnuje test (VX16) |
| 7. Model zagrożeń i ocena ryzyka | `07-model-zagrozen.md` | gotowe |
| 8. Wymagania i decyzje bezpieczeństwa | `decisions.md` | gotowe (D1-D50) |
| 9. Implementacja zabezpieczeń (z fragmentami kodu) | `fragmenty-kodu.md`, `09-katalog-podatnosci.md` | gotowe: E0a (F01-F07, F12), E1 (F08-F11, F13, F25-F29), E2 (F14, F15, F30-F37; P40, P52-P59), E3 (F38-F42; P60-P63), E4 (F16, F17, F43-F46; P04, P06-P09, P19, P20, P31, P36, P38, P39, P64-P67), E5 (F18-F20; P13, P14, P68, P69), E6 (F21-F23, F47, F48; P15-P18, P41, P48, P70), E7 (F24, F49, F50; P71, P72), E0b i E8 (F51-F56; P73-P81); zostają linki z hashem commita |
| 10. Analiza OWASP Top 10:2025 | `08-owasp-top10.md` | gotowe, statusy przy każdym wierszu; CI (A03, A08) czeka na pierwszy przebieg na GitHubie |
| 11. Komponenty i podatności (CVE) | `10-komponenty-i-cve.md` | wersje i analiza CVE z 2026-12-26 (`pnpm audit`: produkcja 0, 9 ostrzeżeń w narzędziach, ocenione; OSV i Trivy) |
| 12. Weryfikacja | `12-weryfikacja.md` | gotowe: E0a (unit, e2e HTTP i ról bazy, ręczne V44/VX12), E1 (64 e2e auth, unit frontu, `/qa` w przeglądarce), E2 (MFA: V20 część E2, V21, VE03, VE04, VE12, VE25-VE30, VX15, `/qa` 2026-12-24), E3 (VE31-VE34, VX03, VX16, VX17, V04/V05 część E3, `/qa` i `/design-review` 2026-12-24), E4 (V03 i V04 dla aukcji, V29-V33, VE13, VE24, VX07, VX08, VX18, VX19, `/qa` 2026-12-25), E5 (V22-V24, V42, VE01, VE05, VE22, VX08, VX10, VX20, VX21, `/qa` 2026-12-25), E6 (V25-V28, VE02, VE06-VE09, VE15, VE16, VE23, VE35-VE37, VX23-VX25, `/qa` 2026-12-25), E7 (V02, V37, VE38-VE44, VX26, `/qa` 2026-12-25), E0b i E8 (V14, V43, VX02, VX04-VX06, VX27, VX28, VE45-VE52) |
| 13. Scenariusz wdrożenia | `11-scenariusz-wdrozenia.md` | gotowe, wykonane lokalnie (§10) |
| 14. Krytyczna ocena i dług bezpieczeństwa | `13-dlug-bezpieczenstwa.md` | gotowe (SD01-SD45) |
| 15. Podział prac | `14-plan-implementacji.md` | do decyzji zespołu |

## Proponowana struktura dokumentu Word

1. Wstęp: temat, cel, zakres, zespół, link do repozytorium.
2. Opis aplikacji: przeznaczenie, funkcjonalności, aktorzy, przypadki użycia (diagram).
3. Architektura: diagram z granicami zaufania, przepływy danych, stack i uzasadnienie wyboru.
4. Projekt bezpieczeństwa: wymagania bezpieczeństwa, RBAC (tabela), baza danych z klasyfikacją danych,
   REST API (wybór najważniejszych endpointów + odnośnik do pełnej listy w repo), model zagrożeń z oceną ryzyka.
5. Implementacja zabezpieczeń: po obszarach (uwierzytelnianie i sesje, MFA, kontrola dostępu, licytacja
   i współbieżność, płatności i webhook, upload, walidacja i XSS, konfiguracja i nagłówki, logowanie i alerty,
   obsługa błędów), każdy z fragmentem kodu lub odnośnikiem do wierszy w GitHubie i wyjaśnieniem.
6. OWASP Top 10:2025: kategoria po kategorii (znaczenie, zagrożenia, rozwiązania, „nie dotyczy” z uzasadnieniem).
7. Komponenty i podatności: tabela wersji, wyniki analizy CVE, źródła.
8. Weryfikacja: metody, macierz testów, wyniki.
9. Scenariusz wdrożenia.
10. Krytyczna ocena: słabe strony, ograniczenia, dług bezpieczeństwa z priorytetami; rozróżnienie
    zrealizowane / proponowane.
11. Podział prac.
12. Bibliografia.

## Wnioski robocze

(dopisywane po każdym etapie: co zadziałało, co okazało się trudniejsze, czego nauczył nas przegląd)

### E0a Szkielet (2026-12-23)

- **Zadziałało:** baza bezpieczeństwa przed pierwszą funkcją. Każda nowa trasa od razu dziedziczy odmowę bez
  `@Public()`, kontrolę `Origin`, tylko JSON, limit ciała, throttling i bezpieczny format błędu; role bazy
  i segmentacja sieci są sprawdzone testami albo ręcznie. Świeży klon do działającej aplikacji: ok. 3 min.
- **Trudniejsze niż w planie:** ścisłe CSP z nonce łamały domyślne strony błędów Next (P50, własne strony);
  Prisma 7.10 odrzucona przez `trustPolicy`, bo opublikowano ją bez provenance (zostaliśmy na 7.9.1); Nest 12
  jest wyłącznie ESM, więc Jest działa przez `--experimental-vm-modules`.
- **Przegląd `/review`:** pięć drobnych poprawek, m.in. log zapisywał IP Caddy zamiast klienta (ważne dla A09),
  a `.env` na Linuksie dziedziczył prawa `0644` z szablonu (teraz `0600`, test VX02).
- **Audyt `/cso`:** statyczny, bez potwierdzonych podatności; automatyczne skanery wymagają hosta Linux,
  więc skan sekretów i zależności przechodzi do CI (E0b).
- **Ograniczenie:** brak limitu ciała w Caddy dla `/socket.io/*` i stron frontu; dla `/socket.io/*` od E5 limit 1 KB.

### E1 Uwierzytelnianie (2026-12-23)

- **Zadziałało:** sesja to para krótki JWT + rekord w bazie. Guard sprawdza sesję i status konta przy każdym
  żądaniu, więc wylogowanie, reset hasła i blokada działają natychmiast, a rola nigdy nie pochodzi z tokenu.
  Jednorazowe sekrety (tokeny e-mail, refresh) zużywa warunkowy `UPDATE`; testy z prawdziwym Postgresem
  pokazują, że z dwóch równoległych użyć przechodzi dokładnie jedno (VE03).
- **Trudniejsze niż w planie:** wyjątek HTTP rzucony w transakcji cofał licznik nieudanych logowań, więc blokada
  konta by nie zadziałała; zapisy ścieżki odrzucenia są teraz commitowane osobno (P43, VE04). Agregacja zdarzeń
  musiała uwzględnić kolejność zamykania modułów Nest, żeby podsumowania zdążyły się zapisać przed rozłączeniem
  bazy. Lista 10k popularnych haseł okazała się prawie bezużyteczna przy minimum 12 znaków (SD26).
- **`/qa` w przeglądarce:** testy jednostkowe i e2e przechodziły, a mimo to logowanie gubiło e-mail wpisany przed
  hydratacją Reacta, a zniekształcony token resetu dawał niezrozumiały błąd walidacji. Oba błędy naprawione
  (formularze niekontrolowane, sprawdzanie kształtu tokenu, VX13). Wniosek: przepływ auth trzeba przejść
  w prawdziwej przeglądarce, testy API tego nie wyłapią.
- **Przegląd `/review`:** jeden błąd krytyczny. Po 15 min bezczynności „Log out” nie kończył sesji: wylogowanie
  wymaga ważnego access tokenu, a klient nie odświeżał go dla tej ścieżki i połykał 401, więc sesja i ciasteczko
  refresh przeżywały. Klient odświeża teraz i powtarza wylogowanie (VX14, P51). Testy jednostkowe nie łapały tego,
  bo sprawdzały tylko pojedyncze żądanie, a nie stan po wygaśnięciu tokenu.
- **Audyt `/cso`** (diff względem E0a): statyczny, bez potwierdzonych podatności. Model aplikacji i powierzchnia
  ataku ocenione; sekrety, zależności i OWASP częściowo (skanery wymagają hosta Linux, przegląd sekwencyjny bez
  niezależnego agenta). Kanał czasowy zmierzony i zakryty dolnym progiem odpowiedzi (D45); ograniczenie pod obciążeniem: SD27.
- **Ograniczenia:** próg czasu odpowiedzi nie chroni, gdy praca trwa dłużej niż on (SD27); build frontendu zależy od Google Fonts
  (SD29).

### E2 MFA (2026-12-24, ZROBIONE)

- **Zrealizowane:** opcjonalne MFA TOTP dla każdego konta i obowiązkowe dla admina w interfejsie. Logowanie jest
  dwuetapowe: poprawne hasło konta z MFA daje tylko krótkie wyzwanie (JWT z osobnym `aud`, osobne ciasteczko,
  5 min), sesja z `mfa = true` powstaje dopiero po kodzie TOTP albo kodzie zapasowym (F32, F33). Sekret TOTP jest
  w bazie zaszyfrowany AES-256-GCM z losowym IV i bajtem wersji, kody zapasowe tylko jako HMAC-SHA-256 z kluczem
  wyprowadzonym HKDF (F14, F30). Kod TOTP i kod zapasowy są jednorazowe dzięki warunkowemu `UPDATE` z kontrolą
  liczby wierszy; testy na prawdziwym Postgresie pokazują jeden sukces z dwóch równoległych prób (F15, F31, VE03).
  Konfiguracja (`setup`, `enable`, `disable`) wymaga hasła, a złe hasło i zły kod liczą się do tej samej blokady co
  logowanie; blokada z tej ścieżki wylogowuje wszystkie sesje (F34, P52). Licznik prób konta z MFA zeruje dopiero
  drugi składnik (P53). Admin nie wyłączy MFA przez API; odzyskanie tylko `create-admin --reset-mfa` z dostępem do
  kontenera, ze zdarzeniem i e-mailem (F36). Włączenie i wyłączenie MFA oraz użycie kodu zapasowego wysyłają e-mail
  do właściciela. Ekrany `/login/mfa` i `/account/security`; klient API nie ponawia odrzuconej próby, więc jedna
  próba to jedna porażka w liczniku (F37, P57).
- **Proponowane, nie zrealizowane:** odmowa trasy admina bez sesji po MFA (403 `MFA_REQUIRED`) to reguła
  w `RolesGuard` w E3, bo w E2 nie ma jeszcze żadnej trasy admina (D6 p.8); do tego czasu przekierowanie admina
  bez MFA jest tylko UX (A01 #17). WebAuthn/passkeys jako silniejszy drugi składnik: kierunek w `13` (D6).
- **Świadome ograniczenia (dług):** okno pierwszej konfiguracji MFA admina między `create-admin` a pierwszym
  logowaniem (SD32); szyfrowanie sekretu chroni przed odczytem bazy, nie przed zapisem (SD33); wyzwanie MFA
  przeżywa reset hasła wykonany w ciągu 5 minut, drugi krok nadal wymaga kodu (SD34).
- **Trudniejsze niż w planie:** `otplib` 13 ma inne API niż zakładał plan (asynchroniczne `verify`, `epochTolerance`
  zamiast `window`), a ochrona przed powtórzeniem musiała zostać w bazie, nie w bibliotece; claim `mfa` w access
  JWT okazał się nieczytany i nieaktualny po `enable`, więc go usunęliśmy (stan sesji MFA tylko z `sessions.mfa`).
  Licznik blokady trzeba było wyciągnąć do `LockoutService`, bo te same reguły obsługuje pięć ścieżek.
- **`/qa` w przeglądarce (375 i 1280 px):** 12 kart, trzy poprawki UI (zablokowany schowek przy kodach zapasowych
  nie dawał komunikatu, nagłówek i siatka kodów na wąskim ekranie); dwie drobne sprawy UX odłożone (`state.md`).
  Ponowne użycie kodów i blokadę sprawdzają testy e2e, nie przeglądarka.
- **Przegląd `/review` + audyt `/cso`:** jedna podatność średnia i jedna niska, obie zamknięte w D33.
  (1) Wyścig check-then-act na blokadzie konta: logowanie, `mfa/verify` i step-up czytały `locked_until` przed
  weryfikacją, a porażkę zapisywały po niej, więc seria równoległych prób z wielu IP oceniała setki kodów TOTP w jednym
  cyklu blokady zamiast 5; w step-upie trafione hasło z kolejki Argon2 dostawało sekret mimo blokady. Poprawka:
  `LockoutService.attempt()` z `SELECT … FOR UPDATE`, test VE30 (20 równoległych prób → dokładnie 5 ocenionych, F34,
  P59). (2) Reset hasła zerował licznik obejmujący porażki MFA, więc dostęp do skrzynki ofiary odnawiał próby kodu;
  teraz reset konta z MFA blokady nie zdejmuje. Drobne poprawki z `/review`: kod spoza formatu → 400 bez liczenia
  próby, `--reset-mfa` przy wyłączonym MFA odmawia bez fałszywego zdarzenia, właściwy błąd przy wyścigu `enable`
  z `setup`, opóźnione zwolnienie URL pobieranego pliku kodów. `/cso` pracował w trybie częściowym (limit czasu
  przebiegu); nieprzejrzane: zależności (OSV), skanery, frontend w głąb. Obserwacja bez podatności: SD35.

### E3 RBAC i konto (2026-12-24, ZROBIONE)

- **Zrealizowane:** `RolesGuard` jako czwarty globalny guard: każda trasa spoza `@Public()` ma jawną listę ról,
  brak `@Roles` to 403 dla wszystkich, a test metadanych porównuje role każdej trasy z dokumentacją API (F38, P62,
  VX16). Wymuszenie MFA admina działa na serwerze: admin bez sesji po MFA dostaje 403 `MFA_REQUIRED` wszędzie poza
  czterema jawnie oznaczonymi trasami potrzebnymi do konfiguracji MFA (D34, P60, VE31). Rola i status są czytane
  z bazy przy każdym żądaniu, więc blokada i zatwierdzenie wniosku działają od następnego żądania. Profil i zmiana
  hasła (step-up liczony do blokady, inne sesje unieważnione w tej samej transakcji, F39, VE34). Wniosek hodowcy:
  jeden otwarty na użytkownika (częściowy `UNIQUE`), decyzja admina warunkowym `UPDATE … status = 'PENDING'`, zmiana
  roli tylko `BUYER` → `BREEDER` (F41, VE33). Admin blokuje i odblokowuje użytkowników (bez innych adminów i bez
  siebie; odblokowanie bez potwierdzonego e-maila wraca do `PENDING_VERIFICATION`, F40, P61, VE32). Każda akcja admina
  zapisuje `ADMIN_ACTION` z uzasadnieniem; e-mail o blokadzie celowo bez treści uzasadnienia. `seed-dev` tworzy konta
  demonstracyjne tylko w `development`/`test` (VX03). Ekrany `/account`, `/account/security`,
  `/account/breeder-application`, `/admin/users`, `/admin/applications`; frontend tylko ukrywa elementy.
- **Proponowane, nie zrealizowane:** pełna macierz RBAC V02 i testy IDOR V03 dochodzą z trasami aukcji, ofert
  i płatności (E4-E6); blokada aukcji użytkownika przy blokadzie konta w E4 (`design/admin.md` §2).
- **Przegląd `/review` + audyt `/cso`:** jeden defekt, zamknięty w D35: długość i wzorzec tekstu wolnego liczone na
  surowym wejściu, a przycinanie tylko w formularzu, więc wywołanie API z pominięciem UI zapisywało powód blokady
  albo odrzucenia z samych spacji i nazwę użytkownika `"     "`. Poprawka: `@Trim()` przed walidatorami w DTO, test
  VX17 (bez poprawki pada 10 z 11 przypadków; F42, P63). `/cso` w trybie diff, częściowy (bez skanerów i bez
  odtworzenia w kontenerze): brak dalszych wspieranych podatności; sprawdzone m.in. blokada samego siebie, wyścig
  decyzji i blokady, ucieczka HTML powodu w e-mailu, rola z bazy zamiast z tokenu.
- **`/qa` i `/design-review` (375 i 1280 px):** 3 błędy UI poprawione (ocena 95 → 99), 6 ustaleń wizualnych
  poprawionych; drobne sprawy dostępności i kosmetyki odłożone (`12` §3.3, §3.4, `state.md`).
- **Trudniejsze niż w planie:** dosłowne złożenie D6 p.8 z D14 dawało zakleszczenie admina bez MFA albo regułę
  otwartą dla nowych tras; rozwiązanie po roli użytkownika z jawnymi wyjątkami wymagało decyzji D34 przed kodem.

### E4 Aukcje i zdjęcia (2026-12-25)

- **Zrealizowane:** katalog z filtrami i stronicowaniem, szkic i publikacja, edycja i anulowanie do pierwszej oferty,
  historia zmian, zdjęcia w prywatnym buckecie, lista własna hodowcy i lista admina. Cudza aukcja daje 404, bo warunek
  właściciela jest w zapytaniu z blokadą wiersza (F16, V03). O widoczności decyduje jedna funkcja `canViewAuction` (F45,
  VE13). Czas zakończenia liczy baza przy publikacji, nie klient ani proces. Zdjęcie jest sprawdzane po sygnaturze
  i przekodowane, więc w storage nie ma bajtów od klienta ani współrzędnych GPS (F17, V29, V30). Upload jest „wszystko
  albo nic”, a wywołania Supabase są poza transakcją (F46, VE24). Blokada konta blokuje jego aktywne aukcje w tej samej
  transakcji (VE32).
- **Proponowane, nie zrealizowane (stan po E4):** składanie ofert i historia ofert (zrobione w E5), płatność (E6), zgłoszenia i blokowanie
  pojedynczej aukcji (zrobione w E7).
- **Przegląd `/review` + audyt `/cso`:** trzy defekty, wszystkie naprawione z testem. Publikacja w trakcie blokady konta
  tworzyła aktywną aukcję zablokowanego hodowcy (P65, F44). `null` w edycji kończył się 500 zamiast 400 (P66). Jeden
  hodowca mógł zająć oba miejsca uploadu powolnymi żądaniami (P67, F43). `/cso` był częściowy: bez skanera sekretów
  i bez odtworzenia w działającej aplikacji.
- **Dług:** osierocone obiekty w storage po awarii procesu (SD37), podpisany URL ważny do 5 minut po blokadzie (SD38),
  dwa konta w zmowie zajmujące oba miejsca uploadu (SD39).

### E5 Licytacja (2026-12-25)

- **Zrealizowane:** oferta w jednej transakcji z blokadą konta i wiersza aukcji; czas odczytany z bazy dopiero po blokadzie
  (F18, VE01). Dwadzieścia równoległych ofert na prawdziwym Postgresie zostawia spójny stan (V24, VE22). Krok przebicia, limit
  10× ceny, zakaz przebijania siebie i licytowania własnych aukcji oraz przedłużenie o 2 minuty liczy serwer (F19). Zmiany ceny
  idą przez WebSocket tylko do odczytu, z kontrolą `Origin` i limitami (F20). Historia pokazuje pseudonimy, nie dane licytujących.
  Odrzucone i podejrzane oferty trafiają do dziennika.
- **Proponowane, nie zrealizowane:** automatyczne zamykanie aukcji i wyłonienie zwycięzcy, płatność (E6); przegląd podejrzanych
  ofert w panelu admina (zrobiony w E7).
- **Przegląd `/review` + audyt `/cso`:** dwa defekty, oba naprawione z testem. API pokazywało każdemu stan płatności zakończonej
  aukcji, a ukrywał go tylko frontend (P68, D39). Limit `join` był liczony w połączeniu, więc ponowne połączenie go zerowało (P69).
  `/cso` był częściowy (tylko analiza statyczna), a `/review` zrobił autor kodu bez niezależnego recenzenta.
- **Dług:** `leave` i nieznane zdarzenia WebSocket bez limitu liczby (SD40), limity w pamięci jednej instancji (SD02).

### E6 Zakończenie i płatność (2026-12-25)

- **Zrealizowane:** harmonogram zamyka aukcję raz, z warunkiem czasu sprawdzanym pod blokadą, więc oferta z ostatniej chwili nie
  zostaje pominięta (F23, V25, VE02). Zwycięzca płaci na stronie Stripe, kwota pochodzi z bazy (F21, V28). Status `PAID` ustawia
  wyłącznie webhook: podpis surowego ciała, jednorazowość zdarzenia i zgodność sesji, kwoty i waluty (F22, V26, V27). Zapłata po
  terminie i druga zapłata nie zmieniają stanu, tylko zapisują zdarzenie `HIGH` (VE06, VE36). Nieopłacony zakup wygasa po 72 h albo
  po blokadzie kupującego, najpierw w Stripe, potem w bazie (F47, VE23, VE37).
- **Sprawdzone na koncie testowym Stripe:** płatność kartą testową do `PAID` i wygaszenie nieopłaconej sesji (`12` §3.7). Testy
  automatyczne używają prawdziwej funkcji podpisu Stripe z sekretem testowym, a wywołania API są w nich zastąpione atrapą.
- **Nie sprawdzone na żywo:** karta odrzucona, 3-D Secure i zapłata po terminie.
- **Proponowane, nie zrealizowane:** blokada aukcji oczekującej na płatność i alerty e-mail dla zdarzeń `HIGH` (zrobione w E7), automatyczne
  zwroty (SD17), uzgadnianie płatności po zgubionym webhooku (SD41).
- **Przegląd `/review` + audyt `/cso`:** kontener Stripe CLI działał jako root, poprawione. W logice płatności bez potwierdzonych
  defektów, ale oba przeglądy były niepełne: `/review` zrobił autor kodu, `/cso` był tylko statyczny. Przegląd projektu
  przed napisaniem kodu dał 14 ustaleń, na przykład zbyt krótki termin sesji płatniczej (P70).
- **Dług:** tylko karty (SD18), zwroty ręczne (SD17), zgubiony webhook (SD41).

### E7 Moderacja i dziennik (2026-12-26)

- **Zrealizowane:** kupujący i hodowcy zgłaszają cudze aukcje, najwyżej jedno otwarte zgłoszenie na aukcję i 10 na dobę (VE41). Admin oddala
  zgłoszenie albo blokuje aukcję; z dwóch decyzji naraz wygrywa jedna (F50, VE42). Blokada zdejmuje aukcję z widoku, zatrzymuje oferty i
  zamyka otwartą płatność zwycięzcy, także gdy Stripe chwilowo nie działa (F49, VE38, VE40, P72). Odblokować można tylko przed końcem aukcji
  i tylko, gdy konto sprzedawcy jest aktywne (VE39). Sprzedawca dostaje powód, ale nie dowiaduje się, kto go zgłosił. Dziennik bezpieczeństwa ma ekran
  z filtrami (VX26), a zdarzenia `HIGH` wysyłają alert e-mail, najwyżej jeden na typ na 10 minut (F24, VE43, P71).
- **Proponowane, nie zrealizowane:** odwołanie sprzedawcy od blokady, zwrot przez API Stripe po blokadzie opłaconej aukcji (SD17), eksport i statystyki
  dziennika.
- **Przegląd:** przegląd projektu przed kodem dał 13 ustaleń, między innymi otwartą płatność na zablokowanej aukcji. `/qa` znalazło dwa błędy
  ekranu dziennika, a `/review` brak ostrzeżenia, że blokady zakończonej aukcji nie da się cofnąć. Wszystkie są poprawione. Ograniczenia:
  `/review` zrobił autor kodu, `/cso` był częściowy i tylko statyczny (0 ustaleń).
- **Dług:** alert może się powtórzyć po restarcie (SD42), podpisany URL zdjęcia działa do 5 minut po blokadzie (SD38), brak outboxa e-maili (SD04).

### E8 Utwardzenie i weryfikacja (2026-12-26)

- **Niezależny przegląd:** po E7 kod przejrzeli dwaj recenzenci, którzy go nie pisali. Znaleźli błędy, których nie wykryły ani testy, ani
  wcześniejsze przeglądy autora. Najważniejsze: możliwa podwójna zapłata przy spóźnionym webhooku (P75, D46), przekierowanie na obcą stronę po
  logowaniu (P34), trwałe zablokowanie odzyskania cudzego konta (P74), enumeracja kont przez rejestrację i logowanie (P73) oraz komenda
  `create-admin`, która nie startowała od E5. Wszystkie są poprawione i mają test (`12` §3.9).
- **Wniosek o testach:** `create-admin` miał test serwisu, ale nie uruchamianego programu. Od teraz test buduje program i uruchamia go jako
  osobny proces (VX04).
- **Pomiar kanału czasowego:** sam czas odpowiedzi `forgot-password` rozróżniał konta w 99,8% porównań, mimo identycznej treści. Dolny próg
  300 ms sprowadził to do poziomu zgadywania (V14, D45).
- **Druga runda przeglądu:** sprawdzenie samych poprawek znalazło kolejne luki, najważniejszą w budżecie e-maili: jeden anonimowy klient mógł
  rejestracjami i blokadami kont zużyć cały dzienny limit. Budżet dzieli się teraz na trzy osobne pule (D48, P78, F28).
- **CI i łańcuch dostaw (E0b, D43):** każdy pull request przechodzi typy, lint, testy jednostkowe i e2e, audyt zależności, podpisy pakietów npm, skan
  sekretów, SBOM i budowę obrazów. Polecenia sprawdzone lokalnie, pierwszy przebieg na GitHubie jeszcze się nie odbył.
- **Obrazy uruchomieniowe (D50):** usunięto z nich menedżery pakietów. Liczba znanych podatności w pakietach npm spadła według Trivy z 29 do 0 w
  obrazach backendu i frontendu oraz z 34 do 9 w obrazie migracji, gdzie zostały tylko ostrzeżenia narzędzi Prismy, jest i eslint.
- **Podatności komponentów:** pełna analiza w `10`. Podatności Caddy oceniono osobno dla środowiska lokalnego i produkcyjnego, bo w produkcji Caddy
  kończy TLS i pobiera certyfikaty. Dwie z nich dotyczą dostępności i muszą zostać usunięte przed wdrożeniem publicznym (SD31).
- **Konfiguracja produkcyjna (D44, `11` §7):** uruchomiona lokalnie z lokalnym urzędem certyfikacji: przekierowanie na HTTPS, HSTS, wersje TLS,
  odmowa startu przy brakach w konfiguracji. **Proponowane, nie zrealizowane:** publiczny serwer, certyfikat Let's Encrypt, zapora,
  monitoring i kopie bazy poza serwerem.
- **Kopia i odtworzenie bazy (`11` §7, §10):** pierwsza wersja procedury odtwarzała kopię wprost na działającą bazę, więc ucięty plik zostawiał ją
  bez danych i bez triggera dziennika (P80). Teraz kopia trafia do nowej bazy, a nazwy zamienia się dopiero po udanym odtworzeniu. Próba lokalna:
  uszkodzone kopie nie ruszyły żywej bazy, sesje sprzed odtworzenia dostały 401, a konto zablokowane po wykonaniu kopii zostało zablokowane.
  Blokady aukcji też powtarza się przed startem, bo harmonogram od razu zamyka zaległe aukcje i zwycięzca mógłby zapłacić za oszustwo.
  Sprawdzone też: aktualizacja (ok. 15 s przerwy), wycofanie, rotacja sekretów i retencja przy równoległych zapisach (najdłuższy 217 ms).
- **Błąd konfiguracji znaleziony w próbie:** domena z portem `:80` włączała stronę bez szyfrowania. Backend przyjmuje teraz w produkcji
  tylko `https://` i jedną nazwę domeny (VE51, D44 p.3).
- **Nieudana migracja (D44 p.16):** w pierwszej wersji procedury kładła stronę i blokowała wycofanie. Teraz migracja rusza przed podmianą kontenerów, więc przy
  błędzie stara wersja działa dalej (sprawdzone na osobnym stosie). Każda nowa migracja ma mieć własną transakcję; to zasada, nie automatyczna kontrola.
- **Wstrzyknięcie polecenia przez e-mail (P81):** procedura odtwarzania kazała wkleić adres konta do polecenia w powłoce roota, a poprawny adres może
  zawierać `$(…)`. Znalazł to przegląd poprawek, przed jakimkolwiek wdrożeniem. Polecenia przyjmują teraz tylko identyfikatory.
- **Dług:** próg czasu nie chroni pod dużym obciążeniem (SD27), konto założone na cudzy adres można nieświadomie aktywować (SD43), rejestracje
  mogą zużyć połowę budżetu e-maili (SD44), kopia bazy powstaje raz na dobę i jej brak nikogo nie alarmuje (SD45).
