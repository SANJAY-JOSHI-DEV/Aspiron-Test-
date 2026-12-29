-- =====================================================================
--  v152: Gift not received: nobody who bought after the offer stopped
--
--  28 Dec: an offer was turned off before its end time. The store stopped giving the gift at once, but "Gift not received"
--  looked only at the end time, so a student who bought after that was still listed as due a gift.
--    store_gifts.off_at      when the offer was turned off (an offer that is off now: the time of its last change)
--    cbt_admin_gift_missed   the offer ends at off_at or ends_at, whichever is first; list and Give gift both check it.
--                            An order without a chosen gift must also be PAID before that (ordered in time, paid later = no gift).
--    cbt_admin_store_gift    keeps off_at: Turn off sets it, Turn on and Edit clear it; 'get' sends it.
--  A gift the student chose in time stays with the order, as before. No order and no access is changed.
--  Run once after v142 (v35 not needed). Safe to run again.
-- =====================================================================
alter table cbt_private.store_gifts add column if not exists off_at timestamptz;
update cbt_private.store_gifts set off_at = updated_at where not active and off_at is null;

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
                             and (cardinality(o1.gift_items) > 0 or coalesce(o1.paid_at, o1.created_at) < least(s.ends_at, s.off_at))'],
      ['and o.created_at < ends_at;', 'and o.created_at < least(ends_at, off_at)
       and (cardinality(o.gift_items) > 0 or coalesce(o.paid_at, o.created_at) < least(ends_at, off_at));']] loop
      k := length(d) - length(replace(d, r[1], ''));
      if k <> length(r[1]) then raise exception 'v152: cbt_admin_gift_missed is not the expected version (run v142 again first); nothing was changed'; end if;
      d := replace(d, r[1], r[2]);
    end loop;
    execute d;   -- the same function with the same owner and rights
  end if;
end $do$;

notify pgrst, 'reload schema';
select 'v152 installed: nobody who bought after the offer stopped is listed for a gift' as status;
