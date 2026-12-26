-- =====================================================================
--  v142: Free gifts: the student can take ALL the gifts of an offer (or as many as the admin allows), not only one
--
--  In the gift window (after Buy now, before the payment) the student selects the gift series and goes on to pay. When the
--  admin approves the order, the bought series and every selected gift are opened.
--
--  What changes:
--  - cbt_private.store_gifts.pick     how many gifts one order may take; 0 = all of them. Offers that exist become 0 (all).
--  - cbt_store_orders.gift_items      the selected gifts. gift_item (the first) and gift_title (all names) stay for the lists.
--  - cbt_store_gifts(), cbt_store_gift(), cbt_admin_store_gift(), cbt_admin_gift_missed(), access_lang(), gift_marks()
--    know about several gifts. "Gift not received" now also lists who got fewer gifts than the offer gives.
--
--  Run ONCE in Supabase -> SQL Editor after v141, then supabase_v35_admin_team.sql again. Safe to run again.
-- =====================================================================

alter table cbt_private.store_gifts add column if not exists pick int not null default 0;
alter table public.cbt_store_orders add column if not exists gift_items uuid[] not null default '{}';
update public.cbt_store_orders set gift_items = array[gift_item] where gift_item is not null and cardinality(gift_items) = 0;

-- "A + B + C", in the order of the ids
create or replace function cbt_private.gift_names(p_ids uuid[]) returns text language sql stable set search_path = cbt_private, public, pg_temp as $$
  select coalesce(string_agg(i.title, ' + ' order by array_position(p_ids, i.id)), '') from public.cbt_store_items i where i.id = any (p_ids)
$$;
revoke all on function cbt_private.gift_names(uuid[]) from public, anon, authenticated;

-- the gifts this student did not also buy (a bought series can never be the gift)
create or replace function cbt_private.gift_open_to(p_mobile text, p_ids uuid[]) returns uuid[] language sql stable set search_path = cbt_private, public, pg_temp as $$
  select coalesce(array_agg(i.id order by array_position(p_ids, i.id)), '{}') from public.cbt_store_items i where i.id = any (p_ids)
     and not exists (select 1 from public.cbt_store_orders b join public.cbt_store_items bi on bi.id = b.item_id
                      where b.mobile = p_mobile and b.status = 'paid' and bi.series_id = i.series_id)
$$;
revoke all on function cbt_private.gift_open_to(text, uuid[]) from public, anon, authenticated;

-- ---------- store page: live offers ----------
create or replace function public.cbt_store_gifts() returns jsonb language sql stable security definer
set search_path = cbt_private, public, pg_temp as $$
  select jsonb_build_object('ok', true, 'items', coalesce(jsonb_agg(jsonb_build_object('item', z.item_id, 'label', z.label, 'gifts', to_jsonb(z.g), 'pick', z.pick,
           'starts', floor(extract(epoch from z.starts_at) * 1000)::bigint, 'ends', floor(extract(epoch from z.ends_at) * 1000)::bigint)), '[]'::jsonb))
    from (select s.*, gift_ids(s.item_id, s.gifts) as g from store_gifts s join public.cbt_store_items i on i.id = s.item_id and i.active
           where s.active and s.ends_at > now() and s.starts_at < now() + interval '1 hour') z
   where cardinality(z.g) > 0
$$;
revoke all on function public.cbt_store_gifts() from public, authenticated;
grant execute on function public.cbt_store_gifts() to anon;

-- ---------- the student's choice: p_gift = one id, or several with commas; '' = none ----------
create or replace function public.cbt_store_gift(p_code text, p_mobile text, p_gift text default '')
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare o public.cbt_store_orders; g store_gifts; v_ok uuid[]; v_ids uuid[]; v_t text; v_m text := cbt_private.m10(p_mobile);
begin
  if public.cbt_store_too_many() then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  select * into o from public.cbt_store_orders where code = upper(btrim(coalesce(p_code, ''))) and mobile = v_m for update;
  if not found then perform public.cbt_store_wrong(); return jsonb_build_object('ok', false, 'error', 'order'); end if;
  if o.status <> 'pending' or coalesce(o.payer, '') <> '' then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  if coalesce(p_gift, '') = '' then
    update public.cbt_store_orders set gift_item = null, gift_items = '{}', gift_title = '' where code = o.code;
    return jsonb_build_object('ok', true, 'gift', '', 'title', '');
  end if;
  if length(p_gift) > 2000 or p_gift !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(,[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})*$' then
    return jsonb_build_object('ok', false, 'error', 'gift');
  end if;
  select * into g from store_gifts where item_id = o.item_id and active and starts_at <= now() and ends_at > now();
  if not found then return jsonb_build_object('ok', false, 'error', 'ended'); end if;
  v_ok := gift_ids(o.item_id, g.gifts);
  select array_agg(x.id order by array_position(v_ok, x.id)) into v_ids from (select distinct u::uuid as id from unnest(string_to_array(p_gift, ',')) u) x;
  if not (v_ids <@ v_ok) then return jsonb_build_object('ok', false, 'error', 'gift'); end if;
  if g.pick > 0 and cardinality(v_ids) > g.pick then return jsonb_build_object('ok', false, 'error', 'many', 'pick', g.pick); end if;
  v_t := gift_names(v_ids);
  update public.cbt_store_orders set gift_item = v_ids[1], gift_items = v_ids, gift_title = v_t where code = o.code;
  return jsonb_build_object('ok', true, 'gift', array_to_string(v_ids, ','), 'title', v_t);
