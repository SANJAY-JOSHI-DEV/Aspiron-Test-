-- =====================================================================================================
-- v155: launch hardening (audit 2026-12-30). Run once, after v154. Safe to run again.
-- Run it AGAIN after re-running v13, v31, v34, v42, v45, v53, v76, v81, v86, v95, v107, v115, v116, v126, v131, v132 or v143.
--   1. IPv6: every limit counts the whole /64 network as one address (one person holds billions of IPv6 addresses)
--   2. sign-in: a waiting student is not told apart from an unknown number (A26-04)
--   3. one attempt, one phone: cbt_submit checks the phone again (v107)
--   4. pictures: the old full lists are closed; the other picture / PDF calls have a limit in bytes;
--      a list, test or review that did not change is not sent to the same phone again (cbt_lite, p_have)
--   5. caps for everyone together, so nobody can fill the database
--   6. longer order codes; the name on "Notify me" and the refer lookup cannot be misused
--   7. the ranks of a test are kept, not worked out again for every student who looks
--   8. one signed-in student cannot fill the database (My mistakes marks, notification phones)
-- =====================================================================================================

-- ---------- 1. IPv6 ----------
create or replace function cbt_private.ip_net(p text) returns text language plpgsql immutable set search_path = pg_temp as $$
declare a inet; m text[];
begin
  if coalesce(p, '') !~ ':' then return coalesce(p, ''); end if;
  m := regexp_match(p, '^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$', 'i');   -- an IPv4 address written as IPv6
  if m is not null then return m[1]; end if;
  a := p::inet;
  return host(network(set_masklen(a, 64)));
exception when others then return left(p, 60);
end $$;
revoke all on function cbt_private.ip_net(text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION cbt_private.adm_raw_ip()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'cbt_private', 'public', 'pg_temp'
AS $function$
  select cbt_private.ip_net(btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), '')))
    from (select cbt_private.adm_hd() h) x
$function$;

CREATE OR REPLACE FUNCTION public.cbt_store_ip()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when v = '' then '' else encode(sha256(convert_to(
           coalesce((select value from cbt_private.settings where key = 'ip_key'), '') || '|store|' || v, 'UTF8')), 'hex') end
  from (select cbt_private.ip_net(btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), ''))) v
          from (select coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json) h) x) y
$function$;

CREATE OR REPLACE FUNCTION cbt_private.book_ip()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_temp'
AS $function$
  select case when v = '' then '' else md5('cbt-store|' || v) end
    from (select cbt_private.ip_net(btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), ''))) v
            from (select coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json) h) a) b
$function$;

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
  v_raw text := cbt_private.ip_net(btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), '')));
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
  insert into students(name,mobile,status) values (n,m,'pending');
  insert into access_requests(ip) values (v_ip);
  return jsonb_build_object('ok',true,'status','received');
end $function$;

-- ---------- 2. sign-in ----------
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

-- ---------- 3. one attempt, one phone ----------
-- ---------- cbt_submit: only from the device that started the attempt (the rest of v81 is unchanged) ----------
-- Wrapper: the other device gets "running_elsewhere" before anything is graded. The original body is kept
-- as cbt_private.cbt_submit__v81 so grading and limits stay exactly as they were.
do $$ begin
  if to_regprocedure('cbt_private.cbt_submit__v81(text,text,text,uuid,jsonb,text)') is null then
    alter function public.cbt_submit(text, text, text, uuid, jsonb, text) rename to cbt_submit__v81_tmp;
    execute 'alter function public.cbt_submit__v81_tmp(text,text,text,uuid,jsonb,text) set schema cbt_private';
    execute 'alter function cbt_private.cbt_submit__v81_tmp(text,text,text,uuid,jsonb,text) rename to cbt_submit__v81';
  end if;
end $$;

