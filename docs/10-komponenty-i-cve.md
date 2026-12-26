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

## 2. Komponenty (wersje zainstalowane)

Stan na 2026-12-26. Pakiety npm: wersje z `pnpm-lock.yaml`. Obrazy: digest z `docker-compose.yml` i plików Dockerfile,
wersja odczytana z programu uruchomionego w tym obrazie. W lockfile jest 858 wpisów: 841 pakietów aplikacji i narzędzi oraz
17 pakietów samego pnpm. Tabele zawierają zależności bezpośrednie i te przechodnie, które obsługują dane z zewnątrz.

### 2.1. Środowisko i infrastruktura

| Komponent | Wersja | Digest obrazu (sha256) | Rola | Uwagi |
|---|---|---|---|---|
| Node.js (`node:24-alpine`) | 24.24.0, Alpine 3.25.1, OpenSSL 3.5.10, undici 7.30.4 | `deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f` | runtime backendu i frontu | linia LTS; npm, npx, corepack i yarn z obrazu bazowego są usunięte z naszych obrazów uruchomieniowych (D50, §4.3) |
| pnpm | 12.30.1 (`packageManager`) | - | menedżer pakietów | lockfile, blokada skryptów instalacyjnych, `minimumReleaseAge` (D21) |
| PostgreSQL (`postgres:18-alpine`) | 18.7, Alpine 3.25.1 | `8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5` | baza danych | najnowsza wersja linii 18; `PGDATA` obrazu 18 to `/var/lib/postgresql/18/docker`, wolumen pod `/var/lib/postgresql` (ENG-33); obraz zawiera `gosu` 1.20 (§4.3) |
| Caddy (`caddy:2-alpine`) | 2.11.9 (Go 1.27.3), Alpine 3.24.4 | `003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0` | reverse proxy | D2; najnowsze wydanie Caddy, ale zbudowane starszym Go (§3.1) |
| Mailpit (`axllent/mailpit`) | 1.35.1 (Go 1.27.5), Alpine 3.25.0 | `1f1a10999bb1ff72519f4d2693b1e08d878dd90f3beeb6abb5ecf1889f960721` | przechwytywanie e-maili tylko lokalnie (D22) | bez nowej zależności npm (HTTP API); brak uwierzytelnienia, dlatego nigdy w produkcji |
| Stripe CLI (`stripe/stripe-cli`) | 1.57.0, Alpine 3.22.8 | `06cd14c5758daa6f7b5155b911a8d7b6c0499d069fdad5f3a05a6e4d11779585` | przekazywanie webhooków lokalnie | tylko dev, profil `stripe`, bez roota |
| Docker Engine / Compose | 27.5.1 / 2.32.4 | - | uruchomienie | wersja na komputerze, na którym wykonano analizę; projekt jej nie przypina |

Wszystkie pięć digestów było 2026-12-26 zgodnych z bieżącym tagiem w Docker Hub, więc nowszych obrazów pod tymi tagami nie ma.

### 2.2. Backend

| Pakiet | Wersja | Rola i uwagi |
|---|---|---|
| `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express` | 12.7.3 | framework HTTP |
| `@nestjs/websockets`, `@nestjs/platform-socket.io` | 12.7.6 | WebSocket |
| `@nestjs/jwt` | 12.0.5 | podpis i weryfikacja access JWT; algorytm, `iss`, `aud` przypięte (D3) |
| `@nestjs/throttler` | 6.8.0 | limity żądań |
| `@nestjs/swagger` | 12.1.3 | OpenAPI, tylko poza produkcją (`backend/src/app.setup.ts`) |
| `socket.io` | 4.8.4 | aktualizacje na żywo |
| `prisma` (dev), `@prisma/client`, `@prisma/adapter-pg` | 7.9.1 | ORM i migracje. Przypięte: 7.10.x opublikowano bez atestacji provenance i `trustPolicy: no-downgrade` (D21) odrzucił 7.10.1; `prisma` 8.x to nowa architektura bez odpowiadającego `@prisma/client` |
| `pg` | 8.23.1 | sterownik PostgreSQL |
| `class-validator` / `class-transformer` | 0.15.1 / 0.5.1 | walidacja DTO |
| `argon2` | 0.45.3 | hash Argon2id; natywny dodatek z listy `allowBuilds` (D21) |
| `otplib` | 13.6.0 | TOTP; `verify` z `epochTolerance: 30`, zwracany `timeStep` zapisywany warunkowym `UPDATE` (ochrona przed powtórką) |
| `qrcode` | 1.5.4 | QR do MFA; używamy tylko `toDataURL`, `yargs` z jego zależności służy binarce CLI |
| `helmet` | 9.0.0 | nagłówki bezpieczeństwa API |
| `cookie-parser` | 1.4.7 | odczyt ciasteczek; bez podpisu, bo wartości to losowe tokeny i JWT |
| `nestjs-pino` / `pino` / `pino-http` | 5.3.2 / 10.4.0 / 11.0.0 | logi JSON z redakcją |
| `sharp` | 0.35.6 (libvips 8.18.8, libwebp 1.6.0, librsvg 2.63.4) | dekodowanie i przekodowanie zdjęć (D33) |
| `stripe` | 23.4.0 (API `2026-12-16.endive`, przypięte w kodzie) | Checkout i webhook; bez zależności wykonawczych |
| `reflect-metadata` / `rxjs` | 0.2.2 / 7.8.2 | wymagane przez NestJS |
| dev: `jest`, `ts-jest`, `supertest`, `@nestjs/testing`, `socket.io-client` | 30.5.2, 29.4.15, 7.3.2, 12.7.3, 4.8.4 | testy |
| lista haseł SecLists `10k-most-common.txt` | 10 001 wierszy, sha256 `68782d6a4a19a4768d5f15dd66bd534e7a33055cc755411e33f16d18c50fdcce` | polityka haseł (D5); licencja MIT; plik w repo (`backend/src/auth/common-passwords.txt`), bez pobierania w czasie działania; tylko 10 wpisów ma ≥ 12 znaków (`13`) |

