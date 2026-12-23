# Fragmenty kodu do raportu i obrony

Wymaganie: PDF §9 („Wybrane rozwiązania programistyczne i konfiguracyjne należy zilustrować fragmentami kodu
lub wskazać ich dokładne miejsce w repozytorium GitHub … wyjaśnić ich działanie i znaczenie dla bezpieczeństwa”)
i §10 (wskazanie kodu na obronie, wyjaśnienie mechanizmów bibliotek i frameworków).

## Jak prowadzić ten plik

1. Wpis powstaje, gdy powstaje ważny fragment (zabezpieczenie z `08-owasp-top10.md` albo pułapka z
   `09-katalog-podatnosci.md`). Zmiana kodu = aktualizacja zakresu wierszy w tej samej turze.
2. Format wpisu:
   - **ID i tytuł** (`F01 - Weryfikacja podpisu webhooka Stripe`)
   - **Plik i wiersze**: `backend/src/payments/stripe-webhook.controller.ts:L12-L40` (po utworzeniu repo:
     pełny link do GitHuba z hashem commita, żeby wiersze się nie przesunęły)
   - **Fragment** (najkrótszy, który pokazuje mechanizm)
   - **Co robi**: 2-4 zdania
   - **Dlaczego ważne dla bezpieczeństwa GołąbEx**: zagrożenie (T..), kategoria OWASP, decyzja (D..)
   - **Mechanizm biblioteki**: co robi za nas framework/biblioteka i co musimy wiedzieć o jego działaniu
     (PDF §4: „Autorzy powinni rozumieć działanie zastosowanych rozwiązań, również tych udostępnianych przez
     biblioteki i frameworki”)
   - **Test**: nazwa testu z `12-weryfikacja.md`
   - **Autor**: członek zespołu (do podziału prac i obrony)
3. Na koniec wybieramy do raportu ok. 15-20 najważniejszych; reszta zostaje jako materiał na obronę.

## Planowane wpisy

| ID | Fragment | Plik (docelowo) | Etap |
|---|---|---|---|
| F01 | walidacja konfiguracji przy starcie | `backend/src/config/app-config.ts`, `backend/src/main.ts` | E0 |
| F02 | globalne guardy i `@Public()` | `backend/src/app.module.ts`, `backend/src/common/auth/*` | E0/E1 |
| F03 | globalny filtr wyjątków z `requestId` | `backend/src/common/errors/all-exceptions.filter.ts` | E0 |
| F04 | redakcja logów pino | `backend/src/common/logging/logger.options.ts` | E0 |
| F05 | CSP z nonce | `frontend/proxy.ts` | E0 |
| F06 | role bazy i trigger append-only | `db/init/01-roles.sh`, migracja `grants` | E0 |
| F07 | utwardzenie kontenerów i segmentacja sieci | `docker-compose.yml`, `backend/Dockerfile`, `caddy/Caddyfile` | E0 |
| F08 | Argon2id i weryfikacja w czasie stałym | `backend/src/auth/password.service.ts` | E1 |
| F09 | ciasteczka sesji | `backend/src/auth/session-cookies.ts` | E1 |
| F10 | JwtAuthGuard z sesją z bazy | `backend/src/common/auth/jwt-auth.guard.ts` | E1 |
| F11 | rotacja refresh i wykrywanie reuse | `backend/src/auth/sessions.service.ts` | E1 |
| F12 | OriginGuard (CSRF) | `backend/src/common/auth/origin.guard.ts` | E1 |
| F13 | tokeny e-mail (generowanie, hash, jednorazowość) | `backend/src/auth/email-tokens.service.ts` | E1 |
| F14 | szyfrowanie sekretu TOTP AES-256-GCM | `backend/src/auth/mfa-crypto.ts` | E2 |
| F15 | weryfikacja TOTP z ochroną przed powtórzeniem | `backend/src/auth/mfa.service.ts` | E2 |
| F16 | warunek właściciela w zapytaniu | `backend/src/auctions/auctions.service.ts` | E4 |
| F17 | upload: sygnatura bajtów i przekodowanie sharp | `backend/src/storage/image-processor.ts` | E4 |
| F18 | składanie oferty w transakcji z `FOR UPDATE` | `backend/src/bids/bids.service.ts` | E5 |
| F19 | reguły licytacji i anti-sniping | `backend/src/bids/bid-rules.ts` | E5 |
| F20 | gateway WS tylko do odczytu | `backend/src/bids/auctions.gateway.ts` | E5 |
| F21 | checkout z kwotą z bazy | `backend/src/payments/payments.service.ts` | E6 |
| F22 | webhook: podpis, idempotencja, kontrola kwoty | `backend/src/payments/stripe-webhook.controller.ts` | E6 |
| F23 | zamykanie aukcji idempotentne | `backend/src/scheduler/close-auctions.task.ts` | E6 |
| F24 | zapis zdarzeń bezpieczeństwa i alerty | `backend/src/security-events/*` | E7 |

## Wpisy

(brak: kod jeszcze nie powstał)
