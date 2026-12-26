# 07 - Model zagrożeń

Wymaganie: PDF §3, „Model zagrożeń (threat model), uwzględniający potencjalne zagrożenia, ich konsekwencje oraz
proponowane mechanizmy ochrony” oraz „Należy ocenić ryzyko … uwzględniając prawdopodobieństwo ich wystąpienia
oraz potencjalne skutki”.

## 1. Metoda

1. **Dekompozycja**: komponenty, przepływy i granice zaufania z `02-architektura.md` (TB1-TB7).
2. **Identyfikacja**: STRIDE dla każdego elementu przekraczającego granicę zaufania + przypadki nadużyć
   z `03-przypadki-uzycia.md` (MUC1-MUC10) + zagrożenia biznesowe z opisu projektu.
3. **Ocena ryzyka**: `ryzyko = prawdopodobieństwo × skutek`, skala 1-3.
   - Prawdopodobieństwo: **1** wymaga rzadkich warunków lub dużych zasobów; **2** realne dla zmotywowanego
     atakującego; **3** typowy, zautomatyzowany atak lub błąd łatwy do popełnienia.
   - Skutek: **1** drobna niedogodność, brak danych wrażliwych; **2** dane jednego użytkownika, zakłócenie jednej
     aukcji; **3** przejęcie kont/admina, oszustwo finansowe, masowy wyciek, utrata integralności licytacji.
   - Poziom: **1-2 niskie**, **3-4 średnie**, **6-9 wysokie**.
4. Ryzyko liczymy **przed** (inherentne) i **po** (rezydualne) zastosowaniu zabezpieczeń. Ryzyko rezydualne
   4 i wyższe trafia do `13-dlug-bezpieczenstwa.md`; wartość 3 oznacza zwykle najcięższy skutek przy najniższym prawdopodobieństwie.
5. Model jest żywy: każda nowa funkcja w `design/` dopisuje swoje zagrożenia tutaj.

## 2. Aktywa

| Aktywo | Dlaczego cenne |
|---|---|
| konta użytkowników i administratora | przejęcie = oferty i płatności w czyimś imieniu, moderacja platformy |
| integralność licytacji (ceny, czasy, zwycięzcy) | sedno uczciwości platformy |
| płatności i ich statusy | oszustwo finansowe |
| dane osobowe (e-mail, IP, numer członkowski hodowcy) | RODO, prywatność |
| sekrety (JWT, klucz MFA, klucze Stripe/Resend/Supabase) | pełne przejęcie systemu lub usług |
| dziennik zdarzeń | rozliczalność, wykrywanie incydentów |
| dostępność | licytacja ma termin: niedostępność w końcówce aukcji to realna szkoda |

## 3. Atakujący

| Profil | Motywacja | Możliwości |
|---|---|---|
| anonimowy bot / skaner | masowe przejęcia kont, spam | automaty, listy wyciekłych haseł, znane CVE |
| nieuczciwy kupujący | wygrać taniej, nie zapłacić, zaszkodzić konkurentowi | konto w systemie, modyfikacja żądań (Burp, curl) |
| nieuczciwy hodowca | sztucznie podbić cenę, sprzedać ptaka z fałszywą obrączką | konto hodowcy, drugie konto kupującego |
| atakujący z XSS/CSRF | działać w imieniu ofiary | strona pod swoją kontrolą, treść w aukcji |
| przejęta zależność / usługa zewnętrzna | dostęp do serwera, sfałszowane dane | kod uruchamiany w procesie, odpowiedzi API |

## 4. Rejestr zagrożeń

Kolumny P/S/R: prawdopodobieństwo, skutek, ryzyko. „Przed” = bez zabezpieczeń, „Po” = z zaplanowanymi.

