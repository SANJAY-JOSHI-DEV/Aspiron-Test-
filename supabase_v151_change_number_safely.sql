-- =====================================================================
--  (On 28 Dec 2026 this file was called supabase_v150_change_number_safely.sql: where that ran, this one is installed.)
--  v151: a student changes their own mobile number safely, and the admin finds them by the old number
--
--  The server part of "Change my number" exists since v44 (cbt_me 'mobile'). This file closes its gaps:
--   1. The ACCESS CODE is asked again. Before, anyone holding an unlocked phone (a friend, a lost phone) could move the
--      account to another number. At most 10 tries an hour for each student, so the code cannot be guessed.
--   2. "2 changes in 30 days" is now counted under a lock, so requests sent together cannot pass it.
--   3. A waiting deletion request, influencer leads and the courier's number of printed books move to the new number too.
--  Admin (cbt_admin_edit 'info', right: Students, view):
--   4. {"moves": true} = every number change (student, old, new, when, by whom), for the badge and the search by old number.
--   5. The e-mail typed in the app before this version was only in the kept profile: it is shown when there is no other.
--  Changes no existing row. Run once after v150_series_schedule (v35 not needed). Safe to run again. Run it again after re-running v44 or v126.
-- =====================================================================

create or replace function public.cbt_me(p_mobile text, p_code text, p_device text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_sid uuid; s record; d jsonb := coalesce(p_data, '{}'::jsonb); v_nm text; v_em text; v_e text; v_n int; c jsonb;
begin
  a := cbt_private.auth(p_mobile, p_code, p_device);
  if not coalesce((a->>'ok')::boolean, false) then return a; end if;
  v_sid := (a->>'id')::uuid;

  if p_action = 'mobile' then
    if not cbt_private.rate_ok(v_sid, 'mobchange', 10) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
    -- v151: one change at a time for this student, so the count below is right
    select id, name, mobile, email into s from cbt_private.students where id = v_sid for update;
    select count(*) into v_n from cbt_private.mobile_changes where student_id = v_sid and by_who = 'student' and at > now() - interval '30 days';
    if v_n >= 2 then return jsonb_build_object('ok', false, 'error', 'mobile_limit'); end if;
    -- v151: the real access code, never the phone's sign-in token. The errors have their own names: 'invalid' would sign the phone out
    if btrim(coalesce(d->>'code', '')) = '' or btrim(d->>'code') ilike 'st1.%' then return jsonb_build_object('ok', false, 'error', 'code'); end if;
    c := cbt_private.check_code(s.mobile, btrim(d->>'code'));
    if not coalesce((c->>'ok')::boolean, false) then
      return case c->>'error' when 'locked' then jsonb_build_object('ok', false, 'error', 'code_locked', 'wait', c->'wait')
                              when 'busy' then jsonb_build_object('ok', false, 'error', 'busy')
                              else jsonb_build_object('ok', false, 'error', 'code') end;
    end if;
    begin
      v_e := cbt_private.move_mobile(v_sid, d->>'mobile', 'student', false);
    exception when unique_violation then v_e := 'taken';   -- two students asked for the same number at the same moment
    end;
    if v_e is not null then return jsonb_build_object('ok', false, 'error', v_e); end if;
    return jsonb_build_object('ok', true, 'mobile', (select mobile from cbt_private.students where id = v_sid));
  end if;

  select id, name, mobile, email into s from cbt_private.students where id = v_sid;
  if p_action = 'get' then
    select count(*) into v_n from cbt_private.mobile_changes where student_id = v_sid and by_who = 'student' and at > now() - interval '30 days';
    return jsonb_build_object('ok', true, 'name', s.name, 'mobile', s.mobile, 'email', s.email, 'mobile_left', greatest(0, 2 - v_n));
  end if;

  if p_action = 'save' then
    v_nm := left(btrim(regexp_replace(regexp_replace(coalesce(d->>'name', ''), '[<>"`]', '', 'g'), '\s+', ' ', 'g')), 60);
    if length(v_nm) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
    v_em := cbt_private.clean_email(d->>'email');
    if v_em <> '' and v_em !~ '^[^@]+@[^@]+\.[^@]+$' then return jsonb_build_object('ok', false, 'error', 'email'); end if;
    update cbt_private.students set name = v_nm, email = v_em where id = v_sid;
    return jsonb_build_object('ok', true, 'name', v_nm, 'email', v_em);
  end if;

  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_me(text, text, text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_me(text, text, text, text, jsonb) to anon;

-- ---------- the last places that kept the old number ----------
do $do$
declare d text; b text := '  insert into cbt_private.mobile_changes (student_id, old_mobile, new_mobile, by_who)';
begin
  d := pg_get_functiondef('cbt_private.move_mobile(uuid,text,text,boolean)'::regprocedure);
  if d like '%: a waiting deletion request%' then return; end if;   -- already installed (first named v150)
  if d not like '%v126%' or (length(d) - length(replace(d, b, ''))) <> length(b) then raise exception 'v151: run supabase_v126_refer_follows_student.sql first, then this file'; end if;
  execute replace(d, b, $n$  -- v151: a waiting deletion request, influencer leads (reviews keep the number they were written with, v112)
  if to_regclass('cbt_private.delete_requests') is not null then
    update cbt_private.delete_requests set mobile = v_new where student_id = p_sid and status = 'pending';
  end if;
  if to_regclass('cbt_private.store_ship') is not null then   -- the courier's number of this student's printed books (their orders are already on v_new)
    update cbt_private.store_ship set phone = v_new where phone = v_old and code in (select code from public.cbt_store_orders where mobile = v_new);
  end if;
  if to_regclass('public.cbt_promo_leads') is not null then
    delete from public.cbt_promo_leads a where a.mobile = v_old
      and exists (select 1 from public.cbt_promo_leads b where b.mobile = v_new and b.code = a.code);
    update public.cbt_promo_leads set mobile = v_new where mobile = v_old;
  end if;

$n$ || b);
end $do$;

-- ---------- admin: all number changes; the e-mail from the kept profile ----------
do $do$
declare p regprocedure := coalesce(to_regprocedure('cbt_private.cbt_admin_edit__core(text,text,jsonb)'), to_regprocedure('public.cbt_admin_edit(text,text,jsonb)'));
        d text; b text := '  if p_action = ''info'' then'; e text := '''ok'', true, ''email'', s.email,';
begin
  if p is null then raise exception 'v151: run supabase_v44_edit_details.sql and supabase_v35_admin_team.sql first'; end if;
  d := pg_get_functiondef(p);
  if d like '%: every number change%' then return; end if;   -- already installed (first named v150)
  if (length(d) - length(replace(d, b, ''))) <> length(b) or (length(d) - length(replace(d, e, ''))) <> length(e) then
    raise exception 'v151: cbt_admin_edit is not the expected version; nothing was changed'; end if;
  d := replace(d, e, '''ok'', true, ''email'', coalesce(nullif(s.email, ''''), (select cbt_private.clean_email(k.keep->''pf''->>''email'') from cbt_private.students k where k.id = s.id), ''''),');
  d := replace(d, b, $n$  if p_action = 'info' and d->>'moves' = 'true' then   -- v151: every number change, newest first
    return jsonb_build_object('ok', true, 'moves', coalesce((select jsonb_agg(jsonb_build_object('id', x.student_id, 'old', x.old_mobile, 'new', x.new_mobile,
               'by', x.by_who, 'at', (extract(epoch from x.at) * 1000)::bigint) order by x.at desc, x.id desc)
             from (select * from cbt_private.mobile_changes order by at desc, id desc limit 2000) x), '[]'::jsonb));
  end if;

$n$ || b);
  execute d;   -- the same function with the same owner and rights
end $do$;

notify pgrst, 'reload schema';
select 'v151 installed: number change asks for the access code; the admin finds students by their old number' as status;
