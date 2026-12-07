-- =====================================================================
--  v114: Report a question from a test result (with Ask a doubt, on every question of Solutions)
--  • On the result's Solutions tab each question now has two clear buttons: "Ask doubt" (as before, v87) and
--    "Report". Report = "something is wrong with this question": the answer key, the question, an option, the solution,
--    or something else, with an optional note (up to 500 letters).
--  • A report goes to Admin → Doubts with a red "Report" tag (filter "Reports"), next to the doubts. The teacher fixes the
--    question (Question → edit; a corrected answer key regrades every result by itself, v113), then replies or closes it.
--    The student sees the report and the reply in My Doubts, like a doubt.
--  • Same rules as doubts: only on a test the student took, once its result is out; the same hourly and daily limits;
--    one waiting report per question per student (a second one answers "already reported").
--  Changes: cbt_private.doubts gets kind ('doubt' / 'report') and reason; new public.cbt_q_report; cbt_doubts_list and the
--  admin's cbt_admin_doubts also give kind and reason. Nothing existing is deleted; old doubts stay doubts.
--  Run after v113. Safe to run again. v35 does not need to run again (the admin wrapper is kept).
-- =====================================================================
do $$ begin
  if to_regclass('cbt_private.doubts') is null then raise exception 'Run supabase_v87_doubts.sql first, then this file'; end if;
end $$;

alter table cbt_private.doubts add column if not exists kind text not null default 'doubt';
alter table cbt_private.doubts add column if not exists reason text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'doubts_kind_ok' and conrelid = 'cbt_private.doubts'::regclass) then
    alter table cbt_private.doubts add constraint doubts_kind_ok check (kind in ('doubt', 'report'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'doubts_reason_ok' and conrelid = 'cbt_private.doubts'::regclass) then
    alter table cbt_private.doubts add constraint doubts_reason_ok check (reason in ('', 'answer', 'question', 'options', 'solution', 'other'));
  end if;
end $$;

-- ---------- student: report a question of a test they took (result out) ----------
create or replace function public.cbt_q_report(p_mobile text, p_code text, p_device text, p_test text, p_qidx int, p_reason text, p_note text default '')
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; v_sid uuid; v_tid uuid; x cbt_private.tests%rowtype; v_id uuid; v_q jsonb;
        v_reason text := case when p_reason in ('answer', 'question', 'options', 'solution', 'other') then p_reason else 'other' end;
        v_note text := cbt_private.doubt_txt(p_note, 500);
begin
  a := cbt_private.auth(p_mobile, p_code, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  v_sid := (a->>'id')::uuid;
  begin v_tid := p_test::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'test'); end;
  select * into x from cbt_private.tests where id = v_tid;
  if not found then return jsonb_build_object('ok', false, 'error', 'test'); end if;
  if not exists (select 1 from cbt_private.results where student_id = v_sid and test_id = v_tid) then
    return jsonb_build_object('ok', false, 'error', 'not_taken');
  end if;
  if cbt_private.res_hidden(v_tid) then return jsonb_build_object('ok', false, 'error', 'hidden'); end if;
  if p_qidx is null or p_qidx < 0 or p_qidx >= jsonb_array_length(x.data) then
    return jsonb_build_object('ok', false, 'error', 'question');
  end if;
  if exists (select 1 from cbt_private.doubts where student_id = v_sid and test_id = v_tid and qidx = p_qidx
              and kind = 'report' and status = 'open') then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from cbt_private.doubts where student_id = v_sid and created_at > now() - interval '1 day') >= 30
     or not cbt_private.rate_ok(v_sid, 'doubt', 20) then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  v_q := x.data->p_qidx;
  insert into cbt_private.doubts (student_id, test_id, series_id, test_title, qidx, qtext, subject, body, kind, reason)
  values (v_sid, v_tid, x.series_id, left(x.title, 300), p_qidx, cbt_private.doubt_txt(v_q->>'q', 400),
          cbt_private.doubt_txt(v_q->>'sec', 40),
          case when v_note <> '' then v_note else case v_reason when 'answer' then 'The answer key is wrong'
               when 'question' then 'The question has a mistake' when 'options' then 'An option is wrong or missing'
               when 'solution' then 'The solution is wrong or unclear' else 'Something is wrong' end end,
          'report', v_reason)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
revoke all on function public.cbt_q_report(text, text, text, text, int, text, text) from public, authenticated;
grant execute on function public.cbt_q_report(text, text, text, text, int, text, text) to anon;

