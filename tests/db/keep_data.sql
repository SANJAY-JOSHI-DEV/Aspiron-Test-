-- "Install keeps data" check (run by tests/db/keep_data.sh on a throw-away test database, never on the real one).
-- 1. puts made-up students into the database as it was BEFORE the new files: logins, phones, results, an open practice
--    attempt, series access, store orders, coupons, wallet money, referrals, own tests, XP;
-- 2. keep_data.snap(tag) records every row of every table (only the columns that existed before), what every database
--    function looks like from outside (arguments, grants, security, search_path, the v35 admin wrapper) and what the
--    students and the owner SEE (XP, ranks, leaderboards, access, purchases, wallet, referral page, sign-in, phones),
--    each call undone straight after so nothing is changed by looking;
-- 3. keep_data.compare() fails if anything that existed before the new files is different after them.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
select set_config('request.headers', '{"x-real-ip":"203.0.113.77"}', false);
delete from cbt_private.settings where key = 'admin_gate';

-- ---------- made-up data, as on the live database before the new files ----------
insert into cbt_private.series(id,title,is_free,active) values
  ('dddddddd-0000-0000-0000-0000000000a1','KEEP Paid Series',false,true);
insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice,result_at,closes_at) values
  ('dddddddd-0000-0000-0000-0000000000e1','dddddddd-0000-0000-0000-0000000000a1','KEEP Practice',30,
   '[{"q":"P1","options":["a","b","c","d"],"answer":0,"explanation":"x1"},{"q":"P2","options":["a","b","c","d"],"answer":1,"explanation":"x2"},
     {"q":"P3","options":["a","b","c","d"],"answer":2,"explanation":"x3"}]',3,true,true,null,null),
  ('dddddddd-0000-0000-0000-0000000000e2','dddddddd-0000-0000-0000-0000000000a1','KEEP Live (result out)',30,
   '[{"q":"L1","options":["a","b","c","d"],"answer":3},{"q":"L2","options":["a","b","c","d"],"answer":2}]',2,true,false,
   (extract(epoch from now())*1000)::bigint - 86400000, (extract(epoch from now())*1000)::bigint - 90000000),
  ('dddddddd-0000-0000-0000-0000000000e3','dddddddd-0000-0000-0000-0000000000a1','KEEP Live (result later)',30,
   '[{"q":"H1","options":["a","b","c","d"],"answer":1}]',1,true,false,
   (extract(epoch from now())*1000)::bigint + 86400000, (extract(epoch from now())*1000)::bigint - 3600000);
insert into cbt_private.students(id,name,mobile,status,salt,code_hash,auth_uid,auth_ok,email,max_devices,created_at) values
  ('dddddddd-0000-0000-0000-000000000001','Keep One','9100000001','approved','k1',cbt_private.hash_code('k1','KEEP1111'),
   'dddddddd-1111-0000-0000-000000000001',true,'keep.one@example.com',2,now() - interval '90 days'),
  ('dddddddd-0000-0000-0000-000000000002','Keep Two','9100000002','approved','k2',cbt_private.hash_code('k2','KEEP2222'),null,null,'',3,now() - interval '80 days'),
  ('dddddddd-0000-0000-0000-000000000003','Keep Three','9100000003','approved','k3',cbt_private.hash_code('k3','KEEP3333'),null,null,'',2,now() - interval '70 days'),
  ('dddddddd-0000-0000-0000-000000000004','Keep Blocked','9100000004','blocked','k4',cbt_private.hash_code('k4','KEEP4444'),null,null,'',2,now() - interval '60 days'),
  ('dddddddd-0000-0000-0000-000000000005','Keep Waiting','9100000005','pending',null,null,null,null,'',2,now() - interval '1 day');
-- a student deleted BEFORE the new files: their order and wallet stay on the number, which a new student now has
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('dddddddd-0000-0000-0000-000000000016','Keep Gone','9100000006','approved','k6',cbt_private.hash_code('k6','KEEP6666'));
insert into cbt_private.series_access values
  ('dddddddd-0000-0000-0000-000000000002','dddddddd-0000-0000-0000-0000000000a1'),
  ('dddddddd-0000-0000-0000-000000000003','dddddddd-0000-0000-0000-0000000000a1'),
  ('dddddddd-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111');
