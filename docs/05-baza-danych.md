# 05 - Projekt relacyjnej bazy danych

Wymaganie: PDF §3, „Projekt relacyjnej bazy danych ze wskazaniem danych wymagających szczególnej ochrony”.
Decyzje: D3, D5, D6, D9, D15, D16, D26, D27, D28. Silnik: PostgreSQL 18, ORM Prisma, migracje w
`backend/prisma/migrations`.

## 1. Diagram ER

```mermaid
erDiagram
    users ||--o{ sessions : "ma"
    sessions ||--o{ refresh_tokens : "rotuje"
    users ||--o{ email_tokens : "ma"
    users ||--o{ mfa_recovery_codes : "ma"
    users ||--o{ breeder_applications : "składa"
    users ||--o{ pigeons : "posiada"
    pigeons ||--o{ auctions : "wystawiony w"
    users ||--o{ auctions : "sprzedaje"
    auctions ||--o{ auction_photos : "ma"
    auctions ||--o{ auction_revisions : "historia"
    auctions ||--o{ bids : "otrzymuje"
    users ||--o{ bids : "składa"
    auctions ||--o| payments : "rozliczana"
    users ||--o{ payments : "płaci"
    auctions ||--o{ reports : "zgłaszana"
    users ||--o{ reports : "zgłasza"
    users ||--o{ security_events : "dotyczy"

    users {
        uuid id PK
        citext email UK "PII"
        text display_name
        text password_hash "KRYTYCZNE"
        user_role role
        user_status status
        timestamptz email_verified_at
        int failed_login_count
        timestamptz locked_until
        bool mfa_enabled
        bytea mfa_secret_enc "KRYTYCZNE, AES-256-GCM"
        bigint mfa_last_step
        timestamptz created_at
    }
    sessions {
        uuid id PK
        uuid user_id FK
        bool mfa
        inet ip "PII"
        text user_agent
        timestamptz expires_at
        timestamptz revoked_at
        text revoked_reason
    }
    refresh_tokens {
        uuid id PK
        uuid session_id FK
        bytea token_hash UK "KRYTYCZNE, SHA-256"
        timestamptz used_at
        timestamptz created_at
    }
    email_tokens {
        uuid id PK
        uuid user_id FK
        email_token_purpose purpose
        bytea token_hash UK "KRYTYCZNE, SHA-256"
        timestamptz expires_at
        timestamptz used_at
    }
    mfa_recovery_codes {
        uuid id PK
        uuid user_id FK
        bytea code_hash "KRYTYCZNE, SHA-256"
        timestamptz used_at
    }
    breeder_applications {
        uuid id PK
        uuid user_id FK
        text farm_name
        text registry_number "PII"
        text region
        text motivation
        application_status status
        uuid decided_by FK
        text decision_reason
    }
    pigeons {
        uuid id PK
        uuid owner_id FK
        text ring_number UK
        pigeon_breed breed
        pigeon_sex sex
        int hatch_year
    }
    auctions {
        uuid id PK
        uuid pigeon_id FK
        uuid seller_id FK
        text title
        text description
        int starting_price "grosze"
        int current_price "grosze"
        uuid highest_bid_id FK
        int bid_count
        timestamptz ends_at
        auction_status status
        uuid winner_id FK
        text blocked_reason
    }
    auction_photos {
        uuid id PK
        uuid auction_id FK
        text storage_key
        int position
    }
    auction_revisions {
        uuid id PK
        uuid auction_id FK
        uuid actor_id FK
        jsonb changes
        timestamptz created_at
    }
    bids {
        uuid id PK
        uuid auction_id FK
        uuid bidder_id FK
        int amount "grosze"
        inet ip "PII"
        timestamptz created_at
    }
    payments {
        uuid id PK
        uuid auction_id FK,UK
        uuid buyer_id FK
        int amount "grosze"
        char3 currency
        payment_status status
        timestamptz due_at
        text stripe_session_id UK
        timestamptz paid_at
    }
    stripe_events {
        text id PK "event.id Stripe"
        text type
        timestamptz processed_at
    }
    reports {
        uuid id PK
        uuid auction_id FK
        uuid reporter_id FK
        report_reason reason
        text details
        report_status status
        uuid resolved_by FK
        text resolution_note
    }
    security_events {
        uuid id PK
        timestamptz created_at
        text type
        severity severity
        uuid user_id FK
        inet ip "PII"
        text user_agent
        text request_id
        jsonb details
    }
```

