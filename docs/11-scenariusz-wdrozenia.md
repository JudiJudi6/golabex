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
| `APP_DOMAIN` | jedna domena bez schematu i **bez portu**, np. `golabex.example`; małymi literami, polskie znaki w Punycode (`xn--…`). Adres IP, `*`, listę po przecinku, port i ścieżkę backend odrzuca przy starcie (D44 p.3) |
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

Polecenia wykonuje administrator serwera jako root w `/opt/golabex`, jeśli krok nie mówi inaczej. Działają dzięki `COMPOSE_FILE` w `.env`;
pełna postać to `docker compose -f docker-compose.yml -f docker-compose.prod.yml …`. Co z nich sprawdzono, mówi §10.

Blok w nawiasach `( … )` wklejaj w całości. `set -euo pipefail` przerywa go na pierwszym błędzie, więc następny krok nie ruszy, a sesja SSH
zostaje otwarta. Po błędzie nie wykonuj kolejnego bloku.

### 7.1. Pierwsze wdrożenie

```bash
git clone https://github.com/JudiJudi6/golabex.git /opt/golabex && cd /opt/golabex
```

```bash
(
  set -euo pipefail
  cd /opt/golabex
  git checkout <tag>
  node_image=$(grep -om1 'node:[^ ]*@sha256:[0-9a-f]*' backend/Dockerfile)
  docker run --rm --network none -v "$PWD:/w" -w /w "$node_image" node scripts/init-env.mjs
  echo 'COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml' >> .env
  nano .env
  docker compose config -q
  docker compose build
  docker compose up -d --wait
)
```

```bash
docker compose exec backend node dist/cli/create-admin.js --email <e-mail>
docker compose exec -T postgres psql -U postgres -c 'DROP DATABASE golabex_test' -c 'DROP DATABASE golabex_test_2' -c 'DROP DATABASE golabex_shadow'
```

