-- Rejestr zgód na politykę prywatności. Plik da się uruchamiać wielokrotnie.
create table if not exists public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version text not null,
  age_confirmed boolean not null default false,
  accepted_at timestamptz not null default now()
);
alter table public.consents enable row level security;
drop policy if exists "insert own consent" on public.consents;
create policy "insert own consent" on public.consents for insert with check (auth.uid() = user_id);
drop policy if exists "read own consent" on public.consents;
create policy "read own consent" on public.consents for select using (auth.uid() = user_id);
grant select, insert on public.consents to authenticated;

-- anonimowe statystyki odwiedzin: najwyżej 13 miesięcy (zgodnie z polityką prywatności)
create or replace function public.log_visit(p_visitor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.app_visits (day, visitor, logged) values (current_date, p_visitor, auth.uid() is not null)
  on conflict (day, visitor) do update
    set opens = least(app_visits.opens + 1, 500), logged = app_visits.logged or excluded.logged;
  -- sprzątanie raz na jakiś czas, bez osobnego zadania
  if random() < 0.02 then
    delete from public.app_visits where day < current_date - 400;
  end if;
end;
$$;
revoke all on function public.log_visit(uuid) from public;
grant execute on function public.log_visit(uuid) to anon, authenticated;
