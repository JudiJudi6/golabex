# 02 - Architektura systemu, przepływ danych i granice zaufania

Wymaganie: PDF §2 (architektura) i §3 („Diagram architektury systemu, uwzględniający przepływ danych oraz
granice zaufania”). Decyzje: D1, D2, D3, D10, D11, D12, D16, D25.

## 1. Komponenty

| Komponent | Technologia | Odpowiedzialność | Zaufanie |
|---|---|---|---|
| Przeglądarka | Next.js (kod kliencki) | UI, wywołania `/api`, odbiór WebSocket | **niezaufany**: wszystko, co przychodzi z przeglądarki, jest wejściem atakującego |
| Caddy | reverse proxy | jedyny publiczny port; routing, TLS (prod), nagłówki wspólne, limit rozmiaru żądania (26 MB `/photos`, 100 KB reszta `/api`) | zaufany, brzeg systemu |
| Frontend | Next.js server | serwuje strony i zasoby statyczne, generuje nonce CSP; **bez sekretów, bez dostępu do bazy** | zaufany, ale nie podejmuje decyzji bezpieczeństwa |
| Backend | NestJS, port 4000 tylko w sieci Dockera | REST API `/api/v1`, WebSocket `/socket.io`, logika biznesowa, uwierzytelnianie, autoryzacja, walidacja, harmonogram, integracje | zaufany, **jedyne miejsce decyzji** |
| Migrate | Prisma CLI (kontener jednorazowy) | `prisma migrate deploy` jako `golabex_migrator` | zaufany, działa tylko przy wdrożeniu |
| PostgreSQL | baza relacyjna | dane aplikacji, sesje, dziennik zdarzeń | zaufany, sieć wewnętrzna |
| Stripe | zewnętrzne API | Checkout (płatność), webhook (potwierdzenie) | **częściowo zaufany**: odpowiedzi API przez TLS; webhook tylko po weryfikacji podpisu |
| Resend | zewnętrzne API | wysyłka e-maili (produkcja, `MAIL_TRANSPORT=resend`) | częściowo zaufany; awaria nie wpływa na stan |
| Mailpit | kontener, tylko lokalnie | przechwytuje e-maile w dev/test (`MAIL_TRANSPORT=mailpit`), UI na `127.0.0.1:8025` | bez uwierzytelnienia, dlatego nigdy w produkcji (D22) |
| Supabase Storage | zewnętrzne API | przechowywanie zdjęć (prywatny bucket) | częściowo zaufany; dostęp tylko z backendu kluczem serwisowym |

## 2. Diagram architektury z granicami zaufania

```mermaid
flowchart LR
    subgraph Z0["Strefa 0: Internet (niezaufana)"]
        U["Przeglądarka<br/>gość / kupujący / hodowca / admin"]
        ATT["Atakujący"]
    end

    subgraph EXT["Strefa 3: usługi zewnętrzne"]
        STRIPE["Stripe API<br/>Checkout + webhook"]
        RESEND["Resend API"]
        SUPA["Supabase Storage<br/>prywatny bucket"]
    end

    subgraph HOST["Host Docker"]
        subgraph EDGE["Strefa 1: sieci edge + web (internal)"]
            CADDY["Caddy<br/>:8080 lokalnie / :443 prod"]
            FE["Frontend Next.js<br/>bez sekretów, tylko sieć web"]
            BE["Backend NestJS<br/>REST /api/v1 + WS /socket.io<br/>guardy, walidacja, logika"]
        end
        subgraph DATA["Strefa 2: sieć data (internal)"]
            DB[("PostgreSQL<br/>golabex_app / golabex_migrator")]
            MIG["migrate<br/>(jednorazowo)"]
        end
    end

    U -- "HTTPS: strony" --> CADDY
    U -- "HTTPS: /api JSON + ciasteczka" --> CADDY
    U -- "WSS: /socket.io (tylko odczyt)" --> CADDY
    ATT -. "dowolne żądania" .-> CADDY
    CADDY -- "/ " --> FE
    CADDY -- "/api, /socket.io" --> BE
    BE -- "SQL (Prisma, parametry)" --> DB
    MIG -- "DDL" --> DB
    BE -- "HTTPS: Checkout Session" --> STRIPE
    STRIPE -- "HTTPS: webhook + Stripe-Signature" --> CADDY
    BE -- "HTTPS: e-mail" --> RESEND
    BE -- "HTTPS: upload, signed URL" --> SUPA
    U -- "HTTPS: zdjęcia przez signed URL" --> SUPA
    U -- "HTTPS: płatność kartą" --> STRIPE

    classDef tb stroke:#C53030,stroke-width:2px,stroke-dasharray: 6 4;
    class Z0,EXT,EDGE,DATA tb;
```

## 3. Granice zaufania

