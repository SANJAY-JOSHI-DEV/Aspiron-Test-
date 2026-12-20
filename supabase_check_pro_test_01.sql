-- =====================================================================
--  Check: PRO TEST 01 (6 Dec) — why a student sees fewer wrong answers in Solutions than in the marks
--  Read only: changes nothing. Copy everything, paste in Supabase → SQL Editor, Run.
--  One row per attempt (highest marks first):
--     saved_*        = what is saved and shown on the top of the result (marks, right, wrong)
--     test_key_*     = counted again with the answer key of the test (tests.data, what grading uses)
--     review_key_*   = counted again with the answer key the Solutions screen gets (cbt_private.review_json)
--     keys_differ_at = question numbers where those two keys are NOT the same (empty = the same everywhere)
--  If review_key_wrong < saved_wrong while test_key_wrong = saved_wrong, the corrected answer reached only the
--  Solutions copy of the key, not the key the marks are counted with. Send this screenshot to Claude.
-- =====================================================================
with t as (
  select x.id, x.title, x.data, x.correct_marks cm, x.wrong_marks wm, cbt_private.review_json(x.id) rv
    from cbt_private.tests x
   where x.title ilike 'PRO TEST 01' and x.created_at::date = '2026-12-06'
   order by x.created_at desc limit 1),
k as (select t.id, e.n - 1 as i,
             case when (e.v->>'answer') ~ '^[0-3]$' then (e.v->>'answer')::int end tk,
             case when (t.rv->(e.n::int - 1)->>'answer') ~ '^[0-3]$' then (t.rv->(e.n::int - 1)->>'answer')::int end rk
        from t, jsonb_array_elements(t.data) with ordinality e(v, n)),
d as (select string_agg((i + 1)::text || ' (' || coalesce(chr(65 + tk), '-') || '→' || coalesce(chr(65 + rk), '-') || ')', ', ' order by i) s
        from k where tk is distinct from rk),
a as (select r.id, k.tk, k.rk, (r.answers->>(k.i::text))::int ans
        from cbt_private.results r join t on r.test_id = t.id join k on true
       where (r.answers->>(k.i::text)) ~ '^[0-3]$')
select s.name as student, right(s.mobile, 4) as mobile_end, r.lang, r.created_at::date as on_date,
       r.score as saved_marks, r.correct as saved_right, r.wrong as saved_wrong,
       (select count(*) filter (where ans = tk) * t.cm - count(*) filter (where tk is not null and ans <> tk) * t.wm from a where a.id = r.id) as test_key_marks,
       (select count(*) filter (where tk is not null and ans <> tk) from a where a.id = r.id) as test_key_wrong,
       (select count(*) filter (where ans = rk) * t.cm - count(*) filter (where rk is not null and ans <> rk) * t.wm from a where a.id = r.id) as review_key_marks,
       (select count(*) filter (where rk is not null and ans <> rk) from a where a.id = r.id) as review_key_wrong,
       coalesce((select s from d), '') as keys_differ_at
  from cbt_private.results r join t on r.test_id = t.id
  left join cbt_private.students s on s.id = r.student_id
 order by r.score desc, r.created_at;
