-- =====================================================================
--  v124: the wallet moves with the student when the number changes (security audit, move_mobile)
--  Changing a student's number (the student, or the admin in Edit details) moved the store orders to the new number
--  but not the wallet money (referral rewards, money added by the admin, cbt_private.wallet_txn). The wallet adds up
--  by number, so the OLD number then showed the full money again, and whoever got that number later (a new access
--  request, or a student moving to it) could spend it; the new number showed a minus.
--  Now the wallet entries move to the new number with the orders, and a student cannot move to a number that still
--  has wallet entries (as with orders). The admin's own moves are unchanged otherwise.
--  The function body is the current one (v45) with only the marked lines changed. Running v44 or v45 again AFTER
--  this one puts the old version back: then run this file again.
--  Run in Supabase -> SQL Editor after v123. Safe to run again. v35 does not need to run again.
-- =====================================================================

create or replace function cbt_private.move_mobile(p_sid uuid, p_new text, p_by text, p_admin boolean)
returns text language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_old text; v_new text := right(regexp_replace(coalesce(p_new, ''), '\D', '', 'g'), 10); o record;
begin
  if v_new !~ '^[6-9][0-9]{9}$' then return 'mobile'; end if;
  select mobile into v_old from cbt_private.students where id = p_sid for update;
  if not found then return 'not_found'; end if;
  if v_old = v_new then return null; end if;
  select id, status into o from cbt_private.students where mobile = v_new;
  if found then
    -- only the admin may replace a waiting access request that used the new number
    if p_admin and o.status = 'pending' then delete from cbt_private.students where id = o.id;
    else return 'taken'; end if;
  end if;

  -- v45: a student (not the admin) cannot take a number that belongs to someone else's store order, waiting list,
  -- rejected request or (in the last 90 days) another student's previous number: that would move their purchase
  if not p_admin and (
       (to_regclass('public.cbt_store_orders') is not null and exists (select 1 from public.cbt_store_orders where mobile = v_new))
    or (to_regclass('public.cbt_store_notify') is not null and exists (select 1 from public.cbt_store_notify where mobile = v_new))
    or exists (select 1 from cbt_private.request_blocks where mobile = v_new)
    or (to_regclass('cbt_private.wallet_txn') is not null and exists (select 1 from cbt_private.wallet_txn where mobile = v_new))   -- v124
    or exists (select 1 from cbt_private.mobile_changes where old_mobile = v_new and student_id <> p_sid and at > now() - interval '90 days')) then
    return 'taken';
  end if;

  update cbt_private.students set mobile = v_new where id = p_sid;

  if to_regclass('public.cbt_store_orders') is not null then
    update public.cbt_store_orders set mobile = v_new where mobile = v_old;
  end if;
  -- v124: the wallet (rewards, money added by the admin) moves with the orders that used it
  if to_regclass('cbt_private.wallet_txn') is not null then
    update cbt_private.wallet_txn set mobile = v_new where mobile = v_old;
  end if;
  if to_regclass('public.cbt_push_subs') is not null then
    update public.cbt_push_subs set mobile = v_new where mobile = v_old;
  end if;
  if to_regclass('public.cbt_test_alerts') is not null then
    delete from public.cbt_test_alerts a where a.mobile = v_new
      and exists (select 1 from public.cbt_test_alerts b where b.mobile = v_old and b.test_id = a.test_id);
    update public.cbt_test_alerts set mobile = v_new where mobile = v_old;
  end if;
  if to_regclass('public.cbt_reviews') is not null then
    update public.cbt_reviews set mobile = v_new where student_id = p_sid or mobile = v_old;
  end if;
  if to_regclass('public.cbt_store_notify') is not null then
    delete from public.cbt_store_notify a where a.mobile = v_new
      and exists (select 1 from public.cbt_store_notify b where b.mobile = v_old and b.item_id = a.item_id);
    update public.cbt_store_notify set mobile = v_new where mobile = v_old;
  end if;
  delete from cbt_private.request_blocks where mobile = v_new;

  insert into cbt_private.mobile_changes (student_id, old_mobile, new_mobile, by_who) values (p_sid, v_old, v_new, p_by);
  return null;
end $$;
revoke all on function cbt_private.move_mobile(uuid, text, text, boolean) from public, anon, authenticated;

select 'v124 installed: the wallet moves with a number change' as status;
