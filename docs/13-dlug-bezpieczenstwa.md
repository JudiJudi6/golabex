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
| SD16 | retencja (zdarzenia 90 dni, sesje 30 dni, konta PENDING 7 dni) to skrypt uruchamiany ręcznie (CEO-13) | 2 | aplikacja nie powinna móc kasować dziennika | zadanie cron poza aplikacją, rolą konserwacyjną z `DELETE` tylko po dacie | P1 |
| SD17 | zwroty ręczne: `PAID_AFTER_EXPIRY` i spory obsługiwane w panelu Stripe (ENG-6) | 2 | rzadki przypadek, tryb testowy | automatyczny zwrot przez API Stripe po zdarzeniu z akceptacją admina | P2 |
| SD18 | tylko karty; metody opóźnione (BLIK, przelew) wyłączone (ENG-7) | 1 | `payment_status = unpaid` wymagałby obsługi `async_payment_*` | obsługa `checkout.session.async_payment_succeeded/failed` | P3 |
| SD19 | brak sufitu łącznego przedłużenia aukcji (ENG-32) | 2 | kroki przebicia rosną, limit kwoty i throttling kończą wojnę botów | kolumna `original_ends_at` i sufit np. 24 h | P3 |
| SD20 | odzyskiwanie konta admina tylko przez SQL superusera (ENG-30) | 2 | rzadka czynność, brak nowego kodu do obrony | CLI `reset-admin-mfa` z drugim adminem jako zatwierdzającym | P3 |
| SD21 | brak listy zalogowanych urządzeń i zdalnego wylogowania (ENG-41) | 2 | zmiana hasła, reset i włączenie MFA unieważniają inne sesje | `GET/DELETE /account/sessions` | P2 (PROPOSED) |
| SD22 | liczniki throttlingu, limitów maili, WS i cache podpisanych URL w pamięci jednej instancji | 3 | jedna instancja backendu | Redis dla liczników przy skalowaniu (razem z SD02) | P1 |
| SD23 | ciasteczko wyzwania MFA można użyć kilka razy w ciągu 5 min (ENG-29) | 1 | próby i tak liczy licznik blokady | jednorazowy identyfikator wyzwania w bazie | P3 |
| SD24 | przekazanie gołębia po płatności poza systemem (DES-8) | - | poza zakresem projektu; wymiana danych stron to nowe PII | moduł wysyłki/odbioru z ujawnieniem danych dopiero po płatności | P3 |
| SD25 | agregacja zdarzeń bez uwierzytelnienia ogranicza wzrost dziennika, ale nie eliminuje go (ENG-13) | 2 | jeden wiersz na typ i IP na minutę | limit dzienny per IP + rotacja do archiwum | P3 |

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
- Rejestracja na istniejący e-mail liczy Argon2id i nie czeka na e-mail, ale ścieżka nowego konta robi dodatkowy
  zapis do bazy; różnica czasu jest mała, lecz mierzalna przy wielu próbach (ENG-10, `09`).
- Throttling per IP lokalnie widzi jeden IP bramy Dockera dla wszystkich przeglądarek; reguła `SUSPICIOUS_BID` (wspólny
  IP) lokalnie oznacza każdą ofertę (ENG-32, README).
- `X-Forwarded-For` jest wiarygodny tylko dlatego, że backend nie jest osiągalny poza Caddy (D2, ENG-33); publikacja
  portu backendu złamałaby throttling i dziennik IP.