end $$;
revoke all on function public.cbt_store_gift(text, text, text) from public, authenticated;
grant execute on function public.cbt_store_gift(text, text, text) to anon;

-- ---------- Admin -> Coupons & refer -> Free gift ----------
create or replace function public.cbt_admin_store_gift(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_items uuid[]; v_gifts uuid[]; v_s timestamptz; v_e timestamptz; n int;
        re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'v142', true, 'now', floor(extract(epoch from now()) * 1000)::bigint,
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'price', i.price, 'active', i.active, 'linked', coalesce(i.series_id, '') <> '')
                           order by i.sort_order, i.created_at) from public.cbt_store_items i where coalesce(i.kind, 'series') = 'series'), '[]'::jsonb),
      'offers', coalesce((select jsonb_agg(jsonb_build_object('item', s.item_id, 'gifts', to_jsonb(s.gifts), 'label', s.label, 'active', s.active, 'pick', s.pick,
                            'starts', floor(extract(epoch from s.starts_at) * 1000)::bigint, 'ends', floor(extract(epoch from s.ends_at) * 1000)::bigint)
                            order by s.ends_at desc, s.item_id) from store_gifts s), '[]'::jsonb),
      -- how many orders chose each gift, and how many of them are approved
      'chosen', coalesce((select jsonb_agg(jsonb_build_object('item', c.item_id, 'gift', c.gift_item, 'n', c.n, 'paid', c.paid))
                            from (select o.item_id, x.id as gift_item, count(*) as n, count(*) filter (where o.status = 'paid') as paid
                                    from public.cbt_store_orders o cross join lateral unnest(o.gift_items) as x(id) group by 1, 2) c), '[]'::jsonb),
      'orders_n', (select count(*) from public.cbt_store_orders where cardinality(gift_items) > 0));

  elsif p_action = 'save' then
    if jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_typeof(p_data->'gifts') is distinct from 'array'
       or jsonb_array_length(p_data->'items') > 200 or jsonb_array_length(p_data->'gifts') > 50 then return jsonb_build_object('ok', false, 'error', 'fields'); end if;
    select coalesce(array_agg(distinct i.id), '{}') into v_items from public.cbt_store_items i
     where i.id::text in (select lower(x) from jsonb_array_elements_text(p_data->'items') x) and coalesce(i.kind, 'series') = 'series';
    select coalesce(array_agg(x::uuid order by o), '{}') into v_gifts from jsonb_array_elements_text(p_data->'gifts') with ordinality t(x, o)
     where x ~* re and exists (select 1 from public.cbt_store_items i where i.id::text = lower(x) and coalesce(i.kind, 'series') = 'series' and coalesce(i.series_id, '') <> '');
    if cardinality(v_items) = 0 then return jsonb_build_object('ok', false, 'error', 'item'); end if;
    if cardinality(v_gifts) = 0 or exists (select 1 from unnest(v_items) m where cardinality(array_remove(v_gifts, m)) = 0) then
      return jsonb_build_object('ok', false, 'error', 'gifts');
    end if;
    if coalesce(p_data->>'ends_at', '') !~ '^[0-9]{12,14}$' or coalesce(p_data->>'starts_at', '') !~ '^([0-9]{12,14})?$' then return jsonb_build_object('ok', false, 'error', 'ends_at'); end if;
    v_e := to_timestamp((p_data->>'ends_at')::bigint / 1000.0);
    v_s := coalesce(to_timestamp(nullif(p_data->>'starts_at', '')::bigint / 1000.0), now());
    if v_e <= now() or v_e <= v_s then return jsonb_build_object('ok', false, 'error', 'ends_at'); end if;
    if coalesce(p_data->>'pick', '') !~ '^[0-9]{0,2}$' then return jsonb_build_object('ok', false, 'error', 'fields'); end if;
    insert into store_gifts (item_id, gifts, label, starts_at, ends_at, active, pick, updated_at)
    select m, array_remove(v_gifts, m), left(btrim(regexp_replace(coalesce(p_data->>'label', ''), '[<>[:cntrl:]]', '', 'g')), 40), v_s, v_e, true, coalesce(nullif(p_data->>'pick', '')::int, 0), now() from unnest(v_items) m
    on conflict (item_id) do update set gifts = excluded.gifts, label = excluded.label, starts_at = excluded.starts_at, ends_at = excluded.ends_at, active = true, pick = excluded.pick, updated_at = now();
    get diagnostics n = row_count;
    return jsonb_build_object('ok', true, 'saved', n);

  elsif p_action in ('switch', 'remove') then
    if coalesce(p_data->>'item', '') !~* re then return jsonb_build_object('ok', false, 'error', 'item'); end if;
    if p_action = 'remove' then delete from store_gifts where item_id = (p_data->>'item')::uuid;
    else update store_gifts set active = coalesce((p_data->>'on')::boolean, false), updated_at = now() where item_id = (p_data->>'item')::uuid; end if;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_store_gift(text, text, jsonb) from public;
