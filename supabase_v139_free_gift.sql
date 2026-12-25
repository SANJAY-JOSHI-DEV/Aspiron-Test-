-- =====================================================================
--  v139: Free gift with a test series ("buy one, choose one more free", e.g. a Christmas gift for 2 days)
--
--  The owner sets it in Admin -> Coupons & refer -> Free gift: which series bring a gift, the list of series a student may
--  choose from, a name for the offer, and when it starts and ends. The student taps Buy now, picks ONE series from the
--  list and then pays. When the admin approves the order, both series are unlocked.
--
--  What it adds (nothing that exists is changed or deleted):
--  - cbt_private.store_gifts          one offer per store item (its gift list, name, start, end, on / off)
--  - cbt_store_orders.gift_item, gift_title   the gift the student chose (empty = none)
--  - cbt_store_gifts()                the offers that are live, ids only (about 100 bytes per offer; the store keeps it 10 minutes)
--  - cbt_store_gift(code, mobile, gift)   saves or removes the gift of the student's own, unpaid order. The server checks the
--                                     offer, its time and the list again, so a gift can never be made up on the phone.
--  - cbt_admin_store_gift(password, action, data)   get · save · switch · remove
--  - cbt_private.access_lang()        as in v41, and now also for the gift (its medium = the medium of the order)
--
--  Run ONCE in Supabase -> SQL Editor after v138, then supabase_v35_admin_team.sql again. Safe to run again.
-- =====================================================================

create table if not exists cbt_private.store_gifts (
  item_id    uuid primary key references public.cbt_store_items(id) on delete cascade,
  gifts      uuid[] not null default '{}',
  label      text not null default '',
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz not null,
  active     boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table cbt_private.store_gifts enable row level security;
revoke all on cbt_private.store_gifts from public, anon, authenticated;

alter table public.cbt_store_orders add column if not exists gift_item uuid;
alter table public.cbt_store_orders add column if not exists gift_title text not null default '';

-- the gifts of one offer that can be given now: a test series that is on the store and linked to a series, never the bought one
create or replace function cbt_private.gift_ids(p_item uuid, p_gifts uuid[]) returns uuid[] language sql stable
set search_path = cbt_private, public, pg_temp as $$
  select coalesce(array_agg(i.id order by array_position(p_gifts, i.id)), '{}') from public.cbt_store_items i
   where i.id = any (p_gifts) and i.id <> p_item and i.active and coalesce(i.kind, 'series') = 'series' and coalesce(i.series_id, '') <> ''
$$;
revoke all on function cbt_private.gift_ids(uuid, uuid[]) from public, anon, authenticated;

-- ---------- store page: live offers (also those starting in the next hour, as the page keeps the answer 10 minutes) ----------
create or replace function public.cbt_store_gifts() returns jsonb language sql stable security definer
set search_path = cbt_private, public, pg_temp as $$
  select jsonb_build_object('ok', true, 'items', coalesce(jsonb_agg(jsonb_build_object('item', z.item_id, 'label', z.label, 'gifts', to_jsonb(z.g),
           'starts', floor(extract(epoch from z.starts_at) * 1000)::bigint, 'ends', floor(extract(epoch from z.ends_at) * 1000)::bigint)), '[]'::jsonb))
    from (select s.*, gift_ids(s.item_id, s.gifts) as g from store_gifts s join public.cbt_store_items i on i.id = s.item_id and i.active
           where s.active and s.ends_at > now() and s.starts_at < now() + interval '1 hour') z
   where cardinality(z.g) > 0
$$;
revoke all on function public.cbt_store_gifts() from public, authenticated;
grant execute on function public.cbt_store_gifts() to anon;

-- ---------- the student's choice, on their own order, until the payment details are sent ----------
create or replace function public.cbt_store_gift(p_code text, p_mobile text, p_gift text default '')
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare o public.cbt_store_orders; g store_gifts; v_id uuid; v_t text; v_m text := cbt_private.m10(p_mobile);
begin
  if public.cbt_store_too_many() then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  select * into o from public.cbt_store_orders where code = upper(btrim(coalesce(p_code, ''))) and mobile = v_m for update;
  if not found then perform public.cbt_store_wrong(); return jsonb_build_object('ok', false, 'error', 'order'); end if;
  if o.status <> 'pending' or coalesce(o.payer, '') <> '' then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  if coalesce(p_gift, '') = '' then
    update public.cbt_store_orders set gift_item = null, gift_title = '' where code = o.code;
    return jsonb_build_object('ok', true, 'gift', '', 'title', '');
  end if;
  if p_gift !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return jsonb_build_object('ok', false, 'error', 'gift'); end if;
  v_id := p_gift::uuid;
  select * into g from store_gifts where item_id = o.item_id and active and starts_at <= now() and ends_at > now();
  if not found then return jsonb_build_object('ok', false, 'error', 'ended'); end if;
  if not (v_id = any (gift_ids(o.item_id, g.gifts))) then return jsonb_build_object('ok', false, 'error', 'gift'); end if;
  select title into v_t from public.cbt_store_items where id = v_id;
  update public.cbt_store_orders set gift_item = v_id, gift_title = v_t where code = o.code;
  return jsonb_build_object('ok', true, 'gift', v_id, 'title', v_t);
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
    return jsonb_build_object('ok', true, 'now', floor(extract(epoch from now()) * 1000)::bigint,
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'price', i.price, 'active', i.active, 'linked', coalesce(i.series_id, '') <> '')
                           order by i.sort_order, i.created_at) from public.cbt_store_items i where coalesce(i.kind, 'series') = 'series'), '[]'::jsonb),
      'offers', coalesce((select jsonb_agg(jsonb_build_object('item', s.item_id, 'gifts', to_jsonb(s.gifts), 'label', s.label, 'active', s.active,
                            'starts', floor(extract(epoch from s.starts_at) * 1000)::bigint, 'ends', floor(extract(epoch from s.ends_at) * 1000)::bigint)
                            order by s.ends_at desc, s.item_id) from store_gifts s), '[]'::jsonb),
      -- how many orders chose each gift, and how many of them are approved
      'chosen', coalesce((select jsonb_agg(jsonb_build_object('item', c.item_id, 'gift', c.gift_item, 'n', c.n, 'paid', c.paid))
                            from (select item_id, gift_item, count(*) as n, count(*) filter (where status = 'paid') as paid
                                    from public.cbt_store_orders where gift_item is not null group by 1, 2) c), '[]'::jsonb));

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
    insert into store_gifts (item_id, gifts, label, starts_at, ends_at, active, updated_at)
    select m, array_remove(v_gifts, m), left(btrim(regexp_replace(coalesce(p_data->>'label', ''), '[<>[:cntrl:]]', '', 'g')), 40), v_s, v_e, true, now() from unnest(v_items) m
    on conflict (item_id) do update set gifts = excluded.gifts, label = excluded.label, starts_at = excluded.starts_at, ends_at = excluded.ends_at, active = true, updated_at = now();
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

-- ---------- the medium: a gift in English + Hindi opens in the medium chosen with the order (as v41 does for the bought series) ----------
create or replace function cbt_private.access_lang() returns trigger language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare v text; v_at timestamptz;
begin
  begin
    select o.lang, o.created_at into v, v_at
      from public.cbt_store_orders o
      join public.cbt_store_items i on i.id = o.item_id
        or (i.id = o.gift_item and exists (select 1 from series_lang sl where sl.series_id::text = i.series_id and sl.mode = 'bi'))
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

notify pgrst, 'reload schema';
select 'v139 installed: now run supabase_v35_admin_team.sql again' as status;
