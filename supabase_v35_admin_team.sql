-- =====================================================================
--  v35: Admin team, sign-in sessions and permissions (for the new admin panel)
--
--  • The owner (the admin password) can add team members with their own username + password and choose,
--    module by module, what each one may do: no access / view only / full access.
--  • Every sign-in to the admin panel is a session: the owner sees where the panel is signed in
--    (device, browser, approximate IP, last active) and can sign out any session, or everyone.
--  • Every change made from the panel is written to an activity log (who, what, when, done or refused).
--  • Permissions are checked HERE in the database on every request, not only hidden in the panel.
--  • Two-step sign-in (2FA): each account can turn on a 6-digit code from an authenticator app. Then the password alone
--    opens nothing (not even the backup panel); 10 one-time recovery codes cover a lost phone. New passwords: 10+
--    characters with letters and numbers. 100 wrong team passwords in an hour pause team sign-in for 15 minutes.
--    Owner lost the phone AND the recovery codes? Supabase → SQL Editor: delete from cbt_private.admin_totp where acct = 'owner';
--
--  How it works: every public.cbt_admin… function is moved to cbt_private.<name>__core and a small wrapper with
--  the same name and arguments takes its place. The wrapper notes which function/action is being called, runs
--  the real function (which checks the password/session in cbt_private.admin_ok as before) and logs the change.
--  The owner password opens the panel only through the sign-in (cbt_admin_login: page key + locks + two-step code),
--  which gives a session; sent straight to any other admin function it opens nothing (audit 2026-12-01, A27-01).
--
--  Run in Supabase → SQL Editor after v34. Safe to run again.
--  RUN IT AGAIN whenever another SQL file (re)creates a cbt_admin… function (for example after re-running
--  v30_result_time): until then team members cannot use that part; the owner's password always works.
--  v34 (re-run) keeps sessions working: its admin_ok hands session tokens to the v35 check.
-- =====================================================================

create table if not exists cbt_private.admin_users (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  username     text not null unique,
  salt         text not null,
  pw_hash      text not null,
  perms        jsonb not null default '{}'::jsonb,     -- {"students":"view","content":"manage",…}
  active       boolean not null default true,
  note         text not null default '',
  fail_count   int not null default 0,
  locked_until bigint not null default 0,
  created_at   timestamptz not null default now(),
  last_login   timestamptz
);
create table if not exists cbt_private.admin_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references cbt_private.admin_users(id) on delete cascade,   -- null = the owner
  token_hash  text not null,
  device      text not null default '',
  ua          text not null default '',
  ip          text not null default '',          -- shortened, e.g. 49.36.•.•
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '30 days',
  revoked_at  timestamptz,
  revoked_by  text
);
create index if not exists admin_sessions_user on cbt_private.admin_sessions (user_id, last_seen desc);
create table if not exists cbt_private.admin_audit (
  id       bigserial primary key,
  at       timestamptz not null default now(),
  sid      uuid,
  uid      uuid,
  who      text not null default '',
  fn       text not null default '',
  act      text not null default '',
  detail   text not null default '',
  result   text not null default '',             -- '' = done, 'refused' = no permission, else the error
  ip       text not null default ''
);
alter table cbt_private.admin_audit add column if not exists result text not null default '';
create index if not exists admin_audit_at on cbt_private.admin_audit (at desc);
revoke all on cbt_private.admin_users, cbt_private.admin_sessions, cbt_private.admin_audit from public, anon, authenticated;

-- ---------- small helpers ----------
create or replace function cbt_private.adm_hd() returns json language sql stable as $$
  select coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json)
$$;
-- the caller's address (same headers as v34), used for the lock keys and, shortened, for display
create or replace function cbt_private.adm_raw_ip() returns text language sql stable as $$
  select btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), ''))
    from (select cbt_private.adm_hd() h) x
$$;
create or replace function cbt_private.adm_ip() returns text language plpgsql stable as $$
declare v text := cbt_private.adm_raw_ip();
begin
  if v ~ '^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$' then return split_part(v, '.', 1) || '.' || split_part(v, '.', 2) || '.•.•'; end if;
  if v like '%:%' then return split_part(v, ':', 1) || ':' || split_part(v, ':', 2) || ':…'; end if;
  return '';
end $$;
create or replace function cbt_private.adm_sha(p text) returns text language sql immutable as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex')
$$;
create or replace function cbt_private.adm_secret() returns text language sql volatile as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;
-- wrong-password counter for one connection and one kind ('admin' = owner, 'team' = team sign-in, 'pw' = password checks
-- inside the panel). 10 wrong in a row lock that connection for 15 minutes. Returns true when the connection is locked.
create or replace function cbt_private.adm_locked(p_kind text) returns boolean language sql stable security definer set search_path = cbt_private, pg_temp as $$
  select exists (select 1 from admin_fails where ip = md5('cbt-' || p_kind || '|' || adm_raw_ip()) and locked_until > cbt_private.now_ms())
$$;
create or replace function cbt_private.adm_fail(p_kind text, p_ok boolean) returns void language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare k text := md5('cbt-' || p_kind || '|' || adm_raw_ip()); t bigint := cbt_private.now_ms();
begin
  if p_ok then update admin_fails set fails = 0 where ip = k; return; end if;
  insert into admin_fails as a (ip, fails) values (k, 1)
    on conflict (ip) do update set
      locked_until = case when a.fails + 1 >= 10 then t + 900000 else a.locked_until end,
      fails        = case when a.fails + 1 >= 10 then 0 else a.fails + 1 end;
end $$;
revoke all on function cbt_private.adm_hd(), cbt_private.adm_raw_ip(), cbt_private.adm_ip(), cbt_private.adm_sha(text), cbt_private.adm_secret(),
  cbt_private.adm_locked(text), cbt_private.adm_fail(text, boolean) from public, anon, authenticated;

-- v62: a wrong owner / team password from this address; 15 in 24 hours → the address is blocked for 7 days
-- (never an address the owner or a member signed in from correctly in the last 60 days)
create or replace function cbt_private.adm_fail_ip() returns void language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare v text := coalesce(adm_raw_ip(), '');
begin
  if v = '' then return; end if;
  insert into admin_fail_ips (ip) values (v);
  if random() < 0.05 then delete from admin_fail_ips where at < now() - interval '2 days'; end if;
  if (select count(*) from admin_fail_ips where ip = v and at > now() - interval '24 hours') >= 15
     and not exists (select 1 from admin_known where ip in (md5('cbt-admin|' || v), md5('cbt-team|' || v)) and at > now() - interval '60 days')
     and not exists (select 1 from admin_ip_blocks where ip = v and (until is null or until > now())) then
    insert into admin_ip_blocks (ip, note, who, until) values (v, 'Automatic: 15 wrong passwords in 24 hours', 'automatic', now() + interval '7 days')
      on conflict (ip) do update set note = excluded.note, who = excluded.who, until = excluded.until, at = now();
    begin
      if to_regprocedure('cbt_private.sec_event(text,text,text,text)') is not null then
        perform cbt_private.sec_event('ip_auto_blocked', 'high', '', 'Blocked for 7 days after 15 wrong passwords in 24 hours');
      end if;
    exception when others then null; end;
  end if;
end $$;
revoke all on function cbt_private.adm_fail_ip() from public, anon, authenticated;

-- ---------- two-step sign-in (2FA): a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator…) ----------
-- One row per account: 'owner' or the team member's id. The code changes every 30 seconds (TOTP, RFC 6238) and works once.
create table if not exists cbt_private.admin_totp (
  acct         text primary key,
  user_id      uuid references cbt_private.admin_users(id) on delete cascade,
  secret       text,                                  -- base32; set once 2FA is on
  pending      text,                                  -- during set-up, until the first code is confirmed
  pending_at   timestamptz,
  enabled      boolean not null default false,
  enabled_at   timestamptz,
  last_step    bigint not null default 0,             -- a code that was used once never works again
  fails        int not null default 0,
  locked_until bigint not null default 0,
  recovery     text[] not null default '{}'           -- sha256 of the unused recovery codes
);
-- wrong team passwords from everywhere together (someone guessing at scale locks team sign-in for 15 minutes)
create table if not exists cbt_private.admin_fail_log_team (at timestamptz not null default now());
-- connections that signed in correctly in the last 60 days: the shared lock (someone guessing from many places) skips them
create table if not exists cbt_private.admin_known (ip text primary key, at timestamptz not null default now());
revoke all on cbt_private.admin_known from public, anon, authenticated;
-- v62: addresses the owner blocked (Team & access → Security alerts → Block): no admin or team sign-in from them
create table if not exists cbt_private.admin_ip_blocks (ip text primary key, note text not null default '', who text not null default '',
  at timestamptz not null default now());
