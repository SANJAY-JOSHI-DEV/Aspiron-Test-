-- =====================================================================
--  v117: FREE test series on the store (one place to make a series: Test studio)
--  • A free test series can now be put on the store with price 0. The store shows "Free" and a "Start free" button that
--    sends the student to the app, where free series are open to everyone. Nobody can make a Rs 0 order.
--  • cbt_store_items: the safety check (v19) said price 1 to 200000; it now says 0 to 200000 (everything else in it is the same).
--  • cbt_admin_store, save_item: price 0 is allowed (before: price had to be above 0, so a free series could not be added).
--    Refused still: no title, a price below 0 or above 200000. Everything else in that function is the same as v17.
--  • cbt_store_order / cbt_store_order_lang: an item with price 0 answers {ok:false, error:'free'} (no order is created).
--  Run ONCE in Supabase -> SQL Editor after v116. Safe to run again. Nothing is deleted; the only table change is that a store item may have price 0.
--  It changes only the real admin function behind the v35 wrapper, so v35 does NOT need to run again.
--  (If supabase_v17_store_fix.sql is ever run again, run v35 and then this file again.)
-- =====================================================================

-- ---------- table: price 0 is allowed (the v19 check said 1 to 200000; rows already there are not re-checked) ----------
alter table public.cbt_store_items drop constraint if exists cbt_store_items_safe;
alter table public.cbt_store_items add constraint cbt_store_items_safe check (
  price between 0 and 200000 and (mrp is null or mrp between 0 and 1000000)
  and (image = '' or image ~ '^(data:image/(jpeg|png|webp|gif);base64,|https://)')
  and color in ('blue', 'green', 'purple', 'orange', 'red', 'dark')) not valid;

-- ---------- admin: save_item allows price 0 (same function as v17; after v35 the real one is cbt_private.cbt_admin_store__core) ----------
do $do$
declare tgt text := case when to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)') is not null
                         then 'cbt_private.cbt_admin_store__core' else 'public.cbt_admin_store' end;
        body text := $b$
declare a jsonb; v_id uuid; t record; v_img text;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true,
      'settings', (select to_jsonb(s) - 'id' from public.cbt_store_settings s where id = 1),
      'items', coalesce((select jsonb_agg(to_jsonb(i) order by sort_order, created_at) from public.cbt_store_items i), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(to_jsonb(o) order by created_at desc) from (select * from public.cbt_store_orders order by created_at desc limit 300) o), '[]'::jsonb));

  elsif p_action = 'save_item' then
    v_id := nullif(p_data->>'id', '')::uuid;
    -- v117: price 0 = a FREE test series on the store (only below 0 or above 200000 is refused)
    if coalesce(btrim(p_data->>'title'), '') = '' or coalesce((p_data->>'price')::int, -1) < 0 or coalesce((p_data->>'price')::int, 0) > 200000 then return jsonb_build_object('ok', false, 'error', 'fields'); end if;
    if v_id is null then
      insert into public.cbt_store_items (title, subtitle, price, mrp, badge, features, color, series_id, active, sort_order, image)
      values (left(p_data->>'title', 80), left(coalesce(p_data->>'subtitle', ''), 200), (p_data->>'price')::int, nullif(p_data->>'mrp', '')::int,
              left(coalesce(p_data->>'badge', ''), 24), coalesce(p_data->'features', '[]'::jsonb), left(coalesce(p_data->>'color', 'blue'), 12),
              left(coalesce(p_data->>'series_id', ''), 60), coalesce((p_data->>'active')::boolean, true), coalesce((p_data->>'sort_order')::int, 0),
              case when length(coalesce(p_data->>'image', '')) <= 1500000 then coalesce(p_data->>'image', '') else '' end)
      returning id into v_id;
    else
      update public.cbt_store_items set title = left(p_data->>'title', 80), subtitle = left(coalesce(p_data->>'subtitle', ''), 200), price = (p_data->>'price')::int,
        mrp = nullif(p_data->>'mrp', '')::int, badge = left(coalesce(p_data->>'badge', ''), 24), features = coalesce(p_data->'features', '[]'::jsonb),
        color = left(coalesce(p_data->>'color', 'blue'), 12), series_id = left(coalesce(p_data->>'series_id', ''), 60),
        active = coalesce((p_data->>'active')::boolean, true), sort_order = coalesce((p_data->>'sort_order')::int, 0),
        image = case when length(coalesce(p_data->>'image', '')) <= 1500000 then coalesce(p_data->>'image', '') else image end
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
    update public.cbt_store_orders set status = p_data->>'status' where code = p_data->>'code' and p_data->>'status' in ('pending', 'paid', 'rejected');
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $b$;
begin
  execute format('create or replace function %s(p_pw text, p_action text, p_data jsonb default %L::jsonb) returns jsonb '
                 'language plpgsql security definer set search_path = public, pg_temp as %L', tgt, '{}', body);
  if tgt = 'public.cbt_admin_store' then
    revoke all on function public.cbt_admin_store(text, text, jsonb) from public, authenticated;
    grant execute on function public.cbt_admin_store(text, text, jsonb) to anon;
  end if;
end $do$;

-- ---------- order: nobody can order a free item (price 0) ----------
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
  if length(v_n) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if v_m !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  select * into it from public.cbt_store_items where id = p_item and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'item'); end if;
  -- v117: a free series (price 0) is opened in the app, never ordered
  if it.price <= 0 then return jsonb_build_object('ok', false, 'error', 'free'); end if;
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
revoke all on function public.cbt_store_order(uuid, text, text) from public, authenticated;
grant execute on function public.cbt_store_order(uuid, text, text) to anon;

-- "Buy" with the medium (as v41): a free item answers 'free' before anything is made
create or replace function public.cbt_store_order_lang(p_item uuid, p_name text, p_mobile text, p_lang text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  if exists (select 1 from public.cbt_store_items where id = p_item and price <= 0) then
    return jsonb_build_object('ok', false, 'error', 'free');
  end if;
  r := public.cbt_store_order(p_item, p_name, p_mobile);
  if coalesce((r->>'ok')::boolean, false) and p_lang in ('en', 'hi') then
    update public.cbt_store_orders set lang = p_lang where code = r->>'code';
    r := r || jsonb_build_object('lang', p_lang);
  end if;
  return r;
end $$;
revoke all on function public.cbt_store_order_lang(uuid, text, text, text) from public, authenticated;
grant execute on function public.cbt_store_order_lang(uuid, text, text, text) to anon;

notify pgrst, 'reload schema';
