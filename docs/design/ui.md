# Design: wygląd interfejsu

Status: PROJEKT (przed E0). Decyzje: D7 (UI po angielsku), D18 (CSP, brak zewnętrznych zasobów).

Wygląd nie jest przedmiotem oceny, ale aplikacja ma wyglądać spójnie i czytelnie na obronie. Zasada: prosto,
jasno, dużo powietrza, jeden kolor akcji.

## 1. Paleta „gołębia szarość + opalizująca szyja”

Neutralne szarości jak upierzenie gołębia, kolor główny: zieleń-turkus z połysku szyi, akcent: fiolet z tego
samego połysku (tylko do elementów „na żywo”).

| Token | Hex | Użycie |
|---|---|---|
| `background` | `#F6F7F9` | tło strony |
| `surface` | `#FFFFFF` | karty, formularze |
| `border` | `#E1E5EA` | obramowania, separatory |
| `text` | `#1C2430` | tekst główny |
| `muted` | `#5D6776` | tekst pomocniczy, etykiety |
| `primary` | `#2E6F73` | przyciski główne, linki |
| `primary-hover` | `#255B5F` | hover |
| `primary-soft` | `#E3F0F0` | tła wyróżnień |
| `accent` | `#6B4AA6` | znacznik LIVE, animacja nowej oferty |
| `success` | `#2F855A` | opłacone, zaakceptowane |
| `warning` | `#B7791F` | kończy się, oczekuje na płatność |
| `danger` | `#C53030` | błędy, zablokowane |

Kontrast `text`/`background` i `primary`/biały spełnia WCAG AA (do sprawdzenia `/design-review`).

## 2. Typografia i układ
- Inter przez `next/font/google` (pliki pobierane przy buildzie i serwowane z własnej domeny, zgodne z CSP).
- Skala: 14 px pomocniczy, 16 px treść, 20/24/32 px nagłówki. Cyfry tabelaryczne dla cen i czasu.
- Kontener 1200 px, siatka kart aukcji 1/2/3/4 kolumny (mobile → desktop), zaokrąglenia 12 px, cienie subtelne.

## 3. Komponenty
Przycisk (primary/secondary/danger), pole formularza z błędem pod polem, karta aukcji (zdjęcie 4:3, tytuł, cena,
licznik czasu, liczba ofert), odznaka statusu, licznik czasu z kolorem `warning` w ostatniej godzinie i `danger`
w ostatnich 2 min, tabela (panel admina), toast.

## 4. Tailwind 4
Tokeny w `frontend/app/globals.css` w `@theme` (`--color-primary: #2E6F73;` itd.), bez zewnętrznych bibliotek UI.

## 5. Ekrany

| Ścieżka | Ekran |
|---|---|
| `/` | katalog z filtrami po lewej (desktop) / w szufladzie (mobile) |
| `/auctions/[id]` | galeria, dane gołębia, cena i formularz oferty, historia ofert na żywo |
| `/login`, `/login/mfa`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | auth |
| `/account` | profil, bezpieczeństwo (hasło, MFA), moje oferty, wygrane i płatności, wniosek hodowcy |
| `/breeder/auctions`, `/breeder/auctions/new`, `/breeder/auctions/[id]/edit` | hodowca |
| `/admin/users`, `/admin/applications`, `/admin/auctions`, `/admin/reports`, `/admin/events` | administrator |
