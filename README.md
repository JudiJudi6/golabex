# GołąbEx

Bezpieczna platforma aukcji gołębi. Projekt z przedmiotu *Bezpieczeństwo aplikacji webowych*.
Zespół: Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik.

Stack: Next.js, NestJS, PostgreSQL + Prisma, Socket.IO, Caddy, Docker Compose. Integracje: Stripe (tryb testowy),
Resend, Supabase Storage. Dokumentacja projektowa i analiza bezpieczeństwa: [`docs/`](docs/), stan prac:
[`docs/state.md`](docs/state.md).

> Status: etapy E0a (szkielet) i E1 (uwierzytelnianie) zamknięte, następny E2 (MFA). Działa rejestracja z potwierdzeniem
> e-maila, logowanie z blokadą konta, rotacja sesji, wylogowanie i reset hasła; e-maile lokalnie trafiają do Mailpit.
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

„Forgot password?” działa tak samo: link resetu przychodzi do Mailpit i jest ważny 30 min. Na jeden adres idą
najwyżej 3 e-maile weryfikacyjne i 3 resetu na godzinę (D22).

## Konto administratora

Admina nie da się zarejestrować przez stronę. Tworzy go polecenie w kontenerze backendu, hasło wpisujesz dwa razy
(nie jest widoczne i nie trafia do historii powłoki):

```bash
docker compose exec backend node dist/cli/create-admin.js --email admin@example.test
```

Konto jest od razu aktywne. Po pierwszym logowaniu skonfiguruj MFA w `/account/security` (aplikacja
uwierzytelniająca, np. Aegis albo Google Authenticator) i zapisz 10 kodów zapasowych. Istniejący e-mail kończy się
błędem bez zmian w koncie. Gdy admin straci telefon i kody zapasowe:

```bash
docker compose exec backend node dist/cli/create-admin.js --email admin@example.test --reset-mfa
```

To wyłącza MFA i wylogowuje wszystkie sesje konta; przy następnym logowaniu MFA trzeba skonfigurować od nowa.

## Klucze usług zewnętrznych (per etap)

| Zmienna | Od etapu | Skąd |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | E4 (zdjęcia) | Supabase → Project Settings → API; bucket **prywatny** `pigeon-photos`, limit 5 MB, typ `image/webp` |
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
