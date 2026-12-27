-- =====================================================================
--  v147: Admin -> Wallets: who has wallet money now, who used it, who did not; and wallet money taken on an order by hand
--
--  A student with wallet money who pays without "Use wallet balance" keeps that money: the order says ₹0 from the wallet.
--  New in cbt_admin_refer:
--    'get'  with {"wallets": true}               every wallet: put in, removed, used, held by an open order, left, and the orders
--                                                made after the money came that did not use it ("missed")
--    'take' with {"code": …, "use": n}           takes n rupees of the student's wallet on this order (empty = as much as possible;
--                                                0 = gives it back). Only for an approved order or one that is waiting to be checked.
--                                                Order total stays the same: UPI part + wallet part.
--  The rights are those of the function: get = Store (view), take = Store (manage). Every take is in the activity log.
--
--  Changes only one place of the function that is installed now. No table and no data changes.
--  Run ONCE in Supabase -> SQL Editor after v146. v35 is NOT needed. Safe to run again. Run it again after re-running v52.
-- =====================================================================
create or replace function cbt_private.wallet_list() returns jsonb
language sql stable security definer set search_path = cbt_private, public, pg_temp as $$
  with m as (select mobile from wallet_txn union select mobile from public.cbt_store_orders where wallet_used > 0),
  s as materialized (select mobile, mobile_since(mobile) as since from m where mobile ~ '^[6-9][0-9]{9}$'),
  w as (select s.*,
      (select min(at) from wallet_txn t where t.mobile = s.mobile and t.at > s.since and t.amount > 0) as first_at,
      coalesce((select sum(amount) from wallet_txn t where t.mobile = s.mobile and t.at > s.since and t.kind = 'admin' and t.amount > 0), 0) as put,
      coalesce((select sum(amount) from wallet_txn t where t.mobile = s.mobile and t.at > s.since and t.kind = 'refer'), 0) as refer,
      coalesce((select -sum(amount) from wallet_txn t where t.mobile = s.mobile and t.at > s.since and t.amount < 0), 0) as removed,
      coalesce((select sum(wallet_used) from public.cbt_store_orders o where o.mobile = s.mobile and o.status = 'paid' and o.created_at > s.since), 0) as used,
      coalesce((select sum(wallet_used) from public.cbt_store_orders o where o.mobile = s.mobile and o.status = 'pending' and o.created_at > s.since), 0) as held,
      greatest((select max(at) from wallet_txn t where t.mobile = s.mobile),
               (select max(o.created_at) from public.cbt_store_orders o where o.mobile = s.mobile and o.wallet_used > 0)) as last_at,
      wallet_balance(s.mobile) as balance
    from s)
  select jsonb_build_object('ok', true, 'wallets', coalesce(jsonb_agg(jsonb_build_object(
      'mobile', w.mobile, 'student', st.id,
      'name', coalesce(nullif(st.name, ''), (select o.name from public.cbt_store_orders o where o.mobile = w.mobile order by o.created_at desc limit 1),
                       (select k.name from refer_codes k where k.mobile = w.mobile limit 1), ''),
      'put', w.put, 'refer', w.refer, 'removed', w.removed, 'used', w.used, 'held', w.held, 'balance', w.balance,
      'last_at', floor(extract(epoch from w.last_at) * 1000)::bigint,
      'missed', case when w.balance <= 0 then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('code', o.code, 'title', o.item_title, 'amount', o.amount,
                      'status', o.status, 'utr', o.utr, 'at', floor(extract(epoch from o.created_at) * 1000)::bigint) order by o.created_at desc)
                  from public.cbt_store_orders o where o.mobile = w.mobile and o.wallet_used = 0 and o.amount > 0 and o.created_at > w.since
                   and coalesce(o.paid_at, o.created_at) > w.first_at
                   and (o.status = 'paid' or (o.status = 'pending' and (coalesce(o.payer, '') <> '' or coalesce(o.utr, '') <> '')))), '[]'::jsonb) end
    ) order by w.balance desc, w.last_at desc), '[]'::jsonb))
  from w left join lateral (select id, name from students x where x.mobile = w.mobile limit 1) st on true
$$;

create or replace function cbt_private.wallet_take(p_code text, p_use text) returns jsonb
language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare o public.cbt_store_orders; v_m text; v_total int; v_can int; v_use int;
begin
  select mobile into v_m from public.cbt_store_orders where code = upper(btrim(coalesce(p_code, '')));
  if v_m is null then return jsonb_build_object('ok', false, 'error', 'order'); end if;
  perform pg_advisory_xact_lock(hashtext('cbt-wallet|' || v_m));   -- the same lock as the store page: the money is never used twice
  select * into o from public.cbt_store_orders where code = upper(btrim(p_code)) for update;
  if not found or o.created_at <= mobile_since(v_m) or not (o.status = 'paid' or (o.status = 'pending' and (coalesce(o.payer, '') <> '' or coalesce(o.utr, '') <> ''))) then
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  v_total := coalesce(o.amount, 0) + coalesce(o.wallet_used, 0);
  v_can := least(v_total, greatest(0, wallet_balance(v_m)) + coalesce(o.wallet_used, 0));
  if coalesce(p_use, '') = '' then v_use := v_can;
  elsif p_use ~ '^[0-9]{1,6}$' then v_use := p_use::int;
  else return jsonb_build_object('ok', false, 'error', 'amount'); end if;
  if v_use > v_can then return jsonb_build_object('ok', false, 'error', 'too_much'); end if;
  update public.cbt_store_orders set wallet_used = v_use, amount = v_total - v_use where code = o.code;
  return jsonb_build_object('ok', true, 'code', o.code, 'amount', v_total - v_use, 'wallet_used', v_use, 'was', coalesce(o.wallet_used, 0), 'balance', wallet_balance(v_m));
end $$;
revoke all on function cbt_private.wallet_list(), cbt_private.wallet_take(text, text) from public, anon, authenticated;

do $do$
declare p regprocedure := coalesce(to_regprocedure('cbt_private.cbt_admin_refer__core(text,text,jsonb)'), to_regprocedure('public.cbt_admin_refer(text,text,jsonb)'));
        d text; b text := '  if p_action = ''get'' then';
begin
  if p is null or to_regprocedure('cbt_private.mobile_since(text)') is null then raise exception 'v147: run supabase_v52, v53 and v126 first, then this file'; end if;
  d := pg_get_functiondef(p);
  if d like '%v147%' then return; end if;
  if (length(d) - length(replace(d, b, ''))) <> length(b) then raise exception 'v147: cbt_admin_refer is not the expected version; nothing was changed'; end if;
  d := replace(d, b, $n$  if p_action = 'get' and p_data->>'wallets' = 'true' then return cbt_private.wallet_list(); end if;   -- v147
  if p_action = 'take' then return cbt_private.wallet_take(p_data->>'code', p_data->>'use'); end if;

  if p_action = 'get' then$n$);
  execute d;   -- the same function with the same owner and rights
end $do$;

notify pgrst, 'reload schema';
select 'v147 installed: Admin -> Wallets' as status;
