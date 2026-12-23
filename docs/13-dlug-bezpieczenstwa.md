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
