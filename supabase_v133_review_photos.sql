-- =====================================================================
--  v133: less bandwidth (egress), part 2 - review photos stop travelling with every list
--  cbt_store_reviews sends up to 30 reviews per test series, each with the student's profile photo as base64 text (up to 30 KB
--  each), on every visit of the store, the landing page and the student app's Home. New:
--    cbt_store_reviews_lite()   the same list (same fields, same order), but a review's photo is a version code (photo_v) and the
--                               review's own id (id) instead of the picture text. A review has no mobile number or student id here.
--    cbt_media('review', id)    one review photo (only a review that is shown), fetched once per version by media.js and kept.
--  cbt_store_reviews() is not changed (an older copy of the app keeps working). Built from the v23 function; cbt_media from v116.
--  Run ONCE in Supabase -> SQL Editor after v132 (needs v116). Safe to run again. No table changes, nothing is deleted.
--  If you ever run supabase_v116_light_store_and_timer.sql again afterwards, run this file again (it puts back cbt_media without 'review').
-- =====================================================================
do $$ begin
  if to_regprocedure('public.cbt_media(text,text)') is null then
    raise exception 'Run supabase_v116_light_store_and_timer.sql first, then this file';
  end if;
end $$;

create or replace function public.cbt_store_reviews_lite()
returns jsonb language sql security definer set search_path = cbt_private, public, pg_temp stable as $$
  select jsonb_build_object('ok', true, 'lite', true, 'items', coalesce(jsonb_agg(x.o), '[]'::jsonb)) from (
    select jsonb_build_object('id', i.id,
      'count', (select count(*) from public.cbt_reviews r where r.series_id = i.series_id and r.status = 'shown'),
      'avg',   (select round(avg(rating)::numeric, 1) from public.cbt_reviews r where r.series_id = i.series_id and r.status = 'shown'),
      'stars', (select jsonb_build_array(count(*) filter (where rating = 5), count(*) filter (where rating = 4), count(*) filter (where rating = 3),
                                         count(*) filter (where rating = 2), count(*) filter (where rating = 1))
                from public.cbt_reviews r where r.series_id = i.series_id and r.status = 'shown'),
      'list',  coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'photo', cbt_private.media_link(r.photo),
                           'photo_v', cbt_private.media_v(r.photo), 'rating', r.rating, 'body', r.body, 'reply', r.reply,
                           'pinned', r.pinned, 'at', (extract(epoch from r.created_at) * 1000)::bigint) order by r.pinned desc, r.created_at desc)
                         from (select * from public.cbt_reviews r where r.series_id = i.series_id and r.status = 'shown'
                               order by pinned desc, created_at desc limit 30) r), '[]'::jsonb)) as o
    from public.cbt_store_items i where i.active and i.series_id <> ''
  ) x;
$$;

-- cbt_media: as in v116, plus kind 'review' (the photo of a review that is shown)
create or replace function public.cbt_media(p_kind text, p_id text default '') returns jsonb language plpgsql stable security definer
set search_path = cbt_private, public, pg_temp as $$
declare v text;
begin
  if p_kind in ('store', 'banner', 'review') and coalesce(p_id, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'error', 'id');
  end if;
  if p_kind = 'store' then
    select image into v from public.cbt_store_items where id = p_id::uuid and active;
  elsif p_kind = 'banner' then
    select image into v from public.cbt_banners where id = p_id::uuid and active;
  elsif p_kind = 'review' then
    select photo into v from public.cbt_reviews where id = p_id::uuid and status = 'shown';
  elsif p_kind = 'poster' then
    select poster into v from cbt_private.store_look where id = 1;
  else
    return jsonb_build_object('ok', false, 'error', 'kind');
  end if;
  if coalesce(v, '') not like 'data:image/%' then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'v', cbt_private.media_v(v), 'data', v);
end $$;

revoke all on function public.cbt_store_reviews_lite(), public.cbt_media(text, text) from public, authenticated;
grant execute on function public.cbt_store_reviews_lite(), public.cbt_media(text, text) to anon;

notify pgrst, 'reload schema';
select 'v133 installed: review photos are fetched once per version' as status;
