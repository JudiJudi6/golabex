# 04 - Model kontroli dostępu (RBAC)

Wymaganie: PDF §3, „Model kontroli dostępu oparty na rolach (RBAC), w tym tabelę ról i uprawnień”.
Decyzje: D3, D6, D13, D14, D27, D29.

## 1. Role

| Rola | Jak się ją uzyskuje | Opis |
|---|---|---|
| Gość | brak sesji | tylko zasoby publiczne |
| `BUYER` | rejestracja + potwierdzenie e-maila | licytuje, płaci, zgłasza, składa wniosek hodowcy |
| `BREEDER` | zatwierdzony wniosek (admin) | `BUYER` + własne aukcje; nie licytuje własnych |
| `ADMIN` | wyłącznie CLI na serwerze (D13) | moderacja; nie handluje; MFA obowiązkowe |

Hierarchia: `BREEDER ⊃ BUYER ⊃ Gość`. `ADMIN` jest rolą rozłączną (nie ma uprawnień handlowych).

Status konta (`PENDING_VERIFICATION`, `ACTIVE`, `BLOCKED`) działa niezależnie od roli: tylko `ACTIVE` może się
zalogować.

## 2. Uprawnienia

Uprawnienia są nazwane, żeby tabela dała się porównać z kodem (`@Roles(...)` + warunek właściciela w serwisie).

| Uprawnienie | Gość | BUYER | BREEDER | ADMIN | Dodatkowy warunek (ABAC) |
|---|:-:|:-:|:-:|:-:|---|
| `auction:browse` przeglądanie katalogu i aukcji | ✔ | ✔ | ✔ | ✔ | aukcje `BLOCKED`/`CANCELLED` widzi tylko właściciel i admin |
| `auth:register`, `auth:login`, `auth:reset` | ✔ | - | - | - | - |
| `account:manage` profil, hasło, MFA, sesje | - | ✔ | ✔ | ✔ | tylko własne konto; admin nie wyłącza MFA |
| `bid:create` złożenie oferty | - | ✔ | ✔ | ✘ | aukcja `ACTIVE`, `now() < ends_at`, `seller != user`, użytkownik nie jest liderem |
| `bid:read-own` historia własnych ofert | - | ✔ | ✔ | - | `bidder_id = user` |
| `payment:checkout` opłacenie wygranej | - | ✔ | ✔ | ✘ | `winner_id = user`, płatność `PENDING`, przed terminem |
| `report:create` zgłoszenie aukcji | - | ✔ | ✔ | ✘ | `seller != user`, brak otwartego zgłoszenia tego użytkownika |
| `breeder-application:create` | - | ✔ | - | ✘ | brak otwartego wniosku |
| `auction:create` | - | ✘ | ✔ | ✘ | - |
| `auction:update` tytuł, opis, zdjęcia | - | ✘ | ✔ | ✘ | `seller = user`, `bid_count = 0`, status `ACTIVE` |
| `auction:cancel` | - | ✘ | ✔ | ✘ | `seller = user`, `bid_count = 0` |
| `auction:read-own` lista własnych aukcji | - | ✘ | ✔ | - | `seller_id = user` |
| `admin:users` lista, blokowanie | - | ✘ | ✘ | ✔ | sesja z MFA; nie na sobie; nie na innym adminie |
| `admin:breeders` decyzja o wniosku | - | ✘ | ✘ | ✔ | sesja z MFA |
| `admin:auctions` blokowanie, historia zmian | - | ✘ | ✘ | ✔ | sesja z MFA; uzasadnienie wymagane |
| `admin:reports` rozpatrywanie zgłoszeń | - | ✘ | ✘ | ✔ | sesja z MFA |
| `admin:security-events` odczyt dziennika | - | ✘ | ✘ | ✔ | sesja z MFA; tylko odczyt |
| nadanie roli `ADMIN` | ✘ | ✘ | ✘ | ✘ | tylko CLI na serwerze |

Legenda: ✔ dozwolone, ✘ jawnie zabronione (test negatywny), - nie dotyczy.

## 3. Realizacja w kodzie (plan)

```
Żądanie → ThrottlerGuard → OriginGuard → JwtAuthGuard → RolesGuard → ValidationPipe → Controller → Service
                                              │                │                                     │
                                    @Public() pomija      @Roles(...) wymagane            warunek właściciela
                                    sesja + użytkownik    na każdym chronionym            w zapytaniu Prismy
                                    z bazy (rola, status)  endpoincie; ADMIN wymaga         (where: {id, sellerId})
                                                           sesji z mfa = true
```

| Element | Gdzie (docelowo) | Zasada |
|---|---|---|
| `@Public()` | `backend/src/common/auth/public.decorator.ts` | jawne oznaczenie wyjątku od deny-by-default |
| `JwtAuthGuard` | `backend/src/common/auth/jwt-auth.guard.ts` | weryfikacja JWT (alg, iss, aud, exp) + sesja i użytkownik z bazy |
| `@Roles()` + `RolesGuard` | `backend/src/common/auth/roles.guard.ts` | brak `@Roles` na chronionym endpoincie = 403 |
| `@CurrentUser()` | `backend/src/common/auth/current-user.decorator.ts` | tożsamość tylko z sesji, nigdy z parametru |
| warunek właściciela | serwisy modułów | zapytanie z `id` i właścicielem; brak = 404 |

## 4. Zasady przekrojowe

1. **Tożsamość wyłącznie z sesji.** Żaden endpoint nie przyjmuje `userId`, `sellerId`, `bidderId` od klienta
   dla operacji na własnych zasobach.
2. **404 zamiast 403 przy cudzym zasobie** (nie potwierdzamy istnienia). 403 zwracamy przy złej roli dla
   całego typu operacji.
3. **Każda odmowa (401/403) na chronionym zasobie** trafia do dziennika (`ACCESS_DENIED`, poziom `WARN`), seria
   odmów jednego użytkownika podnosi poziom.
4. **Zmiana roli i statusu działa natychmiast** (rola z bazy, nie z tokenu, D3).
5. **Testy:** dla każdego wiersza z ✘ jest test e2e, który sprawdza odmowę (`12-weryfikacja.md`).
