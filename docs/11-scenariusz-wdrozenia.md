# 11 - Scenariusz wdrożenia produkcyjnego

Wymaganie: PDF §6. Scenariusz jest obowiązkowy, faktyczne wdrożenie nie. Aplikacja nie jest wdrożona na publicznym serwerze.

| Status | Co |
|---|---|
| **ZROBIONE** w repo i uruchomione lokalnie (§10) | `docker-compose.prod.yml`, TLS i HSTS w `caddy/Caddyfile`, `db/maintenance/retention.sql`, polecenia z §7 |
| **PROPONOWANE** | serwer, firewall, VPN, domena i Let's Encrypt, rejestr i podpisy obrazów, kopie poza serwerem, monitoring, Cloudflare |

Decyzja: D44.

## 1. Założenia

- Skala: pojedyncze tysiące użytkowników, dziesiątki równoczesnych aukcji, szczyty ruchu w końcówkach aukcji.
- Dane osobowe obywateli UE → hosting w UE (RODO), umowy powierzenia z dostawcami (Stripe, Resend, Supabase).
- Budżet studencki/małej firmy: jedna maszyna wirtualna zamiast klastra; świadomie akceptujemy ograniczenia
  dostępności (sekcja 9).

## 2. Infrastruktura

| Element | Rozwiązanie | Status | Uzasadnienie |
|---|---|---|---|
| Serwer | 1 VM w UE (np. 4 vCPU, 8 GB RAM, SSD), Ubuntu Server 24.04 LTS; minimum 2 vCPU (limity `cpus`) | PROPONOWANE | prostota, koszt, wsparcie LTS |
| Uruchomienie | Docker Engine + Compose ≥ 2.24.4, `docker-compose.yml` + `docker-compose.prod.yml` | ZROBIONE | jedno źródło utwardzenia i sieci dla obu środowisk |
| Baza | PostgreSQL 18 w kontenerze, wolumen na szyfrowanym dysku (LUKS albo szyfrowanie dostawcy) | kontener ZROBIONE, szyfrowanie dysku PROPONOWANE | alternatywa: zarządzany PostgreSQL (kopie i poprawki po stronie dostawcy) |
| TLS | Caddy: certyfikat ACME (Let's Encrypt), tylko TLS 1.2 i 1.3, przekierowanie HTTP → HTTPS, HSTS `max-age=31536000; includeSubDomains` | ZROBIONE (sprawdzone z lokalnym CA Caddy) | szyfrowanie transmisji (A04) |
| DNS | rekord **A**, bez AAAA (D44 p.7) | PROPONOWANE | klienci IPv6 mieliby wspólny adres bramy Dockera |
| Obrazy | budowane na serwerze z taga gita, obrazy bazowe po digest | ZROBIONE | docelowo: budowa w CI, rejestr, podpis (cosign), pobieranie po digest (A08), PROPONOWANE |
| Kopie zapasowe | `pg_dump` co noc, szyfrowany `age` kluczem publicznym, retencja 30 dni | polecenia ZROBIONE; kopia poza VM PROPONOWANA | odtworzenie po awarii i ataku ransomware |
| Monitoring | zewnętrzny uptime na `/api/v1/health`, metryki hosta, eksport logów | PROPONOWANE | wykrywanie awarii i incydentów (A09) |
| Ochrona brzegowa | Cloudflare (DDoS, WAF) | PROPONOWANE, wymaga zmian z §4 | zmniejsza ryzyko T27 |

## 3. Rozmieszczenie komponentów

```mermaid
flowchart TB
    subgraph Internet
        U["Użytkownicy"]
        S["Stripe (webhooki)"]
        ADM["Administrator systemu"]
    end
    subgraph VM["VM Ubuntu 24.04 (UE)"]
        FW["Firewall dostawcy: 80/tcp i 443/tcp<br/>SSH tylko przez VPN"]
        subgraph Docker
            C["caddy :80 → :443"]
            F["frontend"]
            B["backend"]
            P[("postgres<br/>sieć internal")]
            M["migrate<br/>(jednorazowo)"]
        end
        BK["cron: kopia (age) i retencja"]
    end
    VPN["WireGuard / Tailscale"]
    OBJ[("Object storage UE<br/>szyfrowane kopie")]
    EXT["Resend, Supabase, Stripe API"]

    U --> FW --> C
    S --> FW
    C --> F
    C --> B
    B --> P
    M --> P
    B --> EXT
    BK --> P
    BK --> OBJ
    ADM --> VPN --> FW
```

## 4. Komunikacja sieciowa i dostępność usług

| Ruch | Dozwolony | Mechanizm |
|---|---|---|
| Internet → :443/tcp | tak | Caddy, TLS 1.2/1.3, HTTP/1.1 i HTTP/2 (443/udp zamknięty) |
| Internet → :80/tcp | tak, tylko przekierowanie 308 i wyzwanie ACME | Caddy |
| Internet → :22 | **nie** | SSH przez VPN, klucze, bez haseł i bez roota (PROPONOWANE) |
| Caddy → backend | sieć `edge` | backend bez publikowanego portu |
| Caddy → frontend | sieć `web` (`internal`) | frontend bez wyjścia do internetu, backendu i bazy |
| backend, migrate → postgres | sieć `data` (`internal`) | postgres bez publikowanego portu |
| backend → Stripe/Resend/Supabase | wychodzące HTTPS | opcjonalnie lista dozwolonych hostów na firewallu |
| Stripe → webhook | przez Caddy | podpis HMAC (D12) |

**Docker omija UFW.** Publikowane porty Docker dopisuje do iptables przed regułami UFW, więc `ufw deny 443` ich nie zamyka. Dostęp
ogranicza firewall dostawcy (przed VM) albo łańcuch `DOCKER-USER`; UFW zostaje dla SSH i usług hosta. To drugi powód, dla którego baza i
backend nie mają `ports`.

**Cloudflare jako proxy** wymaga zmiany konfiguracji. Dziś Caddy wpisuje do `X-Forwarded-For` adres połączenia, czyli byłby to adres
Cloudflare: wspólny limit logowania dla wszystkich i błędne IP w dzienniku (P30). Potrzebne są naraz: `trusted_proxies` z zakresami
Cloudflare, `header_up X-Forwarded-For {client_ip}` (backend ufa jednemu hopowi) i firewall wpuszczający na 443 tylko te zakresy.

## 5. Konfiguracja środowiska produkcyjnego

**Co wymusza `docker-compose.prod.yml`** (D44):

- `NODE_ENV=production` i `MAIL_TRANSPORT=resend` na stałe: Swagger wyłączony (D20), `seed-dev` odmawia (D13), Mailpit niemożliwy (D22).
- Bez `mailpit`, bez `stripe`, bez portu bazy; publikowane tylko 80 i 443.
- `APP_ORIGIN` powstaje z `APP_DOMAIN` i zawsze ma `https://`; ciasteczka `__Host-`/`__Secure-` (D3).
- Brak wymaganej zmiennej zatrzymuje `docker compose`, zły format zatrzymuje backend (D19).
- Użytkownik nie-root, system plików tylko do odczytu, `cap_drop: ALL`, `no-new-privileges` (D25); limity pamięci, CPU i procesów;
  `restart: unless-stopped`; logi 5 × 10 MB na kontener. Wyjątek: jednorazowy `caddy-data` jest rootem z samym `CAP_CHOWN`, bez sieci.
- Migracje tylko w `migrate` rolą `golabex_migrator`; backend zna wyłącznie hasło `golabex_app` (D16).

**Plik `/opt/golabex/.env`** (root, `600`, **inne sekrety niż lokalne**):

| Zmienna | Wartość |
|---|---|
| `APP_DOMAIN` | sama domena, np. `golabex.example` |
| `APP_VERSION` | wdrożony tag gita; tag obrazów |
| `COMPOSE_FILE` | `docker-compose.yml:docker-compose.prod.yml`; bez tego samo `docker compose up` uruchomiłoby stos lokalny |
| `POSTGRES_PASSWORD`, `DB_MIGRATOR_PASSWORD`, `DB_APP_PASSWORD`, `JWT_ACCESS_SECRET`, `MFA_ENCRYPTION_KEY` | generuje `init-env.mjs` |
| `RESEND_API_KEY`, `MAIL_FROM`, `SECURITY_ALERT_EMAIL` | Resend, zweryfikowana domena nadawcy |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | osobny projekt Supabase dla produkcji |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | klucz `sk_test_`/`rk_test_` i sekret endpointu z panelu |
| `NODE_ENV`, `APP_ORIGIN`, `APP_PORT`, `MAIL_TRANSPORT` | zostają z `.env.example`; plik bazowy ich wymaga, nadpisanie je ignoruje |

Backend odrzuca klucze Stripe **live** (D19 p.1, CLAUDE.md §1.6). Prawdziwe płatności wymagałyby zmiany tej decyzji i kodu.

`MFA_ENCRYPTION_KEY` trzeba przechowywać też poza serwerem i osobno od kopii bazy: bez niego odtworzona baza nie pozwoli nikomu z MFA się
zalogować, a razem z nią dałby sekrety TOTP.

Uprawnienia plików: `caddy/Caddyfile` i `db/init` czytają procesy nie-root, więc po `git clone` muszą być czytelne dla innych (umask 022).

## 6. Ochrona aplikacji i danych na poziomie infrastruktury

Elementy inne niż utwardzenie kontenerów (D25, D44) są PROPONOWANE.

| Mechanizm | Chroni przed |
|---|---|
| Cloudflare WAF (OWASP CRS) + rate limiting na brzegu (po zmianach z §4) | masowe skany, proste wstrzyknięcia, zalew żądań |
| firewall dostawcy + SSH przez VPN | dostęp administracyjny z internetu, brute force SSH |
| `unattended-upgrades` dla poprawek bezpieczeństwa systemu | znane podatności OS |
| szyfrowanie dysku i backupów | kradzież nośnika / backupu |
| kontenery non-root, read-only, `no-new-privileges`, `cap_drop` (D25) | eskalacja po przejęciu procesu |
| AppArmor (domyślny profil Dockera) | ograniczenie skutków RCE |
| podpisane obrazy, wdrożenie po digest | podmiana obrazu w rejestrze |
| oddzielne konta i klucze API per środowisko, minimalne uprawnienia kluczy (Stripe restricted keys) | wyciek klucza z dev nie dotyka prod |

## 7. Administrowanie, aktualizacje, utrzymanie

Polecenia wykonuje administrator serwera jako root w `/opt/golabex`. Działają dzięki `COMPOSE_FILE` w `.env`; pełna postać to
`docker compose -f docker-compose.yml -f docker-compose.prod.yml …`. Co z nich sprawdzono, mówi §10.

### 7.1. Pierwsze wdrożenie

```bash
git clone https://github.com/JudiJudi6/golabex.git /opt/golabex && cd /opt/golabex
git checkout <tag>
docker run --rm -v "$PWD:/w" -w /w node:24-alpine node scripts/init-env.mjs
echo 'COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml' >> .env
nano .env
docker compose config -q
docker compose build
docker compose up -d --wait
docker compose exec backend node dist/cli/create-admin.js --email <e-mail>
docker compose exec -T postgres psql -U postgres -c 'DROP DATABASE golabex_test' -c 'DROP DATABASE golabex_test_2' -c 'DROP DATABASE golabex_shadow'
```

Przed startem: rekord A domeny wskazuje serwer, porty 80 i 443 są otwarte (wyzwanie ACME). Ostatnie polecenie usuwa puste bazy testowe,
które tworzy `db/init`. Administrator loguje się i włącza MFA **od razu** (SD32). W panelu Stripe: endpoint
`https://<domena>/api/v1/payments/stripe/webhook`, zdarzenia `checkout.session.completed` i `checkout.session.expired`.

Smoke test:

```bash
curl -sI http://<domena>/ | grep -i location
curl -sI https://<domena>/ | grep -iE 'strict-transport|content-security'
curl -s https://<domena>/api/v1/health
curl -s -o /dev/null -w '%{http_code}\n' https://<domena>/api/docs
```

Oczekiwane: `https://…`, oba nagłówki, `{"status":"ok"}`, `404`.

### 7.2. Kopia zapasowa i retencja

Klucz prywatny `age` powstaje na komputerze administratora i **nigdy nie trafia na serwer** (`age-keygen -o golabex-backup.key`); serwer ma tylko
klucz publiczny, więc przejęcie serwera nie odszyfrowuje starych kopii. Przygotowanie: `apt install age`,
`install -d -m 700 /etc/golabex /var/backups/golabex`, klucz publiczny do `/etc/golabex/backup.pub`.

Plik `/etc/cron.daily/golabex-nightly` (`chmod 700`):

```bash
#!/bin/bash
set -euo pipefail
umask 077
cd /opt/golabex
target="/var/backups/golabex/$(date -u +%Y%m%dT%H%M%SZ).dump.age"
docker compose exec -T postgres pg_dump -U postgres -Fc golabex | age -r "$(cat /etc/golabex/backup.pub)" -o "$target.part"
mv "$target.part" "$target"
find /var/backups/golabex -name '*.dump.age' -mtime +30 -delete
docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 < db/maintenance/retention.sql | logger -t golabex-retention
```

`pipefail` i nazwa `.part` sprawiają, że przerwany zrzut nigdy nie wygląda jak dobra kopia, a retencja nie rusza bez udanej kopii. Kopię katalogu
wysyła się poza serwer (np. `rclone` do object storage w UE), PROPONOWANE. Ta kopia **nie
obejmuje zdjęć** (Supabase Storage): po utracie bucketu aukcje zostają bez zdjęć. Osobne kopiowanie bucketu: PROPONOWANE.

**Retencja** (D15 p.6): zdarzenia 90 dni, sesje 30 dni po wygaśnięciu, konta `PENDING_VERIFICATION` 7 dni. Jedna transakcja; trigger
append-only jest wyłączony tylko w niej, więc błąd przywraca i dane, i trigger. Zdarzenia usuwanych kont zostają bez `user_id`, bo ich
skasowanie skróciłoby 90 dni. Liczby usuniętych wierszy trafiają do dziennika systemowego. Dane usunięte z bazy są jeszcze do 30 dni w kopiach.

### 7.3. Odtworzenie

```bash
docker compose stop caddy backend
age -d -i golabex-backup.key <plik>.dump.age | docker compose exec -T postgres pg_restore -U postgres --clean --if-exists --create --exit-on-error -d postgres
docker compose up -d --wait
```

Zrzut zawiera właściciela bazy, `GRANT`y i trigger, ale nie role i ich hasła. Na nowej VM najpierw przywróć `.env` (ten sam
`MFA_ENCRYPTION_KEY`) i uruchom `docker compose up -d --wait postgres`: `db/init` założy role. Żeby klucz prywatny nie trafił na serwer,
odszyfruj na komputerze administratora i prześlij strumień przez SSH. Odtworzenie próbne raz w miesiącu na osobnej maszynie.

### 7.4. Aktualizacja i wycofanie

```bash
/etc/cron.daily/golabex-nightly
git fetch --tags && git checkout <nowy tag>
sed -i 's/^APP_VERSION=.*/APP_VERSION=<nowy tag>/' .env
docker compose build
docker compose up -d --wait
```

`migrate` wykonuje migracje przed startem backendu; nieudana migracja zatrzymuje wdrożenie. Przerwa trwa kilkanaście sekund.

```bash
git checkout <poprzedni tag>
sed -i 's/^APP_VERSION=.*/APP_VERSION=<poprzedni tag>/' .env
docker compose up -d --wait --no-build
```

Wycofanie używa istniejących obrazów i **nie cofa migracji**, więc migracje muszą być zgodne wstecz (expand → contract). Jeśli nie są:
odtworzenie kopii z §7.3. Poprawki zależności: krytyczne w 48 h, wysokie w 7 dni, każda z wpisem w `10-komponenty-i-cve.md`.
System hosta: `unattended-upgrades`.

### 7.5. Rotacja sekretów

**`JWT_ACCESS_SECRET`** (co 90 dni i po incydencie):

```bash
sed -i "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(openssl rand -base64 48)|" .env
docker compose up -d --wait
```

To unieważnia tokeny dostępu, ale **nie wylogowuje**: refresh token jest losowy i sprawdzany w bazie, więc przeglądarka od razu dostaje nowy
token. Wylogowanie wszystkich:

```bash
docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 <<'SQL'
UPDATE sessions SET revoked_at = now(), revoked_reason = 'secret_rotation' WHERE revoked_at IS NULL;
SQL
```

**Hasła bazy** (nowe hasła czyta `psql` ze środowiska kontenera, więc nie ma ich w liście procesów):

```bash
for v in POSTGRES_PASSWORD DB_MIGRATOR_PASSWORD DB_APP_PASSWORD; do sed -i "s|^$v=.*|$v=$(openssl rand -hex 24)|" .env; done
docker compose up -d --wait postgres
docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
\getenv migrator DB_MIGRATOR_PASSWORD
\getenv app DB_APP_PASSWORD
\getenv superuser POSTGRES_PASSWORD
ALTER ROLE golabex_migrator PASSWORD :'migrator';
ALTER ROLE golabex_app PASSWORD :'app';
ALTER ROLE postgres PASSWORD :'superuser';
SQL
docker compose up -d --wait
```

**`MFA_ENCRYPTION_KEY`** (tylko po wycieku). Nie ma narzędzia do ponownego szyfrowania: rotacja wyłącza MFA wszystkim i każdy konfiguruje je od
nowa. Bez kroku SQL logowanie kont z MFA kończy się błędem 500 (odmowa, nie obejście).

```bash
docker compose stop backend
sed -i "s|^MFA_ENCRYPTION_KEY=.*|MFA_ENCRYPTION_KEY=$(openssl rand -base64 32)|" .env
docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO security_events (type, severity, user_id, details)
  SELECT 'MFA_DISABLED', 'WARN', id, '{"actor":"sql","reason":"mfa_key_rotation"}' FROM users WHERE mfa_enabled;
UPDATE sessions SET revoked_at = now(), revoked_reason = 'mfa_reset'
  WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE mfa_enabled);
UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL, mfa_pending_secret_enc = NULL, mfa_last_step = NULL
  WHERE mfa_enabled OR mfa_pending_secret_enc IS NOT NULL;
DELETE FROM mfa_recovery_codes;
COMMIT;
SQL
docker compose up -d --wait
```

**Stripe, Resend, Supabase:** nowy klucz w panelu dostawcy, wpis w `.env`, `docker compose up -d --wait`, potem unieważnienie starego. Po
zmianie składu zespołu i po każdym incydencie.

### 7.6. Odzyskiwanie i blokowanie konta administratora

Utracony TOTP (D6 p.11): `docker compose exec backend node dist/cli/create-admin.js --email <e-mail> --reset-mfa`.

Przejęte konto, gdy nie ma drugiego administratora, który zablokuje je w panelu (D13 p.6):

```bash
docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 -v email=<e-mail> <<'SQL'
BEGIN;
SELECT id FROM users WHERE email = :'email' AND role = 'ADMIN' \gset
UPDATE users SET status = 'BLOCKED' WHERE id = :'id';
UPDATE sessions SET revoked_at = now(), revoked_reason = 'admin_block' WHERE user_id = :'id' AND revoked_at IS NULL;
INSERT INTO security_events (type, severity, details)
  VALUES ('ADMIN_ACTION', 'HIGH', jsonb_build_object('action', 'block_user', 'actor', 'sql', 'targetUserId', :'id'));
COMMIT;
SQL
```

Działa od następnego żądania (D3 p.3). Zły e-mail przerywa skrypt przed zmianą, a zdarzenie `HIGH` wysyła alert (D41). Brak samoobsługi to SD20.

### 7.7. Dostęp administracyjny

Imienne konta na serwerze, `sudo` z logowaniem, przegląd uprawnień co kwartał (PROPONOWANE). Kto ma dostęp do Dockera, ma w praktyce roota i
superusera bazy: `psql` przez gniazdo w kontenerze nie pyta o hasło.

## 8. Postępowanie w przypadku awarii lub incydentu

Plan wg NIST SP 800-61 (przygotowanie → wykrycie → ograniczenie → usunięcie → odtworzenie → wnioski).

| Scenariusz | Wykrycie | Natychmiastowe działania |
|---|---|---|
| przejęcie konta użytkownika | zgłoszenie, alert `REFRESH_TOKEN_REUSE`, nietypowe logowania | blokada konta (unieważnia sesje), reset hasła przez właściciela, przegląd ofert z tego konta |
| przejęcie konta administratora | alert e-mail `HIGH` (akcje admina, nieudane MFA) | blokada konta (§7.6), wylogowanie wszystkich poleceniem SQL i rotacja `JWT_ACCESS_SECRET` (§7.5), przegląd dziennika akcji admina |
| wyciek bazy danych | anomalie, zgłoszenie zewnętrzne | ocena zakresu (hasła: Argon2id, tokeny: hashe, sekret MFA: szyfrowany kluczem spoza bazy), wylogowanie wszystkich i rotacja sekretów (§7.5; klucza MFA tylko, gdy też wyciekł), prośba o zmianę haseł, **zgłoszenie do PUODO w 72 h** (art. 33 RODO), powiadomienie użytkowników (art. 34) |
| wyciek klucza Stripe/Resend/Supabase | gitleaks, alert dostawcy | natychmiastowa rotacja w panelu dostawcy, przegląd logów dostawcy |
| sfałszowane webhooki | zdarzenia `WEBHOOK_SIGNATURE_INVALID` | rotacja `STRIPE_WEBHOOK_SECRET`, porównanie płatności z panelem Stripe |
| awaria Stripe | błędy checkout (503 `PAYMENT_PROVIDER_UNAVAILABLE`) | aukcje zostają w `AWAITING_PAYMENT`, termin 72 h przedłuża się ręcznie w bazie (`payments.due_at`), gotowego polecenia nie ma |
| zapłata po terminie | zdarzenie `PAID_AFTER_EXPIRY` (HIGH) | ręczny zwrot w panelu Stripe, notatka w dzienniku incydentów (SD17) |
| awaria VM / dysku | uptime monitor | nowa VM z tego samego compose + odtworzenie backupu; odtworzenie według §7.3, RPO 24 h, RTO ok. 2-4 h (szacunek) |
| krytyczny CVE w zależności | Dependabot, biuletyny | ocena dotkliwości, poprawka w trybie przyspieszonym, w razie potrzeby wyłączenie funkcji |

Po każdym incydencie: wpis w dzienniku incydentów, analiza przyczyny, nowa decyzja w `decisions.md`.

## 9. Zagrożenia związane z proponowanym wdrożeniem

| Zagrożenie | Skutek | Akceptacja / ograniczenie |
|---|---|---|
| jedna VM = pojedynczy punkt awarii | niedostępność w trakcie aukcji | akceptowane przy tej skali; rozszerzenie: druga VM + zarządzany Postgres, throttling w Redisie |
| brak ochrony brzegowej w konfiguracji podstawowej | zalew żądań dociera do VM (T27) | limity w aplikacji i Caddy; Cloudflare po zmianach z §4, wtedy dostawca widzi odszyfrowany ruch (umowa powierzenia) |
| zależność od Stripe/Resend/Supabase (dostępność, wiarygodność) | brak płatności, e-maili, zdjęć | stan krytyczny (oferty, wyniki) w naszej bazie; usługi zewnętrzne nie decydują o wyniku licytacji |
| baza na tej samej VM co aplikacja | przejęcie VM = dostęp do bazy | segmentacja sieci Dockera, rola bazy z minimalnymi uprawnieniami, sekrety szyfrowane kluczem spoza bazy |
| ręczne kroki administracyjne | błąd ludzki | polecenia w §7 sprawdzone lokalnie; docelowo wdrożenie z CI |
| HSTS na rok z `includeSubDomains` | po utracie certyfikatu strona i poddomeny są niedostępne, a nie dostępne po HTTP | świadomy wybór; certyfikat odnawia Caddy, alarm z monitoringu |

## 10. Co sprawdzono (VX27, 2026-12-26)

Stos produkcyjny uruchomiony lokalnie jako osobny projekt Compose (Docker 27.5.1, Compose 2.32.4, Windows), domena `golabex.localhost`, certyfikat z
lokalnego CA Caddy, wartości zastępcze zamiast kluczy, porty hosta zmienione dodatkowym nadpisaniem poza repo, wywołania Resend i Stripe
skierowane na `127.0.0.1`.

| Sprawdzenie | Wynik |
|---|---|
| HTTP → HTTPS | 308 z `Location: https://…` |
| HSTS | na `/`, API, 404 i 413 po HTTPS; brak po HTTP |
| CSP | nonce na stronach, `default-src 'none'` w API |
| wersje TLS | 1.0 i 1.1 odrzucone, 1.2 i 1.3 przyjęte |
| `/api/docs`, `/api/docs-json` | 404 |
| usługi i porty | brak `mailpit` i `stripe` także z `--profile stripe`; porty publikuje tylko Caddy (443/udp nie) |
| kontenery | nie-root (poza `caddy-data`), tylko do odczytu, `CapDrop=ALL`, limity i rotacja logów widoczne w `docker inspect` |
| ciasteczka | `__Host-gx_access` i `__Secure-gx_refresh` z `HttpOnly; Secure; SameSite=Strict`; nie są wysyłane po HTTP |
| Origin | `http://` ta sama domena → 403; WebSocket z własnego originu 101, z obcego 400 |
| podrobiony `X-Forwarded-For` | ignorowany; logowanie z różnymi wartościami → 429 |
| brak zmiennej | 16 zmiennych po kolei: Compose kończy się błędem z nazwą |
| `APP_DOMAIN` z `http://`, ścieżką, samym portem | backend odmawia startu (`CONFIG_INVALID APP_ORIGIN`) |
| `seed-dev` | odmowa, kod 1 |
| kopia i odtworzenie | po skasowaniu danych i na pustym wolumenie; `GRANT`y, trigger i logowanie działają |
| retencja | stare wiersze usunięte, młodsze zostały, trigger znów włączony; błąd wycofuje całość |
| rotacja JWT, haseł bazy, klucza MFA | jak w §7.5 |
| blokada administratora | aktywna sesja 401, refresh 401, logowanie 401 |
| aktualizacja i wycofanie | nowy tag z migracją, powrót do starych obrazów przy nowszej migracji w bazie |

**Nie sprawdzono:** prawdziwej domeny i Let's Encrypt, wysyłki przez Resend, webhooka z panelu Stripe na publiczny adres, zachowania na hoście Linux (firewall,
cron, `logger`, adres klienta zamiast bramy Dockera), kopii poza serwerem, szyfrowania dysku. `age` uruchomiono w kontenerze.
