# GołąbEx

Bezpieczna platforma aukcji gołębi. Projekt z przedmiotu *Bezpieczeństwo aplikacji webowych*.
Zespół: Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik.

Stack: Next.js, NestJS, PostgreSQL + Prisma, Socket.IO, Caddy, Docker Compose. Integracje: Stripe (tryb testowy),
Resend, Supabase Storage. Dokumentacja projektowa i analiza bezpieczeństwa: [`docs/`](docs/), stan prac:
[`docs/state.md`](docs/state.md).

> Status: etapy E0a (szkielet), E1 (uwierzytelnianie), E2 (MFA), E3 (RBAC i konto) i E4 (aukcje i zdjęcia) zamknięte,
> następny E5 (licytacja). Działa rejestracja z potwierdzeniem e-maila, logowanie z blokadą konta, rotacja sesji, wylogowanie, reset
> hasła, MFA (TOTP i kody zapasowe) z logowaniem dwuetapowym, konto admina z CLI, role z wymuszeniem MFA admina na
> serwerze, profil i zmiana hasła, wniosek o rolę hodowcy oraz panel admina (użytkownicy, wnioski, aukcje), katalog
> z filtrami, wystawianie i edycja aukcji ze zdjęciami; e-maile lokalnie trafiają do Mailpit.
> Funkcje dochodzą etapami według `docs/14-plan-implementacji.md`.

## Wymagania

- Docker Desktop (Docker Engine 27+, Compose 2.32+), uruchomiony
- Node.js 24 (`.nvmrc`) i corepack (`corepack enable`), który sam pobierze pnpm 12 z pola `packageManager`

## Pierwsze uruchomienie

```bash
pnpm env:init
docker compose up -d --build
curl http://localhost:8080/api/v1/health
```

Czas do pierwszego działania (TTHW, pomiar 2026-12-23 na czystym klonie, build bez cache, obrazy bazowe już pobrane):
ok. 3 min. Pierwsze pobranie obrazów bazowych dokłada kilka minut zależnie od łącza.

`pnpm env:init` tworzy `.env` z `.env.example` i generuje lokalne sekrety (hasła ról bazy, sekret JWT, klucz MFA,
hasło kont demo). Nie nadpisuje istniejących wartości i nie wypisuje sekretów, tylko nazwy zmiennych, które nadal
musisz uzupełnić sam. `.env` nigdy nie trafia do repozytorium ani do obrazów Dockera.

| Adres | Co |
|---|---|
| http://localhost:8080 | aplikacja (frontend i API przez Caddy) |
| http://localhost:8080/api/docs | dokumentacja API (tylko poza produkcją) |
| http://127.0.0.1:8025 | Mailpit: e-maile wysłane lokalnie |

Kolejność startu: `postgres` (zdrowy) → `migrate` (`prisma migrate deploy` jako `golabex_migrator`) → `backend`
i `frontend` (zdrowe) → `caddy`.

## Pierwsze konto

1. http://localhost:8080/register: e-mail (dowolny, np. `ja@example.test`), nazwa, hasło min. 12 znaków.
2. http://127.0.0.1:8025 (Mailpit): otwórz „Confirm your GolabEx email address” i kliknij link.
3. http://localhost:8080/login. Po 5 nieudanych próbach w 15 min konto jest zablokowane na 15 min (`docs/design/auth.md`).

MFA włączasz w http://localhost:8080/account/security: hasło, kod QR do aplikacji uwierzytelniającej (np. Aegis albo
Google Authenticator), 6-cyfrowy kod, potem 10 kodów zapasowych pokazanych jeden raz (Copy albo Download .txt). Przy
kolejnym logowaniu po haśle pojawia się `/login/mfa`: kod z aplikacji albo jeden kod zapasowy (każdy działa raz).
Złe kody MFA liczą się do tej samej blokady konta co złe hasła (D33). Wyłączenie MFA wymaga hasła i kodu.

„Forgot password?” działa tak samo: link resetu przychodzi do Mailpit i jest ważny 30 min. Na jeden adres idą
najwyżej 3 e-maile weryfikacyjne i 3 resetu na godzinę (D22).

## Konto administratora

Admina nie da się zarejestrować przez stronę. Tworzy go polecenie w kontenerze backendu, hasło wpisujesz dwa razy
(nie jest widoczne i nie trafia do historii powłoki). Bez terminala (`docker compose exec -T`) hasło jest czytane
jednorazowo ze standardowego wejścia, np. z menedżera haseł przez potok:

```bash
docker compose exec backend node dist/cli/create-admin.js --email admin@example.test
```

Konto jest od razu aktywne. Po pierwszym logowaniu aplikacja przekierowuje admina do `/account/security?setup=required`
i do czasu włączenia MFA pokazuje tylko tę stronę; admin nie może wyłączyć MFA. Serwer odpowiada `403 MFA_REQUIRED` na
każdą trasę poza `/auth/me`, wylogowaniem i konfiguracją MFA, dopóki sesja admina nie przejdzie MFA (E3, `RolesGuard`). Istniejący e-mail kończy się błędem bez zmian w koncie. Gdy admin straci telefon i kody zapasowe:

```bash
docker compose exec backend node dist/cli/create-admin.js --email admin@example.test --reset-mfa
```

