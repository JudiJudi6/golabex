# Design: powiadomienia e-mail

Status: PROJEKT (przed E1). Decyzje: D7, D15, D22.

## 1. Moduł `mail`
- Jedna metoda `send({ to, template, data })`; SDK Resend z timeoutem 10 s i jednym ponowieniem po 2 s.
- Wywoływana wyłącznie po commicie transakcji (P39).
- Błąd → zdarzenie `EMAIL_FAILED` (`WARN`, typ szablonu, bez treści i bez tokenów), operacja biznesowa się nie
  zmienia.
- Szablony: funkcje TypeScript zwracające `{ subject, text, html }`; wartości wstawiane do HTML przechodzą przez
  funkcję escapującą; linki tylko z `APP_ORIGIN` (P24).
- Nadawca `MAIL_FROM` z konfiguracji.

## 2. Szablony

| Szablon | Do | Wyzwalacz |
|---|---|---|
| `verify-email` | użytkownik | rejestracja, ponowne wysłanie |
| `registration-attempt` | właściciel istniejącego adresu | rejestracja na istniejący e-mail |
| `password-reset` | użytkownik | forgot-password |
| `password-changed` | użytkownik | zmiana lub reset hasła |
| `account-locked` | użytkownik | blokada po nieudanych próbach |
| `outbid` | poprzedni lider | nowa najwyższa oferta |
| `auction-won` | zwycięzca | zamknięcie aukcji (link do płatności, termin) |
| `auction-sold` | sprzedawca | zamknięcie aukcji z ofertami |
| `auction-ended-no-bids` | sprzedawca | zamknięcie bez ofert |
| `payment-confirmed` | kupujący, sprzedawca | webhook `completed` |
| `breeder-application-decided` | wnioskodawca | decyzja admina |
| `security-alert` | `SECURITY_ALERT_EMAIL` | zdarzenie `HIGH` (maks. 1 na typ / 10 min) |

## 3. Ograniczenia
Resend w trybie testowym bez zweryfikowanej domeny dostarcza tylko na adres właściciela konta Resend: do testów
zespół rejestruje konta na ten adres (aliasy `+`). Brak outboxa: SD04 w `13-dlug-bezpieczenstwa.md`.
