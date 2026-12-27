-- =====================================================================
--  v146: Admin -> Orders and Payments: every order of any period, with exact totals
--
--  The two pages counted only the orders that were loaded (latest 300 + waiting + approved in 8 days), so cards such as
--  "Wallet & coupons" and "Rejected" were too small.
--  New: cbt_admin_store('get') with {"range": {"from": ms, "to": ms, "after": n}}  (ms = milliseconds; an empty one = no limit)
--    totals  paid / rejected / verify / unpaid: number, amount, coupon, wallet. Counted over ALL orders of the period.
--    orders  at most 2000 at a time, newest first, empty fields left out; "more" = true: ask again with after = 2000, 4000 …
--  The date of an order: when it was paid, or when it was made if it is not paid (the same as in the Payments page).
--
--  Changes only one place of the function that is installed now. No table and no data changes.
--  Run ONCE in Supabase -> SQL Editor after v145. v35 is NOT needed. Safe to run again. Run it again after re-running v138.
-- =====================================================================
do $do$
declare p regprocedure := coalesce(to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)'), 'public.cbt_admin_store(text,text,jsonb)'::regprocedure);
        d text := pg_get_functiondef(p); b text := '  if p_action = ''get'' then';
begin
  if d like '%v146%' then return; end if;
  if d not like '%v145%' or (length(d) - length(replace(d, b, ''))) <> length(b) then
    raise exception 'v146: run supabase_v145_orders_not_hidden.sql first, then this file';
  end if;
  d := replace(d, b, $n$  if p_action = 'get' and jsonb_typeof(p_data->'range') = 'object' then   -- v146: all orders of a period
    declare g jsonb := p_data->'range'; f timestamptz; t timestamptz; n int;
    begin
      f := case when g->>'from' ~ '^[0-9]{1,13}$' then to_timestamp((g->>'from')::numeric / 1000) else '-infinity' end;
      t := case when g->>'to' ~ '^[0-9]{1,13}$' then to_timestamp((g->>'to')::numeric / 1000) else 'infinity' end;
      n := case when g->>'after' ~ '^[0-9]{1,7}$' then (g->>'after')::int else 0 end;
      return (with r as materialized (
          select o as w, o.code, coalesce(o.paid_at, o.created_at) as at,
                 case when o.status = 'paid' then 'paid' when o.status = 'rejected' then 'rejected'
                      when coalesce(o.payer, '') <> '' or coalesce(o.utr, '') <> '' then 'verify' else 'unpaid' end as s
            from public.cbt_store_orders o where coalesce(o.paid_at, o.created_at) >= f and coalesce(o.paid_at, o.created_at) < t)
        select jsonb_build_object('ok', true, 'range', true, 'count', (select count(*) from r), 'more', (select count(*) from r) > n + 2000,
          'totals', coalesce((select jsonb_object_agg(s, x) from (select s, jsonb_build_object('n', count(*), 'amount', coalesce(sum((w).amount), 0),
                     'coupon', coalesce(sum((w).coupon_off), 0), 'wallet', coalesce(sum((w).wallet_used), 0)) as x from r group by s) q), '{}'::jsonb),
          'orders', coalesce((select jsonb_agg(k.j order by k.at desc, k.code)
                     from (select z.at, z.code, (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(z.w) - 'ip') where value not in ('null', '""')) as j
                             from (select * from r order by at desc, code offset n limit 2000) z) k), '[]'::jsonb)));
    end;
  end if;

  if p_action = 'get' then$n$);
  execute d;   -- the same function with the same owner and rights
end $do$;

notify pgrst, 'reload schema';
select 'v146 installed: Orders and Payments can show any period' as status;