To wyłącza MFA i wylogowuje wszystkie sesje konta (dowolnej roli); przy następnym logowaniu MFA trzeba skonfigurować
od nowa. Dla konta bez włączonego MFA polecenie kończy się błędem i niczego nie zmienia. Skrót: `pnpm cli:create-admin
--email admin@example.test`.

## Dane demonstracyjne (`seed-dev`)

Po utworzeniu admina można dodać konta demo (tylko przy `NODE_ENV=development` albo `test`):

```bash
pnpm cli:seed-dev
```

Tworzy `buyer1@example.test`, `buyer2@example.test` (kupujący) i `breeder1@example.test` (hodowca przez zatwierdzony
wniosek). Hasło wszystkich trzech to `SEED_DEMO_PASSWORD` z `.env` (generuje je `pnpm env:init`; skrypt go nie
wypisuje). Ponowne uruchomienie niczego nie dubluje („already seeded: accounts”). Bez admina, przy słabym albo pustym
`SEED_DEMO_PASSWORD` i przy `NODE_ENV=production` kończy się błędem (kod 1).

Od E4 skrypt dodaje też siedem aukcji `breeder1@example.test` (obrączki `PL-0420-…-9001`…`9007`): szkic, trzy
aktywne (koniec za 2 h, około 3 dni i około 12 dni), zakończoną bez ofert, anulowaną i zablokowaną przez moderację,
bez zdjęć (okładka pusta; zdjęcia dodaje się w UI hodowcy). Czasy liczone od zegara bazy w chwili uruchomienia, więc
aktywne aukcje po kilku dniach same się kończą; ponowne uruchomienie ich nie odświeża („already seeded: auctions”),
pomaga dopiero świeża baza. Płatności demo dochodzą w E6.

## Klucze usług zewnętrznych (per etap)

| Zmienna | Od etapu | Skąd |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | E4 (zdjęcia); bez nich backend nie wystartuje | Supabase → Project Settings → API (klucz `service_role` albo `sb_secret_…`); bucket **prywatny** `pigeon-photos`, limit 5 MB, typ `image/webp` |
| `STRIPE_SECRET_KEY` | E6 (płatności) | Stripe Dashboard → Developers → API keys, **tylko** `sk_test_…` |
| `STRIPE_WEBHOOK_SECRET` | E6 | `pnpm stripe:secret` (wypisuje `whsec_…`), potem `docker compose --profile stripe up -d` |
| `RESEND_API_KEY`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` | tylko przy `MAIL_TRANSPORT=resend` (produkcja) | Resend → API Keys; lokalnie e-maile idą do Mailpit |

Wspólne klucze testowe zespół przekazuje prywatnym kanałem, nigdy przez repozytorium ani issue. Brak klucza
wymaganego na danym etapie zatrzymuje start backendu z komunikatem `CONFIG_INVALID <ZMIENNA>` (D19).

## Testy

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter backend test:e2e
```

- `pnpm test`: testy skryptu `env:init` (`node --test`), testy jednostkowe backendu i logiki `frontend/lib`, bez Dockera.
- `pnpm --filter backend test:e2e`: e2e na bazie `golabex_test`. Wymaga Postgresa dostępnego z hosta:
  `cp docker-compose.override.example.yml docker-compose.override.yml`, potem `docker compose up -d postgres`.
  Override publikuje port wyłącznie na `127.0.0.1:5432`; gdy port jest zajęty (np. lokalny Postgres), ustaw w `.env`
  `DEV_DB_PORT=5433`. Harness sam migruje `golabex_test` i łączy się jako
  `golabex_app`; adresy budowane są z `.env`, więc testy nie trafią w inną bazę.

## Rozwiązywanie problemów

| Objaw | Przyczyna i naprawa |
|---|---|
| `required variable … is missing a value: run pnpm env:init` przy `docker compose` | brak `.env` albo pustej wartości: `pnpm env:init` |
| backend kończy się `CONFIG_INVALID <ZMIENNA>: …` | wiersz mówi, czego brakuje i jak to naprawić; wartość nigdy nie jest wypisywana |
| `migrate` kończy się `password authentication failed` po zmianie haseł w `.env` | skrypt ról działa tylko przy pierwszej inicjalizacji wolumenu: `docker compose down -v` (usuwa lokalne dane) |
| `ERR_PNPM_IGNORED_BUILDS` przy `pnpm install` | nowa zależność ze skryptem instalacyjnym: decyzja w `docs/decisions.md` D21 i wpis w `allowBuilds` |
| `High-risk trust downgrade` przy `pnpm install` | wersja pakietu opublikowana z niższym poziomem zaufania niż poprzednie; wybierz wersję z provenance (D21), nie wyłączaj polityki |
| logowanie nie działa w Safari na `http://localhost` | ciasteczka `__Host-`/`Secure` (D3): użyj Chrome, Firefox albo Edge |
| e2e: `ECONNREFUSED 127.0.0.1:5432` | brak `docker-compose.override.yml` albo Postgres nie działa |
| `docker compose build frontend` pada na pobieraniu fontów | build pobiera IBM Plex z Google Fonts (`next/font/google`): potrzebny dostęp do sieci (SD29) |
| e-mail z linkiem nie przychodzi do Mailpit | limit na odbiorcę (3/h dla weryfikacji i resetu) albo konto już potwierdzone; sprawdź `docker compose logs backend` |
| `Ports are not available: … 127.0.0.1:5432` | port zajęty przez lokalnego Postgresa: `DEV_DB_PORT=5433` w `.env` |