insert into public.cbt_store_items(id,title,price,active,buy_on,series_id) values
  ('dddddddd-0000-0000-0000-0000000000c1','KEEP Series',399,true,true,'dddddddd-0000-0000-0000-0000000000a1');
insert into cbt_private.store_coupons (item_id, code, kind, value, ends_at, active, max_uses) values
  ('dddddddd-0000-0000-0000-0000000000c1','KEEPTEN','flat',10,now() + interval '30 days',true,5);
insert into cbt_private.refer_codes (mobile, code, name) values ('9100000001','keep00001','Keep One');
insert into cbt_private.refer_links (mobile, referrer, code, name) values ('9100000002','9100000001','keep00001','Keep Two');
insert into cbt_private.wallet_txn (mobile, amount, kind, order_code, ref_mobile, note, at) values
  ('9100000001', 100, 'refer', 'ASP-KEEP2', '9100000002', 'Referral reward', now() - interval '20 days'),
  ('9100000002', 200, 'admin', null, null, 'Added by the owner', now() - interval '15 days'),
  ('9100000006', 80, 'admin', null, null, 'For the deleted student', now() - interval '40 days');
insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, created_at, paid_at, utr, coupon_code, coupon_off, wallet_used, list_price) values
  ('ASP-KEEP2', 'dddddddd-0000-0000-0000-0000000000c1', 'KEEP Series', 339, 'Keep Two', '9100000002', 'paid', now() - interval '14 days', now() - interval '14 days', 'UTR123456789', 'KEEPTEN', 10, 50, 399),
  ('ASP-KEEP3', 'dddddddd-0000-0000-0000-0000000000c1', 'KEEP Series', 389, 'Keep Three', '9100000003', 'pending', now() - interval '5 days', now() - interval '4 days', 'UTR999', 'KEEPTEN', 10, 0, 399),
  ('ASP-KEEP6', 'dddddddd-0000-0000-0000-0000000000c1', 'KEEP Series', 399, 'Keep Gone', '9100000006', 'paid', now() - interval '35 days', now() - interval '35 days', 'UTR666666', null, 0, 0, 399);
delete from cbt_private.students where id = 'dddddddd-0000-0000-0000-000000000016';
insert into cbt_private.students(id,name,mobile,status,salt,code_hash) values
  ('dddddddd-0000-0000-0000-000000000006','Keep New Holder','9100000006','approved','k7',cbt_private.hash_code('k7','KEEP7777'));
insert into cbt_private.results(id,student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers,created_at) values
  ('dddddddd-0000-0000-0000-0000000000f1','dddddddd-0000-0000-0000-000000000002','dddddddd-0000-0000-0000-0000000000e2','KEEP Live (result out)',8,8,2,0,0,600,'{"0":3,"1":2}',now() - interval '30 hours'),
  ('dddddddd-0000-0000-0000-0000000000f2','dddddddd-0000-0000-0000-000000000003','dddddddd-0000-0000-0000-0000000000e2','KEEP Live (result out)',3,8,1,1,0,700,'{"0":3,"1":0}',now() - interval '29 hours'),
  ('dddddddd-0000-0000-0000-0000000000f3','dddddddd-0000-0000-0000-000000000003','dddddddd-0000-0000-0000-0000000000e1','KEEP Practice',7,12,2,1,0,300,'{"0":0,"1":1,"2":3}',now() - interval '3 days'),
  ('dddddddd-0000-0000-0000-0000000000f4','dddddddd-0000-0000-0000-000000000002','dddddddd-0000-0000-0000-0000000000e1','KEEP Practice',12,12,3,0,0,200,'{"0":0,"1":1,"2":2}',now() - interval '2 days'),
  ('dddddddd-0000-0000-0000-0000000000f5','dddddddd-0000-0000-0000-000000000002','dddddddd-0000-0000-0000-0000000000e3','KEEP Live (result later)',4,4,1,0,0,100,'{"0":1}',now() - interval '2 hours');
insert into cbt_private.qbank (id, subject, chapter, q, options, answer, explanation, src) values
  ('dddddddd-0000-0000-0000-0000000000b1','Physics','Motion','QB1','["a","b","c","d"]',0,'',null),
  ('dddddddd-0000-0000-0000-0000000000b2','Physics','Motion','QB2','["a","b","c","d"]',1,'',null),
  ('dddddddd-0000-0000-0000-0000000000b3','Physics','Motion','QB3','["a","b","c","d"]',1,'','test:dddddddd-0000-0000-0000-0000000000e3:0');
