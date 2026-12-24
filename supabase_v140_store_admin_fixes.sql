-- =====================================================================
--  v140: store and admin money fixes (audit 24 Dec 2026)
--
--   1. "Money this month": the month ran from 11:00 IST on the 1st to 11:00 IST on the next 1st (the database clock is
--      UTC), so orders of the first morning were counted in the month before. Now 00:00 IST to 00:00 IST.
--      An order whose amount was corrected (Correct the amount) also counts with the corrected amount, as the panel says.
--   2. Wallet: a REJECTED order that is put back straight to approved could use wallet money already spent on another
--      order. Two "take money out" at the same moment could also take more than the student had.
--   3. Orders list: only the latest 300 orders were sent, and free enrolments fill those places, so a payment still
--      waiting to be checked could disappear from Admin -> Orders. Waiting payments are now always in the list (also the
--      older order with the same UTR or the same student + series, so the "already used" warnings always show).
--      Approving / rejecting an order that no longer exists now says so (it answered "done").
--   4. Correct the amount: "499.50" was saved as Rs 49950 and "-50" as Rs 50. Now only whole rupees. A % commission
--      follows the corrected amount (a fixed Rs commission and later rate changes: as before).
--   5. Refer & earn list: only the newest 1000 codes were looked at, so older referrers would disappear from it.
--   6. Security alerts: the owner is also told when a team member adds wallet money, corrects an order amount, gives a
--      series to many students, grants a plan, changes a coupon, or records a promoter payout.
--      The activity log now says approved / rejected and the amounts, not only the order code.
--
--   7. Order, book, offer and referral look-ups refuse read-only calls: every try must be countable. The website and the
--      panel always send normal (POST) calls. v35 does the same for the admin sign-in.
--   8. No influencer commission (fixed Rs or %) on an order where the buyer paid Rs 0 (100% coupon, free enrolment, all
--      from the wallet). Older Rs 0 orders stop counting too; the saved rows and the payouts already made are not touched.
--   9. The delivery address and the link of a paid book PDF are hidden from team members without the "Contacts"
--      permission, like phone numbers. Saving an item with the hidden link keeps the real one.
--
--  Nothing is deleted and no price changes.
--  Run in Supabase -> SQL Editor after v138, then run supabase_v35_admin_team.sql again (it gives the re-created admin
--  functions back to the team). Safe to run again. Run it again (then v35) after re-running v42, v44, v52, v53, v58, v59, v62,
--  v96, v115, v131, v132, v137 or v138.
-- =====================================================================
do $$ begin
  if to_regprocedure('cbt_private.sec_event(text,text,text,text)') is null or to_regprocedure('cbt_private.wallet_balance(text)') is null
     or to_regprocedure('cbt_private.media_link(text)') is null then
    raise exception 'Run the earlier files first (v47, v53, v116, v138), then this file';
  end if;
end $$;

