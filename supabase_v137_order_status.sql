-- =====================================================================
--  v137: the store can tell a student whether their order is approved yet
--
--  What it adds:
--  • cbt_store_order_status(order code, mobile) → {ok, status, title, item, kind}
--      status = 'pending' (sent, not checked yet) · 'paid' (approved by the admin) · 'rejected'
--    The checkout's "Waiting for verification" card asks this every few seconds while it is open, and the store
--    page asks it once on load, so it can show "Payment is being checked" / "Subscription approved" and mark the
--    series as Bought (no one pays twice).
--  • It answers only when the code and the mobile number belong together. Wrong tries share the counter of
--    cbt_store_book_get (cbt_private.store_book_tries, from v131): after 12 wrong tries in an hour a device gets
--    "busy" (and everyone after 3000), so codes cannot be guessed. A right answer is not counted.
--  • It never returns the name, the payment reference, the address or anything an admin wrote.
--
--  Run ONCE in Supabase → SQL Editor (after v131). Safe to run again. Nothing that exists is changed or deleted.
-- =====================================================================

create or replace function public.cbt_store_order_status(p_code text, p_mobile text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_code text := upper(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_ip text := cbt_private.book_ip(); o record;
begin
  if (select count(*) from store_book_tries where ip = v_ip and at > now() - interval '1 hour') >= 12
     or (select count(*) from store_book_tries where at > now() - interval '1 hour') >= 3000 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if v_code !~ '^ASP-[A-Z0-9]{4,12}$' or v_m !~ '^[6-9][0-9]{9}$' then
    insert into store_book_tries (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  select so.status, so.item_title, so.item_id, coalesce(i.kind, 'series') as kind into o
    from public.cbt_store_orders so left join public.cbt_store_items i on i.id = so.item_id
   where so.code = v_code and so.mobile = v_m;
  if not found then
    insert into store_book_tries (ip) values (v_ip);
    if random() < 0.02 then delete from store_book_tries where at < now() - interval '1 day'; end if;
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  return jsonb_build_object('ok', true,
    'status', case when o.status in ('paid', 'rejected') then o.status else 'pending' end,
    'title', o.item_title, 'item', o.item_id, 'kind', o.kind);
end $$;
revoke all on function public.cbt_store_order_status(text, text) from public;
revoke all on function public.cbt_store_order_status(text, text) from authenticated;
grant execute on function public.cbt_store_order_status(text, text) to anon;
