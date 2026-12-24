-- =====================================================================
--  v139: student side fixes (audit 24 Dec 2026)
--
--   1. Wrong access codes are always counted. A GET request to the API runs "read only": a wrong code gave a database
--      error (nothing counted, no lock), the right one a normal answer, so codes could be guessed without a limit.
--      auth() and check_code() now refuse such a request before they look at the code. (The app always uses POST.)
--   2. Analytics -> chapters (cbt_test_chapters) works again after 5 minutes without use. It was marked "stable", which
--      the API also runs read only, so the sign-in inside it failed.
--   3. A test moved to another time also moves its "remind me" alerts (they went out at the OLD time); a test without a
--      start time or a deleted test sends none.
--   4. The answer-key PDF of a practice test that has a "Live ends" / result time stays hidden until then, like its key (v48).
--   5. Notices: a notice for one series no longer pushes out the notices of other students (the newest 30 are now counted
--      per student), and its text and picture go only to the students it is meant for.
--   6. Joining an email / Google login: the right access code wins over a login that only ASKED for that number and never
--      showed the code (before: "taken", the real student could not join).
--   7. Two saves of profile / countdown / tracker at the same moment no longer lose one of them; two taps on
--      "Request access" no longer give an error.
--   8. At most 10 notification addresses per student (there was no limit).
--   9. Speed: Mistakes, Analytics, the leaderboard of a big test and the question bank took seconds with a year of data
--      (Supabase stops a website request after a few seconds). Same answers, much less work.
--  10. A tracker day that does not exist, or a wrong number in PYQ practice, no longer gives a database error.
--  11. No "test is live" alert for a hidden test (shown again in time, it is sent). A "result is out" alert is no longer
--      thrown away after 14 days when the result comes later than that.
--  12. An account deletion request follows the student's new number.
--  13. Indexes for six links between tables.
--
--  Run ONCE in Supabase -> SQL Editor -> New query -> paste -> Run, after v138. Safe to run again. v35 not needed after it.
--  (If v36, v48, v69, v66, v76, v79, v86, v93, v116, v119 or another file that makes these functions is ever run again, run this one after it.)
-- =====================================================================
do $$ begin
  if to_regclass('cbt_private.sessions_one_open') is null or to_regprocedure('cbt_private.cbt_notice__base(text,text,text)') is null
     or to_regprocedure('cbt_private.test_ranks(uuid)') is null then
    raise exception 'Run the earlier files first (up to supabase_v138_admin_light_store.sql).';
  end if;
end $$;

-- ---------- 1) the sign-in checks (from v76 and v119) ----------
CREATE OR REPLACE FUNCTION cbt_private.auth(p_mobile text, p_code text, p_device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare
  s cbt_private.students%rowtype;
  m text := cbt_private.norm_mobile(p_mobile);
  c text := cbt_private.norm_code(p_code);
  t bigint := cbt_private.now_ms();
  v_tok boolean := false;
  v_ip text := coalesce(cbt_private.adm_raw_ip(), '');
begin
  -- v139: a GET request runs read only, so a wrong code could not be counted: codes are checked only by a normal (POST) call
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'method'); end if;
  -- v76 (review A5): an address that sent 100 wrong codes in an hour cannot try codes for a while (tokens still work)
  if coalesce(p_code, '') not like 'st1.%' and cbt_private.code_ip_blocked(v_ip) then
    return jsonb_build_object('ok',false,'error','busy');
  end if;
  select * into s from students where mobile = m;
  if not found then
    if coalesce(p_code, '') not like 'st1.%' then perform cbt_private.code_ip_fail(v_ip); end if;
    return jsonb_build_object('ok',false,'error','invalid');
  end if;
  -- a sign-in token from cbt_login (supabase_v42): the phone keeps this instead of the access code
  if coalesce(p_code, '') like 'st1.%' then
    v_tok := cbt_private.st_ok(s.id, s.code_hash, p_code, p_device);
    if not v_tok then return jsonb_build_object('ok',false,'error','invalid'); end if;
  end if;
  if s.locked_until > t and not v_tok then
    -- A lock is often caused by someone else typing wrong codes for this number. The student's own phone
    -- (already registered on the account) with the right code keeps working; at most 30 tries per lock.
    if not (p_device is not null and p_device = any(s.devices) and s.lock_fails < 30) then
      return jsonb_build_object('ok',false,'error','locked','wait',ceil((s.locked_until - t)/60000.0)::int);
    end if;
    if s.code_hash is null or s.code_hash <> hash_code(s.salt, c) then
      update students set lock_fails = lock_fails + 1 where id = s.id;
      perform cbt_private.code_ip_fail(v_ip);
      return jsonb_build_object('ok',false,'error','locked','wait',ceil((s.locked_until - t)/60000.0)::int);
    end if;
  end if;
  if s.status = 'pending' then
    -- audit 2026-11-23 (A26-04): "waiting for approval" only for the student's own phone (valid token or code); anyone
    -- else gets the usual "invalid", so the sign-in cannot be used to find out who asked to join (same rule as v45)
    if v_tok or (s.code_hash is not null and s.code_hash = hash_code(s.salt, c)) then
      return jsonb_build_object('ok',false,'error','pending');
    end if;
    perform cbt_private.code_ip_fail(v_ip);
    return jsonb_build_object('ok',false,'error','invalid');
  end if;
  if not v_tok and (s.code_hash is null or s.code_hash <> hash_code(s.salt, c)) then
    -- counted in the update itself, so wrong codes sent at the same moment are all counted
    update students set
      locked_until = case when fail_count + 1 >= 8 then t + 900000 else locked_until end,
      lock_fails   = case when fail_count + 1 >= 8 then 0 else lock_fails end,
      fail_count   = case when fail_count + 1 >= 8 then 0 else fail_count + 1 end
    where id = s.id;
    perform cbt_private.code_ip_fail(v_ip);
    return jsonb_build_object('ok',false,'error','invalid');
  end if;
  if s.status = 'blocked' then
    return jsonb_build_object('ok',false,'error','blocked');
  end if;
  if p_device is null or length(p_device) < 8 then
    return jsonb_build_object('ok',false,'error','device');
  end if;
  if not (p_device = any(s.devices)) then
    -- the limit is checked again inside the update, so two new phones signing in at once cannot both get in
    update students set devices = array_append(devices, p_device)
     where id = s.id and not (p_device = any(devices)) and coalesce(array_length(devices,1),0) < max_devices;
    if not found and not exists (select 1 from students where id = s.id and p_device = any(devices)) then
      return jsonb_build_object('ok',false,'error','device_limit');
    end if;
  end if;
  if s.fail_count <> 0 or s.last_seen is null or s.last_seen < now() - interval '5 minutes' then
    update students set fail_count = 0, last_seen = now() where id = s.id;
  end if;
  -- v48 (R10): the right access code was typed: keep it with bcrypt from now on (the phone's tokens keep working)
  if not v_tok and coalesce(s.salt, '') not like 'b1$%' then perform code_upgrade(s.id, s.salt, s.code_hash, c); end if;
  return jsonb_build_object('ok',true,'id',s.id,'name',s.name,'mobile',s.mobile);
end $function$;
revoke all on function cbt_private.auth(text, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION cbt_private.check_code(p_mobile text, p_code text, p_device text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare s cbt_private.students%rowtype; m text := cbt_private.norm_mobile(p_mobile); c text := cbt_private.norm_code(p_code); t bigint := cbt_private.now_ms();
        v_tok boolean := false; v_ip text := coalesce(cbt_private.adm_raw_ip(), '');
begin
  -- v139: a GET request runs read only, so a wrong code could not be counted: codes are checked only by a normal (POST) call
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'method'); end if;
  -- v119: an address that sent 100 wrong codes in an hour cannot try codes here either (tokens still work), as in auth()
  if coalesce(p_code, '') not like 'st1.%' and cbt_private.code_ip_blocked(v_ip) then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  select * into s from students where mobile = m for update;
  if not found then
    if coalesce(p_code, '') not like 'st1.%' then perform cbt_private.code_ip_fail(v_ip); end if;   -- v119
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  -- a sign-in token from cbt_login (supabase_v42): the phone keeps this instead of the access code
  if coalesce(p_code, '') like 'st1.%' then
    v_tok := cbt_private.st_ok(s.id, s.code_hash, p_code, p_device);   -- v119: only on the phone it was made for
    if not v_tok then return jsonb_build_object('ok',false,'error','invalid'); end if;
  end if;
  if s.locked_until > t and not v_tok then return jsonb_build_object('ok', false, 'error', 'locked', 'wait', ceil((s.locked_until - t) / 60000.0)::int); end if;
  if s.status = 'pending' then
    -- v119: "waiting for approval" only with the right code or token; anyone else gets "invalid" (as auth(), v76)
    if v_tok or (s.code_hash is not null and s.code_hash = hash_code(s.salt, c)) then
      return jsonb_build_object('ok', false, 'error', 'pending');
    end if;
    perform cbt_private.code_ip_fail(v_ip);
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if not v_tok and (s.code_hash is null or s.code_hash <> hash_code(s.salt, c)) then
    update students set
      locked_until = case when fail_count + 1 >= 8 then t + 900000 else locked_until end,
      fail_count   = case when fail_count + 1 >= 8 then 0 else fail_count + 1 end
    where id = s.id;
    perform cbt_private.code_ip_fail(v_ip);   -- v119
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if s.status = 'blocked' then return jsonb_build_object('ok', false, 'error', 'blocked'); end if;
  return jsonb_build_object('ok', true, 'id', s.id);
end; $function$;
revoke all on function cbt_private.check_code(text, text, text) from public, anon, authenticated;

-- ---------- 2) chapters: the sign-in inside it writes, so it must not be "stable" ----------
alter function public.cbt_test_chapters(text, text, text) volatile;

-- ---------- 3) "remind me" alerts follow the test's start time ----------
create or replace function cbt_private.test_alerts_move() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
begin
  if tg_op = 'DELETE' or new.opens_at is null then
    delete from public.cbt_test_alerts where test_id = old.id::text and sent_at is null;
  else
    -- already sent and now moved to a later time: remind again at the new time
    update public.cbt_test_alerts set opens_at = to_timestamp(new.opens_at / 1000.0),
           sent_at = case when new.opens_at > now_ms() then null else sent_at end
     where test_id = new.id::text;
  end if;
  return null;
