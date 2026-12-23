# OWASP Top 10:2025 - streszczenie źródła

Źródło: https://top10.owasp.org/2025/ (strona główna, wprowadzenie i strony kategorii A01-A10), przeczytane
2026-12-23. Streszczenie własne (parafraza), nazwy kategorii i CWE w oryginale. Do cytowania w raporcie
odsyłamy do stron źródłowych.

## Ranking i zmiany względem 2021

| Poz. | ID | Nazwa | CWE | Zmiana względem 2021 |
|---|---|---|---|---|
| 1 | A01:2025 | Broken Access Control | 40 | bez zmian; **wchłonęła SSRF** (CWE-918, dawne A10:2021) |
| 2 | A02:2025 | Security Misconfiguration | 16 | awans z 5.; 100% testowanych aplikacji miało jakąś błędną konfigurację |
| 3 | A03:2025 | Software Supply Chain Failures | 6 | **nowa/rozszerzona** z A06:2021 Vulnerable and Outdated Components: cały łańcuch (zależności, build, dystrybucja) |
| 4 | A04:2025 | Cryptographic Failures | 32 | spadek z 2. |
| 5 | A05:2025 | Injection | 37 | spadek z 3.; obejmuje XSS; najwięcej CVE |
| 6 | A06:2025 | Insecure Design | 39 | spadek z 4. |
| 7 | A07:2025 | Authentication Failures | 36 | nowa nazwa (dawniej Identification and Authentication Failures) |
| 8 | A08:2025 | Software or Data Integrity Failures | 14 | bez zmian pozycji |
| 9 | A09:2025 | Security Logging & Alerting Failures | 5 | nowa nazwa: nacisk na **alerty** (dawniej Monitoring) |
| 10 | A10:2025 | Mishandling of Exceptional Conditions | 24 | **nowa kategoria** |

Dane: ok. 2,8 mln aplikacji, 248 CWE w 10 kategoriach.

## A01 Broken Access Control
Użytkownik działa poza swoimi uprawnieniami: odczyt, zmiana lub usunięcie cudzych danych, użycie funkcji ponad
limit. Typowe: IDOR, forced browsing, manipulacja JWT/ciasteczkami, zły CORS, CSRF, SSRF.
Kluczowe CWE: 22, 200, 284, 285, 352, 639, 862, 863, 918.
Zapobieganie: deny by default; kontrola dostępu raz, w zaufanym kodzie serwera, używana wszędzie; minimalny CORS;
własność rekordów w modelu danych; limity biznesowe w modelu domeny; brak listowania katalogów i plików `.git`
w web root; logowanie odmów i alerty; rate limiting; unieważnianie sesji przy wylogowaniu, krótkie JWT
z refresh tokenami; deklaratywne mechanizmy kontroli dostępu; testy kontroli dostępu w testach jednostkowych
i integracyjnych.

## A02 Security Misconfiguration
Niebezpieczna konfiguracja systemu, aplikacji lub chmury: brak utwardzenia, zbędne funkcje, konta domyślne,
szczegółowe błędy, brak nagłówków bezpieczeństwa.
Kluczowe CWE: 16, 260, 526, 611, 614, 776, 942, 1004.
Zapobieganie: powtarzalny, zautomatyzowany proces utwardzania; minimalna platforma; przegląd konfiguracji
w ramach zarządzania poprawkami; segmentacja; nagłówki bezpieczeństwa; automatyczna weryfikacja konfiguracji;
centralna obsługa nadmiarowych komunikatów błędów; krótkotrwałe poświadczenia zamiast statycznych sekretów.

## A03 Software Supply Chain Failures
Kompromitacja lub błędy w budowaniu, dystrybucji i aktualizacji oprogramowania: podatne lub złośliwe
zależności (także przechodnie), narzędzia, CI/CD.
CWE: 447, 1035, 1104, 1329, 1357, 1395.
Zapobieganie: SBOM i zarządzanie poprawkami; śledzenie zależności przechodnich; usuwanie nieużywanych;
inwentaryzacja wersji (Dependency-Track, Dependency-Check, retire.js); monitorowanie CVE/NVD/OSV, SCA;
pakiety z oficjalnych źródeł, podpisane; świadomy dobór wersji; reakcja na nieutrzymywane komponenty;
aktualne narzędzia CI/CD i IDE; wdrożenia stopniowe; śledzenie zmian w CI/CD i repozytoriach; utwardzenie
repozytoriów (bez sekretów, chronione gałęzie), stacji deweloperskich (MFA), buildów (podpisy, rozdział
obowiązków), artefaktów (proweniencja).
Przykłady: SolarWinds (2019), Bybit (2025), robak npm Shai-Hulud (2025), Log4Shell.

## A04 Cryptographic Failures
Brak, słabość lub błędne użycie kryptografii, wycieki kluczy.
Kluczowe CWE: 319, 321, 326, 327, 329, 338, 347, 759, 916.
Zapobieganie: klasyfikacja danych; HSM dla najważniejszych kluczy; sprawdzone implementacje; nieprzechowywanie
zbędnych danych; szyfrowanie w spoczynku; TLS ≥ 1.2 z forward secrecy, HSTS; brak cache dla danych wrażliwych;
hasła: Argon2, yescrypt, scrypt, PBKDF2-HMAC-SHA-512; poprawne IV; szyfrowanie uwierzytelnione; losowe klucze;
CSPRNG; brak MD5, SHA-1, CBC, PKCS#1 v1.5; przygotowanie do kryptografii postkwantowej (systemy wysokiego
ryzyka do końca 2030).

