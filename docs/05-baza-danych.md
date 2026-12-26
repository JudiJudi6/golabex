# 05 - Projekt relacyjnej bazy danych

Wymaganie: PDF §3, „Projekt relacyjnej bazy danych ze wskazaniem danych wymagających szczególnej ochrony”.
Decyzje: D3, D5, D6, D9, D12, D15, D16, D26, D27, D28, D31. Silnik: PostgreSQL 18, ORM Prisma, migracje w
`backend/prisma/migrations`.

**Schemat zamrażamy w E0a**, przed rozdzieleniem torów pracy (ENG-26): pierwsza migracja zawiera wszystkie tabele
z tego dokumentu, także te używane dopiero w E4-E7. Zmiana schematu po E0a = najpierw ten dokument, potem migracja
(jedna migracja na PR; przy konflikcie rebase, usunięcie własnej migracji i ponowne `migrate dev`, DX-5). **Każda nowa migracja zaczyna się od
`BEGIN;` i kończy na `COMMIT;`**: Prisma nie cofa pliku, który padł w połowie (D44 p.16). Polecenie, którego nie da się wykonać w transakcji
(`CREATE INDEX CONCURRENTLY`), jest jedynym w swojej migracji; po jego błędzie trzeba usunąć nieważny indeks.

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
    payments ||--o{ payment_checkout_sessions : "próby"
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
        timestamptz failed_login_window_start
        timestamptz locked_until
        bool mfa_enabled
        bytea mfa_secret_enc "KRYTYCZNE, AES-256-GCM"
        bytea mfa_pending_secret_enc "KRYTYCZNE, AES-256-GCM"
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
        timestamptz created_at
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
        timestamptz created_at
    }
    mfa_recovery_codes {
        uuid id PK
        uuid user_id FK
        bytea code_hash "KRYTYCZNE, HMAC-SHA-256"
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
        timestamptz created_at
    }
    pigeons {
        uuid id PK
        uuid owner_id FK
        text ring_number UK
        pigeon_breed breed
        pigeon_sex sex
        int hatch_year
        timestamptz created_at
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
        uuid highest_bidder_id FK
        int bid_count
        int duration_hours "1-336"
        timestamptz ends_at "NULL tylko w DRAFT"
        auction_status status
        uuid winner_id FK
        text blocked_reason
        timestamptz created_at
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
        text stripe_payment_intent
        timestamptz paid_at
        timestamptz created_at
    }
    payment_checkout_sessions {
        uuid id PK
        uuid payment_id FK
        int attempt
        text stripe_session_id UK "NULL do odpowiedzi Stripe"
        text url "URL Checkout do ponownego zwrotu"
        timestamptz expires_at
        checkout_session_status status
        timestamptz created_at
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
        timestamptz created_at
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
| `auction_status` | `DRAFT`, `ACTIVE`, `AWAITING_PAYMENT`, `PAID`, `UNPAID`, `ENDED_NO_BIDS`, `CANCELLED`, `BLOCKED` |
| `payment_status` | `PENDING`, `PAID`, `EXPIRED` |
| `checkout_session_status` | `OPEN`, `COMPLETE`, `EXPIRED` |
| `report_reason` | `FAKE_RING`, `FRAUD`, `INAPPROPRIATE_CONTENT`, `OTHER` |
| `report_status` | `OPEN`, `DISMISSED`, `ACTION_TAKEN` |
| `severity` | `INFO`, `WARN`, `HIGH` |

## 3. Ograniczenia integralności (egzekwowane przez bazę, nie tylko przez kod)

| Ograniczenie | Po co |
|---|---|
| `users.email` `citext UNIQUE` | brak duplikatów kont różniących się wielkością liter |
| `pigeons.ring_number UNIQUE` + `CHECK` formatu `^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$` | „fałszywy lub cudzy numer obrączki” (opis projektu) |
| częściowy `UNIQUE (pigeon_id) WHERE status IN ('DRAFT','ACTIVE','AWAITING_PAYMENT')` | jeden gołąb nie jest sprzedawany dwa razy naraz; ponowne wystawienie możliwe po `ENDED_NO_BIDS`, `UNPAID`, `CANCELLED` |
| `CHECK (starting_price BETWEEN 200 AND 99999999)`, `CHECK (current_price BETWEEN starting_price AND 99999999)`, `CHECK (bid_count >= 0)` | kwoty poprawne niezależnie od błędu w kodzie; 200 gr = minimum Stripe dla PLN (D8, ENG-5) |
| `CHECK (duration_hours BETWEEN 1 AND 336)`, `CHECK (status = 'DRAFT' OR ends_at IS NOT NULL)` | szkic bez daty końca, opublikowana aukcja zawsze z datą (D31) |
| `CHECK (ends_at > created_at)` | spójny czas (NULL w szkicu spełnia warunek) |
| `bids.amount CHECK (amount BETWEEN 1 AND 99999999)` | - |
| `payments.auction_id UNIQUE` | jedna płatność na aukcję |
| `payment_checkout_sessions.stripe_session_id UNIQUE` (NULL dozwolony), `UNIQUE (payment_id, attempt)` | jedna próba = jedna sesja Stripe, klucz idempotencji z id próby (D12, ENG-8) |
| `stripe_events.id PRIMARY KEY` | idempotencja webhooka (D12) |
| częściowy `UNIQUE (user_id) WHERE status = 'PENDING'` na `breeder_applications` | jeden otwarty wniosek |
| długości pól wniosku (DTO, bez zmiany schematu, E3): `farm_name` 3-100, `registry_number` 3-40, `region` 2-60, `motivation` 20-1000 | ograniczenie wejścia bez migracji zamrożonego schematu |
| częściowy `UNIQUE (auction_id, reporter_id) WHERE status = 'OPEN'` na `reports` | jedno otwarte zgłoszenie |
| `refresh_tokens.token_hash UNIQUE`, `email_tokens.token_hash UNIQUE` | wyszukiwanie po hashu, brak kolizji |
| `auction_photos UNIQUE (auction_id, position)` | jednoznaczna kolejność zdjęć |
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
| `payment_checkout_sessions (payment_id)` | otwarta sesja płatności, wygaszanie |
| `users (created_at) WHERE status = 'PENDING_VERIFICATION'` | retencja niepotwierdzonych kont (7 dni) |
| `refresh_tokens (session_id)`, `email_tokens (user_id)`, `mfa_recovery_codes (user_id)`, `auction_revisions (auction_id, created_at)`, `reports (status, created_at)`, `breeder_applications (status, created_at)`, `payments (buyer_id)` | klucze obce i listy panelu (uzupełnienie przy E0a) |

Klucze główne: `uuid DEFAULT gen_random_uuid()` (UUIDv4 z bazy, bez znacznika czasu w identyfikatorze, D26).
Częściowe indeksy unikalne zapisane w schemacie Prismy (funkcja podglądu `partialIndexes`), `CHECK`, trigger i
indeksy `pg_trgm` w ręcznie dopisanym SQL pierwszej migracji.

## 5. Klasyfikacja danych i ochrona

| Klasa | Dane | Ochrona |
|---|---|---|
| **KRYTYCZNE** (sekrety uwierzytelniania) | `users.password_hash`; `users.mfa_secret_enc`, `users.mfa_pending_secret_enc`; `refresh_tokens.token_hash`; `email_tokens.token_hash`; `mfa_recovery_codes.code_hash`; sekrety w `.env` (JWT, klucz MFA, Stripe, Resend, Supabase, hasła ról bazy, `SEED_DEMO_PASSWORD`) | hasła: Argon2id (D5); tokeny: tylko SHA-256 (tokeny są losowe 256-bit, więc szybki hash wystarcza, a wyciek bazy nie daje działającego tokenu); kody zapasowe mają ~100 bitów, nie 256, więc HMAC-SHA-256 z kluczem wyprowadzonym z `MFA_ENCRYPTION_KEY` (sam wyciek bazy nie pozwala ich przeliczyć, ENG-28); sekret TOTP: AES-256-GCM, bo musi być odwracalny; nigdy w odpowiedziach API ani logach; `.env` poza repo |
| **POUFNE / dane osobowe (RODO)** | `users.email`; `sessions.ip`, `user_agent`; `bids.ip`; `security_events.ip`; `breeder_applications.registry_number`; powiązanie użytkownik ↔ oferty | e-mail nigdy w danych publicznych (pseudonimy licytujących); IP tylko w backendzie i panelu admina; retencja: sesje 30 dni po wygaśnięciu, zdarzenia 90 dni, konta niepotwierdzone 7 dni (skrypt ręczny superusera, D15 p.6); szyfrowanie dysku w produkcji |
| **WEWNĘTRZNE** | `payments` (kwoty, statusy, `stripe_payment_intent`), `payment_checkout_sessions`, `reports`, `auction_revisions`, `breeder_applications`, `security_events` | dostęp tylko właściciel/admin wg `04-rbac.md`; dziennik append-only wobec roli aplikacji |
| **PUBLICZNE** | aukcje niezablokowane, dane gołębia, zdjęcia (przez signed URL), kwoty ofert z pseudonimem, `display_name` sprzedawcy | integralność ważniejsza niż poufność: zmiany tylko przez reguły, historia zmian |

Czego **nie przechowujemy** w ogóle: numerów kart, danych płatniczych (Stripe), oryginałów zdjęć z EXIF/GPS,
haseł ani tokenów w postaci jawnej, treści e-maili.

## 6. Role bazy (D16)

```sql
CREATE ROLE golabex_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE golabex_app LOGIN PASSWORD :'app_password';
CREATE DATABASE golabex OWNER golabex_migrator;
CREATE DATABASE golabex_test OWNER golabex_migrator;
CREATE DATABASE golabex_shadow OWNER golabex_migrator;
REVOKE ALL ON DATABASE postgres, template1, golabex, golabex_test, golabex_shadow FROM PUBLIC;
GRANT CONNECT ON DATABASE golabex, golabex_test TO golabex_app;
```

Migrator nie dostaje `CREATEDB`: `prisma migrate dev` używa `shadowDatabaseUrl` wskazującego `golabex_shadow`, a e2e
migruje `golabex_test` (`prisma migrate deploy` jako migrator) i łączy się jako `golabex_app` (DX-5). CI uruchamia
ten sam skrypt ról jawnym krokiem przed migracjami. Skrypty `db/init` działają tylko przy pierwszej inicjalizacji
wolumenu; zmiana haseł w `.env` wymaga `docker compose down -v` (usuwa lokalne dane, DX-4).

Pierwsza migracja (jako właściciel bazy) tworzy rozszerzenia `citext` i `pg_trgm` (ENG-33). Migracja grantów:
- `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO golabex_app` + `ALTER DEFAULT PRIVILEGES`,
- `REVOKE UPDATE, DELETE ON security_events, bids, auction_revisions, stripe_events FROM golabex_app` (rekordy
  niezmienne; oferty i rewizje to dowód dla T19), trigger `security_events_append_only` (ENG-27),
- `REVOKE ALL ON _prisma_migrations FROM golabex_app`.
Ochrona przed `TRUNCATE` i wyłączeniem triggera przez właściciela/superusera nie istnieje; to ograniczenie w `13`
(CEO-13). Docelowe pliki: `db/init/01-roles.sh`, migracja `backend/prisma/migrations/<ts>_grants/migration.sql`.
Test: `golabex_app` nie wykona `UPDATE security_events`, `UPDATE bids` ani `DELETE FROM auction_revisions`.

## 7. Cykl życia aukcji

```mermaid
stateDiagram-v2
    [*] --> DRAFT : hodowca tworzy (duration_hours, ends_at NULL)
    DRAFT --> ACTIVE : publish (ends_at = czas bazy + duration_hours)
    DRAFT --> CANCELLED : hodowca anuluje
    ACTIVE --> CANCELLED : hodowca anuluje (0 ofert)
    ACTIVE --> BLOCKED : admin blokuje
    BLOCKED --> ACTIVE : admin odblokowuje (przed ends_at)
    ACTIVE --> ENDED_NO_BIDS : ends_at minął, 0 ofert
    ACTIVE --> AWAITING_PAYMENT : ends_at minął, są oferty
    AWAITING_PAYMENT --> PAID : webhook Stripe (podpis + kwota)
    AWAITING_PAYMENT --> UNPAID : 72 h bez płatności albo konto kupującego zablokowane
    AWAITING_PAYMENT --> BLOCKED : admin blokuje (sessions.expire, płatność EXPIRED)
    PAID --> BLOCKED : admin blokuje (płatność bez zmian)
    UNPAID --> BLOCKED : admin blokuje
    ENDED_NO_BIDS --> BLOCKED : admin blokuje
```

Aukcja `BLOCKED` po `ends_at` zostaje `BLOCKED` (stan końcowy, odblokowanie tylko przed `ends_at`). Webhook
`completed` dla płatności `EXPIRED` nie zmienia stanu, a dla płatności `PENDING` aukcji `BLOCKED` ustawia `EXPIRED`; oba dają
zdarzenie `PAID_AFTER_EXPIRY` (D12 p.8, D42 p.4).