Świadomie nie dodane: `@nestjs/schedule` (`setTimeout` planowany po końcu przebiegu, D40), `@supabase/supabase-js` (Storage
API wołane wbudowanym `fetch`, D37), klient Resend (`fetch`, R1).

### 2.3. Frontend i narzędzia

| Pakiet | Wersja | Rola i uwagi |
|---|---|---|
| `next` | 16.5.3 | framework; ma wbudowaną własną kopię React i `react-server-dom-*` (`19.3.0-canary-89d7b2b4-20261123`) |
| `react`, `react-dom` | 19.3.1 | UI |
| `socket.io-client` | 4.8.4 | odbiór aktualizacji |
| `tailwindcss`, `@tailwindcss/postcss` (dev) | 4.3.5 | style, tylko podczas budowania |
| `typescript` (dev) | 6.0.3 | 7.x odrzucone: `ts-jest` wymaga `<7`, `@nestjs/cli` `~6.0` (2026-12-23) |
| `eslint` / `typescript-eslint` (dev) | 10.17.0 / 8.76.0 | statyczne reguły bezpieczeństwa (`react/no-danger`, zakaz `*Unsafe`) |

### 2.4. Zależności przechodnie na ścieżce żądania

| Pakiet | Wersja | Skąd |
|---|---|---|
| `express` | 5.3.0 | `@nestjs/platform-express` |
| `body-parser`, `qs`, `path-to-regexp`, `proxy-addr`, `cookie` | 2.4.0, 6.17.2, 8.4.2, 2.0.8, 0.7.2 | `express`, `cookie-parser`, NestJS |
| `multer` (→ `busboy`) | 2.5.0 (1.6.0) | `@nestjs/platform-express`; domyślny `memoryStorage` |
| `jsonwebtoken` (→ `jws`) | 9.0.3 (4.0.1) | `@nestjs/jwt` |
| `engine.io`, `socket.io-parser`, `ws` | 6.6.13, 4.2.8, 8.23.4 | `socket.io` |
| `validator` | 13.15.35 | `class-validator` |

`axios` nie występuje w lockfile.

### 2.5. CI i łańcuch dostaw, dodane w E0b (2026-12-26, D43)

W YAML nie ma komentarzy, więc wersję odpowiadającą skrótowi podaje ta tabela. SHA odczytane z tagów przez API GitHuba, commity z poprawnym podpisem.