end $$;
revoke all on function cbt_private.test_alerts_move() from public, anon, authenticated;
drop trigger if exists test_alerts_move on cbt_private.tests;
create trigger test_alerts_move after update of opens_at on cbt_private.tests
  for each row when (new.opens_at is distinct from old.opens_at) execute function cbt_private.test_alerts_move();
drop trigger if exists test_alerts_gone on cbt_private.tests;
create trigger test_alerts_gone after delete on cbt_private.tests for each row execute function cbt_private.test_alerts_move();
-- alerts that already wait with an old time
update public.cbt_test_alerts a set opens_at = to_timestamp(t.opens_at / 1000.0)
  from cbt_private.tests t
 where t.id::text = a.test_id and a.sent_at is null and t.opens_at > cbt_private.now_ms()
   and a.opens_at is distinct from to_timestamp(t.opens_at / 1000.0);

-- ---------- 4) answer-key PDFs (from v85) and the series feed (from v89) ----------
CREATE OR REPLACE FUNCTION public.cbt_test_pdfs(p_mobile text, p_code text, p_device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c jsonb; t bigint := cbt_private.now_ms();
begin
  c := (public.cbt_catalog(p_mobile => p_mobile, p_code => p_code, p_device => p_device))::text::jsonb;
  if coalesce((c->>'ok')::boolean, false) is not true then return c; end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_object_agg(p.test_id, jsonb_build_object('url', p.url, 'label', p.label, 'folder', p.folder))
      from cbt_private.test_pdfs p
      join cbt_private.tests tt on tt.id::text = p.test_id
      join jsonb_array_elements(coalesce(c->'series', '[]'::jsonb)) s on s.value->>'id' = tt.series_id::text
     where coalesce((s.value->>'unlocked')::boolean, false)
       and tt.active
       and (coalesce(tt.result_at, tt.closes_at) is null or coalesce(tt.result_at, tt.closes_at) <= t)), '{}'::jsonb));
end $function$;
revoke all on function public.cbt_test_pdfs(text, text, text) from public, authenticated;
grant execute on function public.cbt_test_pdfs(text, text, text) to anon;