insert into cbt_private.gen_tests (id, student_id, title, qids, duration, plus, minus, opts, starts_at, started_at, ends_at, answers, submitted_at, score, correct, wrong, skipped, used_seconds) values
  ('dddddddd-0000-0000-0000-0000000000d1','dddddddd-0000-0000-0000-000000000003','KEEP own test',
   '{dddddddd-0000-0000-0000-0000000000b1,dddddddd-0000-0000-0000-0000000000b2}',10,4,1,'{}',
   (extract(epoch from now())*1000)::bigint - 7200000,(extract(epoch from now())*1000)::bigint - 7200000,(extract(epoch from now())*1000)::bigint - 6600000,
   '{"dddddddd-0000-0000-0000-0000000000b1":0,"dddddddd-0000-0000-0000-0000000000b2":0}',(extract(epoch from now())*1000)::bigint - 6700000,3,1,1,0,500);
insert into cbt_private.qb_log (student_id, qid, choice, ok, tries) values
  ('dddddddd-0000-0000-0000-000000000003','dddddddd-0000-0000-0000-0000000000b1',0,true,1);
insert into public.cbt_result_alerts (mobile, test_id) values ('9100000002','dddddddd-0000-0000-0000-0000000000e3');
insert into cbt_private.mobile_changes (student_id, old_mobile, new_mobile, by_who, at) values
  ('dddddddd-0000-0000-0000-000000000003','9100000033','9100000003','student', now() - interval '100 days');

-- the students and their phones, as the app keeps them: Keep One signs in with a phone token, the rest with the code
create schema keep_data;
create table keep_data.who (mobile text primary key, code text, device text, sid uuid);
insert into keep_data.who values
  ('9100000001','KEEP1111','dev-keep00001','dddddddd-0000-0000-0000-000000000001'),
  ('9100000002','KEEP2222','dev-keep0002','dddddddd-0000-0000-0000-000000000002'),
  ('9100000003','KEEP3333','dev-keep0003','dddddddd-0000-0000-0000-000000000003'),
  ('9100000004','KEEP4444','dev-keep0004','dddddddd-0000-0000-0000-000000000004'),
  ('9100000005','KEEP5555','dev-keep0005','dddddddd-0000-0000-0000-000000000005'),
  ('9100000006','KEEP7777','dev-keep0006','dddddddd-0000-0000-0000-000000000006');
do $$ declare w record; r jsonb; begin
  for w in select * from keep_data.who where mobile in ('9100000001','9100000002','9100000003','9100000006') loop
    r := public.cbt_login(w.mobile, w.code, w.device);
    if not coalesce((r->>'ok')::boolean, false) then raise exception 'seed login % failed: %', w.mobile, r; end if;
    if w.mobile = '9100000001' then update keep_data.who set code = r->>'token' where mobile = w.mobile; end if;
  end loop;
  -- Keep One's second phone, with a name
  r := public.cbt_login('9100000001', 'KEEP1111', 'dev-keep00001b');
  perform public.cbt_device_ping('9100000001', r->>'token', 'dev-keep00001b', 'Old phone');
end $$;
-- Keep Three is in the middle of the practice test (two answers saved online)
do $$ declare r jsonb; begin
  r := public.cbt_start('9100000003','KEEP3333','dev-keep0003','dddddddd-0000-0000-0000-0000000000e1');
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'seed start failed: %', r; end if;
  r := public.cbt_save('9100000003','KEEP3333','dev-keep0003','dddddddd-0000-0000-0000-0000000000e1','{"0":0,"1":2}','keep-c3');
end $$;
-- XP, leagues and the overall rank as the daily jobs leave them
do $$ declare w record; begin
  for w in select sid from keep_data.who loop perform cbt_private.xp_save(w.sid); end loop;
end $$;

-- ---------- the snapshot ----------
create table keep_data.tab (tag text, tbl text, cols text[], n bigint, h text, primary key (tag, tbl));
create table keep_data.fn (tag text, sig text, meta text, primary key (tag, sig));
create table keep_data.out (tag text, call text, res jsonb, primary key (tag, call));

