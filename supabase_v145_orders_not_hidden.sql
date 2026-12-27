-- =====================================================================
--  v145: Admin -> Orders: a payment waiting for a check is never hidden, however old its order is
--
--  cbt_admin_store('get') sent only the latest 300 orders. A student who ordered earlier and paid later was not among them,
--  so the payment did not show under "Payment done" and nobody could approve it.
--  Now 'get' sends: the latest 300 orders + EVERY payment waiting for a check + what was approved in the last 8 days.
--  New: 'get' with {"q": "..."} finds any order, old ones too: order code, mobile, UTR, or a part of the name (at most 50).
--
--  Changes only these places of the function that is installed now. No table and no data changes.
--  Run ONCE in Supabase -> SQL Editor after v144. v35 is NOT needed. Safe to run again. Run it again after re-running v138.
-- =====================================================================
do $do$
declare p regprocedure := coalesce(to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)'), 'public.cbt_admin_store(text,text,jsonb)'::regprocedure);
        d text := pg_get_functiondef(p); a text; b text;
begin
  if d like '%v145%' then return; end if;
  a := '(select * from public.cbt_store_orders order by created_at desc limit 300) o)';
  b := '  if p_action = ''get'' then';
  if (length(d) - length(replace(d, a, ''))) <> length(a) or (length(d) - length(replace(d, b, ''))) <> length(b) then
    raise exception 'v145: run supabase_v138_admin_light_store.sql, then supabase_v35_admin_team.sql, then this file';
  end if;
  d := replace(d, a, $n$(select * from public.cbt_store_orders where code in (   -- v145: + every waiting payment + approved in the last 8 days
          select l.code from (select code from public.cbt_store_orders order by created_at desc limit 300) l
          union select w.code from public.cbt_store_orders w
           where (w.status = 'pending' and (coalesce(w.payer, '') <> '' or coalesce(w.utr, '') <> ''))
              or (w.status = 'paid' and coalesce(w.paid_at, w.created_at) > now() - interval '8 days'))) o)$n$);
  d := replace(d, b, $n$  if p_action = 'get' and length(btrim(coalesce(p_data->>'q', ''))) >= 3 then   -- v145: find any order
    declare q text := left(btrim(p_data->>'q'), 60); m text := right(regexp_replace(btrim(p_data->>'q'), '\D', '', 'g'), 10);
    begin
      return jsonb_build_object('ok', true, 'found', true, 'orders', coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at desc) from (
        select * from public.cbt_store_orders x
         where upper(x.code) in (upper(q), 'ASP-' || upper(q)) or starts_with(upper(x.code), upper(q))
            or (length(m) = 10 and x.mobile = m) or (length(q) >= 6 and upper(x.utr) = upper(q)) or strpos(lower(x.name), lower(q)) > 0
         order by x.created_at desc limit 50) o), '[]'::jsonb));
    end;
  end if;

  if p_action = 'get' then$n$);
  execute d;   -- the same function with the same owner and rights
end $do$;

notify pgrst, 'reload schema';
select 'v145 installed: every waiting payment shows in Admin -> Orders' as status;
