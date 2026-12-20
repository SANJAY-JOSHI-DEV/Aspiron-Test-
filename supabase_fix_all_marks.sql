-- =====================================================================
--  Fix the marks of EVERY test now, with today's answer key (nothing to edit: copy everything, paste, Run)
--  For: "the answer key was corrected, the question now shows right, but the marks did not go up".
--  One row per test that has attempts, newest test first:
--     wrong_before = saved results whose marks did NOT match today's answer key (before this run)
--     fixed_now    = results counted again right now: marks, right / wrong / skipped (ranks follow the marks)
--     auto_fix     = 'on' when a key corrected later fixes every result by itself (v113 installed)
--  Needs supabase_v113_regrade_on_key_change.sql (run that first if this says regrade_test does not exist).
--  Safe to run again: a second run shows fixed_now = 0 everywhere. Student answers are never changed.
-- =====================================================================
select t.title as test,
       t.created_at::date as made_on,
       (select count(*) from cbt_private.results r where r.test_id = t.id) as attempts,
       (select count(*) from cbt_private.results r
         cross join lateral (
           select count(*) filter (where (t.data->(e.key::int)->>'answer') = e.value) c,
                  count(*) filter (where (t.data->(e.key::int)->>'answer') ~ '^[0-3]$' and (t.data->(e.key::int)->>'answer') <> e.value) w
             from jsonb_each_text(case when jsonb_typeof(r.answers) = 'object' then r.answers else '{}'::jsonb end) e
            where e.key ~ '^(0|[1-9][0-9]{0,3})$' and e.key::int < jsonb_array_length(t.data) and e.value ~ '^[0-3]$') x
         where r.test_id = t.id and r.score is distinct from x.c * t.correct_marks - x.w * t.wrong_marks) as wrong_before,
       cbt_private.regrade_test(t.id) as fixed_now,
       case when exists (select 1 from pg_trigger where tgname = 'test_regrade' and tgrelid = 'cbt_private.tests'::regclass and tgenabled <> 'D')
            then 'on' else 'OFF - run v113' end as auto_fix,
       (select coalesce(string_agg(tgname || case when tgenabled = 'D' then ' (off)' else '' end, ', '), '-')
          from pg_trigger where tgrelid = 'cbt_private.results'::regclass and not tgisinternal) as results_triggers
  from cbt_private.tests t
 where jsonb_typeof(t.data) = 'array'
   and exists (select 1 from cbt_private.results r where r.test_id = t.id)
 order by t.created_at desc;
