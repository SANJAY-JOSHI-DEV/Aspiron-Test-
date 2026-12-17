-- =====================================================================
--  v132: Free enrolment for a test series (and giving a series to many students at once)
--
--  The problem this fixes: the store refused a price of 0, so a free series had to be set to "Free for everyone"
--  (series.is_free). That opens it for EVERY student, any exam and class (NEET students got a JEE series).
--  Now a store item may cost 0. The student taps "Enrol free" and gets access to that one series only, if the item is
--  meant for the student's exam. The series itself stays "Students need access".
--
--  What it adds / changes:
--  • The store item table's own price check (cbt_store_items_safe, v19) now allows 0 to 200000 (it was 1 to 200000).
--  • cbt_admin_store 'save_item': a price of 0 is accepted (a price below 0 or above 200000 is still refused).
--    Everything else is the same as v17.
--  • cbt_store_enrol_free(item, mobile, code or token, device): the signed-in student enrols in a free store item.
--    Refused for: not signed in (signin), an item that is not active / not free / not on sale / has no series / whose series
--    is "Free for everybody" (item), an item for another exam (not_for_you), too many wrong tries (busy).
--    It adds the access (series_access) and ONE paid order of Rs 0 ("Free enrolment") so it shows in Admin -> Orders and in
--    the student's My purchases. A second tap changes nothing ({ok:true, already:true}).
--  • cbt_admin_access_bulk(password, action, data): Test studio -> series -> Students.
--      list   {series_id}                 every student with exam, class, joined, has access, attempted a test of the series
--      give   {series_id, student_ids[]}  access for up to 2000 students at once
--      remove {series_id, student_ids[]}  takes the access back
--    Same permission as the one-student "grant": Students view (list) / Students manage (give, remove).
--
--  Run ONCE in Supabase -> SQL Editor (after v131). Safe to run again. Nothing that exists is deleted.
--  Then run supabase_v35_admin_team.sql again (it adds the new admin function cbt_admin_access_bulk to the permission list and
--  puts the permission wrapper back on cbt_admin_store).
-- =====================================================================

-- ---------- the table's own price check (v19) allowed 1..200000: now 0..200000 (a free enrolment costs 0) ----------
alter table public.cbt_store_items drop constraint if exists cbt_store_items_safe;
alter table public.cbt_store_items add constraint cbt_store_items_safe check (
  price between 0 and 200000 and (mrp is null or mrp between 0 and 1000000)
  and (image = '' or image ~ '^(data:image/(jpeg|png|webp|gif);base64,|https://)')
  and color in ('blue', 'green', 'purple', 'orange', 'red', 'dark')) not valid;

