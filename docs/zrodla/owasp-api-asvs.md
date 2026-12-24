# OWASP API Security Top 10:2023 i ASVS 5.0 - streszczenie źródeł

Źródła (przeczytane 2026-12-23; adresy z PDF przekierowują na nowe domeny projektów):
- https://api-security.owasp.org/editions/2023/en/0x11-t10/ (dawniej https://owasp.org/API-Security/)
- https://asvs.owasp.org/ (ASVS 5.0.0, wydany 30 maja 2025)
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/ (Password Storage, Session Management,
  JSON Web Token for Java/General, CSRF Prevention, Cross Site Scripting Prevention, File Upload, Logging,
  REST Security, Authentication, Multifactor Authentication, Forgot Password, Content Security Policy,
  Docker Security, Nodejs Security, Secrets Management)

## API Security Top 10:2023 → GołąbEx

| ID | Nazwa | Istota | Gdzie u nas |
|---|---|---|---|
| API1 | Broken Object Level Authorization | sprawdzenie dostępu do obiektu w każdej funkcji czytającej po id od klienta | D14, P04, V03 |
| API2 | Broken Authentication | błędna implementacja uwierzytelniania, przejęcie tokenów | D3, D5, D6, D30 |
| API3 | Broken Object Property Level Authorization | nadmierna ekspozycja pól i mass assignment (połączone API3+API6:2019) | D17, P06, P07 |
| API4 | Unrestricted Resource Consumption | brak limitów zasobów i kosztów (e-mail, SMS, storage) | D30, D11, T27, T28 |
| API5 | Broken Function Level Authorization | dostęp do funkcji admina przez zwykłego użytkownika | D13, D14, V01, V02 |
| API6 | Unrestricted Access to Sensitive Business Flows | automatyczne nadużycie przepływu biznesowego (np. licytacja botem) | D8, `design/bidding.md` |
| API7 | Server Side Request Forgery | pobieranie zasobu z adresu od użytkownika | nie dotyczy (`08-owasp-top10.md` A01 #14) |
| API8 | Security Misconfiguration | nieutwardzona konfiguracja API i otoczenia | A02 |
| API9 | Improper Inventory Management | nieznane, stare, debugowe endpointy i wersje | D20, `06-rest-api.md`, V40 |
| API10 | Unsafe Consumption of APIs | zaufanie do danych z API zewnętrznych | D12, D22, T29 |

## ASVS 5.0.0

Poziomy: **L1** minimum (~20% wymagań, podstawowa obrona przed częstymi atakami), **L2** cel dla większości
aplikacji (L1 + L2 ≈ 70% wymagań), **L3** najwyższy (obrona w głąb, trudne kontrole). Razem ok. 350 wymagań.

**Cel GołąbEx: L2 w rozdziałach dotyczących naszych funkcji**, z wybranymi wymaganiami L3 tam, gdzie są tanie
(dziennik append-only, szyfrowanie sekretu MFA).

| Rozdział | Nazwa | Dotyczy GołąbEx |
|---|---|---|
| V1 | Encoding and Sanitization | tak (XSS, SQLi, e-maile) |
| V2 | Validation and Business Logic | tak (reguły licytacji, anti-automation) |
| V3 | Web Frontend Security | tak (CSP, ciasteczka, CSRF, clickjacking) |
| V4 | API and Web Service | tak (REST, WebSocket) |
| V5 | File Handling | tak (upload zdjęć) |
| V6 | Authentication | tak (hasła, MFA, odzyskiwanie) |
| V7 | Session Management | tak (sesje, refresh, unieważnianie) |
| V8 | Authorization | tak (RBAC, właściciel) |
| V9 | Self-contained Tokens | tak (JWT) |
| V10 | OAuth and OIDC | nie (brak logowania zewnętrznego) |
| V11 | Cryptography | tak (Argon2id, AES-GCM, CSPRNG) |
| V12 | Secure Communication | tak (TLS w scenariuszu wdrożenia) |
| V13 | Configuration | tak (sekrety, nagłówki, Swagger) |
| V14 | Data Protection | tak (klasyfikacja, minimalizacja, cache) |
| V15 | Secure Coding and Architecture | tak (zależności, współbieżność) |
| V16 | Security Logging and Error Handling | tak (dziennik, filtr błędów) |
| V17 | WebRTC | nie |

Mapowanie konkretnych wymagań ASVS (numery `V6.2.1` itd.) dopisujemy w `08-owasp-top10.md` przy realizacji;
numery weryfikujemy w tekście ASVS 5.0.0 (https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en).