-- ---------- student: my doubts and reports (v87 + kind, reason) ----------
create or replace function public.cbt_doubts_list(p_mobile text, p_code text, p_device text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; v_sid uuid;
begin
  a := cbt_private.auth(p_mobile, p_code, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  v_sid := (a->>'id')::uuid;
  return jsonb_build_object('ok', true, 'v87', true, 'v114', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'test_id', d.test_id, 'series_id', d.series_id, 'test', d.test_title,
             'qidx', d.qidx, 'q', d.qtext, 'subject', d.subject, 'body', d.body, 'answer', d.answer, 'status', d.status,
             'kind', d.kind, 'reason', d.reason,
             'at', (extract(epoch from d.created_at) * 1000)::bigint,
             'ans_at', (extract(epoch from d.answered_at) * 1000)::bigint) order by d.created_at desc)
      from (select * from cbt_private.doubts where student_id = v_sid order by created_at desc limit 200) d), '[]'::jsonb));
end $$;
revoke all on function public.cbt_doubts_list(text, text, text) from public, authenticated;
grant execute on function public.cbt_doubts_list(text, text, text) to anon;

-- ---------- admin: the same function as v87 (+ kind, reason, a kind filter). After v35 the real function is
-- cbt_private.cbt_admin_doubts__core (v35's wrapper keeps the permission check and the log), so that one is replaced. ----------
do $do$
declare tgt text := case when to_regprocedure('cbt_private.cbt_admin_doubts__core(text,text,jsonb)') is not null
                         then 'cbt_private.cbt_admin_doubts__core' else 'public.cbt_admin_doubts' end;
        body text := $b$
declare e text; d jsonb := coalesce(p_data, '{}'::jsonb); v_id uuid; v_ans text; v_t text;
begin
  -- v114
  e := admin_ok(p_pw);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'v87', true, 'v114', true,
      'waiting', (select count(*) from doubts where status = 'open'),
      'items', coalesce((select jsonb_agg(z.j order by z.o, z.t desc) from (
          select jsonb_build_object('id', x.id, 'student', coalesce(s.name, ''), 'mobile', coalesce(s.mobile, ''),
                   'test_id', x.test_id, 'series_id', x.series_id, 'test', x.test_title, 'qidx', x.qidx, 'q', x.qtext,
                   'subject', x.subject, 'body', x.body, 'answer', x.answer, 'status', x.status,
                   'kind', x.kind, 'reason', x.reason,
                   'at', (extract(epoch from x.created_at) * 1000)::bigint,
                   'ans_at', (extract(epoch from x.answered_at) * 1000)::bigint) j,
                 case when x.status = 'open' then 0 else 1 end o, x.created_at t
            from doubts x left join students s on s.id = x.student_id
           where (coalesce(d->>'status', '') = '' or x.status = d->>'status')
             and (coalesce(d->>'series_id', '') = '' or x.series_id::text = d->>'series_id')
             and (coalesce(d->>'kind', '') = '' or x.kind = d->>'kind')
           order by case when x.status = 'open' then 0 else 1 end, x.created_at desc limit 300) z), '[]'::jsonb));
  end if;
  begin v_id := (d->>'id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'not_found'); end;
  if p_action = 'answer' then
    v_ans := cbt_private.doubt_txt(d->>'answer', 3500);
    if length(v_ans) < 2 then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
    update doubts set answer = v_ans, status = 'answered', answered_at = now() where id = v_id returning test_title into v_t;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    perform set_config('cbt.detail', left(coalesce(v_t, ''), 120), true);
    return jsonb_build_object('ok', true);
  elsif p_action = 'close' then
    update doubts set status = 'closed', answered_at = coalesce(answered_at, now()) where id = v_id returning test_title into v_t;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    perform set_config('cbt.detail', left(coalesce(v_t, ''), 120), true);
    return jsonb_build_object('ok', true);
  elsif p_action = 'delete' then
    delete from doubts where id = v_id returning test_title into v_t;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    perform set_config('cbt.detail', left(coalesce(v_t, ''), 120), true);
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $b$;
begin
  execute format('create or replace function %s(p_pw text, p_action text, p_data jsonb default %L::jsonb) returns jsonb '
                 'language plpgsql security definer set search_path = cbt_private, pg_temp as %L', tgt, '{}', body);
  if tgt = 'public.cbt_admin_doubts' then
    revoke all on function public.cbt_admin_doubts(text, text, jsonb) from public, authenticated;
    grant execute on function public.cbt_admin_doubts(text, text, jsonb) to anon;
  end if;
end $do$;

notify pgrst, 'reload schema';
