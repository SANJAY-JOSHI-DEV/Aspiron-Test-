-- =====================================================================
--  v127: My purchases never shows the orders of a deleted student who had the same number (security audit)
--  Store orders are kept by phone number and stay when a student is deleted (for the owner's accounts). If the number
--  was later given to someone else, that person's My purchases listed the deleted student's orders (series, amounts,
--  coupon, payment method, last 4 of the transaction id), although v102 says they are not shown to anyone else.
--  Now My purchases only lists orders made after the number was last left by a deleted student (v126 marks it).
--  Orders a buyer made before their own account existed still show, as before. The owner's Orders page is unchanged.
--  The function body is the current one (v105) with only the marked lines changed.
--  Run in Supabase -> SQL Editor after v126 (it needs v126). Safe to run again. v35 does not need to run again.
-- =====================================================================
do $$ begin
  if to_regprocedure('cbt_private.mobile_since(text)') is null then
    raise exception 'Run supabase_v126_refer_follows_student.sql first, then this file';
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
               and o.created_at > mobile_since(right(v_m, 10))   -- v127: not the orders of a deleted student who had this number
             order by o.created_at desc limit 100) x), '[]'::jsonb),
    'free', coalesce((select jsonb_agg(jsonb_build_object('code', 'FREE-' || upper(left(md5(sid::text || sr.id::text), 6)),
        'title', sr.title, 'at', (extract(epoch from d.at) * 1000)::bigint) order by d.at desc nulls last, sr.title)
      from series_access ac join series sr on sr.id = ac.series_id and sr.active
      left join access_dates d on d.student_id = ac.student_id and d.series_id = ac.series_id
     where ac.student_id = sid
       and not exists (select 1 from public.cbt_store_orders o join public.cbt_store_items i on i.id = o.item_id
                        where o.mobile = right(v_m, 10) and o.status = 'paid' and i.series_id = sr.id::text
                          and o.created_at > mobile_since(right(v_m, 10)))), '[]'::jsonb),   -- v127
    'delete_at', (select (extract(epoch from d.created_at) * 1000)::bigint from delete_requests d where d.student_id = sid and d.status = 'pending'));
end $$;
revoke all on function public.cbt_my_orders(text, text, text) from public, authenticated;
grant execute on function public.cbt_my_orders(text, text, text) to anon;

notify pgrst, 'reload schema';
select 'v127 installed: My purchases leaves out the orders of a deleted student who had the number' as status;
