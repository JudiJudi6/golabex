# 13 - Krytyczna ocena i dług bezpieczeństwa (Security Debt)

Wymaganie: PDF §9: „krytyczna ocena opracowanego rozwiązania, w tym jego słabe strony, ograniczenia
zastosowanych zabezpieczeń, zagrożenia, przed którymi aplikacja nie jest w pełni zabezpieczona, oraz obszary
wymagające rozszerzenia … ocenić ryzyko … zaproponować działania naprawcze … określić ich względne priorytety”.

Ryzyko wg skali z `07-model-zagrozen.md` (P × S, 1-9). Priorytet: **P1** przed wdrożeniem produkcyjnym,
**P2** w pierwszym kwartale eksploatacji, **P3** przy rozwoju.

## 1. Rejestr długu

| ID | Brak / ograniczenie | Ryzyko | Uzasadnienie przyjęcia teraz | Działanie naprawcze | Priorytet |
|---|---|---|---|---|---|
| SD01 | shill bidding z kont w różnych sieciach jest niewykrywalny (T10) | 4 | wymaga KYC lub analizy grafu, poza zakresem | weryfikacja tożsamości przy rejestracji hodowcy i przy wysokich ofertach, analiza powiązań kont, ręczny przegląd podejrzanych | P2 |
| SD02 | throttling w pamięci jednej instancji, brak WAF (T27) | 4 | jedna instancja backendu | Cloudflare/WAF przed Caddy; przy skalowaniu throttling w Redisie | P1 |
| SD03 | numer obrączki niezweryfikowany z rejestrem związku (T38) | 4 | brak publicznego API rejestru | integracja z rejestrem PZHGP lub weryfikacja dokumentów przez admina | P2 |
| SD04 | brak outboxa e-maili: e-mail utracony przy awarii Resend (D22) | 2 | stan krytyczny jest w bazie, e-mail jest informacyjny | tabela `email_outbox` + worker z ponowieniami | P3 |
| SD05 | brak sprawdzania haseł w wyciekach (HIBP) (D5) | 3 | dodatkowa zależność zewnętrzna | HIBP Pwned Passwords (k-anonimowość) przy rejestracji i zmianie hasła, fail-open świadomie opisany | P2 |
| SD06 | brak WebAuthn/passkeys (D6) | 2 | TOTP pokrywa MFA; passkeys to dużo kodu | WebAuthn jako drugi składnik i logowanie bez hasła | P3 |
| SD07 | CSRF bez tokenu synchronizującego (D4) | 2 | SameSite=Strict + Origin + JSON dają trzy warstwy | double-submit cookie z podpisem HMAC | P3 |
| SD08 | HS256 (klucz symetryczny) (D3) | 2 | jeden serwis podpisuje i weryfikuje | EdDSA/ES256 przy pojawieniu się drugiego serwisu weryfikującego | P3 |
| SD09 | brak usuwania konta przez użytkownika (RODO, art. 17) | 3 | konflikt z historią ofert i płatności | anonimizacja konta (e-mail, nazwa) z zachowaniem rekordów transakcji | P1 |
| SD10 | brak centralnego systemu logów i SIEM | 3 | logi w bazie i stdout wystarczają do projektu | Loki/ELK, reguły alertów, dashboard | P2 |
| SD11 | wypłaty dla hodowców poza systemem (brak Stripe Connect) | - | tryb testowy | Stripe Connect z KYC sprzedawców | P2 |
| SD12 | jedna VM, brak wysokiej dostępności (`11-scenariusz-wdrozenia.md`) | 4 | skala i koszt | druga instancja, zarządzany Postgres, load balancer | P2 |
| SD13 | brak kryptografii postkwantowej | 1 | zależna od TLS i bibliotek | śledzenie wsparcia PQC w Caddy/Go i Node | P3 |
| SD14 | brak skanów DAST i SAST w CI (poza lintem) | 3 | czas projektu | OWASP ZAP baseline, Semgrep/CodeQL w CI | P2 |
| SD15 | append-only dziennika tylko wobec roli aplikacji: właściciel i superuser mogą wyłączyć trigger albo zrobić `TRUNCATE` (CEO-13, ENG-27) | 3 | przejęcie serwera bazy to inny poziom ataku niż przejęcie aplikacji | wysyłka zdarzeń do zewnętrznego, niezmiennego magazynu (WORM, SIEM) | P2 |
| SD16 | retencja (zdarzenia 90 dni, sesje 30 dni, konta PENDING 7 dni) to skrypt poza aplikacją (`db/maintenance/retention.sql`), uruchamiany przez superusera; wpis cron opisany w `11` §7.2, niezainstalowany, bo nie ma serwera (CEO-13) | 2 | aplikacja nie powinna móc kasować dziennika | instalacja crona przy wdrożeniu, alarm przy braku przebiegu, rola konserwacyjna z `DELETE` tylko po dacie | P1 |
| SD17 | zwroty ręczne: `PAID_AFTER_EXPIRY` i spory obsługiwane w panelu Stripe (ENG-6) | 2 | rzadki przypadek, tryb testowy | automatyczny zwrot przez API Stripe po zdarzeniu z akceptacją admina | P2 |
| SD18 | tylko karty; metody opóźnione (BLIK, przelew) wyłączone (ENG-7) | 1 | `payment_status = unpaid` wymagałby obsługi `async_payment_*` | obsługa `checkout.session.async_payment_succeeded/failed` | P3 |
| SD19 | brak sufitu łącznego przedłużenia aukcji (ENG-32) | 2 | kroki przebicia rosną, limit kwoty i throttling kończą wojnę botów | kolumna `original_ends_at` i sufit np. 24 h | P3 |
| SD20 | odzyskanie konta admina po utracie MFA: `create-admin --reset-mfa` w kontenerze, bez zatwierdzenia przez drugą osobę (ENG-30, D6 p.11) | 2 | wymaga dostępu do serwera; zostawia `MFA_DISABLED` w dzienniku i e-mail do właściciela | zatwierdzenie przez drugiego admina | P3 |
| SD21 | brak listy zalogowanych urządzeń i zdalnego wylogowania (ENG-41) | 2 | zmiana hasła, reset i włączenie MFA unieważniają inne sesje | `GET/DELETE /account/sessions` | P2 (PROPOSED) |
| SD22 | liczniki throttlingu, limitów maili, WS i cache podpisanych URL w pamięci jednej instancji | 3 | jedna instancja backendu | Redis dla liczników przy skalowaniu (razem z SD02) | P1 |
| SD23 | ciasteczko wyzwania MFA można użyć kilka razy w ciągu 5 min (ENG-29) | 1 | próby liczy atomowa blokada konta (D33): najwyżej 5 ocenionych kodów w cyklu blokady, także przy równoległej serii z wielu IP | jednorazowy identyfikator wyzwania w bazie | P3 |
| SD24 | przekazanie gołębia po płatności poza systemem (DES-8) | - | poza zakresem projektu; wymiana danych stron to nowe PII | moduł wysyłki/odbioru z ujawnieniem danych dopiero po płatności | P3 |
| SD25 | agregacja zdarzeń bez uwierzytelnienia ogranicza wzrost dziennika, ale nie eliminuje go (ENG-13) | 2 | jeden wiersz na typ i IP na minutę | limit dzienny per IP + rotacja do archiwum | P3 |
| SD26 | lista popularnych haseł (SecLists 10k) ma tylko 10 wpisów o długości ≥ 12 znaków, więc przy minimum 12 znaków odsiewa niewiele (V16, E1) | 2 | długość 12+ sama w sobie wyklucza większość słownika; większa lista to większy obraz i nowy plik do analizy | lista 100k-1M przefiltrowana do ≥ 12 znaków albo HIBP (SD05) | P2 |
| SD27 | dolny próg 300 ms (D45) ukrywa różnicę czasu między istniejącym a nieistniejącym kontem tylko wtedy, gdy praca mieści się w progu; przy kolejce Argon2id albo wolnej bazie różnica wraca (CWE-208) | 1 | limity per IP utrudniają jednoczesne obciążenie i pomiar; atrapa Argon2id zmniejsza samą różnicę; pomiar w `12` §3.9 | alarm na czas odpowiedzi tych tras powyżej progu, osobna pula dla logowania | P3 |
| SD29 | build frontendu pobiera fonty z Google Fonts (`next/font/google`); bez dostępu do sieci obraz się nie zbuduje (E1, awaria DNS przy `/qa`) | 1 | fonty są wkompilowane w obraz i serwowane z naszej domeny, więc runtime i CSP ich nie dotyczą | fonty lokalne (`next/font/local`) z plikami w repo | P3 |
| SD30 | strona gościa wypisuje w konsoli dwa błędy 401 (`/auth/me`, `/auth/refresh`) przy każdym wejściu (ISSUE-003 z `/qa` E1) | 1 | tak działa sprawdzanie sesji przez `fetch`; nie ujawnia danych | sygnał „zalogowany” bez sekretu (np. ciasteczko bez `HttpOnly` z samą flagą) albo `204` zamiast `401` dla `/auth/me` gościa (zmiana kontraktu w `06`) | P3 |
| SD31 | znane podatności bez dostępnej aktualizacji (`10-komponenty-i-cve.md` §3.1, §4): obraz Caddy 2.11.9 zbudowany Go 1.27.3 (CVE-2026-97054, CVE-2026-97044; dostępność, w produkcji osiągalne z internetu bez logowania); 9 ostrzeżeń `pnpm audit` w narzędziach (CLI Prismy: mysql2, deepmerge-ts, effect; jest i eslint: glob, minimatch), z czego 4 `high` są jawnymi wyjątkami w `audit.ignore` (D43) | 4 (Caddy w produkcji), 2 (reszta) | nowszego obrazu Caddy nie ma, limitu ciała nie usuwamy; aplikacja nie jest wdrożona publicznie, a lokalnie port jest tylko na `127.0.0.1`; narzędzia nie trafiają do ścieżki żądania (są tylko w obrazie `migrate`), Prisma przypięta dla provenance | przed wdrożeniem: digest Caddy z Go ≥ 1.27.5 i `golang.org/x/net` ≥ 0.64.0 albo własne zbudowanie Caddy; później aktualizacja Prismy, jest i eslint, ponowny audyt i usunięcie wyjątków | P1 (Caddy), P2 (reszta) |
| SD32 | okno pierwszej konfiguracji MFA admina: między `create-admin` a pierwszym logowaniem kto zna hasło admina, ten podpina własny TOTP (D6 p.1 i p.13, wybór użytkownika z /office-hours E2) | 2 | hasło tylko ze stdin; admin loguje się zaraz po utworzeniu; e-mail `mfa-enabled` do właściciela; `--reset-mfa` odwraca przejęcie | jednorazowy kod konfiguracji wydany przez CLI albo WebAuthn | P2 |
| SD33 | szyfrowanie sekretu TOTP i HMAC kodów chronią przed odczytem bazy, nie przed zapisem: kto może pisać do `users`, ustawi `mfa_enabled = false` | 2 | rola aplikacji bez DDL, baza tylko w sieci `data`, kopie zapasowe poza zakresem | podpis stanu MFA kluczem spoza bazy (nadmiarowe przy tym modelu zagrożeń) | P3 |
| SD34 | ciasteczko wyzwania MFA (5 min) przeżywa reset hasła wykonany w tym czasie; drugi krok nadal wymaga kodu | 1 | `mfa/verify` sprawdza status konta i `mfa_enabled`; wyzwanie bez kodu nic nie daje | kolumna `password_changed_at` i porównanie z `iat` wyzwania (zmiana schematu) | P3 |
| SD35 | porażki step-upu liczą się do tego samego licznika co logowanie, a blokada ze step-upu unieważnia wszystkie sesje: obcy z 4 złymi logowaniami plus jedna pomyłka właściciela w `currentPassword` wylogowuje właściciela (/cso E2, obserwacja) | 1 | wymaga pomyłki ofiary w step-upie w oknie 15 min; skutek to wylogowanie i blokada 15 min, nie przejęcie; e-mail `account-locked` | osobne liczniki dla step-upu i logowania albo unieważnianie sesji tylko przy porażkach ze step-upu | P3 |
| SD36 | testy e2e na Windows padały natywnym błędem procesu Node (`0xC0000409`) (E2, /review); w E4 przyczyna zawężona: natywny dodatek (`sharp`, rzadziej `argon2`) ładowany w kontekście vm pliku Jest, który Jest potem niszczy, a proces działa dalej | 1 | dotyczy tylko środowiska testowego; od E4 T8 każdy plik e2e w świeżym procesie (`maxWorkers: 1` + `workerIdleMemoryLimit`), kolejność nadal szeregowa; 6/6 pełnych przebiegów zielonych | sprawdzić na CI na Linuksie, czy izolacja jest tam potrzebna | P3 |
| SD37 | awaria procesu między uploadem do storage a transakcją zapisu (`uploads.md` §1 etap 2-3) zostawia obiekty bez rekordów w `auction_photos`; to samo przy nieudanym usunięciu obiektu po commicie (/plan-eng-review E4) | 1 | bucket prywatny, klucze obiektów losowe (UUID), brak rekordu = brak podpisanego URL-a; błąd usunięcia logowany ze `storageKey` | zadanie okresowe porównujące listę obiektów bucketu z `auction_photos` i usuwające sieroty starsze niż godzina | P3 |
| SD38 | podpisany URL zdjęcia wydany przed blokadą aukcji albo konta działa do końca ważności (≤ 5 min, cache w procesie); D11 p.5 (/plan-eng-review E4) | 1 | URL znają tylko ci, którzy aukcję widzieli przed blokadą; ważność 5 min | serwowanie zdjęć przez backend (strumień z kontrolą `canViewAuction` przy każdym żądaniu) kosztem ruchu przez API | P3 |
| SD39 | dwa konta hodowców w zmowie mogą zająć oba miejsca uploadu, wysyłając ciało bardzo wolno; Caddy nie ma `read_body`, zostaje domyślny limit czasu żądania Node (założenie, niezmierzone) (/cso E4) | 1 | wymaga dwóch zatwierdzonych hodowców (wniosek + admin), limit 20 uploadów/h/konto; skutek to 503 dla nowych zdjęć, reszta aplikacji działa | `servers { timeouts { read_body } }` w Caddy z pomiarem na wolnym łączu, blokada kont przez admina | P3 |
| SD40 | `leave` i nieznane zdarzenia WebSocket nie mają limitu liczby, tylko rozmiar 1 KB i 20 połączeń na IP (/cso E5) | 1 | nie dotykają bazy ani innych klientów; koszt to parsowanie małej wiadomości | licznik wiadomości per IP w `RealtimeAdapter`, zamknięcie połączenia po przekroczeniu | P3 |
| SD41 | zgubiony webhook zostawia opłaconą płatność w `PENDING`: sesja `complete` blokuje wygaszenie i nowy checkout (409 `PAYMENT_PROCESSING`, D46), ale samej płatności nikt nie domyka (przegląd E6); ponad 100 takich płatności po terminie zajęłoby całą partię wygaszania | 2 | Stripe ponawia dostarczenie, a kupujący nie zapłaci drugi raz; zdarzenie można wysłać ponownie z panelu Stripe | uzgadnianie: odczyt sesji `complete` w harmonogramie i to samo sprawdzenie co w webhooku | P2 |
| SD42 | alerty `HIGH` pamiętają zgłoszone zdarzenia w procesie: restart może powtórzyć jeden alert, kilka instancji wyśle kopie, a przerwa backendu albo dostawcy poczty ponad 15 min pominie starsze zdarzenia (D41) | 1 | zdarzenia zostają w dzienniku i w panelu admina; jedna instancja | kolumna `alerted_at` w osobnej tabeli wysłanych alertów (dziennik jest append-only) | P3 |
| SD43 | ktoś zakłada konto na cudzy adres ze swoim hasłem, a właściciel adresu klika link weryfikacyjny: konto działa z hasłem tej osoby (D47) | 2 | e-mail mówi, że link aktywuje konto; właściciel odzyska je resetem hasła, o ile tamta osoba nie włączyła wcześniej MFA | hasło ustawiane dopiero na stronie z linku weryfikacyjnego | P2 |
| SD44 | każdą z trzech pul dziennego budżetu e-maili można wyczerpać: masową rejestracjami (nowe konta bez linku, brak ostrzeżeń o blokadzie), resetów prośbami dla istniejących kont, powiadomień z własnych potwierdzonych kont (jedno w około 10 h, 11 w godzinę); skutek trwa do północy UTC i nie przenosi się na inne pule (D48) | 2 | limit 3/min/IP i 3 resety na konto na 30 min; wszystko, co obcy wywoła bez logowania poza resetem potwierdzonego konta, jest w puli masowej; `EMAIL_SUPPRESSED` w dzienniku | CAPTCHA albo dowód pracy przy rejestracji po przekroczeniu progu | P2 |
| SD45 | kopia bazy powstaje raz na dobę, a jej brak nikogo nie alarmuje (D44 p.14, `11` §7.2, §7.3): po odtworzeniu przepadają oferty, rejestracje i płatności z ostatniej doby, a aukcje zakończone w tym czasie zamykają się z ofertami z kopii | 3 | jedna VM i skala projektu; zmiany bezpieczeństwa i płatności uzupełnia się ręcznie według `11` §7.3 | ciągła archiwizacja WAL (PITR), alarm przy braku nowej kopii, comiesięczne odtworzenie próbne | P1 |

