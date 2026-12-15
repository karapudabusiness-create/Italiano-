# Parliamo

Aplikacja (PWA) do nauki włoskiego dla osoby mówiącej po polsku i hiszpańsku. Cel: solidne A2 przed wyjazdem do Włoch w lutym 2027, potem dalej do B1 i B2.

**Aplikacja:** https://parliamo1.vercel.app/
Na telefonie otwórz link i wybierz „Dodaj do ekranu początkowego”.

## Jak działa nauka

- **Drabina ćwiczeń:** każda karta przechodzi kolejne szczeble: rozpoznanie → wybór → wpisanie → luka w zdaniu, układanie zdania, dyktando → mówienie. Kartę uznajemy za opanowaną dopiero, gdy ją wyprodukujesz i pamiętasz od kilku dni.
- **Powtórki w stylu FSRS:** każda karta ma stabilność i trudność. Interwał to czas, po którym szansa przypomnienia spada do ok. 90%.
- **Adaptacyjne tempo:** dzienny limit nowych kart zależy od skuteczności z ostatnich 120 odpowiedzi, liczby zaległych powtórek, wyniku testu tygodniowego i prognozy względem celu.
- **Analiza błędów:** każdy błąd dostaje typ (akcent, rodzajnik, odmiana, wpływ hiszpańskiego, pisownia, słownictwo, słuch, szyk). Najczęstsze typy można trenować w module AI.
- **Most ES→IT i fałszywi przyjaciele:** osobne karty wykorzystujące hiszpański.
- **Dzienny plan:** ok. 60 minut podzielone na bloki, które można robić w ciągu dnia. Liczy się tylko aktywny czas.
- **Test na start i „Znam to”:** pomijanie materiału znanego dzięki hiszpańskiemu.
- **Gramatyka i zdania:** ćwiczenia z luką (rodzajniki, przyimki, końcówki, essere/avere), tłumaczenie całych zdań z oceną AI.
- **Zeszyt błędów, szacowany poziom CEFR, cele tygodniowe, przypomnienia push** (pg_cron + web push), **naturalny głos** (ElevenLabs z cache w Storage), **ocena wymowy** słowo po słowie.

## Moduły AI (Claude)

Scenki i rozmowa z poprawkami, ocena pisania, dialogi do słuchania, zdania pod słabe punkty, wyjaśnianie błędów, generowanie kolejnych lekcji z planu (`ROADMAP` w `src/content/course.ts`) oraz lekcji na własny temat.

## Architektura

| Warstwa | Technologia |
|---|---|
| Frontend | React + Vite + TypeScript, PWA (offline) |
| Dane | Supabase Postgres: `progress` (dokument postępu), `day_logs` (dziennik dzienny), RLS per użytkownik |
| Logowanie | Supabase Auth (e-mail + hasło) |
| AI | Supabase Edge Function `ai` → API Claude (klucz w sekretach Supabase) |
| Głos | Edge Function `tts` → ElevenLabs (`ELEVENLABS_API_KEY`), nagrania w bucket `tts`; awaryjnie głos systemowy telefonu |
| Przypomnienia | Edge Function `push` + pg_cron co 15 min, klucze VAPID generowane automatycznie |
| Hosting | Vercel (wdrożenie z GitHuba po każdym pushu); stary adres GitHub Pages przekierowuje |

Postęp działa offline (localStorage) i synchronizuje się z chmurą po zalogowaniu.

```
src/content/   materiał kursu (jednostki, plan dalszych tematów)
src/engine/    logika: katalog kart, SRS, sprawdzanie odpowiedzi, tempo, sesje (+ testy)
src/lib/       store i synchronizacja, klient Supabase, AI, mowa
src/views/     ekrany: Dziś, Kurs, AI, Postępy, sesja ćwiczeń
supabase/      migracje SQL i funkcja ai
```

## Konfiguracja (jednorazowo)

1. Supabase → Edge Functions → Secrets: `ANTHROPIC_API_KEY`.
2. GitHub → Settings → Secrets and variables → Actions: `SUPABASE_ACCESS_TOKEN`. Workflow sam tworzy tabele i wdraża funkcję `ai`.
3. GitHub → Settings → Pages → Source: GitHub Actions.
4. Supabase → Authentication → URL Configuration → Site URL: adres aplikacji powyżej.

Opcjonalne sekrety funkcji: `AI_MODEL_QUICK` (domyślnie `claude-haiku-5-5`), `AI_MODEL_DEFAULT` (`claude-sonnet-5-5`), `AI_DAILY_LIMIT` (400).

## Rozwój

```bash
npm install
npm run dev      # http://localhost:5173/Italiano-/
npm test         # testy silnika
npx playwright test   # testy interfejsu (po npm run build)
npm run build
```
