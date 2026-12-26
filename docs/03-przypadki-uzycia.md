# 03 - Przypadki użycia

Wymaganie: PDF §3, „Diagram przypadków użycia UML dla 3-4 kategorii użytkowników, w tym użytkownika
niezalogowanego i administratora”. Mamy 4 kategorie: Gość, Kupujący, Hodowca, Administrator, oraz 2 aktorów
systemowych (Stripe, Harmonogram).

Źródło diagramu: [`diagrams/przypadki-uzycia.puml`](diagrams/przypadki-uzycia.puml) (PlantUML, D24).
Render do raportu:

```bash
docker run --rm -v "$PWD/docs/diagrams:/data" plantuml/plantuml -tpng /data/przypadki-uzycia.puml
```

## 1. Hierarchia aktorów

Kupujący dziedziczy przypadki Gościa (generalizacja), Hodowca dziedziczy przypadki Kupującego.
Administrator **nie** dziedziczy po Kupującym: nie licytuje i nie wystawia (D13), ma tylko logowanie, MFA
i przypadki moderacji.

## 2. Opis przypadków użycia

| ID | Przypadek | Aktor | Warunek wstępny | Kluczowe zasady bezpieczeństwa |
|---|---|---|---|---|
| UC1 | Przeglądanie i wyszukiwanie aukcji | Gość+ | - | tylko aukcje `ACTIVE`/zakończone niezablokowane; parametry filtrów walidowane, sortowanie z białej listy, limit strony 50 |
| UC2 | Podgląd aukcji z ofertami na żywo | Gość+ | - | pseudonimy zamiast tożsamości; WS tylko do odczytu; signed URL zdjęć 5 min |
| UC3 | Rejestracja | Gość | - | odpowiedź niezależna od istnienia e-maila; polityka haseł; throttling |
| UC3a | Potwierdzenie e-maila | Gość | e-mail z tokenem | token 32 B, w bazie SHA-256, 24 h, jednorazowy |
| UC4 | Logowanie | Gość, Admin | konto `ACTIVE` | ogólny komunikat błędu, dolny próg czasu odpowiedzi, blokada po 5 próbach, ciasteczka httpOnly |
| UC4a | Weryfikacja kodu MFA | Kupujący+, Admin | MFA włączone | ciasteczko wyzwania 5 min, ochrona przed powtórzeniem kodu, limit prób |
| UC5 | Reset hasła | Gość | - | odpowiedź niezależna od istnienia konta, token 30 min jednorazowy, unieważnienie wszystkich sesji, link z `APP_ORIGIN` |
| UC6 | Zarządzanie kontem | Kupujący+ | sesja | zmiana hasła wymaga obecnego hasła; unieważnia inne sesje |
| UC7 | Konfiguracja MFA | Kupujący+, Admin | sesja | sekret szyfrowany AES-GCM; kody zapasowe pokazane raz; wyłączenie wymaga hasła i kodu; admin nie wyłącza |
| UC8 | Złożenie oferty | Kupujący+ | aukcja `ACTIVE`, nie własna | transakcja z blokadą, czas z bazy, krok przebicia, anti-sniping, throttling, wykrywanie podejrzanych ofert |
| UC9 | Historia własnych ofert | Kupujący+ | sesja | tylko oferty zalogowanego użytkownika (filtr w zapytaniu) |
| UC10 | Opłacenie wygranej | Kupujący+ | zwycięzca, płatność `PENDING` | kwota z bazy, Stripe Checkout, status tylko z webhooka |
| UC11 | Zgłoszenie aukcji | Kupujący+ | aukcja nie własna | jedno otwarte zgłoszenie na parę użytkownik-aukcja, limit 10/dzień |
| UC12 | Wniosek o status hodowcy | Kupujący | brak otwartego wniosku | rola zmieniana wyłącznie przez admina |
| UC13 | Wystawienie aukcji | Hodowca | rola `BREEDER` | numer obrączki unikalny i z formatem; termin 1 h-14 dni liczony przez serwer |
| UC13a | Dodanie zdjęć | Hodowca | własna aukcja bez ofert | sygnatura bajtów, sharp, limit rozmiaru i liczby, nazwa z serwera |
| UC14 | Edycja / anulowanie | Hodowca | własna aukcja bez ofert | historia zmian; numer obrączki, cena i termin niezmienne |
| UC15 | Lista własnych aukcji | Hodowca | sesja | filtr po `seller_id` w zapytaniu |
| UC16 | Zarządzanie użytkownikami | Admin | sesja z MFA | brak nadawania roli ADMIN; nie na sobie; blokada unieważnia sesje; wpis w dzienniku |
| UC17 | Weryfikacja hodowców | Admin | sesja z MFA | wpis w dzienniku; uzasadnienie odrzucenia |
| UC18 | Blokowanie aukcji | Admin | sesja z MFA | uzasadnienie obowiązkowe; zdjęcia przestają być dostępne |
| UC19 | Rozpatrywanie zgłoszeń | Admin | sesja z MFA | decyzja w dzienniku |
| UC20 | Dziennik zdarzeń | Admin | sesja z MFA | tylko odczyt; dziennik append-only |
| UC21 | Potwierdzenie płatności | Stripe | podpisane zdarzenie | podpis HMAC, idempotencja, kontrola kwoty |
| UC22 | Zakończenie aukcji | Harmonogram | `ends_at <= now()` | transakcja z blokadą, idempotentne |

## 3. Przypadki nadużyć (misuse cases)

Do modelu zagrożeń (`07-model-zagrozen.md`) i testów negatywnych:

| ID | Nadużycie | Przeciwdziała |
|---|---|---|
| MUC1 | Hodowca licytuje własną aukcję (także drugim kontem) | blokada `bidder != seller`; wykrywanie wspólnego IP sprzedawcy i licytującego, zdarzenie `SUSPICIOUS_BID` |
| MUC2 | Kupujący zmienia `auctionId`/`userId` w żądaniu, żeby zobaczyć cudze dane | filtrowanie po właścicielu w zapytaniu, 404 |
| MUC3 | Kupujący dopisuje `"role":"ADMIN"` do żądania zmiany profilu | `forbidNonWhitelisted` → 400 |
| MUC4 | Bot składa setki ofert po 1 grosz | krok przebicia, throttling 10/min, zakaz przebijania siebie |
| MUC5 | Atakujący wysyła sfałszowany webhook „paid” | podpis Stripe, kontrola kwoty |
| MUC6 | Atakujący wgrywa plik HTML/SVG jako „zdjęcie” | sygnatura bajtów, przekodowanie do WebP, brak SVG |
| MUC7 | Credential stuffing na logowaniu | throttling IP, blokada konta, MFA, ogólny komunikat |
| MUC8 | Strona atakującego wysyła ofertę w imieniu zalogowanej ofiary (CSRF) | SameSite=Strict, OriginGuard, tylko JSON |
| MUC9 | Snajper składa ofertę w ostatniej sekundzie | anti-sniping |
| MUC10 | Przejęty admin tworzy drugiego admina | brak endpointu nadającego ADMIN; MFA |