create or replace function public.cbt_submit(p_mobile text, p_code text, p_device text, p_test uuid, p_answers jsonb, p_client_id text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; od text;
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  select device into od from sessions where student_id = sid and test_id = p_test and not submitted limit 1;
  if od is not null and od <> '' and od <> p_device then
    return jsonb_build_object('ok',false,'error','running_elsewhere');
  end if;
  return cbt_private.cbt_submit__v81(p_mobile,p_code,p_device,p_test,p_answers,p_client_id);
end $$;
revoke all on function public.cbt_submit(text, text, text, uuid, jsonb, text) from public, authenticated;
grant execute on function public.cbt_submit(text, text, text, uuid, jsonb, text) to anon;
revoke all on function cbt_private.cbt_submit__v81(text, text, text, uuid, jsonb, text) from public, anon, authenticated;

-- ---------- 4. pictures ----------
-- The app uses the light lists (cbt_store_lite ...); these send every picture inside one answer, to anyone.
revoke all on function public.cbt_store(), public.cbt_banners(), public.cbt_store_look(), public.cbt_store_reviews() from public, anon, authenticated;

create table if not exists cbt_private.pic_use (k text primary key, bytes bigint not null default 0, at timestamptz not null default now());
alter table cbt_private.pic_use enable row level security;
revoke all on cbt_private.pic_use from public, anon, authenticated;

-- 60 MB an hour for one address, 150 MB a day for everyone (Supabase Free: 5 GB a month). The pictures normally come from
-- Cloudflare, so a student does not meet this; the test itself (cbt_start) is not counted here.
create or replace function cbt_private.pic_ok(p_bytes bigint) returns boolean
language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_ip text := public.cbt_store_ip(); n bigint := greatest(coalesce(p_bytes, 0), 0);
        kd text := 'day ' || to_char(now() at time zone 'utc', 'YYYY-MM-DD'); kh text;
begin
  if v_ip <> '' then
    kh := 'ip ' || to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24') || ' ' || v_ip;
    if coalesce((select bytes from pic_use where k = kh), 0) + n > 60000000 then return false; end if;
  end if;
  if coalesce((select bytes from pic_use where k = kd), 0) + n > 150000000 then return false; end if;
  if kh is not null then
    insert into pic_use as u (k, bytes) values (kh, n) on conflict (k) do update set bytes = u.bytes + n;
  end if;
  insert into pic_use as u (k, bytes) values (kd, n) on conflict (k) do update set bytes = u.bytes + n;
  if random() < 0.01 then delete from pic_use where at < now() - interval '2 days'; end if;
  return true;
end $$;
revoke all on function cbt_private.pic_ok(bigint) from public, anon, authenticated;

-- one picture; with p_v only that exact version is sent (the Worker asked for the whole picture even for a made-up version)
create or replace function cbt_private.media_raw(p_kind text, p_id text, p_v text) returns jsonb
language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v text;
begin
  if p_kind in ('store', 'banner', 'review') and coalesce(p_id, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'error', 'id');
  end if;
  if p_kind = 'store' then
    select image into v from public.cbt_store_items where id = p_id::uuid and active;
  elsif p_kind = 'banner' then
    select image into v from public.cbt_banners where id = p_id::uuid and active;
  elsif p_kind = 'review' then
    select photo into v from public.cbt_reviews where id = p_id::uuid and status = 'shown';
  elsif p_kind = 'poster' then
    select poster into v from cbt_private.store_look where id = 1;
  else
    return jsonb_build_object('ok', false, 'error', 'kind');
  end if;
  if coalesce(v, '') not like 'data:image/%' or (p_v is not null and p_v is distinct from media_v(v)) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not pic_ok(octet_length(v)) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  return jsonb_build_object('ok', true, 'v', media_v(v), 'data', v);
end $$;
revoke all on function cbt_private.media_raw(text, text, text) from public, anon, authenticated;

create or replace function public.cbt_media(p_kind text, p_id text default ''::text) returns jsonb
language sql volatile security definer set search_path = cbt_private, public, pg_temp as $$
  select cbt_private.media_raw(p_kind, p_id, null)
$$;
create or replace function public.cbt_media_v(p_kind text, p_id text, p_v text) returns jsonb
language sql volatile security definer set search_path = cbt_private, public, pg_temp as $$
  select cbt_private.media_raw(p_kind, p_id, coalesce(p_v, ''))
$$;
revoke all on function public.cbt_media_v(text, text, text) from public, authenticated;
grant execute on function public.cbt_media_v(text, text, text) to anon;

create or replace function public.cbt_pic(p_h text) returns jsonb
language plpgsql volatile security definer set search_path = cbt_private, public, pg_temp as $$
declare v text;
begin
  if coalesce(p_h, '') ~ '^[0-9a-f]{32}$' then select data into v from cbt_pics.pics where h = p_h; end if;
  if v is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not pic_ok(octet_length(v)) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  return jsonb_build_object('ok', true, 'data', v);
end $$;

CREATE OR REPLACE FUNCTION cbt_private.store_schedule_raw(p_item uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(
    (select jsonb_build_object('ok', true, 'name', f.name, 'mime', f.mime, 'data', f.data)
       from public.cbt_store_files f join public.cbt_store_items i on i.id = f.item_id and i.active where f.item_id = p_item),
    (select jsonb_build_object('ok', true, 'name', s.title, 'mime', s.mime,
              'data', 'data:' || s.mime || ';base64,' || (select string_agg(p.data, '' order by p.n) from cbt_private.file_parts p where p.file_id = s.file))
       from cbt_private.store_series_schedule(p_item) s where coalesce(s.url, '') = ''),
    jsonb_build_object('ok', false, 'error', 'none'));
$function$;
revoke all on function cbt_private.store_schedule_raw(uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION cbt_private.store_demo_raw(p_item uuid, p_slot integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((select jsonb_build_object('ok', true, 'title', d.title, 'name', d.name, 'mime', d.mime, 'data', d.data)
    from public.cbt_store_demos d join public.cbt_store_items i on i.id = d.item_id and i.active
    where d.item_id = p_item and d.slot = p_slot and d.data <> ''), jsonb_build_object('ok', false, 'error', 'none'));
$function$;
revoke all on function cbt_private.store_demo_raw(uuid, integer) from public, anon, authenticated;

create or replace function public.cbt_store_schedule(p_item uuid) returns jsonb
language plpgsql volatile security definer set search_path = cbt_private, public, pg_temp as $$
declare r jsonb := store_schedule_raw(p_item);
begin
  if (r->>'ok')::boolean and not pic_ok(octet_length(r->>'data')) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  return r;
end $$;
create or replace function public.cbt_store_demo(p_item uuid, p_slot integer) returns jsonb
language plpgsql volatile security definer set search_path = cbt_private, public, pg_temp as $$
declare r jsonb := store_demo_raw(p_item, p_slot);
begin
  if (r->>'ok')::boolean and not pic_ok(octet_length(r->>'data')) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  return r;
end $$;

CREATE OR REPLACE FUNCTION public.cbt_lite(p_fn text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'public', 'pg_temp'
AS $function$
declare a jsonb := coalesce(p_args, '{}'::jsonb); m text := a->>'p_mobile'; c text := a->>'p_code'; v text := a->>'p_device'; r jsonb;
        k text; h text; pth text[]; hv jsonb := '{}'::jsonb;
begin
  case p_fn
    when 'cbt_catalog'        then r := public.cbt_catalog(m, c, v);
    when 'cbt_start'          then r := public.cbt_start(m, c, v, (a->>'p_test')::uuid);
    when 'cbt_review'         then r := public.cbt_review(m, c, v, (a->>'p_result')::uuid);
    when 'cbt_store_schedule' then r := cbt_private.store_schedule_raw((a->>'p_item')::uuid);
    when 'cbt_store_demo'     then r := cbt_private.store_demo_raw((a->>'p_item')::uuid, (a->>'p_slot')::int);
    when 'cbt_mistakes'       then r := public.cbt_mistakes(m, c, v, (a->>'p_offset')::int, (a->>'p_limit')::int, a->>'p_kind', a->>'p_sec');
    when 'cbt_bookmarks'      then r := public.cbt_bookmarks(m, c, v);
    when 'cbt_gen_result'     then r := public.cbt_gen_result(m, c, v, (a->>'p_id')::uuid);
    when 'cbt_cover'          then r := public.cbt_cover(m, c, v, (a->>'p_series')::uuid);
    when 'cbt_notice_img'     then r := public.cbt_notice_img(m, c, v, (a->>'p_id')::uuid);
    else return jsonb_build_object('ok', false, 'error', 'fn');
  end case;
  r := cbt_private.pics_out(r);
  -- v155: big parts the phone already has are not sent again. The phone sends the fingerprint of each part it keeps (p_have);
  -- a part with the same fingerprint is left out. The sign-in and every other check above ran first, as always.
  if jsonb_typeof(a->'p_have') = 'object' and r->>'ok' = 'true' then
    foreach k in array case p_fn when 'cbt_catalog' then array['series','folders','tests','results','pending','bookmarks']
                                 when 'cbt_start' then array['questions'] when 'cbt_review' then array['review'] else '{}'::text[] end loop
      pth := case when k = 'questions' then array['test','questions'] else array[k] end;
      if r #> pth is not null then
        h := md5((r #> pth)::text); hv := hv || jsonb_build_object(k, h);
        if a->'p_have'->>k = h then r := r #- pth; end if;
      end if;
    end loop;
    r := r || jsonb_build_object('hv', hv);
  end if;
  return r;
end $function$;

-- ---------- 5 + 6. caps, order codes, small leaks ----------
CREATE OR REPLACE FUNCTION public.cbt_store_order(p_item uuid, p_name text, p_mobile text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare it public.cbt_store_items; v_code text; i int := 0;
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
        v_ip text := public.cbt_store_ip();
begin
  if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  select * into it from public.cbt_store_items where id = p_item and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'item'); end if;
  if (v_ip <> '' and (select count(*) from public.cbt_store_orders where ip = v_ip and created_at > now() - interval '1 hour') >= 8)
     -- v115 (P-03): 5 an hour per number FROM ONE ADDRESS (so a stranger cannot block a buyer), 30 an hour per number in all
     or (select count(*) from public.cbt_store_orders where mobile = v_m and ip = v_ip and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.cbt_store_orders where mobile = v_m and created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.cbt_store_orders where created_at > now() - interval '1 hour') >= 2000 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  loop
    v_code := 'ASP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.cbt_store_orders where code = v_code) or i > 5; i := i + 1;
  end loop;
  insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, ip) values (v_code, it.id, it.title, it.price, v_n, v_m, v_ip);
  return jsonb_build_object('ok', true, 'code', v_code, 'amount', it.price, 'title', it.title);
end; $function$;

CREATE OR REPLACE FUNCTION public.cbt_store_enrol_free(p_item uuid, p_mobile text, p_auth text, p_device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'public', 'pg_temp'
AS $function$
declare a jsonb; sid uuid; it public.cbt_store_items; v_ser uuid; v_m text; v_nm text;
        v_code text; i int := 0;
begin
  a := auth(p_mobile, p_auth, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return jsonb_build_object('ok', false, 'error', 'signin'); end if;
  if public.cbt_store_too_many() then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  sid := (a->>'id')::uuid;
  select s.mobile, s.name into v_m, v_nm from students s where s.id = sid;

  -- the item: on sale, free, a test series (not a book), its series active and NOT already free for everybody
  select * into it from public.cbt_store_items where id = p_item and active;
  if not found or it.price <> 0 or not it.buy_on or coalesce(it.kind, 'series') <> 'series' or coalesce(it.series_id, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform public.cbt_store_wrong(); return jsonb_build_object('ok', false, 'error', 'item');
  end if;
  select sr.id into v_ser from series sr where sr.id = it.series_id::uuid and sr.active and not coalesce(sr.is_free, false);
  if v_ser is null then perform public.cbt_store_wrong(); return jsonb_build_object('ok', false, 'error', 'item'); end if;

  -- no audience check on purpose (owner, 17 Dec): ANY signed-in student (any exam, any class) may enrol in a free item
  -- by tapping Enrol free. The store's "Show for" only decides where the item is shown. Nobody gets it without enrolling.

  -- already enrolled (or given the series by the admin): nothing changes, no second order
  insert into series_access (student_id, series_id) values (sid, v_ser) on conflict do nothing;
  if not found then return jsonb_build_object('ok', true, 'already', true, 'series', v_ser); end if;

  loop
    v_code := 'ASP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.cbt_store_orders where code = v_code) or i > 5; i := i + 1;
  end loop;
  insert into public.cbt_store_orders (code, item_id, item_title, amount, list_price, name, mobile, status, payer, paid_at, ip)
  values (v_code, it.id, it.title, 0, 0, left(coalesce(v_nm, ''), 60), right(v_m, 10), 'paid', 'Free enrolment', now(), public.cbt_store_ip());
  return jsonb_build_object('ok', true, 'already', false, 'series', v_ser, 'code', v_code);
end $function$;

CREATE OR REPLACE FUNCTION public.cbt_store_notify(p_item uuid, p_name text, p_mobile text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare it public.cbt_store_items;
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
        v_ip text := public.cbt_store_ip();
begin
  if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  select * into it from public.cbt_store_items where id = p_item and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'item'); end if;
  if it.buy_on then return jsonb_build_object('ok', false, 'error', 'open'); end if;
  if exists (select 1 from public.cbt_store_notify where item_id = it.id and mobile = v_m) then
    -- v155: the first name stays (a stranger could change it)
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (v_ip <> '' and (select count(*) from public.cbt_store_notify where ip = v_ip and created_at > now() - interval '1 hour') >= 10)
     or (select count(*) from public.cbt_store_notify where created_at > now() - interval '1 hour') >= 1000 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  insert into public.cbt_store_notify (item_id, mobile, name, ip) values (it.id, v_m, v_n, v_ip);
  return jsonb_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.cbt_promo_lead(p_code text, p_name text, p_mobile text, p_course text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_c text := lower(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
        v_k text := left(lower(regexp_replace(coalesce(p_course, ''), '[^a-zA-Z]', '', 'g')), 10);
        v_ip text := public.cbt_store_ip();
begin
  if v_m !~ '^[6-9][0-9]{9}$' or length(v_n) < 2
     or not exists (select 1 from public.cbt_promo_links where code = v_c and active) then
    return jsonb_build_object('ok', true);
  end if;
  if exists (select 1 from public.cbt_promo_leads where code = v_c and mobile = v_m) then
    -- v115 (P-06): a repeat visit only refreshes the time (and fills an empty course); the first name stays
    update public.cbt_promo_leads set last_at = now(), course = case when course = '' then v_k else course end
     where code = v_c and mobile = v_m and last_at < now() - interval '1 minute';
    return jsonb_build_object('ok', true);
  end if;
  if (select count(*) from public.cbt_promo_leads where ip = v_ip and at > now() - interval '1 hour') >= 10
     or (select count(*) from public.cbt_promo_leads where at > now() - interval '1 hour') >= 2000 then   -- v155: a cap for everyone together
    return jsonb_build_object('ok', true);
  end if;
  insert into public.cbt_promo_leads (code, mobile, name, course, ip) values (v_c, v_m, v_n, v_k, v_ip)
  on conflict (code, mobile) do nothing;
  return jsonb_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.cbt_refer_me(p_mobile text, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'public', 'pg_temp'
AS $function$
declare v_m text := cbt_private.m10(p_mobile); v_ip text := public.cbt_store_ip();
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
begin
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  -- v155: asking about numbers again and again (who has a code?) stops after 20 unknown numbers an hour from one address
  if p_name is null and not exists (select 1 from cbt_private.refer_codes where mobile = v_m) then
    if public.cbt_store_too_many() then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
    perform public.cbt_store_wrong();
  end if;
  if p_name is not null and not exists (select 1 from cbt_private.refer_codes where mobile = v_m) then
    if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
    if v_ip <> '' and (select count(*) from cbt_private.refer_codes where ip = v_ip and created_at > now() - interval '1 hour') >= 30
       or (select count(*) from cbt_private.refer_codes where created_at > now() - interval '1 hour') >= 500 then   -- v155: a cap for everyone together
      return jsonb_build_object('ok', false, 'error', 'busy');
    end if;
    if cbt_private.refer_code_for(v_m, v_n, v_ip) is null then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  end if;
  return (select jsonb_build_object('ok', true, 'signin', true, 'code', (select code from cbt_private.refer_codes where mobile = v_m),
                                    'reward', s.reward, 'active', s.active, 'min_paid', s.min_paid)
            from cbt_private.refer_settings s where s.id = 1);
end $function$;

CREATE OR REPLACE FUNCTION cbt_private.sec_event(p_kind text, p_level text, p_who text DEFAULT ''::text, p_detail text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare n int; lim int := sec_limit(p_kind); v_ip text := ''; v_full text := ''; v_ua text := '';
begin
  -- v155: at most 300 rows of one kind an hour, so nobody can fill the database with alerts
  if (select count(*) from (select 1 from security_events where kind = left(p_kind, 40) and at > now() - interval '1 hour' limit 300) q) >= 300 then return; end if;
  begin
    v_ip := coalesce(adm_ip(), ''); v_full := coalesce(adm_raw_ip(), ''); v_ua := coalesce(adm_hd()->>'user-agent', '');
  exception when others then null; end;
  insert into security_events (kind, level, who, detail, ip, ip_full, ua)
  values (left(p_kind, 40), p_level, left(coalesce(p_who, ''), 80), left(coalesce(p_detail, ''), 160), left(v_ip, 40),
          left(regexp_replace(v_full, '[^0-9a-fA-F:.]', '', 'g'), 45), left(regexp_replace(v_ua, '[<>"`\r\n\t]', '', 'g'), 200));
  perform tg_alert(p_kind, p_level, p_who, p_detail, v_full);   -- v63: Telegram, at once
  if p_level = 'low' and lim > 0 then
    select count(*) into n from security_events where kind = p_kind and level = 'low' and at > now() - interval '1 hour';
    if n = lim and not exists (select 1 from security_events where kind = 'many:' || p_kind and at > now() - interval '1 hour') then
      insert into security_events (kind, level, detail, ip, ip_full, ua)
      values ('many:' || p_kind, 'high', n || ' in the last hour', left(v_ip, 40), left(regexp_replace(v_full, '[^0-9a-fA-F:.]', '', 'g'), 45), '');
      perform tg_alert('many:' || p_kind, 'high', '', n || ' in the last hour', v_full);
    end if;
  end if;
  if random() < 0.01 then delete from security_events where at < now() - interval '180 days'; end if;
exception when others then
  null;   -- an alert must never break a sign-in or a test
end $function$;

-- ---------- 7. ranks of a test: worked out once, not for every student who looks ----------
-- With 2,000 students one look at the ranks took about 0.8 s of the server (section marks of every student), so a few students
-- a second were enough to keep the database busy. The ranks are now kept, and worked out again only when a result, a cheating
-- mark or the test itself changed (xmin changes with every update). One at a time: meanwhile the others get the kept ranks.
create table if not exists cbt_private.rank_kept (test_id uuid not null references cbt_private.tests(id) on delete cascade,
  o_student uuid not null, o_result uuid, o_rank bigint, o_score numeric, o_cheat boolean, primary key (test_id, o_student));
create table if not exists cbt_private.rank_sig (test_id uuid primary key references cbt_private.tests(id) on delete cascade, sig text not null, at timestamptz not null default now());
alter table cbt_private.rank_kept enable row level security;
alter table cbt_private.rank_sig enable row level security;
revoke all on cbt_private.rank_kept, cbt_private.rank_sig from public, anon, authenticated;

create or replace function cbt_private.rank_sig_now(p_test uuid) returns text
language sql volatile security definer set search_path = cbt_private, pg_temp as $$
  -- the place of a row (ctid) and its xmin: every insert, update and delete changes the sum
  select concat_ws('.', (select count(*) || '.' || coalesce(sum(hashtextextended(r.ctid::text, r.xmin::text::bigint)::numeric), 0) from results r where r.test_id = p_test),
                        (select count(*) || '.' || coalesce(sum(hashtextextended(f.ctid::text, f.xmin::text::bigint)::numeric), 0) from public.cbt_cheat_flags f where f.test_id = p_test::text),
                        (select t.ctid::text || t.xmin::text from tests t where t.id = p_test))
$$;
create or replace function cbt_private.kept_ranks(p_test uuid)
returns table(o_student uuid, o_result uuid, o_rank bigint, o_score numeric, o_cheat boolean)
language plpgsql volatile security definer set search_path = cbt_private, pg_temp as $$
#variable_conflict use_column
declare s_now text := rank_sig_now(p_test); s_old text; k bigint := hashtextextended('cbt_ranks ' || p_test::text, 0);
begin
  select sig into s_old from rank_sig where test_id = p_test;
  if s_old is distinct from s_now then
    if s_old is null then perform pg_advisory_xact_lock(k); end if;       -- the first time: wait for the one working it out
    if s_old is null or pg_try_advisory_xact_lock(k) then
      s_now := rank_sig_now(p_test); select sig into s_old from rank_sig where test_id = p_test;
      if s_old is distinct from s_now then
        delete from rank_kept where test_id = p_test;
        insert into rank_kept select p_test, r.o_student, r.o_result, r.o_rank, r.o_score, r.o_cheat from test_ranks(p_test) r where r.o_student is not null;
        insert into rank_sig (test_id, sig) values (p_test, s_now) on conflict (test_id) do update set sig = excluded.sig, at = now();
      end if;
    end if;
  end if;
  return query select r.o_student, r.o_result, r.o_rank, r.o_score, r.o_cheat from rank_kept r where r.test_id = p_test;
end $$;
revoke all on function cbt_private.rank_sig_now(uuid), cbt_private.kept_ranks(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cbt_leaderboard(p_mobile text, p_code text, p_device text, p_test uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare a jsonb; sid uuid; total int; myrank int; top jsonb; avg_sc numeric; top_sc numeric; my_sc numeric;
        mx numeric; pctl int; dist jsonb; mybk int; below int; honest int; mych boolean; ra bigint; cut bigint;
begin
  a := auth(p_mobile,p_code,p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;

  -- ra = when a held-back test's results are shown (v47: the result time, or else "Live ends"; null = at once, e.g. practice)
  -- (v86: `cut` is no longer used for the rank: a first attempt counts whenever it was taken)
  select res_at(id), case when not practice then coalesce(closes_at, result_at) end into ra, cut
    from tests where id = p_test;
  if ra is not null and ra > now_ms() then
    return jsonb_build_object('ok',true,'hidden',true,'result_at',ra,'total',0,'my_rank',null,'top','[]'::jsonb,
      'dist','[]'::jsonb,'my_cheat',false);
  end if;
  perform autosubmit(null, p_test);   -- expired, auto-saved attempts of this test get their result before ranking

  select max(max_score) into mx from results where test_id = p_test;

  -- v86: one row per student: their FIRST attempt (live or later, not a late submit), in ONE order — see cbt_private.test_ranks
  with r as (select o_student student_id, o_score sc, o_cheat ch, o_rank rk from kept_ranks(p_test))
  select (select count(*) from r), (select rk from r where student_id = sid),
         (select coalesce(jsonb_agg(jsonb_build_object('name',short_name(s.name),'score',r.sc,'rank',r.rk,'me',(r.student_id = sid),'cheat',r.ch)
                  order by r.rk, s.name),'[]'::jsonb) from r join students s on s.id = r.student_id where r.rk <= 10 or r.ch),
         (select round(avg(sc),1) from r where not ch), (select max(sc) from r where not ch), (select sc from r where student_id = sid),
         (select count(*) from r where not ch and sc <= (select sc from r where student_id = sid)),
         (select count(*) from r where not ch), (select ch from r where student_id = sid)
  into total, myrank, top, avg_sc, top_sc, my_sc, below, honest, mych;

  pctl := case when mych then 0
               when coalesce(honest,0) > 0 and my_sc is not null then round(100.0*below/honest)::int else null end;

  if coalesce(mx,0) > 0 then
    with b as (select kr.o_score sc from rank_kept kr where kr.test_id = p_test and not kr.o_cheat),   -- v155: the same students as the ranks above
         k as (select least(9, greatest(0, floor(b.sc / mx * 10)::int)) bk from b)
    select coalesce(jsonb_agg(coalesce((select count(*) from k where k.bk = g), 0) order by g), '[]'::jsonb)
      into dist from generate_series(0,9) g;
    mybk := case when my_sc is null or mych then null else least(9, greatest(0, floor(my_sc / mx * 10)::int)) end;
  end if;

  return jsonb_build_object('ok',true,'total',coalesce(total,0),'my_rank',myrank,'top',coalesce(top,'[]'::jsonb),
    'avg',avg_sc,'top_score',top_sc,'my_score',my_sc,'max',mx,'percentile',pctl,
    'dist',coalesce(dist,'[]'::jsonb),'my_bucket',mybk,'my_cheat',coalesce(mych,false));
end $function$;

-- ---------- 8. one signed-in student cannot fill the database ----------
-- "I know this now" in My mistakes: only a question that is really in the test is written (any number was taken before)
create or replace function cbt_private.mistake_done_guard() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
begin
  if new.qidx >= 0 and new.qidx < coalesce((select t.question_count from tests t where t.id = new.test_id), 0) then return new; end if;
  return null;   -- not written, no error
end $$;
revoke all on function cbt_private.mistake_done_guard() from public, anon, authenticated;
drop trigger if exists mistake_done_guard on cbt_private.mistake_done;
create trigger mistake_done_guard before insert on cbt_private.mistake_done for each row execute function cbt_private.mistake_done_guard();

-- notifications: the newest 20 phones / browsers of a student are kept (31 Dec: the most anybody has is 15)
create or replace function cbt_private.push_subs_cap() returns trigger
language plpgsql security definer set search_path = pg_temp as $$
begin
  delete from public.cbt_push_subs s where s.mobile = new.mobile and s.endpoint <> new.endpoint
     and s.endpoint in (select x.endpoint from public.cbt_push_subs x where x.mobile = new.mobile and x.endpoint <> new.endpoint
                         order by x.seen_at desc, x.endpoint offset 19);
  return null;
end $$;
revoke all on function cbt_private.push_subs_cap() from public, anon, authenticated;
drop trigger if exists push_subs_cap on public.cbt_push_subs;
create trigger push_subs_cap after insert on public.cbt_push_subs for each row execute function cbt_private.push_subs_cap();

notify pgrst, 'reload schema';
