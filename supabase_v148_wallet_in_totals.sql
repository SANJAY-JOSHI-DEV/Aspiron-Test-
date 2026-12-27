-- =====================================================================
--  v148: money paid from the wallet counts in Payments
--
--  27 Dec: a student paid ₹699 for an order that was rejected; the ₹699 was put in the wallet by hand. The next order was
--  ₹799 = ₹699 from the wallet + ₹100 by UPI, and Payments counted only ₹100: the ₹699 was in no total.
--  cbt_admin_payments 'get' now also sends for each approved order:
--    wallet = the part paid from the wallet that is real money (put in by the owner). Refer & earn rewards are not money that
--             came in, so they are taken off first.
--  Rights and everything else stay the same. Changes no data. Run once after v147 (v35 not needed). Safe to run again.
-- =====================================================================
do $do$
declare p regprocedure := coalesce(to_regprocedure('cbt_private.cbt_admin_payments__core(text,text,jsonb)'), to_regprocedure('public.cbt_admin_payments(text,text,jsonb)'));
        d text; b text := '''at'', coalesce(o.paid_at, o.created_at)) order by o.created_at desc)';
begin
  if p is null or to_regclass('cbt_private.wallet_txn') is null then raise exception 'v148: run supabase_v29, v35 and v52 first, then this file'; end if;
  d := pg_get_functiondef(p);
  if d like '%v148%' then return; end if;
  if (length(d) - length(replace(d, b, ''))) <> length(b) then raise exception 'v148: cbt_admin_payments is not the expected version; nothing was changed'; end if;
  d := replace(d, b, $n$'at', coalesce(o.paid_at, o.created_at)) || case when coalesce(o.wallet_used, 0) > 0 then jsonb_build_object('wallet',   -- v148
                      greatest(0, o.wallet_used - coalesce((select sum(t.amount) from cbt_private.wallet_txn t where t.mobile = o.mobile and t.kind = 'refer'), 0))) else '{}'::jsonb end order by o.created_at desc)$n$);
  execute d;   -- the same function with the same owner and rights
end $do$;

notify pgrst, 'reload schema';
select 'v148 installed: wallet money counts in Payments' as status;
