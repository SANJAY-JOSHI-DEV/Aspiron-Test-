-- =====================================================================
--  v152: no free gift for anyone who pays after the offer stopped
--
--  28 Dec: an offer was turned off before its end time. The store stopped giving the gift at once, but "Gift not received"
--  looked only at the end time, so a student who bought after that was still listed as due a gift.
--    store_gifts.off_at      when the offer was turned off (an offer that is off now: the time of its last change)
--    cbt_admin_gift_missed   the offer ends at off_at or ends_at, whichever is first; list and Give gift both check it.
--                            An order without a chosen gift must also be PAID before that (ordered in time, paid later = no gift).
--    cbt_admin_store_gift    keeps off_at: Turn off sets it, Turn on and Edit clear it; 'get' sends it.
--  29 Dec: a gift chosen in time also needs the PAYMENT in time (about 100 unpaid orders had a chosen gift):
--    trigger on orders       payment details sent, or approved without them, when the offer is over: the gift is taken off
--    cbt_store_paid          tells the page so ('gift_over'), and the student sees it
--    cbt_admin_gift_missed   'check': Approve asks it before it opens a gift
--  Details sent in time and approved later: the gift stays. Installing changes no order and no access.
--  Run once after v142 (v35 not needed). Safe to run again.
-- =====================================================================
alter table cbt_private.store_gifts add column if not exists off_at timestamptz;
update cbt_private.store_gifts set off_at = updated_at where not active and off_at is null;

-- no offer is running for this item now
create or replace function cbt_private.gift_over(p_item uuid) returns boolean language sql stable security definer set search_path = cbt_private, public, pg_temp as $$
  select not exists (select 1 from store_gifts where item_id = p_item and active and starts_at <= now() and ends_at > now())
$$;
revoke all on function cbt_private.gift_over(uuid) from public, anon, authenticated;

create or replace function cbt_private.gift_paid_late() returns trigger language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
begin
  if cardinality(new.gift_items) > 0 and old.paid_at is null and old.status <> 'paid' and (new.paid_at is not null or new.status = 'paid') and gift_over(new.item_id) then
    new.gift_item := null; new.gift_items := '{}'; new.gift_title := '';
  end if;
  return new;
end $$;
revoke all on function cbt_private.gift_paid_late() from public, anon, authenticated;
drop trigger if exists cbt_store_orders_gift_late on public.cbt_store_orders;
create trigger cbt_store_orders_gift_late before update of paid_at, status on public.cbt_store_orders
  for each row execute function cbt_private.gift_paid_late();

do $do$
declare p regprocedure; d text; k int; r text[];
begin
  -- Turn on / off, Edit, and the time for the page
  p := coalesce(to_regprocedure('cbt_private.cbt_admin_store_gift__core(text,text,jsonb)'), to_regprocedure('public.cbt_admin_store_gift(text,text,jsonb)'));
  if p is null then raise exception 'v152: run supabase_v139, v141 and v142 first, then this file'; end if;
  d := pg_get_functiondef(p);
  if d not like '%v152%' then
    foreach r slice 1 in array array[
      ['''active'', s.active, ''pick'', s.pick,', '''active'', s.active, ''pick'', s.pick, ''off'', floor(extract(epoch from s.off_at) * 1000)::bigint,   -- v152' || chr(10)],
      ['active = true, pick = excluded.pick,', 'active = true, off_at = null, pick = excluded.pick,'],
      ['set active = coalesce((p_data->>''on'')::boolean, false),', 'set active = coalesce((p_data->>''on'')::boolean, false), off_at = case when coalesce((p_data->>''on'')::boolean, false) then null else coalesce(off_at, now()) end,']] loop
      k := length(d) - length(replace(d, r[1], ''));
      if k <> length(r[1]) then raise exception 'v152: cbt_admin_store_gift is not the expected version (run v142 again first); nothing was changed'; end if;
      d := replace(d, r[1], r[2]);
    end loop;
    execute d;
  end if;

  -- the list and Give gift
  p := coalesce(to_regprocedure('cbt_private.cbt_admin_gift_missed__core(text,text,jsonb)'), to_regprocedure('public.cbt_admin_gift_missed(text,text,jsonb)'));
  if p is null then raise exception 'v152: run supabase_v141 and v142 first, then this file'; end if;
  d := pg_get_functiondef(p);
  if d not like '%v152%' then
    foreach r slice 1 in array array[
      ['and o1.created_at < s.ends_at', 'and o1.created_at < least(s.ends_at, s.off_at)   -- v152: turned off = over
                             and (cardinality(o1.gift_items) > 0 or o1.paid_at < least(s.ends_at, s.off_at) or (o1.paid_at is null and not gift_over(o1.item_id)))'],
      ['and o.created_at < ends_at;', 'and o.created_at < least(ends_at, off_at)
       and (cardinality(o.gift_items) > 0 or o.paid_at < least(ends_at, off_at) or (o.paid_at is null and not gift_over(o.item_id)));'],
      ['elsif p_action = ''set'' then', 'elsif p_action = ''check'' then
    return jsonb_build_object(''ok'', true, ''over'', exists (select 1 from public.cbt_store_orders where code = upper(btrim(coalesce(p_data->>''code'', '''')))
      and status <> ''paid'' and (cardinality(gift_items) = 0 or (paid_at is null and gift_over(item_id)))));   -- none left: it went off with a late payment

  elsif p_action = ''set'' then']] loop
      k := length(d) - length(replace(d, r[1], ''));
      if k <> length(r[1]) then raise exception 'v152: cbt_admin_gift_missed is not the expected version (run v142 again first); nothing was changed'; end if;
      d := replace(d, r[1], r[2]);
    end loop;
    execute d;   -- the same function with the same owner and rights
  end if;

  -- the student is told when the gift went off with a late payment
  d := pg_get_functiondef('public.cbt_store_paid(text,text,text,text)'::regprocedure);
  if d not like '%gift_over%' then
    if length(d) - length(replace(d, '''utr_seen'', ', '')) <> length('''utr_seen'', ') then raise exception 'v152: cbt_store_paid is not the expected version; nothing was changed'; end if;
    execute replace(d, '''utr_seen'', ', '''gift_over'', cardinality(o.gift_items) > 0 and exists (select 1 from public.cbt_store_orders where code = o.code and cardinality(gift_items) = 0),   -- v152
    ''utr_seen'', ');
  end if;
end $do$;

notify pgrst, 'reload schema';
select 'v152 installed: no free gift for anyone who pays after the offer stopped' as status;
