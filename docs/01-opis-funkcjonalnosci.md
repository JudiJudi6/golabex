# 01 - Przeznaczenie i funkcjonalności aplikacji

Wymaganie: PDF §3, „Opis przeznaczenia i funkcjonalności aplikacji”.

## 1. Przeznaczenie

**GołąbEx** to aplikacja webowa do wystawiania i licytowania gołębi. Zweryfikowany hodowca tworzy aukcję z opisem
ptaka, zdjęciami, numerem obrączki, ceną wywoławczą i terminem zakończenia. Zarejestrowani użytkownicy składają
oferty; wygrywa najwyższa oferta złożona przed upływem terminu. Zwycięzca opłaca aukcję przez Stripe (tryb testowy).

Cele bezpieczeństwa wynikające z przeznaczenia:

| Cel | Co znaczy w praktyce |
|---|---|
| Uczciwy przebieg licytacji | nikt nie zmieni ceny, czasu ani wyniku poza regułami; oferty współbieżne nie gubią się; hodowca nie podbija własnej ceny |
| Ochrona kont | przejęcie konta jest trudne (Argon2id, limity, MFA), a skutki ograniczone (krótkie sesje, unieważnianie) |
| Ochrona ofert i danych | użytkownik widzi tylko swoje dane prywatne; dane publiczne nie zdradzają tożsamości licytujących |
| Wiarygodność płatności | status „opłacone” ustawia tylko podpisany webhook Stripe z poprawną kwotą |
| Rozliczalność | zdarzenia bezpieczeństwa i akcje administratora są zapisywane w dzienniku, którego aplikacja nie może zmienić |

## 2. Aktorzy

| Aktor | Kim jest |
|---|---|
| Gość | niezalogowany odwiedzający |
| Kupujący (`BUYER`) | zarejestrowany użytkownik z potwierdzonym e-mailem |
| Hodowca (`BREEDER`) | kupujący zweryfikowany przez administratora jako hodowca |
| Administrator (`ADMIN`) | moderator platformy, konto tworzone wyłącznie z CLI, obowiązkowe MFA |
| Systemy zewnętrzne | Stripe (płatności i webhook), Resend (e-mail), Supabase Storage (zdjęcia), harmonogram (zamykanie aukcji) |

Szczegóły ról: `04-rbac.md`. Diagram przypadków użycia: `03-przypadki-uzycia.md`.

## 3. Funkcjonalności

### F1. Konto i uwierzytelnianie (`design/auth.md`)
- rejestracja (e-mail, nazwa wyświetlana, hasło) z potwierdzeniem e-maila,
- logowanie, wylogowanie, odświeżanie sesji,
- reset hasła przez e-mail,
- zmiana hasła i nazwy wyświetlanej,
- MFA TOTP: opcjonalne dla użytkownika, obowiązkowe dla administratora; kody zapasowe,
- wniosek o status hodowcy.

### F2. Katalog aukcji
- lista aktywnych aukcji ze stronicowaniem,
- wyszukiwanie po tekście (tytuł, opis, numer obrączki),
- filtrowanie: rasa, wiek (rok wyklucia), płeć, przedział ceny; sortowanie: kończące się najszybciej, najnowsze,
  cena rosnąco/malejąco,
- strona aukcji: zdjęcia, dane gołębia, bieżąca cena, czas do końca, historia ofert z pseudonimami
  („Bidder 1”, „Bidder 2”), aktualizacja na żywo.

### F3. Wystawianie aukcji (hodowca, `design/auctions.md`)
- utworzenie szkicu aukcji: dane gołębia (numer obrączki unikalny, rasa, płeć, rok wyklucia), tytuł, opis, cena
  wywoławcza (2,00-999 999,99 zł), czas trwania (od 1 h do 14 dni, liczony od publikacji), D31,
- 0-5 zdjęć (JPEG/PNG/WebP, do 5 MB), przekodowywane przez serwer, dodawane przed publikacją,
- publikacja szkicu (od tej chwili aukcja jest widoczna i biegnie jej czas),
- edycja tytułu, opisu i zdjęć do pierwszej oferty; każda zmiana zapisana w historii,
- anulowanie szkicu albo aukcji bez ofert,
- lista własnych aukcji ze statusami.

### F4. Licytacja (`design/bidding.md`)
- złożenie oferty zgodnej z krokiem przebicia,
- anti-sniping: oferta w ostatnich 2 min przedłuża aukcję o 2 min,
- natychmiastowa aktualizacja ceny u wszystkich oglądających (WebSocket),
- historia własnych ofert,
- e-mail o przebiciu oferty.

### F5. Zakończenie i płatność (`design/payments.md`)
- automatyczne zakończenie aukcji o czasie,
- e-mail do zwycięzcy i sprzedawcy,
- płatność zwycięzcy przez Stripe Checkout (tryb testowy) w ciągu 72 h,
- potwierdzenie płatności wyłącznie przez podpisany webhook,
- lista wygranych aukcji ze statusem płatności, baner z terminem dla nieopłaconej wygranej,
- sprzedawca widzi stan płatności swoich aukcji.

Po opłaceniu aplikacja pokazuje kupującemu, że przekazanie ptaka odbywa się poza GołąbEx (DES-8).

### F6. Zgłaszanie aukcji
- zalogowany użytkownik (nie właściciel) zgłasza aukcję z powodem (fałszywa obrączka, oszustwo, nieodpowiednia
  treść, inne) i opisem; jedno otwarte zgłoszenie na użytkownika i aukcję.

### F7. Panel administratora (`design/admin.md`)
- użytkownicy: wyszukiwanie, blokowanie i odblokowanie (natychmiastowe unieważnienie sesji),
- wnioski hodowców: zatwierdzenie (rola `BREEDER`) albo odrzucenie z uzasadnieniem,
- aukcje: blokowanie i odblokowanie z uzasadnieniem, podgląd historii zmian ogłoszenia,
- zgłoszenia: przegląd, oddalenie albo zablokowanie aukcji,
- dziennik zdarzeń bezpieczeństwa z filtrami (typ, poziom, użytkownik, czas).

### F8. Powiadomienia e-mail (`design/notifications.md`)
potwierdzenie konta, reset hasła, zmiana hasła, blokada konta po nieudanych próbach, przebicie oferty, wygrana,
sprzedaż (do hodowcy), potwierdzenie płatności, blokada aukcji (do sprzedawcy i zwycięzcy), alert bezpieczeństwa (do administratora).

## 4. Poza zakresem (świadomie)

| Co | Dlaczego |
|---|---|
| przekazanie, wysyłka i dostawa ptaka, oceny sprzedawców | nie dotyczy celu projektu; wymiana danych kontaktowych stron to nowe dane osobowe do ochrony (DES-8, SD24) |
| wypłaty dla hodowców (Stripe Connect) | `PROPOSED`: tryb testowy, osobny proces KYC; opisane w `13-dlug-bezpieczenstwa.md` (SD11, CEO-15) |
| lista zalogowanych urządzeń, zdalne wylogowanie | `PROPOSED` (SD21); zmiana hasła i włączenie MFA unieważniają inne sesje |
| płatności metodami opóźnionymi (BLIK, przelew) | tylko karty (SD18) |
| usuwanie konta przez użytkownika (RODO) | wymaga decyzji o losie aukcji i płatności; opisane jako dług |
| czat między użytkownikami | nowa powierzchnia ataku bez wartości dla tematu |
| wiele walut, wiele języków | PLN, UI po angielsku (D7) |
