-- =====================================================================
--  Check: is the answer key of a test right?  (read only: changes nothing)
--  For a student complaint "my answer is right but it is counted wrong".
--  It looks at the test with the most attempts in the last 10 days (or put a part of the title in t_name below)
--  and lists the questions that look wrong:
--    * most students chose the SAME other option (top_pick ≠ key): the key in the app is probably wrong
--    * Hindi-medium students do much worse than English on a question: the Hindi paper probably has its options
--      (or questions) in another order than the English one, so a Hindi student's right option is counted wrong
--  Run it in Supabase → SQL Editor. "suspect" rows first. Then fix the key in Admin (test → Answer key → Save):
--  since v113 every result of the test is counted again by itself.
-- =====================================================================
with prm as (select ''::text as t_name),   -- e.g. 'Major Test 3' ; empty = the busiest test of the last 10 days
pick as (
  select t.id, t.title, t.data from cbt_private.tests t, prm
   where (prm.t_name = '' and t.id = (select r.test_id from cbt_private.results r where r.created_at > now() - interval '10 days'
                                        group by r.test_id order by count(*) desc limit 1))
      or (prm.t_name <> '' and t.title ilike '%' || prm.t_name || '%')
   order by t.created_at desc limit 1),
q as (select p.id, p.title, e.n - 1 as i,
             case when (e.v->>'answer') ~ '^[0-3]$' then (e.v->>'answer')::int end as key
        from pick p, jsonb_array_elements(p.data) with ordinality e(v, n)),
a as (select q.i, q.key, coalesce(r.lang, 'en') as lang, (r.answers->>(q.i::text))::int as ans
        from q join cbt_private.results r on r.test_id = q.id
       where (r.answers->>(q.i::text)) ~ '^[0-3]$'),
s as (select i, key, count(*) n,
             count(*) filter (where ans = key) ok,
             count(*) filter (where lang = 'en') n_en, count(*) filter (where lang = 'en' and ans = key) ok_en,
             count(*) filter (where lang = 'hi') n_hi, count(*) filter (where lang = 'hi' and ans = key) ok_hi,
             mode() within group (order by ans) top,
             count(*) filter (where ans = (select mode() within group (order by a2.ans) from a a2 where a2.i = a.i)) n_top
        from a group by i, key)
select (select title from pick) as test,
       s.i + 1 as q_no,
       case when s.key is null then '-' else chr(65 + s.key) end as key,
       chr(65 + s.top) as top_pick,
       s.n as answered,
       round(100.0 * s.ok / nullif(s.n, 0)) as pct_right,
       round(100.0 * s.n_top / nullif(s.n, 0)) as pct_top_pick,
       round(100.0 * s.ok_en / nullif(s.n_en, 0)) as pct_right_english,
       round(100.0 * s.ok_hi / nullif(s.n_hi, 0)) as pct_right_hindi,
       case when s.key is null then 'NO KEY'
            when s.top <> s.key and s.n_top >= 2 * greatest(s.ok, 1) then 'SUSPECT: key?'
            when s.n_hi >= 5 and s.n_en >= 5 and 100.0 * s.ok_hi / s.n_hi + 30 < 100.0 * s.ok_en / s.n_en then 'SUSPECT: Hindi order?'
            else '' end as check_this
  from s
 order by (case when s.key is null then 0 when s.top <> s.key and s.n_top >= 2 * greatest(s.ok, 1) then 0
                when s.n_hi >= 5 and s.n_en >= 5 and 100.0 * s.ok_hi / s.n_hi + 30 < 100.0 * s.ok_en / s.n_en then 0 else 1 end), s.i;