-- ---------- 1. money of one month (v59) ----------
create or replace function public.cbt_admin_money(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; d jsonb := coalesce(p_data, '{}'::jsonb); v_from timestamptz; v_to timestamptz;
        r record; w record; v_ret int := 0;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  if p_action <> 'month' then return jsonb_build_object('ok', false, 'error', 'action'); end if;
  if coalesce(d->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('ok', false, 'error', 'date'); end if;
  -- v140: 00:00 IST on the 1st to 00:00 IST on the next 1st (the date is a plain date first, then read as Indian time)
  v_from := (d->>'month' || '-01')::timestamp at time zone 'Asia/Kolkata';
  v_to   := ((d->>'month' || '-01')::timestamp + interval '1 month') at time zone 'Asia/Kolkata';

  -- store orders approved in the month (by the day they were paid; older orders by the day they were made)
  -- v140: full price = paid + coupon + wallet (the same as list_price, and right after "Correct the amount")
  select count(*) filter (where true) as n,
         coalesce(sum((o.amount + coalesce(o.coupon_off, 0) + coalesce(o.wallet_used, 0))), 0) as list_total,
         coalesce(sum(coalesce(o.coupon_off, 0)), 0) as discount,
         coalesce(sum(o.amount), 0) as upi,
         coalesce(sum(coalesce(o.wallet_used, 0)), 0) as wallet_used,
         count(*) filter (where o.refer_code is not null) as refer_n,
         coalesce(sum((o.amount + coalesce(o.coupon_off, 0) + coalesce(o.wallet_used, 0)))
           filter (where o.refer_code is not null), 0) as refer_sales,
         coalesce(sum(coalesce(o.promo_rate, 0)) filter (where o.promo_valid and o.amount > 0), 0) as promo
    into r
    from public.cbt_store_orders o
   where o.status = 'paid'
     and coalesce(o.paid_at, o.created_at) >= v_from and coalesce(o.paid_at, o.created_at) < v_to;

  -- wallet movements in the month
  select coalesce(sum(amount) filter (where kind = 'admin' and amount > 0), 0) as put,
         coalesce(sum(-amount) filter (where kind = 'admin' and amount < 0), 0) as taken,
         coalesce(sum(amount) filter (where kind = 'refer'), 0) as rewards,
         count(*) filter (where kind = 'refer') as reward_n
    into w
    from cbt_private.wallet_txn
   where at >= v_from and at < v_to;

  return jsonb_build_object('ok', true, 'month', d->>'month',
    'orders', r.n,
    'sales', r.list_total,
    'discount', r.discount,
    'net_sales', r.list_total - r.discount,
    'upi', r.upi,
    'wallet_used', r.wallet_used,
    'returned', w.put - w.taken,
    'returned_in', w.put,
    'returned_out', w.taken,
    'rewards', w.rewards,
    'reward_n', w.reward_n,
    'refer_orders', r.refer_n,
    'refer_sales', r.refer_sales,
    'promo', r.promo,
    'after_returns', (r.list_total - r.discount) - (w.put - w.taken),
    'profit', (r.list_total - r.discount) - (w.put - w.taken) - w.rewards - r.promo,
    'entries', coalesce((select jsonb_agg(x order by x.at desc) from (
        select t.kind, t.amount, t.order_code, t.note, t.public_note,
               coalesce(s.name, 'Student') as name, t.mobile,
               floor(extract(epoch from t.at) * 1000)::bigint as at
          from cbt_private.wallet_txn t
          left join cbt_private.students s on s.mobile = t.mobile
         where t.at >= v_from and t.at < v_to
         order by t.at desc limit 200) x), '[]'::jsonb));
end $$;
grant execute on function public.cbt_admin_money(text, text, jsonb) to anon, authenticated;

-- ---------- 2. wallet ----------
create or replace function cbt_private.wallet_guard() returns trigger
language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
begin
  if new.status = 'paid' and old.status <> 'paid' and coalesce(new.wallet_used, 0) > 0 then
    perform pg_advisory_xact_lock(hashtext('cbt-wallet|' || new.mobile));
    -- v140: a rejected order is not in the balance yet (its wallet money went back), so it is taken off here
    if cbt_private.wallet_balance(new.mobile) - (case when old.status = 'pending' then 0 else new.wallet_used end) < 0 then
      raise exception 'wallet_overdrawn: this order uses wallet money that was already used by another order (%). Reject it, or ask for the rest by UPI.', new.code;
    end if;
  end if;
  return new;
end $$;
revoke all on function cbt_private.wallet_guard() from public, anon, authenticated;

create or replace function public.cbt_store_paid(p_code text, p_mobile text, p_payer text, p_utr text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.cbt_store_orders; v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_p text := left(btrim(regexp_replace(coalesce(p_payer, ''), '[<>"`\r\n\t]', '', 'g')), 60);
        v_u text := upper(left(regexp_replace(coalesce(p_utr, ''), '[^A-Za-z0-9]', '', 'g'), 30));
begin
  if length(v_p) < 2 then return jsonb_build_object('ok', false, 'error', 'payer'); end if;
  if v_u <> '' and length(v_u) < 6 then return jsonb_build_object('ok', false, 'error', 'utr'); end if;
  if public.cbt_store_too_many() then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  perform cbt_private.wallet_release(v_m);
  select * into o from public.cbt_store_orders where code = upper(btrim(coalesce(p_code, ''))) and mobile = v_m for update;   -- v140: a coupon / wallet change sent at the same moment waits
  if not found then perform public.cbt_store_wrong(); return jsonb_build_object('ok', false, 'error', 'order'); end if;
  if o.status <> 'pending' then return jsonb_build_object('ok', true, 'status', o.status); end if;
  -- v53: a ₹0 "wallet" confirmation only while the wallet really covers it
  if v_p = 'Wallet balance' and coalesce(o.amount, 0) > 0 then return jsonb_build_object('ok', false, 'error', 'wallet', 'amount', o.amount); end if;
  if coalesce(o.wallet_used, 0) > 0 then
    perform pg_advisory_xact_lock(hashtext('cbt-wallet|' || v_m));
    if cbt_private.wallet_balance(v_m) < 0 then return jsonb_build_object('ok', false, 'error', 'wallet'); end if;
  end if;
  update public.cbt_store_orders set payer = v_p, utr = v_u, paid_at = now() where code = o.code;
  return jsonb_build_object('ok', true, 'status', 'pending',
    'utr_seen', v_u <> '' and exists (select 1 from public.cbt_store_orders where utr = v_u and code <> o.code));
end; $$;
grant execute on function public.cbt_store_paid(text, text, text, text) to anon, authenticated;

-- the refer & earn list, and "take money out"
create or replace function public.cbt_admin_refer(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; d jsonb := coalesce(p_data, '{}'::jsonb); v_m text; v_amt int; v_note text;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true,
      'settings', (select jsonb_build_object('reward', reward, 'active', active) from cbt_private.refer_settings where id = 1),
      'people', coalesce((select jsonb_agg(to_jsonb(x) order by x.earned desc, x.joined desc, x.created_at desc) from (
          select k.mobile, k.code, k.name, floor(extract(epoch from k.created_at) * 1000)::bigint as created_at,
                 (select count(*) from cbt_private.refer_links l where l.referrer = k.mobile) as joined,
                 (select count(*) from cbt_private.wallet_txn t where t.mobile = k.mobile and t.kind = 'refer') as bought,
                 (select coalesce(sum(amount), 0) from cbt_private.wallet_txn t where t.mobile = k.mobile and t.kind = 'refer') as earned,
                 (select coalesce(sum(amount), 0) from cbt_private.wallet_txn t where t.mobile = k.mobile and t.kind = 'admin') as adjusted,
                 (select coalesce(sum(wallet_used), 0) from public.cbt_store_orders o where o.mobile = k.mobile and o.status = 'paid') as spent,
                 cbt_private.wallet_balance(k.mobile) as balance
            from cbt_private.refer_codes k
           -- v140: only numbers with something to show, so the limit never hides an older referrer
           where k.mobile in (select l.referrer from cbt_private.refer_links l union select t.mobile from cbt_private.wallet_txn t
                              union select o.mobile from public.cbt_store_orders o where o.wallet_used > 0)
           order by k.created_at desc limit 5000) x
          where x.joined > 0 or x.earned <> 0 or x.adjusted <> 0 or x.spent > 0 or x.balance <> 0), '[]'::jsonb),
      'codes', (select count(*) from cbt_private.refer_codes),
      'joined', (select count(*) from cbt_private.refer_links),
      'bought', (select count(*) from cbt_private.wallet_txn where kind = 'refer'),
      'earned', (select coalesce(sum(amount), 0) from cbt_private.wallet_txn where kind = 'refer'),
      'spent', (select coalesce(sum(wallet_used), 0) from public.cbt_store_orders where status = 'paid'));
  end if;

  if p_action = 'detail' then
    v_m := cbt_private.m10(d->>'mobile');
    return jsonb_build_object('ok', true, 'mobile', v_m, 'balance', cbt_private.wallet_balance(v_m),
      'code', (select code from cbt_private.refer_codes where mobile = v_m),
      'links', coalesce((select jsonb_agg(jsonb_build_object('mobile', l.mobile, 'name', l.name, 'at', floor(extract(epoch from l.at) * 1000)::bigint,
          'bought', exists (select 1 from cbt_private.wallet_txn t where t.kind = 'refer' and t.ref_mobile = l.mobile)) order by l.at desc)
        from (select * from cbt_private.refer_links where referrer = v_m order by at desc limit 300) l), '[]'::jsonb),
      'txns', coalesce((select jsonb_agg(jsonb_build_object('amount', t.amount, 'kind', t.kind, 'order', t.order_code, 'note', t.note, 'who', t.who,
          'at', floor(extract(epoch from t.at) * 1000)::bigint) order by t.at desc)
        from (select * from cbt_private.wallet_txn where mobile = v_m order by at desc limit 300) t), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(jsonb_build_object('code', o.code, 'item_title', o.item_title, 'wallet_used', o.wallet_used, 'amount', o.amount,
          'status', o.status, 'at', o.created_at) order by o.created_at desc)
        from (select * from public.cbt_store_orders where mobile = v_m and wallet_used > 0 order by created_at desc limit 100) o), '[]'::jsonb));
  end if;

  if p_action = 'settings' then
    if coalesce(d->>'reward', '') !~ '^[0-9]{1,5}$' or (d->>'reward')::int > 10000 then return jsonb_build_object('ok', false, 'error', 'reward'); end if;
    update cbt_private.refer_settings set reward = (d->>'reward')::int, active = coalesce((d->>'active')::boolean, active), updated_at = now() where id = 1;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'adjust' then
    v_m := cbt_private.m10(d->>'mobile');
    if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
    if coalesce(d->>'amount', '') !~ '^-?[0-9]{1,6}$' or (d->>'amount')::int = 0 or abs((d->>'amount')::int) > 100000 then
      return jsonb_build_object('ok', false, 'error', 'amount');
    end if;
    v_amt := (d->>'amount')::int;
    v_note := left(btrim(regexp_replace(coalesce(d->>'note', ''), '[<>\r\t]', '', 'g')), 300);
    perform pg_advisory_xact_lock(hashtext('cbt-wallet|' || v_m));   -- v140: one wallet change at a time
    perform set_config('cbt.detail', v_m || ' ' || v_amt, true);
    if v_amt < 0 and cbt_private.wallet_balance(v_m) + v_amt < 0 then return jsonb_build_object('ok', false, 'error', 'too_much'); end if;
    insert into cbt_private.wallet_txn (mobile, amount, kind, note, who)
    values (v_m, v_amt, 'admin', v_note, coalesce(nullif(current_setting('cbt.who', true), ''), 'Owner'));
    return jsonb_build_object('ok', true, 'balance', cbt_private.wallet_balance(v_m));
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
grant execute on function public.cbt_admin_refer(text, text, jsonb) to anon, authenticated;

create or replace function public.cbt_admin_refer_put(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; d jsonb := coalesce(p_data, '{}'::jsonb); v_m text; v_amt int; v_note text; v_pub text; v_ord text;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  if p_action <> 'add' then return jsonb_build_object('ok', false, 'error', 'action'); end if;
  v_m := cbt_private.m10(d->>'mobile');
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  if coalesce(d->>'amount', '') !~ '^[0-9]{1,6}$' or (d->>'amount')::int < 1 or (d->>'amount')::int > 100000 then
    return jsonb_build_object('ok', false, 'error', 'amount');
  end if;
  v_amt  := (d->>'amount')::int;
  v_note := left(btrim(regexp_replace(coalesce(d->>'note', ''), '[<>\r\t]', '', 'g')), 300);
  v_pub  := left(btrim(regexp_replace(coalesce(d->>'public_note', ''), '[<>"`\r\n\t]', '', 'g')), 120);
  v_ord  := nullif(upper(btrim(coalesce(d->>'order', ''))), '');
  if v_ord is not null and not exists (select 1 from public.cbt_store_orders where code = v_ord and mobile = v_m) then
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  perform set_config('cbt.detail', v_m || ' +' || v_amt, true);   -- v140
  insert into cbt_private.wallet_txn (mobile, amount, kind, order_code, note, public_note, who)
  values (v_m, v_amt, 'admin', v_ord, v_note, v_pub, coalesce(nullif(current_setting('cbt.who', true), ''), 'Owner'));
  return jsonb_build_object('ok', true, 'balance', cbt_private.wallet_balance(v_m));
end $$;
grant execute on function public.cbt_admin_refer_put(text, text, jsonb) to anon, authenticated;

-- ---------- 3. orders list and order status (from v138) ----------
create or replace function public.cbt_admin_store(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a jsonb; v_id uuid; t record; v_img text; v_price int; v_wait text[];
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'image' then   -- v138: one store photo (the admin keeps it in the phone per version)
    select image into v_img from public.cbt_store_items where id = nullif(p_data->>'id', '')::uuid;
    return jsonb_build_object('ok', true, 'image', coalesce(v_img, ''));
  end if;

  if p_action = 'get' then
    -- v140: payments still waiting to be checked are always sent, however old (at most 200), not only the latest 300 orders
    select coalesce(array_agg(code), '{}') into v_wait from (select code from public.cbt_store_orders
      where status = 'pending' and (payer <> '' or utr <> '') order by created_at desc limit 200) z;
    -- with them: the older order with the same UTR, and an approved one of the same student and item (for the panel's warnings)
    select v_wait || coalesce((select array_agg(code) from (
        select o.code from public.cbt_store_orders w join public.cbt_store_orders o on o.utr = w.utr where w.code = any (v_wait) and w.utr <> ''
        union
        select o.code from public.cbt_store_orders w join public.cbt_store_orders o on o.mobile = w.mobile and o.item_id = w.item_id and o.status = 'paid'
         where w.code = any (v_wait) limit 300) z), '{}') into v_wait;
    return jsonb_build_object('ok', true,
      'settings', (select to_jsonb(s) - 'id' from public.cbt_store_settings s where id = 1),
      -- v138: the photo is a version code (img_v) instead of the picture; the admin asks for one photo with 'image' and keeps it
      'items', coalesce((select jsonb_agg((to_jsonb(i) - 'image') || jsonb_build_object(
                 'image', case when coalesce(i.image, '') like 'data:image/%' then '__keep' else coalesce(i.image, '') end,
                 'img_v', case when coalesce(i.image, '') like 'data:image/%' then left(md5(i.image), 12) end)
               order by sort_order, created_at) from public.cbt_store_items i), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(to_jsonb(o) order by created_at desc) from public.cbt_store_orders o
                where o.code in (select code from (select code from public.cbt_store_orders order by created_at desc limit 300) z)
                   or o.code in (select unnest(v_wait))), '[]'::jsonb));

  elsif p_action = 'save_item' then
    v_id := nullif(p_data->>'id', '')::uuid;
    -- v132: 0 is allowed (free enrolment); only whole numbers from 0 to 200000
    v_price := case when coalesce(p_data->>'price', '') ~ '^[0-9]{1,6}$' then (p_data->>'price')::int end;
    if coalesce(btrim(p_data->>'title'), '') = '' or v_price is null or v_price > 200000 then return jsonb_build_object('ok', false, 'error', 'fields'); end if;
    if v_id is null then
      insert into public.cbt_store_items (title, subtitle, price, mrp, badge, features, color, series_id, active, sort_order, image)
      values (left(p_data->>'title', 80), left(coalesce(p_data->>'subtitle', ''), 200), v_price, nullif(p_data->>'mrp', '')::int,
              left(coalesce(p_data->>'badge', ''), 24), coalesce(p_data->'features', '[]'::jsonb), left(coalesce(p_data->>'color', 'blue'), 12),
              left(coalesce(p_data->>'series_id', ''), 60), coalesce((p_data->>'active')::boolean, true), coalesce((p_data->>'sort_order')::int, 0),
              case when p_data->>'image' = '__keep' then '' when length(coalesce(p_data->>'image', '')) <= 1500000 then coalesce(p_data->>'image', '') else '' end)
      returning id into v_id;
    else
      update public.cbt_store_items set title = left(p_data->>'title', 80), subtitle = left(coalesce(p_data->>'subtitle', ''), 200), price = v_price,
        mrp = nullif(p_data->>'mrp', '')::int, badge = left(coalesce(p_data->>'badge', ''), 24), features = coalesce(p_data->'features', '[]'::jsonb),
        color = left(coalesce(p_data->>'color', 'blue'), 12), series_id = left(coalesce(p_data->>'series_id', ''), 60),
        active = coalesce((p_data->>'active')::boolean, true), sort_order = coalesce((p_data->>'sort_order')::int, 0),
        image = case when p_data->>'image' = '__keep' then image   -- v138: '__keep' = the admin did not change the photo
                     when length(coalesce(p_data->>'image', '')) <= 1500000 then coalesce(p_data->>'image', '') else image end
      where id = v_id;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id);

  elsif p_action = 'delete_item' then
    delete from public.cbt_store_items where id = (p_data->>'id')::uuid;
    return jsonb_build_object('ok', true);

  elsif p_action = 'save_settings' then
    if coalesce(p_data->>'upi', '') !~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$' then return jsonb_build_object('ok', false, 'error', 'upi'); end if;
    update public.cbt_store_settings set upi = p_data->>'upi', payee = left(coalesce(p_data->>'payee', ''), 60),
      telegram = left(regexp_replace(coalesce(p_data->>'telegram', ''), '^(https?://)?(t\.me/)?@?', ''), 40),
      note = left(coalesce(p_data->>'note', ''), 300), updated_at = now() where id = 1;
    return jsonb_build_object('ok', true);

  elsif p_action = 'series_cover' then
    -- find the series' cover photo wherever the base setup keeps it (any cbt_ table with id + a cover column)
    for t in select c.table_name, c.column_name, k.column_name as key_col from information_schema.columns c
             join information_schema.columns k on k.table_schema = 'public' and k.table_name = c.table_name and k.column_name in ('id', 'series_id')
             where c.table_schema = 'public' and c.table_name like 'cbt%' and c.table_name not like 'cbt_store%'
               and c.column_name in ('cover', 'cover_img', 'cover_image', 'cover_url', 'image')
             order by (k.column_name = 'series_id') desc loop
      begin
        execute format('select %I::text from public.%I where %I::text = $1 limit 1', t.column_name, t.table_name, t.key_col) into v_img using p_data->>'id';
        if coalesce(v_img, '') ~ '^(data:image/|https://)' then return jsonb_build_object('ok', true, 'cover', v_img); end if;
      exception when others then null;
      end;
    end loop;
    return jsonb_build_object('ok', false, 'error', 'no_cover');

  elsif p_action = 'order_status' then
    if coalesce(p_data->>'status', '') not in ('pending', 'paid', 'rejected') then return jsonb_build_object('ok', false, 'error', 'status'); end if;
    perform set_config('cbt.detail', left(coalesce(p_data->>'code', ''), 20) || ' ' || (p_data->>'status'), true);   -- v140: the log says what was done
    update public.cbt_store_orders set status = p_data->>'status' where code = p_data->>'code';
    if not found then return jsonb_build_object('ok', false, 'error', 'order'); end if;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end; $$;
grant execute on function public.cbt_admin_store(text, text, jsonb) to anon, authenticated;

-- ---------- 4. correct the amount (v44) and the % commission of that order (v96) ----------
create or replace function public.cbt_admin_edit(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; d jsonb := coalesce(p_data, '{}'::jsonb); s record; v_sid uuid; v_e text; v_nm text; v_em text;
        v_amt int; v_code text; o record; v_old text;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'info' then
    v_sid := nullif(d->>'id', '')::uuid;
    select id, mobile, email into s from cbt_private.students where id = v_sid;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    return jsonb_build_object('ok', true, 'email', s.email,
      'changes', coalesce((select jsonb_agg(jsonb_build_object('old', c.old_mobile, 'new', c.new_mobile, 'by', c.by_who,
                    'at', (extract(epoch from c.at) * 1000)::bigint) order by c.at desc)
                  from cbt_private.mobile_changes c where c.student_id = s.id), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(jsonb_build_object('code', o2.code, 'amount_was', o2.amount_was, 'amount_note', o2.amount_note))
                  from public.cbt_store_orders o2 where o2.mobile = s.mobile and o2.amount_was is not null), '[]'::jsonb));
  end if;

  if p_action = 'student_save' then
    v_sid := nullif(d->>'id', '')::uuid;
    select id, mobile into s from cbt_private.students where id = v_sid;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    v_nm := left(btrim(regexp_replace(regexp_replace(coalesce(d->>'name', ''), '[<>"`]', '', 'g'), '\s+', ' ', 'g')), 60);
    if length(v_nm) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
    v_em := cbt_private.clean_email(d->>'email');
    if v_em <> '' and v_em !~ '^[^@]+@[^@]+\.[^@]+$' then return jsonb_build_object('ok', false, 'error', 'email'); end if;
    v_old := s.mobile;
    if coalesce(d->>'mobile', '') <> '' then
      v_e := cbt_private.move_mobile(s.id, d->>'mobile', 'admin', true);
      if v_e is not null then return jsonb_build_object('ok', false, 'error', v_e); end if;
    end if;
    update cbt_private.students set name = v_nm, email = case when d ? 'email' then v_em else email end where id = s.id;
    return jsonb_build_object('ok', true, 'name', v_nm, 'email', (select email from cbt_private.students where id = s.id), 'old_mobile', v_old,
      'mobile', (select mobile from cbt_private.students where id = s.id));
  end if;

  if p_action = 'req_reject' then
    v_sid := nullif(d->>'id', '')::uuid;
    select id, name, mobile, status into s from cbt_private.students where id = v_sid;
    if not found then return jsonb_build_object('ok', true); end if;
    if s.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
    insert into cbt_private.request_blocks (mobile, name, note) values (s.mobile, coalesce(s.name, ''), left(btrim(coalesce(d->>'note', '')), 200))
      on conflict (mobile) do update set name = excluded.name, note = excluded.note, at = now();
    delete from cbt_private.students where id = s.id;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'req_blocked' then
    return jsonb_build_object('ok', true, 'blocked', coalesce((select jsonb_agg(jsonb_build_object('mobile', b.mobile, 'name', b.name, 'note', b.note,
               'at', (extract(epoch from b.at) * 1000)::bigint) order by b.at desc) from cbt_private.request_blocks b), '[]'::jsonb));
  end if;

  if p_action = 'req_allow' then
    delete from cbt_private.request_blocks where mobile = right(regexp_replace(coalesce(d->>'mobile', ''), '\D', '', 'g'), 10);
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'order_edit' then
    v_code := upper(btrim(coalesce(d->>'code', '')));
    -- v140: whole rupees only ("1,499" is fine); "499.50" or "-50" is refused, not read as 49950 or 50
    v_amt := case when regexp_replace(coalesce(d->>'amount', ''), '[,\s]', '', 'g') ~ '^[0-9]{1,7}$'
                  then regexp_replace(d->>'amount', '[,\s]', '', 'g')::int end;
    if v_amt is null or v_amt > 1000000 then return jsonb_build_object('ok', false, 'error', 'amount'); end if;
    select * into o from public.cbt_store_orders where code = v_code for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'order'); end if;
    perform set_config('cbt.detail', v_code || ' ' || o.amount || ' -> ' || v_amt, true);   -- v140
    update public.cbt_store_orders
       set amount_was = case when coalesce(amount_was, amount) = v_amt then null else coalesce(amount_was, amount) end,
           amount = v_amt,
           amount_note = left(btrim(regexp_replace(coalesce(d->>'note', ''), '[<>\r\t]', '', 'g')), 200)
     where code = v_code;
    return jsonb_build_object('ok', true, 'amount', v_amt);
  end if;

  if p_action = 'order_delete' then
    v_code := upper(btrim(coalesce(d->>'code', '')));
    delete from public.cbt_store_orders where code = v_code;
    if not found then return jsonb_build_object('ok', false, 'error', 'order'); end if;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
grant execute on function public.cbt_admin_edit(text, text, jsonb) to anon, authenticated;

-- the commission saved on a paid order (v96). v140: "Correct the amount" on it moves a % commission to the new amount
-- (only when the saved commission is that % of the old amount, so a rate changed later never changes past orders).
-- Rs 0 paid = no commission, fixed or %. Corrected from Rs 0 to a paid amount: the commission of today's rate.
create or replace function public.cbt_promo_snapshot() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_c int; v_p boolean;
begin
  if new.promo_code is null or not (new.status = 'paid' and new.promo_rate is null
      or tg_op = 'UPDATE' and new.promo_rate is not null and new.amount is distinct from old.amount) then return new; end if;
  select r.commission, r.pct into v_c, v_p from public.cbt_promo_rates r join public.cbt_promo_links l on l.id = r.link_id
   where l.code = new.promo_code and r.item_id = new.item_id;
  if v_c is null then
    select l.commission, l.commission_pct into v_c, v_p from public.cbt_promo_links l where l.code = new.promo_code;
  end if;
  if coalesce(new.amount, 0) <= 0 then new.promo_rate := 0; return new; end if;
  if new.promo_rate is not null and not (new.promo_rate = 0 and coalesce(old.amount, 0) <= 0) then
    if v_p and new.promo_rate = round(greatest(coalesce(old.amount, 0), 0) * least(v_c, 100) / 100.0)::int then
      new.promo_rate := round(greatest(coalesce(new.amount, 0), 0) * least(v_c, 100) / 100.0)::int;
    end if;
    return new;
  end if;
  new.promo_rate := case when v_c is null then 0
                         when v_p then round(greatest(coalesce(new.amount, 0), 0) * least(v_c, 100) / 100.0)::int
                         else v_c end;
  return new;
end; $$;
revoke all on function public.cbt_promo_snapshot() from public, anon, authenticated;

-- ---------- 5. alerts when a team member gives access or changes money (v62) ----------
create or replace function cbt_private.sec_t_audit() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare k text := new.fn || ':' || new.act;
begin
  if new.result = 'refused' then
    perform sec_event('refused', 'low', new.who, k);
  elsif new.result = '' then
    if k in ('cbt_admin_team:user_save', 'cbt_admin_team:user_delete', 'cbt_admin_team:team_2fa', 'cbt_admin_team:team_login',
             'cbt_admin_security:block', 'cbt_admin_security:unblock') then
      perform sec_event('team_changed', 'high', new.who, k || case when new.detail <> '' then ' · ' || new.detail else '' end);
    elsif k in ('cbt_admin_team:owner_password', 'cbt_admin:set_password') then
      perform sec_event('owner_password_changed', 'high', new.who, 'The owner password was changed');
    elsif k = 'session:sign_in' then
      if new.detail like '%recovery code used%' then
        perform sec_event('recovery_code_used', 'high', new.who, 'Signed in with a recovery code');
      end if;
      if new.ip <> '' and not exists (select 1 from admin_audit a where a.fn = 'session' and a.act = 'sign_in' and a.id <> new.id
                                         and a.uid is not distinct from new.uid and a.ip = new.ip and a.at > now() - interval '90 days') then
        perform sec_event('new_place_sign_in', case when new.uid is null then 'warn' else 'info' end, new.who, left(new.detail, 80));   -- v62: the owner → bell
      end if;
    elsif new.uid is not null and (k in ('cbt_admin:grant', 'cbt_admin_store:order_status', 'cbt_admin_store_order:approve',
                                          'cbt_admin_payments:add', 'cbt_admin_payments:update', 'cbt_admin_payments:delete',
                                          'cbt_admin_edit:order_delete', 'cbt_admin:student_delete',
                                          -- v53: wallet money, referral reward and coupons changed by a member
                                          'cbt_admin_refer:adjust', 'cbt_admin_refer:settings', 'cbt_admin_coupons:set',
                                          'cbt_admin_coupons:bulk', 'cbt_admin_coupons:switch',
                                          -- v140: the ways added since then
                                          'cbt_admin_refer_put:add', 'cbt_admin_refer_min:set', 'cbt_admin_coupons:update_code',
                                          'cbt_admin_edit:order_edit', 'cbt_admin_access_bulk:give', 'cbt_admin_access_bulk:remove',
                                          'cbt_admin_plan_access:grant', 'cbt_admin_delreq:delete',
                                          'cbt_admin_promos:payout_add', 'cbt_admin_promos:payout_delete')) then
      perform sec_event('member_access_or_money', 'warn', new.who, k || case when new.detail <> '' then ' · ' || new.detail else '' end);
    end if;
  end if;
  return null;
end $$;
revoke all on function cbt_private.sec_t_audit() from public, anon, authenticated;

-- ---------- 6. read-only calls are refused before anything is looked up ----------
-- used by cbt_store_paid, cbt_store_order_apply, cbt_promo_attach, cbt_promo_use, cbt_store_enrol_free
create or replace function public.cbt_store_too_many() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select current_setting('transaction_read_only') = 'on'   -- v140
      or (select count(*) >= 20 from public.cbt_store_tries where ip = public.cbt_store_ip() and at > now() - interval '1 hour')
$$;
revoke all on function public.cbt_store_too_many() from public, anon, authenticated;

create or replace function public.cbt_store_order_status(p_code text, p_mobile text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_code text := upper(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_ip text := cbt_private.book_ip(); o record;
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'busy'); end if;   -- v140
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
grant execute on function public.cbt_store_order_status(text, text) to anon;

create or replace function public.cbt_store_book_get(p_code text, p_mobile text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_code text := upper(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_ip text := cbt_private.book_ip(); o record; v_url text;
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'busy'); end if;   -- v140
  if (select count(*) from store_book_tries where ip = v_ip and at > now() - interval '1 hour') >= 12
     or (select count(*) from store_book_tries where at > now() - interval '1 hour') >= 3000 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if v_code !~ '^ASP-[A-Z0-9]{4,12}$' or v_m !~ '^[6-9][0-9]{9}$' then
    insert into store_book_tries (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  select so.code, so.status, so.item_title, i.kind, i.book, i.id as item_id into o
    from public.cbt_store_orders so left join public.cbt_store_items i on i.id = so.item_id
   where so.code = v_code and so.mobile = v_m;
  if not found then
    insert into store_book_tries (ip) values (v_ip);
    if random() < 0.02 then delete from store_book_tries where at < now() - interval '1 day'; end if;
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  if coalesce(o.kind, '') <> 'book' then return jsonb_build_object('ok', false, 'error', 'not_book'); end if;
  if o.status = 'rejected' then return jsonb_build_object('ok', false, 'error', 'rejected', 'title', o.item_title); end if;
  if o.status <> 'paid' then return jsonb_build_object('ok', false, 'error', 'pending', 'title', o.item_title); end if;
  if coalesce(o.book->>'format', 'pdf') = 'print' then
    return jsonb_build_object('ok', true, 'title', o.item_title, 'format', 'print',
      'shipped', exists (select 1 from store_ship where code = o.code));
  end if;
  select url into v_url from store_book_files where item_id = o.item_id;
  if v_url is null then return jsonb_build_object('ok', false, 'error', 'file_soon', 'title', o.item_title); end if;
  return jsonb_build_object('ok', true, 'title', o.item_title, 'format', 'pdf', 'url', v_url);
end $$;
grant execute on function public.cbt_store_book_get(text, text) to anon;

create or replace function public.cbt_store_ship(p_code text, p_mobile text, p_ship jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_code text := upper(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_ip text := cbt_private.book_ip(); o record;
        s jsonb := case when jsonb_typeof(p_ship) = 'object' then p_ship else '{}'::jsonb end;
        v_name text := meta_txt(regexp_replace(s->>'name', '[\r\n\t"`]', ' ', 'g'), 60);
        v_ph text := right(regexp_replace(coalesce(s->>'phone', ''), '\D', '', 'g'), 10);
        v_l1 text := meta_txt(regexp_replace(s->>'line1', '[\r\n\t"`]', ' ', 'g'), 120);
        v_l2 text := meta_txt(regexp_replace(s->>'line2', '[\r\n\t"`]', ' ', 'g'), 120);
        v_city text := meta_txt(regexp_replace(s->>'city', '[\r\n\t"`]', ' ', 'g'), 40);
        v_st text := meta_txt(regexp_replace(s->>'state', '[\r\n\t"`]', ' ', 'g'), 40);
        v_pin text := regexp_replace(coalesce(s->>'pin', ''), '\D', '', 'g');
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'busy'); end if;   -- v140
  if (select count(*) from store_book_tries where ip = v_ip and at > now() - interval '1 hour') >= 12 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if length(v_name) < 2 or v_ph !~ '^[6-9][0-9]{9}$' or length(v_l1) < 5 or length(v_city) < 2 or length(v_st) < 2
     or v_pin !~ '^[1-9][0-9]{5}$' then
    return jsonb_build_object('ok', false, 'error', 'address');
  end if;
  select so.code, so.status, i.kind, i.book into o
    from public.cbt_store_orders so left join public.cbt_store_items i on i.id = so.item_id
   where so.code = v_code and so.mobile = v_m and v_m ~ '^[6-9][0-9]{9}$';
  if not found then
    insert into store_book_tries (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  if coalesce(o.kind, '') <> 'book' or coalesce(o.book->>'format', 'pdf') <> 'print' then
    return jsonb_build_object('ok', false, 'error', 'not_print');
  end if;
  if o.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  if not (book_opts()->>'print')::boolean then return jsonb_build_object('ok', false, 'error', 'print_off'); end if;
  insert into store_ship (code, name, phone, line1, line2, city, state, pin)
  values (o.code, v_name, v_ph, v_l1, v_l2, v_city, v_st, v_pin)
  on conflict (code) do update set name = excluded.name, phone = excluded.phone, line1 = excluded.line1, line2 = excluded.line2,
    city = excluded.city, state = excluded.state, pin = excluded.pin, at = now();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.cbt_store_ship(text, text, jsonb) to anon;

create or replace function public.cbt_store_order(p_item uuid, p_name text, p_mobile text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare it public.cbt_store_items; v_code text; i int := 0;
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
        v_ip text := public.cbt_store_ip();
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'busy'); end if;   -- v140
  if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  select * into it from public.cbt_store_items where id = p_item and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'item'); end if;
  if (v_ip <> '' and (select count(*) from public.cbt_store_orders where ip = v_ip and created_at > now() - interval '1 hour') >= 8)
     -- v115 (P-03): 5 an hour per number FROM ONE ADDRESS (so a stranger cannot block a buyer), 30 an hour per number in all
     or (select count(*) from public.cbt_store_orders where mobile = v_m and ip = v_ip and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.cbt_store_orders where mobile = v_m and created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.cbt_store_orders where created_at > now() - interval '1 hour') >= 20000 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  loop
    v_code := 'ASP-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));
    exit when not exists (select 1 from public.cbt_store_orders where code = v_code) or i > 5; i := i + 1;
  end loop;
  insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, ip) values (v_code, it.id, it.title, it.price, v_n, v_m, v_ip);
  return jsonb_build_object('ok', true, 'code', v_code, 'amount', it.price, 'title', it.title);
end; $function$;
grant execute on function public.cbt_store_order(uuid, text, text) to anon;

create or replace function public.cbt_store_notify(p_item uuid, p_name text, p_mobile text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it public.cbt_store_items;
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
        v_ip text := public.cbt_store_ip();
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'busy'); end if;   -- v140
  if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  select * into it from public.cbt_store_items where id = p_item and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'item'); end if;
  if it.buy_on then return jsonb_build_object('ok', false, 'error', 'open'); end if;
  if exists (select 1 from public.cbt_store_notify where item_id = it.id and mobile = v_m) then
    update public.cbt_store_notify set name = v_n where item_id = it.id and mobile = v_m;
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (v_ip <> '' and (select count(*) from public.cbt_store_notify where ip = v_ip and created_at > now() - interval '1 hour') >= 10)
     or (select count(*) from public.cbt_store_notify where created_at > now() - interval '1 hour') >= 20000 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  insert into public.cbt_store_notify (item_id, mobile, name, ip) values (it.id, v_m, v_n, v_ip);
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.cbt_store_notify(uuid, text, text) to anon;

create or replace function public.cbt_refer_me(p_mobile text, p_name text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_m text := cbt_private.m10(p_mobile); v_ip text := public.cbt_store_ip();
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', false, 'error', 'busy'); end if;   -- v140
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  if p_name is not null and not exists (select 1 from cbt_private.refer_codes where mobile = v_m) then
    if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
    if v_ip <> '' and (select count(*) from cbt_private.refer_codes where ip = v_ip and created_at > now() - interval '1 hour') >= 30 then
      return jsonb_build_object('ok', false, 'error', 'busy');
    end if;
    if cbt_private.refer_code_for(v_m, v_n, v_ip) is null then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  end if;
  return (select jsonb_build_object('ok', true, 'signin', true, 'code', (select code from cbt_private.refer_codes where mobile = v_m),
                                    'reward', s.reward, 'active', s.active, 'min_paid', s.min_paid)
            from cbt_private.refer_settings s where s.id = 1);
end $$;
grant execute on function public.cbt_refer_me(text, text) to anon;

create or replace function public.cbt_refer_order(p_order text, p_mobile text, p_ref text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_m text := cbt_private.m10(p_mobile); r record; o public.cbt_store_orders;
        v_c text := lower(left(regexp_replace(coalesce(p_ref, ''), '[^A-Za-z0-9]', '', 'g'), 20));
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', true); end if;   -- v140
  if v_m !~ '^[6-9][0-9]{9}$' or v_c = '' then return jsonb_build_object('ok', true); end if;
  select * into r from cbt_private.refer_codes where code = v_c;
  if not found or r.mobile = v_m then return jsonb_build_object('ok', true); end if;
  select * into o from public.cbt_store_orders where code = upper(btrim(coalesce(p_order, ''))) and mobile = v_m
     and status = 'pending' and refer_code is null and created_at > now() - interval '2 hours' for update;
  if not found then return jsonb_build_object('ok', true); end if;
  -- only new students: no paid order before and no student account
  if exists (select 1 from public.cbt_store_orders where mobile = v_m and status = 'paid')
     or exists (select 1 from cbt_private.students where mobile = v_m) then
    return jsonb_build_object('ok', true);
  end if;
  update public.cbt_store_orders set refer_code = v_c where code = o.code;
  insert into cbt_private.refer_links (mobile, referrer, code, name, ip)
  values (v_m, r.mobile, v_c, left(coalesce(o.name, ''), 60), public.cbt_store_ip()) on conflict (mobile) do nothing;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.cbt_refer_order(text, text, text) to anon;

create or replace function public.cbt_promo_click(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_c text := lower(btrim(coalesce(p_code, ''))); v_ip text := public.cbt_store_ip();
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', true); end if;   -- v140
  if v_ip = '' or not exists (select 1 from public.cbt_promo_links where code = v_c and active)
     or exists (select 1 from public.cbt_promo_clicks where code = v_c and ip = v_ip and at > now() - interval '1 hour') then
    return jsonb_build_object('ok', true);
  end if;
  insert into public.cbt_promo_clicks (code, ip) values (v_c, v_ip);
  update public.cbt_promo_links set clicks = clicks + 1 where code = v_c and active;
  if random() < 0.02 then delete from public.cbt_promo_clicks where at < now() - interval '2 hours'; end if;
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.cbt_promo_click(text) to anon;

create or replace function public.cbt_promo_lead(p_code text, p_name text, p_mobile text, p_course text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_c text := lower(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_n text := left(btrim(regexp_replace(coalesce(p_name, ''), '[<>"`\r\n\t]', '', 'g')), 60);
        v_k text := left(lower(regexp_replace(coalesce(p_course, ''), '[^a-zA-Z]', '', 'g')), 10);
        v_ip text := public.cbt_store_ip();
begin
  if current_setting('transaction_read_only') = 'on' then return jsonb_build_object('ok', true); end if;   -- v140
  if v_m !~ '^[6-9][0-9]{9}$' or length(v_n) < 2
     or not exists (select 1 from public.cbt_promo_links where code = v_c and active) then
    return jsonb_build_object('ok', true);
  end if;
  if exists (select 1 from public.cbt_promo_leads where code = v_c and mobile = v_m) then
    -- v115 (P-06): a repeat visit only refreshes the time (and fills an empty course); the first name stays
    update public.cbt_promo_leads set last_at = now(), course = case when course = '' then v_k else course end
     where code = v_c and mobile = v_m and last_at < now() - interval '1 minute';
    return jsonb_build_object('ok', true);
  end if;
  if (select count(*) from public.cbt_promo_leads where ip = v_ip and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', true);
  end if;
  insert into public.cbt_promo_leads (code, mobile, name, course, ip) values (v_c, v_m, v_n, v_k, v_ip)
  on conflict (code, mobile) do nothing;
  return jsonb_build_object('ok', true);
end; $function$;
grant execute on function public.cbt_promo_lead(text, text, text, text) to anon;


-- ---------- 8. nothing paid = no commission: the promotions page (v96) ----------
create or replace function cbt_private.cbt_admin_promos__core(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_id uuid; v_c text; v_n text; v_ct text; v_note text; v_comm int; v_cl int;
        v_amt int; v_day date; v_ord text; v_valid boolean; v_u text; v_uon boolean; e jsonb; v_pct boolean; v_n2 int;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true,
      'links', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
          select l.id, l.code, l.name, l.contact, l.commission, l.claimed, l.active, l.clicks, l.note, l.created_at,
                 l.ucode, l.ucode_on, l.commission_pct,
                 (select count(*) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_valid and o.status <> 'rejected') as leads,
                 (select count(*) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_valid and o.status = 'paid') as paid_n,
                 (select count(*) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_valid and o.status = 'pending') as pending_n,
                 (select coalesce(sum(o.amount), 0) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_valid and o.status = 'paid') as revenue,
                 (select coalesce(sum(o.promo_rate), 0) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_valid and o.status = 'paid' and o.amount > 0) as earned,
                 -- v140: paid orders where the buyer paid Rs 0 (no commission), and the commission older ones had
                 (select count(*) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_valid and o.status = 'paid' and o.amount <= 0) as free_n,
                 (select coalesce(sum(o.promo_rate), 0) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_valid and o.status = 'paid' and o.amount <= 0) as free_was,
                 (select coalesce(sum(p.amount), 0) from public.cbt_promo_payouts p where p.link_id = l.id) as paid_out,
                 (select count(*) from public.cbt_store_orders o where o.promo_code = l.code) as orders_all,
                 (select count(*) from (select d.mobile from public.cbt_promo_leads d where d.code = l.code
                                        union
                                        select right(regexp_replace(o.mobile, '\D', '', 'g'), 10) from public.cbt_store_orders o
                                         where o.promo_code = l.code and o.promo_valid) z) as people,
                 (select count(*) from public.cbt_store_orders o where o.promo_code = l.code and o.promo_via = 'code') as via_code
            from public.cbt_promo_links l) x), '[]'::jsonb),
      'payouts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'link_id', p.link_id, 'amount', p.amount,
                    'paid_on', p.paid_on, 'note', p.note) order by p.paid_on desc, p.created_at desc)
                  from public.cbt_promo_payouts p), '[]'::jsonb),
      'rates', coalesce((select jsonb_agg(jsonb_build_object('link_id', r.link_id, 'item_id', r.item_id, 'commission', r.commission, 'pct', r.pct))
                  from public.cbt_promo_rates r), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'price', i.price, 'active', i.active)
                    order by i.active desc, i.sort_order, i.created_at)
                  from public.cbt_store_items i), '[]'::jsonb));
  end if;

  if p_action = 'orders' then
    v_c := lower(btrim(coalesce(p_data->>'code', '')));
    return jsonb_build_object('ok', true,
      'orders', coalesce((select jsonb_agg(jsonb_build_object('code', o.code, 'name', o.name, 'mobile', o.mobile,
                    'item_id', o.item_id, 'item_title', o.item_title, 'amount', o.amount, 'status', o.status, 'valid', o.promo_valid,
                    'rate', case when o.amount <= 0 and o.promo_rate is not null then 0 else o.promo_rate end, 'note', o.promo_note, 'via', coalesce(o.promo_via, 'link'), 'at', o.created_at, 'paid_at', o.paid_at)
                    order by o.created_at desc)
                  from (select * from public.cbt_store_orders where promo_code = v_c order by created_at desc limit 500) o), '[]'::jsonb),
      'leads', coalesce((select jsonb_agg(jsonb_build_object('name', d.name, 'mobile', d.mobile, 'course', d.course,
                    'at', d.at, 'last_at', d.last_at) order by d.at desc)
                  from (select * from public.cbt_promo_leads where code = v_c order by at desc limit 1000) d), '[]'::jsonb));
  end if;

  if p_action in ('create', 'update') then
    v_n    := left(btrim(regexp_replace(coalesce(p_data->>'name', ''), '[<>"`\r\t]', '', 'g')), 80);
    v_ct   := left(btrim(regexp_replace(coalesce(p_data->>'contact', ''), '[<>"`\r\t]', '', 'g')), 120);
    v_note := left(btrim(regexp_replace(coalesce(p_data->>'note', ''), '[<>\r\t]', '', 'g')), 500);
    if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
    if coalesce(p_data->>'commission', '') !~ '^[0-9]{1,6}$' then return jsonb_build_object('ok', false, 'error', 'commission'); end if;
    v_comm := (p_data->>'commission')::int;
    -- v96: the commission is ₹ per paid student, or (pct = true) a % of what the student paid
    if coalesce(p_data->>'pct', '') !~ '^(true|false)$' and p_data ? 'pct' then return jsonb_build_object('ok', false, 'error', 'commission'); end if;
    v_pct := case when p_data ? 'pct' then (p_data->>'pct')::boolean
                  when p_action = 'update' and coalesce(p_data->>'id', '') ~* '^[0-9a-f-]{36}$'
                  then coalesce((select commission_pct from public.cbt_promo_links where id = (p_data->>'id')::uuid), false)
                  else false end;
    if v_pct and v_comm > 100 then return jsonb_build_object('ok', false, 'error', 'pct'); end if;
    if v_comm > 100000 then return jsonb_build_object('ok', false, 'error', 'commission'); end if;
    if coalesce(p_data->>'claimed', '') = '' then v_cl := null;
    elsif p_data->>'claimed' ~ '^[0-9]{1,7}$' then v_cl := (p_data->>'claimed')::int;
    else return jsonb_build_object('ok', false, 'error', 'claimed'); end if;
    -- the influencer code: optional; empty = no code. An older panel that does not send it keeps the saved one.
    v_u := upper(btrim(coalesce(p_data->>'ucode', '')));
    if v_u <> '' and v_u !~ '^[A-Z0-9]{3,20}$' then return jsonb_build_object('ok', false, 'error', 'ucode'); end if;
    if coalesce(p_data->>'ucode_on', '') !~ '^(true|false)$' and p_data ? 'ucode_on' then return jsonb_build_object('ok', false, 'error', 'ucode'); end if;
    v_uon := coalesce((p_data->>'ucode_on')::boolean, false);
    if v_uon and v_u = '' and p_data ? 'ucode' then return jsonb_build_object('ok', false, 'error', 'ucode_empty'); end if;
    if v_u <> '' and exists (select 1 from public.cbt_promo_links where ucode = v_u
                              and id is distinct from case when p_action = 'update' and coalesce(p_data->>'id', '') ~* '^[0-9a-f-]{36}$'
                                                           then (p_data->>'id')::uuid end) then
      return jsonb_build_object('ok', false, 'error', 'ucode_exists');
    end if;
  end if;

  if p_action = 'create' then
    v_c := lower(btrim(coalesce(p_data->>'code', '')));
    if v_c !~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' then return jsonb_build_object('ok', false, 'error', 'code'); end if;
    if exists (select 1 from public.cbt_promo_links where code = v_c) then return jsonb_build_object('ok', false, 'error', 'exists'); end if;
    insert into public.cbt_promo_links (code, name, contact, commission, commission_pct, claimed, note, ucode, ucode_on)
    values (v_c, v_n, v_ct, v_comm, v_pct, v_cl, v_note, nullif(v_u, ''), v_uon and v_u <> '') returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'code', v_c);
  end if;

  if p_action = 'update' then
    if coalesce(p_data->>'id', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    v_id := (p_data->>'id')::uuid;
    if coalesce(p_data->>'active', '') !~ '^(true|false)$' and p_data ? 'active' then return jsonb_build_object('ok', false, 'error', 'active'); end if;
    -- the link code never changes: links already shared would stop working (the influencer code can change)
    update public.cbt_promo_links set name = v_n, contact = v_ct, commission = v_comm, commission_pct = v_pct, claimed = v_cl, note = v_note,
           active   = coalesce((p_data->>'active')::boolean, active),
           ucode    = case when p_data ? 'ucode' then nullif(v_u, '') else ucode end,
           ucode_on = case when p_data ? 'ucode' then v_uon and v_u <> ''
                           when p_data ? 'ucode_on' then v_uon and ucode is not null else ucode_on end
     where id = v_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    return jsonb_build_object('ok', true);
  end if;

  -- commission per test series: the full list for one link (series left out use the link's normal commission)
  if p_action = 'rates' then
    if coalesce(p_data->>'id', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    v_id := (p_data->>'id')::uuid;
    if not exists (select 1 from public.cbt_promo_links where id = v_id) then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    if jsonb_typeof(p_data->'rates') is distinct from 'array' or jsonb_array_length(p_data->'rates') > 300 then
      return jsonb_build_object('ok', false, 'error', 'rates');
    end if;
    for e in select * from jsonb_array_elements(p_data->'rates') loop
      if coalesce(e->>'item', '') !~* '^[0-9a-f-]{36}$' or coalesce(e->>'commission', '') !~ '^[0-9]{1,6}$'
         or (e->>'commission')::int > 100000 or (coalesce(e->>'pct', 'false') !~ '^(true|false)$')
         or (coalesce((e->>'pct')::boolean, false) and (e->>'commission')::int > 100) then
        return jsonb_build_object('ok', false, 'error', 'rates');
      end if;
    end loop;
    delete from public.cbt_promo_rates where link_id = v_id;
    insert into public.cbt_promo_rates (link_id, item_id, commission, pct)
    select distinct on ((x->>'item')::uuid) v_id, (x->>'item')::uuid, (x->>'commission')::int, coalesce((x->>'pct')::boolean, false)
      from jsonb_array_elements(p_data->'rates') x
     where exists (select 1 from public.cbt_store_items i where i.id = (x->>'item')::uuid);
    return jsonb_build_object('ok', true);
  end if;

  -- v96: one commission for every influencer at once (their normal commission). clear = also remove every
  -- per-series commission, so the one commission counts for every test series. Past paid orders never change.
  if p_action = 'bulk' then
    if coalesce(p_data->>'commission', '') !~ '^[0-9]{1,6}$' or (p_data->>'commission')::int > 100000
       or coalesce(p_data->>'pct', '') !~ '^(true|false)$' then return jsonb_build_object('ok', false, 'error', 'commission'); end if;
    v_comm := (p_data->>'commission')::int; v_pct := (p_data->>'pct')::boolean;
    if v_pct and v_comm > 100 then return jsonb_build_object('ok', false, 'error', 'pct'); end if;
    update public.cbt_promo_links set commission = v_comm, commission_pct = v_pct
     where active or coalesce((p_data->>'paused')::boolean, false);
    get diagnostics v_n2 = row_count;
    if coalesce((p_data->>'clear')::boolean, false) then
      delete from public.cbt_promo_rates r using public.cbt_promo_links l
       where l.id = r.link_id and (l.active or coalesce((p_data->>'paused')::boolean, false));
    end if;
    return jsonb_build_object('ok', true, 'n', v_n2);
  end if;

  -- v96: the per-series commissions of one influencer, copied to every influencer
  if p_action = 'rates_all' then
    if coalesce(p_data->>'id', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    v_id := (p_data->>'id')::uuid;
    if not exists (select 1 from public.cbt_promo_links where id = v_id) then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    delete from public.cbt_promo_rates where link_id <> v_id;
    insert into public.cbt_promo_rates (link_id, item_id, commission, pct)
    select l.id, r.item_id, r.commission, r.pct from public.cbt_promo_links l cross join public.cbt_promo_rates r
     where r.link_id = v_id and l.id <> v_id;
    if coalesce((p_data->>'normal')::boolean, false) then
      update public.cbt_promo_links set commission = s.commission, commission_pct = s.commission_pct
        from public.cbt_promo_links s where s.id = v_id and public.cbt_promo_links.id <> v_id;
    end if;
    return jsonb_build_object('ok', true, 'n', (select count(*) from public.cbt_promo_links) - 1);
  end if;

  if p_action = 'delete' then
    if coalesce(p_data->>'id', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    v_id := (p_data->>'id')::uuid;
    -- a link with orders or payouts is kept for the records: pause it instead
    if exists (select 1 from public.cbt_store_orders o join public.cbt_promo_links l on l.code = o.promo_code where l.id = v_id)
       or exists (select 1 from public.cbt_promo_payouts p where p.link_id = v_id) then
      return jsonb_build_object('ok', false, 'error', 'has_data');
    end if;
    delete from public.cbt_promo_leads where code = (select code from public.cbt_promo_links where id = v_id);
    delete from public.cbt_promo_links where id = v_id;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'set_valid' then
    v_ord   := upper(btrim(coalesce(p_data->>'order', '')));
    v_valid := coalesce((p_data->>'valid')::boolean, true);
    v_note  := left(btrim(regexp_replace(coalesce(p_data->>'note', ''), '[<>\r\t]', '', 'g')), 500);
    update public.cbt_store_orders set promo_valid = v_valid, promo_note = v_note
     where code = v_ord and promo_code is not null;
    if not found then return jsonb_build_object('ok', false, 'error', 'order'); end if;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'payout_add' then
    if coalesce(p_data->>'link_id', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    v_id := (p_data->>'link_id')::uuid;
    if coalesce(p_data->>'amount', '') !~ '^[0-9]{1,8}$' or (p_data->>'amount')::int < 1 or (p_data->>'amount')::int > 10000000 then
      return jsonb_build_object('ok', false, 'error', 'amount');
    end if;
    v_amt  := (p_data->>'amount')::int;
    v_note := left(btrim(regexp_replace(coalesce(p_data->>'note', ''), '[<>\r\t]', '', 'g')), 300);
    if coalesce(p_data->>'paid_on', '') = '' then v_day := current_date;
    elsif p_data->>'paid_on' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then v_day := (p_data->>'paid_on')::date;
    else return jsonb_build_object('ok', false, 'error', 'date'); end if;
    if not exists (select 1 from public.cbt_promo_links where id = v_id) then return jsonb_build_object('ok', false, 'error', 'link'); end if;
    insert into public.cbt_promo_payouts (link_id, amount, paid_on, note) values (v_id, v_amt, v_day, v_note);
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'payout_delete' then
    if coalesce(p_data->>'id', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'error', 'payout'); end if;
    delete from public.cbt_promo_payouts where id = (p_data->>'id')::uuid;
    if not found then return jsonb_build_object('ok', false, 'error', 'payout'); end if;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'ping' then return a; end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end; $$;
revoke all on function cbt_private.cbt_admin_promos__core(text, text, jsonb) from public, anon, authenticated;

-- ---------- 9. addresses and paid PDF links only with the "Contacts" permission (v131) ----------
-- cbt.contacts is set by the sign-in check: '0' = a team member without the permission. The stand-in link is a valid
-- https address that opens nothing; saving an item with it (any account) keeps the link that is stored.
create or replace function public.cbt_admin_store_book(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_item uuid; v_kind text; v_book jsonb; v_file text; v_hide boolean; v_keep boolean;
        c_hid constant text := 'https://hidden.invalid/pdf-link-hidden';
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  v_hide := coalesce(current_setting('cbt.contacts', true), '') = '0';   -- v140

  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'opts', book_opts(), 'hidden', v_hide,
      'items', coalesce((select jsonb_object_agg(i.id::text, jsonb_build_object('kind', i.kind, 'book', i.book, 'file', case when f.url is null then '' when v_hide then c_hid else f.url end))
                           from public.cbt_store_items i left join store_book_files f on f.item_id = i.id), '{}'::jsonb),
      'ship', coalesce((select jsonb_object_agg(s.code, jsonb_build_object('name', s.name, 'phone', s.phone, 'line1', case when v_hide then '•••••' else s.line1 end,
                          'line2', case when v_hide then '' else s.line2 end,
                          'city', s.city, 'state', s.state, 'pin', case when v_hide then left(s.pin, 2) || '••••' else s.pin end, 'at', s.at))
                          from (select * from store_ship order by at desc limit 1000) s), '{}'::jsonb));
  elsif p_action = 'save' then
    begin v_item := nullif(p_data->>'item', '')::uuid; exception when others then v_item := null; end;
    if v_item is null or not exists (select 1 from public.cbt_store_items where id = v_item) then
      return jsonb_build_object('ok', false, 'error', 'item');
    end if;
    v_kind := coalesce(nullif(p_data->>'kind', ''), 'series');
    if v_kind not in ('series', 'book') then return jsonb_build_object('ok', false, 'error', 'kind'); end if;
    begin v_book := case when v_kind = 'book' then book_clean(p_data->'book') else '{}'::jsonb end;
    exception when others then return jsonb_build_object('ok', false, 'error', 'book'); end;
    v_file := btrim(coalesce(p_data->>'file', ''));
    v_keep := v_file = c_hid; if v_keep then v_file := ''; end if;   -- v140: the hidden link came back: the stored one stays
    if v_file <> '' and (v_kind <> 'book' or length(v_file) > 500 or v_file !~ '^https://[^\s"''<>\\]+$') then
      return jsonb_build_object('ok', false, 'error', 'file');
    end if;
    if v_kind = 'book' and v_book->>'format' = 'print' and not (book_opts()->>'print')::boolean then
      return jsonb_build_object('ok', false, 'error', 'print_off');
    end if;
    perform set_config('cbt.detail', left(v_kind || ' ' || v_item::text, 120), true);
    update public.cbt_store_items set kind = v_kind, book = v_book where id = v_item;
    if v_keep and v_kind = 'book' then null;
    elsif v_file = '' then delete from store_book_files where item_id = v_item;
    else insert into store_book_files (item_id, url) values (v_item, v_file)
         on conflict (item_id) do update set url = excluded.url, updated_at = now();
    end if;
    return jsonb_build_object('ok', true);
  elsif p_action = 'opts' then
    -- {books: true|false, print: true|false}; a missing key keeps its value
    if (p_data ? 'books' and jsonb_typeof(p_data->'books') <> 'boolean') or (p_data ? 'print' and jsonb_typeof(p_data->'print') <> 'boolean') then
      return jsonb_build_object('ok', false, 'error', 'opts');
    end if;
    perform set_config('cbt.detail', left('books ' || coalesce(p_data->>'books', '-') || ' print ' || coalesce(p_data->>'print', '-'), 120), true);
    insert into store_book_opts (id, books_on, print_on)
    values (1, coalesce((p_data->>'books')::boolean, (book_opts()->>'on')::boolean), coalesce((p_data->>'print')::boolean, (book_opts()->>'print')::boolean))
    on conflict (id) do update set books_on = excluded.books_on, print_on = excluded.print_on, updated_at = now();
    return jsonb_build_object('ok', true, 'opts', book_opts());
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_store_book(text, text, jsonb) from public;
grant execute on function public.cbt_admin_store_book(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
select 'v140 installed: now run supabase_v35_admin_team.sql again' as status;
