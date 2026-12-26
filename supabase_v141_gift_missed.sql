-- =====================================================================
--  v141: Gift not received (Admin -> Coupons & refer -> Free gift), and gifts under Free in My Test Series
--
--  Lists the approved orders that were placed while a gift offer was running (between its start and end) and whose student
--  did not get a gift: none was chosen, or the chosen one is not open for them. The admin picks the gift there and gives it.
--
--  What it adds (nothing that exists is changed or deleted):
--  - cbt_admin_gift_missed(password, 'get')                      the list, with the gifts each student can still get
--  - cbt_admin_gift_missed(password, 'set', {code, gift})        writes the gift on the order. The series itself is opened by the
--                                                                normal cbt_admin 'grant' right after it (its permission and log apply).
--
--  - cbt_private.gift_marks()                                    in the student's own list (cbt_catalog) a series that came as a free
--                                                                gift carries "gift": true, so the app shows it under Free, not Paid.
--                                                                A series the student also bought stays under Paid. One line is added
--                                                                to cbt_catalog, the rest of it stays as it is (run this file again
--                                                                if cbt_catalog is ever installed again).
--
--  Run ONCE in Supabase -> SQL Editor after v139, then supabase_v35_admin_team.sql again. Safe to run again.
-- =====================================================================

create or replace function public.cbt_admin_gift_missed(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; o public.cbt_store_orders; g store_gifts; v_id uuid; v_st uuid; v_t text; v_s text;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'list', coalesce((
      select jsonb_agg(jsonb_build_object('code', z.code, 'name', z.name, 'mobile', z.mobile, 'item', z.item_id, 'title', z.item_title, 'amount', z.amount,
               'at', floor(extract(epoch from z.created_at) * 1000)::bigint, 'label', z.label, 'gift', z.gift_item, 'gift_title', z.gift_title, 'student', z.sid,
               'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'has', exists (select 1 from series_access sa
                                     where sa.student_id = z.sid and sa.series_id::text = i.series_id)) order by array_position(z.g, i.id))
                                    from public.cbt_store_items i where i.id = any (z.g)), '[]'::jsonb)) order by z.created_at desc)
        from (select o1.*, s.label, gift_ids(s.item_id, s.gifts) as g, st.id as sid
                from store_gifts s
                join public.cbt_store_orders o1 on o1.item_id = s.item_id and o1.status = 'paid' and o1.created_at >= s.starts_at and o1.created_at < s.ends_at
                left join students st on st.mobile = o1.mobile
               where o1.gift_item is null
                  or not exists (select 1 from public.cbt_store_items gi join series_access sa on sa.series_id::text = gi.series_id
                                  where gi.id = o1.gift_item and sa.student_id = st.id)
               order by o1.created_at desc limit 500) z), '[]'::jsonb));

  elsif p_action = 'set' then
    if coalesce(p_data->>'gift', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return jsonb_build_object('ok', false, 'error', 'gift'); end if;
    v_id := (p_data->>'gift')::uuid;
    select * into o from public.cbt_store_orders where code = upper(btrim(coalesce(p_data->>'code', ''))) for update;
    if not found or o.status <> 'paid' then return jsonb_build_object('ok', false, 'error', 'order'); end if;
    select * into g from store_gifts where item_id = o.item_id and o.created_at >= starts_at and o.created_at < ends_at;
    if not found then return jsonb_build_object('ok', false, 'error', 'offer'); end if;
    if not (v_id = any (gift_ids(o.item_id, g.gifts))) then return jsonb_build_object('ok', false, 'error', 'gift'); end if;
    select id into v_st from students where mobile = o.mobile;
    if v_st is null then return jsonb_build_object('ok', false, 'error', 'student'); end if;
    -- one order, one gift
    if o.gift_item is not null and exists (select 1 from public.cbt_store_items gi join series_access sa on sa.series_id::text = gi.series_id
        where gi.id = o.gift_item and sa.student_id = v_st) then return jsonb_build_object('ok', false, 'error', 'given'); end if;
    select title, series_id into v_t, v_s from public.cbt_store_items where id = v_id;
    if exists (select 1 from series_access where student_id = v_st and series_id::text = v_s) then return jsonb_build_object('ok', false, 'error', 'has'); end if;
    update public.cbt_store_orders set gift_item = v_id, gift_title = v_t where code = o.code;
    return jsonb_build_object('ok', true, 'student', v_st, 'series', v_s, 'title', v_t);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_gift_missed(text, text, jsonb) from public;
grant execute on function public.cbt_admin_gift_missed(text, text, jsonb) to anon, authenticated;

-- ---------- My Test Series: which unlocked series came as a gift ----------
create or replace function cbt_private.gift_marks(p_student uuid, p_ser jsonb) returns jsonb language plpgsql stable security definer
set search_path = cbt_private, public, pg_temp as $$
declare v_m text; v_g text[];
begin
  select mobile into v_m from students where id = p_student;
  select array_agg(distinct i.series_id) into v_g from public.cbt_store_orders o join public.cbt_store_items i on i.id = o.gift_item
   where o.mobile = v_m and o.status = 'paid' and coalesce(i.series_id, '') <> ''
     and not exists (select 1 from public.cbt_store_orders b join public.cbt_store_items bi on bi.id = b.item_id
                      where b.mobile = v_m and b.status = 'paid' and bi.series_id = i.series_id);
  if v_g is null then return p_ser; end if;
  return (select jsonb_agg(case when x->>'id' = any (v_g) and (x->>'unlocked')::boolean and not (x->>'is_free')::boolean then x || '{"gift":true}'::jsonb else x end order by n)
            from jsonb_array_elements(p_ser) with ordinality t(x, n));
exception when others then return p_ser;   -- never stop the student's list
end $$;
revoke all on function cbt_private.gift_marks(uuid, jsonb) from public, anon, authenticated;

do $do$
declare d text := pg_get_functiondef('public.cbt_catalog(text,text,text)'::regprocedure); k constant text := 'into ser from series sr where sr.active;';
begin
  if position('gift_marks' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, k, ''))) / length(k) <> 1 then raise exception 'v141: cbt_catalog looks different from what was expected; nothing was changed in it'; end if;
  execute replace(d, k, k || E'\n  ser := cbt_private.gift_marks(sid, ser);   -- v141');
end $do$;

notify pgrst, 'reload schema';
select 'v141 installed: now run supabase_v35_admin_team.sql again' as status;
