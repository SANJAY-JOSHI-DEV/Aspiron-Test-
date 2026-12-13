-- =====================================================================
--  v126: referral data follows the student, and a deleted student's number starts clean (security audit)
--  Referral codes, who-brought-whom and result alerts are kept by phone number. Before:
--   - a number change (the student, or the admin in Edit details) left them on the OLD number: purchases through the
--     link the student had shared rewarded the old number, and the student saw a fresh code with nothing earned;
--   - deleting a student left them (and the wallet) on the number: whoever was approved on that number later saw the
--     previous student's referral code, history and wallet money, and could spend that money.
--  Now a number change moves the referral code, who-brought-whom, the one-reward mark and result alerts to the new
--  number (with the orders and the wallet, v124). Deleting a student removes their referral code, who-brought-whom
--  and result alerts, and marks the number as left (cbt_private.vacated_mobiles): wallet money and rewards from before
--  that are not shown or spendable on that number any more. A waiting request that is rejected or replaced is not a student:
--  nothing referral- or wallet-related changes for it. The wallet rows stay, so the owner's money report and
--  past orders do not change. Earned rewards of OTHER students (who referred the deleted one) stay.
--  Installing this file changes no existing row: numbers of students deleted BEFORE it are not marked, so every wallet,
--  referral and order shows exactly as before; only deletes and number changes made afterwards use the new rules.
--  The function bodies are the current ones (v124 move_mobile, v112 student_wipe, v53 wallet_balance, v71 refer_info)
--  with only the marked lines changed. Running those files again AFTER this one puts the old versions back: then run
--  this file again.  Run in Supabase -> SQL Editor after v125. Safe to run again. v35 does not need to run again.
-- =====================================================================

-- a number whose student was deleted, and when: what was on it before then belongs to nobody now
create table if not exists cbt_private.vacated_mobiles (mobile text not null, at timestamptz not null default now());
create index if not exists vacated_mobiles_m on cbt_private.vacated_mobiles (mobile, at desc);
alter table cbt_private.vacated_mobiles enable row level security;
revoke all on cbt_private.vacated_mobiles from public, anon, authenticated;
create or replace function cbt_private.mobile_since(p_mobile text) returns timestamptz
language sql stable security definer set search_path = cbt_private, pg_temp as $$
  select coalesce(max(at), '-infinity'::timestamptz) from cbt_private.vacated_mobiles where mobile = p_mobile
$$;
revoke all on function cbt_private.mobile_since(text) from public, anon, authenticated;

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
  -- v126: referral code, who-brought-whom, the one-reward-per-new-student mark and result alerts move too
  update cbt_private.refer_codes set mobile = v_new where mobile = v_old and not exists (select 1 from cbt_private.refer_codes where mobile = v_new);
  delete from cbt_private.refer_codes where mobile = v_old;
  update cbt_private.refer_links set referrer = v_new where referrer = v_old and mobile <> v_new;
  update cbt_private.refer_links set mobile = v_new
   where mobile = v_old and referrer <> v_new and not exists (select 1 from cbt_private.refer_links where mobile = v_new);
  delete from cbt_private.refer_links where referrer = v_old or mobile = v_old;
  update cbt_private.wallet_txn set ref_mobile = v_new
   where kind = 'refer' and ref_mobile = v_old and not exists (select 1 from cbt_private.wallet_txn where kind = 'refer' and ref_mobile = v_new);
  if to_regclass('public.cbt_result_alerts') is not null then
    delete from public.cbt_result_alerts a where a.mobile = v_new
      and exists (select 1 from public.cbt_result_alerts b where b.mobile = v_old and b.test_id = a.test_id);
    update public.cbt_result_alerts set mobile = v_new where mobile = v_old;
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

