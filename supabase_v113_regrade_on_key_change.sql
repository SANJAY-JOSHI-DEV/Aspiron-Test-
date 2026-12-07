-- =====================================================================
--  v113: Results follow the answer key — when the key (or the marks) of a test change, every result is counted again
--  Bug (students: "my answer is right and the answer key says so too, but it is counted wrong"):
--    A result's score, correct, wrong and skipped were counted ONCE, when the student submitted, and saved.
--    The Solutions screen always shows the CURRENT answer key. So when the key of a test was corrected after students
--    had submitted (Admin → test → Answer key / Replace questions → Save), the Solutions screen showed the new key
--    (the student's option marked as the correct one) while the saved score still used the old key: the question was
--    shown red / counted wrong, the marks and rank stayed low. Only Admin → Results → Answer sheet → Re-grade fixed it,
--    one student at a time.
--  Now:
--    * cbt_private.regrade_test(test): counts every result of that test again with today's key and marks
--      (the same rules as grading: +correct marks, −wrong marks, no key or no answer = skipped).
--    * a trigger on cbt_private.tests runs it by itself whenever the answer key, the number of questions, the correct
--      marks or the wrong marks of a test change. Text, images, solutions or times alone do not regrade anything.
--    * when this file is run, every result of every test is counted again once, so students already hit are fixed now.
--  Ranks, leaderboard, percentile and XP read the saved score, so they are right again too. Student answers, times,
--  attempts and cheat flags are never changed.
--  Run after v112. Safe to run again. v35 not needed.
--  (Fix of 7 Dec: the first copy of this file counted results very slowly and could stay on "Running" for a long time.
--   If that happened: stop it, then run this copy. It never waits more than 20 seconds for a busy table; if it says
--   "lock timeout", just run it again a minute later.)
-- =====================================================================
set lock_timeout = '20s';

-- the answer key of a question list: one entry per question, 0-3 or null (anything else counts as "no key")
create or replace function cbt_private.key_of(p_data jsonb) returns jsonb language sql immutable as $$
  select coalesce((select jsonb_agg(case when (e.v->>'answer') ~ '^[0-3]$' then to_jsonb((e.v->>'answer')::int) else 'null'::jsonb end order by e.n)
                     from jsonb_array_elements(case when jsonb_typeof(p_data) = 'array' then p_data else '[]'::jsonb end) with ordinality e(v, n)),
                  '[]'::jsonb)
$$;
revoke all on function cbt_private.key_of(jsonb) from public, anon, authenticated;

-- count every result of one test (or of every test when p_test is null) again with today's key and marks.
-- Only rows whose numbers really change are written. Returns how many results changed.
create or replace function cbt_private.regrade_test(p_test uuid) returns int
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare n int;
begin
  -- fast form: the key of each test is read ONCE (a small int array, without the question text or images), then each
  -- result only looks at the answers it holds. (The first form read the whole paper again for every result and hung.)
  with tk as materialized (
    select t.id tid, t.correct_marks cm, t.wrong_marks wm, jsonb_array_length(t.data) nq,
           array(select case when (e.v->>'answer') ~ '^[0-3]$' then (e.v->>'answer')::int end
                   from jsonb_array_elements(t.data) with ordinality e(v, n) order by e.n) keys
      from tests t
     where jsonb_typeof(t.data) = 'array' and (p_test is null or t.id = p_test)
       and exists (select 1 from results r0 where r0.test_id = t.id)),
  g as (
    select r.id, tk.cm, tk.wm, tk.nq, coalesce(x.c, 0)::int c, coalesce(x.w, 0)::int w
      from results r
      join tk on tk.tid = r.test_id
      left join lateral (
        select count(*) filter (where tk.keys[e.key::int + 1] = e.value::int) c,
               count(*) filter (where tk.keys[e.key::int + 1] <> e.value::int) w
          from jsonb_each_text(case when jsonb_typeof(r.answers) = 'object' then r.answers else '{}'::jsonb end) e
         where e.key ~ '^(0|[1-9][0-9]{0,3})$' and e.key::int < tk.nq and e.value ~ '^[0-3]$') x on true)
  update results r
     set correct = g.c, wrong = g.w, skipped = g.nq - g.c - g.w, score = g.c * g.cm - g.w * g.wm, max_score = g.nq * g.cm
    from g
   where r.id = g.id
     and (r.correct, r.wrong, r.skipped, r.score, r.max_score)
         is distinct from (g.c, g.w, g.nq - g.c - g.w, g.c * g.cm - g.w * g.wm, g.nq * g.cm);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function cbt_private.regrade_test(uuid) from public, anon, authenticated;

-- the trigger: a test saved with another key, question count or marks → its results are counted again
create or replace function cbt_private.test_regrade() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
begin
  -- v113
  if new.correct_marks is distinct from old.correct_marks or new.wrong_marks is distinct from old.wrong_marks
     or key_of(new.data) is distinct from key_of(old.data) then
    perform regrade_test(new.id);
  end if;
  return null;
end $$;
revoke all on function cbt_private.test_regrade() from public, anon, authenticated;

drop trigger if exists test_regrade on cbt_private.tests;
create trigger test_regrade after update of data, correct_marks, wrong_marks on cbt_private.tests
  for each row execute function cbt_private.test_regrade();

-- fix the results already hit: count every result of every test again once (shows how many changed)
select cbt_private.regrade_test(null) as results_fixed;
