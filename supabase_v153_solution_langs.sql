-- =====================================================================
--  v153: the Hindi AND English written solution of one question of the student's own result
--        (teach.js "Explain like a teacher": the language buttons)
--
--  cbt_review sends a result in one language only (the medium of the attempt, v41). The Hindi text of a test is already
--  kept in cbt_private.test_hi. This function hands the signed-in student both solutions of ONE question, under the same
--  checks as cbt_review: own result only, never before the results are shown, rate limited. Nothing is stored or changed.
--
--  Run in Supabase → SQL Editor after v152. Safe to run again.
-- =====================================================================
begin;

create or replace function public.cbt_solution_langs(p_mobile text, p_code text, p_device text, p_result uuid, p_i int)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; r cbt_private.results%rowtype; en text; hi text;
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if not rate_ok(sid, 'sollang', 600) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  select * into r from results where id = p_result and student_id = sid;
  if not found or r.test_id is null or p_i is null or p_i < 0 then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if res_hidden(r.test_id) then return jsonb_build_object('ok', false, 'error', 'hidden'); end if;
  select t.data->p_i->>'explanation' into en from tests t where t.id = r.test_id;
  if hi_ok(r.test_id) then   -- the same rule as the exam: all the Hindi is there and newer than the English
    select h.data->p_i->>'explanation' into hi from test_hi h where h.test_id = r.test_id;
  end if;
  return jsonb_build_object('ok', true, 'en', coalesce(en, ''), 'hi', coalesce(hi, ''));
end $$;

revoke all on function public.cbt_solution_langs(text, text, text, uuid, int) from public, anon, authenticated;
grant execute on function public.cbt_solution_langs(text, text, text, uuid, int) to anon;

commit;
