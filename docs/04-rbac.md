# 04 - Model kontroli dostępu (RBAC)

Wymaganie: PDF §3, „Model kontroli dostępu oparty na rolach (RBAC), w tym tabelę ról i uprawnień”.
Decyzje: D3, D6, D13, D14, D27, D29, D31.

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
| `auction:browse` przeglądanie katalogu i aukcji | ✔ | ✔ | ✔ | ✔ | `canViewAuction`: `DRAFT` widzi tylko właściciel (admin w `/admin/auctions`); `BLOCKED`/`CANCELLED` właściciel i admin (z sesją po MFA, D36); reszta publicznie |
| `auth:register`, `auth:login`, `auth:reset` | ✔ | - | - | - | - |
| `account:manage` profil, hasło, MFA | - | ✔ | ✔ | ✔ | tylko własne konto; zmiany MFA wymagają `currentPassword`; admin nie wyłącza MFA |
| `bid:create` złożenie oferty | - | ✔ | ✔ | ✘ | aukcja `ACTIVE`, `clock_timestamp() < ends_at` po blokadzie, `seller != user`, użytkownik nie jest liderem |
| `bid:read-own` historia własnych ofert | - | ✔ | ✔ | - | `bidder_id = user` |
| `payment:checkout` opłacenie wygranej | - | ✔ | ✔ | ✘ | `winner_id = user`, płatność `PENDING`, ≥ 35 min przed terminem (albo otwarta sesja) |
| `report:create` zgłoszenie aukcji | - | ✔ | ✔ | ✘ | `seller != user`, brak otwartego zgłoszenia tego użytkownika |
| `breeder-application:create` | - | ✔ | - | ✘ | brak otwartego wniosku |
| `auction:create` (szkic) | - | ✘ | ✔ | ✘ | - |
| `auction:publish` | - | ✘ | ✔ | ✘ | `seller = user`, status `DRAFT` |
| `auction:update` tytuł, opis, zdjęcia | - | ✘ | ✔ | ✘ | `seller = user`, status `DRAFT` albo `ACTIVE` z `bid_count = 0` |
| `auction:cancel` | - | ✘ | ✔ | ✘ | `seller = user`, status `DRAFT` albo `ACTIVE` z `bid_count = 0` |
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
Żądanie → IpThrottlerGuard → OriginGuard → JwtAuthGuard → RolesGuard → UserThrottlerGuard → ValidationPipe → Controller → Service
                                               │                │              │                                       │
                                     @Public() pomija      @Roles(...)     limity per user                 warunek właściciela
                                     sesja + użytkownik    wymagane;       (oferty, upload,                w zapytaniu Prismy
                                     z bazy (rola, status) reguła MFA dla  zgłoszenia)                     (where: {id, sellerId}),
                                                           ADMIN: czyta                                    canViewAuction
                                                           sessions.mfa
                                                           (D6 p.8, E3)
```

| Element | Gdzie (docelowo) | Zasada |
|---|---|---|
| `@Public()` | `backend/src/common/auth/public.decorator.ts` | jawne oznaczenie wyjątku od deny-by-default |
| `JwtAuthGuard` | `backend/src/common/auth/jwt-auth.guard.ts` | weryfikacja JWT (alg, iss, aud, exp) + sesja i użytkownik z bazy |
| `@Roles()` + `RolesGuard` | `backend/src/common/auth/roles.decorator.ts`, `roles.guard.ts` | brak `@Roles` na chronionym endpoincie = 403; lista ról jawna, bez hierarchii (`ALL_ROLES` dla „dowolny zalogowany”); admin z sesją bez MFA → 403 `MFA_REQUIRED` poza trasami z `@AllowWithoutMfa()` (D34) |
| `@AllowWithoutMfa()` | `backend/src/common/auth/roles.decorator.ts` | dokładnie `GET /auth/me`, `POST /auth/logout`, `POST /account/mfa/setup`, `POST /account/mfa/enable` (D34 p.2); lista sprawdzana testem VX16 |
| `@CurrentUser()` | `backend/src/common/auth/current-user.decorator.ts` | tożsamość tylko z sesji, nigdy z parametru |
| warunek właściciela | serwisy modułów | zapytanie z `id` i właścicielem; brak = 404 |

## 4. Zasady przekrojowe

1. **Tożsamość wyłącznie z sesji.** Żaden endpoint nie przyjmuje `userId`, `sellerId`, `bidderId` od klienta
   dla operacji na własnych zasobach.
2. **404 zamiast 403 przy cudzym zasobie** (nie potwierdzamy istnienia). 403 zwracamy przy złej roli dla
   całego typu operacji.
3. **Każde 403 i każdy JWT ze złym podpisem** trafia do dziennika (`ACCESS_DENIED`, poziom `WARN`); brakujący albo
   wygasły token to zwykły ruch i nie jest logowany. Zdarzenia bez uwierzytelnienia o dużym wolumenie są agregowane
   per typ i IP na minutę (D15, ENG-13).
4. **Zmiana roli i statusu działa natychmiast** (rola z bazy, nie z tokenu, D3).
5. **Testy:** dla każdego wiersza z ✘ jest test e2e, który sprawdza odmowę (`12-weryfikacja.md`).
