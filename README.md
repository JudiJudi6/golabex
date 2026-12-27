# GołąbEx

A secure pigeon auction platform, built as the course project for *Web Application Security*.

Stack: Next.js, NestJS, PostgreSQL + Prisma, Socket.IO, Caddy, Docker Compose. Integrations: Stripe (test mode),
Resend, Supabase Storage. Design documents and the security analysis are in [`docs/`](docs/) (in Polish), current
progress in [`docs/state.md`](docs/state.md), the final report in [`docs/raport.docx`](docs/raport.docx).

> Status: all planned features work. Included: registration with e-mail confirmation, login with account lockout,
> session rotation, logout, password reset, MFA (TOTP and backup codes) with two-step login, an admin account created
> from the CLI, roles with admin MFA enforced on the server, profile and password change, breeder applications, the
> admin panel (users, applications, auctions), a catalog with filters, creating and editing auctions with
> photos, live bidding (bid history, late bids extend the auction, outbid e-mails, prices updated over WebSocket),
> automatic auction closing, card payments by the winner through Stripe Checkout (test mode, 72 hours to pay), reporting
> auctions, moderation (blocking and unblocking an auction), a filterable security log, and e-mail alerts for high-severity events.
> Locally, e-mails go to Mailpit. The application runs locally only; the production setup is described in `docs/11-scenariusz-wdrozenia.md`.

## Requirements

- Docker Desktop (Docker Engine 27+, Compose 2.32+), running
- Node.js 24 (`.nvmrc`) and corepack (`corepack enable`), which fetches pnpm 12 from the `packageManager` field

## First run

```bash
pnpm env:init
```

Since E4 the backend also needs the Supabase values: fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`
(see [External service keys](#external-service-keys-by-stage)). Then:

```bash
docker compose up -d --build
curl http://localhost:8080/api/v1/health
```

Time to a working app (measured 2026-12-23 in stage E0a, clean clone, no build cache, base images already pulled):
about 3 minutes. The first pull of the base images adds a few minutes, depending on your connection.

`pnpm env:init` creates `.env` from `.env.example` and generates local secrets (database role passwords, JWT secret,
MFA key, demo account password). It never overwrites existing values and never prints secrets, only the names of the
variables you still have to fill in yourself. `.env` never goes into the repository or into Docker images.

| Address | What |
|---|---|
| http://localhost:8080 | the app (frontend and API behind Caddy) |
| http://localhost:8080/api/docs | API documentation (outside production only) |
| http://127.0.0.1:8025 | Mailpit: e-mails sent locally |

Start order: `postgres` (healthy) → `migrate` (`prisma migrate deploy` as `golabex_migrator`) → `backend` and
`frontend` (healthy) → `caddy`.

## First account

1. http://localhost:8080/register: an e-mail (any, for example `me@example.test`), a name, a password of at least 12
   characters.
2. http://127.0.0.1:8025 (Mailpit): open "Confirm your GolabEx email address" and click the link.
3. http://localhost:8080/login. After 5 failed attempts within 15 minutes the account is locked for 15 minutes
   (`docs/design/auth.md`).

Turn on MFA at http://localhost:8080/account/security: password, QR code for an authenticator app (such as Aegis or
Google Authenticator), the 6-digit code, then 10 backup codes shown once (Copy or Download .txt). The next login asks
for a second step at `/login/mfa`: a code from the app or one backup code (each works once). Wrong MFA codes count
towards the same account lockout as wrong passwords (D33). Turning MFA off requires the password and a code.

"Forgot password?" works the same way: the reset link arrives in Mailpit and is valid for 30 minutes. One address gets
at most 3 verification e-mails per hour and 3 reset e-mails per 30 minutes (D22, D47).

## Admin account

An admin can't register through the site. A command in the backend container creates one; you type the password twice
(it isn't displayed and doesn't end up in the shell history). Without a terminal (`docker compose exec -T`) the
password is read once from standard input, for example piped from a password manager:

```bash
docker compose exec backend node dist/cli/create-admin.js --email admin@example.test
```

The account is active right away. After the first login the app redirects the admin to
`/account/security?setup=required` and shows only that page until MFA is on; an admin can't turn MFA off. The server
answers `403 MFA_REQUIRED` on every route except `/auth/me`, logout and MFA setup until the admin's session passes MFA
(`RolesGuard`). If the e-mail is already taken, the command fails and leaves the account unchanged. When an admin loses
both the phone and the backup codes:

```bash
docker compose exec backend node dist/cli/create-admin.js --email admin@example.test --reset-mfa
```

This turns MFA off and signs out every session of the account (any role); MFA has to be set up again at the next login.
For an account without MFA the command fails and changes nothing. Shortcut: `pnpm cli:create-admin --email
admin@example.test`.

## Demo data (`seed-dev`)

Once an admin exists you can add demo accounts (only with `NODE_ENV=development` or `test`):

```bash
pnpm cli:seed-dev
```

It creates `buyer1@example.test` and `buyer2@example.test` (buyers) and `breeder1@example.test` (a breeder, through an
approved application). The password for all three is `SEED_DEMO_PASSWORD` from `.env` (generated by `pnpm env:init`; the
script doesn't print it). Running it again duplicates nothing ("already seeded: accounts"). Without an admin, with a
weak or empty `SEED_DEMO_PASSWORD`, or with `NODE_ENV=production` it fails with exit code 1.

It also adds seven auctions owned by `breeder1@example.test` (rings `PL-0420-…-9001` to `9007`): a draft, three live
ones (ending in 2 hours, about 3 days and about 12 days), one that ended without bids, one cancelled and one blocked by
moderation. These have no photos (add them in the breeder's UI). Times are counted from the database clock at the moment
of the run, so the live auctions end by themselves after a few days; running the script again doesn't refresh them
("already seeded: auctions"), only a fresh database does.

Three more auctions (`9008` to `9010`), won by `buyer1@example.test`, show every payment state: waiting for payment (about
70 hours left), paid and expired. They are a separate part, so running the script on an older demo database adds them.

Five live auctions with photos (`9011` to `9015`, about 14 days) are a separate part too. The script takes the pictures from
`backend/seed-photos` and uploads them to the Supabase bucket set in your `.env`, so everyone gets their own copies. When the
upload fails, the script exits with code 1 and leaves the rest of the demo data in place; run it again after fixing the keys.

`pnpm cli:seed-dev --ending-in 5` also adds a new live auction that ends in 5 minutes (2 to 60), handy for watching a late
bid extend the auction. Every run with this option adds another one. Locally every browser reaches the backend from the
same Docker gateway address, so a first bid on a breeder's auction may be recorded as `SUSPICIOUS_BID` (shared address).

## External service keys, by stage

| Variable | Since stage | Where to get it |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | E4 (photos); the backend won't start without them | Supabase → Project Settings → API (the `service_role` or `sb_secret_…` key); a **private** `pigeon-photos` bucket, 5 MB limit, type `image/webp` |
| `STRIPE_SECRET_KEY` | E6 (payments); the backend won't start without it | Stripe Dashboard → Developers → API keys, **test mode only**: a restricted key `rk_test_…` (preferred) or `sk_test_…` |
| `STRIPE_WEBHOOK_SECRET` | E6; the backend won't start without it | `pnpm stripe:secret` (prints `whsec_…`), then `docker compose --profile stripe up -d` |
| `RESEND_API_KEY`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` | only with `MAIL_TRANSPORT=resend` (production) | Resend → API Keys; locally e-mails go to Mailpit |