CREATE OR REPLACE FUNCTION public.cbt_series_feed(p_mobile text, p_code text, p_device text, p_series text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; sid uuid; v_ser uuid; v_ok boolean; t bigint := cbt_private.now_ms();
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if coalesce(p_series, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  v_ser := p_series::uuid;
  select sr.is_free or exists (select 1 from series_access ac where ac.student_id = sid and ac.series_id = sr.id)
    into v_ok from series sr where sr.id = v_ser and sr.active;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;

  return jsonb_build_object('ok', true, 'items', coalesce((select jsonb_agg(x order by (x->>'at')::bigint desc) from (
      -- files: when they were added (or when they open, if later)
      select jsonb_build_object('k', 'file', 'id', fl.id, 'title', fl.title, 'kind', fl.kind,
               'at', greatest((extract(epoch from fl.created_at) * 1000)::bigint, coalesce(fl.opens_at, 0)),
               'link', (fl.url <> ''), 'locked', cbt_private.file_locked(fl.kind, fl.free, false, v_ok)) x
        from series_files fl where fl.series_id = v_ser and fl.ready
      union all
      -- announcements: enrolled students only
      select jsonb_build_object('k', 'post', 'id', p.id, 'title', coalesce(nullif(p.title, ''), left(p.body, 80)),
               'at', (extract(epoch from p.created_at) * 1000)::bigint)
        from series_posts p where p.series_id = v_ser and v_ok
      union all
      -- answer-key PDFs: enrolled students only, from the moment they can open them
      select jsonb_build_object('k', 'pdf', 'id', p.test_id, 'test_id', p.test_id, 'title', coalesce(nullif(p.label, ''), tt.title),
               'at', greatest((extract(epoch from p.updated_at) * 1000)::bigint,
                              coalesce(tt.result_at, tt.closes_at, 0)))
        from test_pdfs p join tests tt on tt.id::text = p.test_id
       where tt.series_id = v_ser and tt.active and v_ok
         and (coalesce(tt.result_at, tt.closes_at) is null or coalesce(tt.result_at, tt.closes_at) <= t)
    ) z limit 400), '[]'::jsonb));
end $function$;
revoke all on function public.cbt_series_feed(text, text, text, text) from public, authenticated;
grant execute on function public.cbt_series_feed(text, text, text, text) to anon;

-- ---------- 5) notices ----------
CREATE OR REPLACE FUNCTION cbt_private.cbt_notice__base(p_mobile text, p_code text, p_device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; items jsonb; top record; sid uuid;
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'text',n.body,'link',n.link_url,'label',n.link_label,
           'img',(n.image is not null),'at',(extract(epoch from n.created_at)*1000)::bigint) order by n.created_at desc),'[]'::jsonb)
    into items from (select * from announcements an where an.active and ann_visible(an.id::text, sid) order by an.created_at desc limit 30) n;   -- v139
  select * into top from announcements an where an.active and ann_visible(an.id::text, sid) order by an.created_at desc limit 1;
  -- 'on','text','at' keep older versions of the student page working
  return jsonb_build_object('ok',true,'items',items,'on',(top.id is not null),'text',coalesce(top.body,''),
           'at',coalesce((extract(epoch from top.created_at)*1000)::bigint,0));
end $function$;
revoke all on function cbt_private.cbt_notice__base(text, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cbt_notice_img(p_mobile text, p_code text, p_device text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; im text;
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  select image into im from announcements where id = p_id and active and ann_visible(id::text, (a->>'id')::uuid);   -- v139
  return jsonb_build_object('ok',true,'image',im);
end $function$;
revoke all on function public.cbt_notice_img(text, text, text, uuid) from public, authenticated;
grant execute on function public.cbt_notice_img(text, text, text, uuid) to anon;

-- ---------- 6) join a login (from v74) ----------
CREATE OR REPLACE FUNCTION public.student_link(p_mobile text, p_code text, p_device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare v_uid uuid := auth_user(); v_sid uuid; c jsonb; v_ok boolean; v_m text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'auth'); end if;
  select id, auth_ok, mobile into v_sid, v_ok, v_m from students where auth_uid = v_uid;
  if found and v_ok is true then return auth_issue(v_sid, p_device); end if;
  if (select count(*) from auth_link_tries where uid = v_uid and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  -- only the real access code, never a sign-in token
  if coalesce(p_code, '') like 'st1.%' then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  c := check_code(p_mobile, p_code);
  if not coalesce((c->>'ok')::boolean, false) then
    insert into auth_link_tries (uid) values (v_uid);
    delete from auth_link_tries where at < now() - interval '2 hours';
    return c;
  end if;
  -- v74: joined by a request: the code must be the code of THAT student (proves the number); then it is done
  if v_sid is not null then
    if (c->>'id')::uuid is distinct from v_sid then return jsonb_build_object('ok', false, 'error', 'taken'); end if;
    update students set auth_ok = true where id = v_sid;
    return auth_issue(v_sid, p_device);
  end if;
  update students set auth_uid = v_uid, auth_ok = true where id = (c->>'id')::uuid and (auth_uid is null or auth_ok is not true);   -- v139: or its login never showed the code
  if not found then return jsonb_build_object('ok', false, 'error', 'taken'); end if;
  return auth_issue((c->>'id')::uuid, p_device);
end $function$;
revoke all on function public.student_link(text, text, text) from public, anon;
grant execute on function public.student_link(text, text, text) to authenticated;

-- ---------- 7) saves and requests at the same moment (from v66 and v115) ----------
CREATE OR REPLACE FUNCTION public.cbt_keep(p_mobile text, p_code text, p_device text, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare
  a jsonb; v_sid uuid; cur jsonb; d jsonb;
  pf jsonb; cd jsonb; k text; s text; u jsonb; tr jsonb;
begin
  a := auth(p_mobile, p_code, p_device);
  if not coalesce((a->>'ok')::boolean, false) then return a; end if;
  v_sid := (a->>'id')::uuid;
  d := case when jsonb_typeof(p_data) = 'object' then p_data else '{}'::jsonb end;
  select coalesce(keep, '{}'::jsonb) into cur from cbt_private.students where id = v_sid;

  if p_action = 'get' then
    -- cdgone: the countdown was removed on purpose (another phone must not bring it back)
    return jsonb_build_object('ok', true, 'pf', cur->'pf', 'cd', cur->'cd', 'cdgone', cur ? 'cdgone',
                              'trk', cur->'trk', 'trkd', cur->'trkd', 'trkat', cur->'trkat');
  end if;
  if p_action <> 'save' then return jsonb_build_object('ok', false, 'error', 'action'); end if;

  -- v139: one save at a time per student, on the newest copy (two saves at once lost one of them)
  select coalesce(keep, '{}'::jsonb) into cur from cbt_private.students where id = v_sid for update;

  -- profile details: short text only, no markup characters; the photo must be a small picture
  if d ? 'pf' then
    if jsonb_typeof(d->'pf') = 'object' then
      pf := '{}'::jsonb;
      foreach k in array array['name', 'email', 'phone', 'school', 'city', 'cls', 'exam', 'about'] loop
        s := left(btrim(regexp_replace(coalesce(d->'pf'->>k, ''), '[<>"`]', '', 'g')),
                  case k when 'about' then 300 when 'email' then 120 when 'school' then 100 else 60 end);
        if s <> '' then pf := pf || jsonb_build_object(k, s); end if;
      end loop;
      s := coalesce(d->'pf'->>'photo', '');
      if length(s) <= 120000 and s ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then
        pf := pf || jsonb_build_object('photo', s);
      end if;
      cur := cur || jsonb_build_object('pf', pf);
    elsif jsonb_typeof(d->'pf') = 'null' then
      cur := cur - 'pf';
    end if;
  end if;

  -- exam countdown: a name, an ISO date, when it was set and which units to show
  if d ? 'cd' then
    if jsonb_typeof(d->'cd') = 'object' then
      s := left(btrim(regexp_replace(coalesce(d->'cd'->>'name', ''), '[<>"`]', '', 'g')), 60);
      if s <> '' and coalesce(d->'cd'->>'date', '') ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' then
        -- only the six known units, once each, in the app's order
        u := coalesce((select jsonb_agg(t.unit order by t.ord)
                         from unnest(array['months', 'weeks', 'days', 'hours', 'minutes', 'seconds']) with ordinality as t(unit, ord)
                        where t.unit in (select jsonb_array_elements_text(
                                case when jsonb_typeof(d->'cd'->'units') = 'array' then d->'cd'->'units' else '[]'::jsonb end))),
                      '["days","hours","minutes"]'::jsonb);
        cd := jsonb_build_object('name', s, 'date', d->'cd'->>'date', 'units', u);
        if coalesce(d->'cd'->>'start', '') ~ '^\d{10,14}$' then cd := cd || jsonb_build_object('start', (d->'cd'->>'start')::bigint); end if;
        cur := (cur - 'cdgone') || jsonb_build_object('cd', cd);
      end if;
    elsif jsonb_typeof(d->'cd') = 'null' then
      cur := (cur - 'cd') || jsonb_build_object('cdgone', true);
    end if;
  end if;

  -- study tracker (v66): the whole plan, rebuilt clean; null clears it ("Delete everything")
  if d ? 'trk' then
    if jsonb_typeof(d->'trk') = 'null' then
      cur := cur - 'trk';
    else
      if length((d->'trk')::text) > 150000 then return jsonb_build_object('ok', false, 'error', 'too_big'); end if;
      tr := cbt_private.keep_trk(d->'trk');
      if tr is null then return jsonb_build_object('ok', false, 'error', 'trk'); end if;
      cur := cur || jsonb_build_object('trk', tr);
    end if;
    -- when it was changed on the phone (ms); never in the future
    cur := cur || jsonb_build_object('trkat', case when coalesce(d->>'trkat', '') ~ '^\d{10,14}$'
                    then least((d->>'trkat')::bigint, (extract(epoch from now()) * 1000)::bigint) else (extract(epoch from now()) * 1000)::bigint end);
  end if;
  if d ? 'trkd' then
    if jsonb_typeof(d->'trkd') = 'null' then cur := cur - 'trkd';
    else cur := cur || jsonb_build_object('trkd', cbt_private.keep_trkd(d->'trkd')); end if;
  end if;

  if length(cur::text) > 400000 then return jsonb_build_object('ok', false, 'error', 'too_big'); end if;
  update cbt_private.students set keep = cur where id = v_sid;
  return jsonb_build_object('ok', true);
end $function$;
revoke all on function public.cbt_keep(text, text, text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_keep(text, text, text, text, jsonb) to anon;

CREATE OR REPLACE FUNCTION public.cbt_request_access(p_name text, p_mobile text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare
  m text := cbt_private.norm_mobile(p_mobile);
  n text := left(btrim(regexp_replace(regexp_replace(coalesce(p_name,''),'[<>"`]','','g'),'\s+',' ','g')),60);
  s record;
  h json := coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json);
  v_raw text := btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), ''));
  v_ip text := case when v_raw = '' then '' else md5('cbt-access|' || v_raw) end;
