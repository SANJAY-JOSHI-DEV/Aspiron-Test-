-- =====================================================================
--  v116: less bandwidth (egress) and far fewer Edge Function calls
--  1. Pictures stop travelling with every list. The store items, the banners and the store poster are kept in the database as
--     long "data:image/…" text (up to about 260 KB each). cbt_store / cbt_banners / cbt_store_look sent all of them on every
--     visit of the website, the store page and the student app's Home, with no cache: about 2-3 MB per visit.
--     New light versions send the same lists with a short version code instead of the picture:
--       cbt_store_lite, cbt_banners_lite, cbt_store_look_lite   (made FROM the old functions, so any field added there later
--                                                             is here too; a picture that is already an https:// link stays)
--     and cbt_media(kind, id) sends ONE picture: the phone asks for it once per version and keeps it (media.js).
--     The old cbt_store / cbt_banners / cbt_store_look stay as they are, so an older copy of the app keeps working.
--  2. The every-minute timer (cbt-test-alerts) called the Edge Function send-push 4 times a minute even when nothing was due:
--     5,760 calls a day. Now the database first counts the alerts that are really due ("test is LIVE", "result is out") and calls
--     send-push only then, with 1 worker per 100 due alerts (at most 4). The x-cron-key header (v82) is sent as before.
--     The clean-up that send-push did every minute (old alerts) now runs here once an hour.
--  Running supabase_v36_notice_audience.sql or supabase_v82_cron_key.sql again AFTER this file puts back the old 4-calls-a-minute
--  job: then run this file again (supabase_check_installed.sql says so).
--  Run ONCE in Supabase -> SQL Editor after v115. Safe to run again. Nothing is deleted; no table changes.
-- =====================================================================

-- ---------- 1. light lists: the picture becomes a version code (img_v / poster_v) ----------
create or replace function cbt_private.media_v(p text) returns text language sql immutable
set search_path = pg_temp as $$
  select case when coalesce(p, '') like 'data:image/%' then left(md5(p), 12) end
$$;
create or replace function cbt_private.media_link(p text) returns text language sql immutable
set search_path = pg_temp as $$
  select case when coalesce(p, '') like 'https://%' then p else '' end
$$;
revoke all on function cbt_private.media_v(text), cbt_private.media_link(text) from public, anon, authenticated;

create or replace function public.cbt_store_lite() returns jsonb language sql stable security definer
set search_path = cbt_private, public, pg_temp as $$
  select s || jsonb_build_object('lite', true, 'items', coalesce((
           select jsonb_agg((e - 'image') || jsonb_build_object('image', cbt_private.media_link(e->>'image'),
                                                                'img_v', cbt_private.media_v(e->>'image')) order by n)
             from jsonb_array_elements(s->'items') with ordinality as x(e, n)), '[]'::jsonb))
    from (select public.cbt_store() s) y
$$;

create or replace function public.cbt_banners_lite() returns jsonb language sql stable security definer
set search_path = cbt_private, public, pg_temp as $$
  select s || jsonb_build_object('lite', true, 'items', coalesce((
           select jsonb_agg((e - 'img') || jsonb_build_object('img', cbt_private.media_link(e->>'img'),
                                                              'img_v', cbt_private.media_v(e->>'img')) order by n)
             from jsonb_array_elements(s->'items') with ordinality as x(e, n)), '[]'::jsonb))
    from (select public.cbt_banners() s) y
$$;

create or replace function public.cbt_store_look_lite() returns jsonb language sql stable security definer
set search_path = cbt_private, public, pg_temp as $$
  select case when s ? 'poster'
              then (s - 'poster') || jsonb_build_object('lite', true, 'poster', cbt_private.media_link(s->>'poster'),
                                                        'poster_v', cbt_private.media_v(s->>'poster'))
              else s end
    from (select public.cbt_store_look() s) y
$$;

-- ---------- one picture, only what the lists above already show to everyone ----------
create or replace function public.cbt_media(p_kind text, p_id text default '') returns jsonb language plpgsql stable security definer
set search_path = cbt_private, public, pg_temp as $$
declare v text;
begin
  if p_kind in ('store', 'banner') and coalesce(p_id, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'error', 'id');
  end if;
  if p_kind = 'store' then
    select image into v from public.cbt_store_items where id = p_id::uuid and active;
  elsif p_kind = 'banner' then
    select image into v from public.cbt_banners where id = p_id::uuid and active;
  elsif p_kind = 'poster' then
    select poster into v from cbt_private.store_look where id = 1;
  else
    return jsonb_build_object('ok', false, 'error', 'kind');
  end if;
  if coalesce(v, '') not like 'data:image/%' then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'v', cbt_private.media_v(v), 'data', v);
end $$;

revoke all on function public.cbt_store_lite(), public.cbt_banners_lite(), public.cbt_store_look_lite(), public.cbt_media(text, text)
  from public, authenticated;
grant execute on function public.cbt_store_lite(), public.cbt_banners_lite(), public.cbt_store_look_lite(), public.cbt_media(text, text)
  to anon;

-- ---------- 2. the minute timer: call send-push only when something is due ----------
create or replace function cbt_private.alerts_tick() returns int language plpgsql security definer
set search_path = cbt_private, public, pg_temp as $$
declare n_live int; n_res int; w int; i int;
begin
  -- the same conditions as cbt_alerts_claim (v36) and cbt_result_alerts_claim (v79)
  select count(*) into n_live from public.cbt_test_alerts b
   where b.sent_at is null and b.opens_at <= now() and b.opens_at >= now() - interval '6 hours';
  select count(*) into n_res from public.cbt_result_alerts b join cbt_private.tests t on t.id::text = b.test_id
   where b.sent_at is null and not t.practice
     and coalesce(t.result_at, t.closes_at) <= cbt_private.now_ms()
     and coalesce(t.result_at, t.closes_at) >= cbt_private.now_ms() - 21600000;
  -- clean-up that send-push did every minute: now once an hour
  if extract(minute from now()) = 7 then
    delete from public.cbt_test_alerts where opens_at < now() - interval '7 days';
    delete from public.cbt_result_alerts
     where (sent_at is not null and sent_at < now() - interval '7 days') or (sent_at is null and created_at < now() - interval '14 days');
  end if;
  if n_live + n_res = 0 then return 0; end if;
  -- send-push takes up to 100 alerts per worker per minute
  w := least(4, greatest(1, ceil(greatest(n_live, n_res) / 100.0)::int));
  for i in 1 .. w loop
    perform net.http_post(
      url     := 'https://klvvhbqkhbdzysgpykpr.supabase.co/functions/v1/Send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_pt-b8kuOOsxyyAz277qsNA_q6e8D2G3',
                                    'x-cron-key', coalesce((select value from cbt_private.settings where key = 'cron_key'), '')),
      body    := jsonb_build_object('mode', 'due', 'w', i));
  end loop;
  return w;
end $$;
revoke all on function cbt_private.alerts_tick() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'cbt-test-alerts') then perform cron.unschedule('cbt-test-alerts'); end if;
end $$;
select cron.schedule('cbt-test-alerts', '* * * * *', $job$ select cbt_private.alerts_tick(); $job$);

notify pgrst, 'reload schema';
