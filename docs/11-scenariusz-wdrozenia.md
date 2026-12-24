# 11 - Scenariusz wdrożenia produkcyjnego

Wymaganie: PDF §6. Scenariusz jest obowiązkowy, faktyczne wdrożenie nie. Wszystko poniżej to **proponowane**
rozwiązania wdrożeniowe; w raporcie oddzielamy je od tego, co zrealizowane w repo (Docker Compose, konfiguracja
Caddy, utwardzenie kontenerów).

## 1. Założenia

- Skala: pojedyncze tysiące użytkowników, dziesiątki równoczesnych aukcji, szczyty ruchu w końcówkach aukcji.
- Dane osobowe obywateli UE → hosting w UE (RODO), umowy powierzenia z dostawcami (Stripe, Resend, Supabase).
- Budżet studencki/małej firmy: jedna maszyna wirtualna zamiast klastra; świadomie akceptujemy ograniczenia
  dostępności (sekcja 9).

## 2. Infrastruktura

| Element | Propozycja | Uzasadnienie |
|---|---|---|
| Serwer aplikacji | 1 VM w UE (np. Hetzner CX32 / OVH, 4 vCPU, 8 GB RAM, SSD), Ubuntu Server 24.04 LTS | prostota, koszt, wsparcie LTS |
| Uruchomienie | Docker Engine + Docker Compose (te same pliki co lokalnie, nadpisanie `docker-compose.prod.yml`) | jedna procedura dla dev i prod, mniej rozjazdów konfiguracji |
| Baza | PostgreSQL w kontenerze na tej samej VM, wolumen na szyfrowanym dysku (LUKS lub szyfrowanie wolumenu dostawcy); alternatywa: zarządzany PostgreSQL z siecią prywatną | dane i aplikacja w jednej sieci prywatnej; zarządzany DB przenosi backupy i poprawki na dostawcę |
| DNS i ochrona brzegowa | domena + Cloudflare (proxy, ochrona DDoS L3/L4, WAF z regułami OWASP CRS) | zmniejsza ryzyko T27 (zalew żądań) |
| TLS | Caddy z certyfikatem Let's Encrypt (automatyczne odnawianie), TLS 1.2/1.3, HSTS `max-age=31536000; includeSubDomains` | szyfrowanie transmisji (A04) |
| Rejestr obrazów | GitHub Container Registry, obrazy podpisane (cosign), pobierane po digest | integralność wdrażanego kodu (A08) |
| Kopie zapasowe | `pg_dump` co noc + WAL archiving (opcjonalnie), szyfrowane (restic/age), poza VM (object storage w innym regionie UE), retencja 30 dni | odtworzenie po awarii i ataku ransomware |
| Monitoring | zewnętrzny uptime (np. Healthchecks/UptimeRobot) na `/api/v1/health`, metryki hosta, logi do Loki/Grafana lub journald z eksportem | wykrywanie awarii i incydentów (A09) |

## 3. Rozmieszczenie komponentów

```mermaid
flowchart TB
    subgraph Internet
        U["Użytkownicy"]
        S["Stripe (webhooki)"]
        ADM["Administrator systemu"]
    end
    CF["Cloudflare<br/>DNS, proxy, WAF, DDoS"]
    subgraph VM["VM Ubuntu 24.04 (UE)"]
        FW["UFW: 443/tcp tylko z zakresów Cloudflare<br/>SSH tylko przez VPN"]
        subgraph Docker
            C["caddy :443"]
            F["frontend"]
            B["backend"]
            P[("postgres<br/>sieć internal")]
        end
        BK["backup (cron, restic)"]
    end
    VPN["WireGuard / Tailscale"]
    OBJ[("Object storage UE<br/>szyfrowane backupy")]
    EXT["Resend, Supabase, Stripe API"]

    U --> CF --> FW --> C
    S --> CF
    C --> F
    C --> B
    B --> P
    B --> EXT
    BK --> P
    BK --> OBJ
    ADM --> VPN --> FW
```

## 4. Komunikacja sieciowa i dostępność usług

| Ruch | Dozwolony | Mechanizm |
|---|---|---|
| Internet → VM :443 | tylko z adresów Cloudflare | UFW + lista IP Cloudflare; Caddy z `trusted_proxies` Cloudflare |
| Internet → VM :80 | przekierowanie na HTTPS (lub zamknięty przy pełnym proxy Cloudflare) | Caddy |
| Internet → VM :22 | **zamknięty** | SSH tylko przez VPN (WireGuard/Tailscale), klucze, bez haseł, bez roota |
| Caddy → frontend/backend | sieć Docker `edge` | brak publikacji portów aplikacji |
| backend → postgres | sieć Docker `data` (`internal: true`) | postgres bez publikowanego portu |
| backend → Stripe/Resend/Supabase | wychodzące HTTPS 443 | opcjonalnie egress allowlist na firewallu |
| Stripe → webhook | przez Cloudflare → Caddy | dodatkowo podpis HMAC (D12); opcjonalnie allowlist IP Stripe na ścieżce webhooka |

