-- =====================================================================
--  v112: a review is a snapshot — it does not change when the student's name or number changes
--
--  Owner's rule: "Raman" gives a review, later renames to "Aman": the old review still says Raman; a NEW review says
--  Aman. Nothing on an old review is updated by itself: not the name, not the date, not the phone number.
--  If the student deletes the account, all their data goes, but the review stays (v111).
--
--  • Store reviews (public.cbt_reviews): a number change (admin or student) used to rewrite the phone on their reviews.
--    Now a before-update trigger keeps name and phone as they were unless the student re-posts the review
--    (stars, text or photo change); a re-post takes the current name and number. Clearing the phone stays possible
--    (the delete of the student does it).
--  • Test reviews (cbt_private.test_reviews): the name AND the phone are saved on the review when it is written
--    (and when the student re-posts it). Test feedback shows what is saved on the review, not the student's current data.
--  • Deleting a student clears the phone on all their reviews; name, stars, text, reply and dates stay.
--
--  Run ONCE in Supabase → SQL Editor after supabase_v111_keep_reviews.sql, then run supabase_v35_admin_team.sql again.
--  Safe to run again. Costs nothing. Changes no review text, stars or date.
-- =====================================================================

-- ---------- store reviews: name and phone only change when the student re-posts ----------
create or replace function public.cbt_review_freeze() returns trigger language plpgsql as $$
begin
  if new.rating is not distinct from old.rating and new.body is not distinct from old.body and new.photo is not distinct from old.photo then
    new.name := old.name;
    if coalesce(new.mobile, '') <> '' then new.mobile := old.mobile; end if;   -- clearing it (student deleted) is allowed
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
revoke all on function public.cbt_review_freeze() from public, anon, authenticated;
drop trigger if exists review_freeze on public.cbt_reviews;
create trigger review_freeze before update on public.cbt_reviews for each row execute function public.cbt_review_freeze();

-- ---------- test reviews: the name and the phone are saved on the review ----------
alter table cbt_private.test_reviews add column if not exists mobile text not null default '';
update cbt_private.test_reviews r set mobile = st.mobile from cbt_private.students st where st.id = r.student_id and r.mobile = '';
create or replace function cbt_private.test_review_name() returns trigger language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare n text; m text;
begin
  select btrim(st.name), st.mobile into n, m from students st where st.id = new.student_id;
  if tg_op = 'INSERT' or new.rating is distinct from old.rating or new.body is distinct from old.body then
    -- written or re-posted by the student: take the current name and phone
    new.name := coalesce(nullif(n, ''), new.name, '');
    new.mobile := coalesce(m, new.mobile, '');
  else
    new.name := old.name;
    if coalesce(new.mobile, '') <> '' then new.mobile := old.mobile; end if;
  end if;
  return new;
end $$;
revoke all on function cbt_private.test_review_name() from public, anon, authenticated;
drop trigger if exists test_review_name on cbt_private.test_reviews;
create trigger test_review_name before insert or update on cbt_private.test_reviews for each row execute function cbt_private.test_review_name();

-- ---------- deleting a student: phone cleared on every review (v111 did store reviews), reviews stay ----------
create or replace function cbt_private.student_wipe() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare x text[];
begin
  foreach x slice 1 in array array[
      ['cbt_private.results','student_id'], ['cbt_private.sessions','student_id'], ['cbt_private.bookmarks','student_id'],
      ['cbt_private.reports','student_id'], ['cbt_private.mistake_done','student_id'], ['cbt_private.series_access','student_id'],
      ['cbt_private.ann_reads','student_id'], ['cbt_private.rate_hits','student_id'], ['cbt_private.student_lang','student_id'],
      ['cbt_private.student_tokens','student_id'], ['cbt_private.mobile_changes','student_id'], ['cbt_private.overall_rank','student_id'],
      ['public.cbt_device_info','student_id'], ['public.cbt_device_swaps','student_id'],
      ['public.cbt_suspensions','student_id'], ['public.cbt_cheat_flags','student_id'],
      ['public.cbt_push_subs','mobile'], ['public.cbt_test_alerts','mobile']] loop
    if to_regclass(x[1]) is not null and exists (select 1 from pg_attribute
         where attrelid = to_regclass(x[1]) and attname = x[2] and not attisdropped) then
      if x[2] = 'mobile' then
        execute format('delete from %s where %I = $1', x[1], x[2]) using old.mobile;
      else
        execute format('delete from %s where %I::text = $1', x[1], x[2]) using old.id::text;
      end if;
    end if;
  end loop;
  -- v111: the student's reviews STAY (name, stars, text, reply). Only the phone number on them is removed.
  if to_regclass('public.cbt_reviews') is not null then update public.cbt_reviews set mobile = '' where student_id = old.id; end if;
  if to_regclass('cbt_private.test_reviews') is not null then update cbt_private.test_reviews set mobile = '' where student_id = old.id; end if;
  return old;
end $$;
revoke all on function cbt_private.student_wipe() from public, anon, authenticated;

-- ---------- Test feedback shows the name and phone saved on the review ----------
create or replace function public.cbt_admin_test_reviews(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_id uuid;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  if p_action = 'get' then
    return jsonb_build_object('ok', true,
      'tests', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'series', s.title,
                  'n', x.n, 'avg', x.av, 'low', x.low, 'last', x.last) order by x.last desc)
                from (select test_id, count(*) n, round(avg(rating), 2) av, count(*) filter (where rating <= 2) low, max(updated_at) last
                        from test_reviews group by test_id) x
                join tests t on t.id = x.test_id left join series s on s.id = t.series_id), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(y) from (
                select jsonb_build_object('id', r.id, 'test_id', r.test_id, 'rating', r.rating, 'body', r.body, 'at', r.updated_at,
                         'name', coalesce(nullif(r.name, ''), st.name, ''), 'mobile', r.mobile) y
                  from test_reviews r left join students st on st.id = r.student_id
                 order by r.updated_at desc limit 500) z), '[]'::jsonb));
  end if;
  if p_action = 'delete' then
    begin v_id := (p_data->>'id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'id'); end;
    delete from test_reviews where id = v_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_test_reviews(text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_admin_test_reviews(text, text, jsonb) to anon;

notify pgrst, 'reload schema';