## 2. Typy wyliczeniowe

| Typ | Wartości |
|---|---|
| `user_role` | `BUYER`, `BREEDER`, `ADMIN` |
| `user_status` | `PENDING_VERIFICATION`, `ACTIVE`, `BLOCKED` |
| `email_token_purpose` | `VERIFY_EMAIL`, `RESET_PASSWORD` |
| `application_status` | `PENDING`, `APPROVED`, `REJECTED` |
| `pigeon_breed` | lista ras (np. `RACING_HOMER`, `KING`, `FANTAIL`, `JACOBIN`, `POMERANIAN_POUTER`, …, `OTHER`) |
| `pigeon_sex` | `MALE`, `FEMALE`, `UNKNOWN` |
| `auction_status` | `ACTIVE`, `AWAITING_PAYMENT`, `PAID`, `UNPAID`, `ENDED_NO_BIDS`, `CANCELLED`, `BLOCKED` |
| `payment_status` | `PENDING`, `PAID`, `EXPIRED` |
| `report_reason` | `FAKE_RING`, `FRAUD`, `INAPPROPRIATE_CONTENT`, `OTHER` |
| `report_status` | `OPEN`, `DISMISSED`, `ACTION_TAKEN` |
| `severity` | `INFO`, `WARN`, `HIGH` |

## 3. Ograniczenia integralności (egzekwowane przez bazę, nie tylko przez kod)

| Ograniczenie | Po co |
|---|---|
| `users.email` `citext UNIQUE` | brak duplikatów kont różniących się wielkością liter |
| `pigeons.ring_number UNIQUE` + `CHECK` formatu `^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$` | „fałszywy lub cudzy numer obrączki” (opis projektu) |
| częściowy `UNIQUE (pigeon_id) WHERE status IN ('ACTIVE','AWAITING_PAYMENT')` | jeden gołąb nie jest sprzedawany dwa razy naraz |
| `CHECK (starting_price BETWEEN 100 AND 100000000)`, `CHECK (current_price >= starting_price)`, `CHECK (bid_count >= 0)` | kwoty poprawne niezależnie od błędu w kodzie |
| `CHECK (ends_at > created_at)` | spójny czas |
| `bids.amount CHECK (amount > 0)` | - |
| `payments.auction_id UNIQUE` | jedna płatność na aukcję |
| `stripe_events.id PRIMARY KEY` | idempotencja webhooka (D12) |
| częściowy `UNIQUE (user_id) WHERE status = 'PENDING'` na `breeder_applications` | jeden otwarty wniosek |
| częściowy `UNIQUE (auction_id, reporter_id) WHERE status = 'OPEN'` na `reports` | jedno otwarte zgłoszenie |
| `refresh_tokens.token_hash UNIQUE`, `email_tokens.token_hash UNIQUE` | wyszukiwanie po hashu, brak kolizji |
| klucze obce `ON DELETE RESTRICT` (domyślnie) | brak „sierot” i cichego kasowania historii ofert/płatności |
| trigger `security_events_append_only` (`BEFORE UPDATE OR DELETE … RAISE EXCEPTION`) | dziennik nie do edycji (D15) |

## 4. Indeksy