## 2. Słabe strony i ograniczenia zabezpieczeń (do raportu)

Uzupełniane w trakcie implementacji: każde zabezpieczenie, które ma znane obejście albo działa tylko w części
przypadków, trafia tu z opisem. Przykłady planowane do opisania:
- `SameSite=Strict` nie chroni przed atakiem z poddomeny tej samej witryny (same-site ≠ same-origin) → dlatego
  dodatkowo Origin.
- Blokada konta po nieudanych próbach może być użyta do czasowego blokowania cudzych kont (T31).
- CSP nie chroni przed XSS, które nie wymaga skryptu (np. wstrzyknięcie znaczników bez JS); chroni przed nim
  escaping.
- Signed URL zdjęcia działa 5 minut także po zablokowaniu aukcji (okno 5 min).
- Pseudonimy licytujących są stałe w obrębie aukcji: wzorzec licytowania jednej osoby widać w historii.
- Dolny próg czasu odpowiedzi (300 ms) chroni przed rozróżnianiem kont po czasie tylko, gdy praca mieści się w progu (D45, SD27).
- Limit żądań dla IPv6 obejmuje całe /64, więc osoby w tej samej sieci dzielą limit (D49).
- Throttling per IP lokalnie widzi jeden IP bramy Dockera dla wszystkich przeglądarek; reguła `SUSPICIOUS_BID` (wspólny
  IP) lokalnie oznacza każdą ofertę (ENG-32, README).
- Okna agregacji zdarzeń (`ORIGIN_REJECTED`, `ACCESS_DENIED`, `LOGIN_FAILED` dla nieznanego e-maila) żyją w pamięci
  procesu: zwykłe zamknięcie zapisuje podsumowania, twarde zabicie (`SIGKILL`, OOM) je traci. Pierwsze zdarzenie
  z każdego IP jest zapisane od razu, więc sygnał ataku zostaje, ginie tylko licznik (F26, R2 w `design/auth.md`).
- Blokada konta po 5 złych hasłach odpowiada tym samym `401 Invalid email or password`; właściciel konta dowiaduje się
  o niej z e-maila, a nie z komunikatu przy logowaniu. To cena braku enumeracji (P21), drugą stroną jest T31.
- Sesja trwa bezwzględnie 7 dni od logowania; aktywny użytkownik i tak musi zalogować się ponownie po tygodniu
  (rotacja refresh tokenu nie przedłuża sesji, `design/auth.md` §9).
- `X-Forwarded-For` jest wiarygodny tylko dlatego, że backend nie jest osiągalny poza Caddy (D2, ENG-33); publikacja
  portu backendu złamałaby throttling i dziennik IP.
