# 02 - Architektura systemu, przepływ danych i granice zaufania

Wymaganie: PDF §2 (architektura) i §3 („Diagram architektury systemu, uwzględniający przepływ danych oraz
granice zaufania”). Decyzje: D1, D2, D3, D10, D11, D12, D16, D25.

## 1. Komponenty

| Komponent | Technologia | Odpowiedzialność | Zaufanie |
|---|---|---|---|
| Przeglądarka | Next.js (kod kliencki) | UI, wywołania `/api`, odbiór WebSocket | **niezaufany**: wszystko, co przychodzi z przeglądarki, jest wejściem atakującego |
| Caddy | reverse proxy | jedyny publiczny port; routing, TLS (prod), nagłówki wspólne, limit rozmiaru żądania | zaufany, brzeg systemu |
| Frontend | Next.js server | serwuje strony i zasoby statyczne, generuje nonce CSP; **bez sekretów, bez dostępu do bazy** | zaufany, ale nie podejmuje decyzji bezpieczeństwa |
| Backend | NestJS | REST API `/api/v1`, WebSocket `/socket.io`, logika biznesowa, uwierzytelnianie, autoryzacja, walidacja, harmonogram, integracje | zaufany, **jedyne miejsce decyzji** |
| Migrate | Prisma CLI (kontener jednorazowy) | `prisma migrate deploy` jako `golabex_migrator` | zaufany, działa tylko przy wdrożeniu |
| PostgreSQL | baza relacyjna | dane aplikacji, sesje, dziennik zdarzeń | zaufany, sieć wewnętrzna |
| Stripe | zewnętrzne API | Checkout (płatność), webhook (potwierdzenie) | **częściowo zaufany**: odpowiedzi API przez TLS; webhook tylko po weryfikacji podpisu |
| Resend | zewnętrzne API | wysyłka e-maili | częściowo zaufany; awaria nie wpływa na stan |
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
        subgraph EDGE["Strefa 1: sieć edge"]
            CADDY["Caddy<br/>:8080 lokalnie / :443 prod"]
            FE["Frontend Next.js<br/>bez sekretów"]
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
    API->>DB: BEGIN; SELECT auction FOR UPDATE
    API->>API: reguły: ACTIVE, now() < ends_at, nie właściciel, nie najwyższy, krok, limit górny
    API->>DB: INSERT bid; UPDATE auction (cena, ends_at przy anti-sniping); COMMIT
    API-->>B: 201 {bid, auction}
    API->>WS: bid.placed (dane publiczne, pseudonim)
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
    API->>DB: płatność PENDING tej aukcji, winner_id = użytkownik
    API->>S: Checkout Session (kwota z bazy, metadata.paymentId, idempotency key)
    S-->>API: session.url, session.id
    API->>DB: zapis session_id
    API-->>B: {url}
    B->>S: płatność kartą testową na checkout.stripe.com
    S->>API: POST /api/v1/payments/stripe/webhook (Stripe-Signature)
    API->>API: constructEvent(rawBody, sig, secret)
    API->>DB: BEGIN; INSERT stripe_event (unikalny id); sprawdź kwotę/walutę/paymentId; payment PAID; auction PAID; COMMIT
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
    API->>DB: aukcja należy do użytkownika, brak ofert, liczba zdjęć < 5
    API->>API: sygnatura bajtów (JPEG/PNG/WebP), sharp: dekodowanie z limitem pikseli, resize, WebP, bez metadanych
    API->>S: upload <auctionId>/<uuid>.webp (service key)
    API->>DB: INSERT auction_photo, INSERT auction_revision
    API-->>B: 201 {photo}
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
      auth/                 rejestracja, logowanie, sesje, reset, MFA
      users/                profil, konto
      breeder-applications/
      auctions/             katalog, CRUD, zdjęcia, historia zmian
      bids/                 składanie ofert, reguły, gateway WS
      payments/             Stripe Checkout, webhook
      reports/              zgłoszenia
      admin/                endpointy administratora
      security-events/      dziennik, alerty
      mail/                 Resend, szablony
      storage/              Supabase, przetwarzanie zdjęć
      scheduler/            zamykanie aukcji, wygasanie płatności
      cli/                  create-admin, seed-dev
    test/                   e2e
  frontend/
    app/                    strony (App Router)
    components/
    lib/                    klient API, typy
    proxy.ts                CSP z nonce
  db/init/                  role bazy (D16)
  caddy/Caddyfile
  docker-compose.yml
  docs/
  .env.example
  README.md
```

## 6. Środowiska

| Środowisko | Gdzie | Różnice |
|---|---|---|
| lokalne (dev) | `docker compose up` u każdego członka zespołu | `http://localhost:8080`, Swagger włączony, Stripe CLI w profilu `stripe` przekazuje webhooki, Postgres opcjonalnie na `127.0.0.1:5432` |
| test (CI) | GitHub Actions | Postgres jako usługa, zewnętrzne API zamockowane |
| produkcja (scenariusz) | `11-scenariusz-wdrozenia.md` | TLS, HSTS, Swagger wyłączony, sekrety poza repo, backupy, monitoring |
