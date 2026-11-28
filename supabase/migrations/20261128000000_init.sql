-- Postęp nauki: jeden dokument na użytkownika (karty, ustawienia, lekcje AI)
create table if not exists public.progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Dziennik dzienny: minuty, odpowiedzi, błędy wg typu
create table if not exists public.day_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Licznik wywołań AI (prosty limit dzienny w funkcji ai)
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  calls int not null default 0,
  primary key (user_id, day)
);

alter table public.progress enable row level security;
alter table public.day_logs enable row level security;
alter table public.ai_usage enable row level security;

drop policy if exists "own progress" on public.progress;
create policy "own progress" on public.progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own day logs" on public.day_logs;
create policy "own day logs" on public.day_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "read own ai usage" on public.ai_usage;
create policy "read own ai usage" on public.ai_usage
  for select using (auth.uid() = user_id);

-- Inkrementacja licznika AI wywoływana z funkcji (security definer, bo klient nie może pisać do ai_usage)
create or replace function public.bump_ai_usage()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  insert into public.ai_usage (user_id, day, calls)
  values (auth.uid(), current_date, 1)
  on conflict (user_id, day) do update set calls = public.ai_usage.calls + 1
  returning calls into n;
  return n;
end;
$$;

revoke all on function public.bump_ai_usage() from public;
grant execute on function public.bump_ai_usage() to authenticated;