Sekrety losuje ten sam obraz Node co w `backend/Dockerfile`, po digest (D21) i bez sieci: kontener widzi katalog z `.env`, więc podmieniony obraz
mógłby je zapisać albo wysłać.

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
backups=/var/backups/golabex
target="$backups/$(date -u +%Y%m%dT%H%M%SZ).dump.age"
{
  find "$backups" -name '*.dump.age.part' -mmin +60 -delete
  docker compose exec -T postgres pg_dump -U postgres -Fc golabex | age -r "$(cat /etc/golabex/backup.pub)" -o "$target.part"
  mv "$target.part" "$target"
  find "$backups" -name '*.dump.age' -mtime +30 -delete
  docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 < db/maintenance/retention.sql
} 2>&1 | logger -s -t golabex-nightly
```

`pipefail` i nazwa `.part` sprawiają, że przerwany zrzut nigdy nie wygląda jak dobra kopia, a retencja nie rusza bez udanej kopii. Resztki
przerwanych zrzutów usuwa następny przebieg. Wynik i błędy trafiają do dziennika systemowego (`journalctl -t golabex-nightly`) i na
ekran. **Brak kopii nikogo nie alarmuje** (SD45): do czasu monitoringu administrator raz w tygodniu sprawdza `ls -l /var/backups/golabex`.

Kopię katalogu wysyła się poza serwer (np. `rclone` do object storage w UE), PROPONOWANE. Ta kopia **nie
obejmuje zdjęć** (Supabase Storage): po utracie bucketu aukcje zostają bez zdjęć. Osobne kopiowanie bucketu: PROPONOWANE.

**Retencja** (D15 p.6): zdarzenia 90 dni, sesje 30 dni po wygaśnięciu, konta `PENDING_VERIFICATION` 7 dni. Jedna transakcja; trigger
append-only jest wyłączony tylko w niej, więc błąd przywraca i dane, i trigger. Wyłączenie triggera wstrzymuje zapisy do dziennika do końca
transakcji, dlatego jest tuż przed jej końcem, a `statement_timeout` ogranicza czas każdego polecenia. Zdarzenia usuwanych kont zostają bez
`user_id`, bo ich skasowanie skróciłoby 90 dni. Dane usunięte z bazy są jeszcze do 30 dni w kopiach.

### 7.3. Odtworzenie

Kopia trafia do **nowej** bazy `golabex_restore`, a działająca `golabex` zostaje nietknięta do zamiany nazw w kroku 5. Uszkodzona kopia nie może więc
zniszczyć danych, które jeszcze są. Potrzebne jest miejsce na drugą bazę.

**Krok 1, na komputerze administratora**, gdzie jest klucz prywatny i pobrana kopia:

```bash
(
  set -euo pipefail
  age -d -i golabex-backup.key <kopia>.dump.age | ssh <konto>@<serwer> 'umask 077 && cat > golabex.dump'
)
```

**Krok 2, na serwerze.** Pełny odczyt pliku, odtworzenie obok i unieważnienie wszystkich sesji:

```bash
(
  set -euo pipefail
  cd /opt/golabex
  dump=/home/<konto>/golabex.dump
  docker compose up -d --wait postgres
  docker compose exec -T postgres pg_restore -f /dev/null < "$dump"
  docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
DROP DATABASE IF EXISTS golabex_restore;
CREATE DATABASE golabex_restore OWNER golabex_migrator;
REVOKE ALL ON DATABASE golabex_restore FROM PUBLIC;
GRANT CONNECT ON DATABASE golabex_restore TO golabex_app;
SQL
  docker compose exec -T postgres pg_restore -U postgres --exit-on-error -d golabex_restore < "$dump"
  docker compose exec -T postgres psql -U postgres -d golabex_restore -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
UPDATE sessions SET revoked_at = now(), revoked_reason = 'database_restore' WHERE revoked_at IS NULL;
UPDATE email_tokens SET used_at = now() WHERE used_at IS NULL;
INSERT INTO security_events (type, severity, details)
  VALUES ('ADMIN_ACTION', 'HIGH', '{"action":"restore_database","actor":"sql"}');
COMMIT;
SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM auctions) AS auctions, (SELECT count(*) FROM payments) AS payments;
SQL
  rm "$dump"
)
```

Kopia pamięta stan sprzed doby: sesje unieważnione później znów byłyby ważne (refresh token żyje 7 dni), a zablokowane konta aktywne. Dlatego
unieważnienie jest w tym samym bloku co odtworzenie. Odszyfrowany zrzut ma e-maile, skróty haseł i adresy IP, dlatego blok kończy się jego
usunięciem. Gdy blok padnie wcześniej i nie będzie powtarzany, usuń plik ręcznie.

**Krok 3. Zatrzymanie aplikacji i lista zmian od kopii.** Czas bierz z nazwy pliku kopii:

```bash
(
  set -euo pipefail
  cd /opt/golabex
  docker compose stop caddy backend
  docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 -v since='<RRRR-MM-DD GG:MM:SS+00>' <<'SQL'
SELECT e.created_at, e.type, e.details->>'action' AS action, u.id AS account, u.email, e.details->>'auctionId' AS auction
FROM security_events e
LEFT JOIN users u ON u.id = CASE WHEN e.type = 'ADMIN_ACTION' THEN (e.details->>'targetUserId')::uuid ELSE e.user_id END
WHERE e.created_at >= :'since'
  AND e.type IN ('ADMIN_ACTION', 'ADMIN_CREATED', 'PASSWORD_CHANGED', 'PASSWORD_RESET', 'MFA_ENABLED', 'MFA_DISABLED', 'MFA_RECOVERY_CODE_USED')
ORDER BY e.created_at;
SQL
)
```

**Do poleceń z kroku 4 wpisuj tylko identyfikatory z kolumn `account` i `auction`, nigdy e-mail ani tytuł.** Wybrał je użytkownik, a poprawny adres
może zawierać polecenie powłoki (P81).

Gdy starej bazy nie ma (nowa VM) albo mógł ją zmienić włamywacz, źródłem są e-maile wysłane od tego czasu w panelu Resend (zmiana hasła, MFA,
blokada konta, „A moderator blocked your GolabEx auction”), skrzynka `SECURITY_ALERT_EMAIL` i dziennik incydentów. Identyfikatory znajdziesz,
porównując te e-maile wzrokiem z listą kont i aukcji z kopii:

```bash
docker compose exec -T postgres psql -U postgres -d golabex_restore <<'SQL'
SELECT id AS account, email FROM users ORDER BY email;
SELECT a.id AS auction, a.title, u.email AS seller FROM auctions a JOIN users u ON u.id = a.seller_id WHERE a.status <> 'DRAFT' ORDER BY a.title;
SQL
```

**Krok 4. Powtórzenie zmian w `golabex_restore`, zanim ruszy backend.** Dla każdego konta z `block_user`, którego później nie odblokowano:

```bash
docker compose exec -T postgres psql -U postgres -d golabex_restore -v ON_ERROR_STOP=1 -v account=<id konta> <<'SQL'
BEGIN;
SELECT id FROM users WHERE id = :'account' \gset
UPDATE users SET status = 'BLOCKED' WHERE id = :'id';
UPDATE auctions SET status = 'BLOCKED', blocked_reason = 'Seller account blocked'
  WHERE seller_id = :'id' AND status IN ('ACTIVE', 'AWAITING_PAYMENT');