| ID | STRIDE | Zagrożenie i skutek | Granica | Przed P/S/R | Zabezpieczenia (decyzje) | Po P/S/R | OWASP |
|---|---|---|---|---|---|---|---|
| T01 | S | credential stuffing / brute force na logowaniu → przejęcie kont | TB2 | 3/3/**9** | Argon2id, throttling 5/min/IP, blokada konta 15 min, MFA, ogólny komunikat (D5, D6, D30) | 1/3/**3** | A07 |
| T02 | S | kradzież sesji przez XSS (odczyt tokenu) | TB1 | 2/3/**6** | tokeny w ciasteczkach `HttpOnly`, CSP z nonce, escaping (D3, D18) | 1/3/**3** | A07, A05 |
| T03 | S | kradzież i ponowne użycie refresh tokenu | TB1 | 2/3/**6** | rotacja, wykrywanie reuse → unieważnienie rodziny, `Path=/api/v1/auth`, hash w bazie (D3) | 1/3/**3** | A07 |
| T04 | S | sfałszowanie JWT (`alg: none`, słaby sekret, pomylenie algorytmu) | TB2 | 2/3/**6** | przypięty HS256, sekret ≥256 bit walidowany przy starcie, `iss`/`aud`, sesja z bazy (D3, D19) | 1/3/**3** | A04, A07 |
| T05 | S | sfałszowany webhook „zapłacono” | TB5 | 2/3/**6** | podpis HMAC Stripe na surowym ciele, tolerancja czasu, idempotencja, kontrola kwoty (D12) | 1/3/**3** | A08 |
| T06 | S | przejęcie konta przez reset hasła (przewidywalny token, host header, brak wygaśnięcia) | TB2 | 2/3/**6** | 32 B z CSPRNG, SHA-256 w bazie, 30 min, jednorazowy, link z `APP_ORIGIN`, unieważnienie sesji (D22, D30) | 1/3/**3** | A07 |
| T07 | I | enumeracja kont (rejestracja, reset, czas odpowiedzi) | TB2 | 3/1/**3** | jednakowe odpowiedzi, dolny próg czasu odpowiedzi, e-mail tylko do właściciela adresu (D30, D45, D47) | 1/1/**1** | A07 |
| T08 | T | manipulacja ceną, czasem zakończenia lub zwycięzcą z klienta | TB2 | 3/3/**9** | wszystko liczone na serwerze, DTO bez tych pól, czas bazy (D8, D9, D17) | 1/3/**3** | A06, A01 |
| T09 | T | wyścig dwóch ofert w tej samej chwili (utracona oferta, cena niższa niż zaakceptowana) | TB3 | 2/3/**6** | transakcja + `SELECT … FOR UPDATE`, test 20 równoległych ofert (D9) | 1/3/**3** | A06, A10 |
| T10 | T | shill bidding: hodowca podbija własną aukcję z drugiego konta | TB2 | 3/2/**6** | `bidder ≠ seller`, wykrywanie wspólnego IP/nowych kont → `SUSPICIOUS_BID`, zgłoszenia, moderacja | 2/2/**4** | A06 |
| T11 | T/E | mass assignment (`role`, `status`, `sellerId` w ciele żądania) | TB2 | 2/3/**6** | `whitelist` + `forbidNonWhitelisted`, tożsamość z sesji (D17) | 1/3/**3** | A08, A01 |
| T12 | T/I | SQL injection w wyszukiwaniu i filtrach | TB3 | 2/3/**6** | Prisma z parametrami, zakaz `*Unsafe`, sortowanie z białej listy, rola bazy bez DDL (D16, D17) | 1/2/**2** | A05 |
| T13 | T | stored XSS w opisie aukcji / nazwie | TB1 | 3/3/**9** | zwykły tekst, escaping Reacta, zakaz `dangerouslySetInnerHTML`, CSP bez `unsafe-inline` (D18) | 1/2/**2** | A05 |
| T14 | T | CSRF: oferta / zmiana hasła w imieniu zalogowanej ofiary | TB1 | 2/3/**6** | `SameSite=Strict`, OriginGuard, tylko JSON (D4) | 1/3/**3** | A01 |
| T15 | T | złośliwy plik jako zdjęcie (SVG/HTML, poliglota, bomba dekompresyjna, EXIF z GPS) | TB2, TB7 | 2/3/**6** | sygnatura bajtów, przekodowanie `sharp`, limit pikseli i rozmiaru, nazwa z serwera, prywatny bucket (D11) | 1/2/**2** | A06, A05 |
| T16 | T | zmiana kwoty płatności przez klienta | TB2, TB4 | 2/3/**6** | kwota z bazy w Checkout Session, kontrola `amount_total` w webhooku (D12) | 1/3/**3** | A06, A08 |
| T17 | T/R | zatarcie śladów w dzienniku po ataku | TB3 | 1/3/**3** | trigger append-only, brak `UPDATE/DELETE` dla roli aplikacji (D15, D16) | 1/2/**2** | A09 |
| T18 | T/E | złośliwa lub podatna zależność npm / obraz Dockera | build | 2/3/**6** | lockfile + frozen, `minimumReleaseAge`, blokada skryptów instalacyjnych, audit, SBOM, obrazy po digest (D21) | 1/3/**3** | A03, A08 |
| T19 | R | zaprzeczenie złożenia oferty / działania admina | TB2 | 2/2/**4** | oferty niezmienne (czas, IP), każda akcja admina w dzienniku (D15) | 1/2/**2** | A09 |
| T20 | I | IDOR: cudze oferty, płatności, wnioski, aukcje zablokowane | TB2 | 3/2/**6** | warunek właściciela w zapytaniu, 404, UUID, testy negatywne (D14, D26) | 1/2/**2** | A01 |
| T21 | I | nadmierna ekspozycja danych (e-maile licytujących, hash hasła w odpowiedzi) | TB2 | 2/2/**4** | jawne mapowanie odpowiedzi, pseudonimy licytujących (D17, D10) | 1/2/**2** | A01 |
| T22 | I | szczegółowe błędy, stack trace, wersje komponentów | TB2 | 2/2/**4** | globalny filtr wyjątków, `requestId`, brak nagłówka `X-Powered-By` (D19) | 1/1/**1** | A02, A10 |
| T23 | I | wyciek sekretów (repo, logi, bundle frontu) | build, TB2 | 2/3/**6** | `.env` poza repo, gitleaks w CI, redakcja logów, frontend bez sekretów (D2, D15, D21) | 1/3/**3** | A02, A04 |
| T24 | I | dostęp do zdjęć zablokowanych aukcji, dane GPS hodowcy w EXIF | TB7 | 2/2/**4** | prywatny bucket, signed URL 5 min, usunięcie metadanych (D11) | 1/1/**1** | A01, A04 |
| T25 | I | przechwycenie ruchu (HTTP, downgrade) | TB1 | 2/3/**6** | TLS 1.2+ w Caddy, HSTS, `Secure` na ciasteczkach (D2, D3, `11-scenariusz-wdrozenia.md`) | 1/3/**3** | A04 |
| T26 | I | SSRF przez URL podany przez użytkownika | TB4 | 1/3/**3** | aplikacja nie pobiera adresów od użytkownika; hosty usług stałe z konfiguracji | 1/1/**1** | A01 |
| T27 | D | zalew żądań (boty, masowe oferty) | TB1, TB2 | 3/2/**6** | throttling globalny i per endpoint, limity ciała, krok przebicia (D8, D30) | 2/2/**4** | A06, API4 |
| T28 | D | żądania wyczerpujące zasoby (duże ciała, ReDoS, obrazy 30 000 px) | TB2 | 2/2/**4** | limit 100 KB JSON, limity Multera, `limitInputPixels`, walidacja długości przed regexem | 1/2/**2** | A10 |
| T29 | D | niedostępność Stripe/Resend/Supabase | TB4 | 2/2/**4** | timeouty, stan w bazie niezależny od usług, e-mail po commicie, ponowienie checkout | 2/1/**2** | A10, API10 |
| T30 | D | wyczerpanie połączeń WebSocket | TB1 | 2/2/**4** | sprawdzenie Origin, limit pokoi i rozmiaru wiadomości, tylko odczyt (D10) | 2/1/**2** | A06 |
| T31 | D | celowe blokowanie cudzych kont nieudanymi logowaniami | TB2 | 2/2/**4** | blokada czasowa 15 min, nie stała; e-mail do właściciela; throttling IP (D30) | 2/1/**2** | A07 |
| T32 | E | dostęp do funkcji administratora bez roli (function-level) | TB6 | 2/3/**6** | deny-by-default, `RolesGuard`, rola z bazy, test każdej trasy admina bez roli (D14) | 1/3/**3** | A01 |
| T33 | E | przejęcie konta administratora | TB6 | 2/3/**6** | obowiązkowe MFA, alert e-mail na zdarzenia `HIGH`, brak tworzenia adminów przez API (D6, D13, D15) | 1/3/**3** | A07 |
| T34 | E | eskalacja z kontenera na host | host | 1/3/**3** | użytkownik nie-root, `cap_drop: ALL`, `no-new-privileges`, read-only FS (D25) | 1/2/**2** | A02 |
| T35 | S | powtórzenie przechwyconego kodu TOTP | TB2 | 1/2/**2** | zapamiętany ostatni krok czasowy (D6) | 1/1/**1** | A07 |
| T36 | S | open redirect po płatności / w linkach e-mail | TB1 | 2/2/**4** | adresy powrotu z `APP_ORIGIN`, frontend sprawdza host `checkout.stripe.com` (D12) | 1/1/**1** | A01 |
| T37 | T | „bait and switch”: zmiana opisu/zdjęć po ofertach | TB2 | 2/2/**4** | edycja tylko do pierwszej oferty, historia zmian (D27) | 1/1/**1** | A06 |
| T38 | S | fałszywy lub cudzy numer obrączki | proces | 2/2/**4** | weryfikacja hodowcy przez admina, unikalność, format, zgłoszenia (D27) | 2/2/**4** | A06 |

## 5. STRIDE per element (podsumowanie)

| Element | S | T | R | I | D | E |
|---|---|---|---|---|---|---|
| Przeglądarka ↔ Caddy (TB1) | T02, T03 | T13, T14 | - | T25, T36 | T27, T30 | - |
| Backend API (TB2) | T01, T04, T06 | T08, T10, T11, T15, T16, T37 | T19 | T07, T20, T21, T22 | T27, T28, T31 | T32 |
| PostgreSQL (TB3) | - | T09, T12, T17 | T17 | T12 | - | - |
| Usługi zewnętrzne (TB4) | - | - | - | T23, T26 | T29 | - |
| Webhook Stripe (TB5) | T05 | T16 | - | - | - | - |
| Admin (TB6) | T33 | - | T19 | - | - | T32 |
| Zdjęcia (TB7) | - | T15 | - | T24 | - | - |
| Build / kontenery | - | T18 | - | T23 | - | T34 |

## 6. Ryzyka rezydualne średnie (→ dług bezpieczeństwa)

| ID | Dlaczego zostaje | Co by je obniżyło |
|---|---|---|
| T10 shill bidding | dwa konta z różnych sieci są nie do odróżnienia od dwóch ludzi | weryfikacja tożsamości (KYC), analiza grafu powiązań, ręczny przegląd przez admina |
| T27 zalew żądań | throttling w pamięci jednej instancji; brak WAF/CDN | Cloudflare / WAF przed Caddy, throttling w Redisie przy wielu instancjach |
| T38 fałszywa obrączka | nie mamy dostępu do rejestru związku hodowców | integracja z rejestrem PZHGP, zdjęcie obrączki i karty własności |
