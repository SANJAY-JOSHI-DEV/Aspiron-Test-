-- =====================================================================
--  Fix the marks of ONE test now (after its answer key was corrected)
--  1. Put a part of the test's name between the quotes on the line with t_name (e.g. '6 Dec' or 'Major Test 3').
--  2. Run. Every test whose name matches is listed (also copies of the same test), with:
--       results      = how many attempts it has
--       wrong_before = how many saved results did NOT match today's answer key before this run
--       fixed_now    = how many results were counted again with today's key right now (their marks, right/wrong and rank)
--       key_trigger  = 'on' when v113 is installed (a key corrected later fixes the marks by itself)
--       results_triggers = other triggers on the results table (for Claude, if fixed_now stays 0)
--  Needs supabase_v113_regrade_on_key_change.sql. Safe to run again (a second run shows fixed_now = 0).
-- =====================================================================
with prm as (select 'PUT TEST NAME HERE'::text as t_name)
select t.title, t.created_at::date as made_on, t.question_count as questions, t.correct_marks as plus, t.wrong_marks as minus,
       (select count(*) from cbt_private.results r where r.test_id = t.id) as results,
       (select count(*) from cbt_private.results r
         cross join lateral (
           select count(*) filter (where (t.data->(e.key::int)->>'answer') = e.value) c,
                  count(*) filter (where (t.data->(e.key::int)->>'answer') ~ '^[0-3]$' and (t.data->(e.key::int)->>'answer') <> e.value) w
             from jsonb_each_text(case when jsonb_typeof(r.answers) = 'object' then r.answers else '{}'::jsonb end) e
            where e.key ~ '^(0|[1-9][0-9]{0,3})$' and e.key::int < jsonb_array_length(t.data) and e.value ~ '^[0-3]$') x
         where r.test_id = t.id and (r.score <> x.c * t.correct_marks - x.w * t.wrong_marks)) as wrong_before,
       cbt_private.regrade_test(t.id) as fixed_now,
       case when exists (select 1 from pg_trigger where tgname = 'test_regrade' and tgrelid = 'cbt_private.tests'::regclass and tgenabled <> 'D')
            then 'on' else 'OFF' end as key_trigger,
       (select coalesce(string_agg(tgname || case when tgenabled = 'D' then ' (off)' else '' end, ', '), '-')
          from pg_trigger where tgrelid = 'cbt_private.results'::regclass and not tgisinternal) as results_triggers,
       t.id
  from cbt_private.tests t, prm
 where t.title ilike '%' || prm.t_name || '%'
 order by t.created_at desc;