-- ---------- deleting a student (from v112) ----------
create or replace function cbt_private.student_wipe() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare x text[];
begin
  foreach x slice 1 in array array[
      ['cbt_private.results','student_id'], ['cbt_private.sessions','student_id'], ['cbt_private.bookmarks','student_id'],
      ['cbt_private.reports','student_id'], ['cbt_private.mistake_done','student_id'], ['cbt_private.series_access','student_id'],
      ['cbt_private.ann_reads','student_id'], ['cbt_private.rate_hits','student_id'], ['cbt_private.student_lang','student_id'],
      ['cbt_private.student_tokens','student_id'], ['cbt_private.mobile_changes','student_id'], ['cbt_private.overall_rank','student_id'],
      ['public.cbt_device_info','student_id'], ['public.cbt_device_swaps','student_id'],
      ['public.cbt_suspensions','student_id'], ['public.cbt_cheat_flags','student_id'],
      ['public.cbt_push_subs','mobile'], ['public.cbt_test_alerts','mobile'],
      ['public.cbt_result_alerts','mobile']] loop   -- v126: + result alerts
    if to_regclass(x[1]) is not null and exists (select 1 from pg_attribute
         where attrelid = to_regclass(x[1]) and attname = x[2] and not attisdropped) then
      if x[2] = 'mobile' then
        execute format('delete from %s where %I = $1', x[1], x[2]) using old.mobile;
      else
        execute format('delete from %s where %I::text = $1', x[1], x[2]) using old.id::text;
      end if;
    end if;
  end loop;
  -- v111: the student's reviews STAY (name, stars, text, reply). Only the phone number on them is removed.
  if to_regclass('public.cbt_reviews') is not null then update public.cbt_reviews set mobile = '' where student_id = old.id; end if;
  if to_regclass('cbt_private.test_reviews') is not null then update cbt_private.test_reviews set mobile = '' where student_id = old.id; end if;
  -- v126: a real student (not a waiting request, which never held the number: rejecting or replacing one changes
  -- nothing here): their referral code and who-brought-whom go, and the number is marked as left, so its old wallet
  -- and purchases are not shown to the next person who gets it (the rows stay for the owner's accounts)
  if old.status is distinct from 'pending' then
    delete from cbt_private.refer_codes where mobile = old.mobile;
    delete from cbt_private.refer_links where referrer = old.mobile or mobile = old.mobile;
    insert into cbt_private.vacated_mobiles (mobile) values (old.mobile);
  end if;
  return old;
end $$;
revoke all on function cbt_private.student_wipe() from public, anon, authenticated;

-- ---------- wallet (from v53): only what came after the number was last left ----------
create or replace function cbt_private.wallet_balance(p_mobile text) returns int
language sql stable security definer set search_path = cbt_private, public, pg_temp as $$
  select (coalesce((select sum(amount) from cbt_private.wallet_txn where mobile = p_mobile and at > cbt_private.mobile_since(p_mobile)), 0)   -- v126
        - coalesce((select sum(wallet_used) from public.cbt_store_orders o where o.mobile = p_mobile and o.wallet_used > 0
                     and o.status in ('paid', 'pending') and o.created_at > cbt_private.mobile_since(p_mobile)), 0))::int
$$;
revoke all on function cbt_private.wallet_balance(text) from public, anon, authenticated;

create or replace function cbt_private.refer_info(p_mobile text) returns jsonb
language sql stable security definer set search_path = cbt_private, public, pg_temp as $$
  select jsonb_build_object('ok', true,
    'code', (select code from cbt_private.refer_codes where mobile = p_mobile),
    'reward', s.reward, 'active', s.active,
    'joined', (select count(*) from cbt_private.refer_links where referrer = p_mobile),
    'bought', (select count(*) from cbt_private.wallet_txn where mobile = p_mobile and kind = 'refer' and at > cbt_private.mobile_since(p_mobile)),   -- v126
    'earned', (select coalesce(sum(amount), 0) from cbt_private.wallet_txn where mobile = p_mobile and kind = 'refer' and at > cbt_private.mobile_since(p_mobile)),
    'balance', greatest(0, cbt_private.wallet_balance(p_mobile)),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'amount', h.amount,
        'kind', h.kind,
        'order', h.order_code,
        'note', case when h.kind = 'refer' then 'Referral reward' else coalesce(nullif(h.public_note, ''), case when h.amount < 0 then 'Removed by us' else 'Added by us' end) end,
        'at', floor(extract(epoch from h.at) * 1000)::bigint) order by h.at desc)
      from (select * from cbt_private.wallet_txn where mobile = p_mobile and at > cbt_private.mobile_since(p_mobile) order by at desc limit 30) h), '[]'::jsonb))
  from cbt_private.refer_settings s where s.id = 1
$$;
revoke all on function cbt_private.refer_info(text) from public, anon, authenticated;

select 'v126 installed: referral data follows the student; a deleted student''s number starts clean' as status;