| Indeks | Zapytanie |
|---|---|
| `auctions (status, ends_at)` | katalog „kończące się”, harmonogram zamykania |
| `auctions (seller_id, created_at DESC)` | lista aukcji hodowcy |
| `bids (auction_id, amount DESC)` | historia ofert aukcji |
| `bids (bidder_id, created_at DESC)` | historia ofert użytkownika |
| `security_events (created_at DESC)`, `(user_id, created_at DESC)`, `(type, created_at DESC)` | panel admina |
| `pg_trgm` GIN na `auctions.title`, `pigeons.ring_number` | wyszukiwanie tekstowe |
| `sessions (user_id) WHERE revoked_at IS NULL` | unieważnianie wszystkich sesji użytkownika |

## 5. Klasyfikacja danych i ochrona

| Klasa | Dane | Ochrona |
|---|---|---|
| **KRYTYCZNE** (sekrety uwierzytelniania) | `users.password_hash`; `users.mfa_secret_enc`; `refresh_tokens.token_hash`; `email_tokens.token_hash`; `mfa_recovery_codes.code_hash`; sekrety w `.env` (JWT, klucz MFA, Stripe, Resend, Supabase, hasła ról bazy) | hasła: Argon2id (D5); tokeny i kody: tylko SHA-256 (tokeny są losowe 256-bit, więc szybki hash wystarcza, a wyciek bazy nie daje działającego tokenu); sekret TOTP: AES-256-GCM, bo musi być odwracalny; nigdy w odpowiedziach API ani logach; `.env` poza repo |
| **POUFNE / dane osobowe (RODO)** | `users.email`; `sessions.ip`, `user_agent`; `bids.ip`; `security_events.ip`; `breeder_applications.registry_number`; powiązanie użytkownik ↔ oferty | e-mail nigdy w danych publicznych (pseudonimy licytujących); IP tylko w backendzie i panelu admina; retencja: sesje 30 dni po wygaśnięciu, zdarzenia 90 dni; szyfrowanie dysku w produkcji |
| **WEWNĘTRZNE** | `payments` (id sesji Stripe, kwoty, statusy), `reports`, `auction_revisions`, `breeder_applications`, `security_events` | dostęp tylko właściciel/admin wg `04-rbac.md`; dziennik append-only |
| **PUBLICZNE** | aukcje niezablokowane, dane gołębia, zdjęcia (przez signed URL), kwoty ofert z pseudonimem, `display_name` sprzedawcy | integralność ważniejsza niż poufność: zmiany tylko przez reguły, historia zmian |

Czego **nie przechowujemy** w ogóle: numerów kart, danych płatniczych (Stripe), oryginałów zdjęć z EXIF/GPS,
haseł ani tokenów w postaci jawnej, treści e-maili.

## 6. Role bazy (D16)

```sql
CREATE ROLE golabex_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE golabex_app LOGIN PASSWORD :'app_password';
CREATE DATABASE golabex OWNER golabex_migrator;
REVOKE ALL ON DATABASE golabex FROM PUBLIC;
GRANT CONNECT ON DATABASE golabex TO golabex_app;
```

Uprawnienia do tabel nadaje migracja (`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES … TO golabex_app`,
`REVOKE UPDATE, DELETE ON security_events FROM golabex_app`, `ALTER DEFAULT PRIVILEGES`). Docelowe pliki:
`db/init/01-roles.sh`, migracja `backend/prisma/migrations/<ts>_grants/migration.sql`.

## 7. Cykl życia aukcji

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : hodowca tworzy
    ACTIVE --> CANCELLED : hodowca anuluje (0 ofert)
    ACTIVE --> BLOCKED : admin blokuje
    BLOCKED --> ACTIVE : admin odblokowuje (przed ends_at)
    ACTIVE --> ENDED_NO_BIDS : ends_at minął, 0 ofert
    ACTIVE --> AWAITING_PAYMENT : ends_at minął, są oferty
    AWAITING_PAYMENT --> PAID : webhook Stripe (podpis + kwota)
    AWAITING_PAYMENT --> UNPAID : 72 h bez płatności
    AWAITING_PAYMENT --> BLOCKED : admin blokuje (płatność anulowana)
```
