# state.md

Stan projektu w jednym miejscu: co działa, co jest w toku, co jest następne i co czeka na użytkownika.
Czytaj przed `CLAUDE.md` i resztą `docs/`. Sesja startująca tylko z `CLAUDE.md` + `docs/` + tego pliku ma podjąć
następny krok bez pytania o cokolwiek; jeśli nie może, ten plik jest niekompletny.

## Jak prowadzić ten plik

1. **Stan, nie dziennik.** Tu jest to, co jest prawdą teraz. Uzasadnienia idą do `decisions.md`, opisy działania
   do `docs/`, historia jest w gicie.
2. **Sekcje są stałe i w tej kolejności.** Nowa sprawa trafia do istniejącej sekcji.
3. **Zastępuj, nie dopisuj.** Gdy coś się kończy, jego wiersz z „W toku” znika, a w „Ostatnio zrobione” zostaje
   jeden wiersz (data, co). „Ostatnio zrobione” trzyma najwyżej 15 wierszy.
4. **„Gdzie jesteśmy”** najwyżej 10 linii, tylko dzisiejsza sytuacja.
5. **„Następny krok”** to jeden konkretny krok (co, gdzie, czym sprawdzić), który nowa sesja może zacząć od razu.
6. **„Czeka na użytkownika”**: decyzje i dane, których agent nie poda sam. Po decyzji wiersz znika, decyzja idzie
   do `decisions.md`.
7. **„Znane problemy”** tylko otwarte; naprawione usuwasz.
8. **„Etapy”** odzwierciedla `14-plan-implementacji.md`; status zmieniasz po zamknięciu etapu (DoD z `CLAUDE.md` §7).
9. **„Mapa repo”** zmieniasz, gdy moduł powstaje albo znika.
10. **Aktualizacja w tej samej turze**, w której coś się zmieniło.

## Gdzie jesteśmy

Etap projektowy zakończony w wersji roboczej (2026-12-23): komplet dokumentacji wymaganej przez PDF §3
(opis, architektura z granicami zaufania, przypadki użycia UML, RBAC, baza z klasyfikacją danych, REST API,
model zagrożeń z oceną ryzyka), analiza OWASP Top 10:2025 (statusy `PLAN`), katalog 40 pułapek, macierz
45 weryfikacji, scenariusz wdrożenia, dług bezpieczeństwa, 30 decyzji (D1-D30), projekty funkcji w `design/`.
Kodu jeszcze nie ma. Repozytorium GitHub jeszcze nie istnieje (folder nie jest repozytorium gita).
`.env` utworzony z wygenerowanymi lokalnie sekretami (hasła ról bazy, JWT, klucz MFA); klucze usług puste.

## W toku

| Sprawa | Gdzie | Stan | Dalej |
|---|---|---|---|
| Przegląd planu przez użytkownika | `docs/` | czeka | po akceptacji: `/autoplan` na planie, potem E0 |

## Następny krok

1. Użytkownik przegląda plan (`docs/decisions.md`, `docs/14-plan-implementacji.md`) i odpowiada na sprawy
   z „Czeka na użytkownika”.
2. `/autoplan` (CEO + design + eng review) na `docs/14-plan-implementacji.md` z kontekstem `docs/decisions.md`;
   wnioski → poprawki w `decisions.md` / `design/`.
3. **E0 Szkielet** wg `14-plan-implementacji.md`: zacznij od `pnpm-workspace.yaml` (z `minimumReleaseAge`
   i listą pakietów z dozwolonymi skryptami instalacyjnymi, D21; klucze konfiguracji pnpm 12 sprawdzić
   w dokumentacji pnpm), potem `docker-compose.yml` + `db/init/01-roles.sh` + `caddy/Caddyfile`. Sprawdzenie:
   `docker compose up --build` → `http://localhost:8080/api/v1/health` zwraca `{"status":"ok"}`.

## Czeka na użytkownika

