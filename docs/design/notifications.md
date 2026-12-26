# Design: powiadomienia e-mail

Status: moduł `mail` i szablony 1-5 z tabeli §2 ZROBIONE w E1 (2026-12-23); `account-blocked` i
`breeder-application-decided` ZROBIONE w E3, `outbid` w E5, wynik aukcji i `payment-confirmed` w E6, `auction-blocked` i `security-alert` w E7.
Decyzje: D7, D15, D19, D22, D41, D42.

## 1. Moduł `mail`

- Jedna metoda `send({ to, template, data })`. Transport z `MAIL_TRANSPORT` (wymagane, bez wartości domyślnej):
  - `resend`: `POST https://api.resend.com/emails` zwykłym `fetch` z `Authorization: Bearer RESEND_API_KEY` (wymagany),
    bez SDK (przegląd E1, R1),
  - `mailpit`: `POST http://mailpit:8025/api/v1/send` zwykłym `fetch`, dozwolony tylko przy `NODE_ENV` ∈
    {`development`, `test`} (CEO-1).
  Oba: timeout 10 s, jedno ponowienie po 2 s.
- Wywoływana wyłącznie przez `AfterCommit.run` (`backend/src/common/after-commit.ts`, F27; P39, ENG-22), nigdy przed
  odpowiedzią HTTP (ENG-10).
- Błąd → zdarzenie `EMAIL_FAILED` (`WARN`, typ szablonu, bez treści, tokenów i linków), operacja biznesowa się nie
  zmienia.
- **Limity** (ENG-14), licznik w pamięci procesu: per odbiorca i szablon (`account-locked` 1/h, `registration-attempt`
  1/h, `password-reset` 3 na 30 min, `verify-email` 3/h, `password-changed` 3/h, `mfa-*` 3/h, `account-blocked` 1/h,
  `breeder-application-decided` 3/h; od E5 `outbid` 10/h; od E6 `auction-won`, `auction-sold`, `auction-ended-no-bids` i `payment-confirmed` 10/h) i dzienny budżet
  całkowity `MAIL_DAILY_BUDGET` z konfiguracji; przekroczenie → brak wysyłki i zdarzenie `EMAIL_SUPPRESSED` (`WARN`).
  Budżet dzieli się na trzy osobne pule (D48, P78): 50% `verify-email`, `registration-attempt`, `account-locked`, `outbid` i reset konta
  niepotwierdzonego; 25% `password-reset` kont potwierdzonych; 25% reszta. Najmniejszy dozwolony budżet to 4. `security-alert` jest poza pulami.
- `send` zwraca, czy dostawca przyjął e-mail; korzysta z tego tylko alert `HIGH`, który inaczej wraca w następnym przebiegu.
- Szablony: funkcje TypeScript zwracające `{ subject, text, html }`; wartości wstawiane do HTML przechodzą przez
  funkcję escapującą; linki tylko z `APP_ORIGIN` (P24); tokeny we fragmencie URL (`#token=`, ENG-20).
- Nadawca `MAIL_FROM` z konfiguracji (wymagany przy `resend`); Mailpit dostaje stały `no-reply@golabex.local`.
- Kod: `backend/src/mail/mail.service.ts`, `mail.templates.ts`, `mail.constants.ts` (limity), F28.

## 2. Szablony

| Szablon | Do | Wyzwalacz |
|---|---|---|
| `verify-email` | użytkownik | rejestracja, ponowne wysłanie |
| `registration-attempt` | właściciel istniejącego adresu | rejestracja na istniejący e-mail |
| `password-reset` | użytkownik | forgot-password (także konto niepotwierdzone) |
| `password-changed` | użytkownik | reset hasła (wariant „all sessions signed out”) albo zmiana hasła w ustawieniach (wariant „other sessions signed out”, E3) |
| `account-blocked` | użytkownik | blokada konta przez admina; bez treści uzasadnienia (E3) |
| `account-locked` | użytkownik | blokada po nieudanych próbach |
| `auction-blocked` | sprzedawca, zwycięzca | blokada aukcji przez admina (E7, D42); sprzedawca z powodem, zwycięzca bez powodu i z prośbą, żeby nie płacić; przy blokadzie konta sprzedawcy tylko zwycięzcy |
| `outbid` | poprzedni lider | nowa najwyższa oferta |
| `auction-won` | zwycięzca | zamknięcie aukcji (link do płatności, termin) |
| `auction-sold` | sprzedawca | zamknięcie aukcji z ofertami |
| `auction-ended-no-bids` | sprzedawca | zamknięcie bez ofert |
| `payment-confirmed` | kupujący, sprzedawca | webhook `completed` |
| `breeder-application-decided` | wnioskodawca | decyzja admina (E3); przy odrzuceniu z uzasadnieniem admina, które wnioskodawca i tak widzi na `/account/breeder-application`; tekst escapowany w HTML |
| `security-alert` | `SECURITY_ALERT_EMAIL` | zdarzenia `HIGH` z dziennika, zadanie co 30 s (maks. 1 na typ / 10 min, poza dziennym budżetem, D41) |

## 3. Ograniczenia

Resend w trybie testowym bez zweryfikowanej domeny dostarcza tylko na adres właściciela konta Resend; dlatego lokalnie
używamy Mailpit (UI `http://127.0.0.1:8025`), a Resend tylko w scenariuszu produkcyjnym. Mailpit nie ma
uwierzytelnienia i pokazuje tokeny, więc jest tylko w lokalnym compose, w osobnej sieci `mail` (D22, D25). Brak
outboxa: SD04 w `13-dlug-bezpieczenstwa.md`. Liczniki limitów w pamięci jednej instancji (dług przy wielu instancjach).

## 4. Testy

Konfiguracja: `mailpit` + `production` → błąd startu; `mailpit` bez `NODE_ENV` → błąd; `resend` bez klucza → błąd;
`mailpit` + `development` bez klucza Resend → start. Druga blokada konta w godzinie nie wysyła maila i zapisuje
`EMAIL_SUPPRESSED`. Odrzucenie mocka maila po commicie nie kończy procesu i zapisuje `EMAIL_FAILED`. Testy e2e mockują
transport na granicy modułu; dostarczenie do Mailpit sprawdzone w /qa E1 (2026-12-23): weryfikacja, reset i zmiana
hasła doszły, linki z `APP_ORIGIN` i `#token=`.

Testy w kodzie: `backend/src/mail/mail.service.spec.ts` (V19, VE19, VE14, escapowanie HTML),
`backend/src/config/app-config.spec.ts` (warunki startu), `backend/test/auth.e2e-spec.ts` (A3: brak maila po
wycofanej transakcji, V10: mail po resecie).

Uwaga do /qa: pole `Snippet` w API Mailpit ucina treść do ok. 200 znaków, więc token z niego jest niepełny; token
czytamy z pełnego `Text` (`/api/v1/message/<ID>`).
