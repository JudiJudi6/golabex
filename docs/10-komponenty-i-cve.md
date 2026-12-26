# 10 - Wykaz komponentów i analiza znanych podatności

Wymaganie: PDF §4: „wykaz wykorzystywanych technologii, bibliotek i innych istotnych komponentów … wraz z ich
wersjami … sprawdzić informacje o znanych podatnościach (np. CVE), wskazać źródła informacji oraz ocenić, czy
podatności dotyczą używanych wersji i sposobu wykorzystania komponentów w aplikacji”. OWASP A03:2025.

## 1. Metoda analizy

1. **Wykaz**: wersje z `pnpm-lock.yaml` (nie z `package.json`: liczy się wersja faktycznie zainstalowana),
   obrazy Dockera z digestem. Wykaz pełny (z zależnościami przechodnimi) to SBOM CycloneDX z CI.
2. **Źródła podatności**:
   - GitHub Advisory Database: https://github.com/advisories (ekosystem npm),
   - NVD: https://nvd.nist.gov/,
   - OSV: https://osv.dev/ (agreguje GHSA, NVD, ekosystemy),
   - `pnpm audit` (GHSA), Dependabot alerts,
   - komunikaty bezpieczeństwa producentów: Next.js/Vercel, NestJS, Prisma, PostgreSQL (https://www.postgresql.org/support/security/), Caddy, Node.js (https://nodejs.org/en/blog/vulnerability).
3. **Ocena każdej podatności**: czy dotyczy **naszej wersji** (zakres wersji podatnych) i **naszego użycia**
   (czy wywołujemy podatną funkcję / mamy podatną konfigurację). Wynik: `DOTYCZY` (naprawa), `NIE DOTYCZY WERSJI`,
   `NIE DOTYCZY UŻYCIA` (z uzasadnieniem), `ZAAKCEPTOWANE` (z uzasadnieniem i terminem).
4. Analiza powtarzana przy każdej aktualizacji zależności i przed oddaniem projektu; data analizy przy każdym wierszu.

## 2. Komponenty (planowane wersje)

Wersje z rejestru npm i Docker Hub na 2026-12-23. Prisma przypięta na 7.9.1 (E0a): `prisma` 7.10.x opublikowano tokenem bota bez atestacji provenance, a 7.9.1 (CLI, klient, adapter) ma atestację SLSA z GitHub Actions; `trustPolicy: no-downgrade` (D21) odrzucił 7.10.1, polityka zostaje bez wyjątku. **Przy scaffoldzie wpisujemy wersje z lockfile'a** i datę.

### 2.1. Środowisko i infrastruktura

| Komponent | Wersja planowana | Rola | Uzasadnienie wyboru |
|---|---|---|---|
| Node.js | 24.x LTS | runtime backendu i frontu | LTS z poprawkami bezpieczeństwa |
| pnpm | 12.x (≥ 10.16, przypięty w `packageManager`) | menedżer pakietów | lockfile, blokada skryptów instalacyjnych, `minimumReleaseAge` (D21) |
| PostgreSQL (obraz `postgres:18-alpine`) | 18.x | baza danych | dojrzała linia (19.0 dopiero wydana, odczekujemy); `PGDATA` obrazu 18 to `/var/lib/postgresql/18/docker`, wolumen pod `/var/lib/postgresql` (ENG-33) |
| Mailpit (obraz `axllent/mailpit`, po digest) | ≥ 1.16 | przechwytywanie e-maili tylko lokalnie (D22) | bez nowej zależności npm (HTTP API); brak uwierzytelnienia, dlatego nigdy w produkcji |
| Stripe CLI (obraz `stripe/stripe-cli`, po digest, profil `stripe`) | aktualna | przekazywanie webhooków lokalnie | tylko dev; od E6 bez roota |
| Caddy (obraz `caddy:2-alpine`) | 2.11.x | reverse proxy, TLS | D2 |
| Docker Engine / Compose | 27.x / 2.32+ | uruchomienie | wymaganie projektu |

### 2.2. Backend

| Pakiet | Wersja planowana | Rola |
|---|---|---|
| `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express` | 12.7.x | framework HTTP |
| `@nestjs/jwt` | 12.0.x | podpis i weryfikacja JWT |
| `@nestjs/throttler` | 6.8.x | limity żądań |
| ~~`@nestjs/schedule`~~ | - | nie dodajemy: `setTimeout` planowany po końcu przebiegu (D40, przegląd E6) |
| `@nestjs/swagger` | 12.2.x | OpenAPI (tylko poza produkcją) |
| `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io` | 12.7.6 / 4.8.4 (engine.io 6.6.13) | aktualizacje na żywo |
| `prisma`, `@prisma/client`, `@prisma/adapter-pg` | 7.9.1 (jedna linia dla trzech pakietów, z provenance) | ORM i migracje; `prisma` 8.x to nowa architektura bez odpowiadającego `@prisma/client`, odrzucona przy scaffoldzie (2026-12-23) |
| `class-validator`, `class-transformer` | 0.15.x / 0.5.x | walidacja DTO |
| `argon2` | 0.45.x | hash haseł |
| `otplib` | 13.x | TOTP; v13 ciągnie `@otplib/core`, `hotp`, `totp`, `uri`, `plugin-crypto-noble` (`@noble/hashes`), `plugin-base32-scure` (`@scure/base`); API: async `verify` z `epochTolerance` i `timeStep` (przegląd E2) |
| `qrcode` | 1.5.x | QR do konfiguracji MFA; zależności `dijkstrajs`, `pngjs`, `yargs@15` (`yargs` tylko dla bin, nieużywany przez `toDataURL`); `pnpm audit` przy dodaniu w E2 (D13 przeglądu E2) |
| `helmet` | 9.x | nagłówki bezpieczeństwa API |
| `cookie-parser` | 1.4.x | odczyt ciasteczek |
| `nestjs-pino`, `pino` | 5.x / 10.x | logi JSON z redakcją |
| `sharp` | 0.35.6 (`~0.35.6`; libvips 8.18.8, libwebp 1.6.0) | dekodowanie i przekodowanie zdjęć (T7 E4); binaria `@img/sharp-*` instalowane skryptem z listy `allowBuilds` (D33) |
| `stripe` | 23.4.0 (API `2026-12-16.endive`, przypięte w kodzie) | Stripe API (Checkout, webhook); bez zależności wykonawczych; `pnpm audit --prod` przy dodaniu (2026-12-25) bez znalezisk |
| ~~`@supabase/supabase-js`~~ | - | nie dodajemy: Storage API wołane wbudowanym `fetch` (D37, przegląd E4) |
| `@types/multer` | 2.3.x (dev) | typy plików z `FilesInterceptor`; sam multer 2.5.0 (z busboy 1.6.0) przychodzi z `@nestjs/platform-express`, backend go nie importuje (domyślny `memoryStorage`) |
| `jest`, `supertest`, `ts-jest` | 30.x | testy |

### 2.3. Frontend

| Pakiet | Wersja planowana | Rola |
|---|---|---|
| `next` | 16.5.x | framework |
| `react`, `react-dom` | 19.3.x | UI |
| `tailwindcss`, `@tailwindcss/postcss` | 4.3.x | style |
| `socket.io-client` | 4.8.4 (frontend: runtime; backend: tylko testy) | odbiór aktualizacji |
| `typescript` | 6.0.x | typy (oba pakiety); 7.x odrzucone przy scaffoldzie: `ts-jest` wymaga `<7`, `@nestjs/cli` `~6.0` (2026-12-23) |
| `eslint` + reguły `react/no-danger`, zakaz `*Unsafe` | 10.x | statyczne reguły bezpieczeństwa |

### 2.4. Dodane w E1 (wersje z `pnpm-lock.yaml`, 2026-12-23)

| Komponent | Wersja | Rola | Uwagi |
|---|---|---|---|
| `@nestjs/jwt` (→ `jsonwebtoken` 9.0.3) | 12.0.5 | podpis i weryfikacja access JWT | algorytm, `iss`, `aud` przypięte (D3) |
| `argon2` | 0.45.3 | hash Argon2id | natywny dodatek: jedyny pakiet z `allowBuilds` w `pnpm-workspace.yaml` (D21), budowany przy instalacji |
| `cookie-parser` (→ `cookie` 0.7.2) | 1.4.7 | odczyt ciasteczek sesji | bez podpisu ciasteczek: wartości to losowe tokeny i JWT |
| `@types/cookie-parser` | 1.4.10 | typy (dev) | - |
| `jest`, `ts-jest`, `@types/jest` w `frontend` | 30.5.x / 29.4.x / 30.0.x | testy `frontend/lib` (R5) | tylko dev, ta sama linia co backend |
| lista haseł SecLists `Passwords/Common-Credentials/10k-most-common.txt` | 10 001 wierszy, sha256 `68782d6a4a19a4768d5f15dd66bd534e7a33055cc755411e33f16d18c50fdcce` | polityka haseł (D5) | licencja MIT; plik w repo (`backend/src/auth/common-passwords.txt`), bez pobierania w czasie działania; tylko 10 wpisów ma ≥ 12 znaków (`13`) |

Bez nowych zależności: transport e-mail przez `fetch` (R1), agregacja zdarzeń i semafor Argon2 we własnym kodzie,
serializacja odświeżania przez Web Locks API przeglądarki.

### 2.5. Dodane w E2 (wersje z `pnpm-lock.yaml`, 2026-12-24)

| Komponent | Wersja | Rola | Uwagi |
|---|---|---|---|
| `otplib` (→ `@otplib/core`, `hotp`, `totp`, `uri`, `plugin-crypto-noble`, `plugin-base32-scure` 13.6.0) | 13.6.0 | generowanie sekretu, URI `otpauth://` i weryfikacja TOTP | `verify` z `epochTolerance: 30`, zwracany `timeStep` zapisywany warunkowym `UPDATE` (ochrona przed powtórką); `afterTimeStep` nieużywany |
| `qrcode` | 1.5.4 | QR jako data URL w `mfa/setup` | używamy tylko `toDataURL`; `yargs` z jego zależności służy wyłącznie binarce CLI |
| `@types/qrcode` | 1.5.6 | typy (dev) | - |

### 2.6. CI i łańcuch dostaw, dodane w E0b (2026-12-26, D43)

W YAML nie ma komentarzy, więc wersję odpowiadającą skrótowi podaje ta tabela. SHA odczytane z tagów przez API GitHuba, commity z poprawnym podpisem.

| Akcja albo narzędzie | Wersja | Przypięcie | Rola |
|---|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` | kod repozytorium, `persist-credentials: false` |
| `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` | Node według `.nvmrc`, bez pamięci podręcznej |
| `actions/upload-artifact` | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | artefakt `sbom-cyclonedx` |
| gitleaks (`ghcr.io/gitleaks/gitleaks`) | v8.30.1 | `sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f` | skan sekretów w całej historii, kontener bez sieci |
| pnpm | 12.30.1 | sha512 w `packageManager` | instalacja, audyt, podpisy rejestru, SBOM |

Bez nowych pakietów npm. Akcje, Dockerfile i compose aktualizuje Dependabot; digest gitleaksa zmieniamy ręcznie w `ci.yml` i tutaj.
Nową akcję przypinamy po SHA z `gh api repos/<właściciel>/<repo>/git/ref/tags/<tag>` (tag z adnotacją trzeba rozwinąć do commita).

## 3. Znane podatności do sprawdzenia (historyczne, w komponentach tego stacku)

Lista **kandydatów do analizy**, znanych z historii tych komponentów. Przy analizie dla każdego potwierdzamy
identyfikator i zakres wersji w GHSA/NVD, sprawdzamy wersję z lockfile'a i opisujemy użycie.

| CVE | Komponent | Opis | Wersje naprawione (do potwierdzenia) | Wstępna ocena dla GołąbEx |
|---|---|---|---|---|
| CVE-2025-29927 | Next.js | ominięcie middleware nagłówkiem `x-middleware-subrequest` | 12.3.5, 13.5.9, 14.2.25, 15.2.3 | nie dotyczy wersji 16.x; i tak nie opieramy autoryzacji na middleware (P37) |
| CVE-2025-55182 (+ CVE-2025-66478 dla Next.js) | React Server Components | „React2Shell”: zdalne wykonanie kodu przez deserializację żądań do Server Functions | React 19.0.1 / 19.1.2 / 19.2.1 i odpowiadające wersje Next | **mitigated by version**: potwierdzić przy scaffoldzie, że 19.3.x/16.5.x zawierają poprawkę; dodatkowo frontend nie ma Server Actions ani Route Handlers (D2, CEO-3), ale podatność dotyczyła samej obsługi protokołu RSC, więc zakaz nie zastępuje wersji |
| CVE-2025-55183, CVE-2025-55184, CVE-2025-67779 | React Server Components | ujawnienie kodu Server Functions, DoS | j.w. | j.w. (**mitigated by version**) |
| CVE-2025-47935, CVE-2025-47944, CVE-2025-48997, CVE-2025-7338 | multer (przez `@nestjs/platform-express`) | DoS: wyciek pamięci, awaria procesu przy zniekształconym multipart albo pustej nazwie pola | multer 2.0.0-2.0.2 | **NIE DOTYCZY WERSJI** (2026-12-24): lockfile ma multer 2.5.0; dodatkowo limity `fileSize`, `files`, `fields: 0`, `parts: 6`, multipart parsowany dopiero po guardach (`uploads.md` §1); `pnpm audit --prod` bez wyników |
| CVE-2024-45296 | path-to-regexp (Express) | ReDoS w dopasowaniu tras | 0.1.10, 8.0.0 | sprawdzić wersję przechodnią |
| CVE-2024-45590 | body-parser (Express) | DoS przy kodowaniu URL | 1.20.3 | API przyjmuje JSON; sprawdzić wersję |
| CVE-2024-47764 | cookie | wstrzyknięcie znaków w nazwę/ścieżkę/domenę ciasteczka | 0.7.0 | **NIE DOTYCZY WERSJI** (2026-12-23): lockfile ma `cookie` 0.7.2 (przez `cookie-parser` 1.4.7 i Express); nazwy i ścieżki ciasteczek są stałymi w `auth.constants.ts` |
| CVE-2024-37890 | ws (Socket.IO) | DoS przez żądanie z wieloma nagłówkami | ws 8.17.1 | WebSocket publiczny: dotyczy, jeśli wersja podatna |
| CVE-2022-23529, CVE-2022-23539/40/41 | jsonwebtoken (przez `@nestjs/jwt`) | słabości weryfikacji (klucze, algorytmy) | 9.0.0 | **NIE DOTYCZY WERSJI** (2026-12-23): lockfile ma `jsonwebtoken` 9.0.3; dodatkowo `algorithms: ['HS256']`, `issuer` i `audience` przypięte w `JwtModule` (P02, test V07) |
| CVE-2019-18413 | class-validator | obejście walidacji przy niezdefiniowanym typie (`forbidUnknownValues`) | domyślne `true` od 0.14.0 | ustawiamy `forbidUnknownValues: true` jawnie (D17) |
| CVE-2023-4863 | libwebp (w `sharp`) | przepełnienie sterty przy dekodowaniu WebP | libwebp 1.3.2 (sharp 0.32.6) | **NIE DOTYCZY WERSJI** (2026-12-24): `sharp.versions` zgłasza libwebp 1.6.0 w sharp 0.35.6; klasa podatności (parsery obrazów) zostaje, więc ograniczenie skutków: sygnatura przed dekodowaniem, 25 Mpx, `failOn: 'error'`, jeden obraz naraz, kontener bez uprawnień (ENG-17, D25) |
| - | Stripe (limit kwoty PLN) | nie CVE: minimum 2,00 PLN; górna granica dla kart to 12 cyfr, dla pozostałych metod 99 999 999 w najmniejszej jednostce | - | **POTWIERDZONE** (2026-12-25, https://docs.stripe.com/currencies): nasz zakres 200-99 999 999 gr mieści się w limitach (ENG-5) |
| (do wyszukania) | PostgreSQL 18.x, Caddy 2.11.x, Node.js 24.x | biuletyny producentów | - | przypięcie najnowszej wersji poprawkowej |

## 4. Wyniki analizy

Wypełniamy po scaffoldzie (E0) i przed oddaniem projektu.

| Data | Narzędzie | Wynik | Działanie |
|---|---|---|---|
| 2026-12-23 (E1) | `pnpm audit --audit-level=low` | 9 ostrzeżeń (4 high, 5 moderate), wszystkie przechodnie przez narzędzia: `prisma` CLI → `mysql2` (GHSA-3f6p-5ww8-9rcr, GHSA-rgwj-5xj2-c3m3, GHSA-f763-mv98-7rv9), `@prisma/config` → `deepmerge-ts` (GHSA-ggr8-5vv4-36mx) i `effect` (GHSA-7589-6fvf-x4pw); `jest` → `glob` (GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c) i `minimatch` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) | **NIE DOTYCZY UŻYCIA**: `mysql2` to sterownik MySQL dołączony do CLI Prismy, a używamy wyłącznie PostgreSQL przez `@prisma/adapter-pg`; `deepmerge-ts` i `effect` przetwarzają tylko nasz `prisma.config.ts` w czasie migracji, bez danych od użytkownika; `glob`/`minimatch` działają tylko w runnerze testów na naszych wzorcach. Aktualizacja wymaga nowszej Prismy, przypiętej na 7.9.1 z powodu provenance (§2): **ZAAKCEPTOWANE** do E8, sprawdzić ponownie przy aktualizacji Prismy |
| 2026-12-24 (E2) | `pnpm audit --prod` po dodaniu `otplib` 13.6.0 i `qrcode` 1.5.4 | „No known vulnerabilities found” (zależności produkcyjne) | brak działań; ostrzeżenia narzędziowe z E1 bez zmian |
| 2026-12-25 (E4) | `pnpm audit` po dodaniu `sharp` 0.35.6 | te same 9 ostrzeżeń (4 high, 5 moderate) w narzędziach co w E1, żadne w `sharp` | brak działań; ocena z E1 bez zmian (SD31) |
| 2026-12-25 (E5) | `pnpm audit` po dodaniu `socket.io` i `socket.io-client` | zależności produkcyjne: 0; te same 9 ostrzeżeń (4 high, 5 moderate) w narzędziach co w E1 | brak działań; ocena z E1 bez zmian (SD31) |
| 2026-12-25 (E6) | `pnpm audit --prod`, `pnpm audit` i zapytanie do OSV o `stripe` 23.4.0 | zależności produkcyjne: 0; OSV bez wpisów dla `stripe`; te same 9 ostrzeżeń (4 high, 5 moderate) w narzędziach co w E1 | brak działań; ocena z E1 bez zmian (SD31) |
| 2026-12-26 (E0b) | `pnpm audit --prod --ignore-workspace`, `pnpm audit --audit-level=high`, `pnpm audit signatures` | zależności produkcyjne: 0; te same 9 ostrzeżeń (4 high, 5 moderate) co w E1; 858 pakietów z poprawnym podpisem rejestru | 4 `high` (GHSA-3f6p-5ww8-9rcr, GHSA-f763-mv98-7rv9, GHSA-7589-6fvf-x4pw, GHSA-ggr8-5vv4-36mx) wpisane do `audit.ignore` z oceną z E1 (D43, SD31). Sprawdzone, że w `node_modules` obrazu backendu nie ma `prisma`, `mysql2`, `effect` ani `deepmerge-ts` |
| 2026-12-26 (E0b) | OSV-Scanner 2.8.1 na `pnpm-lock.yaml` (ręcznie, nie w CI) | 858 pakietów; 9 identyfikatorów, te same co w `pnpm audit` | brak działań |
| - | Trivy na obrazach Dockera | - | - |
