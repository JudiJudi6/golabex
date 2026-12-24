# GołąbEx: raport bezpieczeństwa (wersja robocza)

Robocza wersja raportu końcowego (PDF §9). Na końcu projektu przenosimy ją do `.docx` (jeden wspólny dokument
Word, wymóg PDF) i skracamy. Rozdziały odsyłają do dokumentów źródłowych w `docs/`, z których bierzemy treść;
tu trzymamy strukturę, wnioski i stan kompletności.

**Zespół:** Paweł Ochał, Łukasz Ligęzka, Łukasz Michnik
**Repozytorium:** (link do uzupełnienia)
**Podstawa analizy:** OWASP Top 10:2025, OWASP ASVS 5.0.0, OWASP API Security Top 10:2023, OWASP Cheat Sheet Series

## Stan kompletności

| Rozdział | Źródło | Stan |
|---|---|---|
| 1. Przeznaczenie i funkcjonalności | `01-opis-funkcjonalnosci.md` | projekt gotowy |
| 2. Architektura, przepływy, granice zaufania | `02-architektura.md` | projekt gotowy |
| 3. Przypadki użycia | `03-przypadki-uzycia.md`, `diagrams/` | projekt gotowy, PNG do wygenerowania |
| 4. Model kontroli dostępu | `04-rbac.md` | projekt gotowy |
| 5. Baza danych i dane wrażliwe | `05-baza-danych.md` | projekt gotowy |
| 6. REST API | `06-rest-api.md` | projekt gotowy |
| 7. Model zagrożeń i ocena ryzyka | `07-model-zagrozen.md` | projekt gotowy |
| 8. Wymagania i decyzje bezpieczeństwa | `decisions.md` | projekt gotowy |
| 9. Implementacja zabezpieczeń (z fragmentami kodu) | `fragmenty-kodu.md`, `09-katalog-podatnosci.md` | w trakcie: E0a (F01-F07, F12) |
| 10. Analiza OWASP Top 10:2025 | `08-owasp-top10.md` | projekt gotowy; statusy E0a wpisane (A02, A05, A10 w większości ZROBIONE) |
| 11. Komponenty i podatności (CVE) | `10-komponenty-i-cve.md` | wersje po scaffoldzie E0a; CVE do weryfikacji w E8 |
| 12. Weryfikacja | `12-weryfikacja.md` | w trakcie: E0a (unit, e2e HTTP i ról bazy, ręczne V44/VX12) |
| 13. Scenariusz wdrożenia | `11-scenariusz-wdrozenia.md` | projekt gotowy |
| 14. Krytyczna ocena i dług bezpieczeństwa | `13-dlug-bezpieczenstwa.md` | w trakcie |
| 15. Podział prac | `14-plan-implementacji.md` | do decyzji zespołu |

## Proponowana struktura dokumentu Word

1. Wstęp: temat, cel, zakres, zespół, link do repozytorium.
2. Opis aplikacji: przeznaczenie, funkcjonalności, aktorzy, przypadki użycia (diagram).
3. Architektura: diagram z granicami zaufania, przepływy danych, stack i uzasadnienie wyboru.
4. Projekt bezpieczeństwa: wymagania bezpieczeństwa, RBAC (tabela), baza danych z klasyfikacją danych,
   REST API (wybór najważniejszych endpointów + odnośnik do pełnej listy w repo), model zagrożeń z oceną ryzyka.
5. Implementacja zabezpieczeń: po obszarach (uwierzytelnianie i sesje, MFA, kontrola dostępu, licytacja
   i współbieżność, płatności i webhook, upload, walidacja i XSS, konfiguracja i nagłówki, logowanie i alerty,
   obsługa błędów), każdy z fragmentem kodu lub odnośnikiem do wierszy w GitHubie i wyjaśnieniem.
6. OWASP Top 10:2025: kategoria po kategorii (znaczenie, zagrożenia, rozwiązania, „nie dotyczy” z uzasadnieniem).
7. Komponenty i podatności: tabela wersji, wyniki analizy CVE, źródła.
8. Weryfikacja: metody, macierz testów, wyniki.
9. Scenariusz wdrożenia.
10. Krytyczna ocena: słabe strony, ograniczenia, dług bezpieczeństwa z priorytetami; rozróżnienie
    zrealizowane / proponowane.
11. Podział prac.
12. Bibliografia.

## Wnioski robocze

(dopisywane po każdym etapie: co zadziałało, co okazało się trudniejsze, czego nauczył nas przegląd)

### E0a Szkielet (2026-12-23)

- **Zadziałało:** baza bezpieczeństwa przed pierwszą funkcją. Każda nowa trasa od razu dziedziczy odmowę bez
  `@Public()`, kontrolę `Origin`, tylko JSON, limit ciała, throttling i bezpieczny format błędu; role bazy
  i segmentacja sieci są sprawdzone testami albo ręcznie. Świeży klon do działającej aplikacji: ok. 3 min.
- **Trudniejsze niż w planie:** ścisłe CSP z nonce łamały domyślne strony błędów Next (P50, własne strony);
  Prisma 7.10 odrzucona przez `trustPolicy`, bo opublikowano ją bez provenance (zostaliśmy na 7.9.1); Nest 12
  jest wyłącznie ESM, więc Jest działa przez `--experimental-vm-modules`.
- **Przegląd `/review`:** pięć drobnych poprawek, m.in. log zapisywał IP Caddy zamiast klienta (ważne dla A09),
  a `.env` na Linuksie dziedziczył prawa `0644` z szablonu (teraz `0600`, test VX02).
- **Audyt `/cso`:** statyczny, bez potwierdzonych podatności; automatyczne skanery wymagają hosta Linux,
  więc skan sekretów i zależności przechodzi do CI (E0b).
- **Ograniczenie:** brak limitu ciała w Caddy dla `/socket.io/*` i stron frontu, do decyzji w E5.
