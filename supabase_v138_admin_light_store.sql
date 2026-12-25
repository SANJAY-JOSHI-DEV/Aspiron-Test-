-- =====================================================================
--  v138: less bandwidth (egress), part 3 - the admin panel stops downloading every store photo again and again
--  cbt_admin_store('get') sent every store item WITH its photo (base64 text, up to about 260 KB each) and the last 300 orders.
--  The admin panel asks for it when Home, Orders, Students or Store open, after every change, and every 2 minutes for the
--  bell (Payments to verify): several MB each time, all day while the panel is open.
--  Now:
--    'get'    the same answer, but a photo is image = '__keep' plus a version code img_v (a photo that is a https:// link stays)
--    'image'  {id} -> one photo; the admin panel fetches it once per version and keeps it in the phone (Cache Storage)
--    'save_item' with image = '__keep' keeps the photo that is already saved (nothing is removed by mistake)
--  Built from the v132 function (only these three places changed). The student app and store.html are not affected.
--  Run ONCE in Supabase -> SQL Editor after v137, then supabase_v35_admin_team.sql again. Safe to run again. No table changes.
--  Until this file is run, the new admin panel still works with the old answer (full photos).
-- =====================================================================
create or replace function public.cbt_admin_store(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a jsonb; v_id uuid; t record; v_img text; v_price int;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'image' then   -- v138: one store photo (the admin keeps it in the phone per version)
    select image into v_img from public.cbt_store_items where id = nullif(p_data->>'id', '')::uuid;
    return jsonb_build_object('ok', true, 'image', coalesce(v_img, ''));
  end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true,
      'settings', (select to_jsonb(s) - 'id' from public.cbt_store_settings s where id = 1),
      -- v138: the photo is a version code (img_v) instead of the picture; the admin asks for one photo with 'image' and keeps it
      'items', coalesce((select jsonb_agg((to_jsonb(i) - 'image') || jsonb_build_object(
                 'image', case when coalesce(i.image, '') like 'data:image/%' then '__keep' else coalesce(i.image, '') end,
                 'img_v', case when coalesce(i.image, '') like 'data:image/%' then left(md5(i.image), 12) end)
               order by sort_order, created_at) from public.cbt_store_items i), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(to_jsonb(o) order by created_at desc) from (select * from public.cbt_store_orders order by created_at desc limit 300) o), '[]'::jsonb));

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
    update public.cbt_store_orders set status = p_data->>'status' where code = p_data->>'code' and p_data->>'status' in ('pending', 'paid', 'rejected');
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end; $$;
grant execute on function public.cbt_admin_store(text, text, jsonb) to anon, authenticated;

select 'v138 installed: now run supabase_v35_admin_team.sql again' as status;
