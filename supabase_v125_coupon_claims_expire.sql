-- =====================================================================
--  v125: an "I have paid" that the owner never approves stops holding a coupon use after 48 hours (security audit)
--  A coupon with a limit (for example "first 50 buyers") counted every waiting order that had sent payment details,
--  for ever. Anyone can send payment details for their own order without paying, so a few fake orders could use up a
--  coupon for every real buyer until the owner rejected each one.
--  Now a waiting order holds a use for 24 hours after it is made (as before) and, once payment details are sent, for
--  48 hours after that. Approved (paid) orders always count, as before. Approve or reject payments within 2 days and
--  nothing changes; a late approval still counts the use.
--  Installing this file changes nothing that is there now: a payment claim sent BEFORE this file was run keeps holding
--  its use exactly as before (until approved or rejected); only claims sent afterwards stop holding after 48 hours.
--  The moment of the first run is kept in cbt_private.install_marks (a new table; running the file again keeps it).
--  The function is the current one (v60) with only the marked line changed.
--  Run in Supabase -> SQL Editor after v124. Safe to run again. v35 does not need to run again.
-- =====================================================================

-- when this file was first run (a new table: no existing row is touched; running the file again keeps the first time)
create table if not exists cbt_private.install_marks (name text primary key, at timestamptz not null default now());
alter table cbt_private.install_marks enable row level security;
revoke all on cbt_private.install_marks from public, anon, authenticated;
insert into cbt_private.install_marks (name) values ('v125_coupon_claims') on conflict (name) do nothing;

create or replace function cbt_private.coupon_used(p_code text) returns int
language sql stable security definer set search_path = cbt_private, public, pg_temp as $$
  select count(*)::int from public.cbt_store_orders
   where coupon_code = p_code
     and (status = 'paid' or (status = 'pending' and (created_at > now() - interval '24 hours'
          or (paid_at is not null and (paid_at > now() - interval '48 hours'   -- v125: a payment claim holds a use for 48 hours
              or paid_at <= (select m.at from cbt_private.install_marks m where m.name = 'v125_coupon_claims'))))))   -- claims sent before v125: as before
$$;
revoke all on function cbt_private.coupon_used(text) from public, anon, authenticated;

select 'v125 installed: unapproved payment claims stop holding coupon uses after 48 hours' as status;