The team shares test keys over a private channel, never through the repository or an issue. A key that is required at
the current stage but missing stops the backend at startup with `CONFIG_INVALID <VARIABLE>` (D19).

The report is generated from `docs/raport.md` with `node docs/report/build.mjs` (needs Docker).

Production: see `docs/11-scenariusz-wdrozenia.md` §7 (in Polish). `APP_DOMAIN` and `APP_VERSION` are used only by `docker-compose.prod.yml`.

## Tests

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter backend test:e2e
```

- `pnpm test`: tests of the repository scripts (`node --test`) and unit tests of the backend and `frontend/lib`, no
  Docker needed.
- `pnpm --filter backend test:e2e`: e2e on the `golabex_test` database. It needs Postgres reachable from the host:
  `cp docker-compose.override.example.yml docker-compose.override.yml`, then `docker compose up -d postgres`. The
  override publishes the port on `127.0.0.1:5432` only; if that port is taken (for example by a local Postgres), set
  `DEV_DB_PORT=5433` in `.env`. The harness migrates `golabex_test` itself and connects as `golabex_app`; addresses are
  built from `.env`, so the tests can't hit another database.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `required variable … is missing a value: run pnpm env:init` from `docker compose` | no `.env` or an empty value: `pnpm env:init` |
| the backend exits with `CONFIG_INVALID <VARIABLE>: …` | the line says what is missing and how to fix it; the value is never printed |
| `migrate` fails with `password authentication failed` after changing passwords in `.env` | the role script runs only when the volume is first initialized: `docker compose down -v` (deletes local data) |
| `ERR_PNPM_IGNORED_BUILDS` from `pnpm install` | a new dependency with an install script: record the decision in `docs/decisions.md` D21 and add it to `allowBuilds` |
| `High-risk trust downgrade` from `pnpm install` | the package version was published with a lower trust level than earlier ones; choose a version with provenance (D21), don't turn the policy off |
| login doesn't work in Safari on `http://localhost` | `__Host-`/`Secure` cookies (D3): use Chrome, Firefox or Edge |
| e2e: `ECONNREFUSED 127.0.0.1:5432` | no `docker-compose.override.yml`, or Postgres isn't running |
| `docker compose build frontend` fails while fetching fonts | the build downloads IBM Plex from Google Fonts (`next/font/google`), so it needs network access (SD29) |
| the e-mail with the link doesn't reach Mailpit | the per-recipient limit (3 per hour for verification, 3 per 30 minutes for reset) or the account is already confirmed; check `docker compose logs backend` |
| `Ports are not available: … 127.0.0.1:5432` | a local Postgres uses the port: `DEV_DB_PORT=5433` in `.env` |