| Sprawa | Opcje / co potrzebne | Od |
|---|---|---|
| Link do repozytorium GitHub | utworzyć repo (prywatne + dostęp prowadzącego albo publiczne); wtedy `git init`, pierwszy commit dokumentacji, ochrona gałęzi `main` | 2026-12-23 |
| Podział prac w zespole | propozycja w `14-plan-implementacji.md` (A: auth/MFA, B: aukcje/licytacja/upload, C: RBAC/admin/płatności/logi/infra) albo inny; potrzebne też: kto commituje którą część (historia ma pokazywać wkład, PDF §8) | 2026-12-23 |
| Klucz Stripe (test) | `STRIPE_SECRET_KEY=sk_test_…` w `.env`; potrzebny od E6 | 2026-12-23 |
| Sekret webhooka Stripe | `STRIPE_WEBHOOK_SECRET=whsec_…` z logu kontenera `stripe` (pojawi się w E6) | 2026-12-23 |
| Resend | `RESEND_API_KEY`, `MAIL_FROM` (`onboarding@resend.dev` bez własnej domeny), `SECURITY_ALERT_EMAIL` (adres właściciela konta Resend); potrzebne od E1 | 2026-12-23 |
| Supabase | projekt, **prywatny** bucket `pigeon-photos` (limit 5 MB, typ `image/webp`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; potrzebne od E4 | 2026-12-23 |

## Znane problemy

| Problem | Skutek | Od |
|---|---|---|
| Lista CVE w `10-komponenty-i-cve.md` §3 to kandydaci z wiedzy o historii komponentów, niepotwierdzeni w GHSA/NVD | nie można ich cytować w raporcie bez weryfikacji | 2026-12-23 |
| `prisma` 8.0.1 i `@prisma/client` 7.10.1 w rejestrze npm mają różne linie wersji | przy scaffoldzie ustalić zgodną parę i sposób konfiguracji (adapter `pg`) | 2026-12-23 |
| Ciasteczka `Secure` na `http://localhost` nie działają w Safari (D3) | lokalnie używać Chrome/Firefox/Edge | 2026-12-23 |

## Etapy

| Etap | Status | Data |
|---|---|---|
| Projekt (dokumentacja PDF §3, OWASP, decyzje) | ZROBIONE (wersja robocza, przed przeglądem) | 2026-12-23 |
| E0 Szkielet | - | |
| E1 Uwierzytelnianie | - | |
| E2 MFA | - | |
| E3 RBAC i konto | - | |
| E4 Aukcje i zdjęcia | - | |
| E5 Licytacja | - | |
| E6 Zakończenie i płatność | - | |
| E7 Moderacja i dziennik | - | |
| E8 Utwardzenie i weryfikacja | - | |
| E9 Raport i obrona | - | |

## Ostatnio zrobione

| Data | Co |
|---|---|
| 2026-12-23 | dokumentacja projektowa (`docs/01`-`14`, `design/`, `zrodla/`), `CLAUDE.md`, `README.md`, `.env.example`, `.env` z sekretami lokalnymi |
| 2026-12-23 | decyzje użytkownika: MFA obowiązkowe dla admina i opcjonalne dla reszty (D6), UI po angielsku (D7), przebicie + anti-sniping (D8), prywatny bucket + signed URL (D11) |

## Mapa repo

| Ścieżka | Co tu jest |
|---|---|
| `CLAUDE.md` | zasady pracy agenta |
| `README.md` | uruchomienie i konfiguracja |
| `.env.example` | lista zmiennych bez wartości |
| `docs/` | dokumentacja projektowa, analiza bezpieczeństwa, raport roboczy |
| `docs/design/` | projekty funkcji: `auth`, `auctions`, `bidding`, `payments`, `uploads`, `notifications`, `admin`, `ui` |
| `docs/diagrams/` | źródła PlantUML (`przypadki-uzycia.puml`) |
| `docs/zrodla/` | streszczenia OWASP Top 10:2025, API Top 10, ASVS 5.0 |
| `BAW_zadanie_projektowe.pdf`, `GołąbEx_opis_projektu.docx` | treść zadania i opis tematu |
| `backend/`, `frontend/`, `db/`, `caddy/` | powstaną w E0 |
