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
| **E0a** Szkielet (spike CSP najpierw) | pnpm workspace z przypiętym pnpm/Node; `scripts/init-env.mjs`; `docker-compose.yml` (caddy, frontend, backend, postgres, migrate, mailpit, profil `stripe`; sieci `edge`/`data`/`mail`; kolejność startu) + `docker-compose.override.example.yml`; `db/init` z rolami i bazami test/shadow; Caddyfile z limitami per ścieżka; Dockerfile'e utwardzone; Nest: config z walidacją `CONFIG_INVALID`, pino z redakcją, helmet, filtr wyjątków z `requestId` i rejestrem `ErrorCode`, middleware 415, `ValidationPipe`, globalne guardy w kolejności D14 (`IpThrottlerGuard` → `OriginGuard` → `JwtAuthGuard`, który bez sesji odrzuca wszystko poza `@Public()`), throttler (`runAfterCommit` i moduł `mail` przeniesione do E1, `RolesGuard` do E3: powstają razem z pierwszym użyciem, bez martwego kodu), `/health`, Swagger dev; Prisma: **pełny, zamrożony schemat z `05`**, migracje rozszerzeń, grantów i triggera; Next: build produkcyjny, layout, paleta, IBM Plex, `proxy.ts` z CSP (nonce dla skryptów i stylów), własne strony 404 i błędów (D18 p.5); `AuthProvider`, klient API i `codeToMessage` przeniesione do E1 (pierwszy ekran, który ich używa); ESLint z regułami bezpieczeństwa; harness e2e; README ścieżka startowa | `docker compose up` daje działającą pustą aplikację pod `http://localhost:8080`; e2e działa na `golabex_test` | `design/ui.md`, `02-architektura.md`, D2, D18, D19, D25, D32 | V34, V36, V38, V39, V41, V44, VE14, VE15, VE17, VX01, VX02, VX05, VX06, VX09, VX11, VX12 |
| **E0b** CI i łańcuch dostaw | GitHub Actions (przypięte po SHA, `permissions: contents: read`): lint, typecheck, unit, e2e z Postgresem i krokiem ról, `pnpm audit`, gitleaks, SBOM CycloneDX, kroki zakazów (VX05, VX06), Dependabot | zielone CI na PR | D21 | V45, VX05 |
| **E1** Uwierzytelnianie | frontend: klient API, `codeToMessage` (test zgodności z `ErrorCode`, VX09), `AuthProvider`, ekrany logowania i rejestracji; rejestracja, potwierdzenie e-maila, logowanie, refresh z rotacją, wylogowanie, reset hasła, polityka haseł, blokada konta, `security_events` dla auth (w tym `ORIGIN_REJECTED` z `OriginGuard`), moduł `mail` (transporty resend/mailpit), `runAfterCommit` | konto da się założyć i używać | `design/auth.md`, `design/notifications.md` | V06-V19, V35, V37 |
| **E2** MFA | setup/enable/disable TOTP (z `currentPassword`, błędy liczone do blokady), kody zapasowe HMAC, logowanie dwuetapowe (licznik zerowany po `mfa/verify`), `LockoutService`, e-maile o zmianach MFA, CLI `create-admin` z `--reset-mfa`, ekrany `/login/mfa` i `/account/security`; obowiązek dla admina w E2 tylko jako przekierowanie w UI (serwer: E3) | admin z `create-admin` konfiguruje TOTP i loguje się z kodem | `design/auth.md` §4.2-§4.10 | V20 (część E2), V21, VE03, VE04, VE12, VE25-VE28 |
| **E3** RBAC i konto | `RolesGuard` z regułą MFA dla `ADMIN` i jawnymi wyjątkami (D6 p.8, D34), `@Roles` na każdej trasie chronionej (także E1/E2), profil, zmiana hasła (`StepUpService`), wniosek hodowcy, admin: użytkownicy (block/unblock: status, sesje, e-mail) i wnioski, `seed-dev` część kont; zadania T1-T12 w `design/admin.md` §7 | hodowca zatwierdzony przez admina | `design/admin.md`, `04-rbac.md` | V01-V05, V08, V20 (admin bez MFA → 403), VE31-VE34, VX03, VX16 |
| **E4** Aukcje | katalog z filtrami, szczegóły, szkic (DRAFT) i publikacja, edycja do pierwszej oferty, anulowanie, historia zmian, `canViewAuction`, zdjęcia (Supabase + sharp + signed URL z cache, wszystko albo nic), `seed-dev` część aukcji, blokada użytkownika blokuje jego aktywne aukcje w tej samej transakcji (`design/admin.md` §2) | hodowca wystawia gołębia ze zdjęciami | `design/auctions.md`, `design/uploads.md` | V03, V29-V33 |
| **E5** Licytacja | składanie ofert (transakcja, czas po blokadzie, reguły, anti-sniping, lock timeout), moduł `realtime` (gateway WS z limitami i ack), historia ofert, e-mail o przebiciu, wykrywanie podejrzanych ofert, `seed-dev --ending-in` | licytacja na żywo w dwóch przeglądarkach | `design/bidding.md` | V22-V24, V42 |
| **E6** Zakończenie i płatność | harmonogram zamykania (SKIP LOCKED, reentrancja) i wygasania (`sessions.expire`), e-maile wyniku, checkout Stripe (`payment_checkout_sessions`, tylko karty), webhook, idempotencja, `PAID_AFTER_EXPIRY`, strona „moje wygrane” i baner płatności, `seed-dev` część płatności, blokada użytkownika wygasza jego płatności `PENDING` (`sessions.expire`, ENG-31) | pełny cykl aukcji z płatnością testową | `design/payments.md` | V25-V28 |
| **E7** Moderacja i dziennik | zgłoszenia, blokowanie aukcji, rozpatrywanie zgłoszeń, przegląd dziennika, alerty e-mail `HIGH` | panel admina kompletny | `design/admin.md` | V37, V40 |
| **E8** Utwardzenie i weryfikacja | przejście całej macierzy `12-weryfikacja.md`, `/cso` na całym repo, analiza CVE (`10`), `/qa` całej aplikacji, `docker-compose.prod.yml` i aktualizacja `11`, drugi pomiar TTHW na maszynie obrony, poprawki | zielona macierz, wypełniony `10` | - | wszystkie |
| **E9** Raport i obrona | `raport.md` → `.docx`, diagramy do PNG, fragmenty kodu z odnośnikami do GitHuba, podział prac, domknięcie `docs/scenariusz-obrony.md` (rośnie od E1), przegląd całości | raport gotowy do oddania | `raport.md` | - |

