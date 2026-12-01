-- =====================================================================
--  v111: a student's reviews stay when the student is blocked, cancelled or deleted
--
--  Before: deleting a student (Admin → Students → Delete, or a deletion request) also deleted their series review
--  (Store reviews) and their test reviews (Test feedback). Now they stay, with the student's name, stars and text.
--  • Store reviews (public.cbt_reviews) already keep the shown name ("Rahul S.") on the row; they are no longer wiped.
--    Only the phone number on the row is cleared when the student is deleted (admins never needed it for a deleted student).
--  • Test reviews (cbt_private.test_reviews): the link to the student no longer deletes the review; the name is
--    saved on the review, so Test feedback shows it even after the student is gone. No "deleted student" label.
--  • Blocking a student never touched reviews; nothing changes there.
--  Changes no review; copies each student's name onto their existing test reviews.
--
--  Run ONCE in Supabase → SQL Editor after supabase_v67_test_reviews.sql and supabase_v47_alerts_results.sql,
--  then run supabase_v35_admin_team.sql again. Safe to run again. Costs nothing.
-- =====================================================================

-- ---------- test reviews keep the name and survive the student ----------
alter table cbt_private.test_reviews add column if not exists name text not null default '';
update cbt_private.test_reviews r set name = st.name from cbt_private.students st where st.id = r.student_id and r.name = '';
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'cbt_private.test_reviews'::regclass and contype = 'f'
           and confrelid = 'cbt_private.students'::regclass loop
    execute format('alter table cbt_private.test_reviews drop constraint %I', c);
  end loop;
end $$;
create or replace function cbt_private.test_review_name() returns trigger language plpgsql security definer set search_path = cbt_private, pg_temp as $$
begin
  select coalesce(nullif(btrim(st.name), ''), new.name, '') into new.name from students st where st.id = new.student_id;
  new.name := coalesce(new.name, '');
  return new;
end $$;
revoke all on function cbt_private.test_review_name() from public, anon, authenticated;
drop trigger if exists test_review_name on cbt_private.test_reviews;
create trigger test_review_name before insert or update of student_id on cbt_private.test_reviews for each row execute function cbt_private.test_review_name();

-- ---------- deleting a student no longer deletes their store review ----------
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
  return old;
end $$;
revoke all on function cbt_private.student_wipe() from public, anon, authenticated;

-- ---------- Test feedback lists reviews of deleted students too (name from the review) ----------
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
                         'name', coalesce(nullif(r.name, ''), st.name, ''), 'mobile', coalesce(st.mobile, '')) y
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
