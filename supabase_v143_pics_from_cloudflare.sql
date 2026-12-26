-- =====================================================================
--  v143: less bandwidth (egress), part 6 - test pictures, covers, notice pictures, schedules and demo files from Cloudflare
--  Before: every test start and every result review sent all question pictures again (up to 2 MB for one test).
--  Now the app asks cbt_lite(function, arguments). It runs the SAME function as before (same sign-in, locks and rules) and
--  only swaps each picture / PDF in the answer for a short code, "pic:<md5 of the picture>". The phone gets the picture once
--  from the Cloudflare picture Worker (cloudflare/media-worker.js, address /p/<code>) and keeps it.
--  Safety: a code is the md5 of the picture itself, so it cannot be guessed; a student gets a code only in an answer that
--  held that picture before too (answer pictures only after the question is locked / the result is out).
--  The tests and the old functions are not changed: an older copy of the app keeps working, and the app itself
--  goes back to the old functions if this file is not installed or a picture cannot be loaded.
--  The copies are in their own schema cbt_pics, which the daily backup does not take (they are made again by themselves).
--  Run ONCE in Supabase -> SQL Editor after v142. Safe to run again. Nothing is deleted. v35 is not needed after it.
-- =====================================================================

create schema if not exists cbt_pics;
revoke all on schema cbt_pics from public, anon, authenticated;
create table if not exists cbt_pics.pics (
  h    text primary key,
  data text not null,
  at   timestamptz not null default now()
);
alter table cbt_pics.pics enable row level security;
revoke all on cbt_pics.pics from public, anon, authenticated;
create index if not exists pics_at on cbt_pics.pics (at);

-- every picture / PDF of an answer that is longer than 1500 characters becomes "pic:<md5>"
create or replace function cbt_private.pics_out(p jsonb) returns jsonb language plpgsql volatile
set search_path = cbt_private, pg_temp as $$
declare t text := p::text; d text; k text;
begin
  if t is null or position('"data:' in t) = 0 then return p; end if;
  for d in select distinct m[1] from regexp_matches(t, '"(data:(?:image/(?:png|jpeg|jpg|webp|gif)|application/pdf);base64,[A-Za-z0-9+/=]+)"', 'g') m
            where length(m[1]) > 1500 loop
    k := md5(d);
    insert into cbt_pics.pics (h, data) values (k, d) on conflict (h) do nothing;
    t := replace(t, '"' || d || '"', '"pic:' || k || '"');
  end loop;
  -- old copies go after 40 days; one that is still used is made again by the next answer that holds it
  if random() < 0.01 then delete from cbt_pics.pics where at < now() - interval '40 days'; end if;
  return t::jsonb;
end $$;
revoke all on function cbt_private.pics_out(jsonb) from public, anon, authenticated;

-- only these functions, each called exactly as the app calls it; anything else is refused
create or replace function public.cbt_lite(p_fn text, p_args jsonb default '{}'::jsonb) returns jsonb language plpgsql volatile security definer
set search_path = cbt_private, public, pg_temp as $$
declare a jsonb := coalesce(p_args, '{}'::jsonb); m text := a->>'p_mobile'; c text := a->>'p_code'; v text := a->>'p_device'; r jsonb;
begin
  case p_fn
    when 'cbt_start'          then r := public.cbt_start(m, c, v, (a->>'p_test')::uuid);
    when 'cbt_review'         then r := public.cbt_review(m, c, v, (a->>'p_result')::uuid);
    when 'cbt_store_schedule' then r := public.cbt_store_schedule((a->>'p_item')::uuid);
    when 'cbt_store_demo'     then r := public.cbt_store_demo((a->>'p_item')::uuid, (a->>'p_slot')::int);
    when 'cbt_mistakes'       then r := public.cbt_mistakes(m, c, v, (a->>'p_offset')::int, (a->>'p_limit')::int, a->>'p_kind', a->>'p_sec');
    when 'cbt_bookmarks'      then r := public.cbt_bookmarks(m, c, v);
    when 'cbt_gen_result'     then r := public.cbt_gen_result(m, c, v, (a->>'p_id')::uuid);
    when 'cbt_cover'          then r := public.cbt_cover(m, c, v, (a->>'p_series')::uuid);
    when 'cbt_notice_img'     then r := public.cbt_notice_img(m, c, v, (a->>'p_id')::uuid);
    else return jsonb_build_object('ok', false, 'error', 'fn');
  end case;
  return cbt_private.pics_out(r);
end $$;

-- one picture by its code (asked by the Cloudflare Worker, or by the phone if Cloudflare does not answer)
create or replace function public.cbt_pic(p_h text) returns jsonb language sql stable security definer
set search_path = cbt_private, public, pg_temp as $$
  select coalesce((select jsonb_build_object('ok', true, 'data', data) from cbt_pics.pics where h = p_h and p_h ~ '^[0-9a-f]{32}$'),
                  jsonb_build_object('ok', false, 'error', 'not_found'))
$$;

revoke all on function public.cbt_lite(text, jsonb), public.cbt_pic(text) from public, authenticated;
grant execute on function public.cbt_lite(text, jsonb), public.cbt_pic(text) to anon;

notify pgrst, 'reload schema';
