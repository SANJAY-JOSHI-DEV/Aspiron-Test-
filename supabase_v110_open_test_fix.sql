-- =====================================================================
--  v110: fix for v107 "one open test per account": a student could be locked out of every test.
--
--  The bug (v107): only one open (not submitted) attempt per student is allowed (index sessions_one_open). But an
--  attempt whose time ran out stayed "open" for ever when the phone never saved an answer to the server (the student
--  opened a test and closed the app, lost the internet, or the phone died). cbt_start then tried to start the next
--  test, hit the index and failed with a database error, every time, for every test. The app showed "No connection".
--  Starting a second test while the first one was still running on the same phone failed the same way.
--
--  Now cbt_start:
--    • first closes this student's attempts whose time is over (any test): attempts with saved answers are graded
--      as before (autosubmit), the rest are closed (the same as cbt_start already did for the same test)
--    • a running attempt of ANOTHER test on the same phone → 'other_open' with that test's id, title and end time
--      (the app says which test to finish first); on another phone → 'running_elsewhere' as before
--    • never shows a database error: if two starts race, the loser gets 'other_open' / 'running_elsewhere'
--  Everything else in cbt_start is the same as v107. Re-running this file is safe.
--
--  Run ONCE in Supabase → SQL Editor → New query → paste → Run, after v107 (one device). Nothing after it.
--  Then run supabase_check_installed.sql (row 51).
-- =====================================================================
do $$ begin
  if to_regclass('cbt_private.sessions_one_open') is null then
    raise exception 'Run supabase_v107_one_device.sql first.';
  end if;
end $$;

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

  select jsonb_agg(case when x.practice and coalesce(x.result_at, x.closes_at, 0) <= t
      then jsonb_build_object('q',e.v->'q','options',e.v->'options','img',e.v->'img','oimg',e.v->'oimg','sec',e.v->'sec',
             'answer',e.v->'answer','explanation',coalesce(e.v->'explanation','""'::jsonb),'eimg',e.v->'eimg')
      else jsonb_build_object('q',e.v->'q','options',e.v->'options','img',e.v->'img','oimg',e.v->'oimg','sec',e.v->'sec') end order by e.n)
  into qs from jsonb_array_elements(x.data) with ordinality as e(v,n);

  lg := case when sess.lang = 'hi' and exists(select 1 from test_hi h where h.test_id = p_test
                and jsonb_array_length(h.data) = jsonb_array_length(coalesce(qs,'[]'::jsonb))) then 'hi' else 'en' end;
  qs := qs_lang(qs, p_test, lg);

  return jsonb_build_object('ok',true,'now',t,
    'session',jsonb_build_object('id',sess.id,'started_at',sess.started_at,'ends_at',sess.ends_at,'lang',lg),
    'test',jsonb_build_object('id',x.id,'title',x.title,'duration',x.duration,'correct',x.correct_marks,
            'wrong',x.wrong_marks,'lock_back',x.lock_back,'practice',x.practice,'lang',lg,'questions',coalesce(qs,'[]'::jsonb)));
end $function$;
revoke all on function public.cbt_start(text, text, text, uuid) from public, authenticated;
grant execute on function public.cbt_start(text, text, text, uuid) to anon;

notify pgrst, 'reload schema';
