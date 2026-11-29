-- Przypomnienia w losowych porach (4 dziennie): plan dnia zapisany przy subskrypcji. Plik da się uruchamiać wielokrotnie.
alter table public.push_subs add column if not exists slots jsonb;