## 5. Konfiguracja środowiska produkcyjnego

- Osobny plik `docker-compose.prod.yml` (tworzony w E8): bez `mailpit`, bez override bazy, bez profilu `stripe`;
  publikuje tylko Caddy (D25). `MAIL_TRANSPORT=resend` (`mailpit` przy `production` zatrzymuje start, D22).
- `NODE_ENV=production`: Swagger wyłączony (D20), `seed-dev` odmawia startu (D13), wszystkie klucze zewnętrzne
  wymagane (D19).
- Sekrety w pliku `/opt/golabex/.env` (właściciel root, `chmod 600`) albo Docker secrets; **inne niż lokalne**;
  klucze Stripe **live** tylko przy realnym uruchomieniu płatności (w projekcie: test).
- Losowe, długie hasła ról bazy; superużytkownik `postgres` bez dostępu sieciowego.
- `APP_ORIGIN=https://golabex.example`; ciasteczka `__Host-`/`__Secure-` działają tylko przez HTTPS.
- Caddy: HSTS, `Permissions-Policy`, limit ciała, logi dostępu bez ciasteczek i query stringów z tokenami.
- Limity zasobów kontenerów (`mem_limit`, `pids_limit`), restart `unless-stopped`, healthchecki.
- Strefa czasowa UTC na hoście i w kontenerach.

## 6. Ochrona aplikacji i danych na poziomie infrastruktury

| Mechanizm | Chroni przed |
|---|---|
| Cloudflare WAF (OWASP CRS) + rate limiting na brzegu | masowe skany, proste wstrzyknięcia, zalew żądań |
| UFW + SSH przez VPN + fail2ban | dostęp administracyjny z internetu, brute force SSH |
| `unattended-upgrades` dla poprawek bezpieczeństwa systemu | znane podatności OS |
| szyfrowanie dysku i backupów | kradzież nośnika / backupu |
| kontenery non-root, read-only, `no-new-privileges`, `cap_drop` (D25) | eskalacja po przejęciu procesu |
| AppArmor (domyślny profil Dockera) | ograniczenie skutków RCE |
| podpisane obrazy, wdrożenie po digest | podmiana obrazu w rejestrze |
| oddzielne konta i klucze API per środowisko, minimalne uprawnienia kluczy (Stripe restricted keys) | wyciek klucza z dev nie dotyka prod |

## 7. Administrowanie, aktualizacje, utrzymanie

1. **Wdrożenie**: PR → CI (testy, audit, gitleaks, SBOM, build obrazów, podpis) → scalenie do `main` przez
   człowieka → tag → serwer pobiera obrazy po digest (`docker compose pull && docker compose up -d`) →
   kontener `migrate` uruchamia migracje → healthcheck → smoke test.
2. **Wycofanie**: poprzedni tag obrazów + migracje projektowane jako kompatybilne wstecz (expand → contract).
3. **Aktualizacje zależności**: Dependabot co tydzień; poprawki bezpieczeństwa krytyczne w ciągu 48 h,
   wysokie w ciągu 7 dni; każda z wpisem w `10-komponenty-i-cve.md`.
4. **Rotacja sekretów**: JWT co 90 dni (rotacja = wylogowanie wszystkich, akceptowalne), klucze usług przy
   zmianie składu zespołu i po incydencie; klucz MFA wymaga re-szyfrowania sekretów (skrypt migracyjny).
5. **Dostęp administracyjny**: imienne konta na serwerze, sudo z logowaniem, przegląd uprawnień co kwartał.
6. **Test odtwarzania backupu** raz w miesiącu na osobnej maszynie.
7. **Retencja danych** (D15 p.6, CEO-13, ENG-11): zdarzenia bezpieczeństwa 90 dni, sesje 30 dni po wygaśnięciu,
   konta `PENDING_VERIFICATION` starsze niż 7 dni. Skrypt konserwacyjny `db/maintenance/retention.sql` uruchamiany
   przez administratora systemu rolą superusera (trigger append-only wyłączany tylko w tej transakcji i włączany
   z powrotem), nie przez aplikację; każde uruchomienie odnotowane w dzienniku administracyjnym serwera.
   Kolejność dla kont niepotwierdzonych (przegląd E1, R6): `email_tokens`, `refresh_tokens` i `sessions` tych kont,
   potem `UPDATE security_events SET user_id = NULL` dla nich (klucz obcy `ON DELETE RESTRICT`, a skasowanie zdarzeń
   skróciłoby ich 90-dniową retencję), na końcu `DELETE FROM users`.
