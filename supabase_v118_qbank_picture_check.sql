-- =====================================================================
--  v118: question-bank pictures must be real pictures (security audit, app2.js zoom + cbt_admin_qbank)
--  Before: the question bank (Admin -> Question bank, "add") kept any text up to 600 000 characters as a question or
--  option picture. The student app's zoom view (tap a picture) put that text into the page without escaping, so a
--  crafted "picture" could run script in a student's browser. The zoom view is fixed in app2.js; this file is the
--  server half: a question or option picture is kept only when it is a base64 data:image (jpeg, png, webp or gif)
--  or an https link without spaces, quotes or angle brackets. Anything else is left out (the question is still
--  added, without that picture), the same as a picture that is too big. Pictures already in the bank are not changed.
--  The function body is the current one (v75) with only the marked lines changed. After v35 the real function is
--  cbt_private.cbt_admin_qbank__core (v35's wrapper keeps the permission check and the log), so that one is replaced.
--  Run in Supabase -> SQL Editor after v117. Safe to run again. v35 does not need to run again.
--  (If supabase_v55_qbank.sql or v75 is ever run again, run v35 and then this file again.)
-- =====================================================================

create or replace function cbt_private.qb_img_ok(p text) returns boolean language sql immutable set search_path = cbt_private, public, pg_temp as $$
  select coalesce(p, '') ~ '^(data:image/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+|https://[^\s"''<>\\]+)$'
$$;
revoke all on function cbt_private.qb_img_ok(text) from public, anon, authenticated;

do $do$
declare tgt text := case when to_regprocedure('cbt_private.cbt_admin_qbank__core(text,text,jsonb)') is not null
                         then 'cbt_private.cbt_admin_qbank__core' else 'public.cbt_admin_qbank' end;
        body text := $b$
declare
  e text; d jsonb := case when jsonb_typeof(p_data) = 'object' then p_data else '{}'::jsonb end; x jsonb;
  f jsonb; v_ids uuid[]; v_cnt int := 0; v_upd int := 0; v_q text; v_page int; v_id uuid; v_new boolean; v_held int := 0;
begin
  e := admin_ok(p_pw);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  f := case when jsonb_typeof(d->'f') = 'object' then d->'f' else '{}'::jsonb end;
  v_ids := case when jsonb_typeof(d->'ids') = 'array'
                then array(select v::uuid from jsonb_array_elements_text(d->'ids') v where v ~ '^[0-9a-f-]{36}$' limit 2000) else '{}' end;

  if p_action = 'stats' then
    return jsonb_build_object('ok', true, 'total', (select count(*) from qbank),
      'rows', coalesce((select jsonb_agg(jsonb_build_array(subject, chapter, level, qtype, source, active, n))
                          from (select subject, chapter, level, qtype, source, active, count(*) n from qbank group by 1, 2, 3, 4, 5, 6) x), '[]'::jsonb),
      'tests', coalesce((select jsonb_object_agg(t, n) from (select split_part(src, ':', 2) t, count(*) n from qbank where src like 'test:%' group by 1) x), '{}'::jsonb),
      'pyq', (select count(*) from qbank where src like 'pyq:%'),
      'pyq_all', (select count(*) from public.cbt_pyq where not has_img and answer between 0 and 3 and jsonb_array_length(options) = 4),
      'practised', (select count(distinct student_id) from qb_log),
      'gen', (select count(*) from gen_tests));

  elsif p_action = 'list' then
    v_q := lower(left(coalesce(d->>'q', ''), 80));
    v_page := greatest(0, least(1000, case when d->>'page' ~ '^\d{1,4}$' then (d->>'page')::int else 0 end));
    return jsonb_build_object('ok', true,
      'total', (select count(*) from qbank b where qb_tags(b, f) and (d->>'on' is null or b.active = (d->>'on')::boolean)
                  and (v_q = '' or position(v_q in lower(b.q)) > 0)),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 's', subject, 'c', chapter, 't', topic, 'l', level, 'y', qtype, 'o', source,
                  'q', left(q, 300), 'img', img is not null, 'a', answer, 'on', active, 'src', src) order by created_at desc, id)
                  from (select * from qbank b where qb_tags(b, f) and (d->>'on' is null or b.active = (d->>'on')::boolean)
                          and (v_q = '' or position(v_q in lower(b.q)) > 0)
                        order by created_at desc, id offset v_page * 50 limit 50) l), '[]'::jsonb));

  elsif p_action = 'get' then
    return jsonb_build_object('ok', true, 'item', (select to_jsonb(b) from qbank b where id = (d->>'id')::uuid));

  elsif p_action in ('add', 'save') then
    for x in select * from jsonb_array_elements(case when p_action = 'save' then jsonb_build_array(d) when jsonb_typeof(d->'items') = 'array' then d->'items' else '[]'::jsonb end) loop
      exit when v_cnt + v_upd >= 300;
      if coalesce(btrim(x->>'q'), '') = '' and coalesce(x->>'img', '') = '' then continue; end if;
      if jsonb_typeof(x->'options') is distinct from 'array' or jsonb_array_length(x->'options') <> 4 then continue; end if;
      if coalesce(x->>'answer', '') !~ '^[0-3]$' then continue; end if;
      -- v75 (review A1): the questions of a live test whose result is not out yet never go into the bank
      if not qb_src_open(x->>'src') then v_held := v_held + 1; continue; end if;
      if p_action = 'save' and x->>'id' ~ '^[0-9a-f-]{36}$' then
        update qbank set subject = left(coalesce(x->>'subject', subject), 30), chapter = left(coalesce(x->>'chapter', chapter), 40),
               topic = left(coalesce(x->>'topic', topic), 80),
               level = case when x->>'level' in ('easy', 'medium', 'hard') then x->>'level' else level end,
               qtype = case when x->>'qtype' in ('mcq', 'statement', 'match', 'fill', 'assertion') then x->>'qtype' else qtype end,
               source = case when x->>'source' in ('ncert', 'pyq', 'extra') then x->>'source' else source end,
               q = left(x->>'q', 6000), options = x->'options', answer = (x->>'answer')::int,
               explanation = left(coalesce(x->>'explanation', ''), 6000), active = coalesce((x->>'active')::boolean, active)
         where id = (x->>'id')::uuid;
        get diagnostics v_cnt = row_count;
        continue;
      end if;
      insert into qbank (subject, chapter, topic, level, qtype, source, q, options, answer, explanation, img, oimg, src)
      values (left(coalesce(x->>'subject', ''), 30), left(coalesce(x->>'chapter', ''), 40), left(coalesce(x->>'topic', ''), 80),
              case when x->>'level' in ('easy', 'medium', 'hard') then x->>'level' else 'medium' end,
              case when x->>'qtype' in ('mcq', 'statement', 'match', 'fill', 'assertion') then x->>'qtype' else qb_type(coalesce(x->>'q', '')) end,
              case when x->>'source' in ('ncert', 'pyq', 'extra') then x->>'source' else 'extra' end,
              left(coalesce(x->>'q', ''), 6000), x->'options', (x->>'answer')::int, left(coalesce(x->>'explanation', ''), 6000),
              -- v118: a picture is only a base64 data:image (jpeg/png/webp/gif) or an https link; anything else is left out
              case when length(coalesce(x->>'img', '')) between 1 and 600000 and qb_img_ok(x->>'img') then x->>'img' end,
              case when jsonb_typeof(x->'oimg') = 'array' and length((x->'oimg')::text) <= 1200000
                        and not exists (select 1 from jsonb_array_elements_text(x->'oimg') o(v) where v <> '' and not qb_img_ok(v)) then x->'oimg' end,
              case when x->>'src' ~ '^test:[0-9a-f-]{36}:\d{1,4}$' then x->>'src' end)
      on conflict (src) do update set subject = excluded.subject, chapter = excluded.chapter, topic = excluded.topic, level = excluded.level,
              qtype = excluded.qtype, source = excluded.source, q = excluded.q, options = excluded.options, answer = excluded.answer,
              explanation = excluded.explanation, img = excluded.img, oimg = excluded.oimg
      returning (xmax = 0) into v_new;
      if v_new then v_cnt := v_cnt + 1; else v_upd := v_upd + 1; end if;
    end loop;
    return jsonb_build_object('ok', true, 'added', v_cnt, 'updated', v_upd, 'held', v_held);

  elsif p_action = 'set' then   -- the same tag for many questions
    update qbank set level = case when d->>'level' in ('easy', 'medium', 'hard') then d->>'level' else level end,
           qtype = case when d->>'qtype' in ('mcq', 'statement', 'match', 'fill', 'assertion') then d->>'qtype' else qtype end,
           source = case when d->>'source' in ('ncert', 'pyq', 'extra') then d->>'source' else source end,
           active = case when d ? 'active' then coalesce((d->>'active')::boolean, active) else active end
     where id = any (v_ids);
    get diagnostics v_cnt = row_count;
    return jsonb_build_object('ok', true, 'changed', v_cnt);

  elsif p_action = 'delete' then
    delete from qbank where id = any (v_ids);
    get diagnostics v_cnt = row_count;
    delete from qb_log where qid = any (v_ids);
    return jsonb_build_object('ok', true, 'deleted', v_cnt);

  elsif p_action = 'remove_test' then   -- take a test's questions out of the bank again
    delete from qbank where src like 'test:' || (d->>'test')::uuid::text || ':%';
    get diagnostics v_cnt = row_count;
    return jsonb_build_object('ok', true, 'deleted', v_cnt);

  elsif p_action = 'import_pyq' then   -- every PYQ with 4 options and an answer (diagram questions are skipped)
    insert into qbank (subject, chapter, topic, level, qtype, source, q, options, answer, explanation, src)
    select p.subject, p.chapter, p.topic, 'medium', qb_type(p.q), 'pyq', p.q, p.options, p.answer, p.explanation, 'pyq:' || p.id
      from public.cbt_pyq p
     where not p.has_img and p.answer between 0 and 3 and jsonb_array_length(p.options) = 4
    on conflict (src) do update set subject = excluded.subject, chapter = excluded.chapter, topic = excluded.topic,
           q = excluded.q, options = excluded.options, answer = excluded.answer, explanation = excluded.explanation;
    get diagnostics v_cnt = row_count;
    return jsonb_build_object('ok', true, 'added', v_cnt);
  end if;
  return jsonb_build_object('ok', false, 'error', 'unknown_action');
end $b$;
begin
  execute format('create or replace function %s(p_pw text, p_action text, p_data jsonb default %L::jsonb) returns jsonb '
                 'language plpgsql security definer set search_path = cbt_private, pg_temp as %L', tgt, '{}', body);
  if tgt = 'public.cbt_admin_qbank' then
    revoke all on function public.cbt_admin_qbank(text, text, jsonb) from public, authenticated;
    grant execute on function public.cbt_admin_qbank(text, text, jsonb) to anon;
  end if;
end $do$;

notify pgrst, 'reload schema';
select 'v118 installed: question-bank pictures are checked' as status;