begin
  if length(n) < 2 then return jsonb_build_object('ok',false,'error','name'); end if;
  if m !~ '^[0-9]{10}$' then return jsonb_build_object('ok',false,'error','mobile'); end if;
  select * into s from students where mobile = m;
  -- v45: the same answer whether or not the number already has an account (or was rejected), so nobody can use
  -- this form to find out who studies here
  if found or exists (select 1 from request_blocks where mobile = m) then return jsonb_build_object('ok',true,'status','received'); end if;
  -- v115 (P-02): 5 an hour AND 10 a day per address; the cap for everyone counts one day, not seven
  if (select count(*) from students where status = 'pending' and created_at > now() - interval '24 hours') >= 1000
     or (v_ip <> '' and (select count(*) from access_requests where ip = v_ip and created_at > now() - interval '1 hour') >= 5)
     or (v_ip <> '' and (select count(*) from access_requests where ip = v_ip and created_at > now() - interval '24 hours') >= 10) then
    return jsonb_build_object('ok',false,'error','busy');
  end if;
  insert into students(name,mobile,status) values (n,m,'pending') on conflict do nothing;   -- v139: two taps at once
  insert into access_requests(ip) values (v_ip);
  return jsonb_build_object('ok',true,'status','received');
end $function$;
revoke all on function public.cbt_request_access(text, text) from public, authenticated;
grant execute on function public.cbt_request_access(text, text) to anon;