| Akcja albo narzędzie | Wersja | Przypięcie | Rola |
|---|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` | kod repozytorium, `persist-credentials: false` |
| `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` | Node według `.nvmrc`, bez pamięci podręcznej |
| `actions/upload-artifact` | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | artefakt `sbom-cyclonedx` |
| gitleaks (`ghcr.io/gitleaks/gitleaks`) | v8.30.1 | `sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f` | skan sekretów w historii gita (ograniczenie dla commitów scalających: D43), kontener bez sieci |
| pnpm | 12.30.1 | sha512 w `packageManager` | instalacja, audyt, podpisy rejestru, SBOM |

Bez nowych pakietów npm. Akcje, Dockerfile i compose aktualizuje Dependabot; digest gitleaksa zmieniamy ręcznie w `ci.yml` i tutaj.
Nową akcję przypinamy po SHA z `gh api repos/<właściciel>/<repo>/git/ref/tags/<tag>` (tag z adnotacją trzeba rozwinąć do commita).

## 3. Znane podatności i ocena

Data sprawdzenia wszystkich wierszy: **2026-12-26**. Zakresy wersji pochodzą z podanego źródła, nasza wersja z §2.
`DOTYCZY` oznacza, że podatny kod jest w używanej wersji i nasza konfiguracja go używa.

### 3.1. Dotyczące nas: Caddy

Lokalnie Caddy słucha zwykłego HTTP na `127.0.0.1`. W produkcji (`docker-compose.prod.yml`, D44) jest dostępny z internetu, kończy TLS i sam
pobiera certyfikat (ACME). Dlatego oceniamy oba środowiska osobno. Źródła: podane ostrzeżenie, kod Caddy 2.11.9 i bibliotek w wersjach z jego
`go.mod` (certmagic 0.25.6, acmez 3.1.7) oraz biblioteki Go 1.27.3. Awarii nie odtwarzaliśmy.

| CVE | Opis i wersje naprawione | Lokalnie | Produkcja |
|---|---|---|---|
| [CVE-2026-97054](https://pkg.go.dev/vuln/GO-2026-6859) | wyścig w `net/http`: serwer HTTP/1 z limitem ciała (`MaxBytesReader`) może się zatrzymać, gdy czyta ciało równolegle z zapisem nagłówków odpowiedzi; Go 1.26.11, 1.27.4 | **DOTYCZY**: `caddy/Caddyfile` ustawia `request_body max_size` przed `reverse_proxy`, a Caddy realizuje limit przez `http.MaxBytesReader` (`requestbody.go`); port tylko na `127.0.0.1` | **DOTYCZY**, z internetu i bez logowania: HTTP/1.1 jest włączone obok HTTP/2. Skutek: przerwa do restartu kontenera |
| [CVE-2026-97044](https://pkg.go.dev/vuln/GO-2026-7051) | nadmierne użycie CPU przy zamianie długiej nazwy hosta Unicode na ASCII; Go 1.26.12, 1.27.5, `golang.org/x/net` 0.64.0 | **DOTYCZY, ostrożnie**: `net/http` zamienia nazwę hosta, wysyłając żądanie do backendu. Serwer Go odrzuca niedozwolone znaki w nagłówku `Host`, ale nie sprawdziliśmy wszystkich dróg | **DOTYCZY**: certmagic zamienia nazwę z powitania TLS (SNI) przy wyborze certyfikatu, czyli zanim zadziała jakikolwiek limit aplikacji (`handshake.go`, `getNameFromClientHello`) |

Obie podatności wpływają tylko na dostępność. Lokalnie **ZAAKCEPTOWANE do wydania nowego obrazu** (SD31). **W produkcji trzeba je usunąć przed
wdrożeniem publicznym.** `restart: unless-stopped` oraz limity CPU i pamięci skracają skutki, ale ich nie usuwają. Limitu ciała nie zdejmujemy (ENG-17).

**Zalecana naprawa:** podmienić digest `caddy:2-alpine` w obu plikach compose, gdy pojawi się obraz zbudowany Go ≥ 1.27.5 z
`golang.org/x/net` ≥ 0.64.0 (sprawdzenie: `caddy build-info`). Stan na 2026-12-26: takiego obrazu nie ma. Tag nadal wskazuje nasz digest, najnowsze
wydanie to 2.11.9, a definicja obrazu w Docker Official Images nie zmieniła się od 2026-11-05. Jeżeli przed wdrożeniem nic się nie zmieni, trzeba
zbudować Caddy 2.11.9 samodzielnie z tymi wersjami (osobna decyzja, bo to kolejny obraz do aktualizowania).

### 3.2. Frontend: Next.js i React

| CVE | Opis i wersje naprawione | Ocena |
|---|---|---|
| [CVE-2025-29927](https://github.com/advisories/GHSA-f82v-jwr5-mffw) | ominięcie middleware; 12.3.5, 13.5.9, 14.2.25, 15.2.3 | **NIE DOTYCZY WERSJI**: 16.5.3; ponadto `frontend/proxy.ts` ustawia tylko CSP, a uprawnienia sprawdza API (P37) |
| [CVE-2025-55182](https://github.com/advisories/GHSA-fv66-9v8q-g76r) („React2Shell”) | zdalne wykonanie kodu w React Server Components; React 19.0.1, 19.1.2, 19.2.1; dla Next.js [GHSA-9qr9-h5gf-34mp](https://github.com/advisories/GHSA-9qr9-h5gf-34mp), w linii 16 poprawka w 16.0.7 | **NIE DOTYCZY WERSJI**. Osobny numer CVE-2025-66478 dla Next.js został w NVD [odrzucony jako duplikat](https://nvd.nist.gov/vuln/detail/CVE-2025-66478) |
| [CVE-2025-55183](https://github.com/advisories/GHSA-925w-6v3x-g4j4), [CVE-2025-55184](https://github.com/advisories/GHSA-2m3v-v2m8-q956) | ujawnienie kodu Server Functions, DoS; React 19.0.2, 19.1.3, 19.2.2 | **NIE DOTYCZY WERSJI** |
| [CVE-2025-67779](https://github.com/advisories/GHSA-7gmr-mq3h-m5h9) | DoS, niepełna poprawka CVE-2025-55184; React 19.0.3, 19.1.4, 19.2.3 | **NIE DOTYCZY WERSJI** |
| [CVE-2026-126187](https://github.com/advisories/GHSA-xqc2-xf4c-x3h3) | zdalne wykonanie kodu w React Server Components; React 19.0.9, 19.1.10, 19.2.9, 19.3.1 | **NIE DOTYCZY WERSJI**: kopia React w Next 16.5.3 pochodzi z commita `89d7b2b4`, który zawiera poprawkę `0c9913ae` (porównanie commitów w GitHub) |
| [CVE-2026-96889](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw), [GHSA-2xp9-vwfh-vxw4](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4) | zdalne wykonanie kodu w optymalizacji obrazów (SVG, AVIF); 16.4.1, 16.3.3 | **NIE DOTYCZY WERSJI** ani użycia: `images.unoptimized: true` w `frontend/next.config.ts`, a Next odpowiada wtedy 404 na `/_next/image` (`next-server.js`) |
| [CVE-2026-154799](https://github.com/vercel/next.js/security/advisories/GHSA-7v27-pfr2-q832), [CVE-2026-154800](https://github.com/vercel/next.js/security/advisories/GHSA-8887-pcm3-cj28) | DoS w optymalizacji obrazów; 16.5.2 | **NIE DOTYCZY WERSJI** ani użycia: jak wyżej |
| [CVE-2026-154810](https://github.com/vercel/next.js/security/advisories/GHSA-v7pf-f7p7-pj9g) | XSS przez `<Link>` z adresem zależnym od atakującego; 16.5.2 | **NIE DOTYCZY WERSJI** |
| [CVE-2026-154807](https://github.com/vercel/next.js/security/advisories/GHSA-ccxq-p9j9-rxm5) | `next/font/google` z Turbopackiem ufa skompromitowanym urzędom certyfikacji podczas budowania; 16.5.2 | **NIE DOTYCZY WERSJI**; używamy tej funkcji (`frontend/app/layout.tsx`), więc znaczenie ma sama wersja |
| [CVE-2026-154809](https://github.com/vercel/next.js/security/advisories/GHSA-v3w4-h9c5-whmh) | ominięcie autoryzacji w middleware przez powtórzony parametr; 16.5.2 | **NIE DOTYCZY WERSJI** ani użycia: `proxy.ts` nie autoryzuje |
| [CVE-2026-154798](https://github.com/vercel/next.js/security/advisories/GHSA-4f2j-f7g9-g3gf), [CVE-2026-154801](https://github.com/vercel/next.js/security/advisories/GHSA-88fg-wmqf-r2vf), [CVE-2026-154808](https://github.com/vercel/next.js/security/advisories/GHSA-rq6j-fh97-5944) | Server Actions, Route Handlers, własny `distDir`; 16.5.2 | **NIE DOTYCZY WERSJI** ani użycia: w `frontend/` nie ma żadnego z tych elementów |
| [CVE-2026-44581](https://github.com/advisories/GHSA-ffhc-5mcf-pf4q) | XSS w aplikacjach z nonce w CSP; 15.5.16, 16.2.5 | **NIE DOTYCZY WERSJI**; używamy nonce (`frontend/proxy.ts`), więc znaczenie ma sama wersja |

GHSA zwróciła 84 ostrzeżenia dla `next`; żadne nie obejmuje 16.5.3. Ośmiu ostrzeżeń z 2026-12-15 (CVE-2026-154798 do 154801 i
154807 do 154810) nie było w dniu sprawdzenia w globalnej bazie GHSA, tylko w repozytorium Next.js. `pnpm audit` by ich nie
pokazał, dlatego czytamy także komunikaty producentów.

### 3.3. Backend: pakiety npm

| CVE | Komponent | Opis i wersje naprawione | Ocena |
|---|---|---|---|
| [CVE-2025-47935](https://github.com/advisories/GHSA-44fp-w29j-9vj5), [CVE-2025-47944](https://github.com/advisories/GHSA-4pg4-qvpc-4q3h), [CVE-2025-48997](https://github.com/advisories/GHSA-g5hg-p3ph-g8qg), [CVE-2025-7338](https://github.com/advisories/GHSA-fjgf-rc76-4x9p) | `multer` | DoS; 2.0.0, 2.0.0, 2.0.1, 2.0.2 | **NIE DOTYCZY WERSJI**: 2.5.0 |
| [CVE-2026-113872](https://github.com/advisories/GHSA-q7qp-rjg7-q26m), [CVE-2026-77078](https://github.com/advisories/GHSA-wc9g-mqfw-jrwm), [CVE-2026-82333](https://github.com/advisories/GHSA-535w-7cp7-47q4) | `multer` | DoS; 2.5.0, 2.3.0, 2.3.0 | **NIE DOTYCZY WERSJI**; dodatkowo `fields: 0` i limity plików w `backend/src/auctions/auctions.controller.ts` |
| [CVE-2024-45296](https://github.com/advisories/GHSA-9wv6-86v2-598j), [CVE-2026-4926](https://github.com/advisories/GHSA-j3q9-mxjg-w52f), [CVE-2026-4923](https://github.com/advisories/GHSA-27v5-c462-wpq7) | `path-to-regexp` | ReDoS i DoS w dopasowaniu tras; w linii 8: 8.0.0, 8.4.0, 8.4.0 | **NIE DOTYCZY WERSJI**: 8.4.2 |
| [CVE-2024-45590](https://github.com/advisories/GHSA-qwcr-r2fm-qrc7), [CVE-2025-13466](https://github.com/advisories/GHSA-wqch-xfxh-vrr4) | `body-parser` | DoS przy kodowaniu URL; 1.20.3, 2.2.1 | **NIE DOTYCZY WERSJI**: 2.4.0; ponadto włączony jest tylko parser JSON (`backend/src/app.setup.ts`) |
| [CVE-2026-111181](https://github.com/advisories/GHSA-27r3-jxmh-p828) | `body-parser` | DoS po skompresowanym ciele żądania; 1.20.9, 2.4.0 | **NIE DOTYCZY WERSJI**: mamy pierwszą naprawioną, 2.4.0 |
| [CVE-2025-15284](https://github.com/advisories/GHSA-6rw7-vpxm-498p), [CVE-2026-82417](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g), [CVE-2026-82562](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx) | `qs` | DoS przy parsowaniu parametrów; 6.14.1, 6.16.0, 6.16.0 | **NIE DOTYCZY WERSJI**: 6.17.2 |
| [CVE-2026-90711](https://github.com/advisories/GHSA-jqcg-44mw-7w3h) | `proxy-addr` | fałszowanie adresu IP przy zaufanej podsieci IPv4 zapisanej jako IPv6; 2.0.8 | **NIE DOTYCZY WERSJI**: 2.0.8; ponadto ufamy liczbie przeskoków (`trust proxy` = 1 w `app.setup.ts`), nie podsieci |
| [CVE-2024-43796](https://github.com/advisories/GHSA-qw6h-vgh9-j6wx) | `express` | XSS w `response.redirect()`; 4.20.0, 5.0.0 | **NIE DOTYCZY WERSJI**: 5.3.0 |
| [CVE-2024-47764](https://github.com/advisories/GHSA-pxg6-pf52-xh8x) | `cookie` | niedozwolone znaki w nazwie, ścieżce i domenie ciasteczka; 0.7.0 | **NIE DOTYCZY WERSJI**: 0.7.2; nazwy i ścieżki są stałymi w `backend/src/auth/auth.constants.ts` |
| [CVE-2022-23539](https://github.com/advisories/GHSA-8cf7-32gw-wr33), [CVE-2022-23540](https://github.com/advisories/GHSA-qwph-4952-7xr6), [CVE-2022-23541](https://github.com/advisories/GHSA-hjrf-2m68-5959) | `jsonwebtoken` | typy kluczy, domyślny algorytm, pobieranie klucza; 9.0.0 | **NIE DOTYCZY WERSJI**: 9.0.3; ponadto `algorithms: ['HS256']`, `issuer` i `audience` w `backend/src/auth/auth.module.ts` (P02, test V07) |
| [CVE-2025-65945](https://github.com/advisories/GHSA-869p-cjfg-cm3x) | `jws` | niepoprawna weryfikacja podpisu HMAC; 3.2.3, 4.0.1 | **NIE DOTYCZY WERSJI**: 4.0.1; używamy HS256, więc znaczenie ma sama wersja |
| [CVE-2024-37890](https://github.com/advisories/GHSA-3h5v-q93c-6h6q), [CVE-2026-48779](https://github.com/advisories/GHSA-96hv-2xvq-fx4p), [CVE-2026-140009](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | `ws` | DoS: wiele nagłówków, małe fragmenty, odpowiedzi pong; w linii 8: 8.17.1, 8.21.0, 8.23.0 | **NIE DOTYCZY WERSJI**: 8.23.4 |
| [CVE-2026-144306](https://github.com/advisories/GHSA-c8pq-854x-25q2), [CVE-2026-137200](https://github.com/advisories/GHSA-v775-f652-7rv6), [CVE-2026-59725](https://github.com/advisories/GHSA-r635-g3xr-vw7x) | `engine.io` | DoS: pamięć, błąd zmiany transportu, wyczerpanie połączeń polling; 6.6.13, 6.6.12, 6.6.7 | **NIE DOTYCZY WERSJI**: 6.6.13; ponadto `transports: ['websocket']` w `backend/src/realtime/realtime.adapter.ts` |
| [CVE-2026-33151](https://github.com/advisories/GHSA-677m-j7p3-52f9), [CVE-2026-69185](https://github.com/advisories/GHSA-2m8v-j782-fhvr) | `socket.io-parser` | DoS przez załączniki binarne; w linii 4: 4.2.6, 4.2.7 | **NIE DOTYCZY WERSJI**: 4.2.8; wiadomość ma limit 1 KB (`realtime.constants.ts`) |
| [CVE-2024-29409](https://github.com/advisories/GHSA-cj7v-w2c7-cp7c), [CVE-2026-35515](https://github.com/advisories/GHSA-36xv-jgw5-4q75) | `@nestjs/common`, `@nestjs/core` | zaufanie do `Content-Type` pliku; wstrzyknięcie do danych wyjściowych; 11.0.16, 11.1.18 | **NIE DOTYCZY WERSJI**: 12.7.3; typ zdjęcia sprawdzamy po sygnaturze (`backend/src/auctions/image.ts`) |
| [CVE-2019-18413](https://github.com/advisories/GHSA-fj58-h2fr-3pp2) | `class-validator` | obejście walidacji bez `forbidUnknownValues`; 0.14.0 | **NIE DOTYCZY WERSJI**: 0.15.1; opcja ustawiona jawnie w `backend/src/app.module.ts` (D17) |
| [CVE-2025-12758](https://github.com/advisories/GHSA-vghf-hv5q-vc2g) | `validator` | niepełne filtrowanie znaków; 13.15.22 | **NIE DOTYCZY WERSJI**: 13.15.35 |
| [CVE-2023-4863](https://github.com/advisories/GHSA-54xq-cgqr-rpm3) | libwebp w `sharp` | przepełnienie sterty przy dekodowaniu WebP; libwebp 1.3.2, `sharp` 0.32.6 | **NIE DOTYCZY WERSJI**: libwebp 1.6.0, `sharp` 0.35.6 |
| [GHSA-wq5f-xc86-pv6w](https://github.com/advisories/GHSA-wq5f-xc86-pv6w), [GHSA-f88m-g3jw-g9cj](https://github.com/advisories/GHSA-f88m-g3jw-g9cj) | librsvg i libvips w `sharp` | błędy pamięci przy dekodowaniu; `sharp` 0.35.5, 0.35.0 | **NIE DOTYCZY WERSJI**: 0.35.6. Kolejne błędy w parserach są prawdopodobne, więc ograniczamy skutki: tylko JPEG, PNG i WebP po sygnaturze, 25 Mpx, jeden obraz naraz, kontener bez uprawnień (ENG-17, D25) |

Bez ostrzeżeń w GHSA: `stripe`, `argon2`, `otplib`, `qrcode`, `helmet`, `cookie-parser`, `pino`, `pino-http`, `nestjs-pino`, `rxjs`,
`prisma`, `@prisma/client`, `@prisma/adapter-pg`, `@nestjs/jwt`, `@nestjs/throttler`, `@nestjs/swagger`, `busboy`.

### 3.4. Infrastruktura

| CVE | Komponent | Opis i wersje naprawione | Ocena |
|---|---|---|---|
| [CVE-2025-27209](https://nodejs.org/en/blog/vulnerability/july-2025-security-releases/), [CVE-2026-21710](https://nodejs.org/en/blog/vulnerability/march-2026-security-releases) | Node.js | kolizje skrótów napisów (24.4.1); wyjątek przy nagłówku `__proto__` (24.14.1) | **NIE DOTYCZY WERSJI**: 24.24.0 |
| [wydanie z listopada 2026](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases), m.in. CVE-2026-123864 | Node.js | HTTP/2 i TLS serwera, w tym odczyt cudzej pamięci w HTTPS; 24.22.3 | **NIE DOTYCZY WERSJI** ani użycia: kontenery Node mówią zwykłym HTTP/1 za Caddy |
| [wydanie z 9 grudnia 2026](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases), m.in. CVE-2026-143941, CVE-2026-143948 | Node.js | HTTP/2, TLS, blokada przy parsowaniu klucza publicznego PEM; 24.24.0 | **NIE DOTYCZY WERSJI**: mamy wydanie z poprawkami |
| [CVE-2026-143945](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability) | Node.js 26 | uszkodzenie pamięci w `JSON.parse()`; 26.15.1 | **NIE DOTYCZY WERSJI**: producent podaje, że linia 24 nie jest podatna |
| [CVE-2026-116322](https://www.postgresql.org/support/security/CVE-2026-116322/) | PostgreSQL 18 | blokada wywołana żądaniem anulowania przed uwierzytelnieniem; 18.7 | **NIE DOTYCZY WERSJI**: 18.7; baza jest tylko w sieci wewnętrznej `data` |
| [CVE-2026-120151](https://www.postgresql.org/support/security/CVE-2026-120151/), [CVE-2026-120144](https://www.postgresql.org/support/security/CVE-2026-120144/) i pozostałe z tego wydania | PostgreSQL 18 | m.in. wykonanie kodu przez zalogowanego użytkownika bazy; 18.7 | **NIE DOTYCZY WERSJI**: 18.7; aplikacja łączy się rolą `golabex_app` (`db/init/01-roles.sh`) |
| [GHSA-q34h-28rj-5hjm](https://github.com/caddyserver/caddy/security/advisories/GHSA-q34h-28rj-5hjm) | Caddy | nagłówki klienta nadpisują zmienne FastCGI; 2.11.9 | **NIE DOTYCZY WERSJI** ani użycia: `Caddyfile` nie używa FastCGI |
| [GHSA-78xx-29qj-496p](https://github.com/caddyserver/caddy/security/advisories/GHSA-78xx-29qj-496p), [GHSA-88g7-23pf-hgq3](https://github.com/caddyserver/caddy/security/advisories/GHSA-88g7-23pf-hgq3), [GHSA-r766-rf9f-588h](https://github.com/caddyserver/caddy/security/advisories/GHSA-r766-rf9f-588h) | Caddy | ominięcie reguł opartych na ścieżce lub hoście; 2.11.5, 2.11.5, 2.11.8 | **NIE DOTYCZY WERSJI**; Caddy u nas nie autoryzuje, robi to API |
| [CVE-2026-27589](https://github.com/caddyserver/caddy/security/advisories/GHSA-879p-475x-rqh2) | Caddy | zmiana konfiguracji przez lokalne API administracyjne; 2.11.0 | **NIE DOTYCZY WERSJI** ani użycia: `admin off` |
| [GHSA-9m8h-fcwh-x67p](https://github.com/axllent/mailpit/security/advisories/GHSA-9m8h-fcwh-x67p), [CVE-2026-22689](https://github.com/axllent/mailpit/security/advisories/GHSA-524m-q5m7-79mm) | Mailpit | wyczerpanie pamięci; odczyt wiadomości przez obcą stronę (WebSocket); 1.35.1, 1.28.2 | **NIE DOTYCZY WERSJI**: 1.35.1; tylko dev, port na `127.0.0.1` |
| [CVE-2024-45401](https://github.com/stripe/stripe-cli/security/advisories/GHSA-fv4g-gwpj-74gr), [CVE-2022-24753](https://github.com/stripe/stripe-cli/security/advisories/GHSA-4cx6-fj7j-pjx9) | Stripe CLI | 1.21.3, 1.7.13 | **NIE DOTYCZY WERSJI**: 1.57.0 |

### 3.5. Pozycje usunięte po sprawdzeniu

| Identyfikator | Powód |
|---|---|
| CVE-2022-23529 (`jsonwebtoken`) | NVD: [odrzucone](https://nvd.nist.gov/vuln/detail/CVE-2022-23529), „The issue is not a vulnerability”; GHSA wycofało ostrzeżenie 2023-01-27 |
| CVE-2025-66478 (Next.js) | NVD: odrzucone jako duplikat CVE-2025-55182 (§3.2) |

Osobno, bo to nie podatność: limity kwot Stripe w PLN (minimum 2,00 PLN, maksimum 99 999 999 gr dla metod innych niż karty)
potwierdzono 2026-12-25 w https://docs.stripe.com/currencies; nasz zakres 200-99 999 999 gr się w nich mieści (ENG-5).

## 4. Wyniki narzędzi

### 4.1. Przebiegi

| Data | Narzędzie | Wynik |
|---|---|---|
| 2026-12-23 do 2026-12-25 (E1-E6) | `pnpm audit --prod`, `pnpm audit` po każdej zmianie zależności | produkcyjne: 0; razem 9 w narzędziach, bez zmian od E1 |
| 2026-12-26 (E8) | `pnpm audit --prod` (pnpm 12.30.1) | „No known vulnerabilities found” |
| 2026-12-26 (E8) | `pnpm audit` | 9: 4 high, 5 moderate (§4.2) |
| 2026-12-26 (E8) | OSV API `querybatch`, 841 pakietów z lockfile | 7 pakietów, te same 9 ostrzeżeń |
| 2026-12-26 (E8) | osv-scanner 2.8.1 (`ghcr.io/google/osv-scanner@sha256:d643fe87a1690564aad3675d994a2b602b03ac8284f54ee832b2222d0c0c2612`), 858 pakietów | te same 9 ostrzeżeń |
| 2026-12-26 (E8) | Trivy 0.77.0 (`aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36`), baza z 2026-12-26 07:15 UTC | §4.3 |
| 2026-12-26 (E0b) | `pnpm audit --prod --ignore-workspace`, `pnpm audit --audit-level=high`, `pnpm audit signatures` (te same polecenia co w CI) | produkcyjne: 0; 4 `high` pominięte przez jawną listę wyjątków, 5 moderate wypisane; 858 pakietów z poprawnym podpisem rejestru |

### 4.2. Dziewięć ostrzeżeń w lockfile

| Pakiet | Ostrzeżenia | Skąd | Ocena |
|---|---|---|---|
| `mysql2` 3.15.3 | [GHSA-3f6p-5ww8-9rcr](https://github.com/advisories/GHSA-3f6p-5ww8-9rcr), [CVE-2026-139877](https://github.com/advisories/GHSA-f763-mv98-7rv9), [GHSA-rgwj-5xj2-c3m3](https://github.com/advisories/GHSA-rgwj-5xj2-c3m3) | CLI `prisma` | **NIE DOTYCZY UŻYCIA**: sterownik MySQL, a używamy tylko PostgreSQL |
| `deepmerge-ts` 7.1.5, `effect` 3.20.0 | [CVE-2026-40345](https://github.com/advisories/GHSA-ggr8-5vv4-36mx), [CVE-2026-121707](https://github.com/advisories/GHSA-7589-6fvf-x4pw) | `@prisma/config` | **NIE DOTYCZY UŻYCIA**: przetwarzają nasz `backend/prisma.config.ts` podczas migracji, bez danych użytkownika |
| `glob` 10.5.0 i 13.0.7, `minimatch` 9.0.9 i 10.2.6 | [CVE-2026-118773](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [CVE-2026-137196](https://github.com/advisories/GHSA-qxr8-q827-836c), [CVE-2026-118764](https://github.com/advisories/GHSA-g3hv-75wg-m249), [CVE-2026-140006](https://github.com/advisories/GHSA-c859-jr93-m5j4) | `jest`, `eslint`, `typescript-eslint` | **NIE DOTYCZY UŻYCIA**: tylko testy i lint na naszych wzorcach |

W obrazie backendu nie ma żadnego z tych pakietów (Trivy i przegląd `node_modules`). Są w obrazie `migrate`,
który wykonuje migracje i kończy działanie. Aktualizacja CLI Prismy jest wstrzymana (§2.2): **ZAAKCEPTOWANE** (SD31).

### 4.3. Trivy: obrazy

Liczby to unikalne identyfikatory. Trivy liczy każdy pakiet osobno, więc jego własne sumy są wyższe.

| Obraz | Pakiety systemowe | Programy i pakiety npm |
|---|---|---|
| `node:24-alpine` | 4 (busybox) | 29, wszystkie w npm 11.21.3 |
| backend | 4 (busybox) | przed D50: 29 (383 pakiety), po: **0** (237 pakietów) |
| frontend | 4 (busybox) | przed D50: 29 (162 pakiety), po: **0** (16 pakietów) |
| `migrate` | 4 (busybox) | przed D50: 34 (1129 pakietów), po: **9** (728 pakietów), tylko ostrzeżenia z §4.2 |
| `postgres:18-alpine` | 5 (busybox, krb5) | 66 w `gosu` 1.20 (Go 1.24.6), w tym 1 krytyczne: CVE-2025-68121 |
| `caddy:2-alpine` | 19 (OpenSSL 12, busybox 6, zlib 1) | 15 w programie `caddy` |
| `axllent/mailpit` | 4 (busybox) | 0 |
| `stripe/stripe-cli` | 0 | 8 w programie `stripe` |

| Znalezisko | Ocena |
|---|---|
| npm w obrazie bazowym Node (`tar` 7.5.22: 23, oraz `glob`, `minimatch`, `promzard`, `postcss-selector-parser`) | **USUNIĘTE** z obrazów uruchomieniowych (D50, VX28). Npm zostaje w etapie budowania, gdzie instaluje pnpm, a nie npm |
| `gosu` w PostgreSQL | **NIE DOTYCZY UŻYCIA**: skrypt startowy wywołuje `gosu` tylko przy starcie jako root, a `docker-compose.yml` ustawia `user: postgres`; błędy dotyczą głównie sieci i TLS, których `gosu` nie używa |
| krb5 w PostgreSQL (CVE-2026-155441) | **NIE DOTYCZY UŻYCIA**: błąd w `kadmind`, którego nie uruchamiamy |
| busybox (CVE-2026-124747, CVE-2026-38753, CVE-2026-38755, CVE-2025-60876; w Caddy też CVE-2026-140044 i CVE-2026-38754) | **NIE DOTYCZY UŻYCIA**: błędy w `wget`, `awk`, `ash` i `httpd`; danych użytkownika do nich nie przekazujemy, a `wget` w `HEALTHCHECK` ma stały adres lokalny |
| Stripe CLI: osiem identyfikatorów biblioteki standardowej Go i `golang.org/x` | **ZAAKCEPTOWANE**: narzędzie tylko dev, z profilem `stripe`, bez wystawionego portu, z kluczem testowym; wersja 1.57.0 jest najnowsza |

**Pozostałe znaleziska w obrazie Caddy**, osobno dla obu środowisk (zasady jak w §3.1):

| Identyfikatory | Czego dotyczą | Lokalnie | Produkcja |
|---|---|---|---|
| OpenSSL (12), zlib (1) | biblioteki systemowe | **NIE DOTYCZY UŻYCIA**: `caddy` to statyczny program Go i ich nie ładuje | tak samo: TLS i ACME obsługuje `crypto/tls` z Go, nie OpenSSL |
| [CVE-2026-97050](https://pkg.go.dev/vuln/GO-2026-7038) | dekodowanie złośliwego JSON (`encoding/json`) | **NIE DOTYCZY UŻYCIA**: Caddy nie dekoduje JSON z żądań, `admin off` | kod **jest używany**: klient ACME dekoduje odpowiedzi urzędu certyfikacji (`acmez/acme/http.go`). **ZAAKCEPTOWANE**: nadawcą jest tylko urząd (domyślnie Let's Encrypt) przez sprawdzony TLS |
| [CVE-2026-97053](https://pkg.go.dev/vuln/GO-2026-7049) | klient HTTPS skonfigurowany z proxy `https://` | **NIE DOTYCZY UŻYCIA**: brak klienta HTTPS | klient HTTPS **jest używany** (ACME), ale compose nie ustawia żadnego proxy: **NIE DOTYCZY UŻYCIA** |
| [CVE-2026-116585](https://github.com/go-jose/go-jose/security/advisories/GHSA-4w3g-jfj2-cw2q), [CVE-2026-116586](https://github.com/go-jose/go-jose/security/advisories/GHSA-vvm8-gf78-28g4), [CVE-2026-116587](https://github.com/go-jose/go-jose/security/advisories/GHSA-mgcc-cww5-fp2q) | `go-jose` 3.0.5 (JWE, JWK, JSON) | **NIE DOTYCZY UŻYCIA** | **NIE DOTYCZY UŻYCIA**: klient ACME podpisuje własnym kodem (`acmez/acme/jws.go`), bez `go-jose`. Biblioteka przychodzi ze `smallstep/certificates`, używanym przez wewnętrzny CA i serwer ACME Caddy, których z publiczną domeną nie włączamy |
| [CVE-2026-97048](https://pkg.go.dev/vuln/GO-2026-7037), [CVE-2026-97049](https://pkg.go.dev/vuln/GO-2026-7039) | parsowanie formularzy, multipart i `httputil.ReverseProxy` | **NIE DOTYCZY UŻYCIA**: Caddy przekazuje ciała bez parsowania i ma własne proxy; parsuje tylko `Content-Type` odpowiedzi z naszych kontenerów | tak samo |
| [CVE-2026-97047](https://pkg.go.dev/vuln/GO-2026-7052) | bardzo wiele trailerów od serwera za proxy | **NIE DOTYCZY UŻYCIA**: za Caddy stoją tylko nasze kontenery | tak samo, także przy HTTP/2 |
| [CVE-2026-116591](https://github.com/klauspost/compress/security/advisories/GHSA-fpmh-frq8-7rj8) | dekompresja zstd | **NIE DOTYCZY UŻYCIA**: brak `encode`, ciał nie dekompresujemy | tak samo |
| [CVE-2026-78661](https://pkg.go.dev/vuln/GO-2026-6860), [CVE-2026-97045](https://pkg.go.dev/vuln/GO-2026-6866), [GO-2026-5932](https://pkg.go.dev/vuln/GO-2026-5932) | parser HTML, OpenPGP | **NIE DOTYCZY UŻYCIA**: kod Caddy, certmagic i acmez ich nie importuje | tak samo |
| [CVE-2026-128085](https://github.com/open-telemetry/opentelemetry-go/security/advisories/GHSA-q7gw-24fr-5p69) | atrybuty OpenTelemetry | **NIE DOTYCZY UŻYCIA**: brak dyrektywy `tracing` | tak samo |

Źródła spoza Trivy (OSV dla wszystkich modułów z `caddy build-info` i repozytoria producentów) dodały: `go-chi/chi` 5.4.0
([GO-2026-6824](https://pkg.go.dev/vuln/GO-2026-6824)), OpenTelemetry ([CVE-2026-128086](https://pkg.go.dev/vuln/GO-2026-6975)) i pięć ostrzeżeń `go-jose` 4.1.6 z
2026-10-30 (poprawka w 4.1.7). W obu środowiskach **NIE DOTYCZY UŻYCIA**: `chi` jest importowany tylko przez serwer ACME, reszta jak w tabeli.
Wyjątek to próba z lokalnym CA Caddy (VX27): wtedy działa kod `smallstep`, ale przetwarza tylko własne certyfikaty.

### 4.4. Ograniczenia analizy

- Trivy nie zna wersji Caddy w obrazie (program zgłasza `(devel)`), a globalna baza GHSA nie miała najnowszych ostrzeżeń Next.js.
  Dlatego ostrzeżenia Caddy, Mailpit, Stripe CLI i Next.js sprawdziliśmy w repozytoriach producentów.
- Oceny `NIE DOTYCZY UŻYCIA` i §3.1 wynikają z przeglądu kodu i konfiguracji, nie z prób ataku.
- Obrazy backendu, frontendu i migracji zbudowano lokalnie 2026-12-26 z commita `bc82c48` i ze zmianą D50. Po każdej przebudowie i przed oddaniem skan trzeba powtórzyć.
