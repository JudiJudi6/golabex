# GołąbEx

Bezpieczna platforma aukcji gołębi. Projekt z przedmiotu *Bezpieczeństwo aplikacji webowych*.
Zespół: Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik.

Stack: Next.js, NestJS, PostgreSQL + Prisma, Socket.IO, Caddy, Docker Compose. Integracje: Stripe (tryb testowy),
Resend, Supabase Storage. Dokumentacja projektowa i analiza bezpieczeństwa: [`docs/`](docs/), stan prac:
[`docs/state.md`](docs/state.md).

> Status: etap E0a (szkielet) zamknięty, następny E1 (uwierzytelnianie). Działa pusta aplikacja za Caddy, API `/api/v1/health`, baza z rolami i migracjami.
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

- `pnpm test`: testy skryptu `env:init` (`node --test`) i testy jednostkowe backendu, bez Dockera.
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
| `Ports are not available: … 127.0.0.1:5432` | port zajęty przez lokalnego Postgresa: `DEV_DB_PORT=5433` w `.env` |
