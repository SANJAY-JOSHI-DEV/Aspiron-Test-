-- =====================================================================
--  v129: the new Description tab of a test series page, all of it set in Admin → Series page
--
--  What it adds, for each test series (one new column, series_extra.page):
--  • the orientation video's title, its language and its parts (time + name, up to 12)
--  • "How it works": up to 5 steps (when + title + one line)
--  • the link of the "Still have a question? Ask us" button (empty = the student's Doubts page)
--  • which tiles show (Tests, Schedule, Syllabus, Answer keys)
--  • the order of the sections and which sections are hidden
--  Students read it with cbt_series_extra() (as before, now with 'p'). Only the admin can change it
--  (cbt_admin_series_extra, Store permission). An older admin page that does not send 'page' keeps what is saved.
--
--  Run ONCE in Supabase → SQL Editor (after v104). Safe to run again. Nothing that exists is changed.
--  No new function, so supabase_v35_admin_team.sql does not need to run again.
-- =====================================================================

alter table cbt_private.series_extra add column if not exists page jsonb not null default '{}'::jsonb;

-- the 'page' object the admin sends, cleaned. Raises 'page' when something is not allowed.
create or replace function cbt_private.page_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = cbt_private, public, pg_temp as $$
declare secs text[] := array['val','tiles','how','get','plans','inside','books','about','faq'];
        tiles text[] := array['tests','schedule','syllabus','keys'];
        v_vp jsonb; v_st jsonb; v_ask text; v_ord jsonb; v_off jsonb; v_tl jsonb; x jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'::jsonb; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'page'; end if;

  v_vp := coalesce(p->'vp', '[]'::jsonb);
  if jsonb_typeof(v_vp) <> 'array' or jsonb_array_length(v_vp) > 12 then raise exception 'page'; end if;
  for x in select value from jsonb_array_elements(v_vp) loop
    if jsonb_typeof(x) <> 'object' or coalesce(x->>'at', '') !~ '^[0-9]{1,2}(:[0-5][0-9]){1,2}$' then raise exception 'page'; end if;
  end loop;
  v_vp := coalesce((select jsonb_agg(jsonb_build_object('at', x2->>'at', 't', meta_txt(x2->>'t', 60)))
                      from jsonb_array_elements(v_vp) x2 where meta_txt(x2->>'t', 60) <> ''), '[]'::jsonb);

  v_st := coalesce(p->'st', '[]'::jsonb);
  if jsonb_typeof(v_st) <> 'array' or jsonb_array_length(v_st) > 5
     or exists (select 1 from jsonb_array_elements(v_st) v where jsonb_typeof(v) <> 'object') then raise exception 'page'; end if;
  v_st := coalesce((select jsonb_agg(jsonb_build_object('w', meta_txt(v->>'w', 40), 't', meta_txt(v->>'t', 60), 'l', meta_txt(v->>'l', 140)))
                      from jsonb_array_elements(v_st) v where meta_txt(v->>'t', 60) <> ''), '[]'::jsonb);

  v_ask := btrim(coalesce(p->>'ask', ''));
  if v_ask <> '' and (length(v_ask) > 300 or v_ask !~ '^https://[^\s"''<>\\]+$') then raise exception 'page'; end if;

  v_ord := coalesce(p->'ord', '[]'::jsonb); v_off := coalesce(p->'off', '[]'::jsonb); v_tl := coalesce(p->'tl', '[]'::jsonb);
  if jsonb_typeof(v_ord) <> 'array' or jsonb_typeof(v_off) <> 'array' or jsonb_typeof(v_tl) <> 'array'
     or exists (select 1 from jsonb_array_elements(v_ord) v where jsonb_typeof(v) <> 'string' or not (v #>> '{}') = any(secs))
     or exists (select 1 from jsonb_array_elements(v_off) v where jsonb_typeof(v) <> 'string' or not (v #>> '{}') = any(secs))
     or exists (select 1 from jsonb_array_elements(v_tl) v where jsonb_typeof(v) <> 'string' or not (v #>> '{}') = any(tiles)) then
    raise exception 'page';
  end if;
  -- no repeats, first one wins
  v_ord := coalesce((select jsonb_agg(k order by i) from (select v #>> '{}' k, min(o) i from jsonb_array_elements(v_ord) with ordinality t(v, o) group by 1) z), '[]'::jsonb);
  v_off := coalesce((select jsonb_agg(distinct v #>> '{}') from jsonb_array_elements(v_off) v), '[]'::jsonb);
  v_tl  := coalesce((select jsonb_agg(distinct v #>> '{}') from jsonb_array_elements(v_tl) v), '[]'::jsonb);

  return jsonb_build_object('vt', meta_txt(p->>'vt', 80), 'vl', meta_txt(p->>'vl', 30), 'vp', v_vp, 'st', v_st,
                            'ask', v_ask, 'ord', v_ord, 'off', v_off, 'tl', v_tl);
end $$;
revoke all on function cbt_private.page_clean(jsonb) from public, anon, authenticated;

-- Students (no sign-in needed): as v104, plus 'p'
create or replace function public.cbt_series_extra()
returns jsonb language sql security definer set search_path = cbt_private, public, pg_temp stable as $$
  select jsonb_build_object('ok', true,
    'series', coalesce((select jsonb_object_agg(x.series_id::text,
                          jsonb_build_object('v', x.video, 'd', x.details, 'q', x.faq, 'm', x.material, 'p', x.page))
                          from series_extra x join series s on s.id = x.series_id where s.active), '{}'::jsonb))
$$;
revoke all on function public.cbt_series_extra() from public;
grant execute on function public.cbt_series_extra() to anon, authenticated;

-- Admin: 'get' · 'save' {series_id, video, details[], faq[{q,a}], material[{t,img,link}], page{…} (optional)}
create or replace function public.cbt_admin_series_extra(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_sid uuid; v_video text; v_d jsonb; v_q jsonb; v_m jsonb; v_p jsonb; x jsonb;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true,
      'items', coalesce((select jsonb_object_agg(e.series_id::text,
                           jsonb_build_object('v', e.video, 'd', e.details, 'q', e.faq, 'm', e.material, 'p', e.page)) from series_extra e), '{}'::jsonb));
  end if;

  if p_action = 'save' then
    begin v_sid := (p_data->>'series_id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'series'); end;
    if not exists (select 1 from series where id = v_sid) then return jsonb_build_object('ok', false, 'error', 'series'); end if;

    v_video := btrim(coalesce(p_data->>'video', ''));
    if v_video <> '' and (length(v_video) > 300 or v_video !~ '^https://[^\s"''<>\\]+$') then return jsonb_build_object('ok', false, 'error', 'video'); end if;

    v_d := coalesce(p_data->'details', '[]'::jsonb);
    if jsonb_typeof(v_d) <> 'array' or jsonb_array_length(v_d) > 20
       or exists (select 1 from jsonb_array_elements(v_d) v where jsonb_typeof(v) <> 'string') then
      return jsonb_build_object('ok', false, 'error', 'details');
    end if;
    v_d := coalesce((select jsonb_agg(cbt_private.meta_txt(v #>> '{}', 200)) from jsonb_array_elements(v_d) v
                      where cbt_private.meta_txt(v #>> '{}', 200) <> ''), '[]'::jsonb);

    v_q := coalesce(p_data->'faq', '[]'::jsonb);
    if jsonb_typeof(v_q) <> 'array' or jsonb_array_length(v_q) > 12
       or exists (select 1 from jsonb_array_elements(v_q) v where jsonb_typeof(v) <> 'object') then
      return jsonb_build_object('ok', false, 'error', 'faq');
    end if;
    v_q := coalesce((select jsonb_agg(jsonb_build_object('q', cbt_private.meta_txt(v->>'q', 150), 'a', cbt_private.meta_txt(v->>'a', 800)))
                       from jsonb_array_elements(v_q) v
                      where cbt_private.meta_txt(v->>'q', 150) <> '' and cbt_private.meta_txt(v->>'a', 800) <> ''), '[]'::jsonb);

    v_m := coalesce(p_data->'material', '[]'::jsonb);
    if jsonb_typeof(v_m) <> 'array' or jsonb_array_length(v_m) > 8 then return jsonb_build_object('ok', false, 'error', 'material'); end if;
    for x in select value from jsonb_array_elements(v_m) loop
      if jsonb_typeof(x) <> 'object'
         or coalesce(x->>'img', '') !~ '^https://[^\s"''<>\\]+$' or length(x->>'img') > 400
         or (coalesce(x->>'link', '') <> '' and (x->>'link' !~ '^https://[^\s"''<>\\]+$' or length(x->>'link') > 300)) then
        return jsonb_build_object('ok', false, 'error', 'material');
      end if;
    end loop;
    v_m := coalesce((select jsonb_agg(jsonb_build_object('t', cbt_private.meta_txt(x2->>'t', 60), 'img', x2->>'img', 'link', coalesce(x2->>'link', '')))
                       from jsonb_array_elements(v_m) x2), '[]'::jsonb);

    -- v129: the Description page settings; an admin page that does not send them keeps what is saved
    if p_data ? 'page' then
      begin v_p := cbt_private.page_clean(p_data->'page'); exception when others then return jsonb_build_object('ok', false, 'error', 'page'); end;
    else
      v_p := coalesce((select page from series_extra where series_id = v_sid), '{}'::jsonb);
    end if;

    insert into series_extra as e (series_id, video, details, faq, material, page, updated_at)
    values (v_sid, v_video, v_d, v_q, v_m, v_p, now())
    on conflict (series_id) do update set video = excluded.video, details = excluded.details,
      faq = excluded.faq, material = excluded.material, page = excluded.page, updated_at = now();
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_series_extra(text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_admin_series_extra(text, text, jsonb) to anon;

notify pgrst, 'reload schema';
select 'v129 installed: Description page settings (video title and parts, How it works, Ask us link, tiles, section order)' as status;
