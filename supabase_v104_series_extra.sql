-- =====================================================================
--  v104: More on the test series page (Description tab), all edited in Admin → Series page
--
--  What it adds, for each test series:
--  • an orientation video link (https, e.g. YouTube) shown as a video card
--  • "Other details": a numbered list of short lines (up to 20)
--  • FAQs: question + answer pairs (up to 12)
--  • Recommended study material: a picture link, a title and an optional link (up to 8)
--  Students read it with cbt_series_extra() (public, read only, active series only, nothing private).
--  Only the admin can change it (cbt_admin_series_extra, Store permission). Nothing that exists is changed.
--
--  Run ONCE in Supabase → SQL Editor (after v64). Safe to run again (it never overwrites what the admin saved).
--  Then run supabase_v35_admin_team.sql again (permission check for the new cbt_admin_series_extra function).
-- =====================================================================

create table if not exists cbt_private.series_extra (
  series_id  uuid primary key references cbt_private.series(id) on delete cascade,
  video      text  not null default '',
  details    jsonb not null default '[]'::jsonb,   -- ["Two sets of faculty will be provided.", …]
  faq        jsonb not null default '[]'::jsonb,   -- [{"q":"…","a":"…"}]
  material   jsonb not null default '[]'::jsonb,   -- [{"t":"Title","img":"https://…","link":"https://…"}]
  updated_at timestamptz not null default now()
);
alter table cbt_private.series_extra enable row level security;
revoke all on cbt_private.series_extra from public, anon, authenticated;

-- plain text helper (the same one v64 makes; made here too so this file also runs alone)
create or replace function cbt_private.meta_txt(p text, n int) returns text language sql immutable as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '[<>\\]', '', 'g')), n)
$$;
revoke all on function cbt_private.meta_txt(text, int) from public, anon, authenticated;

-- Students (no sign-in needed): what the Description tab shows on top of v64
create or replace function public.cbt_series_extra()
returns jsonb language sql security definer set search_path = cbt_private, public, pg_temp stable as $$
  select jsonb_build_object('ok', true,
    'series', coalesce((select jsonb_object_agg(x.series_id::text,
                          jsonb_build_object('v', x.video, 'd', x.details, 'q', x.faq, 'm', x.material))
                          from series_extra x join series s on s.id = x.series_id where s.active), '{}'::jsonb))
$$;
revoke all on function public.cbt_series_extra() from public;
grant execute on function public.cbt_series_extra() to anon, authenticated;

-- Admin: 'get' · 'save' {series_id, video, details[], faq[{q,a}], material[{t,img,link}]}
create or replace function public.cbt_admin_series_extra(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_sid uuid; v_video text; v_d jsonb; v_q jsonb; v_m jsonb; x jsonb;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true,
      'items', coalesce((select jsonb_object_agg(e.series_id::text,
                           jsonb_build_object('v', e.video, 'd', e.details, 'q', e.faq, 'm', e.material)) from series_extra e), '{}'::jsonb));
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

    insert into series_extra as e (series_id, video, details, faq, material, updated_at)
    values (v_sid, v_video, v_d, v_q, v_m, now())
    on conflict (series_id) do update set video = excluded.video, details = excluded.details,
      faq = excluded.faq, material = excluded.material, updated_at = now();
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_series_extra(text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_admin_series_extra(text, text, jsonb) to anon;

notify pgrst, 'reload schema';
select 'v104 installed: series page extras (video, other details, FAQs, study material) — now run supabase_v35_admin_team.sql again' as status;