| ID | Granica | Co ją przekracza | Kontrole na granicy |
|---|---|---|---|
| TB1 | Internet → Caddy | każde żądanie HTTP/WS | TLS (prod), limit rozmiaru ciała, nagłówki bezpieczeństwa, jedyny publiczny port |
| TB2 | Caddy → Backend | żądania API i WS | throttling, OriginGuard (CSRF), JwtAuthGuard + sesja z bazy, RolesGuard, ValidationPipe, sprawdzanie właściciela w serwisie |
| TB3 | Backend → PostgreSQL | zapytania SQL | Prisma (parametry), rola `golabex_app` bez DDL, sieć `internal`, dziennik append-only |
| TB4 | Backend → Stripe/Resend/Supabase | wywołania wychodzące | stałe hosty z konfiguracji (brak SSRF), TLS, timeouty, klucze tylko w backendzie, walidacja odpowiedzi |
| TB5 | Stripe → webhook | zdarzenie płatności | podpis HMAC (`Stripe-Signature`), tolerancja czasu, idempotencja po `event.id`, kontrola krzyżowa kwoty |
| TB6 | Użytkownik → Administrator (logiczna) | operacje uprzywilejowane | rola z bazy, obowiązkowe MFA w sesji, brak nadawania roli ADMIN przez API, każda akcja w dzienniku |
| TB7 | Przeglądarka → Supabase (zdjęcia) | odczyt zdjęć | signed URL ważny 5 min, generowany tylko dla aukcji widocznych dla żądającego |

## 4. Przepływy danych

### 4.1. Logowanie z MFA

```mermaid
sequenceDiagram
    autonumber
    participant B as Przeglądarka
    participant C as Caddy
    participant API as Backend
    participant DB as PostgreSQL
    B->>C: POST /api/v1/auth/login {email, password}
    C->>API: + X-Forwarded-For
    API->>API: Throttler (5/min/IP), OriginGuard, walidacja DTO
    API->>DB: użytkownik po e-mailu, licznik nieudanych prób
    API->>API: Argon2id verify (na fałszywym hashu, gdy brak konta)
    alt złe dane / blokada / zablokowane konto
        API->>DB: failed_login_count++, security_event
        API-->>B: 401 Invalid email or password
    else MFA włączone
        API-->>B: 200 {mfaRequired: true} + ciasteczko wyzwania (5 min)
        B->>API: POST /auth/mfa/verify {code}
        API->>DB: sekret (odszyfrowanie AES-GCM), ostatni krok czasowy
        API->>DB: INSERT session (hash refresh), security_event LOGIN_SUCCESS
        API-->>B: 200 + __Host-gx_access + __Secure-gx_refresh
    else bez MFA
        API->>DB: INSERT session, security_event
        API-->>B: 200 + ciasteczka sesji
    end
```

Sprawdzenie blokady, porównanie hasła albo kodu i zliczenie porażki idą w jednej transakcji z `SELECT … FOR UPDATE`
na wierszu użytkownika (`LockoutService.attempt()`, `backend/src/auth/lockout.service.ts`, D33). Równoległe próby na
jedno konto są więc szeregowane i po piątej porażce kolejne nie są już oceniane. Argon2id liczy się przed transakcją,
poza blokadą wiersza. Ten sam mechanizm obsługuje `mfa/verify`, potwierdzenie hasłem (`currentPassword`) w `mfa/setup`, `mfa/enable`
i `mfa/disable` oraz kod TOTP w `mfa/enable` i `mfa/disable`.

### 4.2. Złożenie oferty

```mermaid
sequenceDiagram
    autonumber
    participant B as Przeglądarka kupującego
    participant API as Backend
    participant DB as PostgreSQL
    participant WS as Gateway WS
    participant O as Inni oglądający
    participant M as Resend
    B->>API: POST /api/v1/auctions/:id/bids {amount}
    API->>API: guardy (sesja, rola BUYER/BREEDER), DTO, throttling 10/min
    API->>DB: BEGIN; SET LOCAL lock_timeout = '2s'; SELECT auction FOR UPDATE
    API->>DB: SELECT clock_timestamp() (czas po uzyskaniu blokady)
    API->>API: reguły: ACTIVE, czas < ends_at, nie właściciel, nie najwyższy, krok, limit górny
    alt reguła odrzuca
        API->>DB: ROLLBACK; osobno INSERT security_event BID_REJECTED
        API-->>B: 409 (kod reguły, details)
    else przyjęta
        API->>DB: INSERT bid; UPDATE auction ... WHERE status='ACTIVE' AND ends_at > clock_timestamp(); COMMIT
        API-->>B: 201 {bid, auction, myAlias, serverNow}
    end
    API->>WS: bid.placed (runAfterCommit, dane publiczne, pseudonim, serverNow)
    WS-->>O: bid.placed
    API->>M: e-mail „outbid” do poprzedniego lidera (po commicie)
```

### 4.3. Płatność

