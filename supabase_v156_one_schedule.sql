-- =====================================================================================================================
-- v156: a test series has ONE schedule. Run once, after v155 (v35 is not needed). Running it again is safe.
-- Until now a schedule could be saved in two places: on the store card (cbt_store_files: only the store showed it) or in the
-- series (series_files, kind 'schedule': the app and the store show it). A schedule put on the store card was never in the app.
--   1. A schedule saved on the card of a series is moved into the series at once, from whichever page it is uploaded.
--   2. The schedules on the cards today are moved now. When a series has its own already, the newer one stays.
--   3. Nothing is lost: a schedule that gives way and is not the same file is kept in cbt_private.old_schedules.
-- Cards without a series and books are not touched. Orders, students, tests and results are not touched.
-- =====================================================================================================================
do $$ begin
  if to_regprocedure('cbt_private.store_series_schedule(uuid)') is null then raise exception 'v156: run supabase_v150_series_schedule.sql first'; end if;
end $$;

create table if not exists cbt_private.old_schedules (
  id bigint generated always as identity primary key, series_id uuid, title text, mime text, size int, url text not null default '',
  data text not null default '', made_at timestamptz, kept_at timestamptz not null default now());
alter table cbt_private.old_schedules enable row level security;
revoke all on table cbt_private.old_schedules from public, anon, authenticated;

-- the schedule of one store card goes into its series; true = moved
create or replace function cbt_private.sched_to_series(p_item uuid)
returns boolean language plpgsql security definer set search_path = 'cbt_private', 'pg_temp' as $$
declare f record; o record; v_sid uuid; v_b64 text; v_new uuid; v_n int; v_open bigint := (extract(epoch from now()) * 1000)::bigint; v_app text; v_keep boolean := false;
begin
  select c.*, i.series_id as sid into f from public.cbt_store_files c join public.cbt_store_items i on i.id = c.item_id where c.item_id = p_item;
  if not found then return false; end if;
  select s.id into v_sid from series s where s.id::text = f.sid for update;
  if v_sid is null then return false; end if;
  v_b64 := split_part(f.data, ',', 2);
  if v_b64 = '' then return false; end if;
  -- the schedule students see now; two or more: the new one is added next to them
  select count(*) into v_n from series_files x where x.series_id = v_sid and x.kind = 'schedule' and x.ready and (x.opens_at is null or x.opens_at <= v_open);
  if v_n = 1 then
    select x.* into o from series_files x where x.series_id = v_sid and x.kind = 'schedule' and x.ready and (x.opens_at is null or x.opens_at <= v_open);
    select coalesce(string_agg(p.data, '' order by p.n), '') into v_app from file_parts p where p.file_id = o.id;
    if v_app = v_b64 then v_keep := true;                          -- the same file twice
    elsif o.created_at > f.updated_at then v_keep := true;         -- the one in the series is newer: the card's copy is put aside
      insert into old_schedules (series_id, title, mime, size, data, made_at) values (v_sid, f.name, f.mime, f.size, v_b64, f.updated_at);
    else
      insert into old_schedules (series_id, title, mime, size, url, data, made_at) values (v_sid, o.title, o.mime, o.size, coalesce(o.url, ''), v_app, o.created_at);
      delete from series_files where id = o.id;
    end if;
  end if;
  if not v_keep then
    insert into series_files (series_id, title, kind, file_name, mime, size, parts, ready, created_at)
    values (v_sid, left(coalesce(nullif(btrim(f.name), ''), 'Schedule'), 80), 'schedule', left(coalesce(nullif(btrim(f.name), ''), 'Schedule'), 80), f.mime, f.size,
            ceil(length(v_b64) / 300000.0)::int, true, f.updated_at) returning id into v_new;
    insert into file_parts (file_id, n, data)
    select v_new, g, substr(v_b64, g * 300000 + 1, 300000) from generate_series(0, ceil(length(v_b64) / 300000.0)::int - 1) g;
  end if;
  delete from public.cbt_store_files where item_id = p_item;
  return true;
end $$;
revoke all on function cbt_private.sched_to_series(uuid) from public, anon, authenticated;

create or replace function cbt_private.sched_moves()
returns trigger language plpgsql security definer set search_path = 'cbt_private', 'pg_temp' as $$
begin
  if tg_table_name = 'cbt_store_files' then perform sched_to_series(new.item_id); else perform sched_to_series(new.id); end if;
  return null;
end $$;
revoke all on function cbt_private.sched_moves() from public, anon, authenticated;

drop trigger if exists cbt_store_files_one_schedule on public.cbt_store_files;
create trigger cbt_store_files_one_schedule after insert or update on public.cbt_store_files for each row execute function cbt_private.sched_moves();
-- a card with its own schedule that is linked to a series later
drop trigger if exists cbt_store_items_one_schedule on public.cbt_store_items;
create trigger cbt_store_items_one_schedule after update of series_id on public.cbt_store_items for each row
  when (new.series_id is distinct from old.series_id) execute function cbt_private.sched_moves();

-- the ones there today, oldest first
do $$ declare r record; begin
  for r in select item_id from public.cbt_store_files order by updated_at loop perform cbt_private.sched_to_series(r.item_id); end loop;
end $$;

notify pgrst, 'reload schema';
select 'v156 installed: one schedule for a series, app and store' as status,
  (select string_agg(s.title || ': ' || f.title, ' | ' order by s.sort_order) from cbt_private.series_files f join cbt_private.series s on s.id = f.series_id where f.kind = 'schedule') as schedules;