8. **Odzyskiwanie konta administratora** (ENG-30, D13 p.6), jako superuser bazy na serwerze, w jednej transakcji.
   Utracony TOTP (MFA wyczyszczone, admin skonfiguruje je przy następnym logowaniu):
   ```sql
   BEGIN;
   UPDATE sessions SET revoked_at = now(), revoked_reason = 'admin_recovery'
     WHERE user_id = :admin_id AND revoked_at IS NULL;
   UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL, mfa_pending_secret_enc = NULL, mfa_last_step = NULL
     WHERE id = :admin_id AND role = 'ADMIN';
   DELETE FROM mfa_recovery_codes WHERE user_id = :admin_id;
   INSERT INTO security_events (type, severity, user_id, details)
     VALUES ('ADMIN_RECOVERY', 'HIGH', :admin_id, '{"action":"mfa_reset"}');
   COMMIT;
   ```
   Przejęte konto: to samo unieważnienie sesji, a zamiast czyszczenia MFA
   `UPDATE users SET status = 'BLOCKED' WHERE id = :admin_id AND role = 'ADMIN'` i zdarzenie z `"action":"blocked"`.
   Polecenia przetestowane ręcznie na lokalnej bazie przed oddaniem projektu; brak samoobsługowego odzyskiwania to
   SD20 w `13`.

## 8. Postępowanie w przypadku awarii lub incydentu

Plan wg NIST SP 800-61 (przygotowanie → wykrycie → ograniczenie → usunięcie → odtworzenie → wnioski).

| Scenariusz | Wykrycie | Natychmiastowe działania |
|---|---|---|
| przejęcie konta użytkownika | zgłoszenie, alert `REFRESH_TOKEN_REUSE`, nietypowe logowania | blokada konta (unieważnia sesje), reset hasła przez właściciela, przegląd ofert z tego konta |
| przejęcie konta administratora | alert e-mail `HIGH` (akcje admina, nieudane MFA) | blokada konta poleceniem SQL z §7 p.8, rotacja `JWT_ACCESS_SECRET` (wylogowuje wszystkich), przegląd dziennika akcji admina |
| wyciek bazy danych | anomalie, zgłoszenie zewnętrzne | ocena zakresu (hasła: Argon2id, tokeny: hashe, sekret MFA: szyfrowany kluczem spoza bazy), wymuszenie resetu haseł, rotacja klucza MFA, **zgłoszenie do PUODO w 72 h** (art. 33 RODO), powiadomienie użytkowników (art. 34) |
| wyciek klucza Stripe/Resend/Supabase | gitleaks, alert dostawcy | natychmiastowa rotacja w panelu dostawcy, przegląd logów dostawcy |
| sfałszowane webhooki | zdarzenia `WEBHOOK_SIGNATURE_INVALID` | rotacja `STRIPE_WEBHOOK_SECRET`, porównanie płatności z panelem Stripe |
| awaria Stripe | błędy checkout (503 `PAYMENT_PROVIDER_UNAVAILABLE`) | aukcje zostają w `AWAITING_PAYMENT`, termin 72 h można przedłużyć skryptem administracyjnym |
| zapłata po terminie | zdarzenie `PAID_AFTER_EXPIRY` (HIGH) | ręczny zwrot w panelu Stripe, notatka w dzienniku incydentów (SD17) |
| awaria VM / dysku | uptime monitor | nowa VM z tego samego compose + odtworzenie backupu; RPO 24 h (lub minuty z WAL), RTO ok. 2-4 h |
| krytyczny CVE w zależności | Dependabot, biuletyny | ocena dotkliwości, poprawka w trybie przyspieszonym, w razie potrzeby wyłączenie funkcji |

Po każdym incydencie: wpis w dzienniku incydentów, analiza przyczyny, nowa decyzja w `decisions.md`.

## 9. Zagrożenia związane z proponowanym wdrożeniem

| Zagrożenie | Skutek | Akceptacja / ograniczenie |
|---|---|---|
| jedna VM = pojedynczy punkt awarii | niedostępność w trakcie aukcji | akceptowane przy tej skali; rozszerzenie: druga VM + zarządzany Postgres, throttling w Redisie |
| zależność od Cloudflare (TLS terminowane u dostawcy przy proxy) | dostawca widzi ruch | umowa powierzenia; alternatywa: tylko DNS bez proxy |
| zależność od Stripe/Resend/Supabase (dostępność, wiarygodność) | brak płatności, e-maili, zdjęć | stan krytyczny (oferty, wyniki) w naszej bazie; usługi zewnętrzne nie decydują o wyniku licytacji |
| baza na tej samej VM co aplikacja | przejęcie VM = dostęp do bazy | segmentacja sieci Dockera, rola bazy z minimalnymi uprawnieniami, sekrety szyfrowane kluczem spoza bazy |
| ręczne kroki administracyjne | błąd ludzki | procedury w repo (runbook), wdrożenie z CI |
