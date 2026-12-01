-- =====================================================================
--  v109: edit a Drive resource in a test folder, and open its link (Preview)
--
--  Admin → Test studio → a folder's resources. Before this, a Drive entry could only be deleted and added again.
--  • cbt_admin_files 'edit' {id, title?, url?, plabel?}: changes the name, the Drive link or the button text of one file.
--    The link must be a drive.google.com / docs.google.com link (same check as 'link'). Uploaded files keep their file.
--  • cbt_admin_files 'url' {id}: the Drive link of one file, so the admin can preview it. Needs content:manage
--    (v35 maps every action except 'get' to content:manage); students still never get the link from the catalog.
--  • 'get' also says v109 = true.
--  Same function as v107 otherwise.
--
--  Run ONCE in Supabase → SQL Editor after supabase_v107_folder_cards.sql, then run supabase_v35_admin_team.sql again.
--  Safe to run again. Costs nothing. Changes no table and no data.
-- =====================================================================

create or replace function public.cbt_admin_files(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare e text; d jsonb := coalesce(p_data, '{}'::jsonb); v_t text; it jsonb; n int := 0; v_sid uuid; v_o jsonb; v_url text; v_fid uuid;
begin
  e := admin_ok(p_pw);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'v85', true, 'v89', true, 'v107', true, 'v109', true,
      'files', coalesce((select jsonb_object_agg(id::text, opens_at) from series_files
             where series_id::text = coalesce(d->>'series_id', '') and opens_at is not null), '{}'::jsonb),
      'layout', coalesce((select jsonb_object_agg(id::text, jsonb_build_object('folder', folder, 'sort', sort_order, 'free', free, 'link', url <> '', 'grp', grp, 'plabel', plabel)) from series_files
             where series_id::text = coalesce(d->>'series_id', '')), '{}'::jsonb),
      'order', coalesce((select res_order from series_meta where series_id::text = coalesce(d->>'series_id', '')), '[]'::jsonb));
  elsif p_action = 'set' then
    update series_files set opens_at = case when coalesce(d->>'at', '') ~ '^[0-9]{10,14}$' then (d->>'at')::bigint end
     where id::text = coalesce(d->>'id', '') returning title into v_t;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    perform set_config('cbt.detail', left(coalesce(v_t, ''), 120), true);
    return jsonb_build_object('ok', true);
  elsif p_action = 'free' then   -- {id, free}: who can open one file (everyone / only students who have the series)
    update series_files set free = (coalesce(d->>'free', '') = 'true')
     where id::text = coalesce(d->>'id', '') returning title into v_t;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    perform set_config('cbt.detail', left(coalesce(v_t, ''), 100) || case when coalesce(d->>'free', '') = 'true' then ' (free for all)' else ' (buyers only)' end, true);
    return jsonb_build_object('ok', true);
  elsif p_action = 'link' then   -- {series_id, title, kind, url, free}: a Google Drive file shown like an uploaded one
    v_url := btrim(coalesce(d->>'url', ''));
    if length(v_url) > 500 or v_url !~ '^https://(drive|docs)\.google\.com/[A-Za-z0-9/_?=&%.#~+-]+$' then
      return jsonb_build_object('ok', false, 'error', 'url');
    end if;
    begin v_sid := (d->>'series_id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'series'); end;
    if v_sid is null or not exists (select 1 from series where id = v_sid) then return jsonb_build_object('ok', false, 'error', 'series'); end if;
    if (select count(*) from series_files where series_id = v_sid) >= 200 then return jsonb_build_object('ok', false, 'error', 'many'); end if;
    insert into series_files (series_id, title, kind, file_name, mime, size, parts, ready, url, free, grp, plabel)
    values (v_sid, left(coalesce(nullif(btrim(d->>'title'), ''), 'File'), 80),
            case when d->>'kind' in ('syllabus', 'schedule', 'notes') then d->>'kind' else 'syllabus' end,
            'Google Drive', 'link', 0, 0, true, v_url, coalesce(d->>'free', '') = 'true',
            left(regexp_replace(coalesce(d->>'grp', ''), '[^A-Za-z0-9-]', '', 'g'), 40),
            left(btrim(regexp_replace(coalesce(d->>'plabel', ''), '[<>\\\r\n\t]', '', 'g')), 40))
    returning id into v_fid;
    perform set_config('cbt.detail', left(coalesce(nullif(btrim(d->>'title'), ''), 'File'), 100) || ' (Drive link)', true);
    return jsonb_build_object('ok', true, 'id', v_fid);
  elsif p_action = 'arrange' then
    if jsonb_typeof(d->'items') is distinct from 'array' or jsonb_array_length(d->'items') > 300 then
      return jsonb_build_object('ok', false, 'error', 'items');
    end if;
    for it in select value from jsonb_array_elements(d->'items') loop
      update series_files
         set folder = left(btrim(regexp_replace(coalesce(it->>'folder', ''), '[<>\\\r\n\t]', '', 'g')), 60),
             sort_order = case when coalesce(it->>'sort', '') ~ '^[0-9]{1,5}$' then (it->>'sort')::int else sort_order end
       where id::text = coalesce(it->>'id', '') and series_id::text = coalesce(d->>'series_id', '');
      if found then n := n + 1; end if;
    end loop;
    perform set_config('cbt.detail', n || ' files', true);
    return jsonb_build_object('ok', true, 'n', n);
  elsif p_action = 'order' then
    begin v_sid := (d->>'series_id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'series'); end;
    if v_sid is null or not exists (select 1 from series where id = v_sid) then return jsonb_build_object('ok', false, 'error', 'series'); end if;
    if jsonb_typeof(d->'names') is distinct from 'array' or jsonb_array_length(d->'names') > 100
       or exists (select 1 from jsonb_array_elements(d->'names') v where jsonb_typeof(v) <> 'string') then
      return jsonb_build_object('ok', false, 'error', 'names');
    end if;
    -- clean names, no empty ones, no repeats (first one wins)
    select coalesce(jsonb_agg(x.nm order by x.i), '[]'::jsonb) into v_o from (
      select distinct on (lower(cbt_private.res_folder(v #>> '{}'))) cbt_private.res_folder(v #>> '{}') nm, i
        from jsonb_array_elements(d->'names') with ordinality u(v, i)
       where cbt_private.res_folder(v #>> '{}') <> ''
       order by lower(cbt_private.res_folder(v #>> '{}')), i) x;
    insert into series_meta as m (series_id, res_order, updated_at) values (v_sid, v_o, now())
    on conflict (series_id) do update set res_order = excluded.res_order, updated_at = now();
    perform set_config('cbt.detail', jsonb_array_length(v_o) || ' folders', true);
    return jsonb_build_object('ok', true, 'order', v_o);
  elsif p_action = 'url' then   -- v109 {id}: the Drive link of one file, for Preview / Edit (content:manage only)
    select url, title into v_url, v_t from series_files where id::text = coalesce(d->>'id', '') and url <> '';
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    return jsonb_build_object('ok', true, 'url', v_url);
  elsif p_action = 'edit' then  -- v109 {id, title?, url?, plabel?}: change a Drive entry without deleting it (students keep the same card)
    v_url := btrim(coalesce(d->>'url', ''));
    if v_url <> '' and (length(v_url) > 500 or v_url !~ '^https://(drive|docs)\.google\.com/[A-Za-z0-9/_?=&%.#~+-]+$') then
      return jsonb_build_object('ok', false, 'error', 'url');
    end if;
    if d ? 'title' and btrim(coalesce(d->>'title', '')) = '' then return jsonb_build_object('ok', false, 'error', 'title'); end if;
    update series_files
       set title  = case when d ? 'title' then left(btrim(d->>'title'), 80) else title end,
           url    = case when v_url <> '' and url <> '' then v_url else url end,
           plabel = case when d ? 'plabel' then left(btrim(regexp_replace(coalesce(d->>'plabel', ''), '[<>\\\r\n\t]', '', 'g')), 40) else plabel end
     where id::text = coalesce(d->>'id', '')
     returning title into v_t;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    perform set_config('cbt.detail', left(coalesce(v_t, ''), 100) || ' (edited)', true);
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
grant execute on function public.cbt_admin_files(text, text, jsonb) to anon, authenticated;
notify pgrst, 'reload schema';
