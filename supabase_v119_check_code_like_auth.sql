-- =====================================================================
--  v119: the second code check (check_code) follows the same rules as the sign-in (security audit, check_code)
--  check_code is used by "My phones" (cbt_devices), "sign out a phone" (cbt_device_swap), the suspension check
--  (cbt_suspension) and joining an email / Google login (student_link). It was older than the sign-in rules, so:
--   1. an address stopped after 100 wrong codes in an hour (v76) could go on trying codes here, and its wrong codes
--      (and unknown numbers) were not counted. Now they are counted and stopped, as in the sign-in.
--   2. it said "waiting for approval" for ANY code on a number that asked to join, so anyone could find out who
--      asked. Now only the right code (or the phone's own token) hears "pending"; anyone else gets "invalid" (v76).
--   3. a sign-in token copied to ANOTHER phone was accepted here (the sign-in refuses it, v43). Now "My phones" and
--      "sign out a phone" give the phone, and a token only works on the phone it was made for.
--  Also: "sign out a phone" removed the old phone (and used one of the 2 swaps a day) before the final sign-in
--  check; when that check failed the phone stayed removed. Now nothing changes unless the sign-in on this phone works.
--  Students who use the app normally see no change. Run in Supabase -> SQL Editor after v118. Safe to run again.
--  v35 does not need to run again.
-- =====================================================================

-- a third argument (the phone) is added: the old 2-argument version goes first, or calls become ambiguous
drop function if exists cbt_private.check_code(text, text);
create or replace function cbt_private.check_code(p_mobile text, p_code text, p_device text default null)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare s cbt_private.students%rowtype; m text := cbt_private.norm_mobile(p_mobile); c text := cbt_private.norm_code(p_code); t bigint := cbt_private.now_ms();
        v_tok boolean := false; v_ip text := coalesce(cbt_private.adm_raw_ip(), '');
begin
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
end; $$;
revoke all on function cbt_private.check_code(text, text, text) from public, anon, authenticated;

-- ---------- cbt_devices (from v21): the phone is given to the check ----------
create or replace function public.cbt_devices(p_mobile text, p_code text, p_device text, p_label text default '')
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; s cbt_private.students%rowtype; v_used int;
begin
  a := cbt_private.check_code(p_mobile, p_code, p_device);   -- v119
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  select * into s from cbt_private.students where id = (a->>'id')::uuid;
  select count(*) into v_used from public.cbt_device_swaps where student_id = s.id and at > now() - interval '24 hours';
  return jsonb_build_object('ok', true, 'max', s.max_devices, 'swaps_left', greatest(0, 2 - v_used),
    'this_ok', p_device = any(coalesce(s.devices, '{}')),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'key', left(md5('dev|' || d), 12),
        'label', coalesce(nullif(i.label, ''), 'Phone ' || n),
        'last', (extract(epoch from coalesce(i.last_seen, s.last_seen)) * 1000)::bigint,
        'this', d = p_device) order by n)
      from unnest(coalesce(s.devices, '{}')) with ordinality as x(d, n)
      left join public.cbt_device_info i on i.student_id = s.id and i.device = x.d), '[]'::jsonb));
end; $$;
revoke all on function public.cbt_devices(text, text, text, text) from public, authenticated;
grant execute on function public.cbt_devices(text, text, text, text) to anon;

-- ---------- cbt_device_swap (from v21): the phone is given to the check; nothing changes unless the sign-in works ----------
create or replace function public.cbt_device_swap(p_mobile text, p_code text, p_device text, p_remove text, p_label text default '')
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; s cbt_private.students%rowtype; v_old text; v_used int;
begin
  if p_device is null or length(p_device) < 8 then return jsonb_build_object('ok', false, 'error', 'device'); end if;
  a := cbt_private.check_code(p_mobile, p_code, p_device);   -- v119
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  select * into s from cbt_private.students where id = (a->>'id')::uuid for update;
  select d into v_old from unnest(coalesce(s.devices, '{}')) as x(d) where left(md5('dev|' || d), 12) = p_remove and d <> p_device limit 1;
  if v_old is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select count(*) into v_used from public.cbt_device_swaps where student_id = s.id and at > now() - interval '24 hours';
  if v_used >= 2 then return jsonb_build_object('ok', false, 'error', 'swap_limit'); end if;
  begin
    update cbt_private.students set devices = array_remove(devices, v_old) where id = s.id;
    delete from public.cbt_device_info where student_id = s.id and device = v_old;
    insert into public.cbt_device_swaps (student_id, removed, added) values (s.id, v_old, p_device);
    a := cbt_private.auth(p_mobile, p_code, p_device);     -- registers this phone, exactly like a login
    -- v119: the sign-in on this phone failed: undo the removal and the swap (the answer says why)
    if coalesce((a->>'ok')::boolean, false) is not true then raise exception using errcode = 'P0001', message = 'cbt_swap_undo'; end if;
  exception when sqlstate 'P0001' then
    if sqlerrm = 'cbt_swap_undo' then return a; end if;
    raise;
  end;
  insert into public.cbt_device_info (student_id, device, label) values (s.id, p_device, left(coalesce(p_label, ''), 60))
    on conflict (student_id, device) do update set label = excluded.label, last_seen = now();
  return jsonb_build_object('ok', true, 'name', a->>'name', 'mobile', a->>'mobile', 'now', cbt_private.now_ms());
end; $$;
revoke all on function public.cbt_device_swap(text, text, text, text, text) from public, authenticated;
grant execute on function public.cbt_device_swap(text, text, text, text, text) to anon;

notify pgrst, 'reload schema';
select 'v119 installed: check_code follows the sign-in rules' as status;