grant execute on function public.cbt_admin_store_gift(text, text, jsonb) to anon, authenticated;

-- ---------- Admin: gift not received (all of it, or a part) ----------
create or replace function public.cbt_admin_gift_missed(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; o public.cbt_store_orders; g store_gifts; v_st uuid; v_can uuid[]; v_had uuid[]; v_new uuid[]; v_all uuid[]; L jsonb;
        re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'v142', true, 'list', coalesce((
      select jsonb_agg(jsonb_build_object('code', z.code, 'name', z.name, 'mobile', z.mobile, 'item', z.item_id, 'title', z.item_title, 'amount', z.amount,
               'at', floor(extract(epoch from z.created_at) * 1000)::bigint, 'label', z.label, 'gift', z.gift_item, 'gift_title', z.gift_title, 'student', z.sid,
               'can', z.target, 'got', z.got,
               -- given = opened as this order's gift; open = the student has it, but not as a gift; chosen = selected at checkout
               'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'chosen', i.id = any (z.gift_items), 'open', h.has, 'given', h.has and i.id = any (z.gift_items))
                                            order by array_position(z.g, i.id))
                                    from public.cbt_store_items i cross join lateral (select exists (select 1 from series_access sa where sa.student_id = z.sid and sa.series_id::text = i.series_id) as has) h
                                   where i.id = any (z.g)), '[]'::jsonb)) order by z.created_at desc)
        from (select y.*, case when y.pick > 0 then least(y.pick, cardinality(y.g)) else cardinality(y.g) end as target,
                     (select count(*) from public.cbt_store_items gi join series_access sa on sa.series_id::text = gi.series_id and sa.student_id = y.sid where gi.id = any (y.gift_items)) as got
                from (select o1.*, s.label, s.pick, gift_open_to(o1.mobile, gift_ids(s.item_id, s.gifts)) as g, st.id as sid
                        from store_gifts s
                        join public.cbt_store_orders o1 on o1.item_id = s.item_id and o1.status = 'paid' and o1.created_at >= s.starts_at and o1.created_at < s.ends_at
                        left join students st on st.mobile = o1.mobile
                       order by o1.created_at desc limit 500) y) z
       where z.got < z.target or z.got < cardinality(z.gift_items)), '[]'::jsonb));

  elsif p_action = 'set' then
    L := case when jsonb_typeof(p_data->'gifts') = 'array' then p_data->'gifts' else jsonb_build_array(coalesce(p_data->>'gift', '')) end;
    if jsonb_array_length(L) not between 1 and 50 or exists (select 1 from jsonb_array_elements_text(L) x where x !~* re) then return jsonb_build_object('ok', false, 'error', 'gift'); end if;
    select * into o from public.cbt_store_orders where code = upper(btrim(coalesce(p_data->>'code', ''))) for update;
    if not found or o.status <> 'paid' then return jsonb_build_object('ok', false, 'error', 'order'); end if;
    select * into g from store_gifts where item_id = o.item_id and o.created_at >= starts_at and o.created_at < ends_at;
    if not found then return jsonb_build_object('ok', false, 'error', 'offer'); end if;
    v_can := gift_open_to(o.mobile, gift_ids(o.item_id, g.gifts));
    select array_agg(distinct x::uuid) into v_new from jsonb_array_elements_text(L) x;
    if not (v_new <@ v_can) then return jsonb_build_object('ok', false, 'error', 'gift'); end if;
    select id into v_st from students where mobile = o.mobile;
    if v_st is null then return jsonb_build_object('ok', false, 'error', 'student'); end if;
    -- what this order already gave stays with it
    select coalesce(array_agg(i.id), '{}') into v_had from public.cbt_store_items i join series_access sa on sa.series_id::text = i.series_id and sa.student_id = v_st where i.id = any (o.gift_items);
    if v_new <@ v_had then return jsonb_build_object('ok', false, 'error', 'given'); end if;
    select array_agg(x order by array_position(v_can, x)) into v_all from (select unnest(v_had) union select unnest(v_new)) u(x);
    if g.pick > 0 and cardinality(v_all) > g.pick then return jsonb_build_object('ok', false, 'error', 'many', 'pick', g.pick); end if;
    update public.cbt_store_orders set gift_item = v_all[1], gift_items = v_all, gift_title = gift_names(v_all) where code = o.code;
    return jsonb_build_object('ok', true, 'student', v_st, 'title', gift_names(v_all),
      'open', coalesce((select jsonb_agg(jsonb_build_object('series', i.series_id, 'title', i.title) order by array_position(v_all, i.id)) from public.cbt_store_items i
                         where i.id = any (v_all) and not exists (select 1 from series_access sa where sa.student_id = v_st and sa.series_id::text = i.series_id)), '[]'::jsonb));
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_gift_missed(text, text, jsonb) from public;
grant execute on function public.cbt_admin_gift_missed(text, text, jsonb) to anon, authenticated;