## A05 Injection
Niezaufane dane trafiają do interpretera (SQL, NoSQL, OS, ORM, LDAP, EL/OGNL, przeglądarka: XSS).
Kluczowe CWE: 20, 74, 77, 78, 79, 89, 94, 917.
Zapobieganie: oddzielenie danych od poleceń; bezpieczne API (zapytania parametryzowane, ORM; procedury
składowane też bywają podatne); pozytywna walidacja po stronie serwera (nie jest pełną obroną); escaping
w pozostałych przypadkach, a nazw tabel i kolumn od użytkownika nie da się bezpiecznie escapować (biała lista);
testy: przegląd kodu, SAST/DAST/IAST, fuzzing.

## A06 Insecure Design
Brak lub nieskuteczność zaprojektowanych kontroli; błędy logiki biznesowej, brak modelowania zagrożeń.
Doskonała implementacja nie naprawi złego projektu.
Kluczowe CWE: 256, 269, 434, 501, 522, 602, 656, 841 (także 362 race condition).
Zapobieganie: bezpieczny cykl wytwarzania; biblioteka bezpiecznych wzorców; modelowanie zagrożeń dla auth,
kontroli dostępu, logiki biznesowej i kluczowych przepływów; wymagania bezpieczeństwa w user stories; kontrole
wiarygodności na każdej warstwie; testy przypadków użycia i nadużyć; separacja warstw.
Przykłady: pytania pomocnicze przy odzyskiwaniu konta, brak limitu rabatu grupowego w kinie, boty
wykupujące towar.

## A07 Authentication Failures
System uznaje niewłaściwego użytkownika za uprawnionego: credential stuffing, brute force, hasła domyślne
i wyciekłe, słabe odzyskiwanie konta, brak MFA, złe zarządzanie sesją.
Kluczowe CWE: 259, 287, 306, 307, 384, 521, 613, 798.
Zapobieganie: MFA; menedżery haseł; brak poświadczeń domyślnych; sprawdzanie haseł z listą 10 000 najgorszych
i z wyciekami; polityka zgodna z NIST 800-63B §5.1.1, bez wymuszonej rotacji; identyczne komunikaty
(enumeracja); ograniczanie i opóźnianie nieudanych logowań bez tworzenia DoS, logowanie i alerty; nowy
identyfikator sesji po logowaniu, sesja w bezpiecznym ciasteczku, unieważnianie przy wylogowaniu i timeoutach;
sprawdzone systemy tożsamości; weryfikacja `aud`, `iss` i zakresów JWT.

## A08 Software or Data Integrity Failures
Brak weryfikacji integralności oprogramowania, kodu i danych: niezaufane wtyczki, biblioteki, CDN, niebezpieczne
CI/CD, aktualizacje bez podpisu, niebezpieczna deserializacja.
Kluczowe CWE: 345, 353, 494, 502, 829, 830, 915.
Zapobieganie: podpisy cyfrowe; zaufane repozytoria pakietów; przegląd zmian kodu i konfiguracji; rozdział
obowiązków w CI/CD; brak niepodpisanych danych serializowanych od klienta.

## A09 Security Logging & Alerting Failures
Bez logów nie wykryjesz ataku, bez alertów nie zareagujesz na czas.
CWE: 117, 221, 223, 532, 778.
Zapobieganie: logowanie logowań, odmów dostępu i błędów walidacji z kontekstem użytkownika; logowanie każdej
kontroli bezpieczeństwa (sukces i porażka); format dla narzędzi; kodowanie danych w logach (log injection);
ścieżki audytu z kontrolą integralności (np. tabele append-only); rollback nieudanych transakcji, fail closed;
alerty na podejrzane zachowanie; playbooki; honeytokeny; plan reagowania na incydenty (NIST SP 800-61r2).

## A10 Mishandling of Exceptional Conditions
Oprogramowanie nie zapobiega, nie wykrywa lub źle reaguje na nietypowe warunki: brak walidacji, spóźniona lub
brakująca obsługa błędów, nieobsłużone wyjątki, brak obsługi problemów z zasobami i siecią, „fail open”.
Kluczowe CWE: 209, 234, 248, 274, 476, 636, 703, 755.
Zapobieganie: planowanie awarii, obsługa błędu tam, gdzie powstaje; globalny handler jako zabezpieczenie;
monitoring powtarzających się błędów; rollback całej transakcji, fail closed; limity, kwoty zasobów, throttling;
ścisła walidacja wejścia; scentralizowana obsługa błędów, logowanie i alerty; modelowanie zagrożeń, przegląd
projektu, testy obciążeniowe.
Przykłady: wyczerpanie zasobów przez nieobsłużone wyjątki przy uploadzie, komunikaty błędów bazy pomocne
w SQLi, przerwana transakcja finansowa bez rollbacku.
