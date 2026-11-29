-- Odwiedziny aplikacji (do panelu administratora). Plik da się uruchamiać wielokrotnie.
-- Odwiedzający = losowy identyfikator urządzenia z przeglądarki, bez danych osobowych.
create table if not exists public.app_visits (
  day date not null default current_date,
  visitor uuid not null,
  logged boolean not null default false,
  opens int not null default 1,
  primary key (day, visitor)
);
-- bez polityk RLS: zapis tylko przez log_visit, odczyt tylko przez admin_visits
alter table public.app_visits enable row level security;

create or replace function public.log_visit(p_visitor uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.app_visits (day, visitor, logged) values (current_date, p_visitor, auth.uid() is not null)
  on conflict (day, visitor) do update
    set opens = least(app_visits.opens + 1, 500), logged = app_visits.logged or excluded.logged;
$$;
revoke all on function public.log_visit(uuid) from public;
grant execute on function public.log_visit(uuid) to anon, authenticated;

create or replace function public.admin_visits()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', (select count(*) from app_visits where day = current_date),
    'visitors7', (select count(distinct visitor) from app_visits where day >= current_date - 6),
    'visitors30', (select count(distinct visitor) from app_visits where day >= current_date - 29),
    'opens7', (select coalesce(sum(opens), 0) from app_visits where day >= current_date - 6),
    'guests7', (select count(distinct visitor) from app_visits where day >= current_date - 6 and not logged),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', g.day,
        'visitors', (select count(*) from app_visits v where v.day = g.day),
        'opens', (select coalesce(sum(opens), 0) from app_visits v where v.day = g.day)
      ) order by g.day)
      from (select (current_date - n)::date as day from generate_series(0, 13) n) g
    )
  );
end;
$$;
revoke all on function public.admin_visits() from public;
grant execute on function public.admin_visits() to authenticated;