-- keys whose value is the clock or a fresh secret, not data
create function keep_data.clean(j jsonb) returns jsonb language sql immutable as $$
  select case jsonb_typeof(j)
    when 'object' then coalesce((select jsonb_object_agg(k, keep_data.clean(v)) from jsonb_each(j) e(k, v)
                                  where k not in ('now', 'token', 'server_now')), '{}'::jsonb)
    when 'array' then coalesce((select jsonb_agg(keep_data.clean(v) order by n) from jsonb_array_elements(j) with ordinality a(v, n)), '[]'::jsonb)
    else j end
$$;

create function keep_data.snap(p_tag text) returns text language plpgsql as $f$
declare t record; v_cols text[]; v_n bigint; v_h text; c record; w record; r jsonb; v_tok text;
begin
  delete from keep_data.tab where tag = p_tag; delete from keep_data.fn where tag = p_tag; delete from keep_data.out where tag = p_tag;
  -- 1. every row of every table (only the columns that were there before the new files)
  for t in select pc.oid, format('%I.%I', n.nspname, pc.relname) nm from pg_class pc join pg_namespace n on n.oid = pc.relnamespace
            where n.nspname in ('public', 'cbt_private') and pc.relkind in ('r', 'p') order by 2 loop
    if p_tag like 'before%' then
      select array_agg(attname::text order by attnum) into v_cols from pg_attribute where attrelid = t.oid and attnum > 0 and not attisdropped;
    else
      select cols into v_cols from keep_data.tab where tag = 'before_a' and tbl = t.nm;
      if v_cols is null then continue; end if;   -- a table the new files made
    end if;
    execute format('select count(*), coalesce(md5(string_agg(x, ''|'' order by x)), '''') from
                     (select (select jsonb_object_agg(k, v) from jsonb_each(to_jsonb(s)) e(k, v) where k = any ($1))::text x from %s s) z', t.nm)
      into v_n, v_h using v_cols;
    insert into keep_data.tab values (p_tag, t.nm, v_cols, v_n, v_h);
  end loop;
  -- 2. every function as callers see it: grants, security definer, search_path, result, the v35 admin wrapper
  insert into keep_data.fn
  select p_tag, p.oid::regprocedure::text,
         concat_ws(' | ', coalesce(p.proacl::text, '(default)'), p.prosecdef, coalesce(p.proconfig::text, ''), pg_get_function_result(p.oid),
                   pg_get_function_arguments(p.oid), case when p.prosrc like '%cbt-wrap-v35.4%' then 'v35-wrapper' else '' end)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'cbt_private');
  insert into keep_data.fn
  select p_tag, 'trigger ' || tgname || ' on ' || tgrelid::regclass::text, tgfoid::regproc::text || ' ' || tgenabled::text || ' ' || tgtype::text
    from pg_trigger where not tgisinternal;
  -- 3. what each student and the owner see; every call is undone right after (an exception rolls it back)
  for w in select * from keep_data.who order by mobile loop
    for c in
      select 'public.' || p.proname || '(student)' k,
             format('select public.%I(%L, %L, %L)::jsonb', p.proname, w.mobile, w.code, w.device) q
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'cbt\_%' and p.proargnames = '{p_mobile,p_code,p_device}'
         and p.proname not in ('cbt_logout')
      union all select 'cbt_devices', format('select public.cbt_devices(%L, %L, %L, '''')::jsonb', w.mobile, w.code, w.device)
      union all select 'cbt_suspension', format('select public.cbt_suspension(%L, %L)::jsonb', w.mobile, w.code)
      union all select 'cbt_xp_board ' || pp, format('select public.cbt_xp_board(%L, %L, %L, %L)::jsonb', w.mobile, w.code, w.device, pp)
        from unnest(array['week', 'all', 'month']) pp
      union all select 'cbt_leaderboard ' || tt.title, format('select public.cbt_leaderboard(%L, %L, %L, %L)::jsonb', w.mobile, w.code, w.device, tt.id)
        from cbt_private.tests tt
      union all select 'cbt_review ' || rr.id, format('select public.cbt_review(%L, %L, %L, %L)::jsonb', w.mobile, w.code, w.device, rr.id)
        from cbt_private.results rr where rr.student_id = w.sid
      union all select 'cbt_gen_result ' || g.id, format('select public.cbt_gen_result(%L, %L, %L, %L)::jsonb', w.mobile, w.code, w.device, g.id)
        from cbt_private.gen_tests g where g.student_id = w.sid
      -- the open practice attempt is submitted with the same sheet: the same marks, rank and XP as before
      union all select 'submit open attempt, then XP', format('select jsonb_build_object(''submit'', public.cbt_submit(%L, %L, %L, %L, ''{"0":0,"1":2,"2":2}'', ''keep-c3'')::jsonb
                       #- ''{result,id}'' #- ''{result,at}'' #- ''{result,used}'',
                     ''xp'', cbt_private.xp_calc(%L), ''lb'', public.cbt_leaderboard(%L, %L, %L, %L)::jsonb)',
                     w.mobile, w.code, w.device, s.test_id, w.sid, w.mobile, w.code, w.device, s.test_id)
        from cbt_private.sessions s where s.student_id = w.sid and not s.submitted
      union all select 'xp_calc', format('select cbt_private.xp_calc(%L)', w.sid)
      union all select 'wallet_balance', format('select to_jsonb(cbt_private.wallet_balance(%L))', w.mobile)
      union all select 'refer_info', format('select cbt_private.refer_info(%L)', w.mobile)
      order by 1
    loop
      begin
        execute c.q into r;
        raise exception using errcode = 'KD001', message = 'undo';
      exception when sqlstate 'KD001' then null;
        when others then r := jsonb_build_object('db_error', sqlstate || ' ' || sqlerrm);
      end;
      insert into keep_data.out values (p_tag, w.mobile || ' ' || c.k, keep_data.clean(r)) on conflict do nothing;
    end loop;
  end loop;
  for c in select code from cbt_private.store_coupons loop
    insert into keep_data.out values (p_tag, 'coupon_used ' || c.code, to_jsonb(cbt_private.coupon_used(c.code)));
  end loop;
  -- the owner's pages (signed in inside the undone block too)
  for c in select p.proname, aa.a from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
                  unnest(array['get', 'list', 'stats', 'students', 'results', 'overview', 'orders', 'detail', 'usage', 'catalog']) aa(a)
            where n.nspname = 'public' and p.proname like 'cbt\_admin%' and p.proargnames = '{p_pw,p_action,p_data}'
              and p.proname not in ('cbt_admin_team', 'cbt_admin_2fa', 'cbt_admin_security', 'cbt_admin_ops')
            order by 1, 2 loop
    begin
      v_tok := public.cbt_admin_login('', 'OwnerPass2026x', 'Owner')->>'token';
      execute format('select public.%I(%L, %L, ''{}''::jsonb)::jsonb', c.proname, v_tok, c.a) into r;
      raise exception using errcode = 'KD001', message = 'undo';
    exception when sqlstate 'KD001' then null;
      when others then r := jsonb_build_object('db_error', sqlstate || ' ' || sqlerrm);
    end;
    insert into keep_data.out values (p_tag, 'owner ' || c.proname || ' ' || c.a, keep_data.clean(r));
  end loop;
  return p_tag || ': ' || (select count(*) from keep_data.tab where tag = p_tag) || ' tables, '
         || (select count(*) from keep_data.fn where tag = p_tag) || ' functions/triggers, '
         || (select count(*) from keep_data.out where tag = p_tag) || ' student/owner views';