-- ---------- Admin store: the price may be 0 (a free enrolment) ----------
create or replace function public.cbt_admin_store(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a jsonb; v_id uuid; t record; v_img text; v_price int;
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
    -- v132: 0 is allowed (free enrolment); only whole numbers from 0 to 200000
    v_price := case when coalesce(p_data->>'price', '') ~ '^[0-9]{1,6}$' then (p_data->>'price')::int end;
    if coalesce(btrim(p_data->>'title'), '') = '' or v_price is null or v_price > 200000 then return jsonb_build_object('ok', false, 'error', 'fields'); end if;
    if v_id is null then
      insert into public.cbt_store_items (title, subtitle, price, mrp, badge, features, color, series_id, active, sort_order, image)
      values (left(p_data->>'title', 80), left(coalesce(p_data->>'subtitle', ''), 200), v_price, nullif(p_data->>'mrp', '')::int,
              left(coalesce(p_data->>'badge', ''), 24), coalesce(p_data->'features', '[]'::jsonb), left(coalesce(p_data->>'color', 'blue'), 12),
              left(coalesce(p_data->>'series_id', ''), 60), coalesce((p_data->>'active')::boolean, true), coalesce((p_data->>'sort_order')::int, 0),
              case when length(coalesce(p_data->>'image', '')) <= 1500000 then coalesce(p_data->>'image', '') else '' end)
      returning id into v_id;
    else
      update public.cbt_store_items set title = left(p_data->>'title', 80), subtitle = left(coalesce(p_data->>'subtitle', ''), 200), price = v_price,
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
end; $$;
grant execute on function public.cbt_admin_store(text, text, jsonb) to anon, authenticated;

-- ---------- Student: enrol in a free store item (one tap) ----------
-- Needs the student's own sign-in (code or session token, like My purchases). Nothing is sold, no payment is made.
create or replace function public.cbt_store_enrol_free(p_item uuid, p_mobile text, p_auth text, p_device text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; sid uuid; it public.cbt_store_items; v_ser uuid; v_m text; v_nm text; v_exam text; v_tags jsonb;
        v_code text; i int := 0;
begin
  a := auth(p_mobile, p_auth, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return jsonb_build_object('ok', false, 'error', 'signin'); end if;
  if public.cbt_store_too_many() then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  sid := (a->>'id')::uuid;
  select s.mobile, s.name, upper(btrim(coalesce(s.keep->'pf'->>'exam', ''))) into v_m, v_nm, v_exam from students s where s.id = sid;

  -- the item: on sale, free, a test series (not a book), its series active and NOT already free for everybody
  select * into it from public.cbt_store_items where id = p_item and active;
  if not found or it.price <> 0 or not it.buy_on or coalesce(it.kind, 'series') <> 'series' or coalesce(it.series_id, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform public.cbt_store_wrong(); return jsonb_build_object('ok', false, 'error', 'item');
  end if;
  select sr.id into v_ser from series sr where sr.id = it.series_id::uuid and sr.active and not coalesce(sr.is_free, false);
  if v_ser is null then perform public.cbt_store_wrong(); return jsonb_build_object('ok', false, 'error', 'item'); end if;

  -- the audience: the item's course (neet / jee / cbse / cuet) and its exam tags (Admin -> Store -> Show for); empty = everyone
  select t.exams into v_tags from store_item_tags t where t.item_id = it.id;
  if (coalesce(it.course, '') <> '' and upper(it.course) is distinct from v_exam)
     or (jsonb_typeof(v_tags) = 'array' and jsonb_array_length(v_tags) > 0
         and not exists (select 1 from jsonb_array_elements_text(v_tags) e where upper(btrim(e)) = v_exam)) then
    perform public.cbt_store_wrong();
    return jsonb_build_object('ok', false, 'error', 'not_for_you', 'course', upper(coalesce(nullif(it.course, ''), v_tags->>0, '')));
  end if;

  -- already enrolled (or given the series by the admin): nothing changes, no second order
  insert into series_access (student_id, series_id) values (sid, v_ser) on conflict do nothing;
  if not found then return jsonb_build_object('ok', true, 'already', true, 'series', v_ser); end if;

  loop
    v_code := 'ASP-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));
    exit when not exists (select 1 from public.cbt_store_orders where code = v_code) or i > 5; i := i + 1;
  end loop;
  insert into public.cbt_store_orders (code, item_id, item_title, amount, list_price, name, mobile, status, payer, paid_at, ip)
  values (v_code, it.id, it.title, 0, 0, left(coalesce(v_nm, ''), 60), right(v_m, 10), 'paid', 'Free enrolment', now(), public.cbt_store_ip());
  return jsonb_build_object('ok', true, 'already', false, 'series', v_ser, 'code', v_code);
end $$;
revoke all on function public.cbt_store_enrol_free(uuid, text, text, text) from public, authenticated;
grant execute on function public.cbt_store_enrol_free(uuid, text, text, text) to anon;

-- ---------- Admin: give / remove a series for many students, and the list to choose from ----------
create or replace function public.cbt_admin_access_bulk(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_ser uuid; v_ids uuid[]; n int; v_title text; v_free boolean;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  if p_action not in ('list', 'give', 'remove') then return jsonb_build_object('ok', false, 'error', 'action'); end if;

  begin v_ser := nullif(p_data->>'series_id', '')::uuid; exception when others then v_ser := null; end;
  select sr.title, coalesce(sr.is_free, false) into v_title, v_free from series sr where sr.id = v_ser;
  if v_ser is null or not found then return jsonb_build_object('ok', false, 'error', 'series'); end if;

  if p_action = 'list' then
    return jsonb_build_object('ok', true, 'series', jsonb_build_object('id', v_ser, 'title', v_title, 'is_free', v_free),
      'total', (select count(*) from students),
      'students', coalesce((
        select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'mobile', z.mobile, 'exam', z.exam, 'cls', z.cls,
                 'joined', z.joined, 'status', z.status, 'has', z.has, 'tried', z.tried) order by z.created_at desc)
          from (select s.id, s.name, s.mobile, coalesce(s.keep->'pf'->>'exam', '') as exam, coalesce(s.keep->'pf'->>'cls', '') as cls,
                       (extract(epoch from s.created_at) * 1000)::bigint as joined, s.created_at, s.status,
                       exists (select 1 from series_access ac where ac.student_id = s.id and ac.series_id = v_ser) as has,
                       exists (select 1 from results r join tests t on t.id = r.test_id where r.student_id = s.id and t.series_id = v_ser)
                       or exists (select 1 from sessions x join tests t on t.id = x.test_id where x.student_id = s.id and t.series_id = v_ser) as tried
                  from students s order by s.created_at desc limit 5000) z), '[]'::jsonb));
  end if;

  -- give / remove: a list of student ids (at most 2000 a time)
  if jsonb_typeof(p_data->'student_ids') is distinct from 'array' or jsonb_array_length(p_data->'student_ids') > 2000 then
    return jsonb_build_object('ok', false, 'error', 'ids');
  end if;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_ids from jsonb_array_elements_text(p_data->'student_ids') x
   where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  perform set_config('cbt.detail', left(p_action || ' ' || coalesce(v_title, '') || ' x' || coalesce(array_length(v_ids, 1), 0), 120), true);
  if p_action = 'give' then
    insert into series_access (student_id, series_id) select s.id, v_ser from students s where s.id = any (v_ids) on conflict do nothing;
  else
    delete from series_access where series_id = v_ser and student_id = any (v_ids);
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'changed', n, 'asked', coalesce(array_length(v_ids, 1), 0));
end $$;
revoke all on function public.cbt_admin_access_bulk(text, text, jsonb) from public;
grant execute on function public.cbt_admin_access_bulk(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
select 'v132 installed: free enrolment + bulk access — now run supabase_v35_admin_team.sql again' as status;
