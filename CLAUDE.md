# Wskazówki dla Claude

- Użytkownik: Antoni, Polak, hiszpański B1+/B2. Interfejs i wyjaśnienia po polsku, treść ćwiczeń po włosku.
- Materiał autorski: `src/content/course.ts` (format w `src/content/types.ts`). Dbaj o poprawność włoskiej ortografii i akcentów; zdania przykładowe muszą zawierać dokładnie słowo z karty (luka w zdaniu korzysta z `clozeTarget`).
- Logika nauki jest czysta i testowana w `src/engine/` — po zmianach uruchom `npm test` i `npx tsc -b`. Testy interfejsu: `npm run build && npx playwright test` (lokalnie z `CHROME_PATH=/usr/bin/google-chrome`).
- Dane użytkownika: tabele `progress` i `day_logs` z RLS. Nowe migracje dodawaj jako nowe pliki w `supabase/migrations/`, pisane tak, by dało się je uruchomić wielokrotnie (workflow aplikuje wszystkie przy każdym wdrożeniu).
- Klucz API Claude nigdy nie trafia do frontendu — tylko przez funkcję `supabase/functions/ai`.
- Push na `main` wdraża aplikację (Vercel, adres https://parliamo-three.vercel.app/) i backend (Supabase przez GitHub Actions). GitHub Pages serwuje tylko przekierowanie z `redirect/`.
