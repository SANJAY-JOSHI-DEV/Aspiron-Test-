-- =====================================================================
--  v130: the name on a test series page, set in Admin → Series page
--
--  Adds 'hd' to the page settings of v129 (series_extra.page):
--  • font of the name: serif (default), play, cinzel, bebas, pop, rozha, dm
--  • size: s / m / l · colour: w (white with a shine) / g (theme accent)
--  • own words for the big name and the line under it (empty = taken from the series title)
--  • a small line above the name (for example "Aspiron Education"), and whether the numbers row shows
--  Only page_clean changes (it now keeps 'hd'). Students read it with cbt_series_extra() as before.
--
--  Run ONCE in Supabase → SQL Editor, after v129. Safe to run again. Nothing that is saved is changed.
--  No new function, so supabase_v35_admin_team.sql does not need to run again.
-- =====================================================================

create or replace function cbt_private.page_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = cbt_private, public, pg_temp as $$
declare secs text[] := array['val','tiles','how','get','plans','inside','books','about','faq'];
        tiles text[] := array['tests','schedule','syllabus','keys'];
        v_vp jsonb; v_st jsonb; v_ask text; v_ord jsonb; v_off jsonb; v_tl jsonb; x jsonb; v_hd jsonb;
        fonts text[] := array['serif','play','cinzel','bebas','pop','rozha','dm'];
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

  -- v130: how the name on the cover looks (font, size, colour, own words, the small line above it, numbers on/off)
  v_hd := coalesce(p->'hd', '{}'::jsonb);
  if jsonb_typeof(v_hd) <> 'object'
     or not coalesce(v_hd->>'f', 'serif') = any(fonts)
     or coalesce(v_hd->>'z', 'm') not in ('s', 'm', 'l')
     or coalesce(v_hd->>'c', 'w') not in ('w', 'g')
     or (v_hd ? 'n' and jsonb_typeof(v_hd->'n') <> 'boolean') then
    raise exception 'page';
  end if;
  v_hd := jsonb_build_object('f', coalesce(v_hd->>'f', 'serif'), 'z', coalesce(v_hd->>'z', 'm'), 'c', coalesce(v_hd->>'c', 'w'),
                             'n', coalesce((v_hd->>'n')::boolean, true),
                             't', meta_txt(v_hd->>'t', 40), 's', meta_txt(v_hd->>'s', 40), 'k', meta_txt(v_hd->>'k', 40));

  return jsonb_build_object('vt', meta_txt(p->>'vt', 80), 'vl', meta_txt(p->>'vl', 30), 'vp', v_vp, 'st', v_st,
                            'ask', v_ask, 'ord', v_ord, 'off', v_off, 'tl', v_tl, 'hd', v_hd);
end $$;
revoke all on function cbt_private.page_clean(jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
select 'v130 installed: the name on the series page (font, size, colour, words) from Admin' as status;
