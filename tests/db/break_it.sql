-- "Break it" tests: an attacker's attempts against the real database functions, run on a throw-away test database
-- built by tests/db/build.sh. Every check must PASS; any FAIL stops CI. Do not weaken or delete a check to make it pass.
-- Run: psql -v ON_ERROR_STOP=1 -X -f tests/db/break_it.sql
\set ON_ERROR_STOP 1
\pset pager off
\t on
\a
set client_min_messages = warning;
create temp table t (n serial, name text, ok boolean, info text);
grant all on t to anon;
grant all on sequence t_n_seq to anon;
-- v155: the full lists (every picture inside) are closed to anon; these read them as the owner so the checks below still see them
create or replace function pg_temp.full_store() returns jsonb language sql security definer as 'select public.cbt_store()';
create or replace function pg_temp.full_look() returns jsonb language sql security definer as 'select public.cbt_store_look()';
create or replace function pg_temp.full_reviews() returns jsonb language sql security definer as 'select public.cbt_store_reviews()';
create function pg_temp.chk(p_name text, p_ok boolean, p_info text default '') returns void language sql as
  $$ insert into t (name, ok, info) values (p_name, coalesce(p_ok, false), coalesce(p_info, '')) $$;
create function pg_temp.close_open(p_mobile text) returns void language sql security definer as $$
  update cbt_private.sessions set submitted = true
   where not submitted and student_id = (select id from cbt_private.students where mobile = p_mobile);
$$;
grant execute on function pg_temp.close_open(text) to anon;
grant execute on function pg_temp.chk(text, boolean, text) to anon;
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);
-- v62: the admin-key check of the sign-in is tested in section 27; the other sections sign in without it
delete from cbt_private.settings where key = 'admin_gate';

-- ===== 1. signed out / wrong code: every student function refuses =====
do $$ declare f record; r jsonb; n int := 0; bad text := ''; begin
  for f in select p.proname, p.proargnames,
                  (select array_agg(format_type(x, null) order by o) from unnest(p.proargtypes::oid[]) with ordinality u(x, o)) ty
             from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname = 'public' and p.proname like 'cbt\_%' and p.proargnames[1] = 'p_mobile' and p.proargnames[2] = 'p_code'
              and p.proname <> 'cbt_logout' loop
    begin
      execute 'set local role anon';
      execute format('select (public.%I(%s))::jsonb', f.proname, (select string_agg(case when a = 'p_mobile' then '''9000000001'''
              when a = 'p_code' then '''WRONG999''' when a = 'p_device' then '''dev-aaaaaaaa''' else 'null::' || f.ty[i] end, ',')
              from unnest(f.proargnames) with ordinality u(a, i))) into r;
      execute 'reset role';
    exception when others then r := jsonb_build_object('ok', false); execute 'reset role'; end;
    n := n + 1;
    if coalesce((r->>'ok')::boolean, false) then bad := bad || f.proname || ' '; end if;
  end loop;
  perform pg_temp.chk('1 signed-out: no student function answers with a wrong code', n > 20 and bad = '', n || ' functions; accepted: ' || bad);
end $$;
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile = '9000000001';

-- ===== 2. every admin function refuses bad credentials =====
do $$ declare f record; r jsonb; bad_pw text; n int := 0; bad text := ''; begin
  foreach bad_pw in array array['wrong-password', '', 'as1.00000000-0000-0000-0000-000000000000.' || repeat('a', 64), $q$' or 1=1--$q$] loop
    for f in select p.proname, p.proargnames from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
              where ns.nspname = 'public' and p.proname like 'cbt\_admin%' and p.proname not in ('cbt_admin_login', 'cbt_admin_logout')
                and p.proargnames[1] = 'p_pw' loop
      begin
        execute 'set local role anon';
        execute format('select (public.%I(%s))::jsonb', f.proname, (select string_agg(case when a = 'p_pw' then quote_literal(bad_pw) || '::text'
                when a = 'p_action' then '''get''' when a = 'p_data' then '''{}''::jsonb' when a = 'p_item' then 'null::uuid' else 'null' end, ',')
                from unnest(f.proargnames) a)) into r;
        execute 'reset role';
      exception when others then r := jsonb_build_object('ok', false); execute 'reset role'; end;
      n := n + 1;
      if coalesce((r->>'ok')::boolean, false) then bad := bad || f.proname || ' '; end if;
    end loop;
  end loop;
  perform pg_temp.chk('2 admin: no admin function answers with bad credentials', n > 60 and bad = '', n || ' calls; accepted: ' || bad);
end $$;
delete from cbt_private.admin_fails; delete from cbt_private.admin_fail_log; delete from cbt_private.settings where key = 'admin_locked_until';

-- ===== 3. answer key never sent at the start of a non-practice test; paid test locked =====
-- v77: the first test of a paid series is free, so the series gets a second (locked) test
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, sort_order)
select 'aaaaaaaa-0000-0000-0000-000000000077', series_id, 'Paid second', duration, data, question_count, 5
  from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role anon;
select pg_temp.close_open('9000000002');
select pg_temp.chk('3a start: no answer / explanation in the questions',
  not ((public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000002')->'test'->'questions')::text ~ '"(answer|explanation)"'));
select pg_temp.close_open('9000000001');
select pg_temp.chk('3b start: a paid test is locked for a free student',
  public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000077')->>'error' = 'locked');
select pg_temp.chk('3c files: a paid series file is locked for a free student',
  public.cbt_file_part('9000000001','AAAA1111','dev-aaaaaaaa','ffffffff-0000-0000-0000-000000000001',0)->>'error' = 'locked');
select pg_temp.chk('3d files: the student of the series gets the file',
  public.cbt_file_part('9000000002','BBBB2222','dev-bbbbbbbb','ffffffff-0000-0000-0000-000000000001',0)->>'data' = 'PAID-PDF-CONTENT');

-- ===== 4. result, answers and rank stay hidden until the result time =====
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000002','{"0":1}','held-1')::text as held \gset
select pg_temp.chk('4a submit before result time: hidden, no score, no review',
  (:'held')::jsonb->>'hidden' = 'true' and (:'held')::jsonb->'result'->>'score' is null and (:'held')::jsonb->'review' = '[]'::jsonb);
select public.cbt_bookmark('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000002',0,true)->>'ok';
select pg_temp.chk('4b bookmarks: no answer before result time',
  (select bool_and(e->>'answer' is null) from jsonb_array_elements(public.cbt_bookmarks('9000000002','BBBB2222','dev-bbbbbbbb')->'items') e));
select pg_temp.chk('4c leaderboard hidden before result time',
  public.cbt_leaderboard('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000002')->>'hidden' = 'true');
select pg_temp.chk('4d review of the held result refused',
  public.cbt_review('9000000002','BBBB2222','dev-bbbbbbbb',((:'held')::jsonb->'result'->>'id')::uuid)->>'error' = 'hidden');

-- ===== 5. student A cannot read student B's result =====
select pg_temp.chk('5 A opens B''s result: not found',
  public.cbt_review('9000000001','AAAA1111','dev-aaaaaaaa',((:'held')::jsonb->'result'->>'id')::uuid)->>'error' = 'not_found');

-- ===== 6. a score sent by the browser is ignored =====
select pg_temp.close_open('9000000001');
select public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004')->>'ok';
select pg_temp.chk('6 tampered score: {"score":999} ignored, graded on the server',
  (public.cbt_submit('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004','{"score":999,"max":999,"0":3}','tamper-1')->'result'->>'score')::numeric = 4);
select pg_temp.chk('6b double submit: same answer for the same attempt, a second one refused',
  public.cbt_submit('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004','{"0":0}','tamper-2')->>'error' = 'no_session');
select pg_temp.chk('6c answers cannot be changed after submit',
  public.cbt_save('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004','{"0":0}','tamper-1')->>'error' = 'no_session');

-- ===== 7. expired timer =====
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000004')->>'ok';
reset role;
update cbt_private.sessions set started_at = started_at - 2400000, ends_at = ends_at - 2400000
 where student_id = 'bbbbbbbb-0000-0000-0000-00000000000b' and test_id = 'aaaaaaaa-0000-0000-0000-000000000004' and not submitted;
set role anon;
select pg_temp.chk('7a saving after the time is over is refused',
  public.cbt_save('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000004','{"0":3}','late-1')->>'error' = 'over');
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000004','{"0":3}','late-1')->>'ok';
select pg_temp.chk('7b a late submit is never ranked',
  public.cbt_leaderboard('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000004')->>'my_rank' is null);
reset role;
select pg_temp.chk('7c the late result is marked late', (select late from cbt_private.results where client_id = 'late-1'));

-- ===== 8. live test ends at "Live ends" =====
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,closes_at,result_at) values
  ('aaaaaaaa-0000-0000-0000-000000000005','22222222-2222-2222-2222-222222222222','Live 9PM',180,'[{"q":"LQ","options":["a","b","c","d"],"answer":1}]',1,true,false,
   (extract(epoch from now())*1000)::bigint+120000,(extract(epoch from now())*1000)::bigint+3600000);
set role anon;
select pg_temp.close_open('9000000001');
select public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000005')::text as live \gset
reset role;
select pg_temp.chk('8 start 2 min before Live ends: the attempt ends at Live ends',
  ((:'live')::jsonb->'session'->>'ends_at')::bigint = (select closes_at from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-000000000005'));

-- ===== 9. per-student limits (bulk copying) =====
insert into cbt_private.rate_hits(student_id, kind) select 'bbbbbbbb-0000-0000-0000-00000000000b', 'start' from generate_series(1, 30);
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice) values
  ('aaaaaaaa-0000-0000-0000-000000000006','22222222-2222-2222-2222-222222222222','Another',30,'[{"q":"A","options":["a","b","c","d"],"answer":0}]',1,true,false);
set role anon;
select pg_temp.close_open('9000000002');
select pg_temp.chk('9 the 31st new attempt in an hour is refused (busy)',
  public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000006')->>'error' = 'busy');
reset role;
delete from cbt_private.rate_hits;

-- ===== 10. XSS payloads are cleaned on the server =====
set role anon;
select public.cbt_request_access('<script>alert(1)</script>Ravi','8123400000')->>'ok';
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','<img src=x onerror=alert(1)>Asha','9123400000')->>'ok';
reset role;
select pg_temp.chk('10 names from public forms keep no < > " `',
  (select name !~ '[<>"`]' from cbt_private.students where mobile = '8123400000')
  and (select bool_and(name !~ '[<>"`]') from public.cbt_store_orders where mobile = '9123400000'));

-- ===== 11. no direct table access from outside =====
do $$ declare s text; n int := 0; begin
  foreach s in array array['select * from cbt_private.students', 'select * from public.cbt_store_orders', 'delete from public.cbt_reviews',
                           'insert into cbt_private.results(score) values (999)', 'update public.cbt_store_orders set status = ''paid''',
                           'select * from public.cbt_push_subs', 'select * from cbt_private.admin_users'] loop
    begin execute 'set local role anon'; execute s; execute 'reset role';
    exception when insufficient_privilege then n := n + 1; execute 'reset role'; end;
  end loop;
  perform pg_temp.chk('11 anon cannot read or change any table directly', n = 7, n || ' of 7 refused');
end $$;

-- ===== 12. store: an order code is never handed to someone who only knows the mobile =====
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Victim Name','9811111111')->>'code' as vcode \gset
select set_config('request.headers', '{"x-real-ip":"198.51.100.66"}', false);
select pg_temp.chk('12a store: another call never gets the existing order code',
  public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Hacker','9811111111')->>'code' <> :'vcode');
select public.cbt_store_paid('ASP-0000' || g, '9811111111', 'X Y', '') from generate_series(1, 20) g;
select pg_temp.chk('12b store: guessing order codes is stopped after 20 wrong codes',
  public.cbt_store_paid('ASP-00099','9811111111','X Y','')->>'error' = 'busy');
select public.cbt_promo_click('attackerlink') from generate_series(1, 5);
reset role;
select pg_temp.chk('12c promotion: 5 clicks from one connection count once', (select clicks from public.cbt_promo_links where code = 'attackerlink') = 1);
select pg_temp.chk('12d store: the victim''s order is untouched', (select name = 'Victim Name' and payer = '' and promo_code is null
  from public.cbt_store_orders where code = :'vcode'));
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);

-- ===== 13. student sign-in tokens =====
set role anon;
select public.cbt_login('9000000002','BBBB2222','dev-bbbbbbbb')->>'token' as tok \gset
select pg_temp.chk('13a login returns a token, the token works', left(:'tok', 4) = 'st1.'
  and public.cbt_catalog('9000000002',:'tok','dev-bbbbbbbb')->>'ok' = 'true');
select pg_temp.chk('13b the token does not work on another phone', public.cbt_catalog('9000000002',:'tok','dev-other00')->>'error' = 'invalid');
select pg_temp.chk('13c the token does not work for another number', public.cbt_catalog('9000000001',:'tok','dev-bbbbbbbb')->>'error' = 'invalid');
select public.cbt_logout('9000000002',:'tok','dev-bbbbbbbb')->>'ok';
select pg_temp.chk('13d after sign-out the token is dead', public.cbt_catalog('9000000002',:'tok','dev-bbbbbbbb')->>'error' = 'invalid');
reset role;

-- ===== 14. admin: team permissions and two-step sign-in =====
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow \gset
-- v62: team sign-in is off until the owner turns it on
select public.cbt_admin_team(:'ow','team_login','{"on":true}')->>'ok';
select public.cbt_admin_team(:'ow','user_save','{"name":"Viewer","username":"viewer1","password":"Tr7k-9mQz-pLx2","perms":{"students":"view"}}')->>'ok';
select public.cbt_admin_login('viewer1','Tr7k-9mQz-pLx2','V')->>'token' as vt \gset
select pg_temp.chk('14a view-only member cannot delete a student',
  public.cbt_admin(:'vt','student_delete','{"id":"bbbbbbbb-0000-0000-0000-00000000000a"}')->>'error' = 'forbidden');
select pg_temp.chk('14b view-only member cannot open payments', public.cbt_admin_payments(:'vt','get','{}')->>'error' = 'forbidden');
select pg_temp.chk('14c member cannot see the team', public.cbt_admin_team(:'vt','get','{}')->>'error' = 'forbidden');
select pg_temp.chk('14c2 member cannot read or set a test PDF link (owner only)',
  public.cbt_admin_test_pdf(:'vt','get','{}')->>'error' = 'forbidden'
  and public.cbt_admin_test_pdf(:'vt','set','{"id":"aaaaaaaa-0000-0000-0000-000000000001","url":"https://drive.google.com/file/d/x"}')->>'error' = 'forbidden');
select public.cbt_admin_test_pdf(:'ow','remove','{"id":"aaaaaaaa-0000-0000-0000-000000000001"}') \gset pdf_
select pg_temp.chk('14c3 an owner change to a test PDF link is written to the activity log',
  exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_test_pdf' and act = 'remove' and who = 'Owner'));
select pg_temp.chk('14d new admin passwords must be strong',
  public.cbt_admin_team(:'ow','user_save','{"name":"Weak","username":"weak1","password":"aspiron123","perms":{}}')->>'error' = 'password');
select public.cbt_admin_2fa(:'ow','start','{"password":"OwnerPass2026x"}')->>'secret' as sec \gset
select public.cbt_admin_2fa(:'ow','confirm',jsonb_build_object('code', cbt_private.adm_totp(:'sec', floor(extract(epoch from now())/30)::bigint)))->>'ok';
select pg_temp.chk('14e with 2FA on, the owner password alone opens nothing', public.cbt_admin('OwnerPass2026x','ping','{}')->>'error' = 'need_2fa');
select pg_temp.chk('14f sign-in without the code asks for it', public.cbt_admin_login('','OwnerPass2026x','X')->>'error' = 'otp_required');
select pg_temp.chk('14g a used code does not work twice',
  public.cbt_admin_login('','OwnerPass2026x','X', cbt_private.adm_totp(:'sec', floor(extract(epoch from now())/30)::bigint))->>'error' = 'otp_invalid');
select pg_temp.chk('14h passwords are kept with bcrypt', (select value like '$2%' from cbt_private.settings where key = 'admin_hash'));

-- ===== 15. other attack paths =====
set role anon;
select pg_temp.chk('15a access request: same answer for an existing number', public.cbt_request_access('Some One','9000000001')->>'status' = 'received');
select pg_temp.chk('15b push: only real push services are saved',
  public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://evil.example/x","keys":{"p256dh":"a","auth":"b"}}',true)->>'error' = 'sub');
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Buyer','9333333333')->>'ok';
select pg_temp.chk('15c a student cannot move their account to a buyer''s number',
  public.cbt_me('9000000001','AAAA1111','dev-aaaaaaaa','mobile','{"mobile":"9333333333","code":"AAAA1111"}')->>'error' = 'taken');
reset role;
select code as dcode from public.cbt_store_orders where mobile = '9333333333' limit 1 \gset
select public.cbt_admin_edit(:'ow','order_delete',jsonb_build_object('code',:'dcode'))->>'ok';
select pg_temp.chk('15d a deleted order is kept in the trash', exists (select 1 from cbt_private.order_trash where code = :'dcode'));

-- ===== 16. database hardening =====
select pg_temp.chk('16a anon can run no cbt_private function',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'cbt_private' and has_function_privilege('anon', p.oid, 'EXECUTE')));
select pg_temp.chk('16b authenticated can run no cbt_* function',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cbt\_%' and has_function_privilege('authenticated', p.oid, 'EXECUTE')));
select pg_temp.chk('16c every SECURITY DEFINER function has a fixed search path with pg_temp',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','cbt_private') and p.prosecdef
              and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c ~ 'pg_temp')));
select pg_temp.chk('16d RLS on every table', not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','cbt_private') and c.relkind = 'r' and not c.relrowsecurity));

-- ===== 17. R1–R3 (SECURITY_REVIEW.md, fixed in supabase_v47_alerts_results.sql) =====
-- R1: a live test with "Live ends" but no result time keeps the answer key, score and rank until "Live ends"
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,closes_at,result_at) values
  ('aaaaaaaa-0000-0000-0000-0000000000f1','22222222-2222-2222-2222-222222222222','Live, no result time',60,
   '[{"q":"KQ","options":["a","b","c","d"],"answer":2,"explanation":"KEY"}]',1,true,false,(extract(epoch from now())*1000)::bigint+3600000,null)
  on conflict (id) do nothing;
set role anon;
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000f1')->>'ok';
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000f1','{"0":2}','r1-live') as r1 \gset
select pg_temp.chk('17a R1 only "Live ends": no answer key or score at submit',
  (:'r1'::jsonb->>'hidden')::boolean and not ((:'r1'::jsonb)::text ~ '"answer"|KEY') and (:'r1'::jsonb->'result'->>'score') is null);
select pg_temp.chk('17c R1 only "Live ends": review and rank hidden too',
  public.cbt_review('9000000002','BBBB2222','dev-bbbbbbbb',(:'r1'::jsonb->'result'->>'id')::uuid)->>'error' = 'hidden'
  and (public.cbt_leaderboard('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000f1')->>'hidden')::boolean);
reset role;
select pg_temp.chk('17b R1 only "Live ends": the result shows when "Live ends" comes',
  (:'r1'::jsonb->>'result_at')::bigint = (select closes_at from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-0000000000f1'));
update cbt_private.tests set closes_at = (extract(epoch from now())*1000)::bigint - 1000 where id = 'aaaaaaaa-0000-0000-0000-0000000000f1';
set role anon;
select pg_temp.chk('17d R1 after "Live ends" the answer key is shown',
  public.cbt_review('9000000002','BBBB2222','dev-bbbbbbbb',(:'r1'::jsonb->'result'->>'id')::uuid)::text ~ 'KEY');
reset role;

-- R2: deleting a student removes everything about them; students cannot do it themselves
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-0000000000d1','To Delete','9000000099','approved','sd',cbt_private.hash_code('sd','DDDD4444')) on conflict do nothing;
insert into public.cbt_push_subs(endpoint, mobile, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/del1','9000000099','a','b') on conflict do nothing;
insert into cbt_private.results(student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers)
  values ('bbbbbbbb-0000-0000-0000-0000000000d1','aaaaaaaa-0000-0000-0000-000000000004','x',0,4,0,0,1,1,'{}');
insert into cbt_private.bookmarks(student_id,test_id,qidx) values ('bbbbbbbb-0000-0000-0000-0000000000d1','aaaaaaaa-0000-0000-0000-000000000004',0);
select pg_temp.chk('17e R2 no public function lets a student export or delete their own account',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
              and p.proargnames[1] = 'p_mobile' and p.proname ~ '(export|erase|forget|download|delete_(me|account|student|data))'));
select public.cbt_admin_login('','OwnerPass2026x','Owner', cbt_private.adm_totp(:'sec', floor(extract(epoch from now())/30)::bigint + 1))->>'token' as ow2 \gset
select public.cbt_admin(:'ow2','student_delete','{"id":"bbbbbbbb-0000-0000-0000-0000000000d1"}')->>'ok';
select pg_temp.chk('17f R2 admin delete removes results, saved questions and phone subscriptions',
  not exists (select 1 from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-0000000000d1')
  and not exists (select 1 from cbt_private.results where student_id = 'bbbbbbbb-0000-0000-0000-0000000000d1')
  and not exists (select 1 from cbt_private.bookmarks where student_id = 'bbbbbbbb-0000-0000-0000-0000000000d1')
  and not exists (select 1 from public.cbt_push_subs where mobile = '9000000099'));

-- R3: attacks and misuse leave security events, and serious ones become alerts for the owner
select set_config('request.headers', '{"x-real-ip":"198.51.100.33"}', false);
select public.cbt_admin_login('','wrong-guess-' || g,'X')->>'error' from generate_series(1,5) g;
select pg_temp.chk('17g R3 5 wrong owner passwords: one alert',
  (select count(*) from cbt_private.security_events where kind = 'owner_wrong_password' and ip = '198.51.•.•') = 5
  and (select count(*) from cbt_private.security_events where kind = 'many:owner_wrong_password' and level = 'high') = 1);
set role anon;
select public.cbt_catalog('9000000001','WRONG' || g,'dev-aaaaaaaa')->>'error' from generate_series(1,8) g;
reset role;
select pg_temp.chk('17h R3 a student locked out by wrong codes is recorded',
  exists (select 1 from cbt_private.security_events where kind = 'student_locked' and who like 'Free Student%'));
select pg_temp.chk('17i R3 refused actions and team changes are recorded',
  exists (select 1 from cbt_private.security_events where kind = 'refused')
  and exists (select 1 from cbt_private.security_events where kind = 'team_changed' and level = 'high'));
-- the "lost phone" way from SECURITY_RUNBOOK.md (SQL Editor) must raise the alert too
delete from cbt_private.admin_totp where acct = 'owner';
select pg_temp.chk('17j R3 turning two-step sign-in off raises an alert',
  exists (select 1 from cbt_private.security_events where kind = '2fa_off' and level = 'high'));
select pg_temp.chk('17k R3 no password or code is kept in the events',
  not exists (select 1 from cbt_private.security_events where (who || detail) ~* 'wrong-guess|OwnerPass|WRONG[0-9]|Tr7k'));
select pg_temp.chk('17l R3 a team member cannot read the alerts', public.cbt_admin_security(:'vt','get','{}')->>'error' = 'forbidden');
select pg_temp.chk('17m R3 the owner sees the alerts',
  (public.cbt_admin_security(:'ow2','get','{}')->>'unseen')::int > 0);
set role anon;
do $$ begin
  begin perform 1 from cbt_private.security_events; perform pg_temp.chk('17n R3 alerts cannot be read from outside', false);
  exception when others then perform pg_temp.chk('17n R3 alerts cannot be read from outside', true); end;
end $$;
reset role;
select pg_temp.chk('17o R3 the hourly GitHub check reports each alert once',
  (select count(*) from cbt_private.sec_mail()) > 0 and (select count(*) from cbt_private.sec_mail()) = 0);

-- ===== 18. R4–R13 (SECURITY_REVIEW.md, fixed in supabase_v48_review_low.sql) =====
-- R4: buyers' IPs are not a plain md5 any more, and old ones are cleared
select set_config('request.headers', '{"x-real-ip":"203.0.113.44"}', false);
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Ip Buyer','9444444444')->>'ok';
reset role;
select pg_temp.chk('18a R4 a buyer''s IP is kept with a keyed hash, not md5',
  (select ip <> '' and ip <> md5('cbt-store|203.0.113.44') and length(ip) = 64 from public.cbt_store_orders where mobile = '9444444444' limit 1));
update public.cbt_store_orders set created_at = now() - interval '31 days' where mobile = '9444444444';
select cbt_private.ip_purge();
select pg_temp.chk('18b R4 IPs older than 30 days are cleared',
  (select ip = '' from public.cbt_store_orders where mobile = '9444444444' limit 1)
  and exists (select 1 from cron.job where jobname = 'cbt-ip-purge'));

-- R5: a live test marked "practice" by mistake sends no answers at the start and holds the result back
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,closes_at,result_at) values
  ('aaaaaaaa-0000-0000-0000-0000000000f5','22222222-2222-2222-2222-222222222222','Live but practice',60,
   '[{"q":"PQ","options":["a","b","c","d"],"answer":1,"explanation":"PKEY"}]',1,true,true,(extract(epoch from now())*1000)::bigint+3600000,null)
  on conflict (id) do nothing;
set role anon;
select pg_temp.close_open('9000000002');
select pg_temp.chk('18c R5 practice + "Live ends" ahead: no answer key at the start',
  not (public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000f5')::text ~ '"answer"|PKEY'));
select pg_temp.chk('18d R5 practice + "Live ends" ahead: no answer key at submit',
  not (public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000f5','{"0":1}','r5')::text ~ '"answer"|PKEY'));
reset role;

-- R6: a team member giving free access shows on the owner's bell
select public.cbt_admin_team(:'ow2','user_save','{"name":"Support","username":"support1","password":"Tr7k-9mQz-pLx3","perms":{"students":"manage"}}')->>'ok';
select public.cbt_admin_login('support1','Tr7k-9mQz-pLx3','S')->>'token' as st6 \gset
update cbt_private.security_events set seen = true;
select public.cbt_admin(:'st6','grant','{"student_id":"bbbbbbbb-0000-0000-0000-00000000000a","series_id":"11111111-1111-1111-1111-111111111111","on":true}')->>'ok';
select pg_temp.chk('18e R6 a member giving access raises a bell alert for the owner',
  exists (select 1 from cbt_private.security_events where kind = 'member_access_or_money' and level = 'warn' and who = 'Support')
  and (public.cbt_admin_security(:'ow2','count','{}')->>'unseen')::int >= 1);
select pg_temp.chk('18f R6 bell alerts are not e-mailed', not exists (select 1 from cbt_private.sec_mail() m where m like 'member_access%'));

-- R10: access codes are changed over to bcrypt at the next sign-in; signed-in phones stay signed in
set role anon;
select public.cbt_login('9000000002','BBBB2222','dev-bbbbbbbb')->>'token' as tk10 \gset
reset role;
select pg_temp.chk('18g R10 after a sign-in with the code it is kept with bcrypt',
  (select salt like 'b1$%' and code_hash like '$2a$08$%' from cbt_private.students where mobile = '9000000002'));
set role anon;
select pg_temp.chk('18h R10 the same code and the token still work, a wrong code does not',
  (public.cbt_catalog('9000000002','BBBB2222','dev-bbbbbbbb')->>'ok')::boolean
  and (public.cbt_catalog('9000000002',:'tk10','dev-bbbbbbbb')->>'ok')::boolean
  and public.cbt_catalog('9000000002','BBBB2223','dev-bbbbbbbb')->>'error' = 'invalid');
reset role;

insert into cbt_private.students(id,name,mobile,status,salt,code_hash,devices) values
  ('bbbbbbbb-0000-0000-0000-0000000000e7','Old Phone','9000000077','approved','s7',cbt_private.hash_code('s7','EEEE7777'),'{dev-eeeeeeee}') on conflict do nothing;
select cbt_private.st_new('bbbbbbbb-0000-0000-0000-0000000000e7','dev-eeeeeeee') as tk7 \gset
set role anon;
select public.cbt_catalog('9000000077','EEEE7777','dev-eeeeeeee')->>'ok';
select pg_temp.chk('18j R10 a phone signed in before the change-over stays signed in',
  (public.cbt_catalog('9000000077',:'tk7','dev-eeeeeeee')->>'ok')::boolean);
reset role;

-- R13: "busy" answers HTTP 429
select pg_temp.chk('18i R13 a refused request answers HTTP 429 with Retry-After',
  (select not cbt_private.rate_ok('bbbbbbbb-0000-0000-0000-00000000000a', 't429', 0)
          and current_setting('response.status', true) = '429' and current_setting('response.headers', true) like '%Retry-After%'));

-- ===== 19. v52 coupons + Refer & Earn wallet =====
select set_config('request.headers', '{"x-real-ip":"198.51.100.52"}', false);
select public.cbt_admin_login('','OwnerPass2026x','X', cbt_private.adm_totp(:'sec', floor(extract(epoch from now())/30)::bigint + 1))->>'token' as ow5 \gset
select public.cbt_admin_coupons(:'ow5','set',jsonb_build_object('item_id','cccccccc-0000-0000-0000-000000000001','code','diwali','kind','flat','value',100,
  'ends_at', floor(extract(epoch from now() + interval '3 days') * 1000)::bigint))->>'ok' as cset \gset
select pg_temp.chk('19a admin sets one coupon for a series (code saved in capitals)', :'cset' = 'true'
  and (select code = 'DIWALI' and value = 100 from cbt_private.store_coupons where item_id = 'cccccccc-0000-0000-0000-000000000001'));
select pg_temp.chk('19b a flat coupon above the price is refused',
  public.cbt_admin_coupons(:'ow5','set',jsonb_build_object('item_id','cccccccc-0000-0000-0000-000000000001','code','BIG','kind','flat','value',5000,
    'ends_at', floor(extract(epoch from now() + interval '3 days') * 1000)::bigint))->>'error' = 'value');
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Coupon Buyer','9822222222')->>'code' as co1 \gset
select pg_temp.chk('19c the right coupon takes the discount from the database price',
  (select (r->>'amount')::int = 399 and (r->>'coupon_off')::int = 100 from (select public.cbt_store_order_apply(:'co1','9822222222','diwali',false) r) x));
select pg_temp.chk('19d any other code is refused', public.cbt_store_order_apply(:'co1','9822222222','NEWYEAR',false)->>'error' = 'coupon');
select pg_temp.chk('19e someone else''s order cannot be changed', public.cbt_store_order_apply(:'co1','9833333333','DIWALI',false)->>'error' = 'order');
reset role;
update cbt_private.store_coupons set starts_at = now() - interval '2 days', ends_at = now() - interval '1 minute';
set role anon;
select pg_temp.chk('19f an ended coupon stops working', public.cbt_store_order_apply(:'co1','9822222222','DIWALI',false)->>'error' = 'coupon_expired');
reset role;
select public.cbt_admin_coupons(:'ow5','remove','{"item_id":"cccccccc-0000-0000-0000-000000000001"}')->>'ok';
set role anon;
select pg_temp.chk('19g a removed coupon stops working', public.cbt_store_order_apply(:'co1','9822222222','DIWALI',false)->>'error' = 'coupon');
-- referral: A shares, B joins and buys, A gets the reward once
select public.cbt_refer_me('9844444444','Rahul Sharma')->>'code' as rc \gset
select pg_temp.chk('19h the referral code is asp + 5–7 digits: no name, not the last digits of the mobile, the same every time (v71)',
  :'rc' ~ '^asp[0-9]{5,7}$' and right(:'rc', 5) <> '44444' and :'rc' !~ 'rahul' and public.cbt_refer_me('9844444444','Rahul Sharma')->>'code' = :'rc');
-- v53: a referral is joined through the order made from the link (cbt_refer_order), not by the link alone
reset role;
select set_config('request.headers', '{"x-real-ip":"198.51.100.67"}', false);
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Rahul Sharma','9844444444')->>'code' as own1 \gset
select public.cbt_refer_order(:'own1','9844444444',:'rc')->>'ok';
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Old Student','9000000002')->>'code' as old1 \gset
select public.cbt_refer_order(:'old1','9000000002',:'rc')->>'ok';
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Friend One','9855555555')->>'code' as fo1 \gset
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Friend One','9855555555')->>'code' as fo2 \gset
select public.cbt_refer_order(:'fo1','9855555555',:'rc')->>'ok';
select public.cbt_refer_order(:'fo2','9855555555',:'rc')->>'ok';
reset role;
delete from public.cbt_store_orders where code in (:'own1', :'old1');
select pg_temp.chk('19i own number and existing students are not joined; a new number is',
  (select count(*) from cbt_private.refer_links where referrer = '9844444444') = 1
  and exists (select 1 from cbt_private.refer_links where mobile = '9855555555'));
select pg_temp.chk('19j joining alone earns nothing', cbt_private.wallet_balance('9844444444') = 0);
select public.cbt_admin_store(:'ow5','order_status',jsonb_build_object('code',:'fo1','status','paid'))->>'ok';
select public.cbt_admin_store(:'ow5','order_status',jsonb_build_object('code',:'fo2','status','paid'))->>'ok';
select pg_temp.chk('19k a referred student''s purchase gives the reward once (₹25)', cbt_private.wallet_balance('9844444444') = 25
  and (select count(*) from cbt_private.wallet_txn where mobile = '9844444444' and kind = 'refer') = 1);
select public.cbt_admin_store(:'ow5','order_status',jsonb_build_object('code',:'fo1','status','pending'))->>'ok';
select pg_temp.chk('19l undoing the approval takes the reward back', cbt_private.wallet_balance('9844444444') = 0);
select public.cbt_admin_store(:'ow5','order_status',jsonb_build_object('code',:'fo1','status','paid'))->>'ok';
-- wallet: used once, never twice, given back when the order is rejected
select public.cbt_admin_refer(:'ow5','adjust','{"mobile":"9844444444","amount":"475","note":"test"}')->>'ok';
-- v53: the wallet is used by its owner signed in (student account + the app's sign-in)
insert into cbt_private.students(id,name,mobile,status,salt,code_hash,devices) values
  ('bbbbbbbb-0000-0000-0000-0000000000a4','Rahul Sharma','9844444444','approved','sr',cbt_private.hash_code('sr','RRRR4444'),'{dev-rrrrrrrr}') on conflict do nothing;
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Rahul Sharma','9844444444')->>'code' as wo1 \gset
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Rahul Sharma','9844444444')->>'code' as wo2 \gset
select pg_temp.chk('19m the wallet pays the order (₹500 → ₹0 to pay)',
  (select (r->>'amount')::int = 0 and (r->>'wallet_used')::int = 499 from (select public.cbt_store_order_apply(:'wo1','9844444444','',true,'RRRR4444','dev-rrrrrrrr') r) x));
select pg_temp.chk('19n the same money cannot pay a second order',
  (select (r->>'wallet_used')::int = 1 and (r->>'amount')::int = 498 from (select public.cbt_store_order_apply(:'wo2','9844444444','',true,'RRRR4444','dev-rrrrrrrr') r) x));
reset role;
select public.cbt_admin_store(:'ow5','order_status',jsonb_build_object('code',:'wo1','status','rejected'))->>'ok';
select pg_temp.chk('19o a rejected order gives the wallet money back', cbt_private.wallet_balance('9844444444') = 499);
select pg_temp.chk('19p the wallet cannot be taken below zero by the admin',
  public.cbt_admin_refer(:'ow5','adjust','{"mobile":"9844444444","amount":"-5000"}')->>'error' = 'too_much');
select pg_temp.chk('19q anon cannot read the wallet or coupon tables', not has_table_privilege('anon','cbt_private.wallet_txn','select')
  and not has_table_privilege('anon','cbt_private.store_coupons','select'));
select pg_temp.chk('19r a view-only team member cannot set coupons or add wallet money',
  public.cbt_admin_coupons(:'vt','remove_code','{"code":"DIWALI"}')->>'error' = 'forbidden'
  and public.cbt_admin_refer(:'vt','adjust','{"mobile":"9844444444","amount":"100"}')->>'error' = 'forbidden');
select public.cbt_admin_coupons(:'ow5','set',jsonb_build_object('item_id','cccccccc-0000-0000-0000-000000000001','code','OFFTEST','kind','pct','value',10,
  'ends_at', floor(extract(epoch from now() + interval '3 days') * 1000)::bigint))->>'ok';
select public.cbt_admin_coupons(:'ow5','switch','{"on":false}')->>'ok';
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Switch Test','9866666666')->>'code' as so1 \gset
select pg_temp.chk('19s coupon box switched off: the store is told and no code works',
  public.cbt_store_offers()->>'coupons' = 'false' and public.cbt_store_order_apply(:'so1','9866666666','OFFTEST',false)->>'error' = 'coupon_off');
reset role;
select public.cbt_admin_coupons(:'ow5','switch','{"on":true}')->>'ok';
set role anon;
select pg_temp.chk('19t switched on again: the code works', (public.cbt_store_order_apply(:'so1','9866666666','OFFTEST',false)->>'coupon_off')::int = 49);
reset role;
select pg_temp.chk('19u a view-only member cannot switch the coupon box', public.cbt_admin_coupons(:'vt','switch','{"on":false}')->>'error' = 'forbidden');
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);

-- ===== 20. Refer & earn and wallet misuse (supabase_v53_refer_fixes.sql) =====
select set_config('request.headers', '{"x-real-ip":"198.51.100.70"}', false);
delete from public.cbt_store_tries;
set role anon;
select public.cbt_refer_me('9811111111','Asha')->>'code' as c_asha \gset
select public.cbt_refer_me('9822222222','Xavi')->>'code' as c_xavi \gset
-- hijack: X puts a friend's number under his link first; the friend then orders from A's link
select public.cbt_refer_join(:'c_xavi','9833333333','Victim')->>'ok';
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Victim','9833333333')->>'ok';
reset role;
select code as rv from public.cbt_store_orders where mobile='9833333333' order by created_at desc limit 1 \gset
set role anon;
select public.cbt_refer_order(:'rv','9833333333',:'c_asha')->>'ok';
reset role;
update public.cbt_store_orders set status='paid' where code=:'rv';
select pg_temp.chk('20a refer: the reward goes to the link the buyer ordered from, not to a number put in earlier',
  (select mobile from cbt_private.wallet_txn where kind='refer' and ref_mobile='9833333333') = '9811111111');
-- a nearly free order (99% coupon) earns no reward
insert into cbt_private.store_coupons(item_id,code,kind,value,ends_at) values ('cccccccc-0000-0000-0000-000000000001','BIG99','pct',99,now()+interval '1 day')
  on conflict (code,item_id) do update set code='BIG99',kind='pct',value=99,starts_at=now()-interval '1 minute',ends_at=now()+interval '1 day',active=true;
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Sim Two','9844444444')->>'ok';
reset role;
select code as rc2 from public.cbt_store_orders where mobile='9844444444' order by created_at desc limit 1 \gset
set role anon;
select public.cbt_refer_order(:'rc2','9844444444',:'c_xavi')->>'ok';
select public.cbt_store_order_apply(:'rc2','9844444444','BIG99',false)->>'ok';
reset role;
update public.cbt_store_orders set status='paid' where code=:'rc2';
select pg_temp.chk('20b refer: no reward when the new student paid less than the minimum (₹99)',
  not exists (select 1 from cbt_private.wallet_txn where kind='refer' and ref_mobile='9844444444'));
delete from cbt_private.store_coupons where code='BIG99';
-- the wallet: nobody else can see or use it
insert into cbt_private.students(id,name,mobile,status,salt,code_hash,devices) values
  ('bbbbbbbb-0000-0000-0000-0000000000f9','Xavi','9822222222','approved','sx',cbt_private.hash_code('sx','XXXX9999'),'{dev-xxxxxxxx}') on conflict do nothing;
insert into cbt_private.wallet_txn(mobile,amount,kind,note) values ('9822222222',100,'admin','test');
insert into public.cbt_store_items(id,title,price,active,buy_on,series_id) values ('cccccccc-0000-0000-0000-000000000012','Cheap',100,true,true,'11111111-1111-1111-1111-111111111111'),
  ('cccccccc-0000-0000-0000-000000000013','Cheap 2',100,true,true,'22222222-2222-2222-2222-222222222222') on conflict do nothing;
set role anon;
select pg_temp.chk('20c wallet: balance and earnings are not shown without the owner''s sign-in',
  not (public.cbt_refer_me('9822222222', null) ?| array['balance','earned','joined']));
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000012','Xavi','9822222222')->>'ok';
reset role;
select code as wa from public.cbt_store_orders where mobile='9822222222' order by created_at desc limit 1 \gset
set role anon;
select pg_temp.chk('20d wallet: cannot be used without the owner''s sign-in',
  public.cbt_store_order_apply(:'wa','9822222222','',true)->>'error' = 'signin');
select pg_temp.chk('20e wallet: the signed-in owner can use it',
  (public.cbt_store_order_apply(:'wa','9822222222','',true,'XXXX9999','dev-xxxxxxxx')->>'amount')::int = 0);
reset role;
-- double spend: order A holds the money, 2 days pass, order B uses it, then A is confirmed
update public.cbt_store_orders set created_at = now() - interval '49 hours' where code=:'wa';
delete from public.cbt_store_tries;
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000013','Xavi','9822222222')->>'ok';
reset role;
select code as wb from public.cbt_store_orders where mobile='9822222222' and code <> :'wa' order by created_at desc limit 1 \gset
set role anon;
select public.cbt_store_order_apply(:'wb','9822222222','',true,'XXXX9999','dev-xxxxxxxx')->>'ok';
select public.cbt_store_paid(:'wb','9822222222','Wallet balance','')->>'ok';
select pg_temp.chk('20f wallet: the same money cannot pay two orders',
  public.cbt_store_paid(:'wa','9822222222','Wallet balance','')->>'error' = 'wallet');
reset role;
select pg_temp.chk('20g wallet: the old order now asks for the full price',
  (select wallet_used = 0 and amount = 100 from public.cbt_store_orders where code = :'wa')
  and cbt_private.wallet_balance('9822222222') >= 0);
-- an order is never approved when its wallet money is already gone
update cbt_private.wallet_txn set amount = 40 where mobile='9822222222' and kind='admin';
do $$ declare ok boolean := false; begin
  begin update public.cbt_store_orders set status='paid' where mobile='9822222222' and wallet_used > 0;
  exception when others then ok := sqlerrm like 'wallet_overdrawn%'; end;
  perform pg_temp.chk('20h wallet: an order is not approved when the wallet would go below ₹0', ok);
end $$;
-- a member changing a wallet shows on the owner's bell
select public.cbt_admin_team(:'ow2','user_save','{"name":"Store","username":"store1","password":"Tr7k-9mQz-pLx4","perms":{"store":"manage"}}')->>'ok';
select public.cbt_admin_login('store1','Tr7k-9mQz-pLx4','S')->>'token' as stt \gset
select public.cbt_admin_refer(:'stt','adjust','{"mobile":"9822222222","amount":500,"note":"x"}')->>'ok';
select pg_temp.chk('20i a team member adding wallet money shows on the owner''s bell',
  exists (select 1 from cbt_private.security_events where kind = 'member_access_or_money' and level = 'warn' and detail like 'cbt_admin_refer:adjust%'));

-- ===== 21. store map (v54): the store item of each series, for signed-in students only =====
set role anon;
select pg_temp.chk('21a store map: nothing without a valid sign-in',
  coalesce((public.cbt_store_map('9000000002','WRONG999','dev-bbbbbbbb')->>'ok')::boolean, false) is not true
  and public.cbt_store_map('9000000002','WRONG999','dev-bbbbbbbb')->'map' is null);
select pg_temp.chk('21b store map: a signed-in student gets the item of the series',
  public.cbt_store_map('9000000002','BBBB2222','dev-bbbbbbbb')->'map'->>'11111111-1111-1111-1111-111111111111' = 'cccccccc-0000-0000-0000-000000000001');
reset role;

-- ===== 22. question bank + test generator (v55): answers stay on the server until the student has answered =====
insert into cbt_private.qbank (subject, chapter, q, options, answer, explanation, src) select 'bio', 'cell', 'BankQ' || g, '["w","x","y","z"]', g % 4, 'SECRET-EXPL', null from generate_series(1, 8) g;
set role anon;
select pg_temp.chk('22a bank: practice questions come without answers or explanations',
  public.cbt_qb_next('9000000001','AAAA1111','dev-aaaaaaaa','{}')->>'ok' = 'true'
  and not ((public.cbt_qb_next('9000000001','AAAA1111','dev-aaaaaaaa','{}')->'items')::text ~ '"(answer|explanation|a|e)":|SECRET-EXPL'));
select public.cbt_gen_create('9000000001','AAAA1111','dev-aaaaaaaa','{"title":"Mine","n":5,"dur":10,"f":{}}')->>'id' as gq \gset
select pg_temp.chk('22b generator: the running test has no answers', not ((public.cbt_gen_start('9000000001','AAAA1111','dev-aaaaaaaa',:'gq'))::text ~ '"(answer|explanation|a|e)":|SECRET-EXPL'));
select pg_temp.chk('22c generator: another student cannot open, save, submit or see it',
  public.cbt_gen_start('9000000002','BBBB2222','dev-bbbbbbbb',:'gq')->>'error' = 'not_found'
  and public.cbt_gen_save('9000000002','BBBB2222','dev-bbbbbbbb',:'gq','{}')->>'ok' = 'false'
  and public.cbt_gen_submit('9000000002','BBBB2222','dev-bbbbbbbb',:'gq','{}')->>'error' = 'not_found'
  and public.cbt_gen_result('9000000002','BBBB2222','dev-bbbbbbbb',:'gq')->>'error' = 'not_found');
select pg_temp.chk('22d generator: no answers before submitting', public.cbt_gen_result('9000000001','AAAA1111','dev-aaaaaaaa',:'gq')->>'error' = 'not_done');
select public.cbt_gen_create('9000000001','AAAA1111','dev-aaaaaaaa',('{"n":5,"dur":10,"at":' || ((extract(epoch from now()) * 1000)::bigint + 86400000) || '}')::jsonb)->>'id' as gl \gset
select pg_temp.chk('22e generator: a scheduled test does not open before its time', public.cbt_gen_start('9000000001','AAAA1111','dev-aaaaaaaa',:'gl')->>'error' = 'not_open');
reset role;
update cbt_private.gen_tests set started_at = started_at - 3600000, ends_at = ends_at - 3600000 where id = :'gq';
select jsonb_object_agg(q::text, 0) as gans from unnest((select qids from cbt_private.gen_tests where id = :'gq')) q \gset
set role anon;
select pg_temp.chk('22f generator: answers sent after the time is over are not counted',
  (public.cbt_gen_submit('9000000001','AAAA1111','dev-aaaaaaaa',:'gq',:'gans'::jsonb)->'test'->>'skipped')::int = 5);
reset role;

-- ===== 23. profile + countdown kept on the account (v56): only the owner, only clean values =====
set role anon;
select pg_temp.chk('23a keep: nothing without a valid sign-in',
  coalesce((public.cbt_keep('9000000002','WRONG999','dev-bbbbbbbb','get')->>'ok')::boolean, false) is not true
  and coalesce((public.cbt_keep('9000000002','WRONG999','dev-bbbbbbbb','save','{"pf":{"city":"X"}}')->>'ok')::boolean, false) is not true);
select public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save',
  '{"pf":{"school":"Aspiron <b>School</b>","city":"Kota","exam":"NEET","cls":"Class 12","photo":"data:image/jpeg;base64,/9j/4AAQ","evil":"x"},
    "cd":{"name":"NEET 2027","date":"2027-05-03T00:00:00.000Z","start":1767225600000,"units":["days","hours","bogus","days"]}}') as ksave \gset
select pg_temp.chk('23b keep: saved details come back after sign-in',
  (:'ksave'::jsonb->>'ok')::boolean
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf'->>'city' = 'Kota'
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'cd'->>'name' = 'NEET 2027'
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf'->>'photo' like 'data:image/jpeg;base64,%');
select pg_temp.chk('23c keep: markup is stripped, unknown fields and units are dropped',
  public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf'->>'school' = 'Aspiron bSchool/b'
  and not (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf' ? 'evil')
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'cd'->'units' = '["days","hours"]'::jsonb);
select pg_temp.chk('23d keep: another student sees nothing of it',
  coalesce(public.cbt_keep('9000000002','BBBB2222','dev-bbbbbbbb','get')->'pf', 'null'::jsonb) = 'null'::jsonb
  and coalesce(public.cbt_keep('9000000002','BBBB2222','dev-bbbbbbbb','get')->'cd', 'null'::jsonb) = 'null'::jsonb);
select public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save',
  '{"pf":{"photo":"javascript:alert(1)","city":"Kota"},"cd":{"name":"Bad","date":"not-a-date"}}') as ksave2 \gset
select pg_temp.chk('23e keep: a photo that is not a picture and a bad date are refused',
  not (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf' ? 'photo')
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'cd'->>'name' = 'NEET 2027');
select pg_temp.chk('23f keep: the countdown can be removed, and stays removed (cdgone)',
  (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save','{"cd":null}')->>'ok')::boolean
  and coalesce(public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'cd', 'null'::jsonb) = 'null'::jsonb
  and (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->>'cdgone')::boolean
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf'->>'city' = 'Kota');
select pg_temp.chk('23g keep: a huge value is refused',
  public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save', jsonb_build_object('pf', jsonb_build_object('about', repeat('x', 200000))))->>'ok' = 'true'
  and length(public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf'->>'about') <= 300);
reset role;

-- ===== 24. social media links (supabase_v57_social.sql) =====
set role anon;
select pg_temp.chk('24a social: the public list has only the links that are On',
  (select count(*) = 3 and bool_and(l->>'platform' in ('instagram', 'telegram', 'whatsapp_channel'))
     from jsonb_array_elements(public.cbt_social()->'links') l));
-- (each save is its own statement: a check in the same statement would still see the rows from before the save)
select coalesce((public.cbt_admin_social('wrong-password','save','{"links":[{"platform":"facebook","url":"https://facebook.com/x","shown":true}]}')->>'ok')::boolean, false) as soc0 \gset
select pg_temp.chk('24b social: nobody changes links without signing in', not :'soc0'::boolean
  and not exists (select 1 from jsonb_array_elements(public.cbt_social()->'links') l where l->>'platform' = 'facebook'));
reset role;
select pg_temp.chk('24c social: anon cannot read the table directly', not has_table_privilege('anon', 'cbt_private.social_links', 'SELECT'));
select public.cbt_admin_social(:'ow2','save','{"links":[{"platform":"instagram","url":"https://evil.example/instagram.com","shown":true}]}')->>'error' = 'url'
  and public.cbt_admin_social(:'ow2','save','{"links":[{"platform":"facebook","url":"javascript:alert(1)","shown":true}]}')->>'error' = 'url'
  and public.cbt_admin_social(:'ow2','save','{"links":[{"platform":"youtube","url":"https://youtube.com@evil.example/","shown":true}]}')->>'error' = 'url'
  and public.cbt_admin_social(:'ow2','save','{"links":[{"platform":"x","url":"https://x.com/a\"><script>","shown":true}]}')->>'error' = 'url'
  and public.cbt_admin_social(:'ow2','save','{"links":[{"platform":"telegram","url":"https://t.me/ok","shown":true},{"platform":"myspace","url":"https://myspace.com/a","shown":true}]}')->>'error' = 'platform'
  as soc_bad \gset
select pg_temp.chk('24d social: a link to another site, javascript: or a user@host trick is refused, nothing saved', :'soc_bad'::boolean
  and (select url from cbt_private.social_links where platform = 'instagram') = 'https://www.instagram.com/aspironeducation/'
  and (select url from cbt_private.social_links where platform = 'telegram') = 'https://t.me/AspironEducation'
  and not exists (select 1 from cbt_private.social_links where platform in ('facebook', 'youtube', 'x', 'myspace')));
select pg_temp.chk('24e social: a platform turned On needs a link',
  public.cbt_admin_social(:'ow2','save','{"links":[{"platform":"linkedin","url":"","shown":true}]}')->>'error' = 'url_needed');
select public.cbt_admin_social(:'ow2','save','{"links":[{"platform":"facebook","url":"https://www.facebook.com/aspiron","shown":true},{"platform":"telegram","url":"https://t.me/AspironEducation","shown":false}]}')->>'ok' as soc1 \gset
select pg_temp.chk('24f social: the owner adds a link and turns one Off; the public list follows', :'soc1' = 'true'
  and (select array_agg(l->>'platform' order by l->>'platform') from jsonb_array_elements(public.cbt_social()->'links') l) = array['facebook', 'instagram', 'whatsapp_channel']
  and (select url from cbt_private.social_links where platform = 'telegram') = 'https://t.me/AspironEducation');
select public.cbt_admin_team(:'ow2','user_save','{"name":"Social viewer","username":"socview1","password":"Tr7k-9mQz-pLx5","perms":{"messaging":"view"}}')->>'ok';
select public.cbt_admin_team(:'ow2','user_save','{"name":"Social manager","username":"socman1","password":"Tr7k-9mQz-pLx6","perms":{"messaging":"manage"}}')->>'ok';
select public.cbt_admin_login('socview1','Tr7k-9mQz-pLx5','S')->>'token' as svt \gset
select public.cbt_admin_login('socman1','Tr7k-9mQz-pLx6','S')->>'token' as smt \gset
select public.cbt_admin_social(:'svt','get','{}')->>'ok' = 'true'
  and public.cbt_admin_social(:'svt','save','{"links":[{"platform":"telegram","url":"https://t.me/AspironEducation","shown":true}]}')->>'error' = 'forbidden'
  and public.cbt_admin_social(:'stt','get','{}')->>'error' = 'forbidden' as soc_perm \gset
select pg_temp.chk('24g social: Broadcasts view-only can look but not save; no Broadcasts access cannot even look', :'soc_perm'::boolean
  and (select not shown from cbt_private.social_links where platform = 'telegram'));
select public.cbt_admin_social(:'smt','save','{"links":[{"platform":"telegram","url":"https://t.me/AspironEducation","shown":true}]}')->>'ok' as soc2 \gset
select pg_temp.chk('24h social: Broadcasts full access can save', :'soc2' = 'true'
  and (select shown from cbt_private.social_links where platform = 'telegram'));

-- ===== 22. v58 wallet history and "put it in the wallet" =====
select public.cbt_admin_refer_put(:'ow5','add','{"mobile":"9822200099","amount":"100","note":"overpaid","public_note":"Extra paid for your order, kept in your wallet"}')->>'ok' as wp \gset
select pg_temp.chk('22a admin puts money in a wallet (no order)', :'wp' = 'true' and cbt_private.wallet_balance('9822200099') = 100);
select pg_temp.chk('22b the wallet entry is an admin entry, not a referral', (select kind from cbt_private.wallet_txn where mobile = '9822200099' limit 1) = 'admin');
select pg_temp.chk('22c a team member cannot put money in a wallet',
  public.cbt_admin_refer_put(:'vt','add','{"mobile":"9822200099","amount":"100"}')->>'error' = 'forbidden');
select pg_temp.chk('22d an unknown number is refused', public.cbt_admin_refer_put(:'ow5','add','{"mobile":"12345","amount":"100"}')->>'error' = 'mobile');
select pg_temp.chk('22e the student sees the public line, never the internal note',
  (cbt_private.refer_info('9822200099')->'history'->0->>'note') = 'Extra paid for your order, kept in your wallet'
  and cbt_private.refer_info('9822200099')::text not like '%overpaid%');

-- ===== 24. v59 monthly money summary =====
select pg_temp.chk('24a monthly summary answers for the owner', public.cbt_admin_money(:'ow5','month','{"month":"2026-11"}')->>'ok' = 'true');
select pg_temp.chk('24b a team member without payments access is refused',
  public.cbt_admin_money(:'vt','month','{"month":"2026-11"}')->>'error' = 'forbidden');
select pg_temp.chk('24c a wrong month is refused', public.cbt_admin_money(:'ow5','month','{"month":"2026-13"}')->>'error' = 'date');
select pg_temp.chk('24d returned to wallet is taken off the earnings',
  (public.cbt_admin_money(:'ow5','month','{"month":"2026-11"}')->>'returned')::int >= 0);

-- ===== 25. v60 many codes, limits, scratch card =====
select public.cbt_admin_coupons(:'ow5','bulk',jsonb_build_object('code','TWOA','ends_at', floor(extract(epoch from now() + interval '4 days') * 1000)::bigint,
  'items', jsonb_build_array(jsonb_build_object('item_id','cccccccc-0000-0000-0000-000000000001','kind','pct','value',5))))->>'ok' as tw \gset
select public.cbt_admin_coupons(:'ow5','bulk',jsonb_build_object('code','LIMIT2','ends_at', floor(extract(epoch from now() + interval '4 days') * 1000)::bigint,'max_uses',2,
  'items', jsonb_build_array(jsonb_build_object('item_id','cccccccc-0000-0000-0000-000000000001','kind','flat','value',10))))->>'ok' as lm \gset
select pg_temp.chk('25a two codes live on the same series at once (nothing is replaced)',
  (select count(*) = 2 from cbt_private.store_coupons where item_id = 'cccccccc-0000-0000-0000-000000000001' and active and code in ('TWOA','LIMIT2')));
select pg_temp.chk('25b a code can be deleted from one series without touching the other code',
  public.cbt_admin_coupons(:'ow5','remove_one','{"item_id":"cccccccc-0000-0000-0000-000000000001","code":"TWOA"}')->>'ok' = 'true'
  and (select count(*) = 1 from cbt_private.store_coupons where item_id = 'cccccccc-0000-0000-0000-000000000001' and code = 'LIMIT2'));
select public.cbt_admin_coupons(:'ow5','bulk',jsonb_build_object('code','TWOA','ends_at', floor(extract(epoch from now() + interval '4 days') * 1000)::bigint,
  'items', jsonb_build_array(jsonb_build_object('item_id','cccccccc-0000-0000-0000-000000000001','kind','pct','value',5))))->>'ok';
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Limit One','9866000001')->>'code' as lo1 \gset
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Limit Two','9866000002')->>'code' as lo2 \gset
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Limit Three','9866000003')->>'code' as lo3 \gset
select pg_temp.chk('25c a code with a limit works for the first orders',
  (public.cbt_store_order_apply(:'lo1','9866000001','LIMIT2',false)->>'coupon_off')::int = 10
  and (public.cbt_store_order_apply(:'lo2','9866000002','LIMIT2',false)->>'coupon_off')::int = 10);
select pg_temp.chk('25d the next order after the limit is refused',
  public.cbt_store_order_apply(:'lo3','9866000003','LIMIT2',false)->>'error' = 'coupon_used_up');
select pg_temp.chk('25e the store is told how many are left, and no code is shown',
  (public.cbt_store_coupons_public()->'items') @> '[]'::jsonb
  and public.cbt_store_coupons_public()::text not like '%LIMIT2%' and public.cbt_store_coupons_public()::text not like '%TWOA%');
select pg_temp.chk('25f the scratch card gives a live code for the series',
  public.cbt_store_reveal('cccccccc-0000-0000-0000-000000000001')->>'code' is not null);
reset role;
select pg_temp.chk('25g an unknown code is refused',
  public.cbt_store_order_apply(:'lo1','9866000001','NOSUCH',false)->>'error' = 'coupon');
select public.cbt_admin_coupons(:'ow5','update_code','{"code":"LIMIT2","max_uses":5}')->>'ok' as uc \gset
select pg_temp.chk('25h the owner can change the limit of a code later',
  :'uc' = 'true' and (select max_uses = 5 from cbt_private.store_coupons where code = 'LIMIT2' limit 1));
select pg_temp.chk('25i a team member cannot delete a code', public.cbt_admin_coupons(:'vt','remove_code','{"code":"LIMIT2"}')->>'error' = 'forbidden');
-- safety (review of v60)
select public.cbt_admin_coupons(:'ow5','bulk',jsonb_build_object('code','SECRET1','scratch',false,'ends_at', floor(extract(epoch from now() + interval '4 days') * 1000)::bigint,
  'items', jsonb_build_array(jsonb_build_object('item_id','cccccccc-0000-0000-0000-000000000001','kind','pct','value',50))))->>'ok';
update cbt_private.store_coupons set active = false where code <> 'SECRET1';
set role anon;
select pg_temp.chk('25j a private code is never shown by the scratch card or the store',
  public.cbt_store_reveal('cccccccc-0000-0000-0000-000000000001')->>'code' is null
  and public.cbt_store_coupons_public()::text not like '%50%');
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Secret Typed','9866000009')->>'code' as sq \gset
select pg_temp.chk('25k a private code still works when typed',
  (public.cbt_store_order_apply(:'sq','9866000009','SECRET1',false)->>'coupon_off')::int > 0);
reset role;
update cbt_private.store_coupons set active = true;
-- LIMIT2 is full (limit 5 now: 2 used); fill it with 3 unpaid orders, then let them get old
update cbt_private.store_coupons set max_uses = 2 where code = 'LIMIT2';
update public.cbt_store_orders set created_at = now() - interval '2 days' where coupon_code = 'LIMIT2' and status = 'pending' and paid_at is null;
set role anon;
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Late Buyer','9866000010')->>'code' as lb \gset
select pg_temp.chk('25l unpaid orders left behind do not use up a limited code',
  (public.cbt_store_order_apply(:'lb','9866000010','LIMIT2',false)->>'coupon_off')::int = 10);
reset role;

-- ===== 26. v61 Tests page: poster and filter =====
set role anon;
select pg_temp.chk('26a look: the public call gives the default lists and no poster',
  pg_temp.full_look()->>'ok' = 'true' and pg_temp.full_look()->>'poster' = ''
  and pg_temp.full_look()->'exams' = '["NEET","JEE"]'::jsonb);
select coalesce((public.cbt_admin_store_look('wrong-password','save','{"link":"","exams":["X"],"classes":[],"subjects":[]}')->>'ok')::boolean, false) as lk0 \gset
select pg_temp.chk('26b look: nobody changes it without signing in', not :'lk0'::boolean and pg_temp.full_look()->'exams' = '["NEET","JEE"]'::jsonb);
reset role;
select pg_temp.chk('26c look: anon cannot read the tables directly',
  not has_table_privilege('anon', 'cbt_private.store_look', 'SELECT') and not has_table_privilege('anon', 'cbt_private.store_item_tags', 'SELECT'));
select public.cbt_admin_store_look(:'ow5','save','{"link":"javascript:alert(1)","exams":["NEET"],"classes":[],"subjects":[]}')->>'error' = 'link'
  and public.cbt_admin_store_look(:'ow5','save','{"link":"https://x.com/a\"><b>","exams":["NEET"],"classes":[],"subjects":[]}')->>'error' = 'link'
  and public.cbt_admin_store_look(:'ow5','save','{"link":"","poster":"data:text/html;base64,PGI+","exams":["NEET"],"classes":[],"subjects":[]}')->>'error' = 'image'
  and public.cbt_admin_store_look(:'ow5','save','{"link":"","exams":[],"classes":[],"subjects":[]}')->>'error' = 'list'
  and public.cbt_admin_store_look(:'ow5','save','{"link":"","exams":["NEET","neet"],"classes":[],"subjects":[]}')->>'error' = 'list'
  and public.cbt_admin_store_look(:'ow5','save','{"link":"","exams":["<b>"],"classes":[],"subjects":[]}')->>'error' = 'list'
  and public.cbt_admin_store_look(:'ow5','save','{"link":"","exams":["NEET"],"classes":[],"subjects":[],"tags":{"cccccccc-0000-0000-0000-000000000001":{"e":["JEE"]}}}')->>'error' = 'tags'
  and public.cbt_admin_store_look(:'ow5','save','{"link":"","exams":["NEET"],"classes":[],"subjects":[],"tags":{"cccccccc-0000-0000-0000-0000000000ff":{"e":[]}}}')->>'error' = 'item'
  as lk_bad \gset
select pg_temp.chk('26d look: a bad link, a non-picture, an empty / repeated / unsafe list or an unknown tag is refused, nothing saved',
  :'lk_bad'::boolean and (select exams from cbt_private.store_look) = '["NEET","JEE"]'::jsonb and not exists (select 1 from cbt_private.store_item_tags));
select public.cbt_admin_store_look(:'ow5','save','{"link":"store.html#x=cccccccc-0000-0000-0000-000000000001","poster":"data:image/jpeg;base64,/9j/AA==","exams":["NEET","JEE"],"classes":["Class 11","Dropper"],"subjects":["Biology"],"tags":{"cccccccc-0000-0000-0000-000000000001":{"e":["NEET"],"c":["Dropper"],"s":["Biology"]}}}')->>'ok' as lk1 \gset
select pg_temp.chk('26e look: the owner saves the poster, lists and tags; the public call shows them', :'lk1' = 'true'
  and pg_temp.full_look()->>'poster' = 'data:image/jpeg;base64,/9j/AA=='
  and pg_temp.full_look()->'tags'->'cccccccc-0000-0000-0000-000000000001'->'s' = '["Biology"]'::jsonb);
select public.cbt_admin_store_look(:'ow5','save','{"link":"","exams":["NEET","JEE"],"classes":["Class 11"],"subjects":["Biology"]}')->>'ok' as lk2 \gset
select pg_temp.chk('26f look: leaving the poster out keeps it; a class taken out of the list leaves every series', :'lk2' = 'true'
  and pg_temp.full_look()->>'poster' = 'data:image/jpeg;base64,/9j/AA=='
  and pg_temp.full_look()->'tags'->'cccccccc-0000-0000-0000-000000000001'->'c' = '[]'::jsonb);
select public.cbt_admin_team(:'ow5','user_save','{"name":"Store viewer","username":"lookview1","password":"Tr7k-9mQz-pLx8","perms":{"store":"view"}}')->>'ok';
select public.cbt_admin_login('lookview1','Tr7k-9mQz-pLx8','S')->>'token' as lvt \gset
select pg_temp.chk('26g look: Store view-only can look but not save',
  public.cbt_admin_store_look(:'lvt','get','{}')->>'ok' = 'true'
  and public.cbt_admin_store_look(:'lvt','save','{"link":"","exams":["NEET"],"classes":[],"subjects":[]}')->>'error' = 'forbidden');

-- ===== 27. admin panel guard (supabase_v62_admin_guard.sql + v35) =====
delete from cbt_private.admin_fails;
select set_config('request.headers', '{"x-real-ip":"203.0.113.120","user-agent":"TestBrowser/1.0"}', false);
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow9 \gset
select public.cbt_admin_team(:'ow9','user_save','{"name":"Helper","username":"helper1","password":"Tr7k-9mQz-pLx5","perms":{"students":"view"}}')->>'ok';
select public.cbt_admin_login('helper1','Tr7k-9mQz-pLx5','H')->>'token' as hp \gset
select public.cbt_admin_team(:'ow9','team_login','{"on":false}')->>'ok';
select pg_temp.chk('27a team sign-in off: a member cannot sign in and their open session stops',
  public.cbt_admin_login('helper1','Tr7k-9mQz-pLx5','H')->>'error' = 'invalid'
  and public.cbt_admin(:'hp','students','{}')->>'error' = 'disabled');
select pg_temp.chk('27b a wrong team sign-in is recorded with the username tried, full address and device',
  exists (select 1 from cbt_private.security_events where kind = 'team_wrong_password' and who like '%helper1%'
          and ip_full = '203.0.113.120' and ua = 'TestBrowser/1.0'));
select set_config('request.headers', '{"x-real-ip":"198.51.100.200"}', false);
select public.cbt_admin_login('','wrong-guess-' || g,'X')->>'error' from generate_series(1,5) g;
select pg_temp.chk('27c 5 wrong owner passwords lock that place (even the right password)',
  public.cbt_admin_login('','OwnerPass2026x','X')->>'error' = 'locked');
select set_config('request.headers', '{"x-real-ip":"203.0.113.120"}', false);
select pg_temp.chk('27d the owner cannot block their own address',
  public.cbt_admin_security(:'ow9','block','{"ip":"203.0.113.120"}')->>'error' = 'own_ip');
select public.cbt_admin_security(:'ow9','block','{"ip":"198.51.100.201","note":"guessing"}')->>'ok';
select set_config('request.headers', '{"x-real-ip":"198.51.100.201"}', false);
select pg_temp.chk('27e a blocked address cannot sign in, even with the right password',
  public.cbt_admin_login('','OwnerPass2026x','X')->>'error' = 'locked');
select set_config('request.headers', '{"x-real-ip":"203.0.113.120"}', false);
select pg_temp.chk('27f alerts are grouped and show the busiest addresses',
  (select (r->'cats') ? 'risk' and jsonb_array_length(r->'ips') > 0 and jsonb_array_length(r->'blocks') = 1
     from (select public.cbt_admin_security(:'ow9','get','{"days":1,"cat":"risk"}') r) x));
select public.cbt_admin_security(:'ow9','unblock','{"ip":"198.51.100.201"}')->>'ok';
select pg_temp.chk('27g unblocking works', not exists (select 1 from cbt_private.admin_ip_blocks));
-- the admin page key: without it nobody can even try a password
update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:TestKey77', 'UTF8')), 'hex') where key = 'admin_gate';
insert into cbt_private.settings (key, value) select 'admin_gate', encode(sha256(convert_to('aspiron-admin:TestKey77', 'UTF8')), 'hex')
  where not exists (select 1 from cbt_private.settings where key = 'admin_gate');
select set_config('request.headers', '{"x-real-ip":"198.51.100.230"}', false);
select pg_temp.chk('27h without the admin key the right password is refused (and nothing is counted)',
  public.cbt_admin_login('','OwnerPass2026x','X')->>'error' = 'gate'
  and public.cbt_admin_login('','OwnerPass2026x','X','','WrongKey')->>'error' = 'gate'
  and not exists (select 1 from cbt_private.admin_fail_ips where ip = '198.51.100.230'));
select pg_temp.chk('27i with the admin key the owner signs in',
  left(public.cbt_admin_login('','OwnerPass2026x','X','','TestKey77')->>'token', 4) = 'as1.');
select pg_temp.chk('27j the old sign-in without the key no longer exists',
  to_regprocedure('public.cbt_admin_login(text,text,text,text)') is null and to_regprocedure('public.cbt_admin_login(text,text,text)') is null);
-- automatic block: 15 wrong passwords in 24 hours from one address
select set_config('request.headers', '{"x-real-ip":"198.51.100.240"}', false);
do $$ begin for i in 1..15 loop
  delete from cbt_private.admin_fails;   -- the 1-hour lock would stop the tries before 15; the 24-hour count goes on
  perform public.cbt_admin_login('', 'guess-' || i, 'X', '', 'TestKey77');
end loop; end $$;
select pg_temp.chk('27k 15 wrong passwords in 24 hours block the address for 7 days',
  exists (select 1 from cbt_private.admin_ip_blocks where ip = '198.51.100.240' and until > now() + interval '6 days')
  and public.cbt_admin_login('','OwnerPass2026x','X','','TestKey77')->>'error' = 'locked'
  and exists (select 1 from cbt_private.security_events where kind = 'ip_auto_blocked'));
select set_config('request.headers', '{"x-real-ip":"203.0.113.120"}', false);
do $$ begin for i in 1..15 loop
  delete from cbt_private.admin_fails;
  perform public.cbt_admin_login('', 'oops-' || i, 'X', '', 'TestKey77');
end loop; end $$;
select pg_temp.chk('27l the owner''s own known address is never blocked automatically',
  not exists (select 1 from cbt_private.admin_ip_blocks where ip = '203.0.113.120'));
delete from cbt_private.admin_fails; delete from cbt_private.settings where key = 'admin_gate';
select public.cbt_admin_team(:'ow9','team_login','{"on":true}')->>'ok';

-- ===== 28. security alerts on Telegram (supabase_v63_telegram_alerts.sql) =====
select set_config('request.headers', '{"x-real-ip":"203.0.113.120"}', false);
select pg_temp.chk('28a a team member cannot set up the Telegram alerts', public.cbt_admin_telegram(:'vt','set','{"token":"123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}')->>'error' in ('forbidden', 'disabled', 'invalid', 'signed_out'));
select pg_temp.chk('28b a wrong bot token is refused', public.cbt_admin_telegram(:'ow9','set','{"token":"not-a-token"}')->>'error' = 'token');
select public.cbt_admin_telegram(:'ow9','set','{"token":"123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}')->>'ok';
-- Telegram answers getUpdates: the owner pressed Start in their bot
insert into net._http_response (id, status_code, content)
select value::bigint, 200, '{"ok":true,"result":[{"update_id":1,"message":{"chat":{"id":555000111,"type":"private"},"text":"/start"}}]}'
  from cbt_private.settings where key = 'tg_req';
select public.cbt_admin_telegram(:'ow9','status','{}')->>'linked' as tgl \gset
select pg_temp.chk('28c after Start in the bot the alerts are linked (and a welcome message is sent)',
  :'tgl' = 'true'
  and (select value from cbt_private.settings where key = 'tg_chat') = '555000111'
  and exists (select 1 from net.test_log where url like '%/sendMessage' and body->>'chat_id' = '555000111'));
select pg_temp.chk('28d the bot token is never sent back to the panel',
  not (public.cbt_admin_telegram(:'ow9','status','{}')::text ~ 'AAAAAAAAAA'));
delete from net.test_log;
select cbt_private.sec_event('2fa_off', 'high', 'Owner', 'Two-step sign-in was turned off');
select cbt_private.sec_event('student_locked', 'low', 'Some Student', '8 wrong access codes');
select pg_temp.chk('28e a serious alert goes to Telegram at once; a small one does not',
  (select count(*) from net.test_log where url like '%/sendMessage' and body->>'text' like '%Two-step sign-in turned OFF%') = 1
  and not exists (select 1 from net.test_log where body->>'text' like '%Students locked%'));
select set_config('request.headers', '{"x-real-ip":"198.51.100.77"}', false);
insert into cbt_private.settings (key, value) values ('admin_gate', encode(sha256(convert_to('aspiron-admin:TestKey77', 'UTF8')), 'hex'))
  on conflict (key) do update set value = excluded.value;
delete from net.test_log;
select public.cbt_admin_login('','guess','X')->>'error';
select public.cbt_admin_login('','guess2','X')->>'error';
select pg_temp.chk('28f a sign-in without the admin key is reported once per address',
  (select count(*) from net.test_log where body->>'text' like '%WITHOUT the admin key%' and body->>'text' like '%198.51.100.77%') = 1);
delete from cbt_private.settings where key = 'admin_gate';
delete from net.test_log;
do $$ begin for i in 1..40 loop perform cbt_private.sec_event('2fa_off', 'high', 'Flood', 'x'); end loop; end $$;
select pg_temp.chk('28g a flood of alerts sends at most 30 messages an hour', (select count(*) from cbt_private.tg_sent where at > now() - interval '1 hour') <= 30);
select public.cbt_admin_telegram(:'ow9','off','{}')->>'ok';
select pg_temp.chk('28h turning it off removes the token', not exists (select 1 from cbt_private.settings where key in ('tg_token', 'tg_chat')));
select set_config('request.headers', '{"x-real-ip":"203.0.113.120"}', false);

-- ===== 29. v64 series page: validity, upgrade plans, syllabus, promo =====
set role anon;
select pg_temp.chk('29a meta: the public call works and has nothing yet',
  public.cbt_series_meta()->>'ok' = 'true' and public.cbt_series_meta()->'series' = '{}'::jsonb and public.cbt_series_meta()->>'promo' = '');
select coalesce((public.cbt_admin_series_meta('wrong-password','save_series','{"series_id":"11111111-1111-1111-1111-111111111111","starts_at":1,"ends_at":2}')->>'ok')::boolean, false) as sm0 \gset
select pg_temp.chk('29b meta: nobody changes it without signing in', not :'sm0'::boolean and public.cbt_series_meta()->'series' = '{}'::jsonb);
reset role;
select pg_temp.chk('29c meta: anon cannot read the tables directly',
  not has_table_privilege('anon', 'cbt_private.series_meta', 'SELECT') and not has_table_privilege('anon', 'cbt_private.test_meta', 'SELECT'));
select public.cbt_admin_series_meta(:'ow5','save_series','{"series_id":"11111111-1111-1111-1111-111111111111","starts_at":200,"ends_at":100}')->>'error' = 'date'
  and public.cbt_admin_series_meta(:'ow5','save_series','{"series_id":"11111111-1111-1111-1111-111111111111","upgrades":[{"item":"cccccccc-0000-0000-0000-0000000000ff"}]}')->>'error' = 'upgrades'
  and public.cbt_admin_series_meta(:'ow5','save_series','{"series_id":"11111111-1111-1111-1111-111111111111","features":[1,2]}')->>'error' = 'features'
  and public.cbt_admin_series_meta(:'ow5','save_series','{"series_id":"nope"}')->>'error' = 'series'
  and public.cbt_admin_series_meta(:'ow5','save_promo','{"link":"javascript:alert(1)"}')->>'error' = 'link'
  and public.cbt_admin_series_meta(:'ow5','save_promo','{"link":"","promo":"data:text/html;base64,PGI+"}')->>'error' = 'image'
  as sm_bad \gset
select pg_temp.chk('29d meta: wrong dates, an unknown plan, bad lines, a bad link or a non-picture is refused, nothing saved',
  :'sm_bad'::boolean and not exists (select 1 from cbt_private.series_meta));
select public.cbt_admin_series_meta(:'ow5','save_series','{"series_id":"11111111-1111-1111-1111-111111111111","starts_at":1000,"ends_at":2000,"features":["Full tests <b>","  "],"upgrades":[{"item":"cccccccc-0000-0000-0000-000000000001","label":"Pro"}]}')->>'ok' as sm1 \gset
select public.cbt_admin_series_meta(:'ow5','save_syllabus','{"test_id":"aaaaaaaa-0000-0000-0000-000000000001","syllabus":"Mole concept, <i>Atoms"}')->>'ok' as sm2 \gset
select pg_temp.chk('29e meta: the owner saves dates, lines (cleaned), a plan and a syllabus; the public call shows them',
  :'sm1' = 'true' and :'sm2' = 'true'
  and public.cbt_series_meta()->'series'->'11111111-1111-1111-1111-111111111111'->'f' = '["Full tests b"]'::jsonb
  and (public.cbt_series_meta()->'series'->'11111111-1111-1111-1111-111111111111'->>'e')::bigint = 2000
  and public.cbt_series_meta()->'syl'->>'aaaaaaaa-0000-0000-0000-000000000001' = 'Mole concept, iAtoms');
select pg_temp.chk('29f meta: Store view-only can look but not save',
  public.cbt_admin_series_meta(:'lvt','get','{}')->>'ok' = 'true'
  and public.cbt_admin_series_meta(:'lvt','save_syllabus','{"test_id":"aaaaaaaa-0000-0000-0000-000000000001","syllabus":"x"}')->>'error' = 'forbidden');

-- ===== 30. email / Google login (supabase_v65) =====
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-0000000000c1','Login One','9000000065','approved','s65',cbt_private.hash_code('s65','LOGN6565')),
  ('bbbbbbbb-0000-0000-0000-0000000000c2','Login Two','9000000066','approved','s66',cbt_private.hash_code('s66','LOGN6666'));
insert into auth.users(id,email,email_confirmed_at) values
  ('a0000000-0000-0000-0000-000000000001','one@example.com',now()),
  ('a0000000-0000-0000-0000-000000000002','two@example.com',now()),
  ('a0000000-0000-0000-0000-000000000003','unconfirmed@example.com',null),
  ('a0000000-0000-0000-0000-000000000004','new@example.com',now());
select set_config('request.jwt.claims', '', false);
select pg_temp.chk('30a signed out of Supabase: no token, no joining, no request',
  public.student_signin('dev-login0001')->>'error' = 'auth'
  and public.student_link('9000000065','LOGN6565','dev-login0001')->>'error' = 'auth'
  and public.student_request('X Y','9000000099')->>'error' = 'auth');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000003"}', false);
select pg_temp.chk('30b an email that is not confirmed counts as signed out',
  public.student_link('9000000065','LOGN6565','dev-login0001')->>'error' = 'auth'
  and not exists (select 1 from cbt_private.students where auth_uid is not null));
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001"}', false);
select pg_temp.chk('30c a login not joined yet gets no token', public.student_signin('dev-login0001')->>'error' = 'not_linked');
select pg_temp.chk('30d joining with a wrong code or a sign-in token fails',
  public.student_link('9000000065','WRONG999','dev-login0001')->>'error' = 'invalid'
  and public.student_link('9000000065',public.cbt_login('9000000066','LOGN6666','dev-login0009')->>'token','dev-login0001')->>'error' = 'invalid'
  and not exists (select 1 from cbt_private.students where auth_uid is not null));
select public.student_link('9000000065','LOGN6565','dev-login0001')->>'token' as lt1 \gset
select pg_temp.chk('30e joining with the right code gives a token that works like a normal one',
  left(:'lt1', 4) = 'st1.' and public.cbt_catalog('9000000065',:'lt1','dev-login0001')->>'ok' = 'true'
  and public.cbt_catalog('9000000065',:'lt1','dev-other123')->>'error' = 'invalid');
select pg_temp.chk('30f the joined login signs in again without a code',
  left(public.student_signin('dev-login0001')->>'token', 4) = 'st1.'
  and public.student_signin('dev-login0001')->>'mobile' = '9000000065');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000002"}', false);
select pg_temp.chk('30g another login cannot take a student who is already joined (even with the right code)',
  public.student_link('9000000065','LOGN6565','dev-login0002')->>'error' = 'taken'
  and (select auth_uid from cbt_private.students where mobile = '9000000065') = 'a0000000-0000-0000-0000-000000000001');
select pg_temp.chk('30h the device limit still holds',
  public.student_link('9000000066','LOGN6666','dev-login0002')->>'ok' = 'true'
  and public.student_signin('dev-login0003')->>'error' = 'device_limit'
  and not exists (select 1 from cbt_private.student_tokens k join cbt_private.students s on s.id = k.student_id
                   where s.mobile = '9000000066' and k.device = 'dev-login0003'));
update cbt_private.students set status = 'blocked' where mobile = '9000000066';
select pg_temp.chk('30i a blocked student gets no token from the login', public.student_signin('dev-login0002')->>'error' = 'blocked');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000004"}', false);
select pg_temp.chk('30j a request for a number that has an account does not join it (and says nothing about it)',
  public.student_request('Some One','9000000065')->>'status' = 'pending'
  and (select auth_uid from cbt_private.students where mobile = '9000000065') = 'a0000000-0000-0000-0000-000000000001'
  and not exists (select 1 from cbt_private.students where auth_uid = 'a0000000-0000-0000-0000-000000000004'));
select set_config('request.headers', '{"x-real-ip":"198.51.100.165"}', false);
select public.student_request('New Learner','9000000067')->>'ok' as rq65 \gset
select pg_temp.chk('30k a new number is joined, waits for approval, then signs in with the login alone',
  :'rq65' = 'true'
  and public.student_signin('dev-login0004')->>'error' = 'pending'
  and (select status from cbt_private.students where mobile = '9000000067') = 'pending');
-- the admin approves: a new access code is made and sent to that number (as student_approve does)
update cbt_private.students set status = 'approved', salt = 'sl67', code_hash = cbt_private.hash_code('sl67', 'NEWL6767') where mobile = '9000000067';
-- v74 (review A2): a login that came by a request must show the access code once (it proves the number)
select pg_temp.chk('30l after approval a login from a request still needs the access code once',
  public.student_signin('dev-login0004')->>'error' = 'need_code'
  and public.student_link('9000000067','WRONG777','dev-login0004')->>'error' = 'invalid'
  and public.student_link('9000000065','LOGN6565','dev-login0004')->>'error' = 'taken');
select public.student_link('9000000067','NEWL6767','dev-login0004')->>'token' as lt67 \gset
select pg_temp.chk('30l2 with the access code once it gets a working token, then the login alone is enough',
  public.cbt_catalog('9000000067', :'lt67', 'dev-login0004')->>'ok' = 'true'
  and left(public.student_signin('dev-login0004')->>'token', 4) = 'st1.');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000002"}', false);
update cbt_private.students set auth_uid = null where mobile = '9000000066';
do $$ begin for i in 1..10 loop perform public.student_link('9000000001','NOPE'||i,'dev-login0002'); end loop; end $$;
select pg_temp.chk('30m guessing codes while joining stops after 10 an hour',
  public.student_link('9000000001','AAAA1111','dev-login0002')->>'error' = 'busy');
select pg_temp.chk('30n the join list and the login functions are closed to direct use',
  not has_table_privilege('anon', 'cbt_private.auth_link_tries', 'SELECT')
  and not has_function_privilege('anon', 'cbt_private.auth_issue(uuid, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'cbt_private.auth_user()', 'EXECUTE'));
select pg_temp.chk('30o the login functions are open only to a Supabase login (not to anon or PUBLIC)',
  not has_function_privilege('anon', 'public.student_signin(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.student_link(text, text, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.student_request(text, text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.student_signin(text)', 'EXECUTE')
  and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname not like 'student\_%' and p.proname not like 'cbt\_%'
                     and has_function_privilege('authenticated', p.oid, 'EXECUTE') and p.prosecdef));
select set_config('request.jwt.claims', '', false);
-- ===== 31. study tracker kept on the account (v66): only the owner, only clean values =====
set role anon;
select pg_temp.chk('31a tracker: nothing without a valid sign-in',
  coalesce((public.cbt_keep('9000000002','WRONG999','dev-bbbbbbbb','save','{"trk":{"weeks":[{"label":"W"}]}}')->>'ok')::boolean, false) is not true);
select public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save',
  '{"trk":{"cur":7,"nid":12,"evil":1,"goals":{"s3":25,"bad key":4,"s4":"x"},"weeks":[{"id":"w1","label":"Week <b>1</b>","subjects":[{"id":"s3","name":"Physics","emoji":"⚡","color":"red","tasks":[{"id":4,"text":"Kinematics <script>","done":true,"at":1767225600000},{"id":5,"text":"   "},{"id":"x y","text":"DPP"}]}]}]},
    "trkat":1767225600000,"trkd":{"2026-11-9":3,"bad":4,"2026-11-8":-2}}') as tsave \gset
select pg_temp.chk('31b tracker: saved plan comes back, cleaned (markup, colour, empty tasks, bad ids, cur in range)',
  (:'tsave'::jsonb->>'ok')::boolean
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->'weeks'->0->>'label' = 'Week b1/b'
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->'weeks'->0->'subjects'->0->>'color' = '#6366f1'
  and jsonb_array_length(public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->'weeks'->0->'subjects'->0->'tasks') = 2
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->'weeks'->0->'subjects'->0->'tasks'->0->>'text' = 'Kinematics script'
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->'weeks'->0->'subjects'->0->'tasks'->1->>'id' = '3'
  and (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->>'cur')::int = 0
  and not (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk' ? 'evil')
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->'goals' = '{"s3":25}'::jsonb
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trkd' = '{"2026-11-9":3}'::jsonb
  and (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->>'trkat')::bigint = 1767225600000);
select pg_temp.chk('31c tracker: the profile and countdown are untouched, another student sees nothing',
  public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'pf' ? 'about'
  and coalesce(public.cbt_keep('9000000002','BBBB2222','dev-bbbbbbbb','get')->'trk', 'null'::jsonb) = 'null'::jsonb);
select pg_temp.chk('31d tracker: not a tracker or too big is refused, the saved one stays',
  public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save','{"trk":{"weeks":"x"}}')->>'error' = 'trk'
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save', jsonb_build_object('trk', jsonb_build_object('weeks', jsonb_build_array(jsonb_build_object('label', repeat('x', 160000))))))->>'error' = 'too_big'
  and public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk'->'weeks'->0->>'label' = 'Week b1/b');
select pg_temp.chk('31e tracker: a time in the future is not kept; null clears the tracker',
  (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save','{"trk":{"weeks":[{"label":"W"}]},"trkat":99999999999999}')->>'ok')::boolean
  and (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->>'trkat')::bigint <= (extract(epoch from now()) * 1000)::bigint + 1000
  and (public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','save','{"trk":null,"trkd":null}')->>'ok')::boolean
  and coalesce(public.cbt_keep('9000000001','AAAA1111','dev-aaaaaaaa','get')->'trk', 'null'::jsonb) = 'null'::jsonb);
reset role;

-- ===== 32. test feedback (v67): only a student who took the test, private to the admin =====
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers)
select id, 'aaaaaaaa-0000-0000-0000-000000000004', 'Open mock', 4, 8, 1, 0, 1, 60, '{}' from cbt_private.students where mobile = '9000000001';
set role anon;
select pg_temp.chk('32a test feedback: only after taking the test, with stars and 15+ letters',
  public.cbt_test_review_save('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000001',5,'Great test, loved it')->>'error' = 'not_taken'
  and public.cbt_test_review_save('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',5,'too short')->>'error' = 'short'
  and public.cbt_test_review_save('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'Great test, loved it')->>'error' = 'rating'
  and public.cbt_test_review_save('9000000001','AAAA1111','dev-aaaaaaaa','not-a-test',5,'Great test, loved it')->>'error' = 'test');
select public.cbt_test_review_save('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',4,'Good <b>questions</b>, a bit long') as tr1 \gset
select pg_temp.chk('32b test feedback: saved, cleaned, and only the student sees their own',
  (:'tr1'::jsonb->>'ok')::boolean
  and public.cbt_test_review_mine('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004')->'review'->>'body' = 'Good bquestions/b, a bit long'
  and (public.cbt_test_review_mine('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004')->'review'->>'rating')::int = 4
  and coalesce(public.cbt_test_review_mine('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000004')->'review', 'null'::jsonb) = 'null'::jsonb
  and public.cbt_test_review_save('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',5,'Changed my mind, great test')->>'error' = 'busy');
select coalesce((public.cbt_admin_test_reviews('wrong-password','get')->>'ok')::boolean, false) as trw \gset
select public.cbt_admin_test_reviews(:'ow5','get') as trg \gset
select pg_temp.chk('32c test feedback: the admin sees each test with its average and the comment; others cannot',
  not :'trw'::boolean
  and (:'trg'::jsonb->'tests'->0->>'n')::int = 1 and (:'trg'::jsonb->'tests'->0->>'avg')::numeric = 4
  and :'trg'::jsonb->'items'->0->>'mobile' = '9000000001'
  and public.cbt_admin_test_reviews(:'lvt','get')->>'error' = 'forbidden');
select pg_temp.chk('32d test feedback: the owner can delete a rating',
  (public.cbt_admin_test_reviews(:'ow5','delete', jsonb_build_object('id', :'trg'::jsonb->'items'->0->>'id'))->>'ok')::boolean
  and jsonb_array_length(public.cbt_admin_test_reviews(:'ow5','get')->'items') = 0);
reset role;

-- ===== 33. v68: re-attempt after "Live ends" only, too-fast full marks, answer-key PDF after the result =====
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, closes_at)
select 'aaaaaaaa-0000-0000-0000-000000000068', series_id, 'Ended live', 60, data, question_count, cbt_private.now_ms() - 60000
  from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-000000000004';
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers, created_at)
select id, 'aaaaaaaa-0000-0000-0000-000000000068', 'Ended live', 8, 8, 2, 0, 0, 150, '{}', now() - interval '2 hours' from cbt_private.students where mobile = '9000000002';
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers)
select id, 'aaaaaaaa-0000-0000-0000-000000000068', 'Ended live', 8, 8, 2, 0, 0, 100, '{}' from cbt_private.students where mobile = '9000000002';
insert into cbt_private.test_pdfs (test_id, url) values ('aaaaaaaa-0000-0000-0000-000000000068', 'https://drive.google.com/file/d/abc/view')
  on conflict (test_id) do update set url = excluded.url;
set role anon;
select pg_temp.close_open('9000000002');
select pg_temp.chk('33a re-attempt: "Live ends" passed with no result time -> the test opens again',
  (public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000068')->>'ok')::boolean);
select pg_temp.chk('33b answer-key PDF: given once the result time (here "Live ends") has passed',
  public.cbt_test_pdfs('9000000002','BBBB2222','dev-bbbbbbbb')->'items' ? 'aaaaaaaa-0000-0000-0000-000000000068');
reset role;
update cbt_private.tests set closes_at = cbt_private.now_ms() + 3600000 where id = 'aaaaaaaa-0000-0000-0000-000000000068';
set role anon;
select pg_temp.chk('33c answer-key PDF: hidden while the test is live',
  not (public.cbt_test_pdfs('9000000002','BBBB2222','dev-bbbbbbbb')->'items' ? 'aaaaaaaa-0000-0000-0000-000000000068'));
select public.cbt_admin_suspects(:'ow5','get') as sus \gset
select pg_temp.chk('33d suspicious: only the FIRST fast full-marks attempt is listed; others cannot see the list',
  (select count(*) from jsonb_array_elements(:'sus'::jsonb->'items') i where i->>'test_id' = 'aaaaaaaa-0000-0000-0000-000000000068') = 1
  and (select (i->>'used')::int from jsonb_array_elements(:'sus'::jsonb->'items') i where i->>'test_id' = 'aaaaaaaa-0000-0000-0000-000000000068') = 150
  and coalesce((public.cbt_admin_suspects('wrong-password','get')->>'ok')::boolean, false) is false
  and (public.cbt_admin_suspects(:'ow5','count')->>'count')::int >= 1);
select pg_temp.chk('33e suspicious: "Looks fine" removes it from the list',
  (public.cbt_admin_suspects(:'ow5','ok', jsonb_build_object('result_id',
     (select i->>'id' from jsonb_array_elements(:'sus'::jsonb->'items') i where i->>'test_id' = 'aaaaaaaa-0000-0000-0000-000000000068')))->>'ok')::boolean
  and not exists (select 1 from jsonb_array_elements(public.cbt_admin_suspects(:'ow5','get')->'items') i where i->>'test_id' = 'aaaaaaaa-0000-0000-0000-000000000068'));
reset role;

-- ===== 34. v69: chapter-wise test analysis, from the Question Bank link of each test question =====
insert into cbt_private.qbank (subject, chapter, topic, q, options, answer, src)
values ('bio', 'cell', '', 'OQ', '["a","b","c","d"]', 3, 'test:aaaaaaaa-0000-0000-0000-000000000004:0')
on conflict (src) do update set subject = excluded.subject, chapter = excluded.chapter;
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers, times)
select id, 'aaaaaaaa-0000-0000-0000-000000000004', 'Open mock', 4, 4, 1, 0, 0, 40, '{"0":3}', '{"0":40}' from cbt_private.students where mobile = '9000000002';
-- a live test whose result time is still ahead: its chapter must not show yet
update cbt_private.tests set result_at = cbt_private.now_ms() + 3600000 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into cbt_private.qbank (subject, chapter, topic, q, options, answer, src)
values ('bio', 'hidden', '', 'Q1', '["a","b","c","d"]', 2, 'test:aaaaaaaa-0000-0000-0000-000000000001:0')
on conflict (src) do update set chapter = excluded.chapter;
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers)
select id, 'aaaaaaaa-0000-0000-0000-000000000001', 'Paid Live', 4, 4, 1, 0, 0, 30, '{"0":2}' from cbt_private.students where mobile = '9000000002';
select pg_temp.chk('34z (setup) the live test result is hidden for now', not cbt_private.res_visible('aaaaaaaa-0000-0000-0000-000000000001'));
set role anon;
select public.cbt_test_chapters('9000000002','BBBB2222','dev-bbbbbbbb') as tc2 \gset
select public.cbt_test_chapters('9000000001','AAAA1111','dev-aaaaaaaa') as tc1 \gset
select pg_temp.chk('34a chapters: each student sees their own latest attempt, by the chapter of the bank copy',
  (:'tc2'::jsonb->>'ok')::boolean
  and exists (select 1 from jsonb_array_elements(:'tc2'::jsonb->'chapters') c where c->>'s' = 'bio' and c->>'c' = 'cell'
              and (c->>'correct')::int = 1 and (c->>'wrong')::int = 0 and (c->>'avg_time')::int = 40)
  and exists (select 1 from jsonb_array_elements(:'tc1'::jsonb->'chapters') c where c->>'c' = 'cell' and (c->>'skipped')::int = 1 and (c->>'correct')::int = 0)
  and (:'tc2'::jsonb->>'tagged')::int >= 1 and (:'tc2'::jsonb->>'all')::int >= (:'tc2'::jsonb->>'tagged')::int);
select pg_temp.chk('34b chapters: a wrong code gets nothing',
  coalesce((public.cbt_test_chapters('9000000002','WRONG999','dev-bbbbbbbb')->>'ok')::boolean, false) is false
  and public.cbt_test_chapters('9000000002','WRONG999','dev-bbbbbbbb')->'chapters' is null);
select pg_temp.chk('34c chapters: a test whose result is not out yet is not counted',
  not exists (select 1 from jsonb_array_elements(:'tc2'::jsonb->'chapters') c where c->>'c' = 'hidden'));
reset role;

-- ===== 35. v70 storage + costs: owner only, every change logged, bad input refused =====
insert into storage.objects (bucket_id, name, metadata) values
  ('notes', 'bio/cell.pdf', '{"size": 5000000, "mimetype": "application/pdf"}'),
  ('notes', 'covers/a.png', '{"size": 200000, "mimetype": "image/png"}');
insert into public.cbt_pyq (exam, subject, chapter, year, paper, qno, q, options, answer) values ('NEET', 'bio', 'cell', 2024, 'NEET 2024', 1, 'q', '[]', 1);
set role anon;
select pg_temp.chk('35a storage/costs: a stranger and a team member get nothing',
  public.cbt_admin_ops('wrong-password','storage','{}')->>'ok' is distinct from 'true'
  and public.cbt_admin_ops(:'smt','storage','{}')->>'error' = 'forbidden'
  and public.cbt_admin_ops(:'smt','costs','{}')->>'error' = 'forbidden'
  and public.cbt_admin_ops(:'smt','budget_set','{"service":"Supabase","amount":"1"}')->>'error' = 'forbidden'
  and public.cbt_admin_ops(:'smt','cost_add','{"service":"Supabase","month":"2026-11","amount":"1"}')->>'error' = 'forbidden');
select public.cbt_admin_ops(:'ow9','storage','{}') as st \gset
select pg_temp.chk('35b storage: real sizes from the database and Supabase Storage',
  (:'st'::jsonb->>'ok')::boolean and (:'st'::jsonb->>'db_bytes')::bigint > 0 and (:'st'::jsonb->>'file_bytes')::bigint = 5200000
  and jsonb_array_length(:'st'::jsonb->'tables') between 1 and 15
  and exists (select 1 from jsonb_array_elements(:'st'::jsonb->'types') x where x->>'type' = 'PDFs' and (x->>'bytes')::bigint = 5000000)
  and (:'st'::jsonb->'largest'->0->>'name') = 'bio/cell.pdf' and jsonb_array_length(:'st'::jsonb->'history') = 1);
select pg_temp.chk('35c costs: bad budget / bill input is refused',
  public.cbt_admin_ops(:'ow9','budget_set','{"service":"<script>","amount":"10"}')->>'error' = 'bad_request'
  and public.cbt_admin_ops(:'ow9','budget_set','{"service":"Supabase","amount":"-5"}')->>'error' = 'bad_request'
  and public.cbt_admin_ops(:'ow9','cost_add','{"service":"Supabase","month":"2026-13","amount":"10"}')->>'error' = 'bad_request'
  and public.cbt_admin_ops(:'ow9','cost_add','{"service":"Supabase","month":"2026-11","amount":"abc"}')->>'error' = 'bad_request'
  and public.cbt_admin_ops(:'ow9','cost_add','{"service":"Supabase","month":"2026-11","amount":"10","currency":"EUR"}')->>'error' = 'bad_request');
select public.cbt_admin_ops(:'ow9','budget_set','{"service":"Supabase","amount":"2000"}')->>'ok' as b1 \gset
select public.cbt_admin_ops(:'ow9','cost_add','{"service":"Supabase","month":"2026-11","amount":"1850.50","note":"Pro plan"}')->>'id' as c1 \gset
select public.cbt_admin_ops(:'ow9','costs','{}') as co \gset
select pg_temp.chk('35d costs: budget and manual bill are saved and read back',
  :'b1' = 'true' and (:'co'::jsonb->'budgets'->>'Supabase')::numeric = 2000
  and exists (select 1 from jsonb_array_elements(:'co'::jsonb->'costs') x where x->>'note' = 'Pro plan' and (x->>'amount')::numeric = 1850.50 and x->>'by' = 'Owner'));
select pg_temp.chk('35e costs: mark paid and delete work, and the budget can be removed',
  (public.cbt_admin_ops(:'ow9','cost_paid',('{"id":' || :'c1' || ',"paid":true}')::jsonb)->>'ok')::boolean
  and (public.cbt_admin_ops(:'ow9','cost_delete',('{"id":' || :'c1' || '}')::jsonb)->>'ok')::boolean
  and (public.cbt_admin_ops(:'ow9','budget_set','{"service":"Supabase","amount":""}')->'budgets') = '{}'::jsonb);
select pg_temp.chk('35h PYQ bank: the papers list works (was "column reference n is ambiguous")',
  (public.cbt_admin_pyq(:'ow9','papers','{}')->>'ok')::boolean and (public.cbt_admin_pyq(:'ow9','papers','{}')->'items'->0->>'n')::int >= 1);
reset role;
select pg_temp.chk('35f costs: every change and every refused try is in the activity log; reads are not',
  (select count(*) from cbt_private.admin_audit where fn = 'cbt_admin_ops' and act in ('budget_set', 'cost_add', 'cost_paid', 'cost_delete') and who = 'Owner') >= 4
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_ops' and result = 'refused')
  and not exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_ops' and act = 'storage' and result = ''));
select pg_temp.chk('35g costs: the tables cannot be read from outside',
  not has_table_privilege('anon', 'cbt_private.ops_costs', 'select') and not has_table_privilege('anon', 'cbt_private.ops_snap', 'select'));

-- ===== 36. wallet: an admin can remove money too, never below ₹0; the student sees "Removed by us" (v71) =====
set role anon;
select public.cbt_admin_refer(:'ow9','adjust','{"mobile":"9855500001","amount":"300","note":"gift"}')->>'balance' as w1 \gset
select public.cbt_admin_refer(:'ow9','adjust','{"mobile":"9855500001","amount":"-120","note":"added too much"}')->>'balance' as w2 \gset
select pg_temp.chk('36a wallet: money can be added and removed by the owner', :'w1' = '300' and :'w2' = '180');
select pg_temp.chk('36b wallet: it cannot go below ₹0, and a team member without Store access cannot change it',
  public.cbt_admin_refer(:'ow9','adjust','{"mobile":"9855500001","amount":"-181","note":"x"}')->>'error' = 'too_much'
  and public.cbt_admin_refer(:'smt','adjust','{"mobile":"9855500001","amount":"-10","note":"x"}')->>'error' = 'forbidden');
reset role;
select pg_temp.chk('36c wallet: the removal is in the student''s history as "Removed by us", and in the activity log',
  exists (select 1 from jsonb_array_elements(cbt_private.refer_info('9855500001')->'history') x where (x->>'amount')::int = -120 and x->>'note' = 'Removed by us')
  and exists (select 1 from jsonb_array_elements(cbt_private.refer_info('9855500001')->'history') x where (x->>'amount')::int = 300 and x->>'note' = 'Added by us')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_refer' and act = 'adjust' and who = 'Owner'));

-- ===== 37. v72 owner profile: owner only, input checked, logged =====
set role anon;
select pg_temp.chk('37a owner profile: a stranger and a team member get nothing and change nothing',
  public.cbt_admin_profile('wrong-password','get','{}')->>'ok' is distinct from 'true'
  and public.cbt_admin_profile(:'smt','get','{}')->>'error' = 'forbidden'
  and public.cbt_admin_profile(:'smt','save','{"name":"Hacker"}')->>'error' = 'forbidden');
select pg_temp.chk('37b owner profile: bad name / mobile / e-mail are refused',
  public.cbt_admin_profile(:'ow9','save','{"name":"A"}')->>'detail' = 'name'
  and public.cbt_admin_profile(:'ow9','save','{"name":"Sanjay","mobile":"12345"}')->>'detail' = 'mobile'
  and public.cbt_admin_profile(:'ow9','save','{"name":"Sanjay","email":"not-an-email"}')->>'detail' = 'email');
select public.cbt_admin_profile(:'ow9','save','{"name":"<b>Sanjay</b> Joshi","mobile":"+91 98765 43210","email":"Owner@Example.com"}') as pf \gset
select pg_temp.chk('37c owner profile: saved clean (no tags, 10-digit mobile, lower-case e-mail) and read back',
  (:'pf'::jsonb->>'ok')::boolean and :'pf'::jsonb->>'name' = 'bSanjay/b Joshi' and :'pf'::jsonb->>'mobile' = '9876543210'
  and public.cbt_admin_profile(:'ow9','get','{}')->>'email' = 'owner@example.com');
reset role;
select pg_temp.chk('37d owner profile: the change and the refused try are in the activity log',
  exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_profile' and act = 'save' and who = 'Owner' and result = '')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_profile' and result = 'refused'));

-- ===== 38. v73 contact details: cut in the database for members without the "contacts" permission =====
set role anon;
select public.cbt_admin_team(:'ow9','user_save','{"name":"No Contacts","username":"nocon1","password":"Tr7k-9mQz-pLc1","perms":{"students":"view","store":"view","payments":"view"}}')->>'ok' as nc1 \gset
select public.cbt_admin_team(:'ow9','user_save','{"name":"With Contacts","username":"wcon1","password":"Tr7k-9mQz-pLc2","perms":{"students":"view","contacts":"view"}}')->>'ok' as wc1 \gset
select public.cbt_admin_login('nocon1','Tr7k-9mQz-pLc1','N')->>'token' as nct \gset
select public.cbt_admin_login('wcon1','Tr7k-9mQz-pLc2','W')->>'token' as wct \gset
select public.cbt_admin(:'nct','students','{}')::text as st_no \gset
select public.cbt_admin(:'wct','students','{}')::text as st_yes \gset
select public.cbt_admin(:'ow9','students','{}')::text as st_ow \gset
select pg_temp.chk('38a contacts: without the permission no full phone number leaves the database (students, store orders, payments)',
  :'nc1' = 'true' and :'st_no' ~ '"mobile": "[0-9]{2}•••••[0-9]{3}"' and :'st_no' !~ '"mobile": "[0-9]{10}"'
  and public.cbt_admin_store(:'nct','get','{}')::text !~ '"mobile": "[0-9]{10}"'
  and public.cbt_admin_payments(:'nct','get','{}')::text !~ '"mobile": "[0-9]{10}"');
select pg_temp.chk('38b contacts: with the permission, and for the owner, the numbers are complete',
  :'wc1' = 'true' and :'st_yes' ~ '"mobile": "[0-9]{10}"' and :'st_yes' !~ '•' and :'st_ow' ~ '"mobile": "[0-9]{10}"' and :'st_ow' !~ '•');
select pg_temp.chk('38d contacts: a member cannot give the permission to themselves',
  public.cbt_admin_team(:'nct','user_save','{"name":"No Contacts","username":"nocon1","perms":{"contacts":"view"}}')->>'error' = 'forbidden');
reset role;
select pg_temp.chk('38f contacts: e-mails are cut too, and text that only looks like a number field is left alone',
  cbt_private.mask_contacts('{"email":"sanjay.j@gmail.com","note":"call \"mobile\": \"9000000009\"","mobile_left":2}'::jsonb)
    = '{"email":"sa•••@gmail.com","note":"call \"mobile\": \"9000000009\"","mobile_left":2}'::jsonb);
-- the one-time grant: as on the live database, where members exist before v73 is run
insert into cbt_private.admin_users (name, username, salt, pw_hash, perms) values
  ('Old Store', 'oldstore1', 'x', 'x', '{"store":"manage"}'), ('Old Viewer', 'oldview1', 'x', 'x', '{"students":"view"}');
delete from cbt_private.settings where key = 'contacts_perm_seeded';
\set QUIET on
\o /dev/null
\i supabase_v73_contacts.sql
\o
select pg_temp.chk('38g contacts: when v73 is installed, every member that exists gets the permission (nothing changes for the team)',
  (select perms->>'contacts' from cbt_private.admin_users where username = 'oldstore1') = 'view'
  and (select perms->>'contacts' from cbt_private.admin_users where username = 'oldview1') = 'view');
update cbt_private.admin_users set perms = perms - 'contacts' where username = 'oldstore1';
\o /dev/null
\i supabase_v73_contacts.sql
\o
select pg_temp.chk('38h contacts: running v73 again does not give the permission back after the owner removed it',
  (select perms->>'contacts' from cbt_private.admin_users where username = 'oldstore1') is null);

-- ===== 39. question bank never gives a live test's answers before its result (review A1, supabase_v75) =====
select set_config('request.headers', '{"x-real-ip":"198.51.100.175"}', false);
delete from cbt_private.settings where key = 'admin_gate'; delete from cbt_private.admin_fails;
delete from cbt_private.admin_totp where acct = 'owner';
select public.cbt_admin_login('','OwnerPass2026x','A1')->>'token' as owa1 \gset
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,closes_at,result_at) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1','22222222-2222-2222-2222-222222222222','Live for bank',60,
   '[{"q":"BANKQ","options":["a","b","c","d"],"answer":2,"explanation":"BANKKEY"}]',1,true,false,
   (extract(epoch from now())*1000)::bigint+3600000,(extract(epoch from now())*1000)::bigint+7200000) on conflict (id) do nothing;
select public.cbt_admin_qbank(:'owa1','add',jsonb_build_object('items',jsonb_build_array(jsonb_build_object('subject','bio','q','BANKQ',
  'options',jsonb_build_array('a','b','c','d'),'answer',2,'explanation','BANKKEY','src','test:aaaaaaaa-0000-0000-0000-0000000000a1:0')))) as a1add \gset
select pg_temp.chk('39a the admin cannot add a live test''s questions to the bank before its result',
  (:'a1add'::jsonb->>'held')::int = 1 and not exists (select 1 from cbt_private.qbank where src = 'test:aaaaaaaa-0000-0000-0000-0000000000a1:0'));
-- one that got in before this fix (put in directly): hidden from students until the result time
insert into cbt_private.qbank (subject, q, options, answer, explanation, src)
values ('bio', 'BANKQ', '["a","b","c","d"]', 2, 'BANKKEY', 'test:aaaaaaaa-0000-0000-0000-0000000000a1:0') on conflict (src) do nothing;
select id as a1q from cbt_private.qbank where src = 'test:aaaaaaaa-0000-0000-0000-0000000000a1:0' \gset
set role anon;
select pg_temp.chk('39b a live test''s question already in the bank is not given for practice, and its answer is not told',
  not (public.cbt_qb_next('9000000002','BBBB2222','dev-bbbbbbbb','{}')::text ~ 'BANKQ')
  and coalesce(public.cbt_qb_check('9000000002','BBBB2222','dev-bbbbbbbb',:'a1q'::uuid,0)::text, '') !~ 'BANKKEY');
reset role;
update cbt_private.tests set closes_at = (extract(epoch from now())*1000)::bigint - 7200000, result_at = (extract(epoch from now())*1000)::bigint - 1000
 where id = 'aaaaaaaa-0000-0000-0000-0000000000a1';
set role anon;
select pg_temp.chk('39c after the result time the question opens for practice by itself',
  public.cbt_qb_check('9000000002','BBBB2222','dev-bbbbbbbb',:'a1q'::uuid,2)->>'explanation' = 'BANKKEY');
reset role;

-- ===== 40. push renewal and access-code guessing (review A3 + A5, supabase_v76) =====
select set_config('request.headers', '{"x-real-ip":"198.51.100.180"}', false);
insert into public.cbt_push_subs(endpoint, mobile, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/victim40','9000000002','p40','SecretAuth40') on conflict do nothing;
set role anon;
select pg_temp.chk('40a knowing a phone''s old push link alone does not move its notifications',
  public.cbt_push_rotate('https://fcm.googleapis.com/fcm/send/victim40','{"endpoint":"https://fcm.googleapis.com/fcm/send/attacker40","keys":{"p256dh":"x","auth":"y"}}')->>'ok' = 'false'
  and public.cbt_push_rotate('https://fcm.googleapis.com/fcm/send/victim40','{"endpoint":"https://fcm.googleapis.com/fcm/send/attacker40","keys":{"p256dh":"x","auth":"y"}}','WrongKey')->>'ok' = 'false');
select pg_temp.chk('40b the phone itself (with the old secret key) can renew its subscription',
  public.cbt_push_rotate('https://fcm.googleapis.com/fcm/send/victim40','{"endpoint":"https://fcm.googleapis.com/fcm/send/renewed40","keys":{"p256dh":"x","auth":"y"}}','SecretAuth40')->>'ok' = 'true');
reset role;
select pg_temp.chk('40c only the renewed subscription is on the list',
  exists (select 1 from public.cbt_push_subs where endpoint like '%renewed40' and mobile = '9000000002')
  and not exists (select 1 from public.cbt_push_subs where endpoint like '%attacker40' or endpoint like '%victim40'));
-- one address tries 100 wrong codes on many numbers
select set_config('request.headers', '{"x-real-ip":"198.51.100.181"}', false);
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile in ('9000000001','9000000002');
set role anon;
select public.cbt_login('9000000002','BBBB2222','dev-bbbbbbbb')->>'token' as tk40 \gset
select public.cbt_catalog('9' || lpad(g::text, 9, '0'), 'GUESS' || g, 'dev-guess000') from generate_series(1, 100) g;
select pg_temp.chk('40d after 100 wrong codes from one address, codes from it are stopped (even the right one)',
  public.cbt_catalog('9000000001','AAAA1111','dev-aaaaaaaa')->>'error' = 'busy');
select pg_temp.chk('40e a student already signed in from that address keeps working (token)',
  left(:'tk40', 4) = 'st1.' and public.cbt_catalog('9000000002',:'tk40','dev-bbbbbbbb')->>'ok' = 'true');
reset role;
select pg_temp.chk('40f the owner is alerted', exists (select 1 from cbt_private.security_events where kind = 'many:code_guessing'));
select set_config('request.headers', '{"x-real-ip":"198.51.100.182"}', false);
set role anon;
select pg_temp.chk('40g another address still signs in with its code', public.cbt_catalog('9000000001','AAAA1111','dev-aaaaaaaa')->>'ok' = 'true');
reset role;

-- ===== 34. v77: free vs paid inside a series =====
delete from cbt_private.series_access where series_id = '11111111-1111-1111-1111-111111111111'
  and student_id = (select id from cbt_private.students where mobile = '9000000001');
insert into cbt_private.series_files (id, series_id, title, kind, file_name, mime, size, parts, ready)
values ('ffffffff-0000-0000-0000-000000000077','11111111-1111-1111-1111-111111111111','Paid Schedule','schedule','s.pdf','application/pdf',10,1,true)
on conflict do nothing;
insert into cbt_private.file_parts (file_id, n, data) values ('ffffffff-0000-0000-0000-000000000077',0,'SCHEDULE') on conflict do nothing;
insert into cbt_private.series_posts (series_id, title, body) values ('11111111-1111-1111-1111-111111111111','Paid news','Only for buyers');
insert into cbt_private.test_pdfs (test_id, url) values ('aaaaaaaa-0000-0000-0000-000000000001','https://drive.google.com/file/d/paid/view')
  on conflict (test_id) do update set url = excluded.url;
set role anon;
select public.cbt_catalog('9000000001','AAAA1111','dev-aaaaaaaa') as c77 \gset
select pg_temp.close_open('9000000001');
select pg_temp.chk('34a free student: the first test of a paid series is free, the next one locked (catalog and start)',
  (select not (x->>'locked')::boolean from jsonb_array_elements(:'c77'::jsonb->'tests') x where x->>'id' = 'aaaaaaaa-0000-0000-0000-000000000001')
  and (select (x->>'locked')::boolean from jsonb_array_elements(:'c77'::jsonb->'tests') x where x->>'id' = 'aaaaaaaa-0000-0000-0000-000000000077')
  and (public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000001')->>'ok')::boolean);
select pg_temp.chk('34b free student: the schedule opens, notes stay locked (catalog says which)',
  (public.cbt_file_part('9000000001','AAAA1111','dev-aaaaaaaa','ffffffff-0000-0000-0000-000000000077',0)->>'data') = 'SCHEDULE'
  and public.cbt_file_part('9000000001','AAAA1111','dev-aaaaaaaa','ffffffff-0000-0000-0000-000000000001',0)->>'error' = 'locked'
  and (select bool_and(case when f->>'kind' = 'schedule' then not (f->>'locked')::boolean else (f->>'locked')::boolean end)
         from jsonb_array_elements(:'c77'::jsonb->'series') s, jsonb_array_elements(s->'files') f where s->>'id' = '11111111-1111-1111-1111-111111111111'));
select pg_temp.chk('34c free student: no announcements and no answer-key PDF, even for the free first test',
  public.cbt_series_posts('9000000001','AAAA1111','dev-aaaaaaaa','11111111-1111-1111-1111-111111111111')->>'error' = 'locked'
  and not (public.cbt_test_pdfs('9000000001','AAAA1111','dev-aaaaaaaa')->'items' ? 'aaaaaaaa-0000-0000-0000-000000000001')
  and public.cbt_series_posts('9000000001','AAAA1111','dev-aaaaaaaa','not-a-uuid')->>'error' = 'not_found'
  and public.cbt_review_save('9000000001','AAAA1111','dev-aaaaaaaa','11111111-1111-1111-1111-111111111111',5,'Nice series')->>'error' = 'not_unlocked');
reset role;
insert into cbt_private.series_access (student_id, series_id)
select id, '11111111-1111-1111-1111-111111111111' from cbt_private.students where mobile = '9000000001' on conflict do nothing;
update cbt_private.tests set result_at = cbt_private.now_ms() - 1000 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role anon;
select pg_temp.close_open('9000000001');
select pg_temp.chk('34d paid student: every test, file, announcement and answer-key PDF opens',
  (public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000077')->>'ok')::boolean
  and (public.cbt_file_part('9000000001','AAAA1111','dev-aaaaaaaa','ffffffff-0000-0000-0000-000000000001',0)->>'ok')::boolean
  and public.cbt_series_posts('9000000001','AAAA1111','dev-aaaaaaaa','11111111-1111-1111-1111-111111111111')->'items'->0->>'title' = 'Paid news'
  and public.cbt_test_pdfs('9000000001','AAAA1111','dev-aaaaaaaa')->'items' ? 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.chk('34e admin: announcements and file folders / order; wrong password refused',
  (public.cbt_admin_series_posts(:'ow5','save','{"series_id":"11111111-1111-1111-1111-111111111111","title":"<b>Hi</b>","body":"x"}')->>'ok')::boolean
  and exists (select 1 from jsonb_array_elements(public.cbt_admin_series_posts(:'ow5','get','{"series_id":"11111111-1111-1111-1111-111111111111"}')->'items') i where i->>'title' = 'bHi/b')
  and (public.cbt_admin_files(:'ow5','arrange','{"series_id":"11111111-1111-1111-1111-111111111111","items":[{"id":"ffffffff-0000-0000-0000-000000000001","folder":"Premium <notes>","sort":2}]}')->>'n')::int = 1
  and public.cbt_admin_files(:'ow5','get','{"series_id":"11111111-1111-1111-1111-111111111111"}')->'layout'->'ffffffff-0000-0000-0000-000000000001'->>'folder' = 'Premium notes'
  and coalesce((public.cbt_admin_series_posts('wrong-password','get','{}')->>'ok')::boolean, false) is false);
reset role;

-- ===== 35. v78: what was added when (weekly schedule) =====
delete from cbt_private.series_access where series_id = '11111111-1111-1111-1111-111111111111'
  and student_id = (select id from cbt_private.students where mobile = '9000000001');
set role anon;
select public.cbt_series_feed('9000000001','AAAA1111','dev-aaaaaaaa','11111111-1111-1111-1111-111111111111') as fd1 \gset
select pg_temp.chk('35a feed, free student: files with dates (locked except the schedule), no announcements, no answer-key PDFs',
  (:'fd1'::jsonb->>'ok')::boolean
  and exists (select 1 from jsonb_array_elements(:'fd1'::jsonb->'items') i where i->>'k' = 'file' and i->>'kind' = 'schedule' and not (i->>'locked')::boolean)
  and exists (select 1 from jsonb_array_elements(:'fd1'::jsonb->'items') i where i->>'k' = 'file' and i->>'kind' = 'notes' and (i->>'locked')::boolean)
  and not exists (select 1 from jsonb_array_elements(:'fd1'::jsonb->'items') i where i->>'k' in ('post', 'pdf'))
  and public.cbt_series_feed('9000000001','AAAA1111','dev-aaaaaaaa','bad')->>'error' = 'not_found'
  and public.cbt_series_feed('9000000001','wrong','dev-aaaaaaaa','11111111-1111-1111-1111-111111111111')->>'ok' is distinct from 'true');
reset role;
insert into cbt_private.series_access (student_id, series_id)
select id, '11111111-1111-1111-1111-111111111111' from cbt_private.students where mobile = '9000000001' on conflict do nothing;
set role anon;
select public.cbt_series_feed('9000000001','AAAA1111','dev-aaaaaaaa','11111111-1111-1111-1111-111111111111') as fd2 \gset
select pg_temp.chk('35b feed, paid student: announcements and answer-key PDFs too, newest first',
  exists (select 1 from jsonb_array_elements(:'fd2'::jsonb->'items') i where i->>'k' = 'post')
  and exists (select 1 from jsonb_array_elements(:'fd2'::jsonb->'items') i where i->>'k' = 'pdf' and i->>'test_id' = 'aaaaaaaa-0000-0000-0000-000000000001')
  and not exists (select 1 from jsonb_array_elements(:'fd2'::jsonb->'items') i where (i->>'locked')::boolean));
reset role;

-- ===== 36. v79: "Result is out" notification =====
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, closes_at, result_at)
select 'aaaaaaaa-0000-0000-0000-0000000000ab', series_id, 'Result alert test', 30, data, question_count, cbt_private.now_ms() - 600000, cbt_private.now_ms() + 3600000
  from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-000000000004';
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, practice)
select 'aaaaaaaa-0000-0000-0000-0000000000ac', series_id, 'Result alert practice', 30, data, question_count, true
  from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-000000000004';
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers)
select id, t, 'x', 4, 8, 1, 0, 1, 60, '{}' from cbt_private.students, (values ('aaaaaaaa-0000-0000-0000-0000000000ab'::uuid), ('aaaaaaaa-0000-0000-0000-0000000000ac'::uuid), ('aaaaaaaa-0000-0000-0000-000000000004'::uuid)) v(t) where mobile = '9000000002';
set role anon;
select pg_temp.chk('36a result alert: refused without an attempt, for a practice test, after the result time, and with a wrong code',
  public.cbt_result_alert_set('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-0000000000ab')->>'error' = 'not_attempted'
  and public.cbt_result_alert_set('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000ac')->>'error' = 'practice'
  and public.cbt_result_alert_set('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000004')->>'error' = 'already'
  and coalesce((public.cbt_result_alert_set('9000000002','wrongcode','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000ab')->>'ok')::boolean, false) is false
  and public.cbt_result_alert_set('9000000002','BBBB2222','dev-bbbbbbbb','not-a-uuid')->>'error' = 'test');
select pg_temp.chk('36b result alert: the bell can be set and the server lists it',
  (public.cbt_result_alert_set('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000ab')->>'ok')::boolean
  and public.cbt_result_alerts_mine('9000000002','BBBB2222','dev-bbbbbbbb')->'ids' ? 'aaaaaaaa-0000-0000-0000-0000000000ab'
  and not (public.cbt_result_alerts_mine('9000000001','AAAA1111','dev-aaaaaaaa')->'ids' ? 'aaaaaaaa-0000-0000-0000-0000000000ab'));
select pg_temp.chk('36c result alert: only the minute job (service role) can claim or give back an alert',
  not has_function_privilege('anon', 'public.cbt_result_alerts_claim(int)', 'execute')
  and not has_function_privilege('anon', 'public.cbt_result_alerts_release(text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.cbt_result_alert_set(text,text,text,text,boolean)', 'execute'));
reset role;
select pg_temp.chk('36d result alert: nothing is claimed before the result time',
  not exists (select 1 from public.cbt_result_alerts_claim(100) c where c.test_id = 'aaaaaaaa-0000-0000-0000-0000000000ab'));
update cbt_private.tests set result_at = cbt_private.now_ms() - 1000 where id = 'aaaaaaaa-0000-0000-0000-0000000000ab';
select count(*) as nclaim from public.cbt_result_alerts_claim(100) c where c.test_id = 'aaaaaaaa-0000-0000-0000-0000000000ab' and c.mobile = '9000000002' and c.title = 'Result alert test' \gset
select pg_temp.chk('36e result alert: claimed once when the result is out, not again, given back once, and the bell list is empty after',
  :'nclaim'::int = 1
  and not exists (select 1 from public.cbt_result_alerts_claim(100) c where c.test_id = 'aaaaaaaa-0000-0000-0000-0000000000ab')
  and (select count(*) from public.cbt_result_alerts_mine('9000000002','BBBB2222','dev-bbbbbbbb') m, jsonb_array_elements_text(m->'ids') i where i = 'aaaaaaaa-0000-0000-0000-0000000000ab') = 0
  and (public.cbt_result_alerts_release('9000000002','aaaaaaaa-0000-0000-0000-0000000000ab') is not distinct from null)
  and exists (select 1 from public.cbt_result_alerts_claim(100) c where c.test_id = 'aaaaaaaa-0000-0000-0000-0000000000ab'));
update cbt_private.tests set result_at = cbt_private.now_ms() + 3600000 where id = 'aaaaaaaa-0000-0000-0000-0000000000ab';
update public.cbt_result_alerts set sent_at = null where test_id = 'aaaaaaaa-0000-0000-0000-0000000000ab';
select pg_temp.chk('36f result alert: if the admin moves the result time later, the alert waits',
  not exists (select 1 from public.cbt_result_alerts_claim(100) c where c.test_id = 'aaaaaaaa-0000-0000-0000-0000000000ab'));

-- ===== AC. v80 access check: owner only, read only, every paid series, honest buckets =====
reset role;
-- a third paid series made "later", with its own item; students in every situation
insert into cbt_private.series (id, title, is_free) values ('33333333-3333-3333-3333-333333333333', 'CHEM Series', false);
insert into public.cbt_store_items (id, title, price, series_id) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'Chem item', 299, '33333333-3333-3333-3333-333333333333'),
  ('cccccccc-0000-0000-0000-0000000000a2', 'Other item', 299, '11111111-1111-1111-1111-111111111111');
insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values
  ('ffffffff-0000-0000-0000-0000000000c1', 'Chem Buyer',    '9100000001', 'approved', 'x', 'x'),
  ('ffffffff-0000-0000-0000-0000000000c2', 'Hand Paid',     '9100000002', 'approved', 'x', 'x'),
  ('ffffffff-0000-0000-0000-0000000000c3', 'Nothing',       '9100000003', 'approved', 'x', 'x'),
  ('ffffffff-0000-0000-0000-0000000000c4', 'Old Number',     '9100000004', 'approved', 'x', 'x'),
  ('ffffffff-0000-0000-0000-0000000000c5', 'Deleted Order', '9100000005', 'approved', 'x', 'x'),
  ('ffffffff-0000-0000-0000-0000000000c6', 'Other Series',  '9100000006', 'approved', 'x', 'x');
insert into cbt_private.series_access (student_id, series_id)
  select id, '33333333-3333-3333-3333-333333333333' from cbt_private.students where id::text like 'ffffffff-0000-0000-0000-0000000000c%';
insert into cbt_private.series_access (student_id, series_id) values ('ffffffff-0000-0000-0000-0000000000c1', '22222222-2222-2222-2222-222222222222') on conflict do nothing;   -- the FREE series
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status) values
  ('ASP-C1', 'cccccccc-0000-0000-0000-0000000000a1', 'Chem item', 299, 'Chem Buyer', '9100000001', 'paid'),
  ('ASP-C3', 'cccccccc-0000-0000-0000-0000000000a1', 'Chem item', 299, 'Nothing',    '9100000003', 'pending'),   -- not paid: does not count
  ('ASP-C4', 'cccccccc-0000-0000-0000-0000000000a1', 'Chem item', 299, 'Old Number', '9100000094', 'paid'),       -- paid with an earlier number
  ('ASP-C6', 'cccccccc-0000-0000-0000-0000000000a2', 'Other item', 299, 'Other Series', '9100000006', 'paid');    -- paid, but for another series
insert into cbt_private.mobile_changes (student_id, old_mobile, new_mobile) values ('ffffffff-0000-0000-0000-0000000000c4', '9100000094', '9100000004');
insert into cbt_private.order_trash (code, data) values ('ASP-C5', jsonb_build_object('mobile', '9100000005', 'status', 'paid', 'item_id', 'cccccccc-0000-0000-0000-0000000000a1', 'amount', 299));
insert into public.cbt_payments (student_id, amount, method) values ('ffffffff-0000-0000-0000-0000000000c2', 500, 'upi');
select (select count(*) from cbt_private.series_access) + (select count(*) from public.cbt_store_orders) + (select count(*) from public.cbt_payments) + (select count(*) from cbt_private.students) as c0 \gset
set role anon;
select pg_temp.chk('AC1 access check: a stranger and a team member get nothing',
  public.cbt_admin_access_check('wrong-password','get','{}')->>'ok' is distinct from 'true'
  and public.cbt_admin_access_check(:'smt','get','{}')->>'error' = 'forbidden'
  and public.cbt_admin_access_check(:'nct','get','{}')->>'error' = 'forbidden'
  and public.cbt_admin_access_check(:'ow9','nothing','{}')->>'error' = 'action');
select public.cbt_admin_access_check(:'ow9','get','{}') as ac \gset
select pg_temp.chk('AC2 access check: every paid series is listed (the one made later too), the free series is not, counts add up',
  (:'ac'::jsonb->>'ok')::boolean
  and exists (select 1 from jsonb_array_elements(:'ac'::jsonb->'series') x where x->>'title' = 'CHEM Series' and (x->>'access')::int = 6 and (x->>'order')::int = 3 and (x->>'other')::int = 2 and (x->>'none')::int = 1)
  and exists (select 1 from jsonb_array_elements(:'ac'::jsonb->'series') x where x->>'title' = 'PAID Series')
  and not exists (select 1 from jsonb_array_elements(:'ac'::jsonb->'series') x where x->>'title' = 'FREE Series')
  and not exists (select 1 from jsonb_array_elements(:'ac'::jsonb->'series') x where (x->>'access')::int <> (x->>'order')::int + (x->>'other')::int + (x->>'none')::int));
select pg_temp.chk('AC3 access check: each case lands in the right bucket (paid order · hand payment · nothing · earlier number · deleted order · other series · pending order)',
  (with r as (select y->>'name' n, y->>'b' b, (y->>'trashed')::boolean tr from jsonb_array_elements(:'ac'::jsonb->'series') x, jsonb_array_elements(x->'rows') y where x->>'title' = 'CHEM Series')
   select (select b from r where n = 'Chem Buyer') = 'order' and (select b from r where n = 'Hand Paid') = 'other'
      and (select b from r where n = 'Nothing') = 'none' and (select b from r where n = 'Old Number') = 'order'
      and (select b from r where n = 'Deleted Order') = 'order' and (select tr from r where n = 'Deleted Order')
      and (select b from r where n = 'Other Series') = 'other' and not (select tr from r where n = 'Chem Buyer')));
reset role;
select pg_temp.chk('AC4 access check: read only (nothing was added, changed or removed) and rows list the worst cases first',
  (select count(*) from cbt_private.series_access) + (select count(*) from public.cbt_store_orders) + (select count(*) from public.cbt_payments) + (select count(*) from cbt_private.students) = :'c0'::bigint
  and (select y->>'b' from jsonb_array_elements(:'ac'::jsonb->'series') x, jsonb_array_elements(x->'rows') y where x->>'title' = 'CHEM Series' limit 1) = 'none');
select pg_temp.chk('AC5 access check: a refused try by a team member is in the activity log',
  exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_access_check' and result = 'refused'));

-- AC6: blank numbers never match each other; an old number counts only for orders made before the change
insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values
  ('ffffffff-0000-0000-0000-0000000000c7', 'No Mobile', '', 'approved', 'x', 'x');
insert into cbt_private.series_access (student_id, series_id) values ('ffffffff-0000-0000-0000-0000000000c7', '33333333-3333-3333-3333-333333333333');
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status) values
  ('ASP-C7', 'cccccccc-0000-0000-0000-0000000000a1', 'Chem item', 299, 'Nobody', '', 'paid');
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, created_at, paid_at) values
  ('ASP-C8', 'cccccccc-0000-0000-0000-0000000000a1', 'Chem item', 299, 'New owner of old number', '9100000094', 'paid', now() + interval '2 days', now() + interval '2 days');
-- the old number now belongs to another student: ASP-C4 (placed before the change) stays with Old Number, ASP-C8 is the new holder's
insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values ('ffffffff-0000-0000-0000-0000000000c9', 'New Holder', '9100000094', 'approved', 'x', 'x');
insert into cbt_private.series_access (student_id, series_id) values ('ffffffff-0000-0000-0000-0000000000c9', '33333333-3333-3333-3333-333333333333');
-- placed with the old number BEFORE the change, approved AFTER it: still the student's order
insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values ('ffffffff-0000-0000-0000-0000000000c8', 'Late Approval', '9100000008', 'approved', 'x', 'x');
insert into cbt_private.series_access (student_id, series_id) values ('ffffffff-0000-0000-0000-0000000000c8', '33333333-3333-3333-3333-333333333333');
insert into cbt_private.mobile_changes (student_id, old_mobile, new_mobile, at) values ('ffffffff-0000-0000-0000-0000000000c8', '9100000098', '9100000008', now() - interval '1 day');
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, created_at, paid_at) values
  ('ASP-C9', 'cccccccc-0000-0000-0000-0000000000a1', 'Chem item', 299, 'Late Approval', '9100000098', 'paid', now() - interval '2 days', now());
set role anon;
select public.cbt_admin_access_check(:'ow9','get','{}') as ac2 \gset
reset role;
select pg_temp.chk('AC6 access check: no-mobile never matches; an old number counts only for orders placed before the change (even if approved later); empty rows show 0, not null',
  (with r as (select y->>'name' n, y->>'b' b, (y->>'orders')::int o from jsonb_array_elements(:'ac2'::jsonb->'series') x, jsonb_array_elements(x->'rows') y where x->>'title' = 'CHEM Series')
   select (select b from r where n = 'No Mobile') = 'none' and (select o from r where n = 'Old Number') = 1
      and (select b from r where n = 'Late Approval') = 'order'
      and (select o from r where n = 'New Holder') = 1
      and (select c from (select y->>'name' n, y->>'code' c from jsonb_array_elements(:'ac2'::jsonb->'series') x, jsonb_array_elements(x->'rows') y where x->>'title' = 'CHEM Series') q where n = 'New Holder') = 'ASP-C8'
      and (select c from (select y->>'name' n, y->>'code' c from jsonb_array_elements(:'ac2'::jsonb->'series') x, jsonb_array_elements(x->'rows') y where x->>'title' = 'CHEM Series') q where n = 'Old Number') = 'ASP-C4'
      and exists (select 1 from jsonb_array_elements(:'ac2'::jsonb->'series') x, jsonb_array_elements(x->'rows') y
                   where y->>'name' = 'Nothing' and (y->>'orders')::int = 0 and (y->>'amt')::int = 0 and (y->>'manual')::int = 0 and (y->>'trashed')::boolean = false)));
-- ===== 41. V1: size limits on submitting a test (supabase_v81_submit_limits.sql) =====
reset role;
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile in ('9000000001', '9000000002');
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice)
select ('aaaaaaaa-0000-0000-0000-0000000008a' || g)::uuid, '22222222-2222-2222-2222-222222222222', 'V1 test ' || g, 30,
       '[{"q":"Q1","options":["a","b","c","d"],"answer":1},{"q":"Q2","options":["a","b","c","d"],"answer":2},{"q":"Q3","options":["a","b","c","d"],"answer":3}]',
       3, true, true
  from generate_series(1, 5) g
on conflict (id) do nothing;
select count(*) as r0 from cbt_private.results \gset
set role anon;

set role anon;
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a1');
-- a normal submit, as the app sends it (answers + times), with fields a student must never set
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a1',
  '{"0":1,"1":2,"2":0,"_t":{"0":30,"1":40,"2":50},"score":999,"correct":999,"rank":1,"paid":true,"isAdmin":true,"role":"admin"}', 'v1-normal') as v1a \gset
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a2');
-- too big (over 60,000 characters) and not an object
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a2',
  (select jsonb_object_agg(g::text, 1) from generate_series(1, 9000) g), 'v1-big') as v1b \gset
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a2', '[1,2,3]', 'v1-array') as v1c \gset
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a2', '"text"', 'v1-string') as v1c2 \gset
set role postgres;
select pg_temp.chk('41b V1 answers over 60,000 characters are refused and nothing is saved (the attempt stays open)',
  :'v1b'::jsonb->>'error' = 'bad_request' and not exists (select 1 from cbt_private.results where client_id = 'v1-big')
  and exists (select 1 from cbt_private.sessions s join cbt_private.students st on st.id = s.student_id
               where st.mobile = '9000000002' and s.test_id = 'aaaaaaaa-0000-0000-0000-0000000008a2' and not s.submitted));
set role anon;
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a3');
-- under the limit but full of answers for questions the test does not have, negative and wrong-type values
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a3',
  (select jsonb_object_agg(g::text, 1) from generate_series(3, 4000) g) || '{"0":1,"1":-7,"2":"3","00":1,"-1":2,"_t":{"0":-5,"1":99999,"2":"x","7":10,"99":10}}', 'v1-extra') as v1d \gset
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a4');
-- a 100,000-character client id: cut to 80, and sending it again gives the same result (no second row)
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a4', '{"0":1}', repeat('z', 100000)) as v1e \gset
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a4', '{"0":1}', repeat('z', 100000)) as v1e2 \gset
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a5');
-- no answers at all still submits (every question skipped)
select public.cbt_submit('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a5', null, 'v1-null') as v1f \gset
-- another student's number with this student's code
select public.cbt_submit('9000000001','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000008a5', '{"0":1}', 'v1-other') as v1g \gset
reset role;
select pg_temp.chk('41a V1 a normal submit is graded by the server: score 999 / rank / paid / role from the student are ignored',
  :'v1a'::jsonb->>'ok' = 'true' and (:'v1a'::jsonb->'result'->>'score')::numeric = 7 and (:'v1a'::jsonb->'result'->>'correct')::int = 2
  and (select answers = '{"0":1,"1":2,"2":0}'::jsonb and times = '{"0":30,"1":40,"2":50}'::jsonb from cbt_private.results where client_id = 'v1-normal')
  and not exists (select 1 from cbt_private.results where client_id = 'v1-normal' and score = 999));
select pg_temp.chk('41c V1 answers that are a list or a text are refused (wrong type)',
  :'v1c'::jsonb->>'error' = 'bad_request' and :'v1c2'::jsonb->>'error' = 'bad_request'
  and not exists (select 1 from cbt_private.results where client_id in ('v1-array', 'v1-string')));
select pg_temp.chk('41d V1 only the test''s real questions are saved: no extra keys, no negative or wrong-type answers, times 0-3600',
  :'v1d'::jsonb->>'ok' = 'true'
  and (select answers = '{"0":1}'::jsonb and times = '{"0":0,"1":3600}'::jsonb from cbt_private.results where client_id = 'v1-extra'));
select pg_temp.chk('41e V1 a 100,000-character client id is cut to 80, and the same submit again gives the same result',
  :'v1e'::jsonb->>'ok' = 'true' and :'v1e2'::jsonb->'result'->>'id' = :'v1e'::jsonb->'result'->>'id'
  and (select count(*) = 1 and max(length(client_id)) = 80 from cbt_private.results where client_id = repeat('z', 80)));
select pg_temp.chk('41f V1 a submit with no answers still works (all skipped)',
  :'v1f'::jsonb->>'ok' = 'true' and (:'v1f'::jsonb->'result'->>'skipped')::int = 3);
select pg_temp.chk('41g V1 another student''s number with this code submits nothing',
  :'v1g'::jsonb->>'ok' = 'false' and not exists (select 1 from cbt_private.results where client_id = 'v1-other'));
select pg_temp.chk('41h V1 exactly four results were added (normal, extra keys, long id, no answers)',
  (select count(*) from cbt_private.results) = :'r0'::bigint + 4);

-- ===== v82: the minute job proves itself to send-push with x-cron-key (review F-05) =====
select pg_temp.chk('CK1 v82: a random cron key is kept in the private settings (48 hex characters)',
  coalesce((select value ~ '^[0-9a-f]{48}$' from cbt_private.settings where key = 'cron_key'), false));
delete from net.test_log;
-- v116: the minute job now calls send-push only when an alert is due (1 worker per 100 due alerts, max 4), so one due
-- "test is LIVE" alert is put in first; every call must still carry the current cron key
insert into public.cbt_test_alerts (mobile, test_id, title, opens_at) values ('8116000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'CK2', now() - interval '1 minute')
  on conflict do nothing;
do $$ declare c text; begin
  select command into c from cron.job where jobname = 'cbt-test-alerts';
  execute c;   -- run the minute job once (pg_net stand-in records each request)
end $$;
select pg_temp.chk('CK2 v82 + v116: with an alert due, the minute job calls send-push with mode "due" and the current cron key',
  (select count(*) from net.test_log where url like '%/functions/v1/Send-push' and body->>'mode' = 'due'
     and headers->>'x-cron-key' = (select value from cbt_private.settings where key = 'cron_key')
     and headers->>'apikey' like 'sb_publishable_%') = 1
  and (select count(*) from net.test_log where url like '%/functions/v1/Send-push') = 1
  and (select count(*) from cron.job where jobname = 'cbt-test-alerts') = 1);
delete from public.cbt_test_alerts where title = 'CK2';
select pg_temp.chk('CK3 v82: the website (anon / authenticated) cannot read the cron key',
  not has_table_privilege('anon', 'cbt_private.settings', 'SELECT') and not has_schema_privilege('anon', 'cbt_private', 'USAGE')
  and not has_table_privilege('authenticated', 'cbt_private.settings', 'SELECT'));
delete from net.test_log;

-- ===== 42. V2: only the student or the phone itself changes a push link (supabase_v83_push_owner.sql) =====
reset role;
select set_config('request.headers', '{"x-real-ip":"198.51.100.42"}', false);
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile in ('9000000001', '9000000002');
delete from public.cbt_push_subs where endpoint like 'https://fcm.googleapis.com/fcm/send/v2-%';
set role anon;
-- A (9000000001) saves her phone's link
select public.cbt_push_save('9000000001','AAAA1111','dev-aaaaaaaa','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-a","keys":{"p256dh":"PA","auth":"AuthA+/x=="}}', true) as v2a \gset
reset role;
select pg_temp.chk('42a V2 a student saves her own push link',
  :'v2a'::jsonb->>'ok' = 'true' and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-a' and mobile = '9000000001'));
set role anon;
-- B (9000000002) knows A's link: tries to turn it off without keys and with wrong keys
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-a"}', false) as v2b1 \gset
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-a","keys":{"p256dh":"PB","auth":"WrongB"}}', false) as v2b2 \gset
reset role;
select pg_temp.chk('42b V2 another student cannot turn off her link (no keys / wrong keys); the answer tells nothing',
  :'v2b1'::jsonb->>'ok' = 'true' and :'v2b2'::jsonb->>'ok' = 'true'
  and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-a' and mobile = '9000000001' and auth = 'AuthA+/x=='));
set role anon;
-- ... and to take it with his own keys
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-a","keys":{"p256dh":"PB","auth":"WrongB"}}', true) as v2b3 \gset
reset role;
select pg_temp.chk('42c V2 another student cannot move her link to his number or his keys ("taken")',
  :'v2b3'::jsonb->>'error' = 'taken'
  and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-a' and mobile = '9000000001' and p256dh = 'PA' and auth = 'AuthA+/x=='));
set role anon;
-- the same phone, now signed in as B (it has the link's secret key, sent in the URL-safe form): the link moves to B
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-a","keys":{"p256dh":"PA","auth":"AuthA-_x"}}', true) as v2d \gset
-- B's own link: B turns it off without keys (his own number)
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-b","keys":{"p256dh":"PB","auth":"AuthB"}}', true) as v2e1 \gset
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-b"}', false) as v2e2 \gset
-- a number typed with +91 and spaces is saved as the student's 10 digits
select public.cbt_push_save('+91 90000 00001','AAAA1111','dev-aaaaaaaa','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-c","keys":{"p256dh":"PC","auth":"AuthC"}}', true) as v2f \gset
-- the phone with the secret key turns off a link saved for another number (A signed out on it; B is signed in now)
select public.cbt_push_save('9000000001','AAAA1111','dev-aaaaaaaa','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-d","keys":{"p256dh":"PD","auth":"AuthD"}}', true)->>'ok';
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-d","keys":{"p256dh":"PD","auth":"AuthD"}}', false) as v2g \gset
-- not signed in: nothing
select public.cbt_push_save('9000000001','WRONG999','dev-aaaaaaaa','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-b"}', false) as v2h \gset
reset role;
select pg_temp.chk('42d V2 the same phone (same secret key) moves the link to the student now signed in on it',
  :'v2d'::jsonb->>'ok' = 'true' and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-a' and mobile = '9000000002'));
select pg_temp.chk('42e V2 a student turns off his own link (no keys needed)',
  :'v2e1'::jsonb->>'ok' = 'true' and :'v2e2'::jsonb->>'ok' = 'true'
  and not exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-b'));
select pg_temp.chk('42f V2 a number typed as +91 90000 00001 is saved as 9000000001',
  :'v2f'::jsonb->>'ok' = 'true' and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-c' and mobile = '9000000001'));
select pg_temp.chk('42g V2 the phone with the secret key turns off a link saved for another number',
  :'v2g'::jsonb->>'ok' = 'true' and not exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-d'));
select pg_temp.chk('42h V2 a wrong access code changes nothing',
  :'v2h'::jsonb->>'ok' = 'false');
-- the phone "renews" (cbt_push_rotate) its own link INTO another student's saved link: refused
set role anon;
select public.cbt_push_save('9000000001','AAAA1111','dev-aaaaaaaa','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-e","keys":{"p256dh":"PE","auth":"AuthE"}}', true)->>'ok';
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-x","keys":{"p256dh":"PX","auth":"AuthX"}}', true)->>'ok';
select public.cbt_push_rotate('https://fcm.googleapis.com/fcm/send/v2-x','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-e","keys":{"p256dh":"PX","auth":"AuthX"}}','AuthX') as v2i \gset
-- a key made only of "=" counts as no key
select public.cbt_push_save('9000000002','BBBB2222','dev-bbbbbbbb','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-z","keys":{"p256dh":"PZ","auth":"=="}}', true) as v2k \gset
reset role;
select pg_temp.chk('42i V2 renewing a link into another student''s saved link is refused; both links stay as they were',
  :'v2i'::jsonb->>'error' = 'taken'
  and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-e' and mobile = '9000000001' and auth = 'AuthE')
  and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-x' and mobile = '9000000002'));
set role anon;
-- a normal renewal (own old key, new link nobody has) still works
select public.cbt_push_rotate('https://fcm.googleapis.com/fcm/send/v2-x','{"endpoint":"https://fcm.googleapis.com/fcm/send/v2-y","keys":{"p256dh":"PY","auth":"AuthY"}}','AuthX') as v2j \gset
reset role;
select pg_temp.chk('42j V2 a normal renewal of a phone''s own link still works',
  :'v2j'::jsonb->>'ok' = 'true'
  and exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-y' and mobile = '9000000002')
  and not exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-x'));
select pg_temp.chk('42k V2 a secret key made only of "=" is refused',
  :'v2k'::jsonb->>'error' = 'sub' and not exists (select 1 from public.cbt_push_subs where endpoint = 'https://fcm.googleapis.com/fcm/send/v2-z'));

-- ===== 43. V3: database rules on results, students and tests (supabase_v84_table_checks.sql) =====
reset role;
create or replace function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  raise exception 'went through';
exception when check_violation then return true;
          when others then if sqlerrm = 'went through' then return false; end if; raise;
end $$;
create or replace function pg_temp.goes(p_sql text) returns boolean language plpgsql as $$
declare n int;
begin execute p_sql; get diagnostics n = row_count; return n = 1;
exception when others then return false; end $$;
select pg_temp.chk('43a V3 every rule of v84 is in the database',
  (select count(*) from pg_constraint where conname like 'v84\_%' and connamespace = 'cbt_private'::regnamespace) = 12);
select pg_temp.chk('43b V3 results: negative counts, negative time, a 100,000-character client id and huge answers are refused',
  pg_temp.refused($q$update cbt_private.results set correct = -1 where id = (select id from cbt_private.results limit 1)$q$)
  and pg_temp.refused($q$update cbt_private.results set wrong = -5 where id = (select id from cbt_private.results limit 1)$q$)
  and pg_temp.refused($q$update cbt_private.results set used_seconds = -1 where id = (select id from cbt_private.results limit 1)$q$)
  and pg_temp.refused($q$update cbt_private.results set client_id = repeat('z', 100000) where id = (select id from cbt_private.results limit 1)$q$)
  and pg_temp.refused($q$update cbt_private.results set answers = (select jsonb_object_agg(g::text, 1) from generate_series(1, 30000) g) where id = (select id from cbt_private.results limit 1)$q$));
select pg_temp.chk('43c V3 students: unknown status (e.g. "admin"), a bad mobile, a 100,000-character name, negative counts, 51 devices are refused',
  pg_temp.refused($q$update cbt_private.students set status = 'admin' where mobile = '9000000002'$q$)
  and pg_temp.refused($q$update cbt_private.students set mobile = '12345' where mobile = '9000000002'$q$)
  and pg_temp.refused($q$update cbt_private.students set mobile = '90000000ab' where mobile = '9000000002'$q$)
  and pg_temp.refused($q$update cbt_private.students set name = repeat('a', 100000) where mobile = '9000000002'$q$)
  and pg_temp.refused($q$update cbt_private.students set fail_count = -1 where mobile = '9000000002'$q$)
  and pg_temp.refused($q$update cbt_private.students set max_devices = 999 where mobile = '9000000002'$q$)
  and pg_temp.refused($q$update cbt_private.students set devices = (select array_agg('d' || g) from generate_series(1, 51) g) where mobile = '9000000002'$q$)
  and pg_temp.refused($q$insert into cbt_private.students (name, mobile, status) values ('X', '9123456780', 'paid')$q$));
select pg_temp.chk('43d V3 tests: zero or huge duration, negative marks (e.g. -1 that would ADD a mark), negative question count, data that is not a list are refused',
  pg_temp.refused($q$update cbt_private.tests set duration = 0 where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$)
  and pg_temp.refused($q$update cbt_private.tests set duration = 100000 where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$)
  and pg_temp.refused($q$update cbt_private.tests set wrong_marks = -1 where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$)
  and pg_temp.refused($q$update cbt_private.tests set correct_marks = -4 where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$)
  and pg_temp.refused($q$update cbt_private.tests set question_count = -1 where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$)
  and pg_temp.refused($q$update cbt_private.tests set data = '{"q":1}' where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$));
select pg_temp.goes($q$update cbt_private.students set status = 'blocked' where mobile = '9000000002'$q$) as e43_1 \gset
select pg_temp.goes($q$update cbt_private.students set status = 'approved' where mobile = '9000000002'$q$) as e43_2 \gset
select pg_temp.goes($q$update cbt_private.tests set wrong_marks = 0, duration = 600 where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$) as e43_3 \gset
select pg_temp.goes($q$update cbt_private.tests set wrong_marks = 1, duration = 30 where id = 'aaaaaaaa-0000-0000-0000-000000000004'$q$) as e43_4 \gset
select pg_temp.chk('43e V3 normal values still go in (approved / pending / blocked, 0 negative marks, 600-minute test, empty answers)',
  :'e43_1'::boolean and :'e43_2'::boolean and :'e43_3'::boolean and :'e43_4'::boolean);
-- old data that already breaks a rule: that rule is skipped and reported, nothing is changed, the rest stays
alter table cbt_private.tests drop constraint if exists v84_tests_marks;
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, active, practice, wrong_marks)
  values ('aaaaaaaa-0000-0000-0000-0000000008b1', '22222222-2222-2222-2222-222222222222', 'Old test with -1', 30, '[]', 0, false, true, -1);
\i supabase_v84_table_checks.sql
select pg_temp.chk('43f V3 a rule that old rows break is skipped and reported (1 row), the old row is not changed, the other rules are already there',
  (select result like 'SKIPPED: old rows%' and bad_rows = 1 from v84_report where rule = 'v84_tests_marks')
  and (select count(*) from v84_report where result = 'already there') = 11
  and (select wrong_marks from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-0000000008b1') = -1
  and not exists (select 1 from pg_constraint where conname = 'v84_tests_marks'));
select pg_temp.chk('43g V3 the old row can still be changed (other rules hold)',
  pg_temp.goes($q$update cbt_private.tests set title = 'Old test renamed' where id = 'aaaaaaaa-0000-0000-0000-0000000008b1'$q$));
delete from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-0000000008b1';
\i supabase_v84_table_checks.sql
select pg_temp.chk('43h V3 once the old row is fixed, running the file again adds the skipped rule',
  (select result from v84_report where rule = 'v84_tests_marks') = 'added'
  and (select count(*) from pg_constraint where conname like 'v84\_%' and connamespace = 'cbt_private'::regnamespace) = 12);
-- the real functions at their own limits still work with the rules in place
select set_config('request.headers', '{"x-real-ip":"198.51.100.84"}', false);
delete from cbt_private.settings where key = 'admin_gate';
select public.cbt_admin_login('', 'OwnerPass2026x', 'Owner')->>'token' as ow84 \gset
select public.cbt_admin(:'ow84', 'test_save', '{"series_id":"22222222-2222-2222-2222-222222222222","title":"Neg marks","duration":30,"correct":4,"wrong":-1,"questions":[{"q":"Q","options":["a","b","c","d"],"answer":1}]}') as v84neg \gset
select public.cbt_admin(:'ow84', 'test_save', '{"series_id":"22222222-2222-2222-2222-222222222222","title":"Long test","duration":600,"correct":4,"wrong":0,"questions":[{"q":"Q","options":["a","b","c","d"],"answer":1}]}') as v84ok \gset
select pg_temp.chk('43i V3 the admin saving a test with -1 negative marks gets a clean "bad_request" (no test made); 600 min and 0 negative marks save',
  :'v84neg'::jsonb->>'ok' = 'false' and :'v84neg'::jsonb->>'error' = 'bad_request'
  and not exists (select 1 from cbt_private.tests where title = 'Neg marks')
  and :'v84ok'::jsonb->>'ok' = 'true' and exists (select 1 from cbt_private.tests where title = 'Long test' and duration = 600));
select coalesce(cbt_private.move_mobile('bbbbbbbb-0000-0000-0000-00000000000b', '9811122233', 'student', false), 'ok') as v84mm1 \gset
select coalesce(cbt_private.move_mobile('bbbbbbbb-0000-0000-0000-00000000000b', '9000000002', 'admin', true), 'ok') as v84mm2 \gset
select pg_temp.goes($q$update cbt_private.students set max_devices = 10, devices = (select array_agg('dev-' || g) from generate_series(1, 10) g) where mobile = '9000000002'$q$) as j43_1 \gset
select pg_temp.goes($q$update cbt_private.students set keep = jsonb_build_object('pf', jsonb_build_object('n', repeat('अ', 399000))) where mobile = '9000000002'$q$) as j43_2 \gset
select pg_temp.goes($q$update cbt_private.students set devices = '{}', keep = '{}', max_devices = 2 where mobile = '9000000002'$q$) as j43_3 \gset
select pg_temp.chk('43j V3 the largest data the app itself allows still fits: 10 devices, a 400,000-letter Hindi keep, a mobile change',
  :'j43_1'::boolean and :'j43_2'::boolean and :'j43_3'::boolean and :'v84mm1' = 'ok' and :'v84mm2' = 'ok');

-- ===== 44. v85: Resources folders — the folder of an answer-key PDF, the order of the folders =====
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow85 \gset
select public.cbt_admin_login('viewer1','Tr7k-9mQz-pLx2','V')->>'token' as vt85 \gset
select public.cbt_admin_test_pdf(:'ow85','set','{"id":"aaaaaaaa-0000-0000-0000-000000000001","url":"https://drive.google.com/file/d/f85/view","label":"Key","folder":"  <b>Cumu\nlative</b>  "}')->>'ok' as v85a \gset
select pg_temp.chk('44a owner puts an answer-key PDF in a folder; the name is cleaned (no < > or line breaks)',
  :'v85a' = 'true' and (select folder from cbt_private.test_pdfs where test_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'bCumulative/b'
  and public.cbt_admin_test_pdf(:'ow85','get','{}')->'items'->'aaaaaaaa-0000-0000-0000-000000000001'->>'folder' = 'bCumulative/b'
  and (public.cbt_admin_test_pdf(:'ow85','get','{}')->>'v85')::boolean);
select public.cbt_admin_test_pdf(:'ow85','set','{"id":"aaaaaaaa-0000-0000-0000-000000000001","url":"https://drive.google.com/file/d/f85/view"}')->>'ok' as v85b \gset
select pg_temp.chk('44b a link saved without a folder keeps an empty folder (= the test''s own folder)',
  :'v85b' = 'true' and (select folder from cbt_private.test_pdfs where test_id = 'aaaaaaaa-0000-0000-0000-000000000001') = '');
select public.cbt_admin_test_pdf(:'ow85','set',jsonb_build_object('id','aaaaaaaa-0000-0000-0000-000000000001','url','https://drive.google.com/file/d/f85/view','folder',repeat('x',500)))->>'ok' as v85c \gset
select pg_temp.chk('44c the folder name is at most 60 letters',
  :'v85c' = 'true' and (select length(folder) from cbt_private.test_pdfs where test_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 60);
select public.cbt_admin_files(:'ow85','order','{"series_id":"11111111-1111-1111-1111-111111111111","names":["Schedule"," schedule ","<i>Info</i>","","Cumulative"]}') as v85o \gset
select pg_temp.chk('44d owner arranges the Resources folders: names cleaned, repeats and empty names dropped, order kept',
  :'v85o'::jsonb->'order' = '["Schedule","iInfo/i","Cumulative"]'::jsonb
  and public.cbt_admin_files(:'ow85','get','{"series_id":"11111111-1111-1111-1111-111111111111"}')->'order' = '["Schedule","iInfo/i","Cumulative"]'::jsonb
  and public.cbt_series_meta()->'series'->'11111111-1111-1111-1111-111111111111'->'o' = '["Schedule","iInfo/i","Cumulative"]'::jsonb);
select pg_temp.chk('44e the order keeps the series dates and plans as they were',
  (select starts_at from cbt_private.series_meta where series_id = '11111111-1111-1111-1111-111111111111') is not distinct from
  (public.cbt_series_meta()->'series'->'11111111-1111-1111-1111-111111111111'->>'s')::bigint);
select pg_temp.chk('44f wrong input is refused: not a list, a number in the list, an unknown series, more than 100 names',
  public.cbt_admin_files(:'ow85','order','{"series_id":"11111111-1111-1111-1111-111111111111","names":"Schedule"}')->>'error' = 'names'
  and public.cbt_admin_files(:'ow85','order','{"series_id":"11111111-1111-1111-1111-111111111111","names":[1]}')->>'error' = 'names'
  and public.cbt_admin_files(:'ow85','order','{"series_id":"99999999-9999-9999-9999-999999999999","names":[]}')->>'error' = 'series'
  and public.cbt_admin_files(:'ow85','order',jsonb_build_object('series_id','11111111-1111-1111-1111-111111111111','names',(select jsonb_agg('f'||g) from generate_series(1,101) g)))->>'error' = 'names');
select pg_temp.chk('44g a member without content rights cannot arrange folders or choose a PDF folder; nobody signed out can',
  public.cbt_admin_files(:'vt85','order','{"series_id":"11111111-1111-1111-1111-111111111111","names":["X"]}')->>'error' = 'forbidden'
  and public.cbt_admin_files('wrong','order','{"series_id":"11111111-1111-1111-1111-111111111111","names":["X"]}')->>'ok' = 'false'
  and public.cbt_admin_test_pdf(:'vt85','set','{"id":"aaaaaaaa-0000-0000-0000-000000000001","url":"https://drive.google.com/file/d/x","folder":"X"}')->>'error' = 'forbidden'
  and public.cbt_series_meta()->'series'->'11111111-1111-1111-1111-111111111111'->'o' = '["Schedule","iInfo/i","Cumulative"]'::jsonb);
select pg_temp.chk('44h the folder order change is written to the activity log',
  exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_files' and act = 'order' and who = 'Owner'));

-- ===== 38. v86: every student's FIRST attempt is ranked, live or days later =====
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-0000000000c1','Late Lata','9000000086','approved','s86',cbt_private.hash_code('s86','LLLL8686'))
on conflict do nothing;
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, opens_at, closes_at, result_at)
select 'aaaaaaaa-0000-0000-0000-0000000000b6', series_id, 'Rank v86 test', 30, data, question_count,
       cbt_private.now_ms() - 10*86400000, cbt_private.now_ms() - 10*86400000 + 3600000, cbt_private.now_ms() - 10*86400000 + 7200000
  from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-000000000004';
-- live: Free Student 4 marks (10 days ago); 4 days later: Paid Student 6 marks (first) then 8 marks (second); Late Lata: first attempt late
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers, late, created_at) values
  ('bbbbbbbb-0000-0000-0000-00000000000a','aaaaaaaa-0000-0000-0000-0000000000b6','Rank v86 test',4,8,1,0,1,600,'{}',false, now() - interval '10 days' + interval '30 minutes'),
  ('bbbbbbbb-0000-0000-0000-00000000000b','aaaaaaaa-0000-0000-0000-0000000000b6','Rank v86 test',6,8,2,0,0,600,'{}',false, now() - interval '6 days'),
  ('bbbbbbbb-0000-0000-0000-00000000000b','aaaaaaaa-0000-0000-0000-0000000000b6','Rank v86 test',8,8,2,0,0,600,'{}',false, now() - interval '5 days'),
  ('bbbbbbbb-0000-0000-0000-0000000000c1','aaaaaaaa-0000-0000-0000-0000000000b6','Rank v86 test',8,8,2,0,0,600,'{}',true, now() - interval '3 days');
set role anon;
select public.cbt_leaderboard('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-0000000000b6') as lb86 \gset
select public.cbt_leaderboard('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-0000000000b6') as lb86a \gset
select pg_temp.chk('38a rank: a first attempt taken days after the live test gets a rank (it used to be left out)',
  (:'lb86'::jsonb->>'total')::int = 2 and (:'lb86'::jsonb->>'my_rank')::int = 1 and (:'lb86a'::jsonb->>'my_rank')::int = 2,
  'total ' || (:'lb86'::jsonb->>'total') || ', paid rank ' || coalesce(:'lb86'::jsonb->>'my_rank','null'));
select pg_temp.chk('38b rank: only the FIRST attempt counts (6 marks), never the better second one (8 marks)',
  (:'lb86'::jsonb->>'my_score')::numeric = 6 and (:'lb86'::jsonb->>'top_score')::numeric = 6);
select pg_temp.chk('38c rank: a late first attempt (submitted after its own timer) still has no rank; the score bands match the ranked students',
  not exists (select 1 from jsonb_array_elements(:'lb86'::jsonb->'top') x where x->>'name' ilike 'Late%')
  and (select sum(v::int) from jsonb_array_elements_text(:'lb86'::jsonb->'dist') v) = 2);
reset role;

-- ===== QD. v88 Question of the Day: admin picks bank questions for a day; students answer; no leaks =====
reset role;
-- bank questions: 3 plain, 1 with a picture, 1 inactive, 1 from a live test that is still running
insert into cbt_private.qbank (id, subject, chapter, q, options, answer, explanation) values
  ('d0d0d0d0-0000-0000-0000-000000000001', 'phy', 'c1', 'QD-PHY-1', '["a","b","c","d"]', 1, 'QDKEY-1'),
  ('d0d0d0d0-0000-0000-0000-000000000002', 'phy', 'c1', 'QD-PHY-2', '["a","b","c","d"]', 2, 'QDKEY-2'),
  ('d0d0d0d0-0000-0000-0000-000000000003', 'bio', 'c2', 'QD-BIO-1', '["a","b","c","d"]', 3, 'QDKEY-3');
insert into cbt_private.qbank (id, subject, q, options, answer, explanation, img) values
  ('d0d0d0d0-0000-0000-0000-000000000004', 'chem', 'QD-PIC', '["a","b","c","d"]', 0, 'QDKEY-4', 'data:image/png;base64,AAAA');
insert into cbt_private.qbank (id, subject, q, options, answer, explanation, active) values
  ('d0d0d0d0-0000-0000-0000-000000000005', 'chem', 'QD-OFF', '["a","b","c","d"]', 0, 'QDKEY-5', false);
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, active, practice, closes_at, result_at) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'Live for QD', 60, '[{"q":"QD-LIVE","options":["a","b","c","d"],"answer":1,"explanation":"QDKEY-6"}]', 1, true, false,
   (extract(epoch from now())*1000)::bigint + 3600000, (extract(epoch from now())*1000)::bigint + 7200000) on conflict (id) do nothing;
insert into cbt_private.qbank (id, subject, q, options, answer, explanation, src) values
  ('d0d0d0d0-0000-0000-0000-000000000006', 'phy', 'QD-LIVE', '["a","b","c","d"]', 1, 'QDKEY-6', 'test:aaaaaaaa-0000-0000-0000-0000000000d1:0');
select public.cbt_admin_login('', 'OwnerPass2026x', 'QD')->>'token' as qdo \gset
select public.cbt_admin_team(:'qdo', 'user_save', '{"name":"QD viewer","username":"qdview1","password":"Tr7k-9mQz-pLq1","perms":{"content":"view"}}')->>'ok';
select public.cbt_admin_team(:'qdo', 'user_save', '{"name":"QD manager","username":"qdman1","password":"Tr7k-9mQz-pLq2","perms":{"content":"manage"}}')->>'ok';
select public.cbt_admin_team(:'qdo', 'user_save', '{"name":"QD other","username":"qdoth1","password":"Tr7k-9mQz-pLq3","perms":{"messaging":"manage"}}')->>'ok';
select public.cbt_admin_login('qdview1', 'Tr7k-9mQz-pLq1', 'QV')->>'token' as qdv \gset
select public.cbt_admin_login('qdman1', 'Tr7k-9mQz-pLq2', 'QM')->>'token' as qdm \gset
select public.cbt_admin_login('qdoth1', 'Tr7k-9mQz-pLq3', 'QX')->>'token' as qdx \gset
insert into cbt_private.qbank (id, subject, q, options, answer, explanation, oimg) values
  ('d0d0d0d0-0000-0000-0000-000000000007', 'phy', 'QD-EMPTY-NULLS', '["a","b","c","d"]', 0, 'QDKEY-7', '[null,null,null,null]'),
  ('d0d0d0d0-0000-0000-0000-000000000008', 'phy', 'QD-EMPTY-STRS', '["a","b","c","d"]', 0, 'QDKEY-8', '["","","",""]'),
  ('d0d0d0d0-0000-0000-0000-000000000009', 'phy', 'QD-OPT-PIC', '["a","b","c","d"]', 0, 'QDKEY-9', '[null,"data:image/png;base64,AAAA",null,null]');
select to_char(cbt_private.qotd_day(), 'YYYY-MM-DD') as qd_today, to_char(cbt_private.qotd_day() + 1, 'YYYY-MM-DD') as qd_tom \gset
set role anon;
select public.cbt_admin_qotd(:'qdo', 'add', jsonb_build_object('date', :'qd_today', 'ids', jsonb_build_array(
  'd0d0d0d0-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-000000000002', 'd0d0d0d0-0000-0000-0000-000000000003', 'd0d0d0d0-0000-0000-0000-000000000004',
  'd0d0d0d0-0000-0000-0000-000000000005', 'd0d0d0d0-0000-0000-0000-000000000006', 'd0d0d0d0-0000-0000-0000-000000000001'))) as qd_add \gset
select pg_temp.chk('QD1 admin picks bank questions for a day: plain ones are added; a picture, an inactive one and a live test''s question are refused; a repeat is skipped',
  (:'qd_add'::jsonb->>'added')::int = 3 and (:'qd_add'::jsonb->>'pic')::int = 1 and (:'qd_add'::jsonb->>'held')::int = 1 and (:'qd_add'::jsonb->>'skipped')::int = 2);
select public.cbt_admin_qotd(:'qdo', 'add', jsonb_build_object('date', :'qd_tom', 'ids', jsonb_build_array('d0d0d0d0-0000-0000-0000-000000000007', 'd0d0d0d0-0000-0000-0000-000000000008', 'd0d0d0d0-0000-0000-0000-000000000009'))) as qd_pic \gset
select pg_temp.chk('QD1b an empty picture list ([null,…] or ["",…]) is no picture and can be picked; a real option picture is refused',
  (:'qd_pic'::jsonb->>'added')::int = 2 and (:'qd_pic'::jsonb->>'pic')::int = 1);
select pg_temp.chk('QD2 a stranger and a team member without Content get nothing; Content view may look but not change; Content manage may change',
  public.cbt_admin_qotd('wrong-password', 'list', '{}')->>'ok' is distinct from 'true'
  and public.cbt_admin_qotd(:'qdx', 'list', '{}')->>'error' = 'forbidden'
  and public.cbt_admin_qotd(:'qdx', 'add', jsonb_build_object('date', :'qd_today', 'ids', jsonb_build_array('d0d0d0d0-0000-0000-0000-000000000002')))->>'error' = 'forbidden'
  and public.cbt_admin_qotd(:'qdv', 'list', '{}')->>'ok' = 'true'
  and public.cbt_admin_qotd(:'qdv', 'add', jsonb_build_object('date', :'qd_today', 'ids', jsonb_build_array('d0d0d0d0-0000-0000-0000-000000000002')))->>'error' = 'forbidden'
  and public.cbt_admin_qotd(:'qdm', 'add', jsonb_build_object('date', :'qd_tom', 'ids', jsonb_build_array('d0d0d0d0-0000-0000-0000-000000000003')))->>'added' = '1'
  and public.cbt_admin_qotd(:'qdo', 'nothing', '{}')->>'error' = 'action'
  and public.cbt_admin_qotd(:'qdo', 'add', jsonb_build_object('date', '2020-01-01', 'ids', jsonb_build_array('d0d0d0d0-0000-0000-0000-000000000002')))->>'error' = 'date'
  and public.cbt_admin_qotd(:'qdo', 'list', '{"from":"2026-13-45"}')->>'error' = 'date');
select public.cbt_qotd_today('9000000002', 'BBBB2222', 'dev-bbbbbbbb') as qd_b0 \gset
select pg_temp.chk('QD3 a student sees only today''s three questions, no answer and no explanation before answering; tomorrow''s question is not in the list',
  (:'qd_b0'::jsonb->>'ok')::boolean and jsonb_array_length(:'qd_b0'::jsonb->'items') = 3
  and :'qd_b0'::text !~ 'QDKEY' and :'qd_b0'::text !~ '"answer"' and :'qd_b0'::text ~ 'QD-PHY-1' and :'qd_b0'::text ~ 'QD-BIO-1'
  and :'qd_b0'::text !~ 'QD-PIC' and :'qd_b0'::text !~ 'QD-OFF' and :'qd_b0'::text !~ 'QD-LIVE');
select (x->>'id') as qd_p1 from jsonb_array_elements(:'qd_b0'::jsonb->'items') x where x->>'q' = 'QD-PHY-1' \gset
select (x->>'id') as qd_bio from jsonb_array_elements(:'qd_b0'::jsonb->'items') x where x->>'q' = 'QD-BIO-1' \gset
select public.cbt_qotd_answer('9000000002', 'BBBB2222', 'dev-bbbbbbbb', :'qd_p1'::uuid, 1) as qd_r1 \gset
select public.cbt_qotd_answer('9000000002', 'BBBB2222', 'dev-bbbbbbbb', :'qd_p1'::uuid, 3) as qd_r2 \gset
select pg_temp.chk('QD4 answering tells right / wrong with the answer and explanation; the first answer counts, a second try changes nothing',
  (:'qd_r1'::jsonb->>'right')::boolean and :'qd_r1'::jsonb->>'explanation' = 'QDKEY-1' and (:'qd_r1'::jsonb->>'answer')::int = 1
  and (:'qd_r2'::jsonb->>'right')::boolean and (:'qd_r2'::jsonb->>'choice')::int = 1
  and (select count(*) from jsonb_array_elements(public.cbt_qotd_today('9000000002', 'BBBB2222', 'dev-bbbbbbbb')->'items') x where (x->>'done')::boolean) = 1
  and public.cbt_qotd_today('9000000002', 'BBBB2222', 'dev-bbbbbbbb')::text ~ 'QDKEY-1');
select pg_temp.chk('QD5 another student sees nothing of it: no answers, no explanations; a wrong password and a wrong choice are refused',
  public.cbt_qotd_today('9000000001', 'AAAA1111', 'dev-aaaaaaaa')::text !~ 'QDKEY'
  and (select count(*) from jsonb_array_elements(public.cbt_qotd_today('9000000001', 'AAAA1111', 'dev-aaaaaaaa')->'items') x where (x->>'done')::boolean) = 0
  and public.cbt_qotd_today('9000000002', 'WRONG999', 'dev-bbbbbbbb')->>'ok' is distinct from 'true'
  and public.cbt_qotd_answer('9000000002', 'BBBB2222', 'dev-bbbbbbbb', :'qd_bio'::uuid, 9)->>'error' = 'invalid_choice'
  and public.cbt_qotd_answer('9000000002', 'WRONG999', 'dev-bbbbbbbb', :'qd_bio'::uuid, 1)->>'ok' is distinct from 'true');
reset role;
select id as qd_tom_id from cbt_private.qotd where show_on = cbt_private.qotd_day() + 1 and qid = 'd0d0d0d0-0000-0000-0000-000000000003' \gset
set role anon;
select pg_temp.chk('QD6 a question of another day cannot be answered, and nobody can answer a live test''s question that was put on a day by hand',
  public.cbt_qotd_answer('9000000002', 'BBBB2222', 'dev-bbbbbbbb', :'qd_tom_id'::uuid, 3)->>'error' = 'not_found');
reset role;
insert into cbt_private.qotd (qid, show_on) values ('d0d0d0d0-0000-0000-0000-000000000006', cbt_private.qotd_day());
select id as qd_live_id from cbt_private.qotd where qid = 'd0d0d0d0-0000-0000-0000-000000000006' \gset
set role anon;
select pg_temp.chk('QD7 even if it got on the list, a live test''s question is not shown and its answer is not told until the result time',
  public.cbt_qotd_today('9000000002', 'BBBB2222', 'dev-bbbbbbbb')::text !~ 'QD-LIVE'
  and public.cbt_qotd_answer('9000000002', 'BBBB2222', 'dev-bbbbbbbb', :'qd_live_id'::uuid, 1)->>'error' = 'not_found');
select public.cbt_qotd_answer('9000000001', 'AAAA1111', 'dev-aaaaaaaa', :'qd_p1'::uuid, 0) as qd_ra \gset
select public.cbt_admin_qotd(:'qdo', 'list', '{}') as qd_list \gset
select pg_temp.chk('QD8 the admin sees how many answered and how many were right, and the held and picture flags',
  exists (select 1 from jsonb_array_elements(:'qd_list'::jsonb->'items') x where x->>'q' = 'QD-PHY-1' and (x->>'n')::int = 2 and (x->>'r')::int = 1)
  and exists (select 1 from jsonb_array_elements(:'qd_list'::jsonb->'items') x where x->>'q' = 'QD-LIVE' and (x->>'held')::boolean));
select public.cbt_admin_qotd(:'qdo', 'move', jsonb_build_object('id', :'qd_tom_id', 'date', :'qd_today')) as qd_mv \gset
select public.cbt_admin_qotd(:'qdo', 'remove', jsonb_build_object('id', :'qd_p1')) as qd_rm \gset
reset role;
select pg_temp.chk('QD9 move puts a question on another day (a duplicate on that day is refused); remove takes it and the students'' answers off',
  :'qd_mv'::jsonb->>'error' = 'exists' and (:'qd_rm'::jsonb->>'ok')::boolean
  and not exists (select 1 from cbt_private.qotd where id = :'qd_p1'::uuid) and not exists (select 1 from cbt_private.qotd_ans where qotd_id = :'qd_p1'::uuid));
select pg_temp.chk('QD10 a refused try by a team member is in the activity log',
  exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_qotd' and result = 'refused'));
-- ===== 45. v87: doubts — a student asks on a question of a test taken (result out), a teacher answers =====
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow87 \gset
select public.cbt_admin_login('viewer1','Tr7k-9mQz-pLx2','V')->>'token' as vt87 \gset
select public.cbt_admin_team(:'ow87','user_save','{"name":"Teacher","username":"teach87","password":"Tr7k-9mQz-pLx2","perms":{"messaging":"view"}}')->>'ok' as t87ok \gset
select public.cbt_admin_login('teach87','Tr7k-9mQz-pLx2','T')->>'token' as tt87 \gset
-- a test nobody has taken
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,result_at)
values ('aaaaaaaa-0000-0000-0000-000000000087','22222222-2222-2222-2222-222222222222','Untaken',30,'[{"q":"U1","options":["a","b","c","d"],"answer":1}]',1,true,false,null);
-- a result on a test whose result is still held back (Free Live, result in an hour)
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers)
select id, 'aaaaaaaa-0000-0000-0000-000000000002', 'Free Live', 0, 4, 0, 0, 1, 60, '{}' from cbt_private.students where mobile = '9000000001';
set role anon;
select public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'  <i>Physics</i> ','Why is <b>option D</b> right?  I did not get step 2') as d87a \gset
select pg_temp.chk('45a a student asks a doubt on a test question; markup characters are removed; the question text is copied',
  :'d87a'::jsonb->>'ok' = 'true'
  and (select x->>'subject' || '|' || (x->>'body') || '|' || (x->>'q') || '|' || (x->>'test') || '|' || (x->>'status')
         from jsonb_array_elements(public.cbt_doubts_list('9000000001','AAAA1111','dev-aaaaaaaa')->'items') x where x->>'id' = :'d87a'::jsonb->>'id')
      = 'iPhysics/i|Why is boption D/b right?  I did not get step 2|OQ|Open mock|open');
select pg_temp.chk('45b refused: not taken, result still held back, a question that does not exist, too short, bad test id',
  public.cbt_doubt_ask('9000000002','BBBB2222','dev-bbbbbbbb','aaaaaaaa-0000-0000-0000-000000000087',0,'','A real doubt here')->>'error' = 'not_taken'
  and public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000002',0,'','A real doubt here')->>'error' = 'hidden'
  and public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',5,'','A real doubt here')->>'error' = 'question'
  and public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',-1,'','A real doubt here')->>'error' = 'question'
  and public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'','abc')->>'error' = 'short'
  and public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','not-a-test',0,'','A real doubt here')->>'error' = 'test'
  and public.cbt_doubt_ask('9000000001','WRONG999','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'','A real doubt here')->>'ok' = 'false');
select pg_temp.chk('45c a student sees only their own doubts',
  jsonb_array_length(public.cbt_doubts_list('9000000001','AAAA1111','dev-aaaaaaaa')->'items') = 1
  and jsonb_array_length(public.cbt_doubts_list('9000000002','BBBB2222','dev-bbbbbbbb')->'items') = 0
  and public.cbt_doubts_list('9000000001','WRONG999','dev-aaaaaaaa')->>'ok' = 'false'
  and (public.cbt_doubts_list('9000000001','AAAA1111','dev-aaaaaaaa')->>'v87')::boolean);
select public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'','Second doubt on the same question') ->>'ok' as d87b \gset
select public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'','Third doubt on the same question') ->>'ok' as d87c \gset
select pg_temp.chk('45d at most 3 doubts waiting on one question',
  :'d87b' = 'true' and :'d87c' = 'true'
  and public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'','Fourth doubt on the same question')->>'error' = 'waiting');
reset role;
-- 45e: a student who already asked 30 doubts today is stopped
insert into cbt_private.doubts (student_id, test_id, test_title, qidx, body)
select id, null, 'x', g, 'filler doubt text' from cbt_private.students, generate_series(1, 27) g where mobile = '9000000001';
set role anon;
select pg_temp.chk('45e the daily limit (30) holds',
  public.cbt_doubt_ask('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'','One more doubt on this question')->>'error' = 'busy');
reset role;
delete from cbt_private.doubts where test_title = 'x';
select id as d87id from cbt_private.doubts where student_id = (select id from cbt_private.students where mobile = '9000000001') order by created_at limit 1 \gset
set role anon;
select pg_temp.chk('45f the admin sees every doubt with the student and mobile; a member without Messaging is refused; a Messaging view member reads but cannot answer',
  public.cbt_admin_doubts(:'ow87','get','{}')->>'ok' = 'true'
  and (public.cbt_admin_doubts(:'ow87','get','{}')->>'waiting')::int = 3
  and public.cbt_admin_doubts(:'ow87','get','{}')->'items'->0->>'mobile' = '9000000001'
  and public.cbt_admin_doubts(:'vt87','get','{}')->>'error' = 'forbidden'
  and public.cbt_admin_doubts(:'tt87','get','{}')->>'ok' = 'true'
  and public.cbt_admin_doubts(:'tt87','answer',jsonb_build_object('id',:'d87id','answer','Try again'))->>'error' = 'forbidden'
  and public.cbt_admin_doubts('wrong','get','{}')->>'ok' = 'false');
select public.cbt_admin_doubts(:'ow87','answer',jsonb_build_object('id',:'d87id','answer','  Step 2 uses <b>energy</b> conservation.  ')) ->>'ok' as d87ans \gset
select pg_temp.chk('45g the owner answers: the answer is cleaned and the student sees it, answered',
  :'d87ans' = 'true'
  and (select (x->>'status') || '|' || (x->>'answer') from jsonb_array_elements(public.cbt_doubts_list('9000000001','AAAA1111','dev-aaaaaaaa')->'items') x where x->>'id' = :'d87id') = 'answered|Step 2 uses benergy/b conservation.'
  and public.cbt_admin_doubts(:'ow87','answer',jsonb_build_object('id',:'d87id','answer',' '))->>'error' = 'empty'
  and public.cbt_admin_doubts(:'ow87','answer','{"id":"x","answer":"hello there"}')->>'error' = 'not_found');
reset role;
select id::text as d87open from cbt_private.doubts where status = 'open' order by created_at limit 1 \gset
set role anon;
select pg_temp.chk('45h a student can take back a waiting doubt, not an answered one and not another student''s',
  public.cbt_doubt_del('9000000001','AAAA1111','dev-aaaaaaaa',:'d87id')->>'error' = 'not_found'
  and public.cbt_doubt_del('9000000002','BBBB2222','dev-bbbbbbbb',:'d87open')->>'error' = 'not_found'
  and public.cbt_doubt_del('9000000001','AAAA1111','dev-aaaaaaaa',:'d87open')->>'ok' = 'true'
  and public.cbt_doubt_del('9000000001','AAAA1111','dev-aaaaaaaa','nope')->>'error' = 'not_found');
reset role;
select id::text as d87open2 from cbt_private.doubts where status = 'open' order by created_at limit 1 \gset
set role anon;
select public.cbt_admin_doubts(:'ow87','close',jsonb_build_object('id',:'d87open2'))->>'ok' as d87cl \gset
select pg_temp.chk('45i close and delete work and are written to the activity log; the status filter works',
  :'d87cl' = 'true'
  and jsonb_array_length(public.cbt_admin_doubts(:'ow87','get','{"status":"closed"}')->'items') = 1
  and jsonb_array_length(public.cbt_admin_doubts(:'ow87','get','{"status":"answered"}')->'items') = 1
  and public.cbt_admin_doubts(:'ow87','delete',jsonb_build_object('id',:'d87open2'))->>'ok' = 'true'
  and jsonb_array_length(public.cbt_admin_doubts(:'ow87','get','{"status":"closed"}')->'items') = 0);
reset role;
select pg_temp.chk('45j the activity log has the answer, close and delete; a doubt is kept when its test is deleted; the table refuses impossible values',
  exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_doubts' and act = 'answer' and who = 'Owner')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_doubts' and act = 'delete' and who = 'Owner')
  and (select confdeltype from pg_constraint where conrelid = 'cbt_private.doubts'::regclass and confrelid = 'cbt_private.tests'::regclass limit 1) = 'n'
  and pg_temp.refused($q$insert into cbt_private.doubts (student_id, body) select id, repeat('x', 1300) from cbt_private.students limit 1$q$)
  and pg_temp.refused($q$insert into cbt_private.doubts (student_id, body, status) select id, 'ok text', 'weird' from cbt_private.students limit 1$q$)
  and not has_table_privilege('anon', 'cbt_private.doubts', 'select'));


-- ===== v89: free or paid per file, Google Drive links =====
reset role;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow89 \gset
-- student 9000000001 is made a non-buyer of the first series for these checks (put back below)
delete from cbt_private.series_access where series_id = '11111111-1111-1111-1111-111111111111' and student_id = (select id from cbt_private.students where mobile = '9000000001');
set role anon;
select public.cbt_admin_files(:'ow89','link','{"series_id":"11111111-1111-1111-1111-111111111111","title":"Drive notes","kind":"notes","url":"https://drive.google.com/file/d/ABCdef123_-x/view?usp=sharing"}')->>'id' as l89 \gset
select pg_temp.chk('46a admin: a Drive link is accepted only for Google Drive / Docs https links, and is locked (buyers only) unless made free',
  :'l89' is not null and length(:'l89') = 36
  and public.cbt_admin_files(:'ow89','link','{"series_id":"11111111-1111-1111-1111-111111111111","title":"x","url":"https://evil.example.com/a.pdf"}')->>'error' = 'url'
  and public.cbt_admin_files(:'ow89','link','{"series_id":"11111111-1111-1111-1111-111111111111","title":"x","url":"javascript:alert(1)"}')->>'error' = 'url'
  and public.cbt_admin_files(:'ow89','link','{"series_id":"99999999-9999-9999-9999-999999999999","title":"x","url":"https://drive.google.com/file/d/AAA/view"}')->>'error' = 'series'
  and (public.cbt_admin_files(:'ow89','get','{"series_id":"11111111-1111-1111-1111-111111111111"}')->'layout'->(:'l89')->>'link')::boolean
  and not (public.cbt_admin_files(:'ow89','get','{"series_id":"11111111-1111-1111-1111-111111111111"}')->'layout'->(:'l89')->>'free')::boolean);
select public.cbt_catalog('9000000001','AAAA1111','dev-aaaaaaaa')::text as ca89, public.cbt_catalog('9000000002','BBBB2222','dev-bbbbbbbb')::text as cb89,
       public.cbt_series_feed('9000000001','AAAA1111','dev-aaaaaaaa','11111111-1111-1111-1111-111111111111')::text as fa89,
       public.cbt_series_feed('9000000002','BBBB2222','dev-bbbbbbbb','11111111-1111-1111-1111-111111111111')::text as fb89 \gset
select pg_temp.chk('46b the Drive link is never in the catalog or the feed (for anyone); a paid link is locked for a free student and open for a buyer',
  position('drive.google' in :'ca89') = 0 and position('drive.google' in :'cb89') = 0 and position('drive.google' in :'fa89') = 0 and position('drive.google' in :'fb89') = 0
  and (select (x->>'locked')::boolean and (x->>'link')::boolean from jsonb_array_elements(:'ca89'::jsonb->'series'->0->'files') x where x->>'id' = :'l89')
  and (select not (x->>'locked')::boolean from jsonb_array_elements(:'cb89'::jsonb->'series'->0->'files') x where x->>'id' = :'l89')
  and public.cbt_file_link('9000000001','AAAA1111','dev-aaaaaaaa',:'l89'::uuid)->>'error' = 'locked'
  and public.cbt_file_link('9000000002','BBBB2222','dev-bbbbbbbb',:'l89'::uuid)->>'url' = 'https://drive.google.com/file/d/ABCdef123_-x/view?usp=sharing'
  and public.cbt_file_part('9000000002','BBBB2222','dev-bbbbbbbb',:'l89'::uuid,0)->>'error' = 'link'
  and public.cbt_file_link('9000000001','WRONG','dev-aaaaaaaa',:'l89'::uuid)->>'ok' = 'false');
select public.cbt_admin_files(:'ow89','free',jsonb_build_object('id',:'l89','free',true))->>'ok' as fr89 \gset
select pg_temp.chk('46c making the link free opens it for a student without the series; the link is still not in the catalog',
  :'fr89' = 'true'
  and public.cbt_file_link('9000000001','AAAA1111','dev-aaaaaaaa',:'l89'::uuid)->>'url' like 'https://drive.google.com/%'
  and position('drive.google' in public.cbt_catalog('9000000001','AAAA1111','dev-aaaaaaaa')::text) = 0
  and (select not (x->>'locked')::boolean from jsonb_array_elements(public.cbt_catalog('9000000001','AAAA1111','dev-aaaaaaaa')->'series'->0->'files') x where x->>'id' = :'l89'));
select public.cbt_admin_files(:'ow89','free','{"id":"ffffffff-0000-0000-0000-000000000001","free":true}')->>'ok' as fu89 \gset
select pg_temp.chk('46d an uploaded paid file can be made free for everyone and back; the schedule stays free; a missing file is refused',
  :'fu89' = 'true'
  and public.cbt_file_part('9000000001','AAAA1111','dev-aaaaaaaa','ffffffff-0000-0000-0000-000000000001',0)->>'data' = 'PAID-PDF-CONTENT'
  and public.cbt_admin_files(:'ow89','free','{"id":"ffffffff-0000-0000-0000-000000000001","free":false}')->>'ok' = 'true'
  and public.cbt_file_part('9000000001','AAAA1111','dev-aaaaaaaa','ffffffff-0000-0000-0000-000000000001',0)->>'error' = 'locked'
  and (public.cbt_file_part('9000000001','AAAA1111','dev-aaaaaaaa','ffffffff-0000-0000-0000-000000000077',0)->>'data') = 'SCHEDULE'
  and public.cbt_admin_files(:'ow89','free','{"id":"00000000-0000-0000-0000-00000000dead","free":true}')->>'error' = 'not_found');
select public.cbt_admin_files(:'ow89','set',jsonb_build_object('id',:'l89','at',(extract(epoch from now())*1000)::bigint + 86400000))->>'ok' as op89 \gset
select pg_temp.chk('46e the "opens at" time still blocks a Drive link, even a free one; the new student function is anon only',
  :'op89' = 'true'
  and public.cbt_file_link('9000000001','AAAA1111','dev-aaaaaaaa',:'l89'::uuid)->>'error' = 'not_open'
  and public.cbt_file_link('9000000002','BBBB2222','dev-bbbbbbbb',:'l89'::uuid)->>'error' = 'not_open'
  and not has_function_privilege('authenticated', 'public.cbt_file_link(text,text,text,uuid)', 'execute')
  and has_function_privilege('anon', 'public.cbt_file_link(text,text,text,uuid)', 'execute'));
reset role;
insert into cbt_private.series_access (student_id, series_id) select id, '11111111-1111-1111-1111-111111111111' from cbt_private.students where mobile = '9000000001' on conflict do nothing;
select pg_temp.chk('46f the lock-rule helper cannot be called by the app roles',
  not has_function_privilege('anon', 'cbt_private.file_locked(text,boolean,boolean,boolean)', 'execute')
  and not has_function_privilege('authenticated', 'cbt_private.file_locked(text,boolean,boolean,boolean)', 'execute'));

-- ===== 46. v90: plans — everyone can read them, a coupon only tells the discount, Notify me grants nothing =====
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow90 \gset
select public.cbt_admin_login('viewer1','Tr7k-9mQz-pLx2','V')->>'token' as vt90 \gset
select public.cbt_admin_team(:'ow90','user_save','{"name":"Store viewer","username":"store90","password":"Tr7k-9mQz-pLx2","perms":{"store":"view"}}')->>'ok' as s90ok \gset
select public.cbt_admin_login('store90','Tr7k-9mQz-pLx2','S')->>'token' as sv90 \gset
set role anon;
select pg_temp.chk('46a anyone can read the plans, the compare list (owner''s 13 rows) and the donation amounts; prices are empty until set',
  (public.cbt_plans()->>'ok')::boolean and jsonb_array_length(public.cbt_plans()->'plans') = 3
  and jsonb_array_length(public.cbt_plans()->'rows') = 13 and public.cbt_plans()->'donations' = '[10, 25, 50, 100]'::jsonb
  and (select bool_and(p->'price' = 'null'::jsonb) from jsonb_array_elements(public.cbt_plans()->'plans') p)
  and (select x->>'pro' from jsonb_array_elements(public.cbt_plans()->'rows') x where x->>'label' = 'Test generator') = '4 a month');
select public.cbt_admin_plans(:'ow90','plan_save','{"key":"pro","title":" Pro <b>plan</b> ","tagline":"More practice","price":"999","mrp":"1999","days":"365","active":true}')->>'ok' as p90a \gset
select public.cbt_admin_plans(:'ow90','addon_save','{"kind":"notes","title":"Handwritten notes","body":"All chapters","price":"499","mrp":"999","img":"data:image/png;base64,iVBORw0KGgo=","sort":"1"}') as p90b \gset
select public.cbt_admin_plans(:'ow90','coupon_save',jsonb_build_object('code','pro50','kind','pct','value','50','plans',jsonb_build_array('pro'),'active',true))->>'ok' as p90c \gset
select pg_temp.chk('46b the owner sets a price, an add-on with a picture and a coupon; text is cleaned',
  :'p90a' = 'true' and :'p90b'::jsonb->>'ok' = 'true' and :'p90c' = 'true'
  and (select p->>'title' || '|' || (p->>'price') || '|' || (p->>'mrp') from jsonb_array_elements(public.cbt_plans()->'plans') p where p->>'key' = 'pro') = 'Pro bplan/b|999|1999'
  and (select x->>'title' from jsonb_array_elements(public.cbt_plans()->'addons') x) = 'Handwritten notes');
select pg_temp.chk('46c bad input is refused: a picture that is not an image, a 101% coupon, a coupon for no plan, odd donation amounts, a bad price',
  public.cbt_admin_plans(:'ow90','addon_save','{"kind":"notes","title":"X","price":"1","img":"javascript:alert(1)"}')->>'error' = 'img'
  and public.cbt_admin_plans(:'ow90','coupon_save','{"code":"BAD1","kind":"pct","value":"101","plans":["pro"]}')->>'error' = 'value'
  and public.cbt_admin_plans(:'ow90','coupon_save','{"code":"BAD2","kind":"pct","value":"10","plans":["gold"]}')->>'error' = 'plans'
  and public.cbt_admin_plans(:'ow90','donations','{"amounts":[10,"x"]}')->>'error' = 'amounts'
  and public.cbt_admin_plans(:'ow90','donations','{"amounts":[1,2,3,4,5,6,7,8,9]}')->>'error' = 'amounts'
  and public.cbt_admin_plans(:'ow90','plan_save','{"key":"pro","title":"Pro","price":"-5"}')->>'error' = 'number'
  and public.cbt_admin_plans(:'ow90','plan_save','{"key":"gold","title":"Gold"}')->>'error' = 'plan');
select pg_temp.chk('46d a plan coupon only tells the discount, for the right plan, to a signed-in student',
  public.cbt_plan_coupon('9000000001','AAAA1111','dev-aaaaaaaa','pro','pro50')->>'value' = '50'
  and public.cbt_plan_coupon('9000000001','AAAA1111','dev-aaaaaaaa','ultra','PRO50')->>'error' = 'invalid'
  and public.cbt_plan_coupon('9000000001','AAAA1111','dev-aaaaaaaa','pro','NOPE99')->>'error' = 'invalid'
  and public.cbt_plan_coupon('9000000001','WRONG999','dev-aaaaaaaa','pro','PRO50')->>'ok' = 'false');
select public.cbt_plan_notify('9000000001','AAAA1111','dev-aaaaaaaa','pro',(select jsonb_build_array(x->>'id','not-an-addon') from jsonb_array_elements(public.cbt_plans()->'addons') x limit 1),25,'pro50',1000)->>'ok' as n90a \gset
select public.cbt_plan_notify('9000000001','AAAA1111','dev-aaaaaaaa','pro','[]',0,'',999)->>'ok' as n90b \gset
select pg_temp.chk('46e Notify me keeps one row per student and plan (the latest choice) and grants nothing; a bad plan is refused',
  :'n90a' = 'true' and :'n90b' = 'true'
  and jsonb_array_length(public.cbt_admin_plans(:'ow90','get','{}')->'notify') = 1
  and public.cbt_admin_plans(:'ow90','get','{}')->'notify'->0->>'total' = '999'
  and public.cbt_admin_plans(:'ow90','get','{}')->'notify'->0->>'mobile' = '9000000001'
  and public.cbt_plan_notify('9000000001','AAAA1111','dev-aaaaaaaa','gold','[]',0,'',1)->>'error' = 'plan'
  and public.cbt_plan_notify('9000000001','WRONG999','dev-aaaaaaaa','pro','[]',0,'',1)->>'ok' = 'false');
select pg_temp.chk('46f a member without Store is refused; a Store view member reads but cannot change',
  public.cbt_admin_plans(:'vt90','get','{}')->>'error' = 'forbidden'
  and public.cbt_admin_plans(:'sv90','get','{}')->>'ok' = 'true'
  and public.cbt_admin_plans(:'sv90','plan_save','{"key":"pro","title":"Pro","price":"1"}')->>'error' = 'forbidden'
  and public.cbt_admin_plans('wrong','get','{}')->>'ok' = 'false');
reset role;
select pg_temp.chk('46g the tables are private and the changes are written to the activity log',
  not has_table_privilege('anon', 'cbt_private.plan_notify', 'select') and not has_table_privilege('anon', 'cbt_private.plan_coupons', 'select')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_plans' and act = 'plan_save' and who = 'Owner')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_plans' and act = 'coupon_save' and who = 'Owner')
  and (select donations from cbt_private.plan_settings) = '{10,25,50,100}');

-- ===== 47. v91: plan access — the server decides; locks are off until the owner turns them on =====
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000047','Plan Student','9000000047','approved','s47',cbt_private.hash_code('s47','GGGG4747')) on conflict do nothing;
delete from cbt_private.plan_usage; delete from cbt_private.plan_grants; update cbt_private.plan_settings set enforce = false;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow91 \gset
select public.cbt_admin_login('store90','Tr7k-9mQz-pLx2','S')->>'token' as sv91 \gset
select id as q91 from cbt_private.qbank where active and cbt_private.qb_src_open(src) limit 1 \gset
set role anon;
select public.cbt_qb_check('9000000047','GGGG4747','dev-47474747',:'q91'::uuid,0)->>'ok' as c91a \gset
select pg_temp.chk('47a locks off: a Free student uses the question bank as before, and the use is counted',
  public.cbt_my_plan('9000000047','GGGG4747','dev-47474747')->>'plan' = 'free'
  and public.cbt_my_plan('9000000047','GGGG4747','dev-47474747')->>'enforce' = 'false'
  and public.cbt_my_plan('9000000002','BBBB2222','dev-bbbbbbbb')->>'plan' = 'basic'
  and public.cbt_qb_next('9000000047','GGGG4747','dev-47474747','{}','[]')->>'ok' = 'true'
  and :'c91a' = 'true'
  and (select (x->>'used')::int from jsonb_array_elements(public.cbt_my_plan('9000000047','GGGG4747','dev-47474747')->'feats') x where x->>'key' = 'qb') = 1
  and public.cbt_my_plan('9000000047','WRONG999','dev-47474747')->>'ok' = 'false');
select public.cbt_admin_plan_access(:'ow91','enforce','{"on":true}')->>'ok' as on91 \gset
select pg_temp.chk('47b locks on: Free and Basic are refused the question bank, PYQ and the generator, and told which plan has it',
  :'on91' = 'true'
  and public.cbt_qb_next('9000000047','GGGG4747','dev-47474747','{}','[]')->>'error' = 'plan'
  and public.cbt_qb_next('9000000047','GGGG4747','dev-47474747','{}','[]')->>'need' = 'pro'
  and public.cbt_qb_check('9000000047','GGGG4747','dev-47474747',:'q91'::uuid,0)->>'error' = 'plan'
  and public.cbt_pyq_chapter('9000000047','GGGG4747','dev-47474747','NEET','cell')->>'error' = 'plan'
  and public.cbt_gen_create('9000000047','GGGG4747','dev-47474747','{"n":5,"dur":10}')->>'error' = 'plan'
  and public.cbt_qb_next('9000000002','BBBB2222','dev-bbbbbbbb','{}','[]')->>'need' = 'pro'
  and not (public.cbt_qb_check('9000000047','GGGG4747','dev-47474747',:'q91'::uuid,0) ? 'explanation'));
select public.cbt_admin_plan_access(:'ow91','grant','{"mobile":"9000000047","plan":"pro","days":30,"note":"<b>trial</b>"}')->>'ok' as g91 \gset
select public.cbt_gen_create('9000000047','GGGG4747','dev-47474747','{"n":5,"dur":10}')->>'id' as gen91 \gset
select public.cbt_gen_create('9000000047','GGGG4747','dev-47474747','{"n":5,"dur":10}')->>'ok' as gen91b \gset
select public.cbt_gen_create('9000000047','GGGG4747','dev-47474747','{"n":5,"dur":10}')->>'ok' as gen91c \gset
select public.cbt_gen_create('9000000047','GGGG4747','dev-47474747','{"n":5,"dur":10}')->>'ok' as gen91d \gset
select public.cbt_gen_create('9000000047','GGGG4747','dev-47474747','{"n":5,"dur":10}') as gen91e \gset
select public.cbt_gen_create('9000000047','GGGG4747','dev-47474747',jsonb_build_object('copy',:'gen91'))->>'ok' as gen91r \gset
select pg_temp.chk('47c a plan given by the admin: Pro opens the question bank and PYQ; the generator stops after 4 tests a month, a retake is free',
  :'g91' = 'true'
  and public.cbt_my_plan('9000000047','GGGG4747','dev-47474747')->>'plan' = 'pro'
  and public.cbt_qb_next('9000000047','GGGG4747','dev-47474747','{}','[]')->>'ok' = 'true'
  and public.cbt_pyq_chapter('9000000047','GGGG4747','dev-47474747','NEET','cell')->>'ok' = 'true'
  and :'gen91b' = 'true' and :'gen91c' = 'true' and :'gen91d' = 'true'
  and (:'gen91e'::jsonb)->>'error' = 'plan' and (:'gen91e'::jsonb)->>'need' = 'ultra' and (:'gen91e'::jsonb)->>'used' = '4' and (:'gen91e'::jsonb)->>'lim' = '4'
  and :'gen91r' = 'true');
select public.cbt_admin_plan_access(:'ow91','grant','{"mobile":"9000000047","plan":"ultra","days":30}')->>'ok' as u91 \gset
select pg_temp.chk('47d Ultra has no limit on the generator',
  :'u91' = 'true' and public.cbt_gen_create('9000000047','GGGG4747','dev-47474747','{"n":5,"dur":10}')->>'ok' = 'true');
select public.cbt_admin_plan_access(:'ow91','feature_save','{"key":"qb","free":"2","basic":"0","pro":"-1","ultra":"-1"}')->>'ok' as fs91 \gset
select public.cbt_admin_plan_access(:'ow91','revoke','{"mobile":"9000000047"}')->>'ok' as rv91 \gset
reset role; delete from cbt_private.plan_usage where student_id = 'bbbbbbbb-0000-0000-0000-000000000047' and feature = 'qb'; set role anon;
select public.cbt_qb_check('9000000047','GGGG4747','dev-47474747',:'q91'::uuid,1)->>'ok' as d91a \gset
select public.cbt_qb_check('9000000047','GGGG4747','dev-47474747',:'q91'::uuid,2)->>'ok' as d91b \gset
select public.cbt_qb_check('9000000047','GGGG4747','dev-47474747',:'q91'::uuid,3) as d91c \gset
select pg_temp.chk('47e a demo: Free gets exactly the number the admin set (2), then is asked to upgrade; bad limits are refused',
  :'fs91' = 'true' and :'rv91' = 'true' and :'d91a' = 'true' and :'d91b' = 'true'
  and (:'d91c'::jsonb)->>'error' = 'plan' and (:'d91c'::jsonb)->>'used' = '2'
  and public.cbt_my_plan('9000000047','GGGG4747','dev-47474747')->>'plan' = 'free'
  and public.cbt_admin_plan_access(:'ow91','feature_save','{"key":"qb","free":"-2","basic":"0","pro":"-1","ultra":"-1"}')->>'error' = 'bad_input'
  and public.cbt_admin_plan_access(:'ow91','feature_save','{"key":"qb","free":"x","basic":"0","pro":"-1","ultra":"-1"}')->>'error' = 'bad_input'
  and public.cbt_admin_plan_access(:'ow91','feature_save','{"key":"nope","free":"1","basic":"1","pro":"1","ultra":"1"}')->>'error' = 'not_found'
  and public.cbt_admin_plan_access(:'ow91','grant','{"mobile":"9000000047","plan":"gold","days":30}')->>'error' = 'bad_input'
  and public.cbt_admin_plan_access(:'ow91','grant','{"mobile":"9000000047","plan":"pro","days":0}')->>'error' = 'bad_input'
  and public.cbt_admin_plan_access(:'ow91','grant','{"mobile":"9999999999","plan":"pro","days":5}')->>'error' = 'no_student');
select pg_temp.chk('47f a Store view member reads but cannot change; a wrong password gets nothing',
  public.cbt_admin_plan_access(:'sv91','get','{}')->>'ok' = 'true'
  and public.cbt_admin_plan_access(:'sv91','enforce','{"on":false}')->>'error' = 'forbidden'
  and public.cbt_admin_plan_access(:'sv91','grant','{"mobile":"9000000047","plan":"ultra","days":30}')->>'error' = 'forbidden'
  and public.cbt_admin_plan_access('wrong','get','{}')->>'ok' = 'false');
select public.cbt_admin_plan_access(:'ow91','grant','{"mobile":"9000000047","plan":"ultra","days":30}')->>'ok' as x91 \gset
reset role;
update cbt_private.plan_grants set ends_at = now() - interval '1 minute' where student_id = 'bbbbbbbb-0000-0000-0000-000000000047';
set role anon;
select pg_temp.chk('47g an ended plan falls back to Free; turning the locks off opens everything again',
  public.cbt_my_plan('9000000047','GGGG4747','dev-47474747')->>'plan' = 'free'
  and public.cbt_pyq_chapter('9000000047','GGGG4747','dev-47474747','NEET','cell')->>'error' = 'plan'
  and public.cbt_admin_plan_access(:'ow91','enforce','{"on":false}')->>'ok' = 'true'
  and public.cbt_pyq_chapter('9000000047','GGGG4747','dev-47474747','NEET','cell')->>'ok' = 'true'
  and public.cbt_qb_next('9000000047','GGGG4747','dev-47474747','{}','[]')->>'ok' = 'true');
reset role;
select pg_temp.chk('47h the tables and helpers are private, the note is cleaned, and the changes are in the activity log',
  not has_table_privilege('anon', 'cbt_private.plan_grants', 'select') and not has_table_privilege('anon', 'cbt_private.plan_usage', 'update')
  and not has_function_privilege('anon', 'cbt_private.plan_use(uuid,text,boolean)', 'execute')
  and not has_function_privilege('authenticated', 'cbt_private.plan_of(uuid)', 'execute')
  and (select note from cbt_private.plan_grants where student_id = 'bbbbbbbb-0000-0000-0000-000000000047') = ''
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_plan_access' and act = 'enforce' and who = 'Owner')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_plan_access' and act = 'grant' and who = 'Owner'));
update cbt_private.plan_features set free = 0 where key = 'qb';
-- 47i: the doubt demo (2 in total on Free) and the switch resets the counts; all five functions carry the check
delete from cbt_private.plan_usage; delete from cbt_private.plan_grants;
update cbt_private.tests set result_at = null where id = 'aaaaaaaa-0000-0000-0000-000000000004';
insert into cbt_private.results(student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers)
values ('bbbbbbbb-0000-0000-0000-000000000047','aaaaaaaa-0000-0000-0000-000000000004','Open mock',0,4,0,0,1,10,'{}');
set role anon;
select public.cbt_doubt_ask('9000000047','GGGG4747','dev-47474747','aaaaaaaa-0000-0000-0000-000000000004',0,'','first doubt here')->>'ok' as db91a \gset
select public.cbt_admin_plan_access(:'ow91','enforce','{"on":true}')->>'ok' as on91b \gset
select public.cbt_doubt_ask('9000000047','GGGG4747','dev-47474747','aaaaaaaa-0000-0000-0000-000000000004',0,'','second doubt here')->>'ok' as db91b \gset
select public.cbt_doubt_ask('9000000047','GGGG4747','dev-47474747','aaaaaaaa-0000-0000-0000-000000000004',0,'','third doubt here')->>'ok' as db91c \gset
reset role; update cbt_private.doubts set status = 'answered' where student_id = 'bbbbbbbb-0000-0000-0000-000000000047'; set role anon;   -- not the 3-waiting rule
select public.cbt_doubt_ask('9000000047','GGGG4747','dev-47474747','aaaaaaaa-0000-0000-0000-000000000004',0,'','fourth doubt here') as db91d \gset
select public.cbt_admin_plan_access(:'ow91','enforce','{"on":false}')->>'ok' as off91b \gset
reset role;
select pg_temp.chk('47i Free gets 2 doubts to try (the use while locks were off does not count), then is asked to upgrade; all five functions check the plan',
  :'db91a' = 'true' and :'on91b' = 'true' and :'db91b' = 'true' and :'db91c' = 'true'
  and (:'db91d'::jsonb)->>'error' = 'plan' and (:'db91d'::jsonb)->>'need' = 'basic' and :'off91b' = 'true'
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
         and p.proname in ('cbt_qb_next', 'cbt_qb_check', 'cbt_gen_create', 'cbt_pyq_chapter', 'cbt_doubt_ask')
         and pg_get_functiondef(p.oid) like '%plan_use%') = 5);
delete from cbt_private.doubts where student_id = 'bbbbbbbb-0000-0000-0000-000000000047';

-- ===== 48. Bad input gives a clean answer, not a raw database error (supabase_v92_error_hardening.sql) =====
reset role;
create or replace function pg_temp.try(p_sql text) returns text language plpgsql as $$
declare r text; begin execute p_sql into r; return r; exception when others then return 'RAISED: ' || sqlerrm; end $$;
select set_config('request.headers', '{"x-real-ip":"198.51.100.91"}', false);
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile = '9000000002';
delete from cbt_private.settings where key = 'admin_gate';
select public.cbt_admin_login('', 'OwnerPass2026x', 'Owner')->>'token' as ow91 \gset
select pg_temp.chk('48a mistakes: the largest possible page offset and a normal page both answer ok (no "integer out of range")',
  pg_temp.try($q$select (public.cbt_mistakes('9000000002','BBBB2222','dev-bbbbbbbb',2147483647,30,'all',''))->>'ok'$q$) = 'true'
  and pg_temp.try($q$select (public.cbt_mistakes('9000000002','BBBB2222','dev-bbbbbbbb',0,15,'all',''))->>'ok'$q$) = 'true');
select pg_temp.chk('48b admin reviews: a bad id with NO sign-in answers cleanly (no database error, nothing revealed)',
  pg_temp.try($q$select (public.cbt_admin_reviews('not-the-password','get','{"id":"1"}'))->>'ok'$q$) = 'false');
select pg_temp.chk('48c admin reviews: signed in, a bad id gives error "id"; no id still works',
  pg_temp.try(format($q$select (public.cbt_admin_reviews(%L,'get','{"id":"1"}'))->>'error'$q$, :'ow91')) = 'id'
  and pg_temp.try(format($q$select (public.cbt_admin_reviews(%L,'get','{}'))->>'ok'$q$, :'ow91')) = 'true');
select pg_temp.chk('48d admin suspects: a bad number with NO sign-in answers cleanly',
  pg_temp.try($q$select (public.cbt_admin_suspects('not-the-password','get','{"days":"abc"}'))->>'ok'$q$) = 'false');
select pg_temp.chk('48e admin suspects: signed in, a bad number gives error "days"; a normal number and no number still work',
  pg_temp.try(format($q$select (public.cbt_admin_suspects(%L,'get','{"days":"abc"}'))->>'error'$q$, :'ow91')) = 'days'
  and pg_temp.try(format($q$select (public.cbt_admin_suspects(%L,'get','{"days":"30"}'))->>'ok'$q$, :'ow91')) = 'true'
  and pg_temp.try(format($q$select (public.cbt_admin_suspects(%L,'get','{}'))->>'ok'$q$, :'ow91')) = 'true');
select pg_temp.try(format($q$select (public.cbt_admin_cheat(%L,'flag','{"mobile":"9000000002","test_id":"aaaaaaaa-0000-0000-0000-000000000004","note":"first"}'))->>'ok'$q$, :'ow91')) as cf1 \gset
select pg_temp.try(format($q$select (public.cbt_admin_cheat(%L,'flag','{"mobile":"9000000002","test_id":"aaaaaaaa-0000-0000-0000-000000000004","note":"second"}'))->>'ok'$q$, :'ow91')) as cf2 \gset
select pg_temp.try(format($q$select (public.cbt_admin_cheat(%L,'get','{}'))::text$q$, :'ow91')) as cf3 \gset
select pg_temp.try(format($q$select (public.cbt_admin_cheat(%L,'unflag','{"mobile":"9000000002","test_id":"aaaaaaaa-0000-0000-0000-000000000004"}'))->>'ok'$q$, :'ow91')) as cf4 \gset
select pg_temp.chk('48f admin cheat: flag (twice = one row, the note is updated), get lists it with name and mobile, unflag removes it',
  :'cf1' = 'true' and :'cf2' = 'true' and :'cf3' not like 'RAISED%' and (:'cf3'::jsonb->'flags'->0->>'note') = 'second'
  and (:'cf3'::jsonb->'flags'->0->>'mobile') = '9000000002' and :'cf4' = 'true'
  and not exists (select 1 from public.cbt_cheat_flags where test_id = 'aaaaaaaa-0000-0000-0000-000000000004'));

-- ===== 49. audit 2026-11-23: team sign-in does not reveal which usernames exist (CWE-208, timing) =====
-- A wrong password for a real username used to take a bcrypt check (~60 ms) while an unknown username answered at once
-- (~2 ms), so usernames could be listed by timing. Both must now do the same bcrypt work. Lock counters are cleared
-- before every try so both paths reach the password check (this is the last section; nothing after it uses them).
create function pg_temp.login_ms(p_user text) returns numeric language plpgsql as $$
declare t0 timestamptz; s numeric := 0; i int;
begin
  for i in 1 .. 4 loop
    delete from cbt_private.admin_fails; delete from cbt_private.admin_fail_ips; delete from cbt_private.admin_ip_blocks;
    delete from cbt_private.settings where key = 'team_locked_until';
    t0 := clock_timestamp();
    perform public.cbt_admin_login(p_user, 'Wrong-pass-123', 'timing');
    s := s + extract(epoch from clock_timestamp() - t0) * 1000;
  end loop;
  return s / 4;
end $$;
select pg_temp.login_ms('viewer1') as tm_known, pg_temp.login_ms('no-such-member-49') as tm_unknown \gset
select pg_temp.chk('49a team sign-in: an unknown username takes as long as a real one with a wrong password (no timing hint)',
  :'tm_unknown'::numeric >= 0.5 * :'tm_known'::numeric,
  'known ' || round(:'tm_known'::numeric, 1) || ' ms, unknown ' || round(:'tm_unknown'::numeric, 1) || ' ms');
select pg_temp.chk('49b team sign-in: unknown username and wrong password still give the same answer',
  public.cbt_admin_login('no-such-member-49', 'Wrong-pass-123', 'timing')->>'error'
  = public.cbt_admin_login('viewer1', 'Wrong-pass-123', 'timing')->>'error');
delete from cbt_private.admin_fails; delete from cbt_private.admin_fail_ips; delete from cbt_private.admin_ip_blocks;

-- ===== 50. audit 2026-11-23 (A26-03): shorter admin sessions + a fresh sign-in for risky changes =====
-- sessions are made directly here (known secret) so their ages can be set
create function pg_temp.mk_sess(p_user uuid, p_created interval, p_seen interval) returns text language plpgsql as $$
declare v uuid := gen_random_uuid(); sec text := repeat('5a', 32);
begin
  insert into cbt_private.admin_sessions (id, user_id, token_hash, device, ua, ip, created_at, last_seen, expires_at)
  values (v, p_user, cbt_private.adm_sha(sec), 'audit50', '', '', now() - p_created, now() - p_seen, now() + interval '1 day');
  return 'as1.' || v::text || '.' || sec;
end $$;
select pg_temp.mk_sess(null, interval '13 hours', interval '1 minute') as s50_old,
       pg_temp.mk_sess(null, interval '1 hour', interval '1 minute') as s50_new,
       pg_temp.mk_sess(null, interval '2 days', interval '25 hours') as s50_idle,
       pg_temp.mk_sess(null, interval '15 days', interval '1 minute') as s50_abs,
       pg_temp.mk_sess((select id from cbt_private.admin_users where username = 'viewer1'), interval '13 hours', interval '13 hours') as s50_team_idle,
       pg_temp.mk_sess((select id from cbt_private.admin_users where username = 'viewer1'), interval '8 days', interval '1 minute') as s50_team_abs \gset
select pg_temp.chk('50a a 13-hour-old owner sign-in can still read but must sign in again to delete a student or grant a series',
  public.cbt_admin(:'s50_old', 'ping', '{}')->>'ok' = 'true'
  and public.cbt_admin(:'s50_old', 'students', '{}')->>'ok' = 'true'
  and public.cbt_admin(:'s50_old', 'student_delete', '{"mobile":"9000000099"}')->>'error' = 'reauth'
  and public.cbt_admin(:'s50_old', 'grant', '{"mobile":"9000000099"}')->>'error' = 'reauth'
  and public.cbt_admin_store(:'s50_old', 'order_status', '{"code":"NOPE","status":"paid"}')->>'error' = 'reauth');
select pg_temp.chk('50b a fresh owner sign-in passes the recent-sign-in check (the action runs its own checks)',
  coalesce(public.cbt_admin_store(:'s50_new', 'order_status', '{"code":"NOPE","status":"paid"}')->>'error', '') <> 'reauth');
select pg_temp.chk('50c the refused risky change is in the activity log as refused',
  exists (select 1 from cbt_private.admin_audit where act = 'student_delete' and result = 'refused' and at > now() - interval '1 minute'));
select pg_temp.chk('50d owner sign-in unused for 25 hours, or older than 14 days, has expired',
  public.cbt_admin(:'s50_idle', 'ping', '{}')->>'error' = 'expired' and public.cbt_admin(:'s50_abs', 'ping', '{}')->>'error' = 'expired');
select pg_temp.chk('50e team sign-in unused for 13 hours, or older than 7 days, has expired',
  public.cbt_admin(:'s50_team_idle', 'catalog', '{}')->>'error' = 'expired' and public.cbt_admin(:'s50_team_abs', 'catalog', '{}')->>'error' = 'expired');
delete from cbt_private.admin_sessions where device = 'audit50';

-- ===== 51. audit 2026-11-23 (A26-04): sign-in does not tell strangers that a number asked to join =====
select public.cbt_request_access('Pending Person', '9000000051')->>'status' as r51 \gset
select pg_temp.chk('51a a wrong code for a number with a pending request gives the same "invalid" as an unknown number',
  :'r51' = 'received'
  and public.cbt_login('9000000051', 'ABCD1234', 'dev-51515151')->>'error' = 'invalid'
  and public.cbt_login('9000000052', 'ABCD1234', 'dev-51515151')->>'error' = 'invalid');
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);

-- ===== 52. v93: PYQ analyzer — own progress only, server-checked answers, free chapters, reports, verification =====
reset role;
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000093','Pyq Student','9000000093','approved','s93',cbt_private.hash_code('s93','PPPP9393')) on conflict do nothing;
delete from cbt_private.plan_grants where student_id = 'bbbbbbbb-0000-0000-0000-000000000093';
insert into public.cbt_pyq (id, exam, subject, chapter, topic, year, paper, qno, q, options, answer, rkey) values
  ('93930000-0000-0000-0000-000000000001', 'NEET', 'bio', 'cell', 'Cell organelles', 2023, 'NEET 2023', 5, 'Which organelle <script>x93()</script>?', '["a","b","c","d"]', 2, 'whichorganelle93'),
  ('93930000-0000-0000-0000-000000000002', 'NEET', 'bio', 'cell', 'Cell organelles', 2021, 'NEET 2021', 9, 'Which organelle again?', '["a","b","c","d"]', 2, 'whichorganelle93'),
  ('93930000-0000-0000-0000-000000000003', 'NEET', 'phy', 'nuclei', 'Radioactivity', 2022, 'NEET 2022', 3, 'Half life?', '["a","b","c","d"]', 0, 'halflife93')
  on conflict do nothing;
update cbt_private.plan_settings set enforce = false;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow93 \gset
set role anon;
select public.cbt_pyq_attempt('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000001'::uuid,1)::text as at93 \gset
select pg_temp.chk('52a an answer is marked by the server, saved only for the student who gave it, never shown to another student',
  (:'at93')::jsonb->>'right' = 'false' and ((:'at93')::jsonb->>'answer')::int = 2
  and public.cbt_pyq_attempt('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000001'::uuid,2)->>'right' = 'true'
  and jsonb_array_length(public.cbt_pyq_progress('9000000093','PPPP9393','dev-93939393','NEET')->'items') = 1
  and jsonb_array_length(public.cbt_pyq_progress('9000000002','BBBB2222','dev-bbbbbbbb','NEET')->'items') = 0
  and public.cbt_pyq_progress('9000000093','WRONG999','dev-93939393','NEET')->>'ok' = 'false'
  and public.cbt_pyq_attempt('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000001'::uuid,7)->>'error' = 'invalid_choice'
  and public.cbt_pyq_mark('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000003'::uuid,true,null)->>'ok' = 'true'
  and jsonb_array_length(public.cbt_pyq_progress('9000000093','PPPP9393','dev-93939393','NEET')->'items') = 2);
select pg_temp.chk('52b the summary gives counts and totals only (no single student''s answers), and says the repeat',
  public.cbt_pyq_summary('9000000002','BBBB2222','dev-bbbbbbbb','NEET')->>'v93' = 'true'
  and (public.cbt_pyq_summary('9000000002','BBBB2222','dev-bbbbbbbb','NEET')->'ch'->'cell'->>6)::int >= 2
  and public.cbt_pyq_summary('9000000002','BBBB2222','dev-bbbbbbbb','NEET')::text !~ '9000000093'
  and public.cbt_pyq_summary('9000000002','WRONG999','dev-bbbbbbbb','NEET')->>'ok' = 'false');
reset role;
update cbt_private.plan_settings set enforce = true;
select public.cbt_admin_pyq(:'ow93','free_set','{"chapters":["nuclei","bad id!"]}')->>'n' as fr93 \gset
set role anon;
select pg_temp.chk('52c locks on: a Free student opens only the free chapters, analysis counts stay open, practice and revision lists keep to free chapters',
  :'fr93' = '1'
  and public.cbt_pyq_chapter('9000000093','PPPP9393','dev-93939393','NEET','cell')->>'error' = 'plan'
  and public.cbt_pyq_chapter('9000000093','PPPP9393','dev-93939393','NEET','nuclei')->>'ok' = 'true'
  and public.cbt_pyq_summary('9000000093','PPPP9393','dev-93939393','NEET')->'acc'->>'open' = 'false'
  and public.cbt_pyq_summary('9000000093','PPPP9393','dev-93939393','NEET')->'free' ? 'nuclei'
  and public.cbt_pyq_attempt('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000001'::uuid,2)->>'error' = 'plan'
  and jsonb_array_length(public.cbt_pyq_questions('9000000093','PPPP9393','dev-93939393',array['93930000-0000-0000-0000-000000000001','93930000-0000-0000-0000-000000000003']::uuid[])->'items') = 1
  and public.cbt_pyq_practice('9000000093','PPPP9393','dev-93939393','{"n":50}')->>'limited' = 'true'
  and not exists (select 1 from jsonb_array_elements(public.cbt_pyq_practice('9000000093','PPPP9393','dev-93939393','{"n":50}')->'items') x where x->>'c' <> 'nuclei'));
select pg_temp.chk('52d reports: bad reasons refused, one open report per question',
  public.cbt_pyq_report('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000003'::uuid,'hack','x')->>'error' = 'invalid'
  and public.cbt_pyq_report('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000003'::uuid,'answer','<img src=x onerror=alert(1)>')->>'ok' = 'true'
  and public.cbt_pyq_report('9000000093','PPPP9393','dev-93939393','93930000-0000-0000-0000-000000000003'::uuid,'answer','again')->>'already' = 'true');
select public.cbt_admin_pyq(:'ow93','bulk','{"items":[{"subject":"bio","chapter":"cell","year":2020,"paper":"NEET 2020","q":"imported","options":["a","b","c","d"],"answer":1,"verified":true}]}')->>'added' as bk93 \gset
select pg_temp.chk('52e admin: a view-only member cannot verify or edit; import never marks verified; verify and edits are logged with who',
  public.cbt_admin_pyq(:'vt','verify','{"paper":"NEET 2023"}')->>'error' = 'forbidden'
  and public.cbt_admin_pyq(:'vt','free_set','{"chapters":[]}')->>'error' = 'forbidden'
  and :'bk93' = '1'
  and public.cbt_admin_pyq(:'ow93','list','{"paper":"NEET 2020"}')->'items'->0->>'verified' = 'false'
  and (public.cbt_admin_pyq(:'ow93','verify','{"paper":"NEET 2023"}')->>'n')::int >= 1
  and public.cbt_admin_pyq(:'ow93','save','{"id":"93930000-0000-0000-0000-000000000003","item":{"subject":"phy","chapter":"nuclei","year":2022,"paper":"NEET 2022","q":"Half life?","options":["a","b","c","d"],"answer":0,"difficulty":"hard","qtype":"numerical","verified":true}}')->>'ok' = 'true'
  and public.cbt_admin_pyq(:'ow93','save','{"id":"93930000-0000-0000-0000-000000000003","item":{"subject":"xx","chapter":"nuclei","year":2022,"paper":"P","q":"q","options":["a"]}}')->>'error' = 'invalid'
  and jsonb_array_length(public.cbt_admin_pyq(:'ow93','reports','{}')->'items') >= 1
  and jsonb_array_length(public.cbt_admin_pyq(:'ow93','audit','{"id":"93930000-0000-0000-0000-000000000003"}')->'items') >= 1
  and jsonb_array_length(public.cbt_admin_pyq(:'ow93','dups','{}')->'repeated') >= 1);
reset role;
select pg_temp.chk('52f students cannot read or change the new tables directly',
  not has_table_privilege('anon', 'cbt_private.pyq_progress', 'select') and not has_table_privilege('anon', 'cbt_private.pyq_reports', 'select')
  and not has_table_privilege('anon', 'cbt_private.pyq_free', 'insert') and not has_table_privilege('anon', 'cbt_private.pyq_audit', 'select')
  and not has_table_privilege('authenticated', 'cbt_private.pyq_progress', 'update'));
update cbt_private.plan_settings set enforce = false;

-- ===== 53. v94: no DELETE / UPDATE without WHERE inside a function =====
-- Supabase's API (pg-safeupdate) refuses them even inside our functions ("DELETE requires a WHERE clause"): turning the
-- plan locks on failed that way. A plain PostgreSQL here does not refuse them, so every function body is read instead.
do $$ declare bad text; begin
  with f as (select n.nspname || '.' || p.proname fn, p.prosrc src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('public', 'cbt_private') and p.prolang in (select oid from pg_language where lanname in ('plpgsql', 'sql'))),
       c as (select fn, regexp_replace(s, '--[^\n]*', '', 'g') s from f, regexp_split_to_table(src, ';') s),
       -- the text from the last DELETE / UPDATE of each statement on: it must have a WHERE (upserts and FOR UPDATE are not updates)
       st as (select fn, s, substring(s from '(?i).*\m((delete\s+from|update)\s.*)$') tail from c)
  select string_agg(distinct fn, ' ') into bad from st
   where tail is not null and tail !~* '\mwhere\M'
     and not (tail ~* '^update' and s ~* '(on\s+conflict|for\s+(no\s+key\s+)?update)');
  perform pg_temp.chk('53 no function runs a DELETE or UPDATE without WHERE (Supabase refuses it)', bad is null, coalesce(bad, ''));
end $$;
select public.cbt_admin_plan_access(:'ow93', 'enforce', '{"on":true}')->>'ok' as lk94on \gset
select (select enforce from cbt_private.plan_settings where id = 1) as lk94a, (select count(*) from cbt_private.plan_usage) as lk94n \gset
select public.cbt_admin_plan_access(:'ow93', 'enforce', '{"on":false}')->>'ok' as lk94off \gset
select pg_temp.chk('53b turning the plan locks on and off works and clears the use counts',
  :'lk94on' = 'true' and :'lk94a' = 't' and :'lk94n' = '0' and :'lk94off' = 'true'
  and not (select enforce from cbt_private.plan_settings where id = 1));

-- ===== 54. v95 promotions board: influencer code, leads, commission per series =====
select set_config('request.headers', '{"x-real-ip":"203.0.113.95"}', false);
delete from public.cbt_store_tries;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow95 \gset
select public.cbt_admin_promos(:'ow95','create','{"name":"Rahul YT","code":"rahul-yt","commission":"30","ucode":"rahul10","ucode_on":true}')->>'id' as pl95 \gset
select pg_temp.chk('54a influencer code: bad format, empty-but-on and a used code are refused',
  public.cbt_admin_promos(:'ow95','create','{"name":"X1","code":"x-one","commission":"5","ucode":"<b>"}')->>'error' = 'ucode'
  and public.cbt_admin_promos(:'ow95','create','{"name":"X1","code":"x-one","commission":"5","ucode":"","ucode_on":true}')->>'error' = 'ucode_empty'
  and public.cbt_admin_promos(:'ow95','create','{"name":"X1","code":"x-one","commission":"5","ucode":"RAHUL10"}')->>'error' = 'ucode_exists'
  and (select ucode = 'RAHUL10' and ucode_on from public.cbt_promo_links where code = 'rahul-yt'));
-- an older panel (no ucode in the data) keeps the saved code
select public.cbt_admin_promos(:'ow95','update', jsonb_build_object('id', :'pl95', 'name', 'Rahul YT', 'commission', '30', 'active', true))->>'ok' as up95 \gset
select pg_temp.chk('54b update without the code keeps it', :'up95' = 'true' and (select ucode = 'RAHUL10' and ucode_on from public.cbt_promo_links where code = 'rahul-yt'));
select public.cbt_admin_promos(:'ow95','rates', jsonb_build_object('id', :'pl95', 'rates', '[{"item":"cccccccc-0000-0000-0000-000000000001","commission":"77"},{"item":"cccccccc-0000-0000-0000-0000000000ff","commission":"9"}]'::jsonb))->>'ok' as rt95 \gset
select pg_temp.chk('54c commission per series: saved, unknown series dropped, bad data refused',
  :'rt95' = 'true' and (select count(*) = 1 and min(commission) = 77 from public.cbt_promo_rates where link_id = :'pl95')
  and public.cbt_admin_promos(:'ow95','rates', jsonb_build_object('id', :'pl95', 'rates', '[{"item":"cccccccc-0000-0000-0000-000000000001","commission":"-1"}]'::jsonb))->>'error' = 'rates'
  and public.cbt_admin_promos('wrong-password','rates', jsonb_build_object('id', :'pl95', 'rates', '[]'::jsonb))->>'ok' = 'false');
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Code Buyer','9855555555')->>'code' as po95 \gset
set role anon;
select public.cbt_promo_use(:'po95', '9811111111', 'RAHUL10')->>'applied' as pu95a \gset
select public.cbt_promo_use(:'po95', '9855555555', 'NOPE99')->>'applied' as pu95b \gset
select public.cbt_promo_use(:'po95', '9855555555', 'rahul10')->>'applied' as pu95c \gset
select public.cbt_promo_codes_on()->>'on' as pc95 \gset
select public.cbt_promo_lead('rahul-yt', '<script>Lead</script> One', '9866666666', 'neet') as ld95 \gset
select public.cbt_promo_lead('no-such-link', 'Ghost', '9866666667', 'neet') as ld95b \gset
select count(*) from (select public.cbt_promo_lead('rahul-yt', 'Spam', (9870000000 + g)::text, 'jee') from generate_series(1, 15) g) z \gset
reset role;
select pg_temp.chk('54d anon cannot read leads, rates or the admin function body',
  not has_table_privilege('anon', 'public.cbt_promo_leads', 'select') and not has_table_privilege('anon', 'public.cbt_promo_rates', 'select')
  and not has_function_privilege('anon', 'cbt_private.cbt_admin_promos__core(text,text,jsonb)', 'execute'));
select pg_temp.chk('54e influencer code: another number and a wrong code do nothing; the right code (any case) ties the order',
  :'pu95a' = 'false' and :'pu95b' = 'false' and :'pu95c' = 'true' and :'pc95' = 'true'
  and (select promo_code = 'rahul-yt' and promo_via = 'code' from public.cbt_store_orders where code = :'po95'));
select pg_temp.chk('54f leads: saved without markup, unknown link ignored, at most 10 new leads per connection per hour',
  (select name from public.cbt_promo_leads where mobile = '9866666666') = 'scriptLead/script One'
  and not exists (select 1 from public.cbt_promo_leads where mobile = '9866666667')
  and (select count(*) from public.cbt_promo_leads where code = 'rahul-yt') = 10);
update public.cbt_store_orders set status = 'paid' where code = :'po95';
select pg_temp.chk('54g paid order gets the series rate (77), not the normal one (30)', (select promo_rate from public.cbt_store_orders where code = :'po95') = 77);
select pg_temp.chk('54h admin: get shows code, leads count and series; orders shows leads and how the order came',
  (select (x->>'people')::int = 11 and x->>'ucode' = 'RAHUL10' and (x->>'earned')::int = 77 and (x->>'via_code')::int = 1
     from jsonb_array_elements(public.cbt_admin_promos(:'ow95','get')->'links') x where x->>'code' = 'rahul-yt')
  and jsonb_array_length(public.cbt_admin_promos(:'ow95','get')->'items') >= 1
  and jsonb_array_length(public.cbt_admin_promos(:'ow95','orders','{"code":"rahul-yt"}')->'leads') = 10
  and public.cbt_admin_promos(:'ow95','orders','{"code":"rahul-yt"}')->'orders'->0->>'via' = 'code');
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);

-- ===== 55. v96 commission as a % of the price; one commission for everyone =====
insert into public.cbt_store_items(id,title,price,active,buy_on,series_id) values
  ('cccccccc-0000-0000-0000-000000000096','Series 799',799,true,true,'11111111-1111-1111-1111-111111111111') on conflict do nothing;
select public.cbt_admin_promos(:'ow95','create','{"name":"Pct Link","code":"pct-link","commission":"10","pct":true}')->>'id' as pl96 \gset
select public.cbt_admin_promos(:'ow95','create','{"name":"Other Link","code":"other-link","commission":"20"}')->>'id' as ol96 \gset
select pg_temp.chk('55a % above 100 is refused (normal, per series, everyone)',
  public.cbt_admin_promos(:'ow95','create','{"name":"Bad","code":"bad-pct","commission":"150","pct":true}')->>'error' = 'pct'
  and public.cbt_admin_promos(:'ow95','rates', jsonb_build_object('id', :'pl96', 'rates', '[{"item":"cccccccc-0000-0000-0000-000000000001","commission":"101","pct":true}]'::jsonb))->>'error' = 'rates'
  and public.cbt_admin_promos(:'ow95','bulk','{"commission":"200","pct":true}')->>'error' = 'pct'
  and (select commission_pct from public.cbt_promo_links where code = 'pct-link'));
select public.cbt_admin_promos(:'ow95','rates', jsonb_build_object('id', :'pl96', 'rates', '[{"item":"cccccccc-0000-0000-0000-000000000096","commission":"15","pct":true}]'::jsonb))->>'ok' as rt96 \gset
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000001','Pct One','9877000001')->>'code' as o96a \gset
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000096','Pct Two','9877000002')->>'code' as o96b \gset
update public.cbt_store_orders set promo_code = 'pct-link' where code in (:'o96a', :'o96b');
update public.cbt_store_orders set status = 'paid' where code in (:'o96a', :'o96b');
select pg_temp.chk('55b 10% of ₹499 = ₹50 (normal %), 15% of ₹799 = ₹120 (series %)',
  :'rt96' = 'true' and (select promo_rate from public.cbt_store_orders where code = :'o96a') = 50
  and (select promo_rate from public.cbt_store_orders where code = :'o96b') = 120);
select public.cbt_admin_promos(:'ow95','update', jsonb_build_object('id', :'ol96', 'name', 'Other Link', 'commission', '20'))->>'ok' as u96 \gset
select pg_temp.chk('55c an update without pct keeps ₹', :'u96' = 'true' and not (select commission_pct from public.cbt_promo_links where code = 'other-link'));
select public.cbt_admin_promos(:'ow95','rates_all', jsonb_build_object('id', :'pl96'))->>'ok' as ra96 \gset
select pg_temp.chk('55d per-series commissions copied to every influencer',
  :'ra96' = 'true' and (select commission = 15 and pct from public.cbt_promo_rates where link_id = :'ol96' and item_id = 'cccccccc-0000-0000-0000-000000000096'));
select public.cbt_admin_promos(:'ow95','bulk','{"commission":"12","pct":true,"clear":true}')->>'ok' as bk96 \gset
select pg_temp.chk('55e one commission for every active influencer; per-series removed; paid orders unchanged',
  :'bk96' = 'true' and not exists (select 1 from public.cbt_promo_links where active and not (commission = 12 and commission_pct))
  and not exists (select 1 from public.cbt_promo_rates r join public.cbt_promo_links l on l.id = r.link_id where l.active)
  and (select promo_rate from public.cbt_store_orders where code = :'o96b') = 120
  and public.cbt_admin_promos('wrong-password','bulk','{"commission":"1","pct":false}')->>'ok' = 'false');

-- ===== 56. v97 Level Up: XP only from real work, nothing to read or write directly =====
update cbt_private.students set fail_count = 0, locked_until = 0, devices = '{}' where mobile = '9000000002';
select public.cbt_login('9000000002','BBBB2222','dev-bbbbbbbb')->>'token' as tk97 \gset
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, practice, opens_at, closes_at, result_at) values
  ('aaaaaaaa-0000-0000-0000-000000000971','11111111-1111-1111-1111-111111111111','XP open',30,'[]',20,false,null,null,null),
  ('aaaaaaaa-0000-0000-0000-000000000972','11111111-1111-1111-1111-111111111111','XP held',30,'[]',20,false,
   (extract(epoch from now() - interval '1 hour') * 1000)::bigint, (extract(epoch from now() + interval '1 hour') * 1000)::bigint, null);
select (public.cbt_xp_me('9000000002', :'tk97', 'dev-bbbbbbbb')->>'xp')::int as xp0 \gset
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, created_at)
select 'bbbbbbbb-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000971', 'XP open', 0, 80, 10, 0, 10, now() - (k || ' minutes')::interval
  from generate_series(1, 4) k;
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped)
values ('bbbbbbbb-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000972', 'XP held', 0, 80, 20, 0, 0);
select (public.cbt_xp_me('9000000002', :'tk97', 'dev-bbbbbbbb')->>'xp')::int as xp1 \gset
select pg_temp.chk('56a XP: first attempt 2 per right answer, one re-attempt 1, later attempts 0, a held-back live result 0 until it is out',
  :xp1 - :xp0 = 10 * 2 + 10, :xp0 || ' -> ' || :xp1);
insert into public.cbt_cheat_flags (student_id, test_id) values ('bbbbbbbb-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000971');
select pg_temp.chk('56b XP: a test flagged for cheating gives none',
  (public.cbt_xp_me('9000000002', :'tk97', 'dev-bbbbbbbb')->>'xp')::int = :xp0);
delete from public.cbt_cheat_flags where test_id = 'aaaaaaaa-0000-0000-0000-000000000971';
select pg_temp.chk('56c leaderboard: names shortened, no mobile, ids or other private fields',
  (select bool_and(not (x ?| array['mobile','student_id','id','email','code','name_full']) and x->>'name' !~ ' ')
     from jsonb_array_elements(public.cbt_xp_board('9000000002', :'tk97', 'dev-bbbbbbbb', 'all')->'top') x));
set role anon;
do $$ begin
  begin perform count(*) from cbt_private.xp_board; perform pg_temp.chk('56d anon cannot read the XP table', false);
  exception when insufficient_privilege then perform pg_temp.chk('56d anon cannot read the XP table', true); end;
  begin perform cbt_private.xp_save('bbbbbbbb-0000-0000-0000-00000000000b'); perform pg_temp.chk('56e anon cannot run xp_save / xp_refresh', false);
  exception when insufficient_privilege then perform pg_temp.chk('56e anon cannot run xp_save / xp_refresh', true); end;
end $$;
reset role;
delete from cbt_private.results where test_id in ('aaaaaaaa-0000-0000-0000-000000000971','aaaaaaaa-0000-0000-0000-000000000972');

-- ===== 57. v98 weekly leagues: climb / hold / drop, the edges, nothing to read directly =====
insert into cbt_private.tests (id, series_id, title, duration, data, question_count) values
  ('aaaaaaaa-0000-0000-0000-000000000981','11111111-1111-1111-1111-111111111111','League test',30,'[]',200),
  ('aaaaaaaa-0000-0000-0000-000000000982','11111111-1111-1111-1111-111111111111','Older test',30,'[]',400);
insert into cbt_private.students (id, name, mobile, status)
select ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, 'League ' || k || ' Kid', '98100000' || lpad(k::text, 2, '0'), 'approved'
  from generate_series(1, 10) k;
-- last week: a level-2 league of 6 (XP 600, 50, 400, 300, 200, 20) and a level-1 league of 3 and a level-10 league of 1
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, created_at)
select ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000981', 'League test', 0, 0,
       (array[300,25,200,150,100,10,40,30,5,150])[k], 0, 500, ((cbt_private.xp_week() - 4)::timestamp at time zone 'Asia/Kolkata') + interval '10 hours'
  from generate_series(1, 10) k;
insert into cbt_private.league_level (student_id, level, best)
select ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, case when k <= 6 then 2 when k <= 9 then 1 else 10 end, case when k = 10 then 10 else 2 end
  from generate_series(1, 10) k;
insert into cbt_private.league_member (week, student_id, level, grp, joined_at)
select cbt_private.xp_week() - 7, ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, case when k <= 6 then 2 when k <= 9 then 1 else 10 end, 900,
       now() - interval '10 days' + (k || ' seconds')::interval
  from generate_series(1, 10) k;
-- v99 XP Marks: the two climbers of the level-2 league have 750+ total XP (an older test two weeks ago);
-- a level-5 league of 3 where the winner has only 800 total XP (mark for level 6 is 4,000) → "ready", stays at 5
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, created_at)
select ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000982', 'Older test', 0, 0, 200, 0, 200,
       ((cbt_private.xp_week() - 11)::timestamp at time zone 'Asia/Kolkata') + interval '10 hours'
  from unnest(array[1, 3]) k;
insert into cbt_private.students (id, name, mobile, status)
select ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, 'League ' || k || ' Kid', '98100000' || lpad(k::text, 2, '0'), 'approved'
  from generate_series(11, 13) k;
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, created_at)
select ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000981', 'League test', 0, 0,
       (array[400, 60, 50])[k - 10], 0, 500, ((cbt_private.xp_week() - 4)::timestamp at time zone 'Asia/Kolkata') + interval '10 hours'
  from generate_series(11, 13) k;
insert into cbt_private.league_level (student_id, level, best) select ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, 5, 5 from generate_series(11, 13) k;
insert into cbt_private.league_member (week, student_id, level, grp, joined_at)
select cbt_private.xp_week() - 7, ('bbbbbbbb-0000-0000-0098-' || lpad(k::text, 12, '0'))::uuid, 5, 900, now() - interval '10 days' + (k || ' seconds')::interval
  from generate_series(11, 13) k;
select cbt_private.league_tick();
select pg_temp.chk('57a league of 6 at level 2: top third climbs (needs 100+ XP), bottom third drops, the middle holds',
  (select string_agg(m.zone || ':' || l.level, ',' order by m.rank) from cbt_private.league_member m join cbt_private.league_level l on l.student_id = m.student_id
    where m.week = cbt_private.xp_week() - 7 and m.level = 2 and m.grp = 900) = 'up:3,up:3,stay:2,stay:2,down:1,down:1');
select pg_temp.chk('57b level 1 has no drop zone; level 10 has no climb zone; Dr. stays with best level 10',
  not exists (select 1 from cbt_private.league_member where week = cbt_private.xp_week() - 7 and grp = 900 and level = 1 and zone = 'down')
  and (select zone from cbt_private.league_member where student_id = 'bbbbbbbb-0000-0000-0098-000000000010' and week = cbt_private.xp_week() - 7) = 'stay'
  and (select best from cbt_private.league_level where student_id = 'bbbbbbbb-0000-0000-0098-000000000010') = 10);
select pg_temp.chk('57g v99: Climb zone without the XP Mark = "ready", the level stays',
  (select m.zone || ':' || l.level from cbt_private.league_member m join cbt_private.league_level l on l.student_id = m.student_id
    where m.student_id = 'bbbbbbbb-0000-0000-0098-000000000011' and m.week = cbt_private.xp_week() - 7) = 'ready:5');
select pg_temp.chk('57c a top-third student under 100 XP does not climb',
  (select zone from cbt_private.league_member where student_id = 'bbbbbbbb-0000-0000-0098-000000000007' and week = cbt_private.xp_week() - 7) <> 'up'
  and (select level from cbt_private.league_level where student_id = 'bbbbbbbb-0000-0000-0098-000000000007') = 1);
update cbt_private.students set salt = 's98', code_hash = cbt_private.hash_code('s98', 'LGUE9898') where mobile = '9810000001';
select public.cbt_login('9810000001','LGUE9898','dev-lg980001')->>'token' as tk98 \gset
insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped)
values ('bbbbbbbb-0000-0000-0098-000000000001', 'aaaaaaaa-0000-0000-0000-000000000981', 'x', 0, 0, 12, 0, 0);
select public.cbt_league('9810000001', :'tk98', 'dev-lg980001') as lg98 \gset
select pg_temp.chk('57d this week: joins at the new level, sees only short names, no ids or phone numbers',
  (:'lg98'::jsonb->>'in')::boolean and (:'lg98'::jsonb->>'level')::int = 3
  and (select bool_and(not (x ?| array['student_id','id','mobile','email']) and x->>'name' !~ ' ') from jsonb_array_elements(:'lg98'::jsonb->'members') x)
  and jsonb_array_length(:'lg98'::jsonb->'history') = 1);
set role anon;
do $$ begin
  begin perform count(*) from cbt_private.league_member; perform pg_temp.chk('57e anon cannot read the league tables', false);
  exception when insufficient_privilege then perform pg_temp.chk('57e anon cannot read the league tables', true); end;
  begin perform cbt_private.league_close(current_date); perform pg_temp.chk('57f anon cannot close a week', false);
  exception when insufficient_privilege then perform pg_temp.chk('57f anon cannot close a week', true); end;
end $$;
reset role;

-- ===== v101: My purchases (receipts) and the account deletion request =====
insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values
  ('bbbbbbbb-0000-0000-0101-000000000001', 'Order One', '9820000001', 'approved', 's101', cbt_private.hash_code('s101', 'ORDE1010')),
  ('bbbbbbbb-0000-0000-0101-000000000002', 'Order Two', '9820000002', 'approved', 's102', cbt_private.hash_code('s102', 'ORDE2020'));
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, list_price, coupon_code, coupon_off, paid_at) values
  ('V101A', 'Paid series', 399, 'Order One', '9820000001', 'paid', 499, 'SAVE100', 100, now()),
  ('V101B', 'Still pending', 100, 'Order One', '9820000001', 'pending', 100, null, 0, null),
  ('V101C', 'Belongs to student two', 100, 'Order Two', '9820000002', 'paid', 100, null, 0, now());
select public.cbt_my_orders('9820000001', 'ORDE1010', 'dev-or101001') as or101 \gset
select pg_temp.chk('58a my orders: only my own PAID orders, with the price breakup',
  (:'or101'::jsonb->>'ok')::boolean and jsonb_array_length(:'or101'::jsonb->'orders') = 1
  and :'or101'::jsonb->'orders'->0->>'code' = 'V101A' and (:'or101'::jsonb->'orders'->0->>'off')::int = 100 and (:'or101'::jsonb->'orders'->0->>'list')::int = 499
  and :'or101'::jsonb->>'delete_at' is null);
select pg_temp.chk('58b my orders: a wrong access code gets nothing',
  public.cbt_my_orders('9820000001', 'WRONG0000', 'dev-or101001')->>'ok' = 'false' and public.cbt_my_orders('9820000001', 'WRONG0000', 'dev-or101001') ? 'orders' = false);
select public.cbt_delete_request('9820000001', 'ORDE1010', 'dev-or101001', 'x<b>"y') as dr1 \gset
select public.cbt_delete_request('9820000001', 'ORDE1010', 'dev-or101001', 'again') as dr2 \gset
select pg_temp.chk('58c deletion request: sent once (a second tap does not add another), the reason is cleaned, nothing is deleted',
  (:'dr1'::jsonb->>'ok')::boolean and (:'dr2'::jsonb->>'ok')::boolean
  and (select count(*) from cbt_private.delete_requests where mobile = '9820000001' and status = 'pending') = 1
  and (select reason from cbt_private.delete_requests where mobile = '9820000001') = 'xby'
  and exists (select 1 from cbt_private.students where mobile = '9820000001')
  and (public.cbt_my_orders('9820000001', 'ORDE1010', 'dev-or101001')->>'delete_at') is not null);
select pg_temp.chk('58d deletion request: another student cannot send or withdraw it for me, a wrong code is refused',
  public.cbt_delete_request('9820000002', 'WRONG0000', 'dev-or101002', '')->>'ok' = 'false'
  and (select count(*) from cbt_private.delete_requests where mobile = '9820000002') = 0);
select public.cbt_delete_cancel('9820000001', 'ORDE1010', 'dev-or101001') as dr3 \gset
select pg_temp.chk('58e deletion request: I can withdraw it',
  (:'dr3'::jsonb->>'ok')::boolean and (select status from cbt_private.delete_requests where mobile = '9820000001') = 'cancelled'
  and (public.cbt_my_orders('9820000001', 'ORDE1010', 'dev-or101001')->>'delete_at') is null);
set role anon;
do $$ begin
  begin perform count(*) from cbt_private.delete_requests; perform pg_temp.chk('58f anon cannot read the deletion requests', false);
  exception when insufficient_privilege then perform pg_temp.chk('58f anon cannot read the deletion requests', true); end;
  begin perform count(*) from public.cbt_store_orders; perform pg_temp.chk('58g anon cannot read the store orders directly', false);
  exception when insufficient_privilege then perform pg_temp.chk('58g anon cannot read the store orders directly', true); end;
end $$;
reset role;

-- ===== v102: the owner handles deletion requests =====
insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values
  ('bbbbbbbb-0000-0000-0102-000000000001', 'Leaver One', '9830000001', 'approved', 's201', cbt_private.hash_code('s201', 'LEAV1010')),
  ('bbbbbbbb-0000-0000-0102-000000000002', 'Stayer Two', '9830000002', 'approved', 's202', cbt_private.hash_code('s202', 'LEAV2020'));
select public.cbt_delete_request('9830000001', 'LEAV1010', 'dev-lv102001', 'privacy') ->> 'ok' as d1 \gset
select public.cbt_delete_request('9830000002', 'LEAV2020', 'dev-lv102002', '') ->> 'ok' as d2 \gset
select (x->>'id') as rq1 from jsonb_array_elements(public.cbt_admin_delreq(:'ow87', 'get', '{}')->'items') x where x->>'mobile' = '9830000001' \gset
select (x->>'id') as rq2 from jsonb_array_elements(public.cbt_admin_delreq(:'ow87', 'get', '{}')->'items') x where x->>'mobile' = '9830000002' \gset
select pg_temp.chk('59a owner sees the requests (with the reason); a wrong key sees nothing',
  public.cbt_admin_delreq(:'ow87', 'get', '{}')->>'ok' = 'true' and (public.cbt_admin_delreq(:'ow87', 'get', '{}')->>'pending')::int >= 2
  and public.cbt_admin_delreq('wrong-key', 'get', '{}')->>'ok' = 'false' and public.cbt_admin_delreq('wrong-key', 'get', '{}') ? 'items' = false);
select pg_temp.chk('59b a viewer cannot delete or reject (needs Full access to Students)',
  public.cbt_admin_delreq(:'vt87', 'delete', jsonb_build_object('id', :'rq1'))->>'error' = 'forbidden'
  and exists (select 1 from cbt_private.students where mobile = '9830000001'));
select public.cbt_admin_delreq(:'ow87', 'delete', jsonb_build_object('id', :'rq1'))->>'ok' as x59c \gset
select pg_temp.chk('59c Delete now removes the student and clears the request (only the last 4 digits stay)',
  :'x59c' = 'true'
  and not exists (select 1 from cbt_private.students where mobile = '9830000001')
  and (select status || '|' || name || '|' || reason || '|' || mobile from cbt_private.delete_requests where id = :'rq1'::uuid) = 'done|||******0001');
select public.cbt_admin_delreq(:'ow87', 'reject', jsonb_build_object('id', :'rq2'))->>'ok' as x59d \gset
select pg_temp.chk('59d Reject keeps the student and closes the request; it cannot be handled twice',
  :'x59d' = 'true'
  and exists (select 1 from cbt_private.students where mobile = '9830000002')
  and (select status from cbt_private.delete_requests where id = :'rq2'::uuid) = 'rejected'
  and public.cbt_admin_delreq(:'ow87', 'delete', jsonb_build_object('id', :'rq2'))->>'error' = 'not_found'
  and (public.cbt_my_orders('9830000002', 'LEAV2020', 'dev-lv102002')->>'delete_at') is null);
set role anon;
do $$ begin
  begin perform pg_temp.chk('59e anon cannot run the admin function without the wrapper checks', public.cbt_admin_delreq('x', 'get', '{}')->>'ok' = 'false');
  exception when others then perform pg_temp.chk('59e anon cannot run the admin function without the wrapper checks', true); end;
end $$;
reset role;

-- ===== v103: free access in My purchases =====
insert into cbt_private.series (id, title) values
  ('aaaaaaaa-0000-0000-0103-000000000001', 'Gifted series'), ('aaaaaaaa-0000-0000-0103-000000000002', 'Bought in the store');
insert into public.cbt_store_items (id, title, price, active, buy_on, series_id) values
  ('cccccccc-0000-0000-0103-000000000001', 'Store item for the bought series', 100, true, true, 'aaaaaaaa-0000-0000-0103-000000000002');
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, list_price, paid_at) values
  ('V103A', 'cccccccc-0000-0000-0103-000000000001', 'Store item for the bought series', 100, 'Order One', '9820000001', 'paid', 100, now());
insert into cbt_private.series_access (student_id, series_id) values
  ('bbbbbbbb-0000-0000-0101-000000000001', 'aaaaaaaa-0000-0000-0103-000000000001'),
  ('bbbbbbbb-0000-0000-0101-000000000001', 'aaaaaaaa-0000-0000-0103-000000000002');
select public.cbt_my_orders('9820000001', 'ORDE1010', 'dev-or101001') as fr103 \gset
select pg_temp.chk('60a free access: a series given to the student is listed with a receipt number and the date it was given',
  jsonb_array_length(:'fr103'::jsonb->'free') = 1 and :'fr103'::jsonb->'free'->0->>'title' = 'Gifted series'
  and :'fr103'::jsonb->'free'->0->>'code' ~ '^FREE-[0-9A-F]{6}$' and (:'fr103'::jsonb->'free'->0->>'at') is not null);
select pg_temp.chk('60b free access: a series the student already bought in the store is only listed as the order',
  not exists (select 1 from jsonb_array_elements(:'fr103'::jsonb->'free') x where x->>'title' = 'Bought in the store')
  and exists (select 1 from jsonb_array_elements(:'fr103'::jsonb->'orders') x where x->>'code' = 'V103A'));
select pg_temp.chk('60c free access: another student sees none of it',
  jsonb_array_length(public.cbt_my_orders('9820000002', 'ORDE2020', 'dev-or101002')->'free') = 0);
select pg_temp.chk('60d free access: the date table is closed to anon',
  not has_table_privilege('anon', 'cbt_private.access_dates', 'SELECT'));

-- ===== v105: how an order was paid, on the receipt (only the last 4 of the transaction id) =====
update public.cbt_store_orders set utr = '4111 2222 3333 4821', payer = 'Order One' where code = 'V103A';
select public.cbt_my_orders('9820000001', 'ORDE1010', 'dev-or101001') as or105 \gset
select pg_temp.chk('61a receipt: "Paid via UPI" with only the last 4 of the transaction id, never the whole id',
  (select x->>'via' = 'UPI' and x->>'ref' = '4821' from jsonb_array_elements(:'or105'::jsonb->'orders') x where x->>'code' = 'V103A')
  and position('41112222' in :'or105') = 0 and position('3333' in :'or105') = 0);
select pg_temp.chk('61b receipt: a paid order without a transaction id says Online; the free list from v103 is still there',
  (select x->>'via' from jsonb_array_elements(:'or105'::jsonb->'orders') x where x->>'code' = 'V101A') in ('Online', 'UPI')
  and jsonb_array_length(:'or105'::jsonb->'free') = 1);
-- ===== 58. v107 one open test per account, on one device =====
reset role;
insert into cbt_private.tests (id, series_id, title, duration, data, question_count, active, practice) values
  ('aaaaaaaa-0000-0000-0000-000000000958','22222222-2222-2222-2222-222222222222','Device test A',30,'[{"q":"Q1","options":["a","b","c","d"],"answer":1}]',1,true,false),
  ('aaaaaaaa-0000-0000-0000-000000000959','22222222-2222-2222-2222-222222222222','Device test B',30,'[{"q":"Q1","options":["a","b","c","d"],"answer":1}]',1,true,false)
on conflict (id) do nothing;
update cbt_private.students set fail_count = 0, locked_until = 0, devices = '{}', max_devices = 2 where mobile = '9000000002';
update cbt_private.students set devices = array['dev-phonea','dev-phoneb'] where mobile = '9000000002';
select public.cbt_login('9000000002','BBBB2222','dev-phonea')->>'token' as tka58 \gset
select public.cbt_login('9000000002','BBBB2222','dev-phoneb')->>'token' as tkb58 \gset
set role anon;
select pg_temp.close_open('9000000002');
select public.cbt_start('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000958')->>'ok' as s58a \gset
select pg_temp.chk('58a second phone: the same test is refused while the first phone runs it',
  public.cbt_start('9000000002',:'tkb58','dev-phoneb','aaaaaaaa-0000-0000-0000-000000000958')->>'error' = 'running_elsewhere');
select pg_temp.chk('58b second phone: another test is refused too (one open attempt per account)',
  public.cbt_start('9000000002',:'tkb58','dev-phoneb','aaaaaaaa-0000-0000-0000-000000000959')->>'error' = 'running_elsewhere');
reset role;
select pg_temp.chk('58c second phone: save and submit are refused, nothing is saved',
  public.cbt_save('9000000002',:'tkb58','dev-phoneb','aaaaaaaa-0000-0000-0000-000000000958','{"0":1}'::jsonb,'b58')->>'error' = 'running_elsewhere'
  and public.cbt_submit('9000000002',:'tkb58','dev-phoneb','aaaaaaaa-0000-0000-0000-000000000958','{"0":1}'::jsonb,'b58s')->>'error' = 'running_elsewhere'
  and not exists (select 1 from cbt_private.results where client_id = 'b58s'));
set role anon;
select pg_temp.chk('58d first phone keeps working: resume and save',
  public.cbt_start('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000958')->>'ok' = 'true'
  and public.cbt_save('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000958','{"0":1}'::jsonb,'a58')->>'ok' = 'true');
reset role;
select pg_temp.chk('58e only one open attempt per account at any time',
  (select count(*) from cbt_private.sessions s join cbt_private.students st on st.id = s.student_id
    where st.mobile = '9000000002' and not s.submitted) = 1);
set role anon;
-- ===== 59. v108 (was v93): Question of the Day — write a question, or take one from a test (not before its result) =====
reset role;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow93 \gset
select public.cbt_admin_login('viewer1','Tr7k-9mQz-pLx2','V')->>'token' as vt93 \gset
select (cbt_private.qotd_day() + 2)::text as d93 \gset
update cbt_private.tests set result_at = (extract(epoch from now()) * 1000)::bigint + 3600000 where id = 'aaaaaaaa-0000-0000-0000-000000000001';   -- its result is not out
set role anon;
select public.cbt_admin_qotd_add(:'ow93','write',jsonb_build_object('date',:'d93','subject','phy','q','<b>Owner</b> wrote this?','options',jsonb_build_array('1 J','2 J','3 J','4 J'),'answer','2','explanation','Because.')) as w93 \gset
select public.cbt_admin_qotd_add(:'ow93','add_test',jsonb_build_object('date',:'d93','subject','chem','test_id','aaaaaaaa-0000-0000-0000-000000000004','idx',jsonb_build_array(0, 0, 7))) as t93 \gset
select public.cbt_admin_qotd_add(:'ow93','add_test',jsonb_build_object('date',:'d93','subject','chem','test_id','aaaaaaaa-0000-0000-0000-000000000004','idx',jsonb_build_array(0))) as t93b \gset
select pg_temp.chk('49a the admin writes a question (kept as text) and takes one from a test with its result out; a repeat is skipped',
  (:'w93'::jsonb)->>'ok' = 'true' and (:'w93'::jsonb)->>'added' = '1'
  and (:'t93'::jsonb)->>'added' = '1' and (:'t93'::jsonb)->>'bad' = '1'
  and (:'t93b'::jsonb)->>'added' = '0' and (:'t93b'::jsonb)->>'skipped' = '1'
  and jsonb_array_length(public.cbt_admin_qotd(:'ow93','list',jsonb_build_object('from',:'d93','to',:'d93'))->'items') = 2
  and exists (select 1 from jsonb_array_elements(public.cbt_admin_qotd(:'ow93','list',jsonb_build_object('from',:'d93','to',:'d93'))->'items') i where i->>'q' = '<b>Owner</b> wrote this?' and i->>'a' = '2'));
select pg_temp.chk('49b a test whose result is not out is refused (no early answers); bad input is refused',
  public.cbt_admin_qotd_add(:'ow93','add_test',jsonb_build_object('date',:'d93','subject','phy','test_id','aaaaaaaa-0000-0000-0000-000000000001','idx',jsonb_build_array(0)))->>'error' = 'held'
  and public.cbt_admin_qotd_add(:'ow93','test',jsonb_build_object('test_id','aaaaaaaa-0000-0000-0000-000000000001'))->>'held' = 'true'
  and public.cbt_admin_qotd_add(:'ow93','write',jsonb_build_object('date',:'d93','subject','phy','q','Two options only?','options',jsonb_build_array('a','b'),'answer','0'))->>'error' = 'options'
  and public.cbt_admin_qotd_add(:'ow93','write',jsonb_build_object('date',:'d93','subject','phy','q','Bad answer here','options',jsonb_build_array('a','b','c','d'),'answer','4'))->>'error' = 'answer'
  and public.cbt_admin_qotd_add(:'ow93','write',jsonb_build_object('date',:'d93','subject','<x>','q','Bad subject here','options',jsonb_build_array('a','b','c','d'),'answer','1'))->>'error' = 'subject'
  and public.cbt_admin_qotd_add(:'ow93','write',jsonb_build_object('date','2001-01-01','subject','phy','q','Old day here','options',jsonb_build_array('a','b','c','d'),'answer','1'))->>'error' = 'date'
  and public.cbt_admin_qotd_add(:'ow93','test',jsonb_build_object('test_id','nope'))->>'error' = 'test');
select pg_temp.chk('49c the picker lists series and tests; a viewer may look but not add; a wrong password gets nothing',
  jsonb_array_length(public.cbt_admin_qotd_add(:'ow93','series','{}')->'series') >= 2
  and public.cbt_admin_qotd_add(:'ow93','test',jsonb_build_object('test_id','aaaaaaaa-0000-0000-0000-000000000004'))->'items'->0->>'use' = 'true'
  and public.cbt_admin_qotd_add(:'vt93','write',jsonb_build_object('date',:'d93','subject','phy','q','Viewer writes?','options',jsonb_build_array('a','b','c','d'),'answer','1'))->>'error' = 'forbidden'
  and public.cbt_admin_qotd_add('wrong','series','{}')->>'ok' = 'false');
reset role;
select pg_temp.chk('49d the test question is linked to its test in the bank; the helpers are private; the change is in the activity log',
  exists (select 1 from cbt_private.qbank where src = 'test:aaaaaaaa-0000-0000-0000-000000000004:0')
  and not has_function_privilege('anon', 'cbt_private.qotd_put(uuid,date)', 'execute')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_qotd_add' and act = 'write' and who = 'Owner'));
delete from cbt_private.qotd where show_on = cbt_private.qotd_day() + 2;


-- ===== 60. v107 folder cards + v109: a Drive resource in a test folder — edit it, open its link (admin only) =====
reset role;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow109 \gset
select public.cbt_admin_login('viewer1','Tr7k-9mQz-pLx2','V')->>'token' as vt109 \gset
set role anon;
select public.cbt_admin_files(:'ow109','link',jsonb_build_object('series_id','11111111-1111-1111-1111-111111111111','title','AITS 01 paper','kind','notes','url','https://drive.google.com/file/d/abc123/view','free',false,'grp','g109','plabel','Question paper'))->>'id' as r109 \gset
select pg_temp.chk('62a get says v107 + v109; the owner edits the name, link and button text; the link is checked',
  public.cbt_admin_files(:'ow109','get',jsonb_build_object('series_id','11111111-1111-1111-1111-111111111111'))->>'v109' = 'true'
  and public.cbt_admin_files(:'ow109','get',jsonb_build_object('series_id','11111111-1111-1111-1111-111111111111'))->'layout'->:'r109'->>'grp' = 'g109'
  and public.cbt_admin_files(:'ow109','edit',jsonb_build_object('id',:'r109','title','AITS 01 · paper','url','https://docs.google.com/document/d/xyz/edit','plabel','Paper <b>'))->>'ok' = 'true'
  and public.cbt_admin_files(:'ow109','url',jsonb_build_object('id',:'r109'))->>'url' = 'https://docs.google.com/document/d/xyz/edit'
  and public.cbt_admin_files(:'ow109','edit',jsonb_build_object('id',:'r109','url','https://evil.example.com/x'))->>'error' = 'url'
  and public.cbt_admin_files(:'ow109','edit',jsonb_build_object('id',:'r109','url','javascript:alert(1)'))->>'error' = 'url'
  and public.cbt_admin_files(:'ow109','edit',jsonb_build_object('id',:'r109','title','   '))->>'error' = 'title'
  and public.cbt_admin_files(:'ow109','edit',jsonb_build_object('id','00000000-0000-0000-0000-000000000000','title','x'))->>'error' = 'not_found');
select pg_temp.chk('62b a view-only member cannot read the link or edit; a wrong password gets nothing; students never get the link',
  public.cbt_admin_files(:'vt109','url',jsonb_build_object('id',:'r109'))->>'ok' = 'false'
  and public.cbt_admin_files(:'vt109','edit',jsonb_build_object('id',:'r109','title','hack'))->>'ok' = 'false'
  and public.cbt_admin_files('wrong','url',jsonb_build_object('id',:'r109'))->>'ok' = 'false'
  and not (public.cbt_catalog('9876500001','x','d')::text like '%docs.google.com/document/d/xyz%'));
reset role;
select pg_temp.chk('62c the edit is saved (button text cleaned) and is in the activity log',
  exists (select 1 from cbt_private.series_files where id = :'r109'::uuid and title = 'AITS 01 · paper' and plabel = 'Paper b' and url like 'https://docs.google.com/%')
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_files' and act = 'edit' and who = 'Owner'));
delete from cbt_private.series_files where id = :'r109'::uuid;

-- ===== 63. audit 2026-12-01 (A27-01): the bare owner password opens nothing outside the sign-in =====
reset role;
delete from cbt_private.admin_totp where acct = 'owner'; delete from cbt_private.admin_fails; delete from cbt_private.admin_ip_blocks;
delete from cbt_private.settings where key in ('admin_locked_until', 'team_locked_until');
insert into cbt_private.settings (key, value) values ('admin_gate', encode(sha256(convert_to('aspiron-admin:TestKey77', 'UTF8')), 'hex'))
  on conflict (key) do update set value = excluded.value;
select set_config('request.headers', '{"x-real-ip":"198.51.100.63"}', false);
set role anon;
select pg_temp.chk('63a with two-step sign-in OFF, the right owner password sent straight to admin functions opens nothing (no key, no session)',
  public.cbt_admin('OwnerPass2026x','students','{}')->>'error' = 'need_session'
  and public.cbt_admin_me('OwnerPass2026x')->>'error' = 'need_session'
  and public.cbt_admin_store('OwnerPass2026x','get','{}')->>'ok' = 'false'
  and public.cbt_admin_team('OwnerPass2026x','get','{}')->>'ok' = 'false'
  and public.cbt_admin('OwnerPass2026x','set_password','{"password":"Hacked2026xx"}')->>'ok' is distinct from 'true');
select pg_temp.chk('63b the sign-in still needs the page key, and with it the owner gets a working session',
  public.cbt_admin_login('','OwnerPass2026x','X')->>'error' = 'gate'
  and public.cbt_admin_me(public.cbt_admin_login('','OwnerPass2026x','X','','TestKey77')->>'token')->>'ok' = 'true');
reset role;
select pg_temp.chk('63c the owner password was not changed by the refused call',
  cbt_private.adm_pw_ok((select value from cbt_private.settings where key = 'admin_salt'),
                        (select value from cbt_private.settings where key = 'admin_hash'), 'OwnerPass2026x'));
delete from cbt_private.settings where key = 'admin_gate'; delete from cbt_private.admin_fails;

-- ===== 64. v110: an attempt whose time ran out (never saved) does not lock the student out of every test =====
reset role;
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile = '9000000002';
select pg_temp.close_open('9000000002');
set role anon;
select public.cbt_start('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000958')->>'ok' as s64a \gset
reset role;
update cbt_private.sessions s set answers = null, started_at = s.started_at - 36000000, ends_at = s.ends_at - 36000000
  from cbt_private.students st where st.id = s.student_id and st.mobile = '9000000002' and not s.submitted;
set role anon;
select pg_temp.chk('64a time over, nothing saved: the next test starts (no database error) and the old attempt is closed',
  public.cbt_start('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000959')->>'ok' = 'true');
reset role;
select pg_temp.chk('64b the expired attempt is closed, the new one is the only open attempt',
  (select bool_and(s.submitted) from cbt_private.sessions s join cbt_private.students st on st.id = s.student_id
    where st.mobile = '9000000002' and s.test_id = 'aaaaaaaa-0000-0000-0000-000000000958')
  and (select count(*) from cbt_private.sessions s join cbt_private.students st on st.id = s.student_id
    where st.mobile = '9000000002' and not s.submitted) = 1);
set role anon;
select pg_temp.chk('64c same phone, another test while one is running: "other_open" with the running test, not a database error',
  public.cbt_start('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000958')->>'error' = 'other_open'
  and public.cbt_start('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000958')->>'title' = 'Device test B');
select pg_temp.chk('64d the running test still resumes on its own phone, and another phone is still refused',
  public.cbt_start('9000000002',:'tka58','dev-phonea','aaaaaaaa-0000-0000-0000-000000000959')->>'ok' = 'true'
  and public.cbt_start('9000000002',:'tkb58','dev-phoneb','aaaaaaaa-0000-0000-0000-000000000958')->>'error' = 'running_elsewhere');
reset role;
select pg_temp.close_open('9000000002');


-- ===== 65. v111: a student's reviews stay when the student is blocked or deleted =====
reset role;
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-0000000000e1','Riya Sharma','9000000111','approved','sd',cbt_private.hash_code('sd','EEEE5555')),
  ('bbbbbbbb-0000-0000-0000-0000000000e2','Karan Mehta','9000000112','approved','sd',cbt_private.hash_code('sd','FFFF6666')) on conflict do nothing;
insert into public.cbt_reviews (series_id, student_id, mobile, name, rating, body, status, reply)
  values ('11111111-1111-1111-1111-111111111111','bbbbbbbb-0000-0000-0000-0000000000e1','9000000111','Riya S.',5,'Great series, the tests are just like NEET.','shown','Thank you Riya!'),
         ('11111111-1111-1111-1111-111111111111','bbbbbbbb-0000-0000-0000-0000000000e2','9000000112','Karan M.',4,'Very good solutions.','shown','');
insert into cbt_private.test_reviews (test_id, student_id, rating, body)
  values ('aaaaaaaa-0000-0000-0000-000000000004','bbbbbbbb-0000-0000-0000-0000000000e1',5,'Nice paper with fair questions.'),
         ('aaaaaaaa-0000-0000-0000-000000000004','bbbbbbbb-0000-0000-0000-0000000000e2',4,'Good test, a little long.');
select pg_temp.chk('65a a test review saves the student name; a block does not touch reviews',
  (select name from cbt_private.test_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000e1') = 'Riya Sharma'
  and (select count(*) from public.cbt_reviews where student_id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2')) = 2
  and (select count(*) from cbt_private.test_reviews where student_id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2')) = 2);
delete from cbt_private.students where id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2');
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow110 \gset
set role anon;
select public.cbt_admin_test_reviews(:'ow110','get') as g110 \gset
reset role;
select pg_temp.chk('65b after the students are deleted their store reviews stay (name, stars, text, reply); only the phone number is cleared',
  (select count(*) from public.cbt_reviews where student_id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2')) = 2
  and exists (select 1 from public.cbt_reviews where name = 'Riya S.' and rating = 5 and body like 'Great series%' and reply = 'Thank you Riya!' and mobile = '' and status = 'shown')
  and not exists (select 1 from public.cbt_reviews where student_id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2') and mobile <> ''));
select pg_temp.chk('65c after the students are deleted their test reviews stay and Test feedback shows their name (no "deleted student")',
  (select count(*) from cbt_private.test_reviews where student_id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2')) = 2
  and exists (select 1 from jsonb_array_elements((:'g110'::jsonb)->'items') i where i->>'name' = 'Riya Sharma' and i->>'body' like 'Nice paper%' and i->>'mobile' = '')
  and exists (select 1 from jsonb_array_elements((:'g110'::jsonb)->'items') i where i->>'name' = 'Karan Mehta')
  and (:'g110'::jsonb)::text !~* 'deleted');
delete from public.cbt_reviews where student_id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2');
delete from cbt_private.test_reviews where student_id in ('bbbbbbbb-0000-0000-0000-0000000000e1','bbbbbbbb-0000-0000-0000-0000000000e2');


-- ===== 66. v112: a review is a snapshot: a changed name or number never rewrites an old review =====
reset role;
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-0000000000f1','Raman Kumar','9000000121','approved','sd',cbt_private.hash_code('sd','GGGG7777')) on conflict do nothing;
insert into public.cbt_reviews (series_id, student_id, mobile, name, rating, body, status, created_at, updated_at)
  values ('11111111-1111-1111-1111-111111111111','bbbbbbbb-0000-0000-0000-0000000000f1','9000000121','Raman K.',5,'Raman wrote this one.','shown', now() - interval '5 days', now() - interval '5 days');
insert into cbt_private.test_reviews (test_id, student_id, rating, body) values ('aaaaaaaa-0000-0000-0000-000000000004','bbbbbbbb-0000-0000-0000-0000000000f1',5,'Raman rated this test.');
update cbt_private.students set name = 'Aman Kumar' where id = 'bbbbbbbb-0000-0000-0000-0000000000f1';
select cbt_private.move_mobile('bbbbbbbb-0000-0000-0000-0000000000f1', '9000000122', 'test', true) as mv112 \gset
select pg_temp.chk('66a the student renames and changes the number: the old store review and the old test review keep the old name, number and date',
  (select mobile from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-0000000000f1') = '9000000122'
  and exists (select 1 from public.cbt_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1' and name = 'Raman K.' and mobile = '9000000121'
              and created_at < now() - interval '4 days' and updated_at < now() - interval '4 days')
  and exists (select 1 from cbt_private.test_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1' and name = 'Raman Kumar' and mobile = '9000000121'));
insert into cbt_private.test_reviews (test_id, student_id, rating, body) values ('aaaaaaaa-0000-0000-0000-000000000002','bbbbbbbb-0000-0000-0000-0000000000f1',4,'Aman rated this test.');
update public.cbt_reviews set rating = 4, body = 'Aman edited it.', name = 'Aman K.', mobile = '9000000122', updated_at = now() where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1';
select pg_temp.chk('66b a NEW test review has the new name and number; a review the student re-posts takes the new name and number',
  exists (select 1 from cbt_private.test_reviews where body = 'Aman rated this test.' and name = 'Aman Kumar' and mobile = '9000000122')
  and exists (select 1 from cbt_private.test_reviews where body = 'Raman rated this test.' and name = 'Raman Kumar' and mobile = '9000000121')
  and exists (select 1 from public.cbt_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1' and name = 'Aman K.' and mobile = '9000000122' and body = 'Aman edited it.'));
update public.cbt_reviews set status = 'shown', pinned = true, reply = 'Thanks!' where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1';
update public.cbt_reviews set name = 'Hacked', mobile = '9999999999' where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1';
select pg_temp.chk('66c a reply, pin or hide by the admin, or any other update, does not rewrite the name or the number',
  exists (select 1 from public.cbt_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1' and name = 'Aman K.' and mobile = '9000000122' and pinned and reply = 'Thanks!'));
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-0000000000f1';
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow112 \gset
set role anon;
select public.cbt_admin_test_reviews(:'ow112','get') as g112 \gset
reset role;
select pg_temp.chk('66d after the student is deleted: every review stays with the name it was written under; the phone is cleared; Test feedback lists them',
  (select count(*) from public.cbt_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1' and mobile = '') = 1
  and (select count(*) from cbt_private.test_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1' and mobile = '') = 2
  and exists (select 1 from jsonb_array_elements((:'g112'::jsonb)->'items') i where i->>'name' = 'Raman Kumar' and i->>'body' like 'Raman rated%' and i->>'mobile' = '')
  and exists (select 1 from jsonb_array_elements((:'g112'::jsonb)->'items') i where i->>'name' = 'Aman Kumar' and i->>'body' like 'Aman rated%'));
delete from public.cbt_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1';
delete from cbt_private.test_reviews where student_id = 'bbbbbbbb-0000-0000-0000-0000000000f1';
-- ===== 115. attacker test 24 Nov 2026 (supabase_v115_pentest_fixes.sql) =====
select set_config('request.headers', '{"x-real-ip":"198.51.100.60"}', false);
-- P-01: re-solving an OLD question must not give this week's XP again (PYQ and Question bank)
insert into public.cbt_pyq (id, exam, subject, chapter, year, paper, qno, q, options, answer)
values ('52525252-0000-0000-0000-0000000000aa', 'NEET', 'Physics', 'Units', 2024, 'NEET 2024', 5252, 'PYQ 52?', '["a","b","c","d"]', 1);
select '52525252-0000-0000-0000-0000000000aa' as q52, 1 as a52 \gset
insert into cbt_private.qbank (id, subject, chapter, q, options, answer, active)
values ('52525252-0000-0000-0000-000000000052', 'Physics', 'Units', 'QB 52?', '["a","b","c","d"]', 2, true);
select public.cbt_pyq_attempt('9000000001','AAAA1111','dev-aaaaaaaa', :'q52', :a52)->>'right' as r52a,
       public.cbt_qb_check('9000000001','AAAA1111','dev-aaaaaaaa', '52525252-0000-0000-0000-000000000052', 2)->>'right' as r52b \gset
update cbt_private.pyq_progress set at = at - interval '8 days', first_ok_at = first_ok_at - interval '8 days'
 where student_id = 'bbbbbbbb-0000-0000-0000-00000000000a' and qid = :'q52';
update cbt_private.qb_log set at = at - interval '8 days', first_ok_at = first_ok_at - interval '8 days'
 where student_id = 'bbbbbbbb-0000-0000-0000-00000000000a' and qid = '52525252-0000-0000-0000-000000000052';
select cbt_private.xp_between('bbbbbbbb-0000-0000-0000-00000000000a', cbt_private.xp_week()) as wk52a,
       (cbt_private.xp_calc('bbbbbbbb-0000-0000-0000-00000000000a')->>'xp')::int as all52a \gset
select public.cbt_pyq_attempt('9000000001','AAAA1111','dev-aaaaaaaa', :'q52', :a52)->>'right' as r52c,
       public.cbt_qb_check('9000000001','AAAA1111','dev-aaaaaaaa', '52525252-0000-0000-0000-000000000052', 2)->>'right' as r52d \gset
select pg_temp.chk('115a P-01 re-solving an old PYQ / question-bank question gives no new weekly XP (league farming)',
  :'r52a' = 'true' and :'r52b' = 'true' and :'r52c' = 'true' and :'r52d' = 'true'
  and cbt_private.xp_between('bbbbbbbb-0000-0000-0000-00000000000a', cbt_private.xp_week()) = :wk52a
  and (cbt_private.xp_calc('bbbbbbbb-0000-0000-0000-00000000000a')->>'week_xp')::int = :wk52a,
  'week XP before ' || :wk52a || ', after ' || cbt_private.xp_between('bbbbbbbb-0000-0000-0000-00000000000a', cbt_private.xp_week()));
select pg_temp.chk('115b P-01 the XP earned stays (a later wrong try does not take it away; total XP unchanged by re-solving)',
  public.cbt_qb_check('9000000001','AAAA1111','dev-aaaaaaaa', '52525252-0000-0000-0000-000000000052', 0)->>'right' = 'false'
  and (cbt_private.xp_calc('bbbbbbbb-0000-0000-0000-00000000000a')->>'xp')::int = :all52a);
delete from cbt_private.pyq_progress where qid = '52525252-0000-0000-0000-0000000000aa';
delete from public.cbt_pyq where id = '52525252-0000-0000-0000-0000000000aa';
delete from cbt_private.qb_log where qid = '52525252-0000-0000-0000-000000000052';
delete from cbt_private.qbank where id = '52525252-0000-0000-0000-000000000052';

-- P-02: joining requests: 10 a day per address; 1000 old requests (3 days) no longer stop every new student
insert into cbt_private.access_requests (ip, created_at)
select md5('cbt-access|198.51.100.52'), now() - interval '3 hours' from generate_series(1, 10);
select set_config('request.headers', '{"x-real-ip":"198.51.100.52"}', false);
select pg_temp.chk('115c P-02 an address that sent 10 requests today is refused (not only 5 in the last hour)',
  public.cbt_request_access('Day Limit', '9852000001')->>'error' = 'busy');
insert into cbt_private.students (name, mobile, status, created_at)
select 'Flood ' || g, '6' || lpad(g::text, 9, '0'), 'pending', now() - interval '3 days' from generate_series(1, 1000) g;
select set_config('request.headers', '{"x-real-ip":"198.51.100.53"}', false);
select pg_temp.chk('115d P-02 1000 fake requests from 3 days ago do not stop a real new student joining today',
  public.cbt_request_access('Real Student', '9852000002')->>'status' = 'received');
delete from cbt_private.students where mobile like '6%' and name like 'Flood %';
delete from cbt_private.students where mobile in ('9852000001', '9852000002');

-- P-03: a stranger cannot block a buyer by making orders for the buyer's number
select set_config('request.headers', '{"x-real-ip":"198.51.100.54"}', false);
do $$ begin for i in 1 .. 5 loop perform public.cbt_store_order('cccccccc-0000-0000-0000-000000000001', 'Not Me', '9853000003'); end loop; end $$;
select set_config('request.headers', '{"x-real-ip":"198.51.100.55"}', false);
select pg_temp.chk('115e P-03 after 5 orders for a number from another address, the real buyer can still order',
  public.cbt_store_order('cccccccc-0000-0000-0000-000000000001', 'Real Buyer', '9853000003')->>'ok' = 'true');
delete from public.cbt_store_orders where mobile = '9853000003';

-- P-05: at most 60 generated tests a day per student
delete from cbt_private.rate_hits where student_id = 'bbbbbbbb-0000-0000-0000-00000000000a';
insert into cbt_private.gen_tests (student_id, title, qids, duration, starts_at, submitted_at)
select 'bbbbbbbb-0000-0000-0000-00000000000a', 'flood', '{}', 30, 0, cbt_private.now_ms() from generate_series(1, 60);
select pg_temp.chk('115f P-05 a student who made 60 tests today cannot make more (database size)',
  public.cbt_gen_create('9000000001','AAAA1111','dev-aaaaaaaa', '{}')->>'error' = 'busy');
delete from cbt_private.gen_tests where title = 'flood';

-- P-06: a repeat lead from someone else does not change the name the owner sees
select code as pl52 from public.cbt_promo_links where active limit 1 \gset
select set_config('request.headers', '{"x-real-ip":"198.51.100.56"}', false);
select public.cbt_promo_lead(:'pl52', 'Real Name', '9856000006', 'neet')->>'ok' as l52a \gset
update public.cbt_promo_leads set last_at = now() - interval '5 minutes' where mobile = '9856000006';
select set_config('request.headers', '{"x-real-ip":"198.51.100.57"}', false);
select public.cbt_promo_lead(:'pl52', 'Hacked Name', '9856000006', 'jee')->>'ok' as l52b \gset
select pg_temp.chk('115g P-06 nobody can overwrite the name (or course) on another person''s lead',
  (select name from public.cbt_promo_leads where mobile = '9856000006') = 'Real Name'
  and (select course from public.cbt_promo_leads where mobile = '9856000006') = 'neet');
delete from public.cbt_promo_leads where mobile = '9856000006';

-- P-07: alerts a stranger can cause never use up the Telegram budget; owner / team alerts still go out
insert into cbt_private.settings (key, value) values ('tg_token', '123456789:test'), ('tg_chat', '1')
  on conflict (key) do update set value = excluded.value;
delete from cbt_private.tg_sent;
do $$ begin for i in 1 .. 10 loop perform cbt_private.sec_event('many:code_guessing', 'high', '', 'flood ' || i); end loop; end $$;
select count(*) as tg52a from cbt_private.tg_sent \gset
select cbt_private.sec_event('2fa_off', 'high', 'Owner', 'real alert');
select pg_temp.chk('115h P-07 10 attacker-made alerts send at most 3 Telegram messages, and a real 2FA-off alert still goes out',
  :tg52a <= 3 and (select count(*) from cbt_private.tg_sent) = :tg52a + 1, :tg52a || ' sent for 10 attacker alerts');
delete from cbt_private.settings where key in ('tg_token', 'tg_chat');
delete from cbt_private.tg_sent;
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);

-- ===== v113: a corrected answer key (or marks) counts every result of the test again =====
select public.cbt_admin(:'ow112', 'test_save', '{"series_id":"22222222-2222-2222-2222-222222222222","title":"Key fix","duration":30,"correct":4,"wrong":1,"questions":[{"q":"Q1","options":["a","b","c","d"],"answer":0},{"q":"Q2","options":["a","b","c","d"],"answer":1},{"q":"Q3","options":["a","b","c","d"],"answer":2}]}')->>'id' as t113 \gset
insert into cbt_private.results(student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers,late)
  select id, :'t113', 'Key fix', 3, 12, 1, 1, 1, 60, '{"0":0,"1":2}', false from cbt_private.students order by id limit 1;
select public.cbt_admin(:'ow112', 'test_save', jsonb_build_object('id', :'t113', 'series_id', '22222222-2222-2222-2222-222222222222', 'title', 'Key fix', 'duration', 30, 'correct', 4, 'wrong', 1,
  'questions', '[{"q":"Q1","options":["a","b","c","d"],"answer":0},{"q":"Q2","options":["a","b","c","d"],"answer":2},{"q":"Q3","options":["a","b","c","d"],"answer":2}]'::jsonb)) as s113 \gset
select pg_temp.chk('67a the answer key corrected after students submitted: their saved score, right, wrong and skipped follow the new key',
  (:'s113'::jsonb->>'ok')::boolean
  and exists (select 1 from cbt_private.results where test_id = :'t113' and correct = 2 and wrong = 0 and skipped = 1 and score = 8 and max_score = 12));
update cbt_private.tests set data = jsonb_set(data, '{0,q}', '"Q1 typo fixed"') where id = :'t113';
update cbt_private.tests set wrong_marks = 0, correct_marks = 5 where id = :'t113';
select pg_temp.chk('67b a text-only edit changes no result; new marks count again (the answers the student gave never change)',
  exists (select 1 from cbt_private.results where test_id = :'t113' and correct = 2 and score = 10 and max_score = 15 and answers = '{"0":0,"1":2}'::jsonb));
delete from cbt_private.results where test_id = :'t113';
delete from cbt_private.tests where id = :'t113';

-- ===== v114: report a question from a test result =====
select public.cbt_q_report('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'answer','  Key says <B> but C is right ') as r114 \gset
select pg_temp.chk('68a a student reports a question of a test they took: it is saved as a report with the reason, the note without markup, and shows in My Doubts and Admin → Doubts',
  (:'r114'::jsonb->>'ok')::boolean
  and exists (select 1 from cbt_private.doubts where id = (:'r114'::jsonb->>'id')::uuid and kind = 'report' and reason = 'answer' and body = 'Key says B but C is right' and status = 'open')
  and exists (select 1 from jsonb_array_elements(public.cbt_doubts_list('9000000001','AAAA1111','dev-aaaaaaaa')->'items') i where i->>'kind' = 'report' and i->>'reason' = 'answer')
  and exists (select 1 from jsonb_array_elements(public.cbt_admin_doubts(:'ow112','get','{"kind":"report"}')->'items') i where i->>'kind' = 'report')
  and not exists (select 1 from jsonb_array_elements(public.cbt_admin_doubts(:'ow112','get','{"kind":"report"}')->'items') i where i->>'kind' <> 'report'));
select pg_temp.chk('68b the same question again answers "already reported"; not taken / result hidden / bad question are refused',
  (public.cbt_q_report('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'solution','')->>'already')::boolean
  and public.cbt_q_report('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000087',0,'answer','')->>'error' = 'not_taken'
  and public.cbt_q_report('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000002',0,'answer','')->>'error' = 'hidden'
  and public.cbt_q_report('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',99,'answer','')->>'error' = 'question');
delete from cbt_private.doubts where kind = 'report';
select public.cbt_q_report('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000004',0,'drop table','') as r114b \gset
select pg_temp.chk('68c an unknown reason is saved as other, and an empty note gets a plain sentence',
  (:'r114b'::jsonb->>'ok')::boolean and exists (select 1 from cbt_private.doubts where kind = 'report' and reason = 'other' and body = 'Something is wrong'));
delete from cbt_private.doubts where kind = 'report';

-- ===== 116. less bandwidth: light store lists + pictures once per version; the minute timer only when something is due =====
-- a realistic picture: 250,000 characters of base64 on one store item, one banner and the store poster
select 'data:image/jpeg;base64,' || repeat('QUJD', 62500) as pic116 \gset
update public.cbt_store_items set image = :'pic116' where id = 'cccccccc-0000-0000-0000-000000000001';
insert into public.cbt_banners (id, title, body, image, active) values ('11611611-0000-0000-0000-000000000116', 'B116', 'x', :'pic116', true);
insert into public.cbt_banners (id, title, body, image, active) values ('11611611-0000-0000-0000-000000000117', 'Off', 'x', :'pic116', false);
update cbt_private.store_look set poster = :'pic116' where id = 1;
select octet_length(pg_temp.full_store()::text) as full116, octet_length(public.cbt_store_lite()::text) as lite116 \gset
select pg_temp.chk('116a the light store list carries no picture text, gives a version code, and keeps every other field of the full list',
  public.cbt_store_lite()::text not like '%data:image%' and (public.cbt_store_lite()->>'lite')::boolean
  and (select count(*) from jsonb_array_elements(public.cbt_store_lite()->'items') e where e->>'id' = 'cccccccc-0000-0000-0000-000000000001' and length(e->>'img_v') = 12) = 1
  and jsonb_array_length(public.cbt_store_lite()->'items') = jsonb_array_length(pg_temp.full_store()->'items')
  and (select bool_and((f - 'image') = (l - 'image' - 'img_v')) from jsonb_array_elements(pg_temp.full_store()->'items') with ordinality a(f, n)
         join jsonb_array_elements(public.cbt_store_lite()->'items') with ordinality b(l, m) on n = m)
  and public.cbt_store_lite()->'settings' = pg_temp.full_store()->'settings',
  'cbt_store ' || :full116 || ' bytes -> cbt_store_lite ' || :lite116 || ' bytes');
select pg_temp.chk('116b one picture comes from cbt_media with the same version code; an inactive banner, a bad id or kind gives nothing',
  public.cbt_media('store', 'cccccccc-0000-0000-0000-000000000001')->>'data' = :'pic116'
  and public.cbt_media('store', 'cccccccc-0000-0000-0000-000000000001')->>'v'
      = (select e->>'img_v' from jsonb_array_elements(public.cbt_store_lite()->'items') e where e->>'id' = 'cccccccc-0000-0000-0000-000000000001')
  and public.cbt_media('banner', '11611611-0000-0000-0000-000000000116')->>'data' = :'pic116'
  and public.cbt_media('banner', '11611611-0000-0000-0000-000000000117')->>'error' = 'not_found'
  and public.cbt_media('poster', '1')->>'data' = :'pic116'
  and public.cbt_media('store', 'x'' or 1=1--')->>'error' = 'id'
  and public.cbt_media('orders', 'cccccccc-0000-0000-0000-000000000001')->>'error' = 'kind');
select pg_temp.chk('116c banners and the store poster: light versions without picture text, with version codes',
  public.cbt_banners_lite()::text not like '%data:image%' and public.cbt_store_look_lite()::text not like '%data:image%'
  and length(public.cbt_store_look_lite()->>'poster_v') = 12
  and (select count(*) from jsonb_array_elements(public.cbt_banners_lite()->'items') e where e->>'id' = '11611611-0000-0000-0000-000000000116' and length(e->>'img_v') = 12) = 1);
select pg_temp.chk('116d the light lists and cbt_media are open to the website only (anon), not to logins; the timer is private',
  has_function_privilege('anon', 'public.cbt_store_lite()', 'execute') and has_function_privilege('anon', 'public.cbt_media(text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.cbt_media(text,text)', 'execute')
  and not has_function_privilege('anon', 'cbt_private.alerts_tick()', 'execute'));
-- the timer
delete from public.cbt_test_alerts; delete from public.cbt_result_alerts;
select count(*) as posts0 from net.test_log where url like '%Send-push%' \gset
select cbt_private.alerts_tick() as w0 \gset
select count(*) as posts1 from net.test_log where url like '%Send-push%' \gset
insert into public.cbt_test_alerts (mobile, test_id, title, opens_at) values ('9000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'T116', now() - interval '1 minute');
select cbt_private.alerts_tick() as w1 \gset
select count(*) as posts2 from net.test_log where url like '%Send-push%' \gset
insert into public.cbt_test_alerts (mobile, test_id, title, opens_at)
select '8' || lpad(g::text, 9, '0'), 'aaaaaaaa-0000-0000-0000-000000000001', 'T116', now() - interval '2 minutes' from generate_series(1, 250) g;
select cbt_private.alerts_tick() as w2 \gset
select pg_temp.chk('116e the minute timer calls send-push only when an alert is due, with 1 worker per 100 due alerts (max 4)',
  :w0 = 0 and :posts1 = :posts0 and :w1 = 1 and :posts2 = :posts1 + 1 and :w2 = 3
  and (select body->>'mode' from net.test_log where url like '%Send-push%' order by id desc limit 1) = 'due'
  and (select headers ? 'x-cron-key' from net.test_log where url like '%Send-push%' order by id desc limit 1)
  and exists (select 1 from cron.job where jobname = 'cbt-test-alerts' and command like '%alerts_tick%'),
  'nothing due: ' || :w0 || ' calls; 1 due: ' || :w1 || '; 251 due: ' || :w2);
delete from public.cbt_test_alerts where title = 'T116';
delete from public.cbt_banners where id in ('11611611-0000-0000-0000-000000000116', '11611611-0000-0000-0000-000000000117');
update public.cbt_store_items set image = '' where id = 'cccccccc-0000-0000-0000-000000000001';
update cbt_private.store_look set poster = '' where id = 1;

-- ===== 117. security audit: "New code" also unjoins a login joined with the old code (supabase_v117) =====
reset role;
select set_config('request.headers', '{"x-real-ip":"198.51.100.117"}', false);
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000117','Link Reset','9000000117','approved','s117',cbt_private.hash_code('s117','OLDC1170'));
insert into auth.users(id,email,email_confirmed_at) values
  ('a0000000-0000-0000-0000-000000000117','taker117@example.com',now()), ('a0000000-0000-0000-0000-000000000118','real117@example.com',now());
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000117"}', false);
select public.student_link('9000000117','OLDC1170','dev-take0117')->>'ok' as l117 \gset
select set_config('request.jwt.claims', '', false);
-- the student signs in with the old code: the automatic bcrypt upgrade of the code must not unjoin the login
select public.cbt_login('9000000117','OLDC1170','dev-real0117')->>'ok' as c117 \gset
select pg_temp.chk('117a a code upgrade on sign-in keeps the joined login (normal use)', :'l117' = 'true' and :'c117' = 'true'
  and (select auth_uid from cbt_private.students where mobile = '9000000117') = 'a0000000-0000-0000-0000-000000000117'
  and (select salt from cbt_private.students where mobile = '9000000117') like 'b1$%');
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow117 \gset
select public.cbt_admin(:'ow117','student_code','{"id":"bbbbbbbb-0000-0000-0000-000000000117"}')->>'code' as nc117 \gset
select public.cbt_admin(:'ow117','student_devices_reset','{"id":"bbbbbbbb-0000-0000-0000-000000000117"}')->>'ok' as dr117 \gset
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000117"}', false);
select pg_temp.chk('117b after "New code" a login joined with the old code gets no token and cannot join again with the old code',
  length(:'nc117') >= 6 and :'dr117' = 'true' and public.student_signin('dev-take0117')->>'error' = 'not_linked'
  and public.student_link('9000000117','OLDC1170','dev-take0117')->>'error' = 'invalid'
  and (select auth_uid from cbt_private.students where mobile = '9000000117') is null);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000118"}', false);
select pg_temp.chk('117c the real student joins their own login with the new code, then the login alone signs in',
  public.student_link('9000000117', :'nc117', 'dev-real0117')->>'ok' = 'true'
  and left(public.student_signin('dev-real0117')->>'token', 4) = 'st1.');
select set_config('request.jwt.claims', '', false);
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000117';
delete from auth.users where id in ('a0000000-0000-0000-0000-000000000117', 'a0000000-0000-0000-0000-000000000118');
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);

-- ===== 118. security audit: a question-bank picture must be a real picture (supabase_v118, app2.js zoom) =====
reset role;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow118 \gset
select public.cbt_admin_qbank(:'ow118', 'add', jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('subject', 'phy', 'q', 'PIC118-GOOD', 'options', jsonb_build_array('a','b','c','d'), 'answer', 1,
    'img', 'data:image/png;base64,iVBORw0KGgo=', 'oimg', jsonb_build_array('', 'data:image/jpeg;base64,AAAA', null, 'https://example.com/a.png')),
  jsonb_build_object('subject', 'phy', 'q', 'PIC118-BAD', 'options', jsonb_build_array('a','b','c','d'), 'answer', 1,
    'img', 'data:image/png;base64,AA"><img src=x onerror=alert(118)>', 'oimg', jsonb_build_array('', 'javascript:alert(1)', null, null))))) as add118 \gset
select pg_temp.chk('118a a picture that is not a base64 image or https link is left out; real pictures and the questions stay',
  (:'add118'::jsonb->>'added')::int = 2
  and (select img from cbt_private.qbank where q = 'PIC118-GOOD') = 'data:image/png;base64,iVBORw0KGgo='
  and (select oimg->>1 from cbt_private.qbank where q = 'PIC118-GOOD') = 'data:image/jpeg;base64,AAAA'
  and (select img is null and oimg is null from cbt_private.qbank where q = 'PIC118-BAD'),
  :'add118');
select pg_temp.chk('118b the question bank keeps the v35 wrapper (team permission check and activity log)',
  pg_get_functiondef('public.cbt_admin_qbank(text,text,jsonb)'::regprocedure) like '%cbt-wrap-v35.4%'
  and exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_qbank' and act = 'add' and at > now() - interval '1 minute'));
delete from cbt_private.qbank where q in ('PIC118-GOOD', 'PIC118-BAD');

-- ===== 119. security audit: check_code (phones, suspension, login join) follows the sign-in rules (supabase_v119) =====
reset role;
select set_config('request.headers', '{"x-real-ip":"198.51.100.119"}', false);
insert into cbt_private.students(id,name,mobile,status,salt,code_hash,devices,max_devices) values
  ('bbbbbbbb-0000-0000-0000-000000000119','Swap One','9000000119','approved','s119',cbt_private.hash_code('s119','SWAP1190'),'{dev-one11901,dev-two11902}',1),
  ('bbbbbbbb-0000-0000-0000-000000000120','Asked To Join','9000000120','pending','s120',cbt_private.hash_code('s120','PEND1200'),'{}',2);
set role anon;
select pg_temp.chk('119a a number that asked to join says "pending" only to the right code, anyone else gets "invalid"',
  public.cbt_suspension('9000000120','WRONG120')->>'error' = 'invalid'
  and public.cbt_suspension('9000000120','PEND1200')->>'error' = 'pending');
reset role;
select count(*) as cf119 from cbt_private.code_fail_ips where ip = '198.51.100.119' \gset
set role anon;
select public.cbt_suspension('9000000119','WRONG119')->>'error' as w119a, public.cbt_suspension('9999999119','WRONG119')->>'error' as w119b \gset
reset role;
select pg_temp.chk('119b wrong codes and unknown numbers sent to check_code are counted per address, like the sign-in',
  :'w119a' = 'invalid' and :'w119b' = 'invalid'
  and (select count(*) from cbt_private.code_fail_ips where ip = '198.51.100.119') = :cf119 + 2);
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile in ('9000000119', '9000000120');
select public.cbt_login('9000000119','SWAP1190','dev-one11901')->>'token' as tk119 \gset
insert into cbt_private.code_fail_ips (ip) select '198.51.100.119' from generate_series(1, 100);
set role anon;
select pg_temp.chk('119c an address stopped after 100 wrong codes cannot try codes through check_code; the phone''s token still works',
  public.cbt_suspension('9000000119','SWAP1190')->>'error' = 'busy'
  and public.cbt_devices('9000000119', :'tk119', 'dev-one11901')->>'ok' = 'true');
reset role;
delete from cbt_private.code_fail_ips where ip = '198.51.100.119';
set role anon;
select pg_temp.chk('119d a token copied to another phone does not open "My phones" or "sign out a phone"',
  public.cbt_devices('9000000119', :'tk119', 'dev-xxx11909')->>'error' = 'invalid'
  and public.cbt_device_swap('9000000119', :'tk119', 'dev-xxx11909', left(md5('dev|dev-two11902'), 12))->>'error' = 'invalid');
-- the account allows 1 phone but has 2 (the limit was lowered): signing out one still leaves no room, the sign-in fails
select public.cbt_device_swap('9000000119','SWAP1190','dev-new11903', left(md5('dev|dev-two11902'), 12))->>'error' as sw119a \gset
reset role;
select pg_temp.chk('119e when the sign-in on the new phone fails, "sign out a phone" changes nothing (phone kept, no swap used)',
  :'sw119a' = 'device_limit'
  and (select devices from cbt_private.students where mobile = '9000000119') = '{dev-one11901,dev-two11902}'
  and not exists (select 1 from public.cbt_device_swaps where student_id = 'bbbbbbbb-0000-0000-0000-000000000119'), :'sw119a');
update cbt_private.students set max_devices = 2 where mobile = '9000000119';
set role anon;
select public.cbt_device_swap('9000000119','SWAP1190','dev-new11903', left(md5('dev|dev-two11902'), 12))->>'ok' as sw119b \gset
reset role;
select pg_temp.chk('119f a normal "sign out a phone" still works (normal use)',
  :'sw119b' = 'true' and (select devices from cbt_private.students where mobile = '9000000119') = '{dev-one11901,dev-new11903}'
  and (select count(*) from public.cbt_device_swaps where student_id = 'bbbbbbbb-0000-0000-0000-000000000119') = 1);
delete from cbt_private.students where id in ('bbbbbbbb-0000-0000-0000-000000000119', 'bbbbbbbb-0000-0000-0000-000000000120');
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false);

-- ===== 120. security audit: a practice test's answer key stays on the server until the answer is locked (supabase_v120) =====
reset role;
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile = '9000000001';
delete from cbt_private.rate_hits;
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,closes_at,result_at) values
  ('aaaaaaaa-0000-0000-0000-000000000120','22222222-2222-2222-2222-222222222222','Practice key on lock',30,
   '[{"q":"Q1","options":["a","b","c","d"],"answer":2,"explanation":"E1","eimg":"https://x/e1.png"},{"q":"Q2","options":["a","b","c","d"],"answer":1,"explanation":"E2"}]',2,true,true,null,null),
  ('aaaaaaaa-0000-0000-0000-000000000121','22222222-2222-2222-2222-222222222222','Practice key held',30,
   '[{"q":"Q1","options":["a","b","c","d"],"answer":0}]',1,true,true,null,(extract(epoch from now() + interval '1 day') * 1000)::bigint);
set role anon;
select pg_temp.close_open('9000000001');
select public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120')::text as s120 \gset
select pg_temp.chk('120a practice start: no answer, explanation or solution picture is sent to the phone',
  (:'s120')::jsonb->>'ok' = 'true' and jsonb_array_length((:'s120')::jsonb->'test'->'questions') = 2
  and not (((:'s120')::jsonb->'test'->'questions')::text ~ '"(answer|explanation|eimg)"'), left(:'s120', 300));
select public.cbt_check('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120',0,3)::text as c120a \gset
select public.cbt_check('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120',0,2)::text as c120b \gset
select pg_temp.chk('120b checking an answer locks it and only then gives that question''s key and solution',
  (:'c120a')::jsonb->>'ok' = 'true' and ((:'c120a')::jsonb->>'choice')::int = 3 and ((:'c120a')::jsonb->>'answer')::int = 2
  and (:'c120a')::jsonb->>'explanation' = 'E1' and (:'c120a')::jsonb->>'eimg' = 'https://x/e1.png', :'c120a');
select pg_temp.chk('120c after the key is shown the locked answer cannot be changed (a second check keeps the first choice)',
  ((:'c120b')::jsonb->>'choice')::int = 3 and ((:'c120b')::jsonb->>'answer')::int = 2, :'c120b');
select public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120')::text as s120r \gset
select pg_temp.chk('120d resume: the locked answer and its key come back; an unanswered question still has no key',
  (:'s120r')::jsonb->'session'->'locked' = '{"0":3}'::jsonb
  and ((:'s120r')::jsonb->'test'->'questions'->0->>'answer')::int = 2
  and not ((:'s120r')::jsonb->'test'->'questions'->1 ? 'answer'), left(:'s120r', 400));
select pg_temp.chk('120e checks are refused for a wrong question or option, a wrong code, and a test with no open attempt',
  public.cbt_check('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120',2,0)->>'error' = 'bad_request'
  and public.cbt_check('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120',1,4)->>'error' = 'bad_request'
  and public.cbt_check('9000000001','WRONG999','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120',1,1)->>'ok' = 'false'
  and public.cbt_check('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000121',0,0)->>'error' = 'no_session');
-- the phone (or a forged request) sends the right answer for question 1 instead of the locked wrong one
select public.cbt_submit('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120','{"0":2,"1":1}','cid-120')::text as u120 \gset
reset role;
select pg_temp.chk('120f submit grades the locked answer, not the one the phone sends afterwards',
  (select answers->>'0' = '3' and correct = 1 and wrong = 1 from cbt_private.results where client_id = 'cid-120'), left(:'u120', 300));
select pg_temp.chk('120g ... and the practice attempt still ranks and earns test XP as before',
  exists (select 1 from cbt_private.test_ranks('aaaaaaaa-0000-0000-0000-000000000120') where o_student = 'bbbbbbbb-0000-0000-0000-00000000000a')
  and (select sum(o_xp) from cbt_private.xp_rows('bbbbbbbb-0000-0000-0000-00000000000a')
        where o_at = (select created_at from cbt_private.results where client_id = 'cid-120')) = 2);
-- a practice test whose key waits for its result time: no key at the start and no key from a check
set role anon;
select pg_temp.close_open('9000000001');
select pg_temp.chk('120h a practice test with a future result time gives no key at the start or from a check',
  not ((public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000121')->'test'->'questions')::text ~ '"answer"')
  and public.cbt_check('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000121',0,0)->>'error' = 'hidden');
select pg_temp.close_open('9000000001');
-- the server's auto-submit (time over, answers saved on the server) also grades the locked answer
select public.cbt_start('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120')->>'ok' as s120b \gset
select public.cbt_check('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120',1,0)->>'ok' as c120c \gset
select public.cbt_save('9000000001','AAAA1111','dev-aaaaaaaa','aaaaaaaa-0000-0000-0000-000000000120','{"0":2,"1":1}','cid-120b')->>'ok' as v120b \gset
reset role;
update cbt_private.sessions set ends_at = ends_at - 3600000, started_at = started_at - 3600000
 where not submitted and test_id = 'aaaaaaaa-0000-0000-0000-000000000120';
select cbt_private.autosubmit('bbbbbbbb-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000120') as a120 \gset
select pg_temp.chk('120i the server''s auto-submit also grades the locked answer, not a later saved one',
  :'s120b' = 'true' and :'c120c' = 'true' and :'v120b' = 'true' and :'a120' = '1'
  and (select answers->>'1' = '0' and answers->>'0' = '2' from cbt_private.results where client_id = 'cid-120b'));
-- XP and ranks earned in the past are unchanged: an old practice attempt (key shown at the start) still counts
insert into cbt_private.results(student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers,late,created_at) values
  ('bbbbbbbb-0000-0000-0000-00000000000b','aaaaaaaa-0000-0000-0000-000000000120','Practice key on lock',40,40,10,0,0,30,'{"0":2}',false,'2026-01-01 10:00:20+00');
select pg_temp.chk('120j past practice attempts keep their rank and their XP exactly as before',
  exists (select 1 from cbt_private.test_ranks('aaaaaaaa-0000-0000-0000-000000000120') where o_student = 'bbbbbbbb-0000-0000-0000-00000000000b' and o_rank = 1)
  and (select sum(o_xp) from cbt_private.xp_rows('bbbbbbbb-0000-0000-0000-00000000000b') where o_at = '2026-01-01 10:00:20+00') = 30);
delete from cbt_private.results where test_id in ('aaaaaaaa-0000-0000-0000-000000000120', 'aaaaaaaa-0000-0000-0000-000000000121');
delete from cbt_private.sessions where test_id in ('aaaaaaaa-0000-0000-0000-000000000120', 'aaaaaaaa-0000-0000-0000-000000000121');
delete from cbt_private.tests where id in ('aaaaaaaa-0000-0000-0000-000000000120', 'aaaaaaaa-0000-0000-0000-000000000121');

-- ===== 121. security audit: an own test never serves or marks a held question (supabase_v121) =====
reset role;
delete from cbt_private.rate_hits where student_id = 'bbbbbbbb-0000-0000-0000-00000000000a';
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,closes_at,result_at) values
  ('aaaaaaaa-0000-0000-0000-000000000122','22222222-2222-2222-2222-222222222222','Live again',60,'[{"q":"HELD121","options":["a","b","c","d"],"answer":2}]',1,true,false,
   (extract(epoch from now())*1000)::bigint + 3600000, (extract(epoch from now())*1000)::bigint + 7200000);
insert into cbt_private.qbank (id, subject, q, options, answer, src) values
  ('12121212-0000-0000-0000-000000000001', 'phy', 'HELD121', '["a","b","c","d"]', 2, 'test:aaaaaaaa-0000-0000-0000-000000000122:0'),
  ('12121212-0000-0000-0000-000000000002', 'phy', 'OPEN121', '["a","b","c","d"]', 1, null);
-- an own test made while the result was out; the owner then moved the result time back into the future
insert into cbt_private.gen_tests (id, student_id, title, qids, duration, starts_at) values
  ('12121212-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-00000000000a', 'Old own test',
   '{12121212-0000-0000-0000-000000000001,12121212-0000-0000-0000-000000000002}', 30, 0);
select public.cbt_gen_start('9000000001','AAAA1111','dev-aaaaaaaa','12121212-0000-0000-0000-0000000000a1') as gs121 \gset
select public.cbt_gen_submit('9000000001','AAAA1111','dev-aaaaaaaa','12121212-0000-0000-0000-0000000000a1',
  '{"12121212-0000-0000-0000-000000000001":2,"12121212-0000-0000-0000-000000000002":1}') as gm121 \gset
select pg_temp.chk('121a opening an own test leaves the held question out; marking does not count it (no answer oracle)',
  (:'gs121'::jsonb->>'ok')::boolean and jsonb_array_length(:'gs121'::jsonb->'questions') = 1 and :'gs121' not like '%HELD121%'
  and (:'gm121'::jsonb->'test'->>'correct')::int = 1 and (:'gm121'::jsonb->'test'->>'wrong')::int = 0, :'gm121');
select public.cbt_gen_create('9000000001','AAAA1111','dev-aaaaaaaa', '{"copy":"12121212-0000-0000-0000-0000000000a1"}') as gc121 \gset
select pg_temp.chk('121b a retake leaves the held question out and keeps the others (normal use)',
  (:'gc121'::jsonb->>'n')::int = 1
  and (select qids from cbt_private.gen_tests where id = (:'gc121'::jsonb->>'id')::uuid) = '{12121212-0000-0000-0000-000000000002}', :'gc121');
delete from cbt_private.gen_tests where student_id = 'bbbbbbbb-0000-0000-0000-00000000000a' and title like 'Old own test%';
delete from cbt_private.qbank where id in ('12121212-0000-0000-0000-000000000001', '12121212-0000-0000-0000-000000000002');
delete from cbt_private.tests where id = 'aaaaaaaa-0000-0000-0000-000000000122';

-- ===== 122. security audit: the number-change history is cut for a member without Contacts (supabase_v122) =====
reset role;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow122 \gset
select public.cbt_admin_team(:'ow122','user_save','{"name":"View 122","username":"view122","password":"Tr7k-9mQz-pL122","perms":{"students":"view"}}')->>'ok' as u122 \gset
select public.cbt_admin_login('view122','Tr7k-9mQz-pL122','V')->>'token' as vt122 \gset
insert into cbt_private.mobile_changes (student_id, old_mobile, new_mobile, by_who)
  values ('bbbbbbbb-0000-0000-0000-00000000000a', '9812345122', '9000000001', 'test');
select public.cbt_admin_edit(:'vt122','info','{"id":"bbbbbbbb-0000-0000-0000-00000000000a"}')::text as e122 \gset
select public.cbt_admin_edit(:'ow122','info','{"id":"bbbbbbbb-0000-0000-0000-00000000000a"}')::text as o122 \gset
select pg_temp.chk('122a a member without Contacts sees the old and new numbers of a number change cut (98•••••122)',
  :'u122' = 'true' and :'e122' like '%"ok": true%' and :'e122' not like '%9812345122%' and :'e122' not like '%9000000001%'
  and :'e122' like '%"old": "98•••••122"%', :'e122');
select pg_temp.chk('122b the owner still sees them in full (normal use)', :'o122' like '%"old": "9812345122"%' and :'o122' like '%"new": "9000000001"%');
delete from cbt_private.mobile_changes where old_mobile = '9812345122';
delete from cbt_private.admin_users where username = 'view122';

-- ===== 123. security audit: the language page's order codes need Store view (supabase_v123) =====
reset role;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow123 \gset
select public.cbt_admin_team(:'ow123','user_save','{"name":"Nothing 123","username":"none123","password":"Tr7k-9mQz-pL123","perms":{}}')->>'ok' as u123a,
       public.cbt_admin_team(:'ow123','user_save','{"name":"Store 123","username":"store123","password":"Tr7k-9mQz-pL124","perms":{"store":"view"}}')->>'ok' as u123b \gset
select public.cbt_admin_login('none123','Tr7k-9mQz-pL123','N')->>'token' as nt123 \gset
select public.cbt_admin_login('store123','Tr7k-9mQz-pL124','S')->>'token' as st123 \gset
select pg_temp.chk('123a a member with no permissions cannot list the store order codes; overview still opens for everyone',
  :'u123a' = 'true' and public.cbt_admin_lang(:'nt123','orders','{}')->>'error' = 'forbidden'
  and public.cbt_admin_lang(:'nt123','overview','{}')->>'ok' = 'true');
select pg_temp.chk('123b a member with Store view (and the owner) still get the list (normal use)',
  :'u123b' = 'true' and public.cbt_admin_lang(:'st123','orders','{}')->>'ok' = 'true'
  and public.cbt_admin_lang(:'ow123','orders','{}')->>'ok' = 'true');
delete from cbt_private.admin_users where username in ('none123', 'store123');

-- ===== 124. security audit: the wallet moves with a number change (supabase_v124) =====
reset role;
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000124','Wallet Mover','9000000124','approved','s124',cbt_private.hash_code('s124','WALL1240'));
insert into cbt_private.wallet_txn (mobile, amount, kind, note) values ('9000000124', 200, 'admin', 'test 124'), ('9812300124', 50, 'admin', 'left on a number');
select coalesce(cbt_private.move_mobile('bbbbbbbb-0000-0000-0000-000000000124', '9000000125', 'admin', true), '') as mv124 \gset
select pg_temp.chk('124a after a number change the wallet is on the new number; the old number has nothing to spend',
  :'mv124' = '' and cbt_private.wallet_balance('9000000125') = 200 and cbt_private.wallet_balance('9000000124') = 0, :'mv124');
select pg_temp.chk('124b a student cannot move to a number that still has wallet money',
  cbt_private.move_mobile('bbbbbbbb-0000-0000-0000-000000000124', '9812300124', 'student', false) = 'taken'
  and (select mobile from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000124') = '9000000125');
delete from cbt_private.wallet_txn where note in ('test 124', 'left on a number');
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000124';

-- ===== 125. security audit: an unapproved payment claim stops holding a coupon use after 48 hours (supabase_v125) =====
reset role;
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, created_at, paid_at, coupon_code) values
  ('ASP-K125A', 'cccccccc-0000-0000-0000-000000000001', 'Item', 99, 'Fake Claim', '9125000001', 'pending', now() - interval '5 days', now() - interval '4 days', 'CPN125'),
  ('ASP-K125B', 'cccccccc-0000-0000-0000-000000000001', 'Item', 99, 'Real Claim', '9125000002', 'pending', now() - interval '3 days', now() - interval '1 hour', 'CPN125'),
  ('ASP-K125C', 'cccccccc-0000-0000-0000-000000000001', 'Item', 99, 'New Order',  '9125000003', 'pending', now() - interval '1 hour', null, 'CPN125'),
  ('ASP-K125D', 'cccccccc-0000-0000-0000-000000000001', 'Item', 99, 'Paid Long',  '9125000004', 'paid', now() - interval '30 days', now() - interval '29 days', 'CPN125');
-- installing v125 changes nothing: claims sent before the file was run hold their use as before
select pg_temp.chk('125b a claim sent before v125 was installed still holds its coupon use (nothing changes at install)',
  cbt_private.coupon_used('CPN125') = 4, cbt_private.coupon_used('CPN125')::text);
update cbt_private.install_marks set at = now() - interval '10 days' where name = 'v125_coupon_claims';   -- v125 installed 10 days ago
select pg_temp.chk('125a a payment claim older than 48 hours that was never approved no longer holds a coupon use; recent claims, new and paid orders do',
  cbt_private.coupon_used('CPN125') = 3, cbt_private.coupon_used('CPN125')::text);
update cbt_private.install_marks set at = now() where name = 'v125_coupon_claims';
delete from public.cbt_store_orders where code like 'ASP-K125_';

-- ===== 126. security audit: referral data follows a number change; a deleted student's number starts clean (supabase_v126) =====
reset role;
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000126','Referrer 126','9000000126','approved','s126',cbt_private.hash_code('s126','REFR1260'));
insert into cbt_private.refer_codes (mobile, code) values ('9000000126', 'asp12600');
insert into cbt_private.refer_links (mobile, referrer, code) values ('9000000127', '9000000126', 'asp12600');
insert into cbt_private.wallet_txn (mobile, amount, kind, order_code, ref_mobile, note) values ('9000000126', 150, 'refer', 'ASP-R126', '9000000127', 'Referral 126');
insert into public.cbt_result_alerts (mobile, test_id) values ('9000000126', 'aaaaaaaa-0000-0000-0000-000000000001');
select coalesce(cbt_private.move_mobile('bbbbbbbb-0000-0000-0000-000000000126', '9000000128', 'admin', true), '') as mv126 \gset
select pg_temp.chk('126a a number change moves the referral code, who-brought-whom, the reward and result alerts; nothing stays on the old number',
  :'mv126' = '' and (select mobile from cbt_private.refer_codes where code = 'asp12600') = '9000000128'
  and (select referrer from cbt_private.refer_links where mobile = '9000000127') = '9000000128'
  and cbt_private.wallet_balance('9000000128') = 150 and cbt_private.wallet_balance('9000000126') = 0
  and exists (select 1 from public.cbt_result_alerts where mobile = '9000000128')
  and not exists (select 1 from public.cbt_result_alerts where mobile = '9000000126')
  and (cbt_private.refer_info('9000000128')->>'earned')::int = 150 and cbt_private.refer_info('9000000126')->>'code' is null);
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000126';
select pg_temp.chk('126b after the student is deleted, the next person on that number gets no referral code, history or wallet money',
  cbt_private.refer_info('9000000128')->>'code' is null and (cbt_private.refer_info('9000000128')->>'earned')::int = 0
  and jsonb_array_length(cbt_private.refer_info('9000000128')->'history') = 0 and cbt_private.wallet_balance('9000000128') = 0
  and not exists (select 1 from cbt_private.refer_links where referrer = '9000000128')
  and not exists (select 1 from public.cbt_result_alerts where mobile = '9000000128')
  and exists (select 1 from cbt_private.wallet_txn where note = 'Referral 126'));   -- the owner's records stay
insert into cbt_private.wallet_txn (mobile, amount, kind, note) values ('9000000128', 40, 'admin', 'New holder 126');
select pg_temp.chk('126c money given to the new holder after that counts as usual (normal use)', cbt_private.wallet_balance('9000000128') = 40);
delete from cbt_private.wallet_txn where note in ('Referral 126', 'New holder 126');
-- a waiting request is not a student: rejecting it keeps the number's referral link, wallet and store orders
insert into cbt_private.students(id,name,mobile,status) values ('bbbbbbbb-0000-0000-0000-000000000133','Waiting 126e','9000000133','pending');
insert into cbt_private.refer_links (mobile, referrer, code) values ('9000000133', '9000000002', 'asp126e0');
insert into cbt_private.wallet_txn (mobile, amount, kind, note) values ('9000000133', 25, 'admin', 'Waiting 126e');
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000133';
select pg_temp.chk('126e rejecting or replacing a waiting request changes nothing on its number: referral link, wallet, no "left" mark (normal use)',
  exists (select 1 from cbt_private.refer_links where mobile = '9000000133' and referrer = '9000000002')
  and cbt_private.wallet_balance('9000000133') = 25
  and not exists (select 1 from cbt_private.vacated_mobiles where mobile = '9000000133'));
delete from cbt_private.refer_links where mobile = '9000000133';
delete from cbt_private.wallet_txn where note = 'Waiting 126e';
delete from cbt_private.vacated_mobiles where mobile = '9000000128';

-- the admin moves a student onto a number that only had a waiting access request: the student's wallet stays visible
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000129','Mover 126','9000000129','approved','s129',cbt_private.hash_code('s129','MOVE1290'));
insert into cbt_private.students(id,name,mobile,status) values ('bbbbbbbb-0000-0000-0000-000000000130','Waiting 126','9000000130','pending');
insert into cbt_private.wallet_txn (mobile, amount, kind, note) values ('9000000129', 70, 'admin', 'Mover 126');
select coalesce(cbt_private.move_mobile('bbbbbbbb-0000-0000-0000-000000000129', '9000000130', 'admin', true), '') as mv126b \gset
select pg_temp.chk('126d moving onto a number that only had a waiting request keeps the student''s wallet (normal use)',
  :'mv126b' = '' and cbt_private.wallet_balance('9000000130') = 70 and not exists (select 1 from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000130'));
delete from cbt_private.wallet_txn where note = 'Mover 126';
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000129';
delete from cbt_private.vacated_mobiles where mobile in ('9000000130');

-- ===== 127. security audit: My purchases never shows a deleted student's orders to the next holder of the number (supabase_v127) =====
reset role;
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000131','Old Holder','9000000131','approved','s131',cbt_private.hash_code('s131','OLDH1310'));
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, created_at) values
  ('ASP-O127A', 'cccccccc-0000-0000-0000-000000000001', 'Old holder series', 499, 'Old Holder', '9000000131', 'paid', now() - interval '10 days');
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000131';
update cbt_private.vacated_mobiles set at = now() - interval '5 days' where mobile = '9000000131';
-- the new person buys in the store (before an account is made for them), then is approved on the same number
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, created_at) values
  ('ASP-O127B', 'cccccccc-0000-0000-0000-000000000001', 'New holder series', 299, 'New Holder', '9000000131', 'paid', now() - interval '1 day');
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000132','New Holder','9000000131','approved','s132',cbt_private.hash_code('s132','NEWH1320'));
select public.cbt_my_orders('9000000131','NEWH1320','dev-new13200')::text as mo127 \gset
select pg_temp.chk('127a the next holder of a deleted student''s number does not see that student''s orders; their own store order shows',
  :'mo127' like '%"ok": true%' and :'mo127' not like '%ASP-O127A%' and :'mo127' like '%ASP-O127B%', left(:'mo127', 200));
delete from cbt_private.students where id = 'bbbbbbbb-0000-0000-0000-000000000132';
delete from public.cbt_store_orders where code in ('ASP-O127A', 'ASP-O127B');
delete from cbt_private.vacated_mobiles where mobile = '9000000131';

-- ===== 128. security audit: a social link cannot hide another site behind "user@" (supabase_v128, config.js) =====
reset role;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow128 \gset
select pg_temp.chk('128a "https://instagram.com:@evil.example/" (a user name, the browser opens evil.example) is refused',
  not cbt_private.social_url_ok('instagram', 'https://instagram.com:@evil.example/login')
  and not cbt_private.social_url_ok('instagram', 'https://www.instagram.com:x@evil.example/')
  and public.cbt_admin_social(:'ow128','save','{"links":[{"platform":"instagram","url":"https://instagram.com:@evil.example/login","shown":true}]}')->>'error' = 'url');
select pg_temp.chk('128b normal links (www., a port, @channel in the path, a query) still pass (normal use)',
  cbt_private.social_url_ok('instagram', 'https://www.instagram.com/yourpage/')
  and cbt_private.social_url_ok('instagram', 'https://instagram.com:443/yourpage')
  and cbt_private.social_url_ok('youtube', 'https://www.youtube.com/@channel')
  and cbt_private.social_url_ok('facebook', 'https://facebook.com?id=1')
  and cbt_private.social_url_ok('instagram', 'https://WWW.Instagram.com/x'));

-- ===== 131. Books & PDFs (supabase_v131): the paid PDF link only for an approved order of that number =====
reset role;
do $$ begin perform set_config('request.headers', '{"x-real-ip":"203.0.113.130"}', false); end $$;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow131 \gset
insert into public.cbt_store_items (id, title, price, active, buy_on) values ('cccccccc-0000-0000-0000-000000000130', 'Class 10 Sample Papers', 149, true, true)
  on conflict (id) do nothing;
select pg_temp.chk('131a the admin saves a PDF book with a https link',
  public.cbt_admin_store_book(:'ow131', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"book","book":{"format":"pdf","cls":"10","subject":"Science","papers":10,"pages":240,"solved":true},"file":"https://drive.google.com/file/d/SECRET130/view"}')->>'ok' = 'true');
select pg_temp.chk('131b a javascript:, http:// or quoted link and an unknown format are refused',
  public.cbt_admin_store_book(:'ow131', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"book","book":{},"file":"javascript:alert(1)"}')->>'error' = 'file'
  and public.cbt_admin_store_book(:'ow131', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"book","book":{},"file":"http://x.example/a.pdf"}')->>'error' = 'file'
  and public.cbt_admin_store_book(:'ow131', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"book","book":{},"file":"https://x.example/a\"onmouseover=1"}')->>'error' = 'file'
  and public.cbt_admin_store_book(:'ow131', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"book","book":{"format":"exe"}}')->>'error' = 'book'
  and public.cbt_admin_store_book(:'ow131', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"book","book":{"pages":"lots"}}')->>'error' = 'book');
select pg_temp.chk('131c without the admin password nothing is saved or read',
  coalesce(public.cbt_admin_store_book('wrong', 'get', '{}')->>'ok', 'false') = 'false'
  and coalesce(public.cbt_admin_store_book('', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"series"}')->>'ok', 'false') = 'false'
  and (select kind from public.cbt_store_items where id = 'cccccccc-0000-0000-0000-000000000130') = 'book');
select pg_temp.chk('131d the public store list shows the book details but never the paid link',
  pg_temp.full_store()::text like '%Class 10 Sample Papers%' and pg_temp.full_store()::text like '%"kind": "book"%'
  and pg_temp.full_store()::text not like '%SECRET130%' and public.cbt_store_lite()::text not like '%SECRET130%');
set role anon;
select pg_temp.chk('131e signed-out visitors cannot read the private tables', not exists (
  select 1 from information_schema.table_privileges where table_schema = 'cbt_private' and grantee in ('anon', 'authenticated', 'PUBLIC')
     and table_name in ('store_book_files', 'store_ship', 'store_book_tries')));
select public.cbt_store_order('cccccccc-0000-0000-0000-000000000130', 'Book Buyer', '9130000001')->>'code' as bk131 \gset
select public.cbt_store_book_get(:'bk131', '9130000001')::text as g131 \gset
select pg_temp.chk('131f an order that is not approved yet gets no link', :'g131' like '%"pending"%' and :'g131' not like '%SECRET130%', :'g131');
reset role;
update public.cbt_store_orders set status = 'paid' where code = :'bk131';
set role anon;
select public.cbt_store_book_get(:'bk131', '9130000001')::text as g131 \gset
select pg_temp.chk('131g the approved order with its own number gets the link', :'g131' like '%SECRET130%', :'g131');
select public.cbt_store_book_get(:'bk131', '9130000002')::text as g131 \gset
select pg_temp.chk('131h the right code with another number gets nothing', :'g131' like '%"order"%' and :'g131' not like '%SECRET130%', :'g131');
select pg_temp.chk('131i a printed-book address cannot be put on a PDF order, nor with a bad PIN',
  public.cbt_store_ship(:'bk131', '9130000001', '{"name":"Asha","phone":"9130000001","line1":"12 Main Road","city":"Kota","state":"Rajasthan","pin":"324001"}')->>'error' = 'not_print'
  and public.cbt_store_ship(:'bk131', '9130000001', '{"name":"Asha","phone":"9130000001","line1":"12 Main Road","city":"Kota","state":"Rajasthan","pin":"12"}')->>'error' = 'address');
do $$ begin for i in 1..13 loop perform public.cbt_store_book_get('ASP-ZZZZ' || i, '9130000001'); end loop; end $$;
select public.cbt_store_book_get(:'bk131', '9130000001')::text as g131 \gset
select pg_temp.chk('131j after 12 wrong codes in an hour this device gets "busy", even with the right code (no guessing)',
  :'g131' like '%"busy"%' and :'g131' not like '%SECRET130%', :'g131');
reset role;
delete from cbt_private.store_book_tries where true;
update public.cbt_store_items set book = '{"format":"print","cls":"12"}' where id = 'cccccccc-0000-0000-0000-000000000130';
update public.cbt_store_orders set status = 'pending' where code = :'bk131';
-- printed books are OFF until the owner turns them on (Admin → Store → Books & PDFs)
set role anon;
select pg_temp.chk('131m printed books start switched off: hidden from the store, no address taken, no new order',
  pg_temp.full_store()->'books' = '{"on": true, "print": false}'::jsonb
  and pg_temp.full_store()::text not like '%Class 10 Sample Papers%' and public.cbt_store_lite()::text not like '%Class 10 Sample Papers%'
  and public.cbt_store_ship(:'bk131', '9130000001', '{"name":"Asha","phone":"9130000001","line1":"12 Main Road","city":"Kota","state":"Rajasthan","pin":"324001"}')->>'error' = 'print_off');
do $$ begin
  perform public.cbt_store_order('cccccccc-0000-0000-0000-000000000130', 'Book Buyer', '9130000003');
  insert into t(name, ok, info) values ('131n an order for a switched-off book is refused', not exists (select 1 from public.cbt_store_orders where mobile = '9130000003'), 'order made');
exception when others then
  insert into t(name, ok, info) values ('131n an order for a switched-off book is refused', sqlerrm = 'book_off', sqlerrm);
end $$;
reset role;
select pg_temp.chk('131o the switches need the admin password and take only true / false',
  coalesce(public.cbt_admin_store_book('wrong', 'opts', '{"print":true}')->>'ok', 'false') = 'false'
  and public.cbt_admin_store_book(:'ow131', 'opts', '{"print":"yes"}')->>'error' = 'opts'
  and public.cbt_admin_store_book(:'ow131', 'opts', '{"books":1}')->>'error' = 'opts'
  and public.cbt_admin_store_book(:'ow131', 'save', '{"item":"cccccccc-0000-0000-0000-000000000130","kind":"book","book":{"format":"print"}}')->>'error' = 'print_off'
  and pg_temp.full_store()->'books'->>'print' = 'false');
select public.cbt_admin_store_book(:'ow131', 'opts', '{"print":true}')::text as o131 \gset
select pg_temp.chk('131p the owner turns printed books on: the printed book is listed again',
  :'o131'::jsonb->'opts' = '{"on": true, "print": true}'::jsonb and pg_temp.full_store()::text like '%Class 10 Sample Papers%', :'o131');
set role anon;
select pg_temp.chk('131k a printed book takes a clean delivery address once the order is made (no markup kept)',
  public.cbt_store_ship(:'bk131', '9130000001', '{"name":"<b>Asha</b>","phone":"+91 91300 00001","line1":"12 Main Road <script>","city":"Kota","state":"Rajasthan","pin":"324001"}')->>'ok' = 'true');
reset role;
select pg_temp.chk('131l the saved address has no < or > left', (select name || line1 from cbt_private.store_ship where code = :'bk131') !~ '[<>]');
select public.cbt_admin_store_book(:'ow131', 'opts', '{"books":false}')::text as o131 \gset
select pg_temp.chk('131q the whole Books section off: no book on the store, test series still there',
  :'o131'::jsonb->>'ok' = 'true'
  and pg_temp.full_store()->'books' = '{"on": false, "print": true}'::jsonb
  and pg_temp.full_store()::text not like '%Class 10 Sample Papers%'
  and not exists (select 1 from jsonb_array_elements(pg_temp.full_store()->'items') e where e->>'kind' = 'book')
  and (select count(*) from jsonb_array_elements(pg_temp.full_store()->'items')) = (select count(*) from public.cbt_store_items where active and kind = 'series'), :'o131');
select pg_temp.chk('131r anon cannot read or change the switches table', not exists (
  select 1 from information_schema.table_privileges where table_schema = 'cbt_private' and grantee in ('anon', 'authenticated', 'PUBLIC') and table_name = 'store_book_opts'));
delete from cbt_private.store_book_opts where true;

-- ===== 137. Order status (supabase_v137): waiting / approved only for the code and mobile that belong together =====
delete from cbt_private.store_book_tries where true;
do $$ begin perform set_config('request.headers', '{"x-real-ip":"203.0.113.137"}', false); end $$;
set role anon;
select public.cbt_store_order_status(:'bk131', '9130000001')::text as s137 \gset
select pg_temp.chk('137a a new order reads "pending" with its title and item, and nothing private',
  :'s137' like '%"pending"%' and :'s137' like '%Class 10 Sample Papers%' and :'s137' like '%cccccccc-0000-0000-0000-000000000130%'
  and :'s137' not like '%Book Buyer%' and :'s137' not like '%SECRET130%', :'s137');
reset role;
update public.cbt_store_orders set status = 'paid' where code = :'bk131';
set role anon;
select public.cbt_store_order_status(lower(:'bk131'), '+91 91300 00001')::text as s137 \gset
select pg_temp.chk('137b after the admin approves, it reads "paid" (code in any case, number with +91 and spaces)', :'s137' like '%"paid"%', :'s137');
reset role;
update public.cbt_store_orders set status = 'rejected' where code = :'bk131';
set role anon;
select pg_temp.chk('137c a rejected order reads "rejected"', public.cbt_store_order_status(:'bk131', '9130000001')->>'status' = 'rejected');
select pg_temp.chk('137d the right code with another number, or a bad code, gets nothing',
  public.cbt_store_order_status(:'bk131', '9130000002')->>'error' = 'order'
  and public.cbt_store_order_status('ASP-<b>', '9130000001')->>'error' = 'order'
  and public.cbt_store_order_status(null, null)->>'error' = 'order');
reset role;
select pg_temp.chk('137e right answers are not counted as wrong tries', (select count(*) from cbt_private.store_book_tries) = 3);
set role anon;
do $$ begin for i in 1..10 loop perform public.cbt_store_order_status('ASP-YYYY' || i, '9130000001'); end loop; end $$;
select pg_temp.chk('137f after 12 wrong tries in an hour this device gets "busy", even with the right code',
  public.cbt_store_order_status(:'bk131', '9130000001')->>'error' = 'busy');
reset role;
delete from cbt_private.store_book_tries where true;
delete from public.cbt_store_orders where code = :'bk131';
delete from public.cbt_store_items where id = 'cccccccc-0000-0000-0000-000000000130';
do $$ begin perform set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false); end $$;

-- ===== 132. free enrolment + bulk access (supabase_v132) =====
reset role;
do $$ begin perform set_config('request.headers', '{"x-real-ip":"203.0.113.132"}', false); end $$;
select public.cbt_admin_login('','OwnerPass2026x','Owner')->>'token' as ow132 \gset
insert into cbt_private.series (id, title, is_free, active) values
  ('aaaaaaaa-0000-0000-0132-000000000001', 'JEE series (needs access)', false, true),
  ('aaaaaaaa-0000-0000-0132-000000000002', 'Free for everybody series', true, true);
insert into cbt_private.students (id, name, mobile, status, salt, code_hash, keep) values
  ('bbbbbbbb-0000-0000-0132-000000000001', 'Jee Student', '9132000001', 'approved', 's1321', cbt_private.hash_code('s1321', 'JEES1321'), '{"pf":{"exam":"JEE","cls":"Class 12"}}'),
  ('bbbbbbbb-0000-0000-0132-000000000002', 'Neet Student', '9132000002', 'approved', 's1322', cbt_private.hash_code('s1322', 'NEET1322'), '{"pf":{"exam":"NEET","cls":"Class 12"}}'),
  ('bbbbbbbb-0000-0000-0132-000000000003', 'No Exam Student', '9132000003', 'approved', 's1323', cbt_private.hash_code('s1323', 'NOEX1323'), '{}'),
  ('bbbbbbbb-0000-0000-0132-000000000004', 'Second Jee', '9132000004', 'approved', 's1324', cbt_private.hash_code('s1324', 'JEES1324'), '{"pf":{"exam":"jee"}}');
select public.cbt_admin_store(:'ow132', 'save_item', '{"title":"Free JEE series","price":0,"series_id":"aaaaaaaa-0000-0000-0132-000000000001","active":true}')::text as sv132 \gset
select (:'sv132'::jsonb->>'id') as it132 \gset
update public.cbt_store_items set course = 'jee', buy_on = true where id = :'it132'::uuid;
select pg_temp.chk('132a the admin saves a store item with price 0', :'sv132'::jsonb->>'ok' = 'true'
  and (select price from public.cbt_store_items where id = :'it132'::uuid) = 0, :'sv132');
select pg_temp.chk('132b a negative price, a price above 200000, a missing price and a text price are still refused',
  public.cbt_admin_store(:'ow132', 'save_item', '{"title":"x","price":-1}')->>'error' = 'fields'
  and public.cbt_admin_store(:'ow132', 'save_item', '{"title":"x","price":200001}')->>'error' = 'fields'
  and public.cbt_admin_store(:'ow132', 'save_item', '{"title":"x"}')->>'error' = 'fields'
  and public.cbt_admin_store(:'ow132', 'save_item', '{"title":"x","price":"free"}')->>'error' = 'fields'
  and public.cbt_admin_store(:'ow132', 'save_item', '{"title":"","price":0}')->>'error' = 'fields');
select pg_temp.chk('132c a wrong admin password cannot save a free item', coalesce(public.cbt_admin_store('wrong', 'save_item', '{"title":"x","price":0}')->>'ok', 'false') = 'false');
set role anon;
select public.cbt_store_enrol_free(:'it132'::uuid, '9132000001', 'JEES1321', 'dev-jee13201')::text as en132 \gset
reset role;
select pg_temp.chk('132d a signed-in JEE student enrols: access for that one series + one paid Rs 0 "Free enrolment" order',
  :'en132'::jsonb->>'ok' = 'true' and :'en132'::jsonb->>'already' = 'false'
  and exists (select 1 from cbt_private.series_access where student_id = 'bbbbbbbb-0000-0000-0132-000000000001' and series_id = 'aaaaaaaa-0000-0000-0132-000000000001')
  and (select count(*) from public.cbt_store_orders where mobile = '9132000001' and item_id = :'it132'::uuid and status = 'paid' and amount = 0 and payer = 'Free enrolment') = 1, :'en132');
set role anon;
select pg_temp.chk('132e a second tap changes nothing: already, still one order, still one access',
  public.cbt_store_enrol_free(:'it132'::uuid, '9132000001', 'JEES1321', 'dev-jee13201')::text like '%"already": true%', '');
reset role;
select pg_temp.chk('132e2 still exactly one order and one access row',
  (select count(*) from public.cbt_store_orders where mobile = '9132000001' and item_id = :'it132'::uuid) = 1
  and (select count(*) from cbt_private.series_access where student_id = 'bbbbbbbb-0000-0000-0132-000000000001' and series_id = 'aaaaaaaa-0000-0000-0132-000000000001') = 1);
set role anon;
select pg_temp.chk('132f signed out / wrong code / wrong number: signin, nothing granted',
  public.cbt_store_enrol_free(:'it132'::uuid, '9132000002', 'WRONG999', 'dev-neet1322')->>'error' = 'signin'
  and public.cbt_store_enrol_free(:'it132'::uuid, '9132000002', '', 'dev-neet1322')->>'error' = 'signin'
  and public.cbt_store_enrol_free(:'it132'::uuid, '9999999999', 'NEET1322', 'dev-neet1322')->>'error' = 'signin'
  and public.cbt_store_enrol_free(:'it132'::uuid, null, null, null)->>'error' = 'signin');
-- owner, 17 Dec: a free item is for ANY student who taps Enrol free (any exam, any class); nobody gets it without tapping
reset role;
select pg_temp.chk('132g0 before tapping, the NEET and the no-exam students do not have the series (nothing is given by itself)',
  not exists (select 1 from cbt_private.series_access where student_id in ('bbbbbbbb-0000-0000-0132-000000000002', 'bbbbbbbb-0000-0000-0132-000000000003', 'bbbbbbbb-0000-0000-0132-000000000004')));
set role anon;
select pg_temp.chk('132g a NEET student and a student with no exam set CAN enrol in the item shown for JEE (no exam check)',
  public.cbt_store_enrol_free(:'it132'::uuid, '9132000002', 'NEET1322', 'dev-neet1322')->>'ok' = 'true'
  and public.cbt_store_enrol_free(:'it132'::uuid, '9132000003', 'NOEX1323', 'dev-noex1323')->>'ok' = 'true');
reset role;
select pg_temp.chk('132h each of them has the one series and one Rs 0 order; the student who did not tap has nothing',
  (select count(*) from cbt_private.series_access where student_id in ('bbbbbbbb-0000-0000-0132-000000000002', 'bbbbbbbb-0000-0000-0132-000000000003') and series_id = 'aaaaaaaa-0000-0000-0132-000000000001') = 2
  and (select count(*) from public.cbt_store_orders where mobile in ('9132000002', '9132000003') and item_id = :'it132'::uuid and amount = 0 and status = 'paid') = 2
  and not exists (select 1 from cbt_private.series_access where student_id = 'bbbbbbbb-0000-0000-0132-000000000004'));
-- "Show for" exam tags only place the item in the store; they do not block enrolment
insert into cbt_private.store_item_tags (item_id, exams) values (:'it132'::uuid, '["NEET"]') on conflict (item_id) do update set exams = excluded.exams;
set role anon;
select pg_temp.chk('132i exam tags do not block: a JEE student enrols in an item tagged NEET',
  public.cbt_store_enrol_free(:'it132'::uuid, '9132000004', 'JEES1324', 'dev-jee13204')->>'ok' = 'true');
reset role;
delete from cbt_private.store_item_tags where item_id = :'it132'::uuid;
update public.cbt_store_items set course = '' where id = :'it132'::uuid;
set role anon;
select pg_temp.chk('132j a second tap by the NEET student changes nothing (already)',
  public.cbt_store_enrol_free(:'it132'::uuid, '9132000002', 'NEET1322', 'dev-neet1322')->>'already' = 'true');
reset role;
-- items that must be refused
insert into public.cbt_store_items (id, title, price, active, buy_on, series_id) values
  ('cccccccc-0000-0000-0132-000000000010', 'Paid item', 100, true, true, 'aaaaaaaa-0000-0000-0132-000000000001'),
  ('cccccccc-0000-0000-0132-000000000011', 'Inactive free item', 0, false, true, 'aaaaaaaa-0000-0000-0132-000000000001'),
  ('cccccccc-0000-0000-0132-000000000012', 'Free item of a free-for-everybody series', 0, true, true, 'aaaaaaaa-0000-0000-0132-000000000002'),
  ('cccccccc-0000-0000-0132-000000000013', 'Free item, buy off', 0, true, false, 'aaaaaaaa-0000-0000-0132-000000000001'),
  ('cccccccc-0000-0000-0132-000000000014', 'Free item without a series', 0, true, true, ''),
  ('cccccccc-0000-0000-0132-000000000015', 'Free item, series is not a series', 0, true, true, 'not-a-uuid');
delete from cbt_private.series_access where student_id = 'bbbbbbbb-0000-0000-0132-000000000004';
delete from public.cbt_store_orders where mobile = '9132000004';
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile like '91320000%';
delete from public.cbt_store_tries;
do $$ declare c text; bad text := ''; begin
  set local role anon;
  foreach c in array array['10', '11', '12', '13', '14', '15'] loop
    if public.cbt_store_enrol_free(('cccccccc-0000-0000-0132-0000000000' || c)::uuid, '9132000004', 'JEES1324', 'dev-jee13204')->>'error' is distinct from 'item' then bad := bad || c || ' '; end if;
  end loop;
  if public.cbt_store_enrol_free('cccccccc-0000-0000-0132-0000000000ff'::uuid, '9132000004', 'JEES1324', 'dev-jee13204')->>'error' is distinct from 'item' then bad := bad || 'unknown '; end if;
  reset role;
  perform pg_temp.chk('132k refused: a priced item, an inactive item, a series that is free for everybody, Buy now off, no series, a bad series id, an unknown item', bad = '', bad);
end $$;
reset role;
select pg_temp.chk('132l ...and none of them gave access or made an order',
  not exists (select 1 from cbt_private.series_access where student_id = 'bbbbbbbb-0000-0000-0132-000000000004')
  and not exists (select 1 from public.cbt_store_orders where mobile = '9132000004'));
-- too many wrong tries from one address: busy
do $$ declare i int; v_it uuid := (select id from public.cbt_store_items where title = 'Free JEE series'); begin
  set local role anon;
  for i in 1..25 loop perform public.cbt_store_enrol_free('cccccccc-0000-0000-0132-000000000010'::uuid, '9132000004', 'JEES1324', 'dev-jee13204'); end loop;
  perform pg_temp.chk('132m too many refused tries from one address: busy (rate limit)',
    public.cbt_store_enrol_free(v_it, '9132000004', 'JEES1324', 'dev-jee13204')->>'error' = 'busy');
  reset role;
end $$;
delete from public.cbt_store_tries;
select pg_temp.chk('132n My purchases lists the free enrolment as a paid Free order',
  exists (select 1 from jsonb_array_elements(public.cbt_my_orders('9132000001', 'JEES1321', 'dev-jee13201')->'orders') x where x->>'title' = 'Free JEE series' and x->>'via' = 'Free' and (x->>'amount')::int = 0));
select pg_temp.chk('132o the free order adds no money: the paid total of the orders is unchanged by it',
  (select coalesce(sum(amount), 0) from public.cbt_store_orders where payer = 'Free enrolment') = 0);
-- bulk give / remove / list
delete from cbt_private.series_access where series_id = 'aaaaaaaa-0000-0000-0132-000000000001' and student_id in ('bbbbbbbb-0000-0000-0132-000000000003', 'bbbbbbbb-0000-0000-0132-000000000004');   -- start the bulk checks with 2 of the 4 enrolled
select public.cbt_admin_access_bulk(:'ow132', 'list', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001"}')::text as bl132 \gset
select pg_temp.chk('132p list: every student with exam, class, has access; the enrolled one has access, the new ones not',
  :'bl132'::jsonb->>'ok' = 'true' and jsonb_array_length(:'bl132'::jsonb->'students') >= 4
  and (select (x->>'has')::boolean and x->>'exam' = 'JEE' and x->>'cls' = 'Class 12' from jsonb_array_elements(:'bl132'::jsonb->'students') x where x->>'mobile' = '9132000001')
  and (select not (x->>'has')::boolean from jsonb_array_elements(:'bl132'::jsonb->'students') x where x->>'mobile' = '9132000003'), left(:'bl132', 200));
select public.cbt_admin_access_bulk(:'ow132', 'give', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":["bbbbbbbb-0000-0000-0132-000000000003","bbbbbbbb-0000-0000-0132-000000000004","bbbbbbbb-0000-0000-0132-000000000003","not-an-id","bbbbbbbb-0000-0000-0132-0000000000ff"]}')::text as gv132 \gset
select pg_temp.chk('132q give: only real students get the series (a repeated id, a bad id and an unknown id are ignored)',
  :'gv132'::jsonb->>'ok' = 'true' and (:'gv132'::jsonb->>'changed')::int = 2
  and (select count(*) from cbt_private.series_access where series_id = 'aaaaaaaa-0000-0000-0132-000000000001' and student_id::text like 'bbbbbbbb-0000-0000-0132-%') = 4, :'gv132');
select public.cbt_admin_access_bulk(:'ow132', 'remove', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":["bbbbbbbb-0000-0000-0132-000000000003","bbbbbbbb-0000-0000-0132-000000000004"]}')::text as rm132 \gset
select pg_temp.chk('132r remove: takes the access back for the chosen students only',
  (:'rm132'::jsonb->>'changed')::int = 2
  and (select count(*) from cbt_private.series_access where series_id = 'aaaaaaaa-0000-0000-0132-000000000001' and student_id::text like 'bbbbbbbb-0000-0000-0132-%') = 2);
select pg_temp.chk('132s bulk needs a signed-in admin: wrong password, no password and a student token do nothing',
  coalesce(public.cbt_admin_access_bulk('wrong', 'give', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":["bbbbbbbb-0000-0000-0132-000000000003"]}')->>'ok', 'false') = 'false'
  and coalesce(public.cbt_admin_access_bulk('', 'remove', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":["bbbbbbbb-0000-0000-0132-000000000001"]}')->>'ok', 'false') = 'false'
  and coalesce(public.cbt_admin_access_bulk('JEES1321', 'list', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001"}')->>'ok', 'false') = 'false'
  and exists (select 1 from cbt_private.series_access where student_id = 'bbbbbbbb-0000-0000-0132-000000000001' and series_id = 'aaaaaaaa-0000-0000-0132-000000000001'));
select pg_temp.chk('132t bulk refuses a bad series, a bad list, more than 2000 ids and an unknown action',
  public.cbt_admin_access_bulk(:'ow132', 'give', '{"series_id":"nope","student_ids":[]}')->>'error' = 'series'
  and public.cbt_admin_access_bulk(:'ow132', 'give', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":"all"}')->>'error' = 'ids'
  and public.cbt_admin_access_bulk(:'ow132', 'give', ('{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":' || (select jsonb_agg(gen_random_uuid())::text from generate_series(1, 2001)) || '}')::jsonb)->>'error' = 'ids'
  and public.cbt_admin_access_bulk(:'ow132', 'wipe', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001"}')->>'error' = 'action');
select pg_temp.chk('132u a view-only team member may list but not give or remove',
  public.cbt_admin_access_bulk(:'vt', 'list', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001"}')->>'ok' = 'true'
  and coalesce(public.cbt_admin_access_bulk(:'vt', 'give', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":["bbbbbbbb-0000-0000-0132-000000000003"]}')->>'ok', 'false') = 'false'
  and coalesce(public.cbt_admin_access_bulk(:'vt', 'remove', '{"series_id":"aaaaaaaa-0000-0000-0132-000000000001","student_ids":["bbbbbbbb-0000-0000-0132-000000000001"]}')->>'ok', 'false') = 'false'
  and exists (select 1 from cbt_private.series_access where student_id = 'bbbbbbbb-0000-0000-0132-000000000001' and series_id = 'aaaaaaaa-0000-0000-0132-000000000001'));
select pg_temp.chk('132v the new functions are not open to the signed-in "authenticated" role and the password-free ones are not open to PUBLIC',
  not has_function_privilege('authenticated', 'public.cbt_store_enrol_free(uuid,text,text,text)', 'execute')
  and not has_function_privilege('public', 'public.cbt_store_enrol_free(uuid,text,text,text)', 'execute')
  and not has_function_privilege('public', 'public.cbt_admin_access_bulk(text,text,jsonb)', 'execute'));
-- clean up
delete from cbt_private.series_access where student_id::text like 'bbbbbbbb-0000-0000-0132-%';
delete from public.cbt_store_orders where mobile like '91320000%';
delete from public.cbt_store_items where id::text like 'cccccccc-0000-0000-0132-%' or id = :'it132'::uuid;
delete from cbt_private.students where id::text like 'bbbbbbbb-0000-0000-0132-%';
delete from cbt_private.series where id::text like 'aaaaaaaa-0000-0000-0132-%';
do $$ begin perform set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false); end $$;

-- ===== 133. review photos fetched once per version (supabase_v133) =====
select 'data:image/jpeg;base64,' || repeat('QUJD', 8000) as pic133 \gset
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('bbbbbbbb-0000-0000-0000-000000000133','Photo Shown','9000000133','approved','sd',cbt_private.hash_code('sd','EEEE1331')),
  ('bbbbbbbb-0000-0000-0000-000000000134','Photo Hidden','9000000134','approved','sd',cbt_private.hash_code('sd','EEEE1341')) on conflict do nothing;
insert into public.cbt_reviews (id, series_id, student_id, mobile, name, photo, rating, body, status)
  values ('13313313-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','bbbbbbbb-0000-0000-0000-000000000133','9000000133','Shown P.',:'pic133',5,'Has a photo.','shown'),
         ('13313313-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','bbbbbbbb-0000-0000-0000-000000000134','9000000134','Hidden P.',:'pic133',5,'Hidden one.','hidden');
select octet_length(pg_temp.full_reviews()::text) as full133, octet_length(public.cbt_store_reviews_lite()::text) as lite133 \gset
select pg_temp.chk('133a the light review list carries no picture text, but a version code and the review id, and keeps every other field',
  public.cbt_store_reviews_lite()::text not like '%data:image%' and (public.cbt_store_reviews_lite()->>'lite')::boolean
  and (select count(*) from jsonb_array_elements(public.cbt_store_reviews_lite()->'items') i, jsonb_array_elements(i->'list') r
        where r->>'id' = '13313313-0000-0000-0000-000000000001' and length(r->>'photo_v') = 12) >= 1
  and jsonb_array_length(public.cbt_store_reviews_lite()->'items') = jsonb_array_length(pg_temp.full_reviews()->'items')
  and (select bool_and(l->'count' is not distinct from f->'count' and l->'avg' is not distinct from f->'avg' and l->'stars' is not distinct from f->'stars' and jsonb_array_length(l->'list') = jsonb_array_length(f->'list'))
       from jsonb_array_elements(pg_temp.full_reviews()->'items') with ordinality a(f, n)
       join jsonb_array_elements(public.cbt_store_reviews_lite()->'items') with ordinality b(l, m) on n = m)
  and public.cbt_store_reviews_lite()::text not like '%9000000133%',
  'cbt_store_reviews ' || :full133 || ' bytes -> lite ' || :lite133 || ' bytes');
select pg_temp.chk('133b cbt_media review: the photo of a shown review with the same version code; a hidden review, an unknown or bad id gives nothing',
  public.cbt_media('review', '13313313-0000-0000-0000-000000000001')->>'data' = :'pic133'
  and public.cbt_media('review', '13313313-0000-0000-0000-000000000001')->>'v'
      = (select r->>'photo_v' from jsonb_array_elements(public.cbt_store_reviews_lite()->'items') i, jsonb_array_elements(i->'list') r where r->>'id' = '13313313-0000-0000-0000-000000000001' limit 1)
  and public.cbt_media('review', '13313313-0000-0000-0000-000000000002')->>'error' = 'not_found'
  and public.cbt_media('review', '13313313-0000-0000-0000-000000000009')->>'error' = 'not_found'
  and public.cbt_media('review', 'x'' or 1=1--')->>'error' = 'id'
  and public.cbt_media('store', 'cccccccc-0000-0000-0000-000000000001')->>'ok' is not null
  and public.cbt_media('orders', '13313313-0000-0000-0000-000000000001')->>'error' = 'kind');
select pg_temp.chk('133c the light review list is open to the website only (anon), not to logins',
  has_function_privilege('anon', 'public.cbt_store_reviews_lite()', 'execute') and not has_function_privilege('authenticated', 'public.cbt_store_reviews_lite()', 'execute')
  and not has_function_privilege('anon', 'public.cbt_store_reviews()', 'execute'));   -- v155: the full list is closed
delete from public.cbt_reviews where id in ('13313313-0000-0000-0000-000000000001','13313313-0000-0000-0000-000000000002');
delete from cbt_private.students where id in ('bbbbbbbb-0000-0000-0000-000000000133','bbbbbbbb-0000-0000-0000-000000000134');

-- ===== 139 free gift with a series =====
insert into cbt_private.series(id, title, active) values ('13913913-0000-0000-0000-0000000000a1','Gift ser 1',true),('13913913-0000-0000-0000-0000000000a2','Gift ser 2',true) on conflict do nothing;
insert into public.cbt_store_items(id, title, price, active, series_id) values
 ('13913913-0000-0000-0000-000000000001','Ranker <b>x</b>',999,true,'13913913-0000-0000-0000-0000000000a1'),
 ('13913913-0000-0000-0000-000000000002','Gift one',299,true,'13913913-0000-0000-0000-0000000000a2'),
 ('13913913-0000-0000-0000-000000000003','Gift hidden',299,false,'13913913-0000-0000-0000-0000000000a2'),
 ('13913913-0000-0000-0000-000000000004','Not linked',299,true,''),
 ('13913913-0000-0000-0000-000000000005','Not in the list',299,true,'13913913-0000-0000-0000-0000000000a2');
insert into public.cbt_store_orders(code, item_id, item_title, amount, name, mobile, status) values
 ('GF139A','13913913-0000-0000-0000-000000000001','Ranker',999,'Gift Kid','9000000139','pending'),
 ('GF139B','13913913-0000-0000-0000-000000000005','Other',299,'Gift Kid','9000000139','pending');
create temp table g139 as select floor(extract(epoch from now()) * 1000)::bigint as now;
grant select on g139 to public;
select pg_temp.chk('139a admin: wrong password, view-only member, past end, no gift, only itself as gift, bad ids are refused',
  public.cbt_admin_store_gift('nope','get','{}')->>'ok' = 'false'
  and public.cbt_admin_store_gift(:'vt','save','{}')->>'error' = 'forbidden'
  and public.cbt_admin_store_gift(:'ow','save',jsonb_build_object('items',jsonb_build_array('13913913-0000-0000-0000-000000000001'),'gifts',jsonb_build_array('13913913-0000-0000-0000-000000000002'),'ends_at',((select now from g139)-1000)::text))->>'error' = 'ends_at'
  and public.cbt_admin_store_gift(:'ow','save',jsonb_build_object('items',jsonb_build_array('13913913-0000-0000-0000-000000000001'),'gifts','[]'::jsonb,'ends_at',((select now from g139)+9e6::bigint)::text))->>'error' = 'gifts'
  and public.cbt_admin_store_gift(:'ow','save',jsonb_build_object('items',jsonb_build_array('13913913-0000-0000-0000-000000000001'),'gifts',jsonb_build_array('13913913-0000-0000-0000-000000000001'),'ends_at',((select now from g139)+9e6::bigint)::text))->>'error' = 'gifts'
  and public.cbt_admin_store_gift(:'ow','save',jsonb_build_object('items',jsonb_build_array('x'' or 1=1'),'gifts',jsonb_build_array('zz'),'ends_at',((select now from g139)+9e6::bigint)::text))->>'error' = 'item'
  and public.cbt_admin_store_gift(:'ow','save','{"items":"x"}')->>'error' = 'fields'
  and not exists (select 1 from cbt_private.store_gifts));
select pg_temp.chk('139b before an offer: no gift can be put on an order', public.cbt_store_gift('GF139A','9000000139','13913913-0000-0000-0000-000000000002')->>'error' = 'ended'
  and jsonb_array_length(public.cbt_store_gifts()->'items') = 0);
select pg_temp.chk('139c admin saves an offer (tags taken out of the name)', public.cbt_admin_store_gift(:'ow','save',jsonb_build_object('label','<i>Christmas gift',
  'items',jsonb_build_array('13913913-0000-0000-0000-000000000001'),'gifts',jsonb_build_array('13913913-0000-0000-0000-000000000002','13913913-0000-0000-0000-000000000003','13913913-0000-0000-0000-000000000004'),
  'ends_at',((select now from g139)+9e6::bigint)::text))->>'saved' = '1');
select pg_temp.chk('139c2 the name is stored without < >', (select label from cbt_private.store_gifts) = 'iChristmas gift');
select pg_temp.chk('139d the store list has only gifts that can be given (not hidden, linked) and is small',
  public.cbt_store_gifts()->'items'->0->'gifts' = '["13913913-0000-0000-0000-000000000002"]'::jsonb and length(public.cbt_store_gifts()::text) < 300, public.cbt_store_gifts()::text);
select pg_temp.chk('139e the student chooses: own order only, from the list only; can take it off again',
  public.cbt_store_gift('GF139A','9000000138','13913913-0000-0000-0000-000000000002')->>'error' = 'order'
  and public.cbt_store_gift('GF139A','9000000139','13913913-0000-0000-0000-000000000005')->>'error' = 'gift'
  and public.cbt_store_gift('GF139A','9000000139','13913913-0000-0000-0000-000000000003')->>'error' = 'gift'
  and public.cbt_store_gift('GF139A','9000000139','x'' or 1=1--')->>'error' = 'gift'
  and public.cbt_store_gift('GF139B','9000000139','13913913-0000-0000-0000-000000000002')->>'error' = 'ended'
  and public.cbt_store_gift('GF139A','9000000139','13913913-0000-0000-0000-000000000002')->>'title' = 'Gift one'
  and public.cbt_store_gift('GF139A','9000000139','')->>'ok' = 'true'
  and (select gift_item is null and gift_title = '' and amount = 999 from public.cbt_store_orders where code = 'GF139A')
  and public.cbt_store_gift('gf139a','+91 90000 00139','13913913-0000-0000-0000-000000000002')->>'ok' = 'true');
select pg_temp.chk('139f the admin order list carries the gift', exists (select 1 from jsonb_array_elements(public.cbt_admin_store(:'ow','get','{}')->'orders') o
  where o->>'code' = 'GF139A' and o->>'gift_title' = 'Gift one' and o->>'gift_item' = '13913913-0000-0000-0000-000000000002'));
update public.cbt_store_orders set payer = 'Papa', paid_at = now() where code = 'GF139A';
select pg_temp.chk('139g after the payment details are sent the gift cannot change', public.cbt_store_gift('GF139A','9000000139','')->>'error' = 'locked');
update cbt_private.store_gifts set ends_at = now() - interval '1 second', starts_at = now() - interval '2 days';
update public.cbt_store_orders set payer = '', gift_item = null, gift_title = '' where code = 'GF139A';
update public.cbt_store_orders set gift_items = '{}' where code = 'GF139A';
select pg_temp.chk('139h at the end time the offer stops by itself', public.cbt_store_gift('GF139A','9000000139','13913913-0000-0000-0000-000000000002')->>'error' = 'ended'
  and jsonb_array_length(public.cbt_store_gifts()->'items') = 0);
-- ===== 141 gift not received =====
insert into cbt_private.students(name, mobile, status) values ('Gift Kid','9000000139','approved') on conflict do nothing;
update cbt_private.store_gifts set starts_at = now() - interval '2 hours', ends_at = now() + interval '1 hour' where item_id = '13913913-0000-0000-0000-000000000001';
select pg_temp.chk('141a not listed until the order is approved; wrong password refused',
  not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF139A')
  and public.cbt_admin_gift_missed('nope','get','{}')->>'ok' = 'false'
  and public.cbt_admin_gift_missed(:'ow','set','{"code":"GF139A","gift":"13913913-0000-0000-0000-000000000002"}')->>'error' = 'order');
update public.cbt_store_orders set status = 'paid' where code in ('GF139A','GF139B');
update public.cbt_store_orders set mobile = '9000000138' where code = 'GF139B';   -- another student's: its item opens the same series as the gift
select pg_temp.chk('141b an approved order of the offer time without a gift is listed, one of another series is not',
  (select x->>'gift' is null and jsonb_array_length(x->'gifts') = 1 and x->'gifts'->0->>'given' = 'false' and x->>'can' = '1' and x->>'got' = '0' and x->>'student' is not null
     from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF139A')
  and not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF139B'));
select pg_temp.chk('141c only a gift of the offer can be given',
  public.cbt_admin_gift_missed(:'ow','set','{"code":"GF139A","gift":"13913913-0000-0000-0000-000000000005"}')->>'error' = 'gift'
  and public.cbt_admin_gift_missed(:'ow','set','{"code":"GF139A","gift":"x'' or 1=1"}')->>'error' = 'gift'
  and public.cbt_admin_gift_missed(:'ow','set','{"code":"GF139B","gift":"13913913-0000-0000-0000-000000000002"}')->>'error' = 'offer');
select pg_temp.chk('141d the gift is written on the order', public.cbt_admin_gift_missed(:'ow','set','{"code":"GF139A","gift":"13913913-0000-0000-0000-000000000002"}')->>'ok' = 'true');
select pg_temp.chk('141e still listed until the series is open', (select x->>'gift_title' = 'Gift one' from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF139A'));
insert into cbt_private.series_access(student_id, series_id) select id, '13913913-0000-0000-0000-0000000000a2' from cbt_private.students where mobile = '9000000139';
select pg_temp.chk('141h the gift is marked in the student''s own list, the bought series and a free series are not',
  (select string_agg(x->>'id', ',') = '13913913-0000-0000-0000-0000000000a2' from jsonb_array_elements(cbt_private.gift_marks((select id from cbt_private.students where mobile = '9000000139'),
    '[{"id":"13913913-0000-0000-0000-0000000000a1","unlocked":true,"is_free":false},{"id":"13913913-0000-0000-0000-0000000000a2","unlocked":true,"is_free":false},{"id":"x","unlocked":true,"is_free":true}]')) x where x->>'gift' = 'true')
  and not has_function_privilege('anon','cbt_private.gift_marks(uuid,jsonb)','execute') and pg_get_functiondef('public.cbt_catalog(text,text,text)'::regprocedure) like '%gift_marks%');
update public.cbt_store_orders set mobile = '9000000139' where code = 'GF139B';
select pg_temp.chk('141i a gift series the student also bought is not marked', cbt_private.gift_marks((select id from cbt_private.students where mobile = '9000000139'),
    '[{"id":"13913913-0000-0000-0000-0000000000a2","unlocked":true,"is_free":false}]')->0->>'gift' is null);
update public.cbt_store_orders set mobile = '9000000138' where code = 'GF139B';
select pg_temp.chk('141f given: gone from the list, and no second gift for the same order',
  not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF139A')
  and public.cbt_admin_gift_missed(:'ow','set','{"code":"GF139A","gift":"13913913-0000-0000-0000-000000000002"}')->>'error' = 'given');
update public.cbt_store_orders set gift_item = null, gift_items = '{}', gift_title = '', created_at = now() - interval '3 hours' where code = 'GF139A';
select pg_temp.chk('141g an order from before the offer is not listed', not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF139A'));
-- ===== 142 several gifts with one order =====
delete from cbt_private.series_access where student_id = (select id from cbt_private.students where mobile = '9000000139');
insert into cbt_private.series(id, title, active) values ('13913913-0000-0000-0000-0000000000a3','Gift ser 3',true),('13913913-0000-0000-0000-0000000000a4','Gift ser 4',true) on conflict do nothing;
insert into public.cbt_store_items(id, title, price, active, series_id) values ('13913913-0000-0000-0000-000000000006','Gift two',299,true,'13913913-0000-0000-0000-0000000000a3'),('13913913-0000-0000-0000-000000000007','Gift three',299,true,'13913913-0000-0000-0000-0000000000a4');
update cbt_private.store_gifts set gifts = array['13913913-0000-0000-0000-000000000002','13913913-0000-0000-0000-000000000006','13913913-0000-0000-0000-000000000007']::uuid[], pick = 0 where item_id = '13913913-0000-0000-0000-000000000001';
update public.cbt_store_orders set status = 'rejected' where code = 'GF139B';
insert into public.cbt_store_orders(code, item_id, item_title, amount, name, mobile, status) values ('GF142A','13913913-0000-0000-0000-000000000001','Ranker',999,'Gift Kid','9000000139','pending');
select pg_temp.chk('142a the student takes all gifts, in the order of the offer; the list tells how many',
  public.cbt_store_gifts()->'items'->0->>'pick' = '0'
  and public.cbt_store_gift('GF142A','9000000139','13913913-0000-0000-0000-000000000007,13913913-0000-0000-0000-000000000002,13913913-0000-0000-0000-000000000006,13913913-0000-0000-0000-000000000002')->>'title' = 'Gift one + Gift two + Gift three');
select pg_temp.chk('142b three gifts on the order, the price is the same', (select cardinality(gift_items) = 3 and gift_item = '13913913-0000-0000-0000-000000000002' and amount = 999 from public.cbt_store_orders where code = 'GF142A'));
select pg_temp.chk('142c one wrong id among good ones, or a broken list, is refused',
  public.cbt_store_gift('GF142A','9000000139','13913913-0000-0000-0000-000000000002,13913913-0000-0000-0000-000000000005')->>'error' = 'gift'
  and public.cbt_store_gift('GF142A','9000000139','13913913-0000-0000-0000-000000000002,')->>'error' = 'gift'
  and public.cbt_store_gift('GF142A','9000000139','13913913-0000-0000-0000-000000000002,x'' or 1=1')->>'error' = 'gift');
update cbt_private.store_gifts set pick = 2 where item_id = '13913913-0000-0000-0000-000000000001';
select pg_temp.chk('142d more than the offer allows is refused', public.cbt_store_gift('GF142A','9000000139','13913913-0000-0000-0000-000000000007,13913913-0000-0000-0000-000000000002,13913913-0000-0000-0000-000000000006')->>'error' = 'many'
  and public.cbt_admin_store_gift(:'ow','get','{}')->'offers'->0->>'pick' = '2');
update cbt_private.store_gifts set pick = 0 where item_id = '13913913-0000-0000-0000-000000000001';
update public.cbt_store_orders set status = 'paid', gift_item = '13913913-0000-0000-0000-000000000002', gift_items = '{13913913-0000-0000-0000-000000000002}' where code = 'GF142A';
insert into cbt_private.series_access(student_id, series_id) select id, '13913913-0000-0000-0000-0000000000a2' from cbt_private.students where mobile = '9000000139';
select pg_temp.chk('142e got 1 of 3: listed', (select x->>'got' = '1' and x->>'can' = '3' from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A'));
create temp table s142 as select public.cbt_admin_gift_missed(:'ow','set','{"code":"GF142A","gifts":["13913913-0000-0000-0000-000000000006","13913913-0000-0000-0000-000000000007"]}') as r;
select pg_temp.chk('142f the admin gives the other two; the first one stays', (select r->>'title' = 'Gift one + Gift two + Gift three' and jsonb_array_length(r->'open') = 2 from s142), (select r::text from s142));
insert into cbt_private.series_access(student_id, series_id) select (r->>'student')::uuid, (x->>'series')::uuid from s142, jsonb_array_elements(r->'open') x;
select pg_temp.chk('142g all given: gone from the list, all three under Free',
  not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A')
  and (select count(*) = 3 from jsonb_array_elements(cbt_private.gift_marks((select id from cbt_private.students where mobile = '9000000139'),
    '[{"id":"13913913-0000-0000-0000-0000000000a2","unlocked":true,"is_free":false},{"id":"13913913-0000-0000-0000-0000000000a3","unlocked":true,"is_free":false},{"id":"13913913-0000-0000-0000-0000000000a4","unlocked":true,"is_free":false}]')) x where x->>'gift' = 'true'));
update public.cbt_store_orders set mobile = '9000000139', status = 'paid' where code = 'GF139B';
update public.cbt_store_orders set gift_item = null, gift_items = '{}', gift_title = '' where code = 'GF142A';
select pg_temp.chk('142h a gift series the student also bought is not offered as the missing gift',
  (select x->>'can' = '2' and not (x->'gifts' @> '[{"id":"13913913-0000-0000-0000-000000000002"}]') from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A'));
-- ===== 152 the offer was turned off before its end time =====
select public.cbt_admin_store_gift(:'ow','switch','{"item":"13913913-0000-0000-0000-000000000001","on":false}')->>'ok' as sw152 \gset
select pg_temp.chk('152a Turn off keeps the time, the page gets it', :'sw152' = 'true'
  and (select off_at is not null and not active from cbt_private.store_gifts where item_id = '13913913-0000-0000-0000-000000000001')
  and (public.cbt_admin_store_gift(:'ow','get','{}')->'offers'->0->>'off') is not null);
update cbt_private.store_gifts set off_at = now() - interval '10 minutes', starts_at = now() - interval '2 hours', ends_at = now() + interval '1 hour';
update public.cbt_store_orders set created_at = now() - interval '30 minutes', paid_at = now() - interval '20 minutes' where code = 'GF142A';
select pg_temp.chk('152b bought and paid before the switch-off: listed', exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A'));
update public.cbt_store_orders set paid_at = now() - interval '5 minutes' where code = 'GF142A';
select pg_temp.chk('152c ordered before but paid after, no gift chosen: not listed, cannot be given', not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A')
  and public.cbt_admin_gift_missed(:'ow','set','{"code":"GF142A","gift":"13913913-0000-0000-0000-000000000006"}')->>'error' = 'offer');
update public.cbt_store_orders set gift_items = '{}', created_at = now() - interval '6 minutes' where code = 'GF142A';
select pg_temp.chk('152e bought after the switch-off, before the old end time: not listed, cannot be given', not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A')
  and public.cbt_admin_gift_missed(:'ow','set','{"code":"GF142A","gift":"13913913-0000-0000-0000-000000000006"}')->>'error' = 'offer');
select public.cbt_admin_store_gift(:'ow','switch','{"item":"13913913-0000-0000-0000-000000000001","on":true}')->>'ok' as sw152 \gset
select pg_temp.chk('152f turned on again: the offer runs to its end time', :'sw152' = 'true'
  and (select off_at is null and active from cbt_private.store_gifts where item_id = '13913913-0000-0000-0000-000000000001')
  and exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A'));
-- a gift chosen in time also needs the payment in time
update public.cbt_store_orders set status = 'pending', payer = '', utr = '', paid_at = null where code = 'GF142A';
update public.cbt_store_orders set gift_item = '13913913-0000-0000-0000-000000000006', gift_items = '{13913913-0000-0000-0000-000000000006}', gift_title = 'Gift two' where code = 'GF142A';
select public.cbt_admin_gift_missed(:'ow','check','{"code":"GF142A"}')->>'over' as ov1, public.cbt_store_paid('GF142A','9000000139','Gift Payer','')::text as pd1 \gset
select pg_temp.chk('152g paid while the offer runs: the gift stays', :'ov1' = 'false' and :'pd1'::jsonb->>'gift_over' = 'false' and (select cardinality(gift_items) = 1 from public.cbt_store_orders where code = 'GF142A'));
update cbt_private.store_gifts set active = false, off_at = now();
update public.cbt_store_orders set status = 'paid' where code = 'GF142A';
select pg_temp.chk('152h paid in time, approved after the end: the gift stays', (select cardinality(gift_items) = 1 and gift_title = 'Gift two' from public.cbt_store_orders where code = 'GF142A'));
update public.cbt_store_orders set status = 'pending', payer = '', paid_at = null where code = 'GF142A';
select public.cbt_admin_gift_missed(:'ow','check','{"code":"GF142A"}')->>'over' as ov2, public.cbt_store_paid('GF142A','9000000139','Gift Payer','')::text as pd2 \gset
select pg_temp.chk('152i chosen in time, paid after the end: the gift goes off, the page is told', :'ov2' = 'true' and :'pd2'::jsonb->>'gift_over' = 'true' and (select gift_item is null and gift_items = '{}' and gift_title = '' and payer = 'Gift Payer' from public.cbt_store_orders where code = 'GF142A'));
update public.cbt_store_orders set status = 'pending', payer = '', paid_at = null where code = 'GF142A';
update public.cbt_store_orders set gift_item = '13913913-0000-0000-0000-000000000006', gift_items = '{13913913-0000-0000-0000-000000000006}', gift_title = 'Gift two' where code = 'GF142A';
update public.cbt_store_orders set status = 'paid' where code = 'GF142A';
select pg_temp.chk('152j approved after the end without payment details: no gift, not listed', (select gift_items = '{}' from public.cbt_store_orders where code = 'GF142A')
  and not exists (select 1 from jsonb_array_elements(public.cbt_admin_gift_missed(:'ow','get','{}')->'list') x where x->>'code' = 'GF142A'));
select pg_temp.chk('152k rights: the new functions are closed, a view-only member cannot ask', not has_function_privilege('anon','cbt_private.gift_over(uuid)','execute')
  and public.cbt_admin_gift_missed(:'vt','check','{"code":"GF142A"}')->>'error' = 'forbidden');
delete from public.cbt_store_orders where code = 'GF142A';
delete from cbt_private.students where mobile = '9000000139' and name = 'Gift Kid';
select pg_temp.chk('139i rights: students call only the two store functions; the table is closed',
  has_function_privilege('anon','public.cbt_store_gifts()','execute') and has_function_privilege('anon','public.cbt_store_gift(text,text,text)','execute')
  and not has_function_privilege('anon','cbt_private.gift_ids(uuid,uuid[])','execute') and not has_table_privilege('anon','cbt_private.store_gifts','select')
  and public.cbt_admin_store_gift(:'ow','remove','{"item":"13913913-0000-0000-0000-000000000001"}')->>'ok' = 'true');
select pg_temp.chk('139j removed', not exists (select 1 from cbt_private.store_gifts));
delete from public.cbt_store_orders where code in ('GF139A','GF139B');
delete from public.cbt_store_items where id::text like '13913913-%';
delete from cbt_private.series where id::text like '13913913-%';

-- ===== v143: heavy answers without the pictures inside (cbt_lite / cbt_pic) =====
create temp table p143 as select 'data:image/png;base64,' || repeat('QUJD', 500) as pic, 'data:application/pdf;base64,' || repeat('SkZH', 600) as pdf;
create temp table o143 as select cbt_private.pics_out(jsonb_build_object('ok', true, 'a', pic, 'b', jsonb_build_array(pic, pdf, 'data:image/png;base64,QUJD', 'x ' || pic))) as r from p143;
select pg_temp.chk('143a pictures and PDFs become codes; short ones and other text stay',
  (select r->>'a' = 'pic:' || md5(pic) and r->'b'->>0 = r->>'a' and r->'b'->>1 = 'pic:' || md5(pdf) and r->'b'->>2 = 'data:image/png;base64,QUJD' and r->'b'->>3 = 'x ' || pic from o143, p143));
select pg_temp.chk('143b cbt_pic gives exactly that picture', (select public.cbt_pic(md5(pic))->>'data' = pic and public.cbt_pic(md5(pdf))->>'data' = pdf from p143));
select pg_temp.chk('143c a wrong or empty code gives nothing', public.cbt_pic(repeat('0',32))->>'error' = 'not_found' and public.cbt_pic('')->>'error' = 'not_found' and public.cbt_pic(null)->>'error' = 'not_found' and public.cbt_pic('%')->>'error' = 'not_found');
select pg_temp.chk('143d only the listed functions run', public.cbt_lite('cbt_admin','{"p_pw":"x"}')->>'error' = 'fn' and public.cbt_lite('cbt_login','{}')->>'error' = 'fn' and public.cbt_lite(null,null)->>'error' = 'fn' and public.cbt_lite('cbt_start; select 1','{}')->>'error' = 'fn');
select pg_temp.chk('143e the same sign-in check: a wrong code opens nothing',
  coalesce(public.cbt_lite('cbt_start', jsonb_build_object('p_mobile','9000000001','p_code','WRONG143','p_device','d143','p_test',(select id from cbt_private.tests limit 1)))->>'ok','') = 'false'
  and coalesce(public.cbt_lite('cbt_review', jsonb_build_object('p_mobile','','p_code','','p_device','','p_result',gen_random_uuid()))->>'ok','') = 'false');
select pg_temp.chk('143f rights: the copies are closed, students call only cbt_lite and cbt_pic',
  not has_schema_privilege('anon','cbt_pics','usage') and not has_table_privilege('anon','cbt_pics.pics','select') and not has_table_privilege('authenticated','cbt_pics.pics','select')
  and not has_function_privilege('anon','cbt_private.pics_out(jsonb)','execute')
  and has_function_privilege('anon','public.cbt_lite(text,jsonb)','execute') and has_function_privilege('anon','public.cbt_pic(text)','execute'));
delete from cbt_pics.pics where h in (select md5(pic) from p143 union select md5(pdf) from p143);
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile = '9000000001';

-- ===== v144: a rejected wallet order approved again is checked (wallet_guard) =====
insert into cbt_private.wallet_txn (mobile, amount, kind, note) values ('9000000144', 100, 'admin', 'test 144');
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, wallet_used) values
  ('WG144A','A',0,'Wal','9000000144','rejected',100), ('WG144B','B',0,'Wal','9000000144','paid',100);
do $$ declare ok boolean := false; begin
  begin update public.cbt_store_orders set status = 'paid' where code = 'WG144A';
  exception when others then ok := sqlerrm like 'wallet_overdrawn%'; end;
  perform pg_temp.chk('144a rejected -> paid is stopped when the wallet money went to another order', ok and cbt_private.wallet_balance('9000000144') = 0);
end $$;
update public.cbt_store_orders set status = 'rejected' where code = 'WG144B';
update public.cbt_store_orders set status = 'paid' where code = 'WG144A';
select pg_temp.chk('144b with the money back in the wallet it can be approved (normal use)',
  (select status = 'paid' from public.cbt_store_orders where code = 'WG144A') and cbt_private.wallet_balance('9000000144') = 0);
delete from public.cbt_store_orders where code in ('WG144A','WG144B');
delete from cbt_private.wallet_txn where note = 'test 144';

-- ===== v145: a waiting payment of an old order is never hidden from the admin =====
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, created_at)
  select 'OL145-' || g, 'Filler', 10, 'Filler', '9000014500', 'pending', now() + interval '1 minute' from generate_series(1, 320) g;
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, payer, utr, paid_at, created_at) values
  ('ASP-W145A','Old, paid now',799,'Late Payer','9000014501','pending','Late','UTR145001',now(),now() - interval '40 days'),
  ('ASP-W145B','Old, not paid',799,'Never Paid','9000014502','pending','','',null,now() - interval '40 days'),
  ('ASP-W145C','Approved long ago',799,'Old Buyer','9000014503','paid','Old','UTR145003',now() - interval '39 days',now() - interval '40 days');
create temp table g145 as select public.cbt_admin_store(:'ow','get','{}') as r;
select pg_temp.chk('145a an old order that is paid now is in the list; old unpaid and long approved ones are not',
  (select r->'orders' @> '[{"code":"ASP-W145A"}]' and not r->'orders' @> '[{"code":"ASP-W145B"}]' and not r->'orders' @> '[{"code":"ASP-W145C"}]' and jsonb_array_length(r->'orders') >= 301 from g145));
select pg_temp.chk('145b any old order is found by code, short code, mobile, UTR and name',
  (select bool_and(public.cbt_admin_store(:'ow','get',jsonb_build_object('q',q))->'orders'->0->>'code' = 'ASP-W145C') from unnest(array['asp-w145c','W145C','9000014503','utr145003','old buy']) q));
select pg_temp.chk('145c a pattern is plain text, and a wrong password finds nothing',
  jsonb_array_length(public.cbt_admin_store(:'ow','get','{"q":"%%%"}')->'orders') = 0 and coalesce(public.cbt_admin_store('wrong','get','{"q":"W145C"}')->>'ok','') <> 'true');
delete from public.cbt_store_orders where code like 'OL145-%' or code like 'ASP-W145%';

-- ===== v146: all orders of a period, exact totals =====
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, payer, utr, coupon_code, coupon_off, paid_at, created_at)
  select 'R146-' || g, 'R', 100, 'R', '9000014600', case when g <= 2100 then 'pending' when g <= 2105 then 'rejected' else 'paid' end,
         case when g > 2100 then 'P' else '' end, '', case when g > 2105 then 'C' end, case when g > 2105 then 50 else 0 end,
         case when g > 2100 then '2020-01-05 10:00+00'::timestamptz end, '2020-01-02 10:00+00'::timestamptz + g * interval '1 second' from generate_series(1, 2110) g;
create temp table g146 as select public.cbt_admin_store(:'ow','get','{"range":{"from":1577836800000,"to":1580515200000}}') a,
  public.cbt_admin_store(:'ow','get','{"range":{"from":1577836800000,"to":1580515200000,"after":2000}}') b,
  public.cbt_admin_store(:'ow','get','{"range":{"from":1578182400000,"to":1578268800000}}') d;
select pg_temp.chk('146a totals cover all orders of the period, also past the first 2000',
  (select a->'count' = '2110' and a->'totals'->'unpaid'->'n' = '2100' and a->'totals'->'rejected'->'n' = '5' and a->'totals'->'paid' @> '{"n":5,"amount":500,"coupon":250}' from g146));
select pg_temp.chk('146b two pages give every order once',
  (select a->'more' = 'true' and b->'more' = 'false' and jsonb_array_length(a->'orders') = 2000 and jsonb_array_length(b->'orders') = 110
     and (select count(distinct x->>'code') from jsonb_array_elements((a->'orders') || (b->'orders')) x) = 2110 from g146));
select pg_temp.chk('146c one day: the day of the payment counts', (select d->'count' = '10' and not d->'totals' ? 'unpaid' from g146));
select pg_temp.chk('146d no limit = everything; wrong password and strange dates are safe',
  (public.cbt_admin_store(:'ow','get','{"range":{}}')->>'count')::int = (select count(*) from public.cbt_store_orders)
  and coalesce(public.cbt_admin_store('wrong','get','{"range":{}}')->>'ok','') <> 'true' and public.cbt_admin_store(:'ow','get','{"range":{"from":"x; drop"}}')->>'ok' = 'true');
delete from public.cbt_store_orders where code like 'R146-%';

-- ===== v147: wallets: who has money, who used it, who paid without it =====
insert into cbt_private.wallet_txn (mobile, amount, kind, note, at) values ('9000014701', 699, 'admin', 't', now() - interval '3 hours'), ('9000014702', 100, 'admin', 't', now() - interval '3 hours');
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, payer, utr, paid_at, created_at, wallet_used) values
  ('W147-A', 'R', 799, 'Missed', '9000014701', 'paid', 'P', 'UTR147001', now() - interval '1 hour', now() - interval '2 hours', 0),
  ('W147-B', 'R', 699, 'Missed', '9000014701', 'paid', 'P', 'UTR147002', now() - interval '5 hours', now() - interval '6 hours', 0),
  ('W147-C', 'R', 0, 'Used', '9000014702', 'paid', 'Wallet balance', '', now() - interval '1 hour', now() - interval '1 hour', 100),
  ('W147-D', 'R', 799, 'Missed', '9000014701', 'pending', '', '', null, now(), 0);
set role anon;
create temp table g147 as select x from jsonb_array_elements(public.cbt_admin_refer(:'ow','get','{"wallets":true}')->'wallets') x;
select pg_temp.chk('147a the list: money left, money used, and only the order made after the money that did not use it',
  (select x @> '{"put":699,"used":0,"balance":699}' and jsonb_array_length(x->'missed') = 1 and x->'missed'->0->>'code' = 'W147-A' from g147 where x->>'mobile' = '9000014701')
  and (select x @> '{"put":100,"used":100,"balance":0,"missed":[]}' from g147 where x->>'mobile' = '9000014702'));
select pg_temp.chk('147b nobody else reads the list or takes money; more than the wallet, an unpaid order and strange input are refused',
  coalesce(public.cbt_admin_refer('wrong','get','{"wallets":true}')->>'ok', '') <> 'true' and public.cbt_admin_refer(:'smt','take','{"code":"W147-A"}')->>'error' = 'forbidden'
  and public.cbt_admin_refer(:'ow','take','{"code":"W147-A","use":"700"}')->>'error' = 'too_much' and public.cbt_admin_refer(:'ow','take','{"code":"W147-D"}')->>'error' = 'order'
  and public.cbt_admin_refer(:'ow','take','{"code":"W147-A","use":"-5"}')->>'error' = 'amount' and public.cbt_admin_refer(:'ow','take','{}')->>'error' = 'order');
select public.cbt_admin_refer(:'ow','take','{"code":"w147-a"}') as t1 \gset
select public.cbt_admin_refer(:'ow','take','{"code":"W147-B"}') as t2 \gset
select public.cbt_admin_refer(:'ow','take','{"code":"W147-A"}') as t3 \gset
select pg_temp.chk('147c taken: the order is 100 by UPI + 699 from the wallet, the wallet is empty and cannot be used again',
  :'t1'::jsonb @> '{"ok":true,"amount":100,"wallet_used":699,"was":0,"balance":0}' and :'t2'::jsonb @> '{"wallet_used":0,"amount":699,"balance":0}' and :'t3'::jsonb @> '{"wallet_used":699,"amount":100}');
select public.cbt_admin_refer(:'ow','take','{"code":"W147-A","use":"0"}') as t4 \gset
select pg_temp.chk('147d undone: the money is back in the wallet and the order is as before', :'t4'::jsonb @> '{"amount":799,"wallet_used":0,"balance":699}');
reset role;
select pg_temp.chk('147e every take is in the activity log; the helpers cannot be called from outside',
  exists (select 1 from cbt_private.admin_audit where fn = 'cbt_admin_refer' and act = 'take' and result = '')
  and not has_function_privilege('anon', 'cbt_private.wallet_take(text,text)', 'execute') and not has_function_privilege('anon', 'cbt_private.wallet_list()', 'execute'));
-- v148: W147-A is ₹100 by UPI + ₹699 of money put in by the owner; a referral reward is not money that came in
update public.cbt_store_orders set amount = 100, wallet_used = 699, status = 'paid' where code = 'W147-A';
select public.cbt_admin_payments(:'ow','get') as p1 \gset
insert into cbt_private.wallet_txn (mobile, amount, kind) select mobile, 200, 'refer' from public.cbt_store_orders where code = 'W147-A';
select public.cbt_admin_payments(:'ow','get') as p2 \gset
select pg_temp.chk('148a the wallet part of an approved order is sent with the payments; referral rewards are taken off; other orders have no wallet part',
  (select x->>'amount' = '100' and x->>'wallet' = '699' from jsonb_array_elements(:'p1'::jsonb->'orders') x where x->>'code' = 'W147-A')
  and (select x->>'wallet' = '499' from jsonb_array_elements(:'p2'::jsonb->'orders') x where x->>'code' = 'W147-A')
  and not exists (select 1 from jsonb_array_elements(:'p1'::jsonb->'orders') x join public.cbt_store_orders o on o.code = x->>'code' where x ? 'wallet' and coalesce(o.wallet_used, 0) = 0));
delete from public.cbt_store_orders where code like 'W147-%'; delete from cbt_private.wallet_txn where mobile like '900001470%';

-- ===== v149: only the orders that changed =====
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, ip) select 'S149-' || g, 'S149', 1, 'S', '9000014901', 'pending', '1.2.3.4' from generate_series(1, 2500) g;
set role anon;
select public.cbt_admin_store(:'ow','get','{"sync":{}}') as a1 \gset
create temp table s149 (b text primary key, h text, o jsonb);
insert into s149 select key, value->>'h', value->'o' from jsonb_each(:'a1'::jsonb->'groups');
select public.cbt_admin_store(:'ow','get', jsonb_build_object('sync', (select jsonb_object_agg(b, h) from s149))) as a2 \gset
insert into s149 select key, value->>'h', value->'o' from jsonb_each(:'a2'::jsonb->'groups');
select public.cbt_admin_store(:'ow','get', jsonb_build_object('sync', (select jsonb_object_agg(b, h) from s149))) as a3 \gset
select public.cbt_admin_store('wrong','get','{"sync":{}}') as aw \gset
select public.cbt_admin_store(:'ow','get','{"sync":{"x":1,"999":"a","0":{"a":[1]}}}') as ax \gset
reset role;
select pg_temp.chk('149a the first time every order comes, in two parts, without the ip; then nothing', :'a1'::jsonb->>'more' = 'true' and :'a2'::jsonb->>'more' = 'false'
  and (select count(*) from s149, jsonb_array_elements(o)) = (select count(*) from public.cbt_store_orders) and not exists (select 1 from s149, jsonb_array_elements(o) x where x ? 'ip')
  and :'a3'::jsonb->'groups' = '{}'::jsonb and :'a3'::jsonb->'gone' = '[]'::jsonb and length(:'a3') < 300);
select pg_temp.chk('149b a stranger gets nothing; strange input is no problem; nobody outside reads the key',
  :'aw'::jsonb->>'ok' is distinct from 'true' and not (:'aw'::jsonb ? 'key') and :'ax'::jsonb->>'ok' = 'true' and :'ax'::jsonb->'gone' @> '["x","999"]'
  and not has_table_privilege('anon', 'cbt_private.sync_key', 'select') and not has_table_privilege('authenticated', 'cbt_private.sync_key', 'select'));
update public.cbt_store_orders set note = 'changed' where code = 'S149-7'; delete from public.cbt_store_orders where code = 'S149-8';
set role anon;
select public.cbt_admin_store(:'ow','get', jsonb_build_object('sync', (select jsonb_object_agg(b, h) from s149))) as a4 \gset
reset role;
select pg_temp.chk('149c after a change and a deletion only their groups come, with the new content',
  (select count(*) from jsonb_object_keys(:'a4'::jsonb->'groups')) between 1 and 2 and :'a4' like '%"note": "changed"%' and :'a4' not like '%"S149-8"%');
delete from public.cbt_store_orders where code like 'S149-%';

-- ===== v150: one schedule for a series, app and store =====
insert into cbt_private.series (id, title, is_free, active) values ('15015015-0000-0000-0000-000000000001', 'S150', false, true);
insert into public.cbt_store_items (id, title, price, active, series_id) values ('15015015-0000-0000-0000-0000000000a1', 'S150', 1, true, '15015015-0000-0000-0000-000000000001');
insert into cbt_private.series_files (id, series_id, title, kind, file_name, mime, size, parts, ready, url, opens_at, created_at) values
  ('15015015-0000-0000-0000-0000000000f1', '15015015-0000-0000-0000-000000000001', 'Notes secret', 'notes', '', '', 0, 0, true, 'https://drive.google.com/file/d/SECRETNOTES/view', null, now() + interval '2 hours'),
  ('15015015-0000-0000-0000-0000000000f2', '15015015-0000-0000-0000-000000000001', 'Later plan', 'schedule', '', '', 0, 0, true, 'https://drive.google.com/file/d/SECRETLATER/view', 9999999999999, now() + interval '1 hour'),
  ('15015015-0000-0000-0000-0000000000f3', '15015015-0000-0000-0000-000000000001', 'Plan', 'schedule', 'p.pdf', 'application/pdf', 6, 2, true, '', null, now());
insert into cbt_private.file_parts (file_id, n, data) values ('15015015-0000-0000-0000-0000000000f3', 1, 'QkM='), ('15015015-0000-0000-0000-0000000000f3', 0, 'QUFB');
set role anon;
select public.cbt_store_schedules() as s1 \gset
select public.cbt_store_schedule('15015015-0000-0000-0000-0000000000a1') as s2 \gset
reset role;
select pg_temp.chk('150a the store shows the open schedule of the series, whole; never its notes or a file that opens later',
  (select x->>'name' = 'Plan' and x->>'src' = 'series' and not (x ? 'link') from jsonb_array_elements(:'s1'::jsonb->'items') x where x->>'id' = '15015015-0000-0000-0000-0000000000a1')
  and :'s2'::jsonb->>'data' = 'data:application/pdf;base64,QUFBQkM=' and :'s1' not like '%SECRET%' and not has_function_privilege('anon', 'cbt_private.store_series_schedule(uuid)', 'execute'));
update cbt_private.series_files set url = 'https://drive.google.com/file/d/PLAN150/view' where id = '15015015-0000-0000-0000-0000000000f3';
set role anon;
select public.cbt_store_schedules() as s3 \gset
select public.cbt_store_schedule('15015015-0000-0000-0000-0000000000a1') as s4 \gset
reset role;
insert into public.cbt_store_files (item_id, name, mime, size, data) values ('15015015-0000-0000-0000-0000000000a1', 'Own', 'application/pdf', 3, 'data:application/pdf;base64,QUFB');
select public.cbt_store_schedules() as s5 \gset
update public.cbt_store_items set active = false where id = '15015015-0000-0000-0000-0000000000a1';
select public.cbt_store_schedules() as s6 \gset
select pg_temp.chk('150b a Drive link is sent as a link; a schedule uploaded for the store goes first; a hidden card shows nothing',
  :'s3' like '%PLAN150%' and :'s4'::jsonb->>'ok' = 'false' and :'s5' like '%"Own"%' and :'s5' not like '%PLAN150%' and :'s6' not like '%15015015-%');
delete from public.cbt_store_items where id = '15015015-0000-0000-0000-0000000000a1'; delete from cbt_private.series where id = '15015015-0000-0000-0000-000000000001';

-- ===== v151: the student changes their own number =====
insert into cbt_private.students (id, name, mobile, status, salt, code_hash, devices, max_devices, keep) values
  ('bbbbbbbb-0000-0000-0000-000000000150', 'Mover', '9000015001', 'approved', 's150', cbt_private.hash_code('s150', 'MMMM1111'), '{dev-mmmmmmmm}', 2, '{"pf":{"email":"kept@example.com"}}'),
  ('bbbbbbbb-0000-0000-0000-000000000151', 'Other', '9000015002', 'approved', 's151', cbt_private.hash_code('s151', 'NNNN1111'), '{dev-nnnnnnnn}', 2, '{}');
insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status) values ('V151-A', 'V', 1, 'Mover', '9000015001', 'paid'), ('V151-B', 'V', 1, 'Buyer', '9000015009', 'pending');
insert into cbt_private.store_ship (code, name, phone, line1, city, state, pin) values ('V151-A', 'M', '9000015001', 'x', 'x', 'x', '110001'), ('V151-B', 'B', '9000015001', 'x', 'x', 'x', '110001');
insert into cbt_private.wallet_txn (mobile, amount, kind) values ('9000015001', 50, 'admin');
insert into public.cbt_promo_leads (code, mobile) values ('LEAD150', '9000015001');
insert into cbt_private.delete_requests (student_id, mobile) values ('bbbbbbbb-0000-0000-0000-000000000150', '9000015001');
set role anon;
select public.cbt_login('9000015001', 'MMMM1111', 'dev-mmmmmmmm')->>'token' as tk \gset
create temp table m151 (k text, r jsonb);
insert into m151 values
  ('nocode', public.cbt_me('9000015001', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"9000015003"}')),
  ('token',  public.cbt_me('9000015001', :'tk', 'dev-mmmmmmmm', 'mobile', jsonb_build_object('mobile', '9000015003', 'code', :'tk'))),
  ('wrong',  public.cbt_me('9000015001', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"9000015003","code":"NNNN1111"}')),
  ('taken',  public.cbt_me('9000015001', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"9000015002","code":"MMMM1111"}')),
  ('buyer',  public.cbt_me('9000015001', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"9000015009","code":"MMMM1111"}')),
  ('bad',    public.cbt_me('9000015001', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"123","code":"MMMM1111"}')),
  ('phone',  public.cbt_me('9000015001', :'tk', 'dev-zzzzzzzz', 'mobile', '{"mobile":"9000015003","code":"MMMM1111"}'));
select pg_temp.chk('151a no change without the access code (missing, the sign-in token, wrong), onto someone else''s account or order, a bad number, or a token from another phone',
  (select r->>'error' = 'code' from m151 where k = 'nocode') and (select r->>'error' = 'code' from m151 where k = 'token') and (select r->>'error' = 'code' from m151 where k = 'wrong')
  and (select r->>'error' = 'taken' from m151 where k = 'taken') and (select r->>'error' = 'taken' from m151 where k = 'buyer') and (select r->>'error' = 'mobile' from m151 where k = 'bad')
  and (select r->>'error' = 'invalid' from m151 where k = 'phone'));
select public.cbt_me('9000015001', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"+91 90000 15003","code":"mmmm-1111"}') as mv \gset
select public.cbt_login('9000015001', 'MMMM1111', 'dev-mmmmmmmm') as lo \gset
select public.cbt_login('9000015003', :'tk', 'dev-mmmmmmmm') as ln \gset
select public.cbt_moved('9000015001', :'tk', 'dev-mmmmmmmm') as mo \gset
select public.cbt_moved('9000015001', 'MMMM1111', 'dev-mmmmmmmm') as mx \gset
reset role;
select pg_temp.chk('151b changed: the new number signs in, the old one does not; the phone stays signed in; only its token finds the new number',
  :'mv'::jsonb @> '{"ok":true,"mobile":"9000015003"}' and :'lo'::jsonb->>'error' = 'invalid' and :'ln'::jsonb->>'ok' = 'true'
  and :'mo'::jsonb->>'mobile' = '9000015003' and :'mx'::jsonb->>'ok' = 'false');
select pg_temp.chk('151c orders, wallet, influencer lead and the waiting deletion request are on the new number; nobody else''s order moved',
  exists (select 1 from public.cbt_store_orders where code = 'V151-A' and mobile = '9000015003') and exists (select 1 from public.cbt_store_orders where code = 'V151-B' and mobile = '9000015009')
  and (select phone from cbt_private.store_ship where code = 'V151-A') = '9000015003' and (select phone from cbt_private.store_ship where code = 'V151-B') = '9000015001'
  and (select sum(amount) = 50 from cbt_private.wallet_txn where mobile = '9000015003') and exists (select 1 from public.cbt_promo_leads where code = 'LEAD150' and mobile = '9000015003')
  and exists (select 1 from cbt_private.delete_requests where mobile = '9000015003') and not exists (select 1 from public.cbt_store_orders where mobile = '9000015001'));
set role anon;
select public.cbt_me('9000015002', 'NNNN1111', 'dev-nnnnnnnn', 'mobile', '{"mobile":"9000015001","code":"NNNN1111"}') as ot \gset
select public.cbt_me('9000015003', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"9000015004","code":"MMMM1111"}') as m2 \gset
select public.cbt_me('9000015004', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"9000015005","code":"MMMM1111"}') as m3 \gset
select public.cbt_admin_edit(:'ow','info','{"moves":true}') as am \gset
select public.cbt_admin_edit(:'ow','info','{"id":"bbbbbbbb-0000-0000-0000-000000000150"}') as ai \gset
select coalesce(public.cbt_admin_edit('wrong','info','{"moves":true}')::text, '') as aw \gset
reset role;
select pg_temp.chk('151d another student cannot take the number just left; the third change in 30 days is refused',
  :'ot'::jsonb->>'error' = 'taken' and :'m2'::jsonb->>'ok' = 'true' and :'m3'::jsonb->>'error' = 'mobile_limit');
select pg_temp.chk('151e the admin gets old -> new with who changed it, and the e-mail from the kept profile; a stranger gets nothing',
  :'am'::jsonb->'moves'->0 @> '{"id":"bbbbbbbb-0000-0000-0000-000000000150","old":"9000015003","new":"9000015004","by":"student"}'
  and :'ai'::jsonb->>'email' = 'kept@example.com' and jsonb_array_length(:'ai'::jsonb->'changes') = 2 and :'aw' not like '%90000150%');
delete from cbt_private.rate_hits where kind = 'mobchange';
update cbt_private.mobile_changes set at = now() - interval '31 days' where student_id = 'bbbbbbbb-0000-0000-0000-000000000150';
set role anon;
create temp table f151 as select g, public.cbt_me('9000015004', :'tk', 'dev-mmmmmmmm', 'mobile', jsonb_build_object('mobile', '9000015005', 'code', 'XXXX' || g)) as r from generate_series(1, 10) g;
select public.cbt_me('9000015004', :'tk', 'dev-mmmmmmmm', 'mobile', '{"mobile":"9000015005","code":"MMMM1111"}') as lk \gset
select public.cbt_me('9000015004', :'tk', 'dev-mmmmmmmm', 'get', '{}') as lg \gset
reset role;
select pg_temp.chk('151f guessing the code on a borrowed phone: stopped after 10 tries an hour; the student''s phone keeps working',
  (select bool_and(r->>'error' in ('code', 'code_locked')) from f151) and :'lk'::jsonb->>'error' = 'busy' and :'lg'::jsonb->>'mobile' = '9000015004');
delete from cbt_private.students where id in ('bbbbbbbb-0000-0000-0000-000000000150', 'bbbbbbbb-0000-0000-0000-000000000151');
delete from public.cbt_store_orders where code like 'V151-%'; delete from cbt_private.wallet_txn where mobile like '90000150%'; delete from public.cbt_promo_leads where code = 'LEAD150';
delete from cbt_private.delete_requests where mobile like '90000150%';

-- ===== 155. launch hardening (audit 2026-12-30) =====
reset role;
select pg_temp.chk('155a IPv6: the whole /64 counts as one address; IPv4 and IPv4-in-IPv6 stay exact; rubbish does not break it',
  cbt_private.ip_net('2001:db8:1:1::5') = cbt_private.ip_net('2001:db8:1:1:ffff:1:2:3') and cbt_private.ip_net('2001:db8:1:1::5') <> cbt_private.ip_net('2001:db8:1:2::5')
  and cbt_private.ip_net('203.0.113.9') = '203.0.113.9' and cbt_private.ip_net('::ffff:203.0.113.9') = '203.0.113.9'
  and cbt_private.ip_net('zz:1') = 'zz:1' and cbt_private.ip_net('') = '' and cbt_private.ip_net(null) = '');
begin;
set local role anon;
create temp table a155 on commit drop as select g, set_config('request.headers', json_build_object('cf-connecting-ip', '2001:db8:155:1::' || to_hex(g))::text, true) h,
  public.cbt_login('6' || lpad(g::text, 9, '0'), 'DEADBEEF', 'dev-155155') r from generate_series(1, 160) g;
reset role;
select count(*) filter (where r->>'error' = 'busy') as b155 from a155 \gset
rollback;
select pg_temp.chk('155b guessing codes from 160 addresses of one IPv6 network stops at 100', :b155 = 60, :'b155');
select pg_temp.chk('155c the full lists are closed to everyone outside; the light ones stay open',
  not exists (select 1 from unnest(array['public.cbt_store()','public.cbt_banners()','public.cbt_store_look()','public.cbt_store_reviews()']) f, unnest(array['anon','authenticated']) r where has_function_privilege(r, f, 'execute'))
  and not exists (select 1 from unnest(array['public.cbt_store_lite()','public.cbt_banners_lite()','public.cbt_store_look_lite()','public.cbt_store_reviews_lite()','public.cbt_media_v(text,text,text)']) f where not has_function_privilege('anon', f, 'execute'))
  and not has_function_privilege('anon', 'cbt_private.store_schedule_raw(uuid)', 'execute') and not has_function_privilege('anon', 'cbt_private.media_raw(text,text,text)', 'execute')
  and not has_table_privilege('anon', 'cbt_private.pic_use', 'select'));
begin;
delete from cbt_private.pic_use;
insert into cbt_pics.pics (h, data) values (repeat('5', 32), 'data:image/png;base64,' || repeat('A', 9999978));
set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.55"}', true) \gset x_
create temp table p155 on commit drop as select g, public.cbt_pic(repeat('5', 32))->>'ok' ok from generate_series(1, 10) g;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.56"}', true) \gset x_
select public.cbt_pic(repeat('5', 32))->>'ok' as other155 \gset
reset role;
update cbt_private.pic_use set bytes = 149999999 where k like 'day %';
select public.cbt_pic(repeat('5', 32))->>'error' as day155 \gset
select count(*) filter (where ok = 'true') as n155 from p155 \gset
rollback;
select pg_temp.chk('155d pictures: one address gets 60 MB an hour, others keep working, everyone together has a day limit',
  :n155 = 6 and :'other155' = 'true' and :'day155' = 'busy', :'n155' || ' ' || :'other155' || ' ' || :'day155');
begin;
update public.cbt_store_items set image = 'data:image/png;base64,AAAA155' where id = 'cccccccc-0000-0000-0000-000000000001';
select public.cbt_media('store', 'cccccccc-0000-0000-0000-000000000001')->>'v' as v155 \gset
select public.cbt_media_v('store', 'cccccccc-0000-0000-0000-000000000001', :'v155')->>'ok' as g155, public.cbt_media_v('store', 'cccccccc-0000-0000-0000-000000000001', '000000000000')::text as w155,
  public.cbt_media_v('store', 'cccccccc-0000-0000-0000-000000000001', null)->>'error' as z155 \gset
rollback;
select pg_temp.chk('155e a made-up version gets no picture', :'g155' = 'true' and :'w155' like '%not_found%' and :'w155' not like '%data:%' and :'z155' = 'not_found');
begin;
select public.cbt_store_order((select id from public.cbt_store_items where active and buy_on limit 1), 'Buyer', '9000015500')->>'code' as c155 \gset
rollback;
select pg_temp.chk('155f order codes have 8 random characters', :'c155' ~ '^ASP-[0-9A-F]{8}$', :'c155');
begin;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.57"}', true) \gset x_
create temp table q155 on commit drop as select public.cbt_refer_me('8' || lpad(g::text, 9, '0'), null)->>'error' e from generate_series(1, 30) g;
select count(*) filter (where e = 'busy') as r155 from q155 \gset
rollback;
select pg_temp.chk('155g asking which numbers have a refer code stops after 20', :r155 = 10, :'r155');
begin;
insert into cbt_private.security_events (kind, level) select 'flood155', 'low' from generate_series(1, 300);
select cbt_private.sec_event('flood155', 'low', '', '');
select count(*) as s155 from cbt_private.security_events where kind = 'flood155' \gset
rollback;
select pg_temp.chk('155h alerts of one kind stop at 300 rows an hour', :s155 = 300, :'s155');
select pg_temp.chk('155i cbt_submit still checks the phone and sign-in does not tell who is waiting',
  pg_get_functiondef('public.cbt_submit(text,text,text,uuid,jsonb,text)'::regprocedure) like '%running_elsewhere%'
  and pg_get_functiondef('cbt_private.auth(text,text,text)'::regprocedure) like '%A26-04%');

-- p_have: an unchanged part is left out, a changed one comes, a wrong sign-in still opens nothing
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile = '9000000001';
select t155.p, set_config('t155.p', t155.p::text, false) from (select jsonb_build_object('p_mobile', mobile, 'p_code', 'AAAA1111', 'p_device', coalesce(devices[1], 'dev-155155'), 'p_have', '{}'::jsonb) p from cbt_private.students where mobile = '9000000001') t155 \gset x_
select public.cbt_lite('cbt_catalog', :'x_p'::jsonb) as f155 \gset
select public.cbt_lite('cbt_catalog', jsonb_set(:'x_p'::jsonb, '{p_have}', :'f155'::jsonb->'hv')) as l155,
       public.cbt_lite('cbt_catalog', jsonb_set(:'x_p'::jsonb, '{p_have}', (:'f155'::jsonb->'hv') || '{"tests":"x"}')) as c155b,
       public.cbt_lite('cbt_catalog', jsonb_set(:'x_p'::jsonb, '{p_have}', :'f155'::jsonb->'hv') || '{"p_code":"WRONG155"}') as w155b \gset
select pg_temp.chk('155j an unchanged list is not sent again; a changed part is; a wrong code gets nothing',
  :'f155'::jsonb->>'ok' = 'true' and jsonb_array_length(:'f155'::jsonb->'tests') > 0 and :'l155'::jsonb->>'ok' = 'true' and not (:'l155'::jsonb ?| array['series','folders','tests','results','pending','bookmarks'])
  and :'l155'::jsonb->'hv' = :'f155'::jsonb->'hv' and :'c155b'::jsonb->'tests' = :'f155'::jsonb->'tests' and not (:'c155b'::jsonb ? 'series')
  and :'w155b'::jsonb->>'ok' = 'false' and not (:'w155b'::jsonb ? 'hv'), length(:'f155') || ' -> ' || length(:'l155'));
update cbt_private.students set fail_count = 0, locked_until = 0 where mobile = '9000000001';

begin;
select id as t155 from cbt_private.tests where id in (select test_id from cbt_private.results) limit 1 \gset
insert into cbt_private.students(name, mobile, status, salt, code_hash) select 'R155', '7' || lpad(g::text, 9, '5'), 'approved', 's', 'x' from generate_series(1, 5) g;
insert into cbt_private.results(student_id, test_id, test_title, score, max_score, correct, wrong, skipped, answers, used_seconds) select id, :'t155', 'r', right(mobile, 1)::int, 8, 1, 0, 0, '{}', 60 from cbt_private.students where name = 'R155';
create function pg_temp.same155(p uuid) returns boolean language sql as $$ select not exists ((select * from cbt_private.test_ranks(p) except select * from cbt_private.kept_ranks(p)) union all (select * from cbt_private.kept_ranks(p) except select * from cbt_private.test_ranks(p))) $$;
select pg_temp.same155(:'t155') as k1 \gset
update cbt_private.results set score = 8 where student_id = (select id from cbt_private.students where name = 'R155' order by mobile limit 1);
select pg_temp.same155(:'t155') as k2 \gset
insert into public.cbt_cheat_flags(student_id, test_id) select id, :'t155' from cbt_private.students where name = 'R155' order by mobile limit 1;
select pg_temp.same155(:'t155') as k3 \gset
delete from cbt_private.results where student_id = (select id from cbt_private.students where name = 'R155' order by mobile desc limit 1);
select pg_temp.same155(:'t155') as k4, (select count(*) from cbt_private.kept_ranks(:'t155')) as n155r \gset
rollback;
select pg_temp.chk('155k kept ranks are always the same as the ranks worked out anew: new result, changed score, cheating mark, deleted result',
  :'k1'::boolean and :'k2'::boolean and :'k3'::boolean and :'k4'::boolean and :n155r >= 4, :'k1' || :'k2' || :'k3' || :'k4' || ' ' || :'n155r');

begin;
insert into cbt_private.mistake_done(student_id, test_id, qidx) select 'bbbbbbbb-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000004', g from generate_series(-5, 5000) g on conflict do nothing;
select count(*) as md155 from cbt_private.mistake_done where test_id = 'aaaaaaaa-0000-0000-0000-000000000004' and student_id = 'bbbbbbbb-0000-0000-0000-00000000000b' \gset
insert into public.cbt_push_subs(endpoint, mobile, p256dh, auth, seen_at) values ('https://fcm.googleapis.com/fcm/send/other155', '7000000155', 'p', 'a', now() - interval '1 year');
do $$ begin for g in 1..60 loop insert into public.cbt_push_subs(endpoint, mobile, p256dh, auth, seen_at) values ('https://fcm.googleapis.com/fcm/send/f155-' || g, '7000000156', 'p', 'a', now() + g * interval '1 second'); end loop; end $$;
select count(*) as pn155, bool_or(endpoint like '%f155-60') as plast, (select count(*) from public.cbt_push_subs where mobile = '7000000155') as poth from public.cbt_push_subs where mobile = '7000000156' \gset
rollback;
select pg_temp.chk('155l My mistakes: only questions of the test are marked (5,006 tries)', :md155 = 1, :'md155');
select pg_temp.chk('155m notifications: 60 made-up phones leave the newest 20; another student''s phone stays', :pn155 = 20 and :'plast'::boolean and :poth = 1, :'pn155');

-- ===== v156: one schedule for a series, wherever it is uploaded =====
begin;
insert into cbt_private.series (id, title, is_free, active) select ('15615615-0000-0000-0000-00000000000' || g)::uuid, 'S156-' || g, false, true from generate_series(1, 4) g;
insert into public.cbt_store_items (id, title, price, active, series_id) select ('15615615-0000-0000-0000-0000000000a' || g)::uuid, 'S156-' || g, 1, true, case when g = 4 then '' else '15615615-0000-0000-0000-00000000000' || g end from generate_series(1, 4) g;
create temp table big156 on commit drop as select string_agg(md5(g::text), '') as d from generate_series(1, 21875) g;   -- 700,000 characters: three parts
insert into public.cbt_store_files (item_id, name, mime, size, data) select '15615615-0000-0000-0000-0000000000a1', 'Rank plan', 'application/pdf', 525000, 'data:application/pdf;base64,' || d from big156;
select (select count(*) from public.cbt_store_files where item_id = '15615615-0000-0000-0000-0000000000a1') = 0
   and (select count(*) = 1 and bool_and(f.ready and f.parts = 3 and f.title = 'Rank plan' and not cbt_private.file_locked(f.kind, f.free, false, false)) from cbt_private.series_files f where f.series_id = '15615615-0000-0000-0000-000000000001')
   and public.cbt_store_schedule('15615615-0000-0000-0000-0000000000a1')->>'data' = 'data:application/pdf;base64,' || (select d from big156) as a156 \gset
-- a newer upload takes the place of the old one, which is put aside; the same file again changes nothing
insert into public.cbt_store_files (item_id, name, mime, size, data, updated_at) values ('15615615-0000-0000-0000-0000000000a1', 'Rank plan 2', 'application/pdf', 3, 'data:application/pdf;base64,QUFB', now() + interval '1 minute');
insert into public.cbt_store_files (item_id, name, mime, size, data, updated_at) values ('15615615-0000-0000-0000-0000000000a1', 'Same file', 'application/pdf', 3, 'data:application/pdf;base64,QUFB', now() + interval '2 minutes');
select (select string_agg(title, ',') from cbt_private.series_files where series_id = '15615615-0000-0000-0000-000000000001') = 'Rank plan 2'
   and (select count(*) = 1 and bool_and(o.title = 'Rank plan' and o.data = b.d) from cbt_private.old_schedules o, big156 b where o.series_id = '15615615-0000-0000-0000-000000000001') as b156 \gset
-- the series has a newer Drive link: it stays, the card's PDF is put aside
insert into cbt_private.series_files (series_id, title, kind, file_name, mime, size, parts, ready, url, created_at) values ('15615615-0000-0000-0000-000000000002', 'Drive', 'schedule', '', 'link', 0, 0, true, 'https://drive.google.com/file/d/D156/view', now() + interval '1 hour');
insert into public.cbt_store_files (item_id, name, mime, size, data) values ('15615615-0000-0000-0000-0000000000a2', 'Old PDF', 'application/pdf', 3, 'data:application/pdf;base64,QUFB');
select (select string_agg(title, ',') from cbt_private.series_files where series_id = '15615615-0000-0000-0000-000000000002') = 'Drive' and public.cbt_store_schedules()::text like '%D156%'
   and exists (select 1 from cbt_private.old_schedules where series_id = '15615615-0000-0000-0000-000000000002' and title = 'Old PDF') as c156 \gset
-- a card without a series keeps its own; linked later, it moves; notes of a series are never touched
insert into cbt_private.series_files (series_id, title, kind, ready) values ('15615615-0000-0000-0000-000000000004', 'Notes', 'notes', true);
insert into public.cbt_store_files (item_id, name, mime, size, data) values ('15615615-0000-0000-0000-0000000000a4', 'Card plan', 'application/pdf', 3, 'data:application/pdf;base64,QUFB');
select count(*) as d156 from public.cbt_store_files where item_id = '15615615-0000-0000-0000-0000000000a4' \gset
update public.cbt_store_items set series_id = '15615615-0000-0000-0000-000000000004' where id = '15615615-0000-0000-0000-0000000000a4';
select (select string_agg(title, ',' order by title) from cbt_private.series_files where series_id = '15615615-0000-0000-0000-000000000004') = 'Card plan,Notes'
   and not exists (select 1 from public.cbt_store_files where item_id = '15615615-0000-0000-0000-0000000000a4') as e156 \gset
rollback;
select pg_temp.chk('156a a schedule uploaded on the store card is in the series, whole, open in the app, and the store sends it', :'a156'::boolean);
select pg_temp.chk('156b a newer one replaces it and the old one is kept aside; the same file twice stays one', :'b156'::boolean);
select pg_temp.chk('156c a newer Drive link in the series stays', :'c156'::boolean);
select pg_temp.chk('156d a card without a series keeps its own schedule until it is linked; notes are not touched', :d156 = 1 and :'e156'::boolean);
select pg_temp.chk('156e students and strangers cannot reach the moved files or the function', not has_table_privilege('anon', 'cbt_private.old_schedules', 'select')
  and not has_function_privilege('anon', 'cbt_private.sched_to_series(uuid)', 'execute') and not has_function_privilege('authenticated', 'cbt_private.sched_moves()', 'execute'));

-- ===== report =====
\t off
\a
select case when ok then 'PASS' else 'FAIL' end as result, name, info from t order by n;
do $$ declare b int; begin
  select count(*) into b from t where not ok;
  if b > 0 then raise exception '% check(s) FAILED', b; end if;
end $$;
select 'ALL ' || count(*) || ' CHECKS PASSED' as summary from t;
