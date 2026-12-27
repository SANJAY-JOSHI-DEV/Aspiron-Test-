-- =====================================================================
--  v144: Wallet: an order that was rejected and is approved again is checked too
--
--  The guard of v53 stops the approval of an order whose wallet money was already used on another order. It counted only
--  waiting (pending) orders, so an order moved straight from "rejected" to "paid" was not stopped and the wallet went
--  below 0. Now every approval is checked, whatever the order's status was before.
--
--  Run ONCE in Supabase -> SQL Editor after v143. v35 is not needed. Changes no data. Safe to run again.
--  Run it again after re-running v53.
-- =====================================================================
create or replace function cbt_private.wallet_guard() returns trigger
language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_left int;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' and coalesce(new.wallet_used, 0) > 0 then
    perform pg_advisory_xact_lock(hashtext('cbt-wallet|' || new.mobile));
    v_left := cbt_private.wallet_balance(new.mobile);
    -- v144: the balance already counts a pending order, but not a rejected one: take this order's part off here
    if old.status is distinct from 'pending' and new.created_at > cbt_private.mobile_since(new.mobile) then
      v_left := v_left - new.wallet_used;
    end if;
    if v_left < 0 then
      raise exception 'wallet_overdrawn: this order uses wallet money that was already used by another order (%). Reject it, or ask for the rest by UPI.', new.code;
    end if;
  end if;
  return new;
end $$;
revoke all on function cbt_private.wallet_guard() from public, anon, authenticated;

select 'v144 installed: a wallet order approved again after a rejection is checked' as status;