-- ---------- the medium of a gift (as v139), for every selected gift ----------
create or replace function cbt_private.access_lang() returns trigger language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare v text; v_at timestamptz;
begin
  begin
    select o.lang, o.created_at into v, v_at
      from public.cbt_store_orders o
      join public.cbt_store_items i on i.id = o.item_id
        or (i.id = any (o.gift_items) and exists (select 1 from series_lang sl where sl.series_id::text = i.series_id and sl.mode = 'bi'))
      join students s on s.mobile = o.mobile
     where s.id = new.student_id and i.series_id = new.series_id::text and o.lang in ('en', 'hi') and o.status <> 'rejected'
     order by o.created_at desc limit 1;
    if v is not null then
      insert into student_lang (student_id, k, lang, updated_at) values (new.student_id, new.series_id::text, v, v_at)
      on conflict (student_id, k) do update set lang = excluded.lang, updated_at = excluded.updated_at
       where student_lang.updated_at < excluded.updated_at;
      insert into student_lang (student_id, k, lang, updated_at) values (new.student_id, 'default', v, v_at)
      on conflict (student_id, k) do nothing;
    end if;
  exception when others then null;   -- never stop an unlock
  end;
  return new;
end $$;

-- ---------- My Test Series: every gift under Free (as v141) ----------
create or replace function cbt_private.gift_marks(p_student uuid, p_ser jsonb) returns jsonb language plpgsql stable security definer
set search_path = cbt_private, public, pg_temp as $$
declare v_m text; v_g text[];
begin
  select mobile into v_m from students where id = p_student;
  select array_agg(distinct i.series_id) into v_g from public.cbt_store_orders o join public.cbt_store_items i on i.id = any (o.gift_items)
   where o.mobile = v_m and o.status = 'paid' and coalesce(i.series_id, '') <> ''
     and not exists (select 1 from public.cbt_store_orders b join public.cbt_store_items bi on bi.id = b.item_id
                      where b.mobile = v_m and b.status = 'paid' and bi.series_id = i.series_id);
  if v_g is null then return p_ser; end if;
  return (select jsonb_agg(case when x->>'id' = any (v_g) and (x->>'unlocked')::boolean and not (x->>'is_free')::boolean then x || '{"gift":true}'::jsonb else x end order by n)
            from jsonb_array_elements(p_ser) with ordinality t(x, n));
exception when others then return p_ser;   -- never stop the student's list
end $$;
revoke all on function cbt_private.gift_marks(uuid, jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
select 'v142 installed: now run supabase_v35_admin_team.sql again' as status;