## Zależności między etapami

Po E0a (schemat zamrożony) i E1 (konta) prace idą trzema torami; dane do pracy na torach daje `seed-dev`, więc
tor nie czeka na cudzy etap (CEO-8). Korekta z przeglądu Eng: E6 zależy od E5 (oferty, zwycięzca, moduł `realtime`).

```mermaid
flowchart LR
    E0a --> E1
    E0a --> E0b
    E1 --> E2
    E1 --> E3
    E1 --> E4 --> E5
    E3 --> E6
    E5 --> E6 --> E7 --> E8 --> E9
    E2 --> E8
    E0b --> E8
```

| Tor | Etapy | Uwagi |
|---|---|---|
| A | E2 MFA | niezależny od aukcji |
| B | E4 aukcje → E5 licytacja | konta hodowców z `seed-dev` |
| C | E3 RBAC/admin → (po E5) E6 płatności → E7 moderacja | aukcje `AWAITING_PAYMENT` z `seed-dev` do pracy nad E6 UI |
| - | E0b CI | równolegle z E1-E3 |

## Poziomy zakresu i awaryjna linia cięcia (CEO-7)

Termin oddania nie jest jeszcze znany (`state.md` → Czeka na użytkownika). Nic nie wycinamy teraz; linia cięcia
działa dopiero po poznaniu terminu. E8 jest buforem czasowym: każdy etap zamyka się dopiero z zielonymi wierszami
V swojego zakresu.

| Poziom | Zakres | Status zastępczy, gdy zabraknie czasu |
|---|---|---|
| 1 (zawsze, demonstrowany na obronie) | auth i sesje, CSRF, RBAC/IDOR, współbieżność ofert, integralność webhooka, upload, CSP, dziennik zdarzeń | - (nie podlega cięciu) |
| 2 (w tej kolejności, jak pozwala termin) | MFA dla nie-adminów; wykrywanie podejrzanych ofert; `auction_revisions`; alerty e-mail `HIGH`; skrypt retencji | `DŁUG`/`PROPOSED` w `13`, `08`, `09` z uzasadnieniem (np. „MFA tylko dla admina”) |
| 3 (awaryjna linia cięcia) | element poziomu 2, którego nie zdążymy zbudować | jawny status zamiast cichego braku |

## Proponowany podział prac (do decyzji zespołu)

PDF §8 i §10: każdy członek uczestniczy w zabezpieczeniach i musi umieć szczegółowo omówić swoje rozwiązania;
historia commitów ma pokazywać wkład. Propozycja podziału po obszarach bezpieczeństwa (każdy robi backend
i frontend swojego obszaru):

| Osoba | Obszar | Etapy | Kategorie OWASP do obrony |
|---|---|---|---|
| A | uwierzytelnianie, sesje, MFA, reset hasła, polityka haseł | E1, E2 | A04, A07 |
| B | aukcje, licytacja, współbieżność, WebSocket, upload zdjęć | E4, E5 | A05, A06, A10 |
| C | RBAC, admin, płatności i webhook, dziennik i alerty, infrastruktura i wdrożenie | E0a, E0b, E3, E6, E7 | A01, A02, A03, A08, A09 |

E8 i E9 wspólnie. Każdy członek prowadzi sesje i commituje w swoim obszarze; przed commitem etapu właściciel
obszaru przechodzi przez diff i umie go wyjaśnić (CLAUDE.md §7, CEO-10). Każdy dopisuje swoje zabezpieczenia do
`docs/scenariusz-obrony.md` od E1 (CEO-4, CEO-9).
