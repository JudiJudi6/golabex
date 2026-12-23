# GołąbEx

Bezpieczna platforma aukcji gołębi. Projekt z przedmiotu *Bezpieczeństwo aplikacji webowych*.
Zespół: Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik.

Stack: Next.js, NestJS, PostgreSQL + Prisma, Socket.IO, Caddy, Docker Compose. Integracje: Stripe (tryb testowy),
Resend, Supabase Storage. Dokumentacja projektowa i analiza bezpieczeństwa: [`docs/`](docs/), stan prac:
[`docs/state.md`](docs/state.md).

> Status: etap projektowy. Kod aplikacji powstaje od etapu E0 (`docs/14-plan-implementacji.md`).
> Instrukcja poniżej opisuje docelowe uruchomienie.

## Wymagania

- Docker Desktop (Docker Engine 27+, Compose 2.32+)
- Node.js 24 LTS i pnpm 12 (tylko do pracy nad kodem poza kontenerami)
- Konta testowe: Stripe (tryb testowy), Resend, Supabase

## Konfiguracja

1. `cp .env.example .env`
2. Uzupełnij zmienne:

| Zmienna | Opis | Skąd |
|---|---|---|
| `NODE_ENV` | `development` lokalnie | - |
| `APP_ORIGIN` | publiczny adres aplikacji | lokalnie `http://localhost:8080` |
| `APP_PORT` | port Caddy na `127.0.0.1` | `8080` |
| `POSTGRES_PASSWORD` | hasło superużytkownika (tylko inicjalizacja) | losowe, np. `openssl rand -base64 24` |
| `DB_MIGRATOR_PASSWORD` | hasło roli migracji | losowe |
| `DB_APP_PASSWORD` | hasło roli aplikacji | losowe |
| `JWT_ACCESS_SECRET` | sekret podpisu JWT, min. 32 bajty | `openssl rand -base64 48` |
| `MFA_ENCRYPTION_KEY` | klucz AES-256 sekretów TOTP, 32 bajty base64 | `openssl rand -base64 32` |
| `STRIPE_SECRET_KEY` | klucz testowy `sk_test_…` | Stripe Dashboard → Developers → API keys (tryb testowy) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` | log kontenera `stripe` przy `docker compose --profile stripe up` |
| `RESEND_API_KEY` | `re_…` | Resend → API Keys |
| `MAIL_FROM` | nadawca | `onboarding@resend.dev` albo adres zweryfikowanej domeny |
| `SECURITY_ALERT_EMAIL` | adres alertów bezpieczeństwa | adres właściciela konta Resend (tryb testowy) |
| `SUPABASE_URL` | `https://<projekt>.supabase.co` | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | klucz `service_role` (tylko backend) | Supabase → Project Settings → API |
| `SUPABASE_BUCKET` | nazwa prywatnego bucketu | `pigeon-photos` |

`.env` nigdy nie trafia do repozytorium.

## Uruchomienie

```bash
docker compose up --build
docker compose --profile stripe up
docker compose run --rm backend node dist/cli/create-admin.js --email admin@example.com
```

Aplikacja: http://localhost:8080, dokumentacja API (tylko development): http://localhost:8080/api/docs.

## Testy

```bash
pnpm install --frozen-lockfile
pnpm --filter backend test
pnpm --filter backend test:e2e
```
