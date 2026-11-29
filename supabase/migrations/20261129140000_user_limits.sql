-- Limity zużycia na użytkownika, szacowane z deklarowanego czasu nauki (formularz startowy).
-- Plik da się uruchamiać wielokrotnie.
alter table public.ai_usage add column if not exists tokens int not null default 0;
alter table public.ai_usage add column if not exists tts_chars int not null default 0;

-- Parametry limitów (można zmieniać w tabeli app_config bez wdrażania):
-- limit dzienny = baza + minuty_dziennie × stawka
insert into public.app_config (key, value) values
  ('limit_ai_tokens_base', '40000'),
  ('limit_ai_tokens_per_min', '2500'),
  ('limit_tts_chars_base', '300'),
  ('limit_tts_chars_per_min', '25')
on conflict (key) do nothing;

-- Dzisiejsze limity i zużycie zalogowanego użytkownika (administrator bez limitów: null)
create or replace function public.user_limits()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  mins int;
  cfg jsonb;
  used record;
  admin boolean := public.is_admin();
begin
  if auth.uid() is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  select coalesce(least(greatest((data->'profile'->>'minutes')::int, 10), 120), 20) into mins
    from public.progress where user_id = auth.uid();
  mins := coalesce(mins, 20);
  select jsonb_object_agg(key, value) into cfg from public.app_config where key like 'limit_%';
  select coalesce(sum(tokens), 0) as tokens, coalesce(sum(tts_chars), 0) as chars into used
    from public.ai_usage where user_id = auth.uid() and day = current_date;
  return jsonb_build_object(
    'minutes', mins,
    'ai_tokens', case when admin then null else (cfg->>'limit_ai_tokens_base')::int + mins * (cfg->>'limit_ai_tokens_per_min')::int end,
    'tts_chars', case when admin then null else (cfg->>'limit_tts_chars_base')::int + mins * (cfg->>'limit_tts_chars_per_min')::int end,
    'used_tokens', used.tokens,
    'used_chars', used.chars
  );
end;
$$;
revoke all on function public.user_limits() from public;
grant execute on function public.user_limits() to authenticated;

-- Doliczenie zużycia po wywołaniu (wołane z funkcji ai i tts w imieniu użytkownika)
create or replace function public.bump_usage(p_tokens int default 0, p_chars int default 0)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.ai_usage (user_id, day, calls, tokens, tts_chars)
  values (auth.uid(), current_date, 0, greatest(p_tokens, 0), greatest(p_chars, 0))
  on conflict (user_id, day) do update
    set tokens = public.ai_usage.tokens + greatest(p_tokens, 0),
        tts_chars = public.ai_usage.tts_chars + greatest(p_chars, 0);
$$;
revoke all on function public.bump_usage(int, int) from public;
grant execute on function public.bump_usage(int, int) to authenticated;