INSERT INTO security_events (type, severity, details)
  VALUES ('ADMIN_ACTION', 'HIGH', jsonb_build_object('action', 'block_user', 'actor', 'sql', 'targetUserId', :'id'));
COMMIT;
SQL
```

Dla każdej aukcji z `block_auction`, której później nie odblokowano:

```bash
docker compose exec -T postgres psql -U postgres -d golabex_restore -v ON_ERROR_STOP=1 -v auction=<id aukcji> <<'SQL'
BEGIN;
SELECT id FROM auctions WHERE id = :'auction' AND status NOT IN ('DRAFT', 'CANCELLED') \gset
UPDATE auctions SET status = 'BLOCKED', blocked_reason = 'Blocked by moderation' WHERE id = :'id';
INSERT INTO security_events (type, severity, details)
  VALUES ('ADMIN_ACTION', 'HIGH', jsonb_build_object('action', 'block_auction', 'actor', 'sql', 'auctionId', :'id'));
COMMIT;
SQL
```

Tego nie można odłożyć do panelu: backend zaraz po starcie zamyka zaległe aukcje, więc zwycięzca mógłby zapłacić za aukcję zablokowaną jako oszustwo.
Błąd `no rows returned` znaczy, że w kopii tej aukcji nie ma albo jest szkicem: nie jest publiczna, więc nie ma czego blokować.

Dla każdego konta ze zmianą hasła albo MFA (`PASSWORD_*`, `MFA_*`):

```bash
docker compose exec -T postgres psql -U postgres -d golabex_restore -v ON_ERROR_STOP=1 -v account=<id konta> <<'SQL'
BEGIN;
SELECT id FROM users WHERE id = :'account' \gset
UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL, mfa_pending_secret_enc = NULL, mfa_last_step = NULL,
  password_hash = '$argon2id$v=19$m=19456,t=2,p=1$' || rtrim(encode(uuid_send(gen_random_uuid()), 'base64'), '=')
    || '$' || rtrim(encode(sha256(uuid_send(gen_random_uuid())), 'base64'), '=')
  WHERE id = :'id';
DELETE FROM mfa_recovery_codes WHERE user_id = :'id';
INSERT INTO security_events (type, severity, user_id, details)
  VALUES ('MFA_DISABLED', 'WARN', :'id', '{"actor":"sql","reason":"database_restore"}');
