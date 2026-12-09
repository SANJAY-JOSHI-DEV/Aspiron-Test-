-- =====================================================================
--  v120: a practice test's answer key stays on the server until the student's answer is locked (security audit)
--  Before: a practice test with no future result time sent every answer and solution to the phone at the start (so
--  the app could show the right answer at once). The "one try per question" rule lived only in the app, so a student
--  could read the key and send a perfect sheet: rank 1 in that test and first-attempt XP.
--  Now:
--   * cbt_start never sends 'answer' / 'explanation' / 'eimg' for a question that is not yet locked.
--   * new cbt_check(test, question, choice): LOCKS the student's choice for that question in the open attempt
--     (it can never be changed afterwards) and only then returns that question's answer and solution (in the
--     attempt's language). Asking again returns the same locked choice and the same answer.
--   * grading (cbt_submit and the server's auto-submit) always uses the locked choices, whatever the phone sends.
--   * starting again (resume) gives back the locked choices and their answers, nothing else.
--  Ranks and XP are worked out exactly as before (nothing earned in the past changes): once the key can only be seen
--  after the answer is locked, a practice attempt is fair and counts as it always did.
--  Older app versions still on a phone get no answer at the start: picking an option shows it as chosen with no
--  right/wrong mark, and the full answer key shows in the result review after submit.
--  The cbt_start body is the v110 one and grade_session the v81 one, with only the marked lines added.
--  Running v110 or v81 again AFTER this file puts the old versions back: then run this file again.
--  Run in Supabase -> SQL Editor after v119. Safe to run again. v35 does not need to run again.
-- =====================================================================
do $$ begin
  if to_regclass('cbt_private.sessions_one_open') is null then
    raise exception 'Run supabase_v107_one_device.sql and supabase_v110_open_test_fix.sql first.';
  end if;
end $$;

-- question index (text) -> locked choice 0..3, of the open attempt
alter table cbt_private.sessions add column if not exists locked jsonb not null default '{}'::jsonb;

-- ---------- grading: the locked choices win over what the phone sends ----------
create or replace function cbt_private.grade_session(p_sess cbt_private.sessions, p_answers jsonb, p_client_id text, p_t bigint)
returns cbt_private.results language plpgsql security definer set search_path = cbt_private, pg_temp as $$
-- grades one attempt and saves the result; p_t = moment of the submit (ms). v81: only keys 0 … n-1 are kept.
declare x record; r cbt_private.results%rowtype;
        n int; i int; c int := 0; w int := 0; sk int := 0; ans int; key int; used int; clean jsonb; tm jsonb := '{}'::jsonb;
begin
  -- v120: a practice answer locked by cbt_check (its key was shown) cannot be changed by the phone
  if jsonb_typeof(p_sess.locked) = 'object' and p_sess.locked <> '{}'::jsonb then
    p_answers := (case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end) || p_sess.locked;
  end if;

  select * into x from tests where id = p_sess.test_id;
  n := jsonb_array_length(x.data);
  for i in 0..n-1 loop
    key := case when (x.data->i->>'answer') ~ '^[0-3]$' then (x.data->i->>'answer')::int else null end;
    ans := case when jsonb_typeof(p_answers) = 'object' and (p_answers->>(i::text)) ~ '^[0-3]$'
                then (p_answers->>(i::text))::int else null end;
    if ans is null or key is null then sk := sk + 1;
    elsif ans = key then c := c + 1;
    else w := w + 1;
    end if;
  end loop;

  used := least(((p_t - p_sess.started_at)/1000)::int, x.duration*60);
  clean := case when jsonb_typeof(p_answers) = 'object'
    then coalesce((select jsonb_object_agg(e.k, e.v) from jsonb_each(p_answers) as e(k,v)
                   where e.k ~ '^(0|[1-9][0-9]{0,3})$' and e.k::int < n and e.v::text ~ '^[0-3]$'),'{}'::jsonb)
    else '{}'::jsonb end;

  if jsonb_typeof(p_answers) = 'object' and jsonb_typeof(p_answers->'_t') = 'object' then
    select coalesce(jsonb_object_agg(e.k, least(greatest(floor((e.v #>> '{}')::numeric),0),3600)::int), '{}'::jsonb) into tm
    from (select k, v from jsonb_each(p_answers->'_t') as z(k,v)
          where k ~ '^(0|[1-9][0-9]{0,3})$' and k::int < n and jsonb_typeof(v) = 'number' limit 400) e;
  end if;

  insert into results(student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers,late,client_id,times,created_at)
  values (p_sess.student_id,p_sess.test_id,x.title,c*x.correct_marks - w*x.wrong_marks,n*x.correct_marks,c,w,sk,used,clean,
          p_t > p_sess.ends_at + 120000, left(p_client_id, 80), tm, to_timestamp(p_t / 1000.0))
  returning * into r;

  update sessions set submitted = true where id = p_sess.id;

  return r;
end $$;
revoke all on function cbt_private.grade_session(cbt_private.sessions, jsonb, text, bigint) from public, anon, authenticated;

-- ---------- cbt_start (v110): a practice question's key only once its answer is locked ----------
create or replace function public.cbt_start(p_mobile text, p_code text, p_device text, p_test uuid)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $function$
declare
  a jsonb; sid uuid; t bigint := now_ms();
  x record; sess record; qs jsonb; allowed boolean; lg text; other sessions%rowtype;
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;

  -- v110: attempts of this student whose time is over (any test) are closed first, so they never block a new start
  begin
    perform autosubmit(sid, null);
  exception when others then null;   -- a broken old attempt must never stop a new start (its answers stay in sessions)
  end;
  update sessions set submitted = true where student_id = sid and not submitted and ends_at < t - 120000;

  select * into other from sessions where student_id = sid and not submitted and ends_at >= t - 120000 limit 1;
  if found and other.device <> '' and other.device <> p_device then
    return jsonb_build_object('ok',false,'error','running_elsewhere','test_id',other.test_id,'ends_at',other.ends_at,'now',t);
  end if;
  if found and other.test_id <> p_test then
    return jsonb_build_object('ok',false,'error','other_open','test_id',other.test_id,'ends_at',other.ends_at,'now',t,
      'title',(select title from tests where id = other.test_id));
  end if;

  select tt.*, sr.is_free as s_free, sr.active as s_active into x
  from tests tt join series sr on sr.id = tt.series_id where tt.id = p_test;
  if not found or not x.active or not x.s_active then
    return jsonb_build_object('ok',false,'error','not_found');
  end if;

  allowed := x.s_free or x.free_preview or x.id = cbt_private.first_test(x.series_id)
             or exists(select 1 from series_access ac where ac.student_id = sid and ac.series_id = x.series_id);
  if not allowed then return jsonb_build_object('ok',false,'error','locked'); end if;

  if x.closes_at is not null and x.result_at is not null and t > x.closes_at and t < x.result_at
     and not exists(select 1 from sessions where student_id = sid and test_id = p_test and not submitted and ends_at > t) then
    return jsonb_build_object('ok',false,'error','closed','closes_at',x.closes_at,'result_at',x.result_at,'now',t);
  end if;

  if x.opens_at is not null and t < x.opens_at
     and not exists(select 1 from sessions where student_id = sid and test_id = p_test and not submitted) then
    return jsonb_build_object('ok',false,'error','not_open','opens_at',x.opens_at,'now',t);
  end if;

  select * into sess from sessions where student_id = sid and test_id = p_test and not submitted;
  if not found and not x.practice and coalesce(x.result_at, x.closes_at) is not null
     and t < coalesce(x.result_at, x.closes_at)
     and exists(select 1 from results where student_id = sid and test_id = p_test) then
    return jsonb_build_object('ok',false,'error','attempted','result_at',coalesce(x.result_at, x.closes_at),'now',t);
  end if;
  if not found then
    if not rate_ok(sid, 'start', 30) then return jsonb_build_object('ok',false,'error','busy'); end if;
    begin
      insert into sessions(student_id,test_id,started_at,ends_at,lang,device)
      values (sid,p_test,t,
              case when x.closes_at is not null and t < x.closes_at then least(t + x.duration::bigint*60000, x.closes_at)
                   else t + x.duration::bigint*60000 end,lang_for(sid,p_test),p_device) returning * into sess;
    exception when unique_violation then
      -- another start of this student won a race (two taps, two phones): never a database error
      select * into other from sessions where student_id = sid and not submitted limit 1;
      return jsonb_build_object('ok',false,'error',
        case when other.device <> '' and other.device <> p_device then 'running_elsewhere' else 'other_open' end,
        'test_id',other.test_id,'ends_at',other.ends_at,'now',t,'title',(select title from tests where id = other.test_id));
    end;
  end if;

  -- v120: the key of a practice question only when this attempt already locked its answer (cbt_check)
  select jsonb_agg(case when x.practice and coalesce(x.result_at, x.closes_at, 0) <= t
                          and coalesce(sess.locked, '{}'::jsonb) ? (e.n - 1)::text
      then jsonb_build_object('q',e.v->'q','options',e.v->'options','img',e.v->'img','oimg',e.v->'oimg','sec',e.v->'sec',
             'answer',e.v->'answer','explanation',coalesce(e.v->'explanation','""'::jsonb),'eimg',e.v->'eimg')
      else jsonb_build_object('q',e.v->'q','options',e.v->'options','img',e.v->'img','oimg',e.v->'oimg','sec',e.v->'sec') end order by e.n)
  into qs from jsonb_array_elements(x.data) with ordinality as e(v,n);

  lg := case when sess.lang = 'hi' and exists(select 1 from test_hi h where h.test_id = p_test
                and jsonb_array_length(h.data) = jsonb_array_length(coalesce(qs,'[]'::jsonb))) then 'hi' else 'en' end;
  qs := qs_lang(qs, p_test, lg);

  return jsonb_build_object('ok',true,'now',t,
    'session',jsonb_build_object('id',sess.id,'started_at',sess.started_at,'ends_at',sess.ends_at,'lang',lg)
              || case when x.practice then jsonb_build_object('locked',coalesce(sess.locked,'{}'::jsonb)) else '{}'::jsonb end,   -- v120
    'test',jsonb_build_object('id',x.id,'title',x.title,'duration',x.duration,'correct',x.correct_marks,
            'wrong',x.wrong_marks,'lock_back',x.lock_back,'practice',x.practice,'lang',lg,'questions',coalesce(qs,'[]'::jsonb)));
end $function$;
revoke all on function public.cbt_start(text, text, text, uuid) from public, authenticated;
grant execute on function public.cbt_start(text, text, text, uuid) to anon;

-- ---------- cbt_check: lock one practice answer, then get its key and solution ----------
create or replace function public.cbt_check(p_mobile text, p_code text, p_device text, p_test uuid, p_q int, p_choice int)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; t bigint := now_ms(); sess cbt_private.sessions%rowtype; x record; k text; v jsonb;
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if p_q is null or p_q < 0 or p_choice is null or p_choice not between 0 and 3 then
    return jsonb_build_object('ok',false,'error','bad_request');
  end if;
  -- the same row lock as cbt_save / cbt_submit, so a check and a submit never cross
  select * into sess from sessions where student_id = sid and test_id = p_test and not submitted for update;
  if not found then return jsonb_build_object('ok',false,'error','no_session'); end if;
  if sess.device <> '' and sess.device <> p_device then
    return jsonb_build_object('ok',false,'error','running_elsewhere');
  end if;
  if t > sess.ends_at + 120000 then return jsonb_build_object('ok',false,'error','over'); end if;
  select practice, result_at, closes_at, data into x from tests where id = p_test;
  -- only a practice test whose key is open now; every other test shows its key in the result only
  if not found or not x.practice or coalesce(x.result_at, x.closes_at, 0) > t then
    return jsonb_build_object('ok',false,'error','hidden');
  end if;
  if p_q >= jsonb_array_length(x.data) then return jsonb_build_object('ok',false,'error','bad_request'); end if;

  k := p_q::text;
  if not (sess.locked ? k) then   -- the first choice is locked for good; later calls only read it
    update sessions set locked = locked || jsonb_build_object(k, p_choice),
                        answers = coalesce(answers, '{}'::jsonb) || jsonb_build_object(k, p_choice)
     where id = sess.id returning * into sess;
  end if;

  v := x.data->p_q;
  v := jsonb_build_object('answer',v->'answer','explanation',coalesce(v->'explanation','""'::jsonb),'eimg',v->'eimg');
  if sess.lang = 'hi' then
    v := coalesce((select q_hi(v, hd.data->p_q) from test_hi hd
                    where hd.test_id = p_test and jsonb_array_length(hd.data) = jsonb_array_length(x.data)), v);
  end if;
  return jsonb_build_object('ok',true,'q',p_q,'choice',(sess.locked->>k)::int) || v;
end $$;
revoke all on function public.cbt_check(text, text, text, uuid, int, int) from public, authenticated;
grant execute on function public.cbt_check(text, text, text, uuid, int, int) to anon;

notify pgrst, 'reload schema';
select 'v120 installed: a practice answer key is given only after the answer is locked (cbt_check)' as status;
