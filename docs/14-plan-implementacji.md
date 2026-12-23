# 14 - Plan implementacji

Etapy budowy aplikacji w kolejności zależności. Każdy etap kończy się działającą, przetestowaną całością
i aktualną dokumentacją (Definition of Done: `CLAUDE.md` §7). Stan etapów: `state.md`.

## Cykl pracy w każdym etapie (gstack)

1. **Think/Plan**: przeczytaj `docs/design/<funkcja>.md`; jeśli etap zmienia projekt, popraw dokument i
   `decisions.md`; `/plan-eng-review` na dokumencie (dla etapów E1, E4, E5, E6 obowiązkowo).
2. **Build**: kod + testy negatywne z `12-weryfikacja.md`. W modułach bezpieczeństwa `/guard`.
3. **Review**: `/review`, a dla obszarów z `CLAUDE.md` §2 także `/cso`.
4. **Test**: unit + e2e; `/qa` dla etapów z UI.
5. **Docs**: statusy w `08`, `09`, `12`; fragmenty w `fragmenty-kodu.md`; `state.md`; `/document-release`.
6. **Ship**: commit (po kroku), push gałęzi i PR do `main` po zgodzie użytkownika.

## Etapy

| Etap | Zakres | Wynik | Design | Weryfikacja |
|---|---|---|---|---|
| **E0** Szkielet | pnpm workspace; `docker-compose.yml` (caddy, frontend, backend, postgres, migrate, profil `stripe`); `db/init` z rolami; Caddyfile; Dockerfile'e utwardzone; Nest: config z walidacją, pino z redakcją, helmet, filtr wyjątków z `requestId`, `ValidationPipe`, globalne guardy (szkielety), throttler, `trust proxy`, `/health`, Swagger dev; Prisma: pełny schemat z `05-baza-danych.md`, migracja grantów i triggera; Next: layout, paleta, `proxy.ts` z CSP, klient API; ESLint z regułami bezpieczeństwa; CI (lint, typecheck, test, audit, gitleaks, SBOM) | `docker compose up` daje działającą pustą aplikację pod `http://localhost:8080` | `design/ui.md`, `02-architektura.md` | V34, V36, V38, V39, V41, V44, V45 |
| **E1** Uwierzytelnianie | rejestracja, potwierdzenie e-maila, logowanie, refresh z rotacją, wylogowanie, reset hasła, polityka haseł, blokada konta, `security_events` dla auth, moduł `mail` | konto da się założyć i używać | `design/auth.md`, `design/notifications.md` | V06-V19, V35, V37 |
| **E2** MFA | setup/enable/disable TOTP, kody zapasowe, logowanie dwuetapowe, obowiązek dla admina, CLI `create-admin` | admin loguje się z MFA | `design/auth.md` §MFA | V20, V21 |
| **E3** RBAC i konto | `RolesGuard`, `@Roles`, profil, zmiana hasła, wniosek hodowcy, admin: użytkownicy i wnioski | hodowca zatwierdzony przez admina | `design/admin.md`, `04-rbac.md` | V01-V05, V08 |
| **E4** Aukcje | katalog z filtrami, szczegóły, tworzenie, edycja do pierwszej oferty, anulowanie, historia zmian, zdjęcia (Supabase + sharp + signed URL) | hodowca wystawia gołębia ze zdjęciami | `design/auctions.md`, `design/uploads.md` | V03, V29-V33 |
| **E5** Licytacja | składanie ofert (transakcja, reguły, anti-sniping), gateway WS, historia ofert, e-mail o przebiciu, wykrywanie podejrzanych ofert | licytacja na żywo w dwóch przeglądarkach | `design/bidding.md` | V22-V24, V42 |
| **E6** Zakończenie i płatność | harmonogram zamykania i wygasania, e-maile wyniku, checkout Stripe, webhook, idempotencja, strona „moje wygrane” | pełny cykl aukcji z płatnością testową | `design/payments.md` | V25-V28 |
| **E7** Moderacja i dziennik | zgłoszenia, blokowanie aukcji, rozpatrywanie zgłoszeń, przegląd dziennika, alerty e-mail `HIGH` | panel admina kompletny | `design/admin.md` | V37, V40 |
| **E8** Utwardzenie i weryfikacja | przejście całej macierzy `12-weryfikacja.md`, `/cso` na całym repo, analiza CVE (`10`), `/qa` całej aplikacji, poprawki | zielona macierz, wypełniony `10` | - | wszystkie |
| **E9** Raport i obrona | `raport.md` → `.docx`, diagramy do PNG, fragmenty kodu z odnośnikami do GitHuba, podział prac, przegląd całości | raport gotowy do oddania | `raport.md` | - |

## Zależności między etapami

```mermaid
flowchart LR
    E0 --> E1 --> E2
    E1 --> E3 --> E4 --> E5 --> E6 --> E7 --> E8 --> E9
    E2 --> E3
```

## Proponowany podział prac (do decyzji zespołu)

PDF §8 i §10: każdy członek uczestniczy w zabezpieczeniach i musi umieć szczegółowo omówić swoje rozwiązania;
historia commitów ma pokazywać wkład. Propozycja podziału po obszarach bezpieczeństwa (każdy robi backend
i frontend swojego obszaru):

| Osoba | Obszar | Etapy | Kategorie OWASP do obrony |
|---|---|---|---|
| A | uwierzytelnianie, sesje, MFA, reset hasła, polityka haseł | E1, E2 | A04, A07 |
| B | aukcje, licytacja, współbieżność, WebSocket, upload zdjęć | E4, E5 | A05, A06, A10 |
| C | RBAC, admin, płatności i webhook, dziennik i alerty, infrastruktura i wdrożenie | E0, E3, E6, E7 | A01, A02, A03, A08, A09 |

E8 i E9 wspólnie.