revoke all on cbt_private.admin_ip_blocks from public, anon, authenticated;
alter table cbt_private.admin_ip_blocks enable row level security;
alter table cbt_private.admin_ip_blocks add column if not exists until timestamptz;   -- null = until unblocked; set = automatic block
-- v62: wrong owner / team passwords per address (for the automatic block: 15 in 24 hours → blocked 7 days)
create table if not exists cbt_private.admin_fail_ips (ip text not null, at timestamptz not null default now());
create index if not exists admin_fail_ips_k on cbt_private.admin_fail_ips (ip, at desc);
revoke all on cbt_private.admin_fail_ips from public, anon, authenticated;
alter table cbt_private.admin_fail_ips enable row level security;
-- v62: the admin page key is checked by the database too (sha256 of 'aspiron-admin:' + key, the same as the page's gate).
-- Without the key nobody can even try a password. Turn it off (only if you lost the key): delete from cbt_private.settings where key = 'admin_gate';
-- audit 2026-12-07: the old key's full hash was written here and is public (it stays in git history), so it is no longer set
-- from this file. An existing key in your database is not changed by this file. To set a NEW key (long and random, 20+
-- characters), run in the SQL Editor only - never put the key or its hash in a file or a chat:
--   insert into cbt_private.settings (key, value) values ('admin_gate', encode(sha256(convert_to('aspiron-admin:' || 'NEW-KEY', 'UTF8')), 'hex'))
--     on conflict (key) do update set value = excluded.value;
--   select left(encode(sha256(convert_to('aspiron-admin:' || 'NEW-KEY', 'UTF8')), 'hex'), 4);  -- these 4 characters go into
--   var H='…' in cp-dt764twzf54s5m.html (the page shows the sign-in only for a key whose hash starts with them).
--   Then remove that query from the SQL Editor (it keeps a history), and open the panel once from …#k=NEW-KEY.
-- v62: team sign-in switch (Team & access → Members → "Team sign-in"); off until the owner turns it on
insert into cbt_private.settings (key, value) values ('team_login', 'off') on conflict (key) do nothing;
revoke all on cbt_private.admin_totp, cbt_private.admin_fail_log_team from public, anon, authenticated;

-- HMAC-SHA1 and random bytes come from pgcrypto (schema "extensions" on Supabase)
do $do$
declare s text;
begin
  select n.nspname into s from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto';
  if s is null then
    create extension pgcrypto;
    select n.nspname into s from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto';
  end if;
  execute format($f$create or replace function cbt_private.adm_hmac1(p_key bytea, p_msg bytea) returns bytea language sql immutable as 'select %I.hmac(p_msg, p_key, ''sha1'')'$f$, s);
  -- bcrypt for admin and team passwords (slow on purpose, so a copied database cannot be guessed quickly)
  execute format($f$create or replace function cbt_private.adm_pw_new(p text) returns text language sql volatile as 'select %I.crypt(coalesce(p, ''''), %I.gen_salt(''bf'', 10))'$f$, s, s);
  execute format($f$create or replace function cbt_private.adm_crypt(p text, h text) returns text language sql immutable as 'select %I.crypt(coalesce(p, ''''), h)'$f$, s);
  execute format($f$create or replace function cbt_private.adm_rand(n int) returns bytea language sql volatile as 'select %I.gen_random_bytes(n)'$f$, s);
end $do$;
-- a stored password: bcrypt ("$2…") or, from before v35.3, salted sha256 (changed to bcrypt at the next correct sign-in)
create or replace function cbt_private.adm_pw_ok(p_salt text, p_hash text, p_pw text) returns boolean language sql stable
  set search_path = cbt_private, pg_temp as $$
  select case when p_hash is null then false
              when p_hash like '$2%' then cbt_private.adm_crypt(p_pw, p_hash) = p_hash
              else p_hash = cbt_private.hash_code(p_salt, coalesce(p_pw, '')) end
$$;
-- the admin password (owner), now stored with bcrypt
create or replace function cbt_private.set_admin_password(p text) returns text language plpgsql security definer
  set search_path = cbt_private, pg_temp as $$
declare sl text;
begin
  if p is null or p like 'PUT-YOUR%' or p = 'your-admin-password' then
    raise exception 'Type your own admin password between the quotes (minimum 8 characters).';
  end if;
  if length(p) < 8 then raise exception 'Admin password must be at least 8 characters.'; end if;
  sl := gen_random_uuid()::text;
  insert into settings values ('admin_salt', sl)             on conflict (key) do update set value = excluded.value;
  insert into settings values ('admin_hash', adm_pw_new(p))  on conflict (key) do update set value = excluded.value;
  insert into settings values ('admin_fail','0')             on conflict (key) do update set value = excluded.value;
  insert into settings values ('admin_locked_until','0')     on conflict (key) do update set value = excluded.value;
  -- a new owner password signs the owner out everywhere (except the panel session that is changing it, if any)
  if to_regclass('cbt_private.admin_sessions') is not null then
    update admin_sessions set revoked_at = now(), revoked_by = 'Owner (new password)'
     where user_id is null and revoked_at is null and id is distinct from nullif(current_setting('cbt.sid', true), '')::uuid;
  end if;
  return 'Admin password saved.';
end $$;
-- F13: the per-request notes (which function, who, which permission) start empty for every outer call
create or replace function cbt_private.adm_ctx_clear() returns void language plpgsql as $$
declare k text;
begin
  foreach k in array array['cbt.fn','cbt.act','cbt.detail','cbt.sid','cbt.uid','cbt.who','cbt.need','cbt.denied','cbt.logged',
                           'cbt.recovery_used','cbt.pwlogin','cbt.depth','cbt.contacts'] loop
    perform set_config(k, '', true);
  end loop;
end $$;
create or replace function cbt_private.adm_b32(p bytea) returns text language plpgsql immutable as $$
declare a text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; o text := ''; bits int := 0; v int := 0; i int;
begin
  for i in 0 .. length(p) - 1 loop
    v := (v << 8) | get_byte(p, i); bits := bits + 8;
    while bits >= 5 loop o := o || substr(a, ((v >> (bits - 5)) & 31) + 1, 1); bits := bits - 5; end loop;
    v := v & ((1 << bits) - 1);
  end loop;
  if bits > 0 then o := o || substr(a, ((v << (5 - bits)) & 31) + 1, 1); end if;
  return o;
end $$;
create or replace function cbt_private.adm_b32d(p text) returns bytea language plpgsql immutable as $$
declare a text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; s text := upper(regexp_replace(coalesce(p, ''), '[^A-Za-z2-7]', '', 'g'));
  o bytea := ''::bytea; bits int := 0; v int := 0; i int;
begin
  for i in 1 .. length(s) loop
    v := (v << 5) | (strpos(a, substr(s, i, 1)) - 1); bits := bits + 5;
    if bits >= 8 then o := o || set_byte('\x00'::bytea, 0, (v >> (bits - 8)) & 255); bits := bits - 8; v := v & ((1 << bits) - 1); end if;
  end loop;
  return o;
end $$;
create or replace function cbt_private.adm_totp(p_secret text, p_step bigint) returns text language plpgsql immutable as $$
declare hm bytea := cbt_private.adm_hmac1(cbt_private.adm_b32d(p_secret), int8send(p_step)); o int; n bigint;
begin
  o := get_byte(hm, 19) & 15;
  n := ((get_byte(hm, o) & 127)::bigint << 24) | (get_byte(hm, o + 1)::bigint << 16) | (get_byte(hm, o + 2)::bigint << 8) | get_byte(hm, o + 3);
  return lpad((n % 1000000)::text, 6, '0');
end $$;
-- 10 one-time recovery codes (for a lost phone), 10 characters each, without look-alike letters
create or replace function cbt_private.adm_recovery_codes() returns text[] language plpgsql volatile set search_path = cbt_private, pg_temp as $$
declare a text := 'abcdefghjkmnpqrstuvwxyz23456789'; b bytea; o text[] := '{}'; c text; i int; j int;
begin
  for i in 1 .. 10 loop
    b := adm_rand(10); c := '';
    for j in 0 .. 9 loop c := c || substr(a, (get_byte(b, j) % 31) + 1, 1); end loop;
    o := o || c;
  end loop;
  return o;
end $$;
-- checks a code for one account: null = right; 'otp_invalid' | 'otp_locked'. A 6-digit code (this 30 seconds or the ones
-- just before / after, each once) or, at sign-in, an unused recovery code (then used up). 5 wrong codes lock the account's
-- codes for 15 minutes (only someone who already has the password gets this far); 10 wrong lock the connection.
create or replace function cbt_private.adm_otp_check(p_acct text, p_code text, p_pending boolean default false) returns text
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare r admin_totp%rowtype; t bigint := cbt_private.now_ms(); st bigint := floor(extract(epoch from clock_timestamp()) / 30)::bigint;
  c text := lower(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g')); k int; sec text; h text;
begin
  if current_setting('transaction_read_only') = 'on' then return 'otp_locked'; end if;   -- v140: read-only calls are refused first (every try must be countable)
  select * into r from admin_totp where acct = p_acct for update;
  if not found then return 'otp_invalid'; end if;
  if r.locked_until > t or adm_locked('otp') then return 'otp_locked'; end if;
  sec := case when p_pending then r.pending else r.secret end;
  if sec is not null and c ~ '^\d{6}$' then
    for k in -1 .. 1 loop
      if st + k > r.last_step and adm_totp(sec, st + k) = c then
        update admin_totp set last_step = st + k, fails = 0 where acct = p_acct;
        perform adm_fail('otp', true);
        return null;
      end if;
    end loop;
  elsif not p_pending and r.enabled and c ~ '^[a-z0-9]{10}$' then
    h := adm_sha(c);
    if h = any(r.recovery) then
      update admin_totp set recovery = array_remove(recovery, h), fails = 0 where acct = p_acct;
      perform set_config('cbt.recovery_used', '1', true);
      return null;
    end if;
  end if;
  update admin_totp set locked_until = case when fails + 1 >= 5 then t + 900000 else locked_until end,
                        fails        = case when fails + 1 >= 5 then 0 else fails + 1 end where acct = p_acct;
  perform adm_fail('otp', false);
  return 'otp_invalid';
end $$;
-- a new admin password must be at least 10 characters with letters and numbers, and not an obvious one
create or replace function cbt_private.adm_pw_weak(p text) returns boolean language sql immutable as $$
  select length(coalesce(p, '')) < 10 or coalesce(p, '') !~ '[A-Za-z]' or coalesce(p, '') !~ '[0-9]'
      or lower(coalesce(p, '')) ~ '(password|passw0rd|aspiron|admin|qwerty|12345678|abcdefgh)'
$$;
-- the account's current password (null = the owner)
create or replace function cbt_private.adm_pw_match(p_uid uuid, p_pw text) returns boolean language plpgsql stable security definer set search_path = cbt_private, pg_temp as $$
begin
  if p_uid is null then
    return exists (select 1 from settings h left join settings s on s.key = 'admin_salt' where h.key = 'admin_hash' and adm_pw_ok(s.value, h.value, p_pw));
  end if;
  return exists (select 1 from admin_users where id = p_uid and adm_pw_ok(salt, pw_hash, p_pw));
end $$;
revoke all on function cbt_private.adm_pw_new(text), cbt_private.adm_crypt(text, text), cbt_private.adm_pw_ok(text, text, text),
  cbt_private.set_admin_password(text), cbt_private.adm_ctx_clear() from public, anon, authenticated;
revoke all on function cbt_private.adm_hmac1(bytea, bytea), cbt_private.adm_rand(int), cbt_private.adm_b32(bytea), cbt_private.adm_b32d(text),
  cbt_private.adm_totp(text, bigint), cbt_private.adm_recovery_codes(), cbt_private.adm_otp_check(text, text, boolean),
  cbt_private.adm_pw_weak(text), cbt_private.adm_pw_match(uuid, text) from public, anon, authenticated;

-- ---------- v73: contact details (phone, e-mail) are cut for team members without the "contacts" permission ----------
-- Works on the finished answer of any admin function: every "…mobile" / "phone" value that is a 10-digit number becomes
-- 98•••••210 and every "…email" value becomes ab•••@domain. The real value never leaves the database for them.
-- v122: also "old" / "new" (the number-change history of cbt_admin_edit 'info')
create or replace function cbt_private.mask_contacts(j jsonb) returns jsonb language sql immutable as $$
  select regexp_replace(regexp_replace(j::text,
    '("(?:[a-z_]*mobile|phone|old|new)": ")([0-9]{2})[0-9]{5}([0-9]{3})"', '\1\2•••••\3"', 'g'),
    '("[a-z_]*email": ")([^"@\\]{1,2})[^"@\\]*@([^"\\]*)"', '\1\2•••@\3"', 'g')::jsonb
$$;
revoke all on function cbt_private.mask_contacts(jsonb) from public, anon, authenticated;

-- ---------- which permission a function + action needs ----------
-- 'module:view' | 'module:manage' | 'any' (every signed-in member) | 'any_write' (same, but logged)
-- | 'owner' | 'owner_read' | 'ping' | null (unknown = refused for team members)
create or replace function cbt_private.admin_need(p_fn text, p_act text) returns text language sql immutable as $$
  select case p_fn
    when 'cbt_admin' then case
      when p_act = 'ping' then 'ping'
      when p_act in ('catalog', 'usage') then 'any'
      when p_act = 'students' then 'students:view'
      when p_act in ('student_add', 'student_approve', 'student_code', 'student_block', 'student_devices_reset',
                     'student_update', 'student_delete', 'grant') then 'students:manage'
      when p_act in ('test_get', 'reports') then 'content:view'
      when p_act in ('series_save', 'series_delete', 'folder_save', 'folder_delete', 'test_save', 'test_delete', 'test_stage',
                     'series_cover', 'file_put', 'file_delete', 'report_status', 'report_delete') then 'content:manage'
      when p_act in ('results', 'bookmark_stats') then 'results:view'
      when p_act = 'result_delete' then 'results:manage'
      when p_act = 'set_password' then 'password_only'
    end
    -- base-setup functions (their code is not in this repository)
    when 'cbt_admin2' then case when p_act = 'overview' then 'any' when p_act = 'analytics' then 'results:view'
                                when p_act = 'duplicate' then 'content:manage' when p_act = 'students_export' then 'students:view' end
    when 'cbt_admin3' then case when p_act = 'activity' then 'students:view' when p_act in ('live_tests', 'live') then 'results:view' end
    when 'cbt_admin_ann' then case when p_act in ('list', 'img') then 'messaging:view' else 'messaging:manage' end
    when 'cbt_admin_ann_aud'        then case when p_act = 'set' or p_act = 'forget' then 'messaging:manage' else 'messaging:view' end   -- v36
    when 'cbt_admin_practice' then case when p_act = 'list' then 'any' else 'content:manage' end
    when 'cbt_admin_pyq'            then case when p_act in ('list', 'papers', 'get', 'reports', 'free_get', 'dups', 'audit') then 'content:view' else 'content:manage' end   -- v93: + get, reports, free_get, dups, audit
    when 'cbt_admin_series_cover'   then case when p_act = 'get' then 'content:view' else 'content:manage' end
    when 'cbt_admin_series_msg'     then case when p_act = 'get' then 'any' else 'content:manage' end   -- v40
    when 'cbt_admin_lang'           then case when p_act = 'overview' then 'any' when p_act = 'orders' then 'store:view'   -- v123: orders = Store view
                                              when p_act = 'test_get' then 'content:view'
                                              when p_act = 'student_get' then 'students:view' when p_act = 'student_set' then 'students:manage'
                                              else 'content:manage' end   -- v41
    when 'cbt_admin_cheat'          then case when p_act = 'get' then 'integrity:view' else 'integrity:manage' end
    when 'cbt_admin_payments'       then case when p_act = 'get' then 'payments:view' else 'payments:manage' end
    when 'cbt_admin_store'          then case when p_act in ('get', 'series_cover', 'image') then 'store:view' else 'store:manage' end
    when 'cbt_admin_store_audit'    then 'store:view'
    when 'cbt_admin_store_explore'  then case when p_act = 'get' then 'store:view' else 'store:manage' end
    when 'cbt_admin_store_launch'   then case when p_act = 'get' then 'store:view' else 'store:manage' end
    when 'cbt_admin_store_layout'   then 'store:manage'
    when 'cbt_admin_store_order'    then 'store:manage'
    when 'cbt_admin_store_schedule' then 'store:manage'
    when 'cbt_admin_promos'         then case when p_act in ('get', 'orders', 'ping') then 'promotions:view' else 'promotions:manage' end
    when 'cbt_admin_banners'        then case when p_act = 'list' then 'messaging:view' else 'messaging:manage' end
    when 'cbt_admin_push_count'     then 'messaging:view'
    when 'cbt_admin_reviews'        then case when p_act = 'get' then 'reviews:view' else 'reviews:manage' end
    when 'cbt_admin_me'             then 'any'
    when 'cbt_admin_team'           then case when p_act = 'self_sessions' then 'any'
                                              when p_act in ('self_password', 'self_revoke') then 'any_write'
                                              when p_act = 'get' then 'owner_read' else 'owner' end
    when 'cbt_admin_2fa'            then case when p_act = 'status' then 'any' when p_act = 'reset' then 'owner' else 'any_write' end
    when 'cbt_admin_files'          then case when p_act = 'get' then 'content:view' else 'content:manage' end   -- v43
    when 'cbt_admin_edit'           then case when p_act in ('info', 'req_blocked') then 'students:view'
                                              when p_act in ('order_edit', 'order_delete') then 'store:manage' else 'students:manage' end   -- v44
    when 'cbt_admin_security'       then case when p_act in ('get', 'count') then 'owner_read' else 'owner' end   -- v47
    when 'cbt_admin_telegram'       then case when p_act = 'status' then 'owner_read' else 'owner' end   -- v63
    when 'cbt_admin_sheet'          then case when p_act = 'regrade' then 'results:manage' else 'results:view' end   -- v49
    when 'cbt_admin_ranks'          then 'results:view'   -- v50
    when 'cbt_admin_coupons'        then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v52
    when 'cbt_admin_refer'          then case when p_act in ('get', 'detail') then 'store:view' else 'store:manage' end   -- v52
    when 'cbt_admin_refer_put'      then 'store:manage'   -- v58
    when 'cbt_admin_money'          then 'payments:view'   -- v59
    when 'cbt_admin_refer_min'      then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v53
    when 'cbt_admin_qbank'          then case when p_act in ('stats', 'list', 'get') then 'content:view' else 'content:manage' end   -- v55
    when 'cbt_admin_qotd'           then case when p_act = 'list' then 'content:view' else 'content:manage' end   -- v87: Question of the Day
    when 'cbt_admin_qotd_add'       then case when p_act in ('series', 'test') then 'content:view' else 'content:manage' end   -- v93
    when 'cbt_admin_social'         then case when p_act = 'get' then 'messaging:view' else 'messaging:manage' end   -- v57
    when 'cbt_admin_store_look'     then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v61
    when 'cbt_admin_series_meta'    then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v64
    when 'cbt_admin_series_extra'   then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v104
    when 'cbt_admin_store_book'     then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v131: Books & PDFs
    when 'cbt_admin_access_bulk'    then case when p_act = 'list' then 'students:view' else 'students:manage' end   -- v132: give / remove a series for many students
    when 'cbt_admin_flash'          then case when p_act = 'list' then 'content:view' else 'content:manage' end   -- v106: Flash cards
    when 'cbt_admin_test_reviews'   then case when p_act = 'get' then 'reviews:view' else 'reviews:manage' end   -- v67
    when 'cbt_admin_series_posts'   then case when p_act = 'get' then 'content:view' else 'content:manage' end   -- v77
    when 'cbt_admin_doubts'         then case when p_act = 'get' then 'messaging:view' else 'messaging:manage' end   -- v87
    when 'cbt_admin_delreq'         then case when p_act = 'get' then 'students:view' else 'students:manage' end   -- v102
    when 'cbt_admin_plans'          then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v90
    when 'cbt_admin_plan_access'    then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v91
    when 'cbt_admin_suspects'       then case when p_act = 'ok' then 'integrity:manage' else 'integrity:view' end   -- v68
    when 'cbt_admin_test_pdf'       then case when p_act = 'get' then 'owner_read' else 'owner' end   -- v51: owner only, changes are logged
    when 'cbt_admin_profile'        then case when p_act = 'get' then 'owner_read' else 'owner' end   -- v72: owner only, changes are logged
    when 'cbt_admin_access_check'   then 'owner_read'   -- v80: owner only, read only
    when 'cbt_admin_ops'            then case when p_act in ('storage', 'costs') then 'owner_read' else 'owner' end   -- v70: owner only, changes are logged
  end
$$;
revoke all on function cbt_private.admin_need(text, text) from public, anon, authenticated;

-- ---------- a session token: "as1.<session id>.<secret>" ----------
-- audit 2026-11-23 (A26-03): admin actions that need a recent sign-in (see admin_session_ok)
create or replace function cbt_private.admin_high_risk(p_fn text, p_act text, p_need text) returns boolean
language sql immutable set search_path = cbt_private, pg_temp as $$
  select coalesce(p_need, '') in ('owner', 'payments:manage')
      or (p_fn = 'cbt_admin' and p_act in ('student_delete', 'grant', 'student_code', 'result_delete', 'series_delete', 'test_delete'))
      or (p_fn = 'cbt_admin_store' and p_act in ('order_status', 'delete_item'))
      or (p_fn = 'cbt_admin_edit' and p_act in ('order_delete', 'order_edit', 'student_save'))
      or (p_fn = 'cbt_admin_plan_access' and p_act = 'grant')
      or (p_fn = 'cbt_admin_access_bulk' and p_act in ('give', 'remove'))   -- v132
      or (p_fn = 'cbt_admin_refer' and p_act = 'adjust')      -- v140: wallet money, deleting an account
      or (p_fn = 'cbt_admin_refer_put' and p_act = 'add')
      or (p_fn = 'cbt_admin_delreq' and p_act = 'delete')
      or (p_fn = 'cbt_admin_team' and p_act = 'self_password')
$$;
revoke all on function cbt_private.admin_high_risk(text, text, text) from public, anon, authenticated;

create or replace function cbt_private.admin_session_ok(p_tok text)
returns text language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  v_id uuid; v_sec text; r record; v_need text; v_mod text; v_lvl text; v_have text;
  v_fn text := coalesce(current_setting('cbt.fn', true), '');
  v_act text := coalesce(current_setting('cbt.act', true), '');
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '');
begin
  if current_setting('transaction_read_only') = 'on' then return 'locked'; end if;   -- v140: read-only calls are refused first (every try must be countable)
  if p_tok !~ '^as1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{64}$' then return 'invalid'; end if;
  v_id := split_part(p_tok, '.', 2)::uuid; v_sec := split_part(p_tok, '.', 3);
  select s.*, u.name as uname, u.perms, u.active into r
    from admin_sessions s left join admin_users u on u.id = s.user_id where s.id = v_id;
  if not found or r.token_hash <> adm_sha(v_sec) then return 'invalid'; end if;
  if r.revoked_at is not null then return 'signed_out'; end if;
  if r.expires_at < now() then return 'expired'; end if;
  -- audit 2026-11-23 (A26-03): shorter sessions. Team: 12 hours unused / 7 days in total. Owner: 24 hours / 14 days.
  -- (The open panel checks in every minute, so "unused" means the panel was closed that long.)
  if r.last_seen < now() - (case when r.user_id is null then interval '24 hours' else interval '12 hours' end)
     or r.created_at < now() - (case when r.user_id is null then interval '14 days' else interval '7 days' end) then
    update admin_sessions set expires_at = least(expires_at, now()) where id = v_id;
    return 'expired';
  end if;
  if r.user_id is not null and r.active is not true then return 'disabled'; end if;
  -- v62: team sign-in off → every member session stops; a blocked address cannot use any session
  if r.user_id is not null and coalesce((select value from settings where key = 'team_login'), 'on') = 'off' then return 'disabled'; end if;
  if exists (select 1 from admin_ip_blocks where ip = adm_raw_ip() and (until is null or until > now())) then return 'signed_out'; end if;
  if r.last_seen < now() - interval '30 seconds' then
    update admin_sessions set last_seen = now(),
      expires_at = case when r.user_id is null then least(now() + interval '24 hours', created_at + interval '14 days')
                        else least(now() + interval '12 hours', created_at + interval '7 days') end
     where id = v_id;
  end if;
  perform set_config('cbt.sid', v_id::text, true);
  perform set_config('cbt.uid', coalesce(r.user_id::text, ''), true);
  perform set_config('cbt.who', case when r.user_id is null then 'Owner' else r.uname end, true);
  perform set_config('cbt.contacts', case when r.user_id is null or coalesce(r.perms->>'contacts', '') in ('view', 'manage') then '1' else '0' end, true);   -- v73

  v_need := admin_need(v_fn, v_act);
  -- the send-push function on the server checks the sender with a bare 'ping'
  if v_need = 'ping' and v_role = 'service_role' then v_need := 'messaging:manage'; end if;
  perform set_config('cbt.need', coalesce(v_need, ''), true);

  -- changing the admin password with a session (no current password) is never allowed: use Team & access → Password
  if v_need = 'password_only' then perform set_config('cbt.denied', '1', true); return 'forbidden'; end if;
  if r.user_id is not null then
    if v_need is null or v_need in ('owner', 'owner_read', 'ping') then
      perform set_config('cbt.denied', '1', true); return 'forbidden';
    end if;
    -- the owner can require two-step sign-in for the team: until a member turns it on, only "who am I", sign-out
    -- and the two-step set-up itself work
    if v_fn not in ('cbt_admin_me', 'cbt_admin_2fa', 'cbt_admin_logout')
       and coalesce((select value from settings where key = 'team_2fa_required'), '') = '1'
       and not exists (select 1 from admin_totp where acct = r.user_id::text and enabled) then
      return 'need_2fa_setup';
    end if;
    if v_need not in ('any', 'any_write') then
      v_mod := split_part(v_need, ':', 1); v_lvl := split_part(v_need, ':', 2);
      v_have := coalesce(r.perms->>v_mod, '');
      if not (v_have = 'manage' or (v_have = 'view' and v_lvl = 'view')) then
        perform set_config('cbt.denied', '1', true); return 'forbidden';
      end if;
    end if;
  end if;
  -- audit 2026-11-23 (A26-03): risky changes (delete, grant, approve, money, team, security) need a sign-in made in
  -- the last 12 hours; an older session must sign in again first (password + two-step code = a fresh check)
  if cbt_private.admin_high_risk(v_fn, v_act, v_need) and r.created_at < now() - interval '12 hours' then
    perform set_config('cbt.denied', '1', true); return 'reauth';
  end if;
  return null;
end $$;
revoke all on function cbt_private.admin_session_ok(text) from public, anon, authenticated;

-- ---------- activity log: every change (not reads) and every refused request, written after it ran ----------
create or replace function cbt_private.admin_after(p_res jsonb, p_fn text)
returns void language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare v_need text := coalesce(current_setting('cbt.need', true), ''); v_denied boolean := coalesce(current_setting('cbt.denied', true), '') = '1';
begin
  -- only the outer call counts (a function that checks the password through cbt_admin 'ping' calls a wrapper too)
  if p_fn is distinct from nullif(current_setting('cbt.fn', true), '') then return; end if;
  if coalesce(current_setting('cbt.logged', true), '') = '1' then return; end if;
  if not v_denied and not (v_need like '%:manage' or v_need in ('owner', 'any_write', 'password_only')) then return; end if;
  perform set_config('cbt.logged', '1', true);
  insert into admin_audit (sid, uid, who, fn, act, detail, result, ip)
  values (nullif(current_setting('cbt.sid', true), '')::uuid, nullif(current_setting('cbt.uid', true), '')::uuid,
          coalesce(nullif(current_setting('cbt.who', true), ''), 'Owner'), p_fn, coalesce(current_setting('cbt.act', true), ''),
          left(coalesce(current_setting('cbt.detail', true), ''), 120),
          case when v_denied then 'refused' when coalesce((p_res->>'ok')::boolean, false) then '' else left(coalesce(p_res->>'error', 'failed'), 40) end,
          adm_ip());
  if random() < 0.01 then delete from admin_audit where at < now() - interval '180 days'; end if;
end $$;
revoke all on function cbt_private.admin_after(jsonb, text) from public, anon, authenticated;
drop function if exists cbt_private.admin_log(text);

-- v35.4: a session lasts 30 days without use (180 days at most); sessions already open get the longer time on their next use
alter table cbt_private.admin_sessions alter column expires_at set default now() + interval '30 days';
update cbt_private.admin_sessions set expires_at = least(last_seen + interval '30 days', created_at + interval '180 days')
 where revoked_at is null and expires_at > now() and expires_at < least(last_seen + interval '30 days', created_at + interval '180 days');

-- ---------- admin_ok: the password (owner, as before) or a session ----------
create or replace function cbt_private.admin_ok(p_pw text)
returns text language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  t bigint := cbt_private.now_ms();
  h text; sl text; lk bigint; f cbt_private.admin_fails%rowtype;
  v_ip text := md5('cbt-admin|' || cbt_private.adm_raw_ip());
begin
  if current_setting('transaction_read_only') = 'on' then return 'locked'; end if;   -- v140: read-only calls are refused first (every try must be countable)
  if coalesce(p_pw, '') like 'as1.%' then return cbt_private.admin_session_ok(p_pw); end if;
  -- two-step sign-in is on for the owner: the password alone opens nothing; only a sign-in (password + code) does
  if coalesce(current_setting('cbt.pwlogin', true), '') <> '1' and exists (select 1 from admin_totp where acct = 'owner' and enabled) then
    return 'need_2fa';
  end if;
  -- audit 2026-12-01 (A27-01): the bare owner password works ONLY through cbt_admin_login (which checks the admin page key,
  -- the locks and two-step sign-in, and opens a session). Sent straight to any other admin function it opens nothing,
  -- so the page key, "sign out everywhere" and the 12-hour re-check cannot be skipped (tests/db/break_it.sql 63a-63c)
  if coalesce(current_setting('cbt.pwlogin', true), '') <> '1' then
    return 'need_session';
  end if;

  -- (unchanged from v34) wrong passwords lock only the connection they come from
  select value into h from settings where key = 'admin_hash';
  if h is null then return 'not_set'; end if;
  select value into sl from settings where key = 'admin_salt';
  select value::bigint into lk from settings where key = 'admin_locked_until';
  if coalesce(lk,0) > t and not exists (select 1 from admin_known where ip = v_ip and at > now() - interval '60 days') then return 'locked'; end if;
  select * into f from admin_fails where ip = v_ip;
  if found and f.locked_until > t then return 'locked'; end if;
  if not adm_pw_ok(sl, h, p_pw) then
    -- v62: 5 wrong owner passwords from one place lock that place for 1 hour
    insert into admin_fails as a (ip, fails) values (v_ip, 1)
      on conflict (ip) do update set
        locked_until = case when a.fails + 1 >= 5 then t + 3600000 else a.locked_until end,
        fails        = case when a.fails + 1 >= 5 then 0 else a.fails + 1 end;
    insert into admin_fail_log default values;
    perform adm_fail_ip();   -- v64
    delete from admin_fail_log where at < now() - interval '2 hours';
    if (select count(*) from admin_fail_log where at > now() - interval '1 hour') >= 100 then
      insert into settings values ('admin_locked_until',(t + 900000)::text)
        on conflict (key) do update set value = excluded.value;
      delete from admin_fail_log where true;   -- v94: Supabase refuses a DELETE without WHERE
    end if;
    return 'invalid';
  end if;
  update admin_fails set fails = 0 where ip = v_ip;
  insert into admin_known (ip) values (v_ip) on conflict (ip) do update set at = now();
  if h not like '$2%' then update settings set value = adm_pw_new(p_pw) where key = 'admin_hash'; end if;
  perform set_config('cbt.who', 'Owner (password)', true);
  perform set_config('cbt.need', coalesce(cbt_private.admin_need(coalesce(current_setting('cbt.fn', true), ''),
                                                                  coalesce(current_setting('cbt.act', true), '')), ''), true);
  return null;
end $$;
revoke all on function cbt_private.admin_ok(text) from public, anon, authenticated;

-- ---------- wrap every public.cbt_admin… function (once; again after it is re-created) ----------
do $do$
declare f record; v_act text; v_det text; v_call text; i int;
begin
  for f in
    select p.oid, p.proname, pg_get_function_arguments(p.oid) as args, pg_get_function_identity_arguments(p.oid) as idargs,
           format_type(p.prorettype, null) as ret,
           p.proargnames, (select array_agg(format_type(t, null) order by o) from unnest(p.proargtypes::oid[]) with ordinality as x(t, o)) as types
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'cbt\_admin%'
       and p.proname not in ('cbt_admin_login', 'cbt_admin_me', 'cbt_admin_logout', 'cbt_admin_team', 'cbt_admin_2fa')
       and p.prorettype in ('jsonb'::regtype, 'json'::regtype) and p.proretset = false
       and p.proargnames is not null and p.proargnames[1] = 'p_pw'
  loop
    if pg_get_functiondef(f.oid) like '%cbt-wrap-v35.4%' then continue; end if;
    if pg_get_functiondef(f.oid) like '%cbt-wrap-v35%' then
      -- an older wrapper: the real function is already in cbt_private; only the wrapper is made again
      execute format('drop function public.%I(%s)', f.proname, f.idargs);
    else
      -- the real function: moved to cbt_private.<name>__core
      execute format('drop function if exists cbt_private.%I(%s)', f.proname || '__core', f.idargs);
      execute format('alter function public.%I(%s) set schema cbt_private', f.proname, f.idargs);
      execute format('alter function cbt_private.%I(%s) rename to %I', f.proname, f.idargs, f.proname || '__core');
      execute format('revoke all on function cbt_private.%I(%s) from public, anon, authenticated', f.proname || '__core', f.idargs);
    end if;
    v_act := case when 'p_action' = any(f.proargnames) then 'coalesce(p_action, '''')'
                  when 'p_set' = any(f.proargnames) then 'case when p_set is null then ''get'' else ''set'' end'
                  else '''call''' end;
    -- a short note of what was changed, for the activity log
    v_det := '''''';
    i := array_position(f.proargnames, 'p_data');
    if i is not null and f.types[i] = 'jsonb' then
      v_det := 'coalesce(p_data->>''title'', p_data->>''name'', p_data->>''mobile'', p_data->>''code'', p_data->>''id'', '''')';
    end if;
    if 'p_code' = any(f.proargnames) then v_det := 'coalesce(p_code, '''')'; end if;
    if 'p_series' = any(f.proargnames) then v_det := 'coalesce(p_series, '''')'; end if;
    if 'p_item' = any(f.proargnames) then v_det := 'coalesce(p_item::text, '''')'; end if;
    select string_agg(format('%I => %I', a, a), ', ') into v_call from unnest(f.proargnames) a;
    execute format($f$
      create function public.%I(%s) returns %s language plpgsql security definer set search_path = cbt_private, pg_temp as $w$
      declare r %s; d int := coalesce(nullif(current_setting('cbt.depth', true), ''), '0')::int;
      begin
        -- cbt-wrap-v35.4: note what is being called (only the first, outer call counts), run the real function, log changes
        if d = 0 then
          perform cbt_private.adm_ctx_clear();
          perform set_config('cbt.fn', %L, true);
          perform set_config('cbt.act', %s, true);
          perform set_config('cbt.detail', left(%s, 120), true);
        end if;
        perform set_config('cbt.depth', (d + 1)::text, true);
        r := cbt_private.%I(%s);
        perform set_config('cbt.depth', d::text, true);
        -- v73: a team member without the "contacts" permission gets phone numbers and e-mails cut (outer call only)
        if d = 0 and coalesce(current_setting('cbt.contacts', true), '') = '0' then r := cbt_private.mask_contacts(r::jsonb); end if;
        perform cbt_private.admin_after(r::jsonb, %L);
        return r;
      end $w$ $f$, f.proname, f.args, f.ret, f.ret, f.proname, v_act, v_det, f.proname || '__core', v_call, f.proname);
    execute format('grant execute on function public.%I(%s) to anon, authenticated', f.proname, f.idargs);
  end loop;
end $do$;

-- ---------- sign in: owner (username empty + admin password) or a team member ----------
-- p_otp: the 6-digit code from the authenticator app (or a recovery code) when two-step sign-in is on for the account;
-- without it the answer is 'otp_required' (the panel then asks for the code)
drop function if exists public.cbt_admin_login(text, text, text);
drop function if exists public.cbt_admin_login(text, text, text, text);   -- v62: + p_gate (the admin page key)
create or replace function public.cbt_admin_login(p_user text, p_pw text, p_device text default '', p_otp text default '', p_gate text default '')
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  e text; u admin_users%rowtype; v_sec text; v_sid uuid; t bigint := cbt_private.now_ms();
  v_name text := lower(btrim(coalesce(p_user, '')));
  hd json := adm_hd(); v_acct text;
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'locked'); end if;   -- v140: read-only calls are refused first (every try must be countable)
  perform cbt_private.adm_ctx_clear();
  perform set_config('cbt.fn', 'cbt_admin_login', true);
  if coalesce(p_pw, '') = '' or p_pw like 'as1.%' then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  -- v62: a blocked address cannot sign in at all
  if exists (select 1 from admin_ip_blocks where ip = adm_raw_ip() and (until is null or until > now())) then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  -- v62: the admin page key (from the private link) must come with every sign-in; without it no password is even checked
  if coalesce((select value from settings where key = 'admin_gate'), '') <> ''
     and encode(sha256(convert_to('aspiron-admin:' || coalesce(p_gate, ''), 'UTF8')), 'hex') <> (select value from settings where key = 'admin_gate') then
    begin
      if to_regprocedure('cbt_private.sec_event(text,text,text,text)') is not null
         and not exists (select 1 from security_events where kind = 'no_key_login' and ip_full = coalesce(adm_raw_ip(), '') and at > now() - interval '10 minutes') then
        perform cbt_private.sec_event('no_key_login', 'low', case when v_name in ('', 'owner') then 'Owner' else 'Team · tried "' || left(regexp_replace(v_name, '[^a-z0-9._@-]', '', 'g'), 40) || '"' end,
                                      'Sign-in without the admin key: refused before any password check');
      end if;
    exception when others then null; end;
    return jsonb_build_object('ok', false, 'error', 'gate');
  end if;
  perform set_config('cbt.try_user', left(regexp_replace(v_name, '[^a-z0-9._@-]', '', 'g'), 40), true);

  if v_name = '' or v_name = 'owner' then
    perform set_config('cbt.pwlogin', '1', true);  -- the owner: same checks and locks as before; the code is checked below
    e := admin_ok(p_pw);
    perform set_config('cbt.pwlogin', '', true);
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  else
    -- wrong passwords lock only the connection they come from (10 tries, 15 minutes), with a counter separate from
    -- the owner's, so nobody can lock a member (or the owner) out from elsewhere, and unknown usernames look the same.
    -- 100 wrong team passwords in an hour from everywhere together pause team sign-in for 15 minutes.
    if adm_locked('team') or (coalesce((select value::bigint from settings where key = 'team_locked_until'), 0) > t
        and not exists (select 1 from admin_known where ip = md5('cbt-team|' || adm_raw_ip()) and at > now() - interval '60 days')) then
      return jsonb_build_object('ok', false, 'error', 'locked');
    end if;
    select * into u from admin_users where username = v_name;
    -- v62: team sign-in switched off by the owner: every try is refused and counted like a wrong password
    if coalesce((select value from settings where key = 'team_login'), 'on') = 'off' then u := null; end if;
    -- audit 2026-11-23 (CWE-208): an unknown username does the same bcrypt work as a real one, so the answer time does
    -- not tell which usernames exist (tests/db/break_it.sql 49a)
    if u.id is null then perform adm_pw_new(p_pw); end if;
    if u.id is null or not adm_pw_ok(u.salt, u.pw_hash, p_pw) then
      perform adm_fail('team', false);
      perform adm_fail_ip();   -- v64
      insert into admin_fail_log_team default values;
      delete from admin_fail_log_team where at < now() - interval '2 hours';
      if (select count(*) from admin_fail_log_team where at > now() - interval '1 hour') >= 100 then
        insert into settings values ('team_locked_until', (t + 900000)::text) on conflict (key) do update set value = excluded.value;
        delete from admin_fail_log_team where true;   -- v94: Supabase refuses a DELETE without WHERE
      end if;
      return jsonb_build_object('ok', false, 'error', 'invalid');
    end if;
    perform adm_fail('team', true);
    if u.pw_hash not like '$2%' then update admin_users set pw_hash = adm_pw_new(p_pw) where id = u.id; end if;
    insert into admin_known (ip) values (md5('cbt-team|' || adm_raw_ip())) on conflict (ip) do update set at = now();
    if not u.active then return jsonb_build_object('ok', false, 'error', 'disabled'); end if;
  end if;

  -- two-step sign-in
  v_acct := coalesce(u.id::text, 'owner');
  if exists (select 1 from admin_totp where acct = v_acct and enabled) then
    if btrim(coalesce(p_otp, '')) = '' then return jsonb_build_object('ok', false, 'error', 'otp_required'); end if;
    e := adm_otp_check(v_acct, p_otp);
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  end if;
  if u.id is not null then update admin_users set fail_count = 0, last_login = now() where id = u.id; end if;

  v_sec := adm_secret();
  insert into admin_sessions (user_id, token_hash, device, ua, ip, expires_at)
  values (u.id, adm_sha(v_sec), left(regexp_replace(coalesce(p_device, ''), '[<>"`\r\n\t]', '', 'g'), 80),
          left(coalesce(hd->>'user-agent', ''), 300), adm_ip(),
          now() + case when u.id is null then interval '24 hours' else interval '12 hours' end)   -- audit 2026-11-23 (A26-03)
  returning id into v_sid;
  insert into admin_audit (sid, uid, who, fn, act, detail, ip)
  values (v_sid, u.id, coalesce(u.name, 'Owner'), 'session', 'sign_in', left(regexp_replace(coalesce(p_device, ''), '[<>"`\r\n\t]', '', 'g'), 80)
          || case when current_setting('cbt.recovery_used', true) = '1' then ' · recovery code used' else '' end, adm_ip());
  delete from admin_sessions where (revoked_at is not null or expires_at < now()) and last_seen < now() - interval '60 days';
  return jsonb_build_object('ok', true, 'token', 'as1.' || v_sid::text || '.' || v_sec,
    'me', jsonb_build_object('id', u.id, 'name', coalesce(u.name, 'Owner'), 'username', coalesce(u.username, ''),
                             'owner', u.id is null, 'perms', coalesce(u.perms, '{}'::jsonb)));
end $$;
grant execute on function public.cbt_admin_login(text, text, text, text, text) to anon, authenticated;

-- ---------- who am I (checks the session; the panel calls it on start and every minute) ----------
create or replace function public.cbt_admin_me(p_pw text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare e text; u admin_users%rowtype; v_uid uuid;
begin
  perform cbt_private.adm_ctx_clear();
  perform set_config('cbt.fn', 'cbt_admin_me', true); perform set_config('cbt.act', 'me', true);
  e := admin_ok(p_pw);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  v_uid := nullif(current_setting('cbt.uid', true), '')::uuid;
  if v_uid is not null then select * into u from admin_users where id = v_uid; end if;
  return jsonb_build_object('ok', true, 'session', nullif(current_setting('cbt.sid', true), ''),
    'me', jsonb_build_object('id', u.id, 'name', coalesce(u.name, 'Owner'), 'username', coalesce(u.username, ''),
                             'owner', v_uid is null, 'perms', coalesce(u.perms, '{}'::jsonb)));
end $$;
grant execute on function public.cbt_admin_me(text) to anon, authenticated;

-- ---------- sign out this session ----------
create or replace function public.cbt_admin_logout(p_pw text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare v_id uuid;
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', true); end if;   -- v140: read-only calls are refused first (every try must be countable)
  if coalesce(p_pw, '') !~ '^as1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{64}$' then return jsonb_build_object('ok', true); end if;
  v_id := split_part(p_pw, '.', 2)::uuid;
  update admin_sessions set revoked_at = now(), revoked_by = 'self'
   where id = v_id and token_hash = adm_sha(split_part(p_pw, '.', 3)) and revoked_at is null;
  if found then
    insert into admin_audit (sid, uid, who, fn, act, ip)
    select v_id, s.user_id, coalesce(u.name, 'Owner'), 'session', 'sign_out', adm_ip()
      from admin_sessions s left join admin_users u on u.id = s.user_id where s.id = v_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.cbt_admin_logout(text) to anon, authenticated;

-- ---------- team, sessions and activity (owner; a member can change their own password and see their own sessions) ----------
create or replace function cbt_private.admin_team_core(p_pw text, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  e text; d jsonb := coalesce(p_data, '{}'::jsonb); v_id uuid; v_uid uuid; v_sid uuid; v_un text; v_nm text; v_pw text;
  v_perms jsonb; k text; v text; sl text; n int; h text; asl text;
  v_mods text[] := array['students', 'payments', 'content', 'results', 'integrity', 'store', 'promotions', 'messaging', 'reviews', 'contacts'];
begin
  e := admin_ok(p_pw);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  v_uid := nullif(current_setting('cbt.uid', true), '')::uuid;
  v_sid := nullif(current_setting('cbt.sid', true), '')::uuid;

  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'current', v_sid,
      'team_2fa_required', coalesce((select value from settings where key = 'team_2fa_required'), '') = '1',
      'team_login', coalesce((select value from settings where key = 'team_login'), 'on') = 'on',
      'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'username', u.username, 'perms', u.perms,
                   'active', u.active, 'note', u.note, 'created_at', u.created_at, 'last_login', u.last_login,
                   'online', exists (select 1 from admin_sessions s where s.user_id = u.id and s.revoked_at is null
                                      and s.expires_at > now() and s.last_seen > now() - interval '3 minutes'))
                   order by u.created_at) from admin_users u), '[]'::jsonb),
      'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'user_id', s.user_id, 'who', coalesce(u.name, 'Owner'),
                   'device', s.device, 'ua', s.ua, 'ip', s.ip, 'created_at', s.created_at, 'last_seen', s.last_seen,
                   'expires_at', s.expires_at, 'revoked_at', s.revoked_at, 'revoked_by', s.revoked_by,
                   'active', s.revoked_at is null and s.expires_at > now())
                   order by (s.revoked_at is null and s.expires_at > now()) desc, s.last_seen desc)
                 from (select * from admin_sessions order by last_seen desc limit 200) s left join admin_users u on u.id = s.user_id), '[]'::jsonb),
      'audit', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'who', a.who, 'uid', a.uid, 'sid', a.sid,
                   'fn', a.fn, 'act', a.act, 'detail', a.detail, 'result', a.result, 'ip', a.ip) order by a.id desc)
                 from (select * from admin_audit where (d->>'before') is null or id < (d->>'before')::bigint
                        order by id desc limit 300) a), '[]'::jsonb));

  elsif p_action = 'user_save' then
    v_id := nullif(d->>'id', '')::uuid;
    v_nm := left(btrim(regexp_replace(coalesce(d->>'name', ''), '[<>"`\r\n\t]', '', 'g')), 60);
    v_un := lower(btrim(coalesce(d->>'username', '')));
    v_pw := coalesce(d->>'password', '');
    perform set_config('cbt.detail', left(v_nm || ' (' || v_un || ')', 120), true);
    if v_nm = '' then return jsonb_build_object('ok', false, 'error', 'name'); end if;
    if v_un !~ '^[a-z0-9._-]{3,30}$' or v_un = 'owner' then return jsonb_build_object('ok', false, 'error', 'username'); end if;
    if (v_id is null or v_pw <> '') and adm_pw_weak(v_pw) then return jsonb_build_object('ok', false, 'error', 'password'); end if;
    v_perms := '{}'::jsonb;
    for k, v in select * from jsonb_each_text(coalesce(d->'perms', '{}'::jsonb)) loop
      if k = any(v_mods) and v in ('view', 'manage') then v_perms := v_perms || jsonb_build_object(k, v); end if;
    end loop;
    -- v140: the log (and the alert) also says what the member may do now
    perform set_config('cbt.detail', left(v_nm || ' (' || v_un || ') ' || coalesce((select string_agg(key || case when value = 'manage' then ':full' else ':view' end, ' ' order by key)
      from jsonb_each_text(v_perms)), 'no access') || case when v_pw <> '' then ', new password' else '' end
      || case when d->>'active' = 'false' then ', paused' else '' end, 120), true);
    if exists (select 1 from admin_users where username = v_un and id is distinct from v_id) then
      return jsonb_build_object('ok', false, 'error', 'taken');
    end if;
    if v_id is null then
      sl := gen_random_uuid()::text;
      insert into admin_users (name, username, salt, pw_hash, perms, active, note)
      values (v_nm, v_un, sl, adm_pw_new(v_pw), v_perms, coalesce((d->>'active')::boolean, true), left(coalesce(d->>'note', ''), 200))
      returning id into v_id;
    else
      update admin_users set name = v_nm, username = v_un, perms = v_perms, active = coalesce((d->>'active')::boolean, active),
             note = left(coalesce(d->>'note', note), 200) where id = v_id;
      if not found then return jsonb_build_object('ok', false, 'error', 'user'); end if;
      if v_pw <> '' then
        sl := gen_random_uuid()::text;
        update admin_users set salt = sl, pw_hash = adm_pw_new(v_pw), fail_count = 0, locked_until = 0 where id = v_id;
        -- a new password signs the member out everywhere
        update admin_sessions set revoked_at = now(), revoked_by = 'Owner (new password)' where user_id = v_id and revoked_at is null;
      end if;
      if not coalesce((d->>'active')::boolean, true) then
        update admin_sessions set revoked_at = now(), revoked_by = 'Owner (paused)' where user_id = v_id and revoked_at is null;
      end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id);

  elsif p_action = 'team_login' then
    -- v62: owner: team sign-in on / off (off also stops the members' sessions at once)
    insert into settings values ('team_login', case when coalesce((d->>'on')::boolean, false) then 'on' else 'off' end)
      on conflict (key) do update set value = excluded.value;
    perform set_config('cbt.detail', case when coalesce((d->>'on')::boolean, false) then 'on' else 'off' end, true);
    return jsonb_build_object('ok', true);

  elsif p_action = 'team_2fa' then
    -- owner: require two-step sign-in for every team member (on / off)
    insert into settings values ('team_2fa_required', case when coalesce((d->>'on')::boolean, false) then '1' else '0' end)
      on conflict (key) do update set value = excluded.value;
    perform set_config('cbt.detail', case when coalesce((d->>'on')::boolean, false) then 'on' else 'off' end, true);
    return jsonb_build_object('ok', true);

  elsif p_action = 'user_delete' then
    v_id := nullif(d->>'id', '')::uuid;
    select name into v_nm from admin_users where id = v_id;
    perform set_config('cbt.detail', left(coalesce(v_nm, ''), 120), true);
    delete from admin_users where id = v_id;
    return jsonb_build_object('ok', true);

  elsif p_action = 'session_revoke' then
    v_id := nullif(d->>'id', '')::uuid;
    if v_id = v_sid then return jsonb_build_object('ok', false, 'error', 'current'); end if;
    select coalesce(u.name, 'Owner') || ' · ' || s.device into v_nm from admin_sessions s left join admin_users u on u.id = s.user_id where s.id = v_id;
    perform set_config('cbt.detail', left(coalesce(v_nm, ''), 120), true);
    update admin_sessions set revoked_at = now(), revoked_by = 'Owner' where id = v_id and revoked_at is null;
    return jsonb_build_object('ok', true);

  elsif p_action = 'sessions_revoke' then
    -- everyone except this session; or only one member's sessions (user_id); or only the owner's other sessions (owner_only)
    update admin_sessions set revoked_at = now(), revoked_by = 'Owner'
     where revoked_at is null and id is distinct from v_sid
       and (case when coalesce((d->>'owner_only')::boolean, false) then user_id is null
                 when nullif(d->>'user_id', '') is not null then user_id = (d->>'user_id')::uuid
                 else true end);
    get diagnostics n = row_count;
    perform set_config('cbt.detail', n || ' session(s)', true);
    return jsonb_build_object('ok', true, 'count', n);

  elsif p_action = 'owner_password' then
    -- the owner changes the admin password: needs the current one; other owner sessions are signed out
    if adm_locked('pw') then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
    select value into h from settings where key = 'admin_hash';
    select value into asl from settings where key = 'admin_salt';
    if h is null or not adm_pw_ok(asl, h, d->>'current') then perform adm_fail('pw', false); return jsonb_build_object('ok', false, 'error', 'current_pw'); end if;
    perform adm_fail('pw', true);
    if adm_pw_weak(d->>'new_pw') then return jsonb_build_object('ok', false, 'error', 'short'); end if;
    perform set_admin_password(d->>'new_pw');
    update admin_sessions set revoked_at = now(), revoked_by = 'Owner (new password)'
     where user_id is null and revoked_at is null and id is distinct from v_sid;
    return jsonb_build_object('ok', true);

  elsif p_action = 'self_password' then
    if v_uid is null then return jsonb_build_object('ok', false, 'error', 'owner'); end if;
    if adm_locked('pw') then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
    if not exists (select 1 from admin_users where id = v_uid and adm_pw_ok(salt, pw_hash, d->>'current')) then
      perform adm_fail('pw', false); return jsonb_build_object('ok', false, 'error', 'current_pw');
    end if;
    perform adm_fail('pw', true);
    if adm_pw_weak(d->>'new_pw') then return jsonb_build_object('ok', false, 'error', 'short'); end if;
    sl := gen_random_uuid()::text;
    update admin_users set salt = sl, pw_hash = adm_pw_new(d->>'new_pw') where id = v_uid;
    update admin_sessions set revoked_at = now(), revoked_by = 'self (new password)'
     where user_id = v_uid and revoked_at is null and id is distinct from v_sid;
    return jsonb_build_object('ok', true);

  elsif p_action = 'self_sessions' then
    return jsonb_build_object('ok', true, 'current', v_sid,
      'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'device', s.device, 'ip', s.ip, 'created_at', s.created_at,
                   'last_seen', s.last_seen, 'active', s.revoked_at is null and s.expires_at > now()) order by s.last_seen desc)
                 from admin_sessions s where s.user_id is not distinct from v_uid and s.revoked_at is null and s.expires_at > now()), '[]'::jsonb));

  elsif p_action = 'self_revoke' then
    update admin_sessions set revoked_at = now(), revoked_by = 'self'
     where id = nullif(d->>'id', '')::uuid and user_id is not distinct from v_uid and id <> v_sid and revoked_at is null;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function cbt_private.admin_team_core(text, text, jsonb) from public, anon, authenticated;

create or replace function public.cbt_admin_team(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare r jsonb;
begin
  perform cbt_private.adm_ctx_clear();
  perform set_config('cbt.fn', 'cbt_admin_team', true); perform set_config('cbt.act', coalesce(p_action, ''), true);
  r := cbt_private.admin_team_core(p_pw, p_action, p_data);
  perform cbt_private.admin_after(r, 'cbt_admin_team');
  return r;
end $$;
grant execute on function public.cbt_admin_team(text, text, jsonb) to anon, authenticated;

-- ---------- two-step sign-in for the signed-in account (owner or member); the owner can also reset a member's ----------
create or replace function cbt_private.admin_2fa_core(p_pw text, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  e text; d jsonb := coalesce(p_data, '{}'::jsonb); v_uid uuid; v_sid uuid; v_acct text; r admin_totp%rowtype;
  v_sec text; v_codes text[]; v_label text; v_id uuid; n int;
begin
  e := admin_ok(p_pw);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  v_sid := nullif(current_setting('cbt.sid', true), '')::uuid;
  if v_sid is null then return jsonb_build_object('ok', false, 'error', 'session'); end if;   -- only from a sign-in session
  v_uid := nullif(current_setting('cbt.uid', true), '')::uuid;
  v_acct := coalesce(v_uid::text, 'owner');
  select * into r from admin_totp where acct = v_acct;

  if p_action = 'status' then
    return jsonb_build_object('ok', true, 'enabled', coalesce(r.enabled, false), 'enabled_at', r.enabled_at,
      'recovery_left', coalesce(array_length(r.recovery, 1), 0),
      'members', case when v_uid is null then coalesce((select jsonb_object_agg(t.user_id::text, t.enabled_at) from admin_totp t
                                                        where t.user_id is not null and t.enabled), '{}'::jsonb) end);

  elsif p_action = 'start' then
    -- needs the password, so a stolen sign-in cannot turn on a code the owner does not have
    if coalesce(r.enabled, false) then return jsonb_build_object('ok', false, 'error', 'already_on'); end if;
    if adm_locked('pw') then return jsonb_build_object('ok', false, 'error', 'pw_locked'); end if;
    if not adm_pw_match(v_uid, d->>'password') then perform adm_fail('pw', false); return jsonb_build_object('ok', false, 'error', 'current_pw'); end if;
    perform adm_fail('pw', true);
    v_sec := adm_b32(adm_rand(20));
    insert into admin_totp (acct, user_id, pending, pending_at) values (v_acct, v_uid, v_sec, now())
      on conflict (acct) do update set pending = excluded.pending, pending_at = now();
    v_label := coalesce((select username from admin_users where id = v_uid), 'owner');
    return jsonb_build_object('ok', true, 'secret', v_sec, 'account', v_label,
      'uri', 'otpauth://totp/Aspiron%20Control:' || v_label || '?secret=' || v_sec || '&issuer=Aspiron%20Control&digits=6&period=30');

  elsif p_action = 'confirm' then
    if r.acct is null or r.pending is null or coalesce(r.enabled, false) or r.pending_at < now() - interval '20 minutes' then
      return jsonb_build_object('ok', false, 'error', 'setup_expired');
    end if;
    e := adm_otp_check(v_acct, d->>'code', true);
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
    v_codes := adm_recovery_codes();
    update admin_totp set secret = pending, pending = null, pending_at = null, enabled = true, enabled_at = now(), fails = 0,
           recovery = (select array_agg(adm_sha(c)) from unnest(v_codes) c) where acct = v_acct;
    -- the account's other sign-ins were made without a code: they are signed out
    update admin_sessions set revoked_at = now(), revoked_by = 'self (2-step sign-in on)'
     where user_id is not distinct from v_uid and revoked_at is null and id <> v_sid;
    get diagnostics n = row_count;
    return jsonb_build_object('ok', true, 'codes', to_jsonb(v_codes), 'signed_out', n);

  elsif p_action = 'off' then
    if not coalesce(r.enabled, false) then return jsonb_build_object('ok', true); end if;
    if adm_locked('pw') then return jsonb_build_object('ok', false, 'error', 'pw_locked'); end if;
    if not adm_pw_match(v_uid, d->>'password') then perform adm_fail('pw', false); return jsonb_build_object('ok', false, 'error', 'current_pw'); end if;
    perform adm_fail('pw', true);
    e := adm_otp_check(v_acct, d->>'code');
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
    delete from admin_totp where acct = v_acct;
    return jsonb_build_object('ok', true);

  elsif p_action = 'recovery' then
    if not coalesce(r.enabled, false) then return jsonb_build_object('ok', false, 'error', 'off'); end if;
    e := adm_otp_check(v_acct, d->>'code');
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
    v_codes := adm_recovery_codes();
    update admin_totp set recovery = (select array_agg(adm_sha(c)) from unnest(v_codes) c) where acct = v_acct;
    return jsonb_build_object('ok', true, 'codes', to_jsonb(v_codes));

  elsif p_action = 'reset' then
    -- the owner turns off a member's two-step sign-in (lost phone); team members are refused before this point
    if v_uid is not null then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
    v_id := nullif(d->>'user_id', '')::uuid;
    select name into v_label from admin_users where id = v_id;
    perform set_config('cbt.detail', left(coalesce(v_label, ''), 120), true);
    delete from admin_totp where acct = v_id::text;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function cbt_private.admin_2fa_core(text, text, jsonb) from public, anon, authenticated;

create or replace function public.cbt_admin_2fa(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare r jsonb;
begin
  perform cbt_private.adm_ctx_clear();
  perform set_config('cbt.fn', 'cbt_admin_2fa', true); perform set_config('cbt.act', coalesce(p_action, ''), true);
  r := cbt_private.admin_2fa_core(p_pw, p_action, p_data);
  perform cbt_private.admin_after(r, 'cbt_admin_2fa');
  return r;
end $$;
grant execute on function public.cbt_admin_2fa(text, text, jsonb) to anon, authenticated;

-- ---------- F14: nothing in cbt_private can be run from outside, and every SECURITY DEFINER function has pg_temp last ----------
revoke all on all functions in schema cbt_private from public, anon, authenticated;
alter default privileges in schema cbt_private revoke execute on functions from public, anon, authenticated;
do $do$
declare f record; v_sp text;
begin
  for f in
    select p.oid, (select substr(c, 13) from unnest(p.proconfig) c where c like 'search_path=%') sp
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'cbt_private') and p.prosecdef and p.prokind = 'f'
       and not exists (select 1 from pg_depend dp where dp.objid = p.oid and dp.deptype = 'e')
  loop
    if f.sp is null then v_sp := 'cbt_private, public, pg_temp';
    elsif f.sp ~* '(^|,\s*)"?pg_temp"?\s*$' then continue;
    else v_sp := f.sp || ', pg_temp'; end if;
    execute format('alter function %s set search_path = %s', f.oid::regprocedure, v_sp);
  end loop;
  -- The app never uses Supabase Auth, so the "authenticated" role needs nothing: every public cbt_* function keeps
  -- (as an explicit grant) exactly the anon access it has now, and loses PUBLIC / authenticated access. Trigger
  -- functions are never called directly: nobody outside keeps them. (Security Advisor: "Public can execute …")
  for f in
    select p.oid, p.prorettype = 'trigger'::regtype trg, has_function_privilege('anon', p.oid, 'EXECUTE') anon_ok
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'cbt\_%' and p.prokind = 'f'
       and not exists (select 1 from pg_depend dp where dp.objid = p.oid and dp.deptype = 'e')
  loop
    if f.anon_ok and not f.trg then execute format('grant execute on function %s to anon', f.oid::regprocedure); end if;
    execute format('revoke execute on function %s from public, authenticated', f.oid::regprocedure);
    if f.trg then execute format('revoke execute on function %s from anon', f.oid::regprocedure); end if;
  end loop;
  -- G5: the other functions (not SECURITY DEFINER) get a fixed search path too (Security Advisor: "search path mutable")
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'cbt_private') and not p.prosecdef and p.prokind = 'f'
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
       and not exists (select 1 from pg_depend dp where dp.objid = p.oid and dp.deptype = 'e')
  loop
    execute format('alter function %s set search_path = cbt_private, public, pg_temp', f.oid::regprocedure);
  end loop;
  -- G8: row level security on every private table too (the functions that use them are owned by the same role, which
  -- RLS does not limit). Skipped if any table or SECURITY DEFINER function belongs to another role.
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'cbt_private' and c.relkind in ('r', 'p') and c.relowner <> (select oid from pg_roles where rolname = current_user))
     and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname in ('public', 'cbt_private') and p.prosecdef
                    and not exists (select 1 from pg_depend dp where dp.objid = p.oid and dp.deptype = 'e')
                    and p.proowner <> (select oid from pg_roles where rolname = current_user)) then
    for f in select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'cbt_private' and c.relkind in ('r', 'p') and not c.relrowsecurity loop
      execute format('alter table %s enable row level security', f.oid::regclass);
    end loop;
  else
    raise notice 'RLS on cbt_private skipped: some tables or functions belong to another role';
  end if;
end $do$;

notify pgrst, 'reload schema';
-- what was wrapped (team members can use these, as their permissions allow); anything listed as "not wrapped" works for the owner only
select p.proname as admin_function,
       case when pg_get_functiondef(p.oid) like '%cbt-wrap-v35%' then 'wrapped'
            when p.proname in ('cbt_admin_login', 'cbt_admin_me', 'cbt_admin_logout', 'cbt_admin_team', 'cbt_admin_2fa') then 'team (v35)'
            else 'not wrapped (owner only)' end as status
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname like 'cbt\_admin%' order by 1;
select 'v35 installed: admin team, sessions, permissions, activity log, two-step sign-in' as status;
