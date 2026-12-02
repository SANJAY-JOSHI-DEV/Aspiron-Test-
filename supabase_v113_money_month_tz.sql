-- =====================================================================
--  v113: Payments → "Money this month": the month starts at 00:00 India time, not 11:00
--
--  Bug (v59): the month window was built as  to_timestamp('2026-12-01') at time zone 'Asia/Kolkata'  and stored in a
--  timestamptz variable. The database clock is UTC, so the window started at 11:00 India time on the 1st. Orders approved
--  between 00:00 and 11:00 on the 1st were counted in the PREVIOUS month (and missing from the right one), so "Money this
--  month" disagreed with "Day by day" and the payment list by exactly those orders. Same for wallet entries.
--  Fix: the window is 00:00 India time on the 1st up to 00:00 India time on the 1st of the next month.
--  Nothing else changes (same numbers, same permission). Read-only. Safe to run again.
-- =====================================================================

create or replace function public.cbt_admin_money(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; d jsonb := coalesce(p_data, '{}'::jsonb); v_from timestamptz; v_to timestamptz;
        r record; w record; v_ret int := 0;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  if p_action <> 'month' then return jsonb_build_object('ok', false, 'error', 'action'); end if;
  if coalesce(d->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('ok', false, 'error', 'date'); end if;
  -- the month runs from 00:00 on the 1st to 00:00 on the 1st of the next month, India time
  v_from := (d->>'month' || '-01')::timestamp at time zone 'Asia/Kolkata';
  v_to   := ((d->>'month' || '-01')::timestamp + interval '1 month') at time zone 'Asia/Kolkata';

  -- store orders approved in the month (by the day they were paid; older orders by the day they were made)
  select count(*) filter (where true) as n,
         coalesce(sum(coalesce(o.list_price, o.amount + coalesce(o.coupon_off, 0) + coalesce(o.wallet_used, 0))), 0) as list_total,
         coalesce(sum(coalesce(o.coupon_off, 0)), 0) as discount,
         coalesce(sum(o.amount), 0) as upi,
         coalesce(sum(coalesce(o.wallet_used, 0)), 0) as wallet_used,
         count(*) filter (where o.refer_code is not null) as refer_n,
         coalesce(sum(coalesce(o.list_price, o.amount + coalesce(o.coupon_off, 0) + coalesce(o.wallet_used, 0)))
           filter (where o.refer_code is not null), 0) as refer_sales,
         coalesce(sum(coalesce(o.promo_rate, 0)) filter (where o.promo_valid), 0) as promo
    into r
    from public.cbt_store_orders o
   where o.status = 'paid'
     and coalesce(o.paid_at, o.created_at) >= v_from and coalesce(o.paid_at, o.created_at) < v_to;

  -- wallet movements in the month
  select coalesce(sum(amount) filter (where kind = 'admin' and amount > 0), 0) as put,
         coalesce(sum(-amount) filter (where kind = 'admin' and amount < 0), 0) as taken,
         coalesce(sum(amount) filter (where kind = 'refer'), 0) as rewards,
         count(*) filter (where kind = 'refer') as reward_n
    into w
    from cbt_private.wallet_txn
   where at >= v_from and at < v_to;

  return jsonb_build_object('ok', true, 'month', d->>'month',
    'orders', r.n,
    'sales', r.list_total,
    'discount', r.discount,
    'net_sales', r.list_total - r.discount,
    'upi', r.upi,
    'wallet_used', r.wallet_used,
    'returned', w.put - w.taken,
    'returned_in', w.put,
    'returned_out', w.taken,
    'rewards', w.rewards,
    'reward_n', w.reward_n,
    'refer_orders', r.refer_n,
    'refer_sales', r.refer_sales,
    'promo', r.promo,
    'after_returns', (r.list_total - r.discount) - (w.put - w.taken),
    'profit', (r.list_total - r.discount) - (w.put - w.taken) - w.rewards - r.promo,
    'entries', coalesce((select jsonb_agg(x order by x.at desc) from (
        select t.kind, t.amount, t.order_code, t.note, t.public_note,
               coalesce(s.name, 'Student') as name, t.mobile,
               floor(extract(epoch from t.at) * 1000)::bigint as at
          from cbt_private.wallet_txn t
          left join cbt_private.students s on s.mobile = t.mobile
         where t.at >= v_from and t.at < v_to
         order by t.at desc limit 200) x), '[]'::jsonb));
end $$;
revoke all on function public.cbt_admin_money(text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_admin_money(text, text, jsonb) to anon;

notify pgrst, 'reload schema';
select 'v59 installed: monthly money summary (cbt_admin_money)' as status;

notify pgrst, 'reload schema';
