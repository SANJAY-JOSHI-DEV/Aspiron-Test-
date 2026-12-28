-- =====================================================================================================================
-- v150: one schedule for a test series, in the app and on the store. Run once, after v149. Running it again is safe.
-- The schedule added in Admin -> Test series (a PDF / photo, or a Google Drive link) is a file of the series, kind
-- 'schedule'. The student app shows it already; now the store shows the same one. A schedule uploaded earlier for the store
-- card only (Store -> Edit) still works and goes first, until it is replaced.
-- Only schedules are shown: they were always open to everyone in the app (file_locked). Syllabus, notes and answer keys are
-- never sent from here. A file that opens later is not shown before its time; a hidden store card shows nothing.
-- =====================================================================================================================
do $$ begin
  if to_regclass('public.cbt_store_files') is null then raise exception 'v150: run supabase_v18_store_schedule.sql first'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'series_files' and column_name = 'url') then
    raise exception 'v150: run supabase_v89_file_access.sql first'; end if;
end $$;

-- the schedule file of the series behind each store card that has no schedule of its own (the newest one that is open)
create or replace function cbt_private.store_series_schedule(p_item uuid default null)
returns table (item uuid, file uuid, title text, mime text, size int, url text)
language sql stable security definer set search_path = 'cbt_private', 'pg_temp' as $$
  select distinct on (i.id) i.id, f.id, f.title, f.mime, f.size, f.url
    from public.cbt_store_items i
    join cbt_private.series_files f on f.series_id::text = i.series_id and f.kind = 'schedule' and f.ready
     and (f.opens_at is null or f.opens_at <= (extract(epoch from now()) * 1000)::bigint)
   where i.active and (p_item is null or i.id = p_item)
     and not exists (select 1 from public.cbt_store_files s where s.item_id = i.id)
   order by i.id, f.created_at desc, f.id;
$$;
revoke all on function cbt_private.store_series_schedule(uuid) from public, anon, authenticated;

create or replace function public.cbt_store_schedules()
returns jsonb language sql stable security definer set search_path = 'public', 'pg_temp' as $$
  select jsonb_build_object('ok', true, 'v150', true, 'items', coalesce((select jsonb_agg(x.j) from (
      select jsonb_build_object('id', f.item_id, 'name', f.name, 'mime', f.mime, 'size', f.size) as j
        from public.cbt_store_files f join public.cbt_store_items i on i.id = f.item_id and i.active
      union all
      select jsonb_build_object('id', s.item, 'name', s.title, 'mime', s.mime, 'size', s.size, 'src', 'series')
             || case when coalesce(s.url, '') <> '' then jsonb_build_object('link', s.url) else '{}'::jsonb end
        from cbt_private.store_series_schedule() s) x), '[]'::jsonb));
$$;
revoke all on function public.cbt_store_schedules() from public, authenticated;
grant execute on function public.cbt_store_schedules() to anon;

create or replace function public.cbt_store_schedule(p_item uuid)
returns jsonb language sql stable security definer set search_path = 'public', 'pg_temp' as $$
  select coalesce(
    (select jsonb_build_object('ok', true, 'name', f.name, 'mime', f.mime, 'data', f.data)
       from public.cbt_store_files f join public.cbt_store_items i on i.id = f.item_id and i.active where f.item_id = p_item),
    (select jsonb_build_object('ok', true, 'name', s.title, 'mime', s.mime,
              'data', 'data:' || s.mime || ';base64,' || (select string_agg(p.data, '' order by p.n) from cbt_private.file_parts p where p.file_id = s.file))
       from cbt_private.store_series_schedule(p_item) s where coalesce(s.url, '') = ''),
    jsonb_build_object('ok', false, 'error', 'none'));
$$;
revoke all on function public.cbt_store_schedule(uuid) from public, authenticated;
grant execute on function public.cbt_store_schedule(uuid) to anon;

notify pgrst, 'reload schema';
select 'v150 installed: the schedule of a test series is on the store too' as status;