```mermaid
sequenceDiagram
    autonumber
    participant B as Przeglądarka zwycięzcy
    participant API as Backend
    participant DB as PostgreSQL
    participant S as Stripe
    B->>API: POST /api/v1/auctions/:id/checkout
    API->>DB: BEGIN; płatność PENDING FOR UPDATE (winner = użytkownik, otwarta sesja albo due_at - teraz >= 35 min)
    alt otwarta sesja istnieje
        API->>DB: COMMIT
        API-->>B: {url} istniejącej sesji
    else
        API->>DB: INSERT payment_checkout_sessions (attempt, expires_at = teraz + 35 min); COMMIT
        API->>S: Checkout Session poza transakcją (kwota z bazy, card, metadata.paymentId, idempotencyKey checkout-<id próby>)
        S-->>API: session.url, session.id (timeout/5xx → 503, ponowienie z tą samą próbą)
        API->>DB: UPDATE próby SET stripe_session_id WHERE stripe_session_id IS NULL AND status = OPEN
        API-->>B: {url}
    end
    B->>S: płatność kartą testową na checkout.stripe.com
    S->>API: POST /api/v1/payments/stripe/webhook (Stripe-Signature)
    API->>API: constructEvent(rawBody, sig, secret)
    API->>DB: BEGIN; INSERT stripe_event (unikalny id); blokady: aukcja → płatność → sesje
    API->>API: payment_status = paid, kwota/waluta/paymentId zgodne, płatność PENDING, aukcja nie BLOCKED
    API->>DB: payment PAID (stripe_payment_intent), auction PAID, sesja COMPLETE; COMMIT
    Note over API,DB: płatność EXPIRED albo aukcja BLOCKED → bez zmian + PAID_AFTER_EXPIRY (HIGH)
    API-->>S: 200
    B->>API: GET /api/v1/account/won (odpytywanie statusu)
```

### 4.4. Upload zdjęcia

```mermaid
sequenceDiagram
    autonumber
    participant B as Przeglądarka hodowcy
    participant API as Backend
    participant DB as PostgreSQL
    participant S as Supabase Storage
    B->>API: POST /api/v1/auctions/:id/photos (multipart, ≤5 MB, ≤5 plików)
    API->>DB: aukcja należy do użytkownika, DRAFT albo ACTIVE bez ofert, liczba zdjęć po dodaniu ≤ 5
    API->>API: każdy plik po kolei: sygnatura bajtów (JPEG/PNG/WebP), sharp (25 Mpx, concurrency 1): resize, WebP, bez metadanych
    API->>S: upload wszystkich <auctionId>/<uuid>.webp (service key)
    API->>DB: jedna transakcja: INSERT auction_photo ×N, INSERT auction_revision
    Note over API,S: błąd na dowolnym kroku → usunięcie obiektów wgranych w tym żądaniu (wszystko albo nic)
    API-->>B: 201 {photos}
```

## 5. Struktura repozytorium (docelowa)

```
GolabEx/
  backend/
    prisma/                 schema.prisma, migracje
    src/
      main.ts, app.module.ts
      config/               walidacja .env, stałe bezpieczeństwa
      common/               guardy, dekoratory, filtr wyjątków, logowanie, prisma
      auth/                 rejestracja, logowanie, sesje, reset, MFA, profil i hasło (/account), blokowanie użytkowników przez admina (D34)
      breeder-applications/ wniosek hodowcy: strona użytkownika i decyzje admina
      auctions/             katalog, CRUD, historia zmian, zdjęcia (Supabase, przetwarzanie obrazów), widoczność, moderacja
      bids/                 składanie ofert, reguły
      realtime/             gateway WS /auctions + serwis emisji (importowany przez bids, auctions, auth, payments)
      payments/             zamykanie i wygaszanie, Stripe Checkout, webhook
      reports/              zgłoszenia aukcji i decyzje adminów
      security-events/      zapis i przegląd dziennika, alerty HIGH (D41)
      mail/                 Resend albo Mailpit przez fetch, szablony, limity na odbiorcę
      scheduler/            kiedy uruchomić zadania z payments i alerty (D40, D41)
      cli/                  create-admin, seed-dev
    test/                   e2e (baza golabex_test)
  frontend/
    app/                    strony (App Router)
    components/
    lib/                    klient API, typy
    proxy.ts                CSP z nonce
  db/init/                  role bazy i bazy test/shadow (D16)
  caddy/Caddyfile
  scripts/init-env.mjs      generowanie lokalnych sekretów (D32)
  docker-compose.yml        lokalnie: caddy, frontend, backend, postgres, migrate, mailpit, profil stripe
  docker-compose.override.example.yml  opcjonalny Postgres na 127.0.0.1:5432 (sieć devdb)
  docker-compose.prod.yml   nadpisanie produkcyjne: TLS, tylko porty 80/443, bez mailpit i stripe (D44)
  db/maintenance/           skrypt retencji (D15 p.6)
  docs/
  .env.example
  README.md
```

## 6. Środowiska

| Środowisko | Gdzie | Różnice |
|---|---|---|
| lokalne (dev) | `docker compose up` u każdego członka zespołu | `http://localhost:8080`, Swagger włączony, Mailpit na `127.0.0.1:8025`, Stripe CLI w profilu `stripe` przekazuje webhooki, Postgres na `127.0.0.1:5432` tylko przez override (sieć `devdb`), build produkcyjny Next ze ścisłym CSP |
| test (CI) | GitHub Actions | Postgres jako usługa, zewnętrzne API zamockowane |
| produkcja (scenariusz) | `11-scenariusz-wdrozenia.md` | TLS, HSTS, Swagger wyłączony, sekrety poza repo, backupy, monitoring |