COMMIT;
SQL
```

Stare hasło, być może znane napastnikowi, przestaje działać: w bazie jest losowy skrót, do którego nikt nie zna hasła. Właściciel ustawia nowe
przez „Forgot password” i od nowa włącza MFA. Jeśli po wykonaniu kopii zmieniono `MFA_ENCRYPTION_KEY`, wykonaj też na `golabex_restore` sam blok
SQL z rotacji tego klucza (§7.5): bez niego logowanie kont z MFA kończy się błędem 500. Gdy listy zmian nie da się ustalić, usuń z obu `UPDATE` i
`DELETE` warunek na konto i zrób to wszystkim. Konto z `ADMIN_CREATED` trzeba po starcie założyć ponownie.

**Płatności.** W panelu Stripe przejrzyj płatności od czasu kopii; `client_reference_id` to `payments.id`. Opłacone w Stripe, a u nas `PENDING`:
gdy sesja jest w `payment_checkout_sessions`, po starcie wyślij zdarzenie ponownie z panelu; gdy jej nie ma, webhook ją odrzuci
(`PAYMENT_MISMATCH`), więc zwróć pieniądze, zanim ruszy backend, inaczej kupujący mógłby zapłacić drugi raz.

**Krok 5. Zamiana baz i start:**

```bash
(
  set -euo pipefail
  cd /opt/golabex
  docker compose stop caddy backend
  docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
ALTER DATABASE golabex RENAME TO golabex_old;
ALTER DATABASE golabex_restore RENAME TO golabex;
COMMIT;
SQL
  docker compose up -d --wait
)
```

Obie nazwy zmieniają się razem albo wcale. Gdy zamiana się nie uda (otwarte połączenie, stara `golabex_old`), usuń przyczynę i wklej blok jeszcze
raz. Gdy błąd wystąpi po niej, uruchom już tylko `docker compose up -d --wait`: ponowne wklejenie zatrzymałoby aplikację.
Powrót: te same `ALTER DATABASE` w odwrotną stronę. Po starcie powtórz w panelu pozostałe decyzje z listy: wnioski hodowców,
zgłoszenia, odblokowania kont i aukcji (`unblock_*`). Aukcji po terminie nie da się już odblokować. Po sprawdzeniu aplikacji: `docker compose exec -T postgres psql -U postgres -c 'DROP DATABASE golabex_old'`; zostawiona blokuje krok 5
następnego odtworzenia i nie podlega retencji.

Zrzut zawiera `GRANT`y i trigger, ale nie role i ich hasła, a uprawnienia do samej bazy nadaje krok 2. Na nowej VM najpierw przywróć `.env` (ten sam
`MFA_ENCRYPTION_KEY`); role i pustą `golabex` założy `db/init` przy pierwszym starcie Postgresa w kroku 2, a krok 3 się pomija. Oferty i rejestracje
od czasu kopii przepadają (SD45). `age` nie dowodzi, kto zrobił kopię: po włamaniu użyj kopii sprzed włamania. Odtworzenie próbne (kroki 1 i 2) raz w
miesiącu na osobnej maszynie. Po nim, i po każdym porzuconym odtworzeniu, usuń drugą kopię danych osobowych:
`docker compose exec -T postgres psql -U postgres -c 'DROP DATABASE golabex_restore'`.

### 7.4. Aktualizacja i wycofanie

```bash
(
  set -euo pipefail
  cd /opt/golabex
  new=<nowy tag>
  /etc/cron.daily/golabex-nightly
  git fetch --tags
  git checkout "$new"
  APP_VERSION="$new" docker compose build
  APP_VERSION="$new" docker compose run --rm -T --no-deps migrate
  sed -i "s/^APP_VERSION=.*/APP_VERSION=$new/" .env
  docker compose up -d --wait
  docker compose up -d --wait --force-recreate --no-deps caddy
)
```

Bez udanej kopii, checkoutu, budowania i migracji `.env` wskazuje stary tag, więc nowa nazwa nigdy nie oznacza starego kodu. Po takim błędzie wróć też do
plików starej wersji (`git checkout <stary tag>`), bo restart Caddy wczytałby nowy `Caddyfile`. Migracja rusza,
gdy stara wersja jeszcze działa (D44 p.16), więc jej błąd zatrzymuje blok, a strona działa dalej. Tylko przed migracją niezgodną wstecz trzeba
zatrzymać aplikację (`docker compose stop caddy backend`). Caddy jest odtwarzany osobno, bo Compose nie widzi zmiany treści montowanego `Caddyfile`, a
`admin off` wyklucza przeładowanie. Przerwa trwa kilkanaście sekund.

**Nieudana migracja.** Przyczyna jest w `docker compose logs --tail 20 postgres`; sama Prisma pokazuje tylko „current transaction is aborted”. Migracja
ma własne `BEGIN` i `COMMIT` (`05`), więc w bazie nic po niej nie zostaje; wyjątkiem jest `CREATE INDEX CONCURRENTLY`, po którym trzeba usunąć
nieważny indeks. Migrację trzeba też oznaczyć, bo inaczej `migrate` odmówi pracy (`P3009`) także w starej wersji, przy najbliższym
`docker compose up`. Ten blok ją oznacza i wraca do starej wersji, także gdy aplikacja była zatrzymana:

```bash
(
  set -euo pipefail
  cd /opt/golabex
  APP_VERSION=<nowy tag> docker compose run --rm -T --no-deps migrate node_modules/.bin/prisma migrate resolve --rolled-back <nazwa migracji>
  git checkout <stary tag>
  docker compose up -d --wait --no-build
)
```

Poprawiona migracja wychodzi z następnym tagiem.

**Wycofanie:**

```bash
(
  set -euo pipefail
  cd /opt/golabex
  old=<poprzedni tag>
  docker image inspect "golabex/backend:$old" "golabex/frontend:$old" "golabex/migrate:$old" > /dev/null
  git checkout "$old"
  sed -i "s/^APP_VERSION=.*/APP_VERSION=$old/" .env
  docker compose up -d --wait --no-build
  docker compose up -d --wait --no-build --force-recreate --no-deps caddy
)
```

Wycofanie używa istniejących obrazów i **nie cofa migracji**, więc migracje muszą być zgodne wstecz (expand → contract). Jeśli nie są:
odtworzenie kopii z §7.3, a przed krokiem 5 `git checkout` i `APP_VERSION` poprzedniego tagu.

Po sprawdzeniu nowej wersji zostają obrazy bieżące i poprzednie. Starsze usuwa się po dokładnym tagu (`docker image ls 'golabex/*'` pokazuje listę), bo
zapełniają dysk wspólny z bazą; `docker system prune` usunąłby też obrazy potrzebne do wycofania:

```bash
docker image rm golabex/backend:<stary tag> golabex/frontend:<stary tag> golabex/migrate:<stary tag>
```

Poprawki zależności: krytyczne w 48 h, wysokie w 7 dni, każda z wpisem w `10-komponenty-i-cve.md`. System hosta: `unattended-upgrades`.

### 7.5. Rotacja sekretów

Nowe wartości losuje `init-env.mjs`, który wypełnia tylko puste pola i wypisuje same nazwy. Sekret nie pojawia się w liście procesów ani w historii
powłoki, inaczej niż przy `sed` z wartością w argumencie.

**`JWT_ACCESS_SECRET`** (co 90 dni i po incydencie):

```bash
(
  set -euo pipefail
  cd /opt/golabex
  node_image=$(grep -om1 'node:[^ ]*@sha256:[0-9a-f]*' backend/Dockerfile)
  sed -i 's/^JWT_ACCESS_SECRET=.*/JWT_ACCESS_SECRET=/' .env
  docker run --rm --network none -v "$PWD:/w" -w /w "$node_image" node scripts/init-env.mjs
  docker compose up -d --wait
)
```

To unieważnia tokeny dostępu, ale **nie wylogowuje**: refresh token jest losowy i sprawdzany w bazie, więc przeglądarka od razu dostaje nowy
token. Wylogowanie wszystkich:

```bash
docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 <<'SQL'
UPDATE sessions SET revoked_at = now(), revoked_reason = 'secret_rotation' WHERE revoked_at IS NULL;
SQL
```

**Hasła bazy** (`psql` czyta je ze środowiska kontenera):

```bash
(
  set -euo pipefail
  cd /opt/golabex
  node_image=$(grep -om1 'node:[^ ]*@sha256:[0-9a-f]*' backend/Dockerfile)
  sed -i -E 's/^(POSTGRES_PASSWORD|DB_MIGRATOR_PASSWORD|DB_APP_PASSWORD)=.*/\1=/' .env
  docker run --rm --network none -v "$PWD:/w" -w /w "$node_image" node scripts/init-env.mjs
  docker compose up -d --wait postgres
  docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
\getenv migrator DB_MIGRATOR_PASSWORD
\getenv app DB_APP_PASSWORD
\getenv superuser POSTGRES_PASSWORD
BEGIN;
ALTER ROLE golabex_migrator PASSWORD :'migrator';
ALTER ROLE golabex_app PASSWORD :'app';
ALTER ROLE postgres PASSWORD :'superuser';
COMMIT;
SQL
  docker compose up -d --wait
)
```

Gdy blok przerwie się po zmianie `.env`, wklej go jeszcze raz: `psql` łączy się przez gniazdo w kontenerze i nie potrzebuje starego hasła.

**`MFA_ENCRYPTION_KEY`** (tylko po wycieku). Nie ma narzędzia do ponownego szyfrowania: rotacja wyłącza MFA wszystkim i każdy konfiguruje je od
nowa. Bez kroku SQL logowanie kont z MFA kończy się błędem 500 (odmowa, nie obejście).

```bash
(
  set -euo pipefail
  cd /opt/golabex
  node_image=$(grep -om1 'node:[^ ]*@sha256:[0-9a-f]*' backend/Dockerfile)
  docker compose stop backend
  sed -i 's/^MFA_ENCRYPTION_KEY=.*/MFA_ENCRYPTION_KEY=/' .env
  docker run --rm --network none -v "$PWD:/w" -w /w "$node_image" node scripts/init-env.mjs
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
)
```

**Stripe, Resend, Supabase:** nowy klucz w panelu dostawcy, wpis w `.env`, `docker compose up -d --wait`, potem unieważnienie starego. Po
zmianie składu zespołu i po każdym incydencie.

### 7.6. Odzyskiwanie i blokowanie konta administratora

Utracony TOTP (D6 p.11): `docker compose exec backend node dist/cli/create-admin.js --email <e-mail> --reset-mfa`.

Przejęte konto, gdy nie ma drugiego administratora, który zablokuje je w panelu (D13 p.6). Najpierw identyfikator, potem blokada:

```bash
docker compose exec -T postgres psql -U postgres -d golabex -c "SELECT id AS account, email FROM users WHERE role = 'ADMIN'"
```

```bash
docker compose exec -T postgres psql -U postgres -d golabex -v ON_ERROR_STOP=1 -v account=<id konta> <<'SQL'
BEGIN;
SELECT id FROM users WHERE id = :'account' AND role = 'ADMIN' \gset
UPDATE users SET status = 'BLOCKED' WHERE id = :'id';
UPDATE sessions SET revoked_at = now(), revoked_reason = 'admin_block' WHERE user_id = :'id' AND revoked_at IS NULL;
INSERT INTO security_events (type, severity, details)
  VALUES ('ADMIN_ACTION', 'HIGH', jsonb_build_object('action', 'block_user', 'actor', 'sql', 'targetUserId', :'id'));
