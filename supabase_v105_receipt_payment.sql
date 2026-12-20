-- =====================================================================
--  v105: how an order was paid, on the student's receipt (needs v103)
--
--  cbt_my_orders gets two more fields per order, for the receipt in My purchases:
--    via : 'UPI' (a transaction id was given), 'Wallet' (paid from the wallet), 'Free' (₹0) or 'Online'
--    ref : the LAST 4 characters of the transaction id only (e.g. "4821"), never the whole id
--  Everything else is the same as v103 (orders, free access, deletion request).
--
--  Run ONCE in Supabase → SQL Editor (after v103). Safe to run again. v35 does not need to be run again.
--  Until it is run the receipt simply leaves out the "Paid via" line.
-- =====================================================================
do $$ begin
  if to_regclass('cbt_private.access_dates') is null then
    raise exception 'Run supabase_v103_free_access.sql first, then this file';
  end if;
end $$;

create or replace function public.cbt_my_orders(p_mobile text, p_code text, p_device text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; v_m text; v_nm text;
begin
  a := auth(p_mobile, p_code, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  sid := (a->>'id')::uuid;
  select s.mobile, s.name into v_m, v_nm from students s where s.id = sid;
  return jsonb_build_object('ok', true, 'v101', true, 'v103', true, 'v105', true, 'name', v_nm,
    'orders', coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'title', x.item_title, 'amount', x.amount,
        'list', coalesce(x.list_price, x.amount + x.coupon_off + x.wallet_used), 'coupon', coalesce(x.coupon_code, ''), 'off', x.coupon_off,
        'wallet', x.wallet_used, 'at', (extract(epoch from coalesce(x.paid_at, x.created_at)) * 1000)::bigint,
        'via', case when x.amount = 0 and x.wallet_used > 0 then 'Wallet'
                    when coalesce(x.payer, '') = 'Wallet balance' then 'Wallet'
                    when length(regexp_replace(coalesce(x.utr, ''), '\s', '', 'g')) >= 4 then 'UPI'
                    when x.amount = 0 then 'Free'
                    else 'Online' end,
        'ref', case when length(regexp_replace(coalesce(x.utr, ''), '\s', '', 'g')) >= 4
                    then right(regexp_replace(x.utr, '\s', '', 'g'), 4) else '' end) order by x.created_at desc)
      from (select o.* from public.cbt_store_orders o where o.mobile = right(v_m, 10) and o.status = 'paid'
             order by o.created_at desc limit 100) x), '[]'::jsonb),
    'free', coalesce((select jsonb_agg(jsonb_build_object('code', 'FREE-' || upper(left(md5(sid::text || sr.id::text), 6)),
        'title', sr.title, 'at', (extract(epoch from d.at) * 1000)::bigint) order by d.at desc nulls last, sr.title)
      from series_access ac join series sr on sr.id = ac.series_id and sr.active
      left join access_dates d on d.student_id = ac.student_id and d.series_id = ac.series_id
     where ac.student_id = sid
       and not exists (select 1 from public.cbt_store_orders o join public.cbt_store_items i on i.id = o.item_id
                        where o.mobile = right(v_m, 10) and o.status = 'paid' and i.series_id = sr.id::text)), '[]'::jsonb),
    'delete_at', (select (extract(epoch from d.created_at) * 1000)::bigint from delete_requests d where d.student_id = sid and d.status = 'pending'));
end $$;
revoke all on function public.cbt_my_orders(text, text, text) from public, authenticated;
grant execute on function public.cbt_my_orders(text, text, text) to anon;

notify pgrst, 'reload schema';
