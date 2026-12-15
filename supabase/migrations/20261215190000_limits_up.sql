-- Wyższy dzienny limit AI: rozmowa głosowa zużywa dużo tokenów (każda tura to odpowiedź AI + poprawka).
-- Zmienia tylko wartości domyślne z 2026-11-29 (ręcznie ustawione zostają). Plik da się uruchamiać wielokrotnie.
update public.app_config set value = '60000' where key = 'limit_ai_tokens_base' and value = '40000';
update public.app_config set value = '4000' where key = 'limit_ai_tokens_per_min' and value = '2500';