COMMIT;
SQL
```

Działa od następnego żądania (D3 p.3). Zły identyfikator przerywa skrypt przed zmianą, a zdarzenie `HIGH` wysyła alert (D41). Brak samoobsługi to SD20.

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
| ręczne kroki administracyjne | błąd ludzki | bloki w §7 przerywają się na pierwszym błędzie i były wykonane lokalnie w zakresie z §10; docelowo wdrożenie z CI |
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
| `APP_DOMAIN` z `http://`, ścieżką, samym portem | backend odmawia startu (`CONFIG_INVALID APP_ORIGIN`); port po domenie, lista, `*` i adres IP sprawdza tylko test jednostkowy VE51 |
| `seed-dev` | odmowa, kod 1 |
| blokada administratora | aktywna sesja 401, refresh 401, logowanie 401 |
| wycofanie przy nowszej migracji w bazie | stare obrazy działają |
| nieudana migracja, przed poprawką | stary backend usunięty przed migracją, strona nie działa; wycofanie też pada (`P3009`), a tabela utworzona przed błędem zostaje w bazie |
| nieudana migracja, po poprawce (D44 p.16) | stara wersja działa dalej (`health` 200), po migracji z `BEGIN`/`COMMIT` nic nie zostaje; po `migrate resolve` stara wersja wstaje, a poprawiona migracja i aktualizacja przechodzą |
| polecenia z UUID (§7.3 krok 3 i 4, §7.6) | wykonane na bazie próbnej z kontem o adresie `"$(…)"@evil.example`: blokady i reset działają, adres nigdzie nie trafia do powłoki, zły identyfikator zatrzymuje blok |
| blokada aukcji powtórzona w `golabex_restore` | po starcie dalej `BLOCKED`; druga zaległa aukcja, bez powtórzonej blokady, od razu dostała zwycięzcę i płatność `PENDING`; szkic i brak aukcji zatrzymują blok bez zmian |