end $f$;

-- what changed between two snapshots (only things that existed in the first)
create function keep_data.diff(p_a text, p_b text) returns table (kind text, item text, was text, now text) language sql as $$
  select 'table rows', a.tbl, a.n || ' rows ' || a.h, coalesce(b.n || ' rows ' || b.h, 'GONE')
    from keep_data.tab a left join keep_data.tab b on b.tag = p_b and b.tbl = a.tbl
   where a.tag = p_a and (b.tbl is null or b.n <> a.n or b.h <> a.h)
  union all
  select 'function', a.sig, a.meta, coalesce(b.meta, 'GONE')
    from keep_data.fn a left join keep_data.fn b on b.tag = p_b and b.sig = a.sig
   where a.tag = p_a and b.meta is distinct from a.meta
  union all
  select 'view', a.call, left(a.res::text, 300), coalesce(left(b.res::text, 300), 'GONE')
    from keep_data.out a left join keep_data.out b on b.tag = p_b and b.call = a.call
   where a.tag = p_a and b.res is distinct from a.res
     -- a view that is different between two looks BEFORE any new file (the clock, random order) proves nothing
     and a.call not in (select x.call from keep_data.out x join keep_data.out y on y.call = x.call and y.tag = 'before_b'
                         where x.tag = 'before_a' and y.res is distinct from x.res)
$$;

select keep_data.snap('before_a');
select keep_data.snap('before_b');
