-- Panel administratora. Plik da się uruchamiać wielokrotnie.
-- Administratorów rozpoznajemy po skrócie SHA-256 adresu e-mail (repo jest publiczne, więc nie zapisujemy adresu wprost).
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.app_admins (
  email_hash text primary key
);
-- bez polityk RLS: tabela niedostępna z aplikacji, czytają ją tylko funkcje poniżej
alter table public.app_admins enable row level security;
insert into public.app_admins (email_hash) values ('abeddd55e4f0d84bb8f0004e4b58eb006ed616f8171cd5fe09c393a3428577ba') on conflict do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_admins
    where email_hash = encode(extensions.digest(lower(coalesce(auth.email(), '')), 'sha256'), 'hex')
  );
$$;

-- Statystyki aplikacji: tylko dla administratora (inaczej błąd 42501)
create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with u as (
    select id, email, created_at, last_sign_in_at, raw_app_meta_data->>'provider' as provider from auth.users
  ),
  d as (
    select user_id, day,
      (coalesce((data->'sec'->>'rev')::numeric, 0) + coalesce((data->'sec'->>'new')::numeric, 0)
       + coalesce((data->'sec'->>'ai')::numeric, 0) + coalesce((data->'sec'->>'quick')::numeric, 0)) / 60.0 as minutes,
      coalesce((data->>'answers')::int, 0) as answers,
      coalesce((data->>'correct')::int, 0) as correct
    from public.day_logs
  ),
  p as (
    select user_id,
      (select count(*) from jsonb_each(coalesce(data->'cards', '{}'::jsonb))) as introduced,
      (select count(*) from jsonb_each(coalesce(data->'cards', '{}'::jsonb)) c
        where (c.value->>'stage')::int >= 3 and (c.value->>'s')::numeric >= 3) as known,
      (data->'tests'->-1->>'score')::numeric as last_test,
      updated_at
    from public.progress
  )
  select jsonb_build_object(
    'generated_at', now(),
    'totals', jsonb_build_object(
      'accounts', (select count(*) from u),
      'signups7', (select count(*) from u where created_at > now() - interval '7 days'),
      'active7', (select count(distinct user_id) from d where day >= current_date - 6 and minutes > 0),
      'active30', (select count(distinct user_id) from d where day >= current_date - 29 and minutes > 0),
      'minutes7', (select round(coalesce(sum(minutes), 0)) from d where day >= current_date - 6),
      'answers7', (select coalesce(sum(answers), 0) from d where day >= current_date - 6),
      'accuracy7', (select case when sum(answers) > 0 then round(sum(correct)::numeric / sum(answers), 3) end from d where day >= current_date - 6),
      'ai7', (select coalesce(sum(calls), 0) from public.ai_usage where day >= current_date - 6),
      'push', (select count(distinct user_id) from public.push_subs)
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', g.day,
        'active', (select count(distinct user_id) from d where d.day = g.day and minutes > 0),
        'minutes', (select round(coalesce(sum(minutes), 0)) from d where d.day = g.day),
        'signups', (select count(*) from u where created_at::date = g.day)
      ) order by g.day)
      from (select (current_date - n)::date as day from generate_series(0, 13) n) g
    ),
    'users', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.last_active desc nulls last, x.created_at desc), '[]'::jsonb)
      from (
        select u.email, u.provider, u.created_at, u.last_sign_in_at,
          coalesce(p.introduced, 0) as introduced,
          coalesce(p.known, 0) as known,
          p.last_test,
          (select max(day) from d where d.user_id = u.id and minutes > 0) as last_active,
          (select round(coalesce(sum(minutes), 0)) from d where d.user_id = u.id and day >= current_date - 6) as minutes7,
          (select round(coalesce(sum(minutes), 0)) from d where d.user_id = u.id) as minutes_total,
          (select count(*) from d where d.user_id = u.id and day >= current_date - 6 and minutes >= 15) as days7,
          (select coalesce(sum(calls), 0) from public.ai_usage a where a.user_id = u.id and a.day >= current_date - 6) as ai7,
          exists (select 1 from public.push_subs s where s.user_id = u.id) as push
        from u left join p on p.user_id = u.id
      ) x
    )
  ) into result;

  return result;
end;
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_stats() to authenticated;
