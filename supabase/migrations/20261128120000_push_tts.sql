-- Przypomnienia push i nagrania wymowy. Plik da się uruchamiać wielokrotnie.

-- Konfiguracja serwera (klucze VAPID, sekret harmonogramu). Bez polityk RLS = dostęp tylko z funkcji (service role).
create table if not exists public.app_config (
  key text primary key,
  value text not null
);
alter table public.app_config enable row level security;
insert into public.app_config (key, value) values ('cron_secret', gen_random_uuid()::text) on conflict (key) do nothing;

-- Subskrypcje push użytkownika (jedno urządzenie = jeden wiersz)
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  subscription jsonb not null,
  tz text not null default 'Europe/Warsaw',
  morning_hour int not null default 8 check (morning_hour between 0 and 23),
  evening_hour int not null default 20 check (evening_hour between 0 and 23),
  last_morning date,
  last_evening date,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists "own push subs" on public.push_subs;
create policy "own push subs" on public.push_subs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Publiczny bucket z nagraniami wymowy (pliki tworzy tylko funkcja tts)
insert into storage.buckets (id, name, public) values ('tts', 'tts', true) on conflict (id) do nothing;

-- Harmonogram: co 15 minut funkcja push sprawdza, komu wysłać przypomnienie
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'push-tick',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://xtewtkgmxtonopjjoqgq.supabase.co/functions/v1/push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from public.app_config where key = 'cron_secret')
    ),
    body := '{"action":"tick"}'::jsonb
  );
  $$
);
