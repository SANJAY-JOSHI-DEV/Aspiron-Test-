-- =====================================================================
--  v108: more than one Google Drive link for a test's "Result & answer key PDF"
--
--  A test could have only ONE link. Now it can have up to 6: the first one as before, plus up to 5 more, each with its own
--  name (for example "Question paper", "Answer key", "Solutions"). Students tap the PDF button of the test and see
--  every link with View / Download.
--
--  • test_pdfs gets extra (a list of {url, label}); old rows stay as they are ('[]' = one link).
--  • cbt_admin_test_pdf: 'set' accepts extra and checks every link (drive.google.com / docs.google.com only);
--    'get' returns it. cbt_test_pdfs sends it to students with the same lock rules as before (v77/v85).
--
--  Run ONCE in Supabase → SQL Editor after v107, and then run supabase_v35_admin_team.sql again. Safe to run again.
--  Costs nothing.
-- =====================================================================

alter table cbt_private.test_pdfs add column if not exists extra jsonb not null default '[]'::jsonb;

-- ---------- admin: answer-key links per test (v85) + extra links ----------
create or replace function public.cbt_admin_test_pdf(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  a jsonb; d jsonb := coalesce(p_data, '{}'::jsonb);
  v_id text := btrim(coalesce(d->>'id', ''));
  v_url text := btrim(coalesce(d->>'url', ''));
  v_label text := left(btrim(coalesce(d->>'label', '')), 80);
  v_folder text := cbt_private.res_folder(d->>'folder');
  v_extra jsonb := '[]'::jsonb; x jsonb;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    delete from test_pdfs p where not exists (select 1 from tests t where t.id::text = p.test_id);
    return jsonb_build_object('ok', true, 'v85', true, 'v108', true, 'items', coalesce((select jsonb_object_agg(test_id,
      jsonb_build_object('url', url, 'label', label, 'folder', folder, 'extra', extra)) from test_pdfs), '{}'::jsonb));
  end if;

  if not exists (select 1 from tests t where t.id::text = v_id) then
    return jsonb_build_object('ok', false, 'error', 'test');
  end if;

  if p_action = 'set' then
    if length(v_url) > 500 or v_url !~ '^https://(drive|docs)\.google\.com/[A-Za-z0-9/_?=&%.#~+-]+$' then
      return jsonb_build_object('ok', false, 'error', 'url');
    end if;
    -- more links of the same test (name + Google Drive link), at most 5
    if jsonb_typeof(d->'extra') = 'array' then
      if jsonb_array_length(d->'extra') > 5 then return jsonb_build_object('ok', false, 'error', 'extra'); end if;
      for x in select value from jsonb_array_elements(d->'extra') loop
        if jsonb_typeof(x) <> 'object' or length(coalesce(x->>'url', '')) > 500
           or coalesce(x->>'url', '') !~ '^https://(drive|docs)\.google\.com/[A-Za-z0-9/_?=&%.#~+-]+$' then
          return jsonb_build_object('ok', false, 'error', 'url');
        end if;
        v_extra := v_extra || jsonb_build_array(jsonb_build_object('url', btrim(x->>'url'), 'label', left(btrim(regexp_replace(coalesce(x->>'label', ''), '[<>\\\r\n\t]', '', 'g')), 60)));
      end loop;
    end if;
    insert into test_pdfs (test_id, url, label, folder, extra) values (v_id, v_url, v_label, v_folder, v_extra)
    on conflict (test_id) do update set url = excluded.url, label = excluded.label, folder = excluded.folder, extra = excluded.extra, updated_at = now();
    return jsonb_build_object('ok', true);
  elsif p_action = 'remove' then
    delete from test_pdfs where test_id = v_id;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
grant execute on function public.cbt_admin_test_pdf(text, text, jsonb) to anon, authenticated;

-- ---------- students: links of a test (v85) + extra ----------
create or replace function public.cbt_test_pdfs(p_mobile text, p_code text, p_device text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c jsonb; t bigint := cbt_private.now_ms();
begin
  c := (public.cbt_catalog(p_mobile => p_mobile, p_code => p_code, p_device => p_device))::text::jsonb;
  if coalesce((c->>'ok')::boolean, false) is not true then return c; end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_object_agg(p.test_id, jsonb_build_object('url', p.url, 'label', p.label, 'folder', p.folder, 'extra', p.extra))
      from cbt_private.test_pdfs p
      join cbt_private.tests tt on tt.id::text = p.test_id
      join jsonb_array_elements(coalesce(c->'series', '[]'::jsonb)) s on s.value->>'id' = tt.series_id::text
     where coalesce((s.value->>'unlocked')::boolean, false)
       and tt.active
       and (tt.practice or coalesce(tt.result_at, tt.closes_at) is null or coalesce(tt.result_at, tt.closes_at) <= t)), '{}'::jsonb));
end $$;
grant execute on function public.cbt_test_pdfs(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