**Procedury z §7** wykonano od czystego startu po ich przepisaniu: bloki wycięte z tego dokumentu, wykonane w bashu w kontenerze Linux (Compose 2.33.0)
jako root, z inną ścieżką niż `/opt/golabex`, na bazie z 60 000 zdarzeń (zrzut 3,9 MB) i z prawdziwymi sesjami przez API.

| Sprawdzenie | Wynik |
|---|---|
| kopia nocna | kopia i retencja, wpisy w syslogu, stary `.part` usunięty |
| błąd `age` albo `pg_dump` | kod 1, błąd w syslogu, retencja nie rusza, brak pliku `.dump.age` (po `pg_dump` zostaje `.part`) |
| ucięta kopia: zaszyfrowana 95%, odszyfrowana 95% i 50%; uszkodzona w środku | blok kończy się na odczycie, przed `CREATE DATABASE`; w żywej bazie bez zmian konta, 24 klucze obce, 47 indeksów, 56 uprawnień roli aplikacji i trigger; aplikacja działa |
| dobra kopia | nowa baza ma te same klucze, indeksy, uprawnienia, trigger, właściciela i kodowanie; 0 ważnych sesji |
| lista zmian od kopii | dokładnie wykonane po niej: zmiana hasła, włączenie MFA, blokada aukcji, blokada konta |
| po odtworzeniu | sesja wylogowana po kopii i pozostałe: 401 (także refresh); zablokowany sprzedawca 401; stare i nowe hasło konta ze zmianą 401 |
| zamiana baz | przy `golabex_old` i przy otwartym połączeniu blok kończy się błędem i żadna nazwa się nie zmienia; powrót działa |
| pusty wolumen bazy, ten sam `.env` | kroki 1, 2 i 5 wystarczą, logowanie działa; po zmianie klucza MFA potrzebny blok SQL z §7.5 |
| aktualizacja | zły tag i nieudane budowanie: `APP_VERSION` i kontenery bez zmian; dobra: nowy `Caddyfile` działa, strona niedostępna ok. 15 s |
| wycofanie | brak obrazów: bez zmian; dobre: stary `Caddyfile` znów działa; obrazy usunięte po tagu, poprzednie zostają |
| retencja przy 8 równoległych klientach zapisujących jako `golabex_app` | 60 000 zdarzeń usuniętych, 25 225 zapisów bez błędu, najdłuższy 217 ms; zdarzenia z 89 dni, sesja z 29 dni i konto z 6 dni zostały |
| retencja: błąd ostatniego polecenia, `lock_timeout`, `statement_timeout` | wszystkie dane i trigger bez zmian |
| rotacja JWT i wylogowanie wszystkich, rotacja haseł bazy (także wklejona dwa razy), klucza MFA | jak w §7.5; `.env` zostaje `600`, sekrety losuje kontener z `--network none` |
| `APP_DOMAIN` z `:80`, przed poprawką | strona po HTTP bez HSTS, nic na 443, logowanie z `Origin: http://…` → 403; dlatego backend odrzuca teraz port w produkcji (VE51) |

**Nie sprawdzono:** prawdziwej domeny i Let's Encrypt, wysyłki przez Resend, webhooka z panelu Stripe na publiczny adres, prawdziwego hosta Linux
(firewall, uruchomienie z crona, `journalctl`, adres klienta zamiast bramy Dockera), kopii poza serwerem, szyfrowania dysku, wpisywania hasła
`create-admin` w terminalu przy odtwarzaniu §7 (podano je przez stdin), porównania płatności z panelem Stripe, ustawienia nowego hasła z e-maila
po odtworzeniu. Krok 1 z §7.3 poszedł przez SSH do zwykłego konta w tym samym kontenerze. Odtworzenia na większej bazie i czasu RTO nie
zmierzono.