-- ---------- 8) notification addresses (from v83) ----------
CREATE OR REPLACE FUNCTION public.cbt_push_save(p_mobile text, p_code text, p_device text, p_sub jsonb DEFAULT NULL::jsonb, p_on boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a jsonb; v_ep text; v_on boolean := coalesce(p_on, true);
        v_m text := cbt_private.norm_mobile(p_mobile);
        v_auth text := left(coalesce(p_sub#>>'{keys,auth}', ''), 100);
        v_k text := rtrim(translate(left(coalesce(p_sub#>>'{keys,auth}', ''), 100), '+/', '-_'), '=');
begin
  a := (public.cbt_notice(p_mobile => p_mobile, p_code => p_code, p_device => p_device))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  v_ep := left(coalesce(p_sub->>'endpoint', ''), 1000);
  -- v45: only the real push services (Google, Mozilla, Apple, Microsoft): the server never posts to any other address
  if v_ep !~ '^https://' or (v_on and v_ep !~* '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/') then return jsonb_build_object('ok', false, 'error', 'sub'); end if;
  if not v_on then
    -- v83: only this student's own link, or a link whose secret key came with the request
    delete from public.cbt_push_subs s where s.endpoint = v_ep
       and (s.mobile = v_m
            or (v_k <> '' and rtrim(translate(s.auth, '+/', '-_'), '=') = v_k));
    return jsonb_build_object('ok', true);
  end if;
  if coalesce(p_sub#>>'{keys,p256dh}', '') = '' or v_k = '' then
    return jsonb_build_object('ok', false, 'error', 'sub');
  end if;
  insert into public.cbt_push_subs as s (endpoint, mobile, p256dh, auth)
  values (v_ep, v_m, left(p_sub#>>'{keys,p256dh}', 200), v_auth)
  on conflict (endpoint) do update set mobile = excluded.mobile, p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now()
   -- v83: a link already saved moves only for its own student, or for the phone that has its secret key
   where s.mobile = excluded.mobile
      or rtrim(translate(s.auth, '+/', '-_'), '=') = rtrim(translate(excluded.auth, '+/', '-_'), '=');
  if not found then return jsonb_build_object('ok', false, 'error', 'taken'); end if;
  -- v139: at most 10 phones / browsers per student (the newest); without a limit one account could fill the table
  delete from public.cbt_push_subs s where s.mobile = v_m and s.endpoint <> v_ep and s.endpoint not in
    (select n.endpoint from public.cbt_push_subs n where n.mobile = v_m and n.endpoint <> v_ep order by n.seen_at desc nulls last limit 9);
  return jsonb_build_object('ok', true);
end;
$function$;
revoke all on function public.cbt_push_save(text, text, text, jsonb, boolean) from public, authenticated;
grant execute on function public.cbt_push_save(text, text, text, jsonb, boolean) to anon;

-- ---------- 9a) is the result of a test out? (called once per question: look the test up by its id, not by its text) ----------
create or replace function cbt_private.res_visible(p_test text) returns boolean
language sql stable security definer set search_path = cbt_private, pg_temp as $$
  select not exists(select 1 from tests t
                     where t.id = case when p_test ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p_test::uuid end
                       and coalesce(t.result_at, t.closes_at) > now_ms())
$$;
revoke all on function cbt_private.res_visible(text) from public, anon, authenticated;

-- ---------- 9b) ranks of a test: the key and the sections are read once, not three times per student ----------
create or replace function cbt_private.test_ranks(p_test uuid)
returns table(o_student uuid, o_result uuid, o_rank bigint, o_score numeric, o_cheat boolean)
language sql stable security definer set search_path = cbt_private, pg_temp as $$
  with x as materialized (
         select max(q.cm) cm, max(q.wm) wm,
                array_agg(case when coalesce(q.v->>'answer', '') ~ '^[0-3]$' then (q.v->>'answer')::int end order by q.n) keys,
                array_agg(coalesce(q.v->>'sec', '') ~* '(bio|botany|zoology|जीव|वनस्पति|प्राणि)' order by q.n) isb,
                array_agg(coalesce(q.v->>'sec', '') ~* '(chem|रसायन)' order by q.n) isc,
                array_agg(coalesce(q.v->>'sec', '') ~* '(phy|भौतिक)' order by q.n) isp
           from (select t.correct_marks cm, t.wrong_marks wm, e.v, e.n
                   from tests t, jsonb_array_elements(case when jsonb_typeof(t.data) = 'array' then t.data else '[]'::jsonb end) with ordinality e(v, n)
                  where t.id = p_test) q),
       f1 as (select distinct on (rs.student_id) rs.* from results rs where rs.test_id = p_test
              order by rs.student_id, rs.created_at),
       b as (select f1.student_id, f1.id rid, f1.score sc, f1.wrong wr, f1.used_seconds us, f1.created_at ca,
                    exists (select 1 from public.cbt_cheat_flags f where f.student_id = f1.student_id and f.test_id = p_test::text) ch,
                    coalesce(m.bio, 0) bio, coalesce(m.chem, 0) chem, coalesce(m.phy, 0) phy
               from f1 cross join x
               left join lateral (
                 select sum(z.mk) filter (where z.b) bio, sum(z.mk) filter (where z.c) chem, sum(z.mk) filter (where z.p) phy
                   from (select case when x.keys[a.i] = a.o then x.cm else -x.wm end mk, x.isb[a.i] b, x.isc[a.i] c, x.isp[a.i] p
                           from (select e.key::int + 1 i, e.value::int o
                                   from jsonb_each_text(case when jsonb_typeof(f1.answers) = 'object' then f1.answers else '{}'::jsonb end) e
                                  where e.key ~ '^(0|[1-9][0-9]{0,3})$' and e.value ~ '^[0-3]$') a
                          where x.keys[a.i] is not null) z) m on true
              where not f1.late and exists (select 1 from tests t where t.id = p_test))   -- v86: the FIRST attempt counts whenever it was taken (live or days later); only a late submit does not
  select b.student_id, b.rid,
         row_number() over (order by b.ch, b.sc desc, b.wr asc, b.bio desc, b.chem desc, b.phy desc, b.us asc, b.ca asc, b.rid),
         b.sc, b.ch
    from b
$$;
revoke all on function cbt_private.test_ranks(uuid) from public, anon, authenticated;

-- ---------- 9c) mistakes (from v92) ----------
CREATE OR REPLACE FUNCTION public.cbt_mistakes(p_mobile text, p_code text, p_device text, p_offset integer, p_limit integer, p_kind text, p_sec text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; sid uuid; v_open uuid[]; items jsonb; cnt jsonb; fcount int;
        lim int := least(greatest(coalesce(p_limit,15),1),30); off int := least(greatest(coalesce(p_offset,0),0),100000);
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;

  -- v139: the notebook is read once (it was built three times, and the result time was looked up for every question)
  v_open := array(select x.test_id from (select distinct r.test_id from results r where r.student_id = sid and r.test_id is not null) x
                   where res_visible(x.test_id::text));
  with m as materialized (select * from mistake_rows(sid) z where z.test_id = any(v_open)),
       f as (select * from m where (p_kind is null or p_kind in ('','all') or m.kind = p_kind) and (p_sec is null or p_sec = '' or m.sec = p_sec))
  select jsonb_build_object(
      'wrong', (select count(*) from m where kind = 'wrong'),
      'skipped', (select count(*) from m where kind = 'skipped'),
      'secs', (select coalesce(jsonb_agg(jsonb_build_object('sec',z.sec,'n',z.n) order by z.sec),'[]'::jsonb)
               from (select sec, count(*) n from m group by sec) z),
      'mastered', (select count(*) from mistake_done where student_id = sid)),
    (select count(*) from f),
    (select coalesce(jsonb_agg(jsonb_build_object('test_id',z.test_id,'title',z.title,'at',z.at,'qidx',z.qi,'kind',z.kind,'sec',z.sec,
      'q',z.v->'q','options',z.v->'options','answer',z.v->'answer','explanation',coalesce(z.v->'explanation','""'::jsonb),
      'img',z.v->'img','oimg',z.v->'oimg','eimg',z.v->'eimg','mine',z.ans,'time',z.tm) order by z.at desc, z.test_id, z.qi),'[]'::jsonb)
     from (select * from f order by at desc, test_id, qi offset off limit lim) z)
  into cnt, fcount, items;

  return jsonb_build_object('ok',true,'items',items_lang(sid, items),'counts',cnt,'offset',off,'more',fcount > off + lim);
end $function$;
revoke all on function public.cbt_mistakes(text, text, text, integer, integer, text, text) from public, authenticated;
grant execute on function public.cbt_mistakes(text, text, text, integer, integer, text, text) to anon;

-- ---------- 9d) analytics (from v30) ----------
CREATE OR REPLACE FUNCTION public.cbt_insights(p_mobile text, p_code text, p_device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; sid uuid; subj jsonb; tests_n int;
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;

  with latest as (
    select distinct on (rs.test_id) rs.* from results rs
    where rs.student_id = sid and rs.test_id is not null and res_visible(rs.test_id::text) order by rs.test_id, rs.created_at desc),
  q as (
    select coalesce(nullif(trim(e.v->>'sec'),''),'General') sec,
      case when (e.v->>'answer') ~ '^[0-3]$' then (e.v->>'answer')::int end key,
      case when (l.answers->>((e.n-1)::text)) ~ '^[0-3]$' then (l.answers->>((e.n-1)::text))::int end ans,
      case when (l.times->>((e.n-1)::text)) ~ '^[0-9]+$' then (l.times->>((e.n-1)::text))::int end tm
    from latest l join tests t on t.id = l.test_id, jsonb_array_elements(t.data) with ordinality as e(v,n))
  select coalesce(jsonb_agg(jsonb_build_object('sec',sec,'total',tot,'correct',c,'wrong',w,'skipped',s,'avg_time',tt) order by sec),'[]'::jsonb)
  into subj
  from (select sec, count(*) tot,
          count(*) filter (where ans is not null and key is not null and ans = key) c,
          count(*) filter (where ans is not null and key is not null and ans <> key) w,
          count(*) filter (where ans is null or key is null) s,
          round(avg(tm) filter (where tm is not null and tm > 0)) tt
        from q group by sec) z;

  select count(distinct test_id) into tests_n from results where student_id = sid and test_id is not null and res_visible(test_id::text);
  return jsonb_build_object('ok',true,'subjects',subj,'tests',tests_n,'mistakes',(select count(*) from mistake_rows(sid) m9 where m9.test_id in   -- v139: once per test
    (select x.test_id from (select distinct r.test_id from results r where r.student_id = sid and r.test_id is not null) x where res_visible(x.test_id::text))));
end $function$;
revoke all on function public.cbt_insights(text, text, text) from public, authenticated;
grant execute on function public.cbt_insights(text, text, text) to anon;

-- ---------- 9e) question bank: next questions (from v91) and own test (from v121) ----------
CREATE OR REPLACE FUNCTION public.cbt_qb_next(p_mobile text, p_code text, p_device text, p_f jsonb, p_skip jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; sid uuid; f jsonb := case when jsonb_typeof(p_f) = 'object' then p_f else '{}'::jsonb end; v_skip uuid[]; v_p jsonb; v_held text[]; v_all uuid[];
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  v_p := plan_use(sid, 'qb', false); if v_p is not null then return v_p; end if;   -- v91
  if not rate_ok(sid, 'qbn', 80) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;   -- 800 questions an hour
  v_skip := array(select v::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_skip) = 'array' then p_skip else '[]'::jsonb end) v
                   where v ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' limit 1000);
  -- v139: the tests whose result is not out, looked up once (it was once per question of the bank)
  v_held := array(select t.id::text from tests t where coalesce(t.result_at, t.closes_at) > now_ms());
  v_all := array(select b.id from qbank b where b.active and qb_tags(b, f) and coalesce(substring(b.src from '^test:([0-9a-f-]{36}):'), '') <> all (v_held));
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(qb_open(x)) from (
      select b.* from qbank b
       where b.id in (select unnest(v_all) except select unnest(v_skip))
       order by exists (select 1 from qb_log l where l.student_id = sid and l.qid = b.id), random()
       limit 10) x), '[]'::jsonb),
    'total', cardinality(v_all));
end $function$;
revoke all on function public.cbt_qb_next(text, text, text, jsonb, jsonb) from public, authenticated;
grant execute on function public.cbt_qb_next(text, text, text, jsonb, jsonb) to anon;

CREATE OR REPLACE FUNCTION public.cbt_gen_create(p_mobile text, p_code text, p_device text, p_d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare
  a jsonb; sid uuid; d jsonb := case when jsonb_typeof(p_d) = 'object' then p_d else '{}'::jsonb end;
  f jsonb; v_n int; v_dur int; v_plus numeric; v_minus numeric; v_at bigint; v_now bigint := now_ms(); v_ids uuid[];
  v_title text; v_ord text; g gen_tests%rowtype; v_id uuid; v_p jsonb; v_held text[];
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if (select count(*) from gen_tests where student_id = sid and submitted_at is null) >= 30 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  if not rate_ok(sid, 'qbg', 20) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  -- v115 (P-05): at most 60 new tests a day per student
  if (select count(*) from gen_tests where student_id = sid and created_at > now() - interval '24 hours') >= 60 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  v_at := case when d->>'at' ~ '^\d{10,15}$' then (d->>'at')::bigint else v_now end;
  if v_at < v_now then v_at := v_now; end if;
  if v_at > v_now + 180::bigint * 86400000 then return jsonb_build_object('ok', false, 'error', 'bad_time'); end if;

  if d ? 'copy' then   -- retake: same questions and settings, new attempt
    v_p := plan_use(sid, 'gen', false);   -- v91: a retake is not counted
    if v_p is not null and (v_p->>'lim')::int = 0 then return v_p; end if;
    select * into g from gen_tests where id = case when d->>'copy' ~ '^[0-9a-f-]{36}$' then (d->>'copy')::uuid end and student_id = sid;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    -- v121: a retake leaves out questions that are held now (their live test's result is not out)
    v_ids := array(select u.id from unnest(g.qids) with ordinality u(id, o) join qbank b on b.id = u.id where qb_src_open(b.src) order by u.o);
    if cardinality(v_ids) = 0 then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
    insert into gen_tests (student_id, title, qids, duration, plus, minus, opts, starts_at)
    values (sid, left(regexp_replace(g.title, ' \(retake( \d+)?\)$', '') || ' (retake)', 80), v_ids, g.duration, g.plus, g.minus, g.opts, v_at)
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'n', cardinality(v_ids));
  end if;

  f := case when jsonb_typeof(d->'f') = 'object' then d->'f' else '{}'::jsonb end;
  v_n := case when d->>'n' ~ '^\d{1,3}$' then (d->>'n')::int end;
  v_dur := case when d->>'dur' ~ '^\d{1,3}$' then (d->>'dur')::int end;
  if v_n is null or v_n not between 5 and 200 or v_dur is null or v_dur not between 5 and 360 then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;
  v_plus := case when d->>'plus' in ('1', '2', '3', '4') then (d->>'plus')::numeric else 4 end;
  v_minus := case when d->>'minus' in ('0', '0.25', '0.5', '1') then (d->>'minus')::numeric else 1 end;
  v_ord := case when d->>'order' = 'subject' then 'subject' else 'mix' end;
  v_title := left(btrim(regexp_replace(coalesce(d->>'title', ''), '[\x00-\x1f<>]', '', 'g')), 80);
  if v_title = '' then v_title := 'My test'; end if;

  v_p := plan_use(sid, 'gen', false); if v_p is not null then return v_p; end if;   -- v91 (counted once the test is made)
  -- v139: the tests whose result is not out, looked up once (it was once per question of the bank)
  v_held := array(select t.id::text from tests t where coalesce(t.result_at, t.closes_at) > now_ms());
  -- an even share of every subject, then of every chapter (round-robin), questions not practised first
  select array_agg(id order by case when v_ord = 'subject' then subject end, ord2) into v_ids from (
    select id, subject, random() ord2 from (
      select b.id, b.subject,
             row_number() over (partition by b.subject order by rn_c, seen, random()) rn_s
        from (select b.*, row_number() over (partition by b.subject, b.chapter order by random()) rn_c,
                     exists (select 1 from qb_log l where l.student_id = sid and l.qid = b.id) seen
                from qbank b where b.active and qb_tags(b, f) and coalesce(substring(b.src from '^test:([0-9a-f-]{36}):'), '') <> all (v_held)) b) x
     order by rn_s, random() limit v_n) y;
  if v_ids is null or cardinality(v_ids) = 0 then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  v_p := plan_use(sid, 'gen', true); if v_p is not null then return v_p; end if;   -- v91
  insert into gen_tests (student_id, title, qids, duration, plus, minus, opts, starts_at)
  values (sid, v_title, v_ids, v_dur, v_plus, v_minus,
          jsonb_build_object('f', f, 'order', v_ord, 'want', v_n), v_at)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'n', cardinality(v_ids), 'want', v_n);
end $function$;
revoke all on function public.cbt_gen_create(text, text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_gen_create(text, text, text, jsonb) to anon;

-- ---------- 10) bad input gets a safe answer: tracker days (from v66) and PYQ practice (from v93) ----------
-- tasks ticked per day: 'yyyy-m-d' -> 0..999, the newest 400 days; a day that does not exist (month 13, 31 June) is left out
create or replace function cbt_private.keep_trkd(t jsonb) returns jsonb
language sql immutable set search_path = cbt_private, public, pg_temp as $$
  select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from (
    select d.key, least(999, greatest(0, (d.value #>> '{}')::int)) as val
      from jsonb_each(case when jsonb_typeof(t) = 'object' then t else '{}'::jsonb end) d
     where d.key ~ '^\d{4}-((0?[1-9]|1[0-2])-(0?[1-9]|1\d|2\d)|(0?[13-9]|1[0-2])-30|(0?[13578]|1[02])-31)$'
       and jsonb_typeof(d.value) = 'number' and (d.value #>> '{}') ~ '^\d{1,3}$'
     order by string_to_array(d.key, '-')::int[] desc limit 400) x
$$;
revoke all on function cbt_private.keep_trkd(jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cbt_pyq_practice(p_mobile text, p_code text, p_device text, p_f jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; sid uuid; f jsonb := case when jsonb_typeof(p_f) = 'object' then p_f else '{}'::jsonb end;
        v_exam text := coalesce(nullif(f->>'exam', ''), 'NEET'); v_n int; v_open boolean; v_ch text[]; v_tp text[]; v_mode text := coalesce(f->>'mode', 'all');
        v_y0 int; v_y1 int; v_items jsonb;
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if not rate_ok(sid, 'pyqp', 60) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  -- v139: a value that is not a whole number counts as not given (it was a database error)
  v_n := least(greatest(coalesce(case when f->>'n' ~ '^-?\d{1,9}$' then (f->>'n')::int end, 20), 1), 90);
  v_y0 := case when f->>'y0' ~ '^-?\d{1,9}$' then (f->>'y0')::int end; v_y1 := case when f->>'y1' ~ '^-?\d{1,9}$' then (f->>'y1')::int end;
  select array_agg(x) into v_ch from jsonb_array_elements_text(case when jsonb_typeof(f->'chapters') = 'array' then f->'chapters' else '[]'::jsonb end) x;
  select array_agg(x) into v_tp from jsonb_array_elements_text(case when jsonb_typeof(f->'topics') = 'array' then f->'topics' else '[]'::jsonb end) x;
  if v_mode not in ('all', 'new', 'wrong', 'weak', 'bm') then v_mode := 'all'; end if;
  v_open := plan_use(sid, 'pyq', false) is null;
  if v_open then perform plan_use(sid, 'pyq', true); end if;   -- one practice set = one use (counted, never refused here)
  select coalesce(jsonb_agg(pyq_item(p)), '[]'::jsonb) into v_items from public.cbt_pyq p where p.id in (
    select p.id from public.cbt_pyq p
      left join pyq_progress g on g.student_id = sid and g.qid = p.id
     where p.exam = v_exam
       and (coalesce(f->>'subject', '') = '' or p.subject = f->>'subject')
       and (v_ch is null or p.chapter = any(v_ch))
       and (v_tp is null or p.topic = any(v_tp))
       and (v_y0 is null or p.year >= v_y0) and (v_y1 is null or p.year <= v_y1)
       and (coalesce(f->>'diff', '') = '' or p.difficulty = f->>'diff')
       and (coalesce(f->>'qtype', '') = '' or p.qtype = f->>'qtype')
       and (lower(coalesce(f->>'rep', '')) not in ('true', 't', '1', 'yes', 'y', 'on') or (p.rkey <> '' and exists (select 1 from public.cbt_pyq r where r.exam = p.exam and r.rkey = p.rkey and r.paper <> p.paper)))
       and p.answer between 0 and 3 and jsonb_array_length(p.options) >= 2
       and (v_open or exists (select 1 from pyq_free fr where fr.exam = p.exam and fr.chapter = p.chapter))
       and case v_mode when 'new' then g.choice is null
                       when 'wrong' then g.ok is false
                       when 'bm' then coalesce(g.bm, false) or coalesce(g.rev, false)
                       when 'weak' then p.chapter in (select chapter from pyq_progress w where w.student_id = sid and w.exam = v_exam and w.choice is not null
                                                       group by chapter having count(*) >= 3 and avg(case when w.ok then 1.0 else 0 end) < 0.6)
                       else true end
     order by random() limit v_n);
  return jsonb_build_object('ok', true, 'items', v_items, 'limited', not v_open);
end $function$;
revoke all on function public.cbt_pyq_practice(text, text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_pyq_practice(text, text, text, jsonb) to anon;

-- ---------- 11) alerts: not for a hidden test; a result alert waits as long as the result does ----------
-- hidden = the test, its series or its folder is switched off (as in cbt_catalog). The alert stays: shown again in time, it is sent.
create or replace function cbt_private.test_hidden(p_test text) returns boolean
language sql stable security definer set search_path = cbt_private, pg_temp as $$
  select exists (select 1 from tests t left join series s on s.id = t.series_id left join folders f on f.id = t.folder_id
                  where t.id::text = p_test and (t.active is not true or s.active is false or f.active is false))
$$;
revoke all on function cbt_private.test_hidden(text) from public, anon, authenticated;

create or replace function public.cbt_alerts_claim(p_limit int default 100)   -- from v36
returns table (mobile text, test_id text, title text, opens_at timestamptz)
language sql volatile security definer set search_path = public, pg_temp as $$
  update public.cbt_test_alerts a set sent_at = now()
   where (a.mobile, a.test_id) in (
           select b.mobile, b.test_id from public.cbt_test_alerts b
            where b.sent_at is null and b.opens_at <= now() and b.opens_at >= now() - interval '6 hours'
              and not cbt_private.test_hidden(b.test_id)   -- v139
            order by b.opens_at
            limit least(greatest(coalesce(p_limit, 100), 1), 300)
            for update skip locked)
  returning a.mobile, a.test_id, a.title, a.opens_at
$$;
revoke all on function public.cbt_alerts_claim(int) from public, anon, authenticated;
grant execute on function public.cbt_alerts_claim(int) to service_role;

-- old result alerts: sent ones go after 7 days; unsent ones only when their result is not (or no longer) waiting to be sent
create or replace function cbt_private.result_alerts_clean() returns void
language sql volatile security definer set search_path = cbt_private, pg_temp as $$
  delete from public.cbt_result_alerts a
   where (a.sent_at is not null and a.sent_at < now() - interval '7 days')
      or (a.sent_at is null and a.created_at < now() - interval '14 days'
          and not exists (select 1 from tests t where t.id::text = a.test_id and coalesce(t.result_at, t.closes_at) >= now_ms() - 21600000))
$$;
revoke all on function cbt_private.result_alerts_clean() from public, anon, authenticated;

create or replace function public.cbt_result_alerts_claim(p_limit int default 100)   -- from v79
returns table (mobile text, test_id text, title text)
language sql volatile security definer set search_path = public, pg_temp as $$
  select cbt_private.result_alerts_clean();   -- v139
  update public.cbt_result_alerts a set sent_at = now()
   where (a.mobile, a.test_id) in (
           select b.mobile, b.test_id from public.cbt_result_alerts b
             join cbt_private.tests t on t.id::text = b.test_id
            where b.sent_at is null and not t.practice
              and coalesce(t.result_at, t.closes_at) <= cbt_private.now_ms()
              and coalesce(t.result_at, t.closes_at) >= cbt_private.now_ms() - 21600000
            order by coalesce(t.result_at, t.closes_at)
            limit least(greatest(coalesce(p_limit, 100), 1), 300)
            for update of b skip locked)
  returning a.mobile, a.test_id, (select left(tt.title, 120) from cbt_private.tests tt where tt.id::text = a.test_id)
$$;
revoke all on function public.cbt_result_alerts_claim(int) from public, anon, authenticated;
grant execute on function public.cbt_result_alerts_claim(int) to service_role;

-- the minute timer (from v116)
create or replace function cbt_private.alerts_tick() returns int language plpgsql security definer
set search_path = cbt_private, public, pg_temp as $$
declare n_live int; n_res int; w int; i int;
begin
  -- the same conditions as cbt_alerts_claim and cbt_result_alerts_claim (above)
  select count(*) into n_live from public.cbt_test_alerts b
   where b.sent_at is null and b.opens_at <= now() and b.opens_at >= now() - interval '6 hours'
     and not cbt_private.test_hidden(b.test_id);   -- v139
  select count(*) into n_res from public.cbt_result_alerts b join cbt_private.tests t on t.id::text = b.test_id
   where b.sent_at is null and not t.practice
     and coalesce(t.result_at, t.closes_at) <= cbt_private.now_ms()
     and coalesce(t.result_at, t.closes_at) >= cbt_private.now_ms() - 21600000;
  -- clean-up that send-push did every minute: now once an hour
  if extract(minute from now()) = 7 then
    delete from public.cbt_test_alerts where opens_at < now() - interval '7 days';
    perform cbt_private.result_alerts_clean();   -- v139
  end if;
  if n_live + n_res = 0 then return 0; end if;
  -- send-push takes up to 100 alerts per worker per minute
  w := least(4, greatest(1, ceil(greatest(n_live, n_res) / 100.0)::int));
  for i in 1 .. w loop
    perform net.http_post(
      url     := 'https://klvvhbqkhbdzysgpykpr.supabase.co/functions/v1/Send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_pt-b8kuOOsxyyAz277qsNA_q6e8D2G3',
                                    'x-cron-key', coalesce((select value from cbt_private.settings where key = 'cron_key'), '')),
      body    := jsonb_build_object('mode', 'due', 'w', i));
  end loop;
  return w;
end $$;
revoke all on function cbt_private.alerts_tick() from public, anon, authenticated;

-- ---------- 12) a deletion request follows the student's new number ----------
-- (The number on old REVIEWS stays as it was: v112 keeps a review as it was written.)
create or replace function cbt_private.delreq_mobile() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
begin
  update delete_requests set mobile = new.mobile where student_id = new.id and mobile = old.mobile;
  return null;
end $$;
revoke all on function cbt_private.delreq_mobile() from public, anon, authenticated;
drop trigger if exists delreq_mobile on cbt_private.students;
create trigger delreq_mobile after update of mobile on cbt_private.students
  for each row when (new.mobile is distinct from old.mobile) execute function cbt_private.delreq_mobile();
-- open requests of students whose number changed before
update cbt_private.delete_requests d set mobile = s.mobile from cbt_private.students s
 where s.id = d.student_id and d.status = 'pending' and d.mobile is distinct from s.mobile;

-- ---------- 13) indexes for links between tables (deleting a student, test, series or question looked through the whole table) ----------
create index if not exists delete_requests_student on cbt_private.delete_requests (student_id);
create index if not exists pyq_reports_qid on cbt_private.pyq_reports (qid);
create index if not exists pyq_reports_student on cbt_private.pyq_reports (student_id);
create index if not exists qotd_ans_qotd on cbt_private.qotd_ans (qotd_id);
create index if not exists doubts_test on cbt_private.doubts (test_id);
create index if not exists doubts_series on cbt_private.doubts (series_id);

notify pgrst, 'reload schema';
select 'v139 installed: student side fixes' as status;
