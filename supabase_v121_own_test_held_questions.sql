-- =====================================================================
--  v121: own tests (question bank) never serve or mark a held question (security audit, gen_start / gen_mark)
--  v75 holds back bank questions taken from a live test until that test's result is out (practice, checking,
--  choosing questions, the answer key). An own test made BEFORE the hold (for example when the owner moved a test's
--  result time back into the future) still served those questions when it was opened, and marking showed how many
--  were right, so a retake (copy) could be used again and again to find the hidden answers.
--  Now opening an own test leaves held questions out, marking does not count them, and a retake leaves them out.
--  Nothing changes for questions that are not held. The function bodies are the current ones (v55 gen_mark and
--  cbt_gen_start, v115 cbt_gen_create) with only the marked lines changed. Running those files again AFTER this one
--  puts the old versions back: then run this file again.
--  Run in Supabase -> SQL Editor after v120. Safe to run again. v35 does not need to run again.
-- =====================================================================

-- mark a started test (on submit, or when its time is long over)
create or replace function cbt_private.gen_mark(p_id uuid, p_answers jsonb) returns void
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare g gen_tests%rowtype; v_a jsonb; v_c int; v_w int; v_n int; v_now bigint := now_ms();
begin
  select * into g from gen_tests where id = p_id for update;
  if not found or g.submitted_at is not null or g.started_at is null then return; end if;
  v_a := case when p_answers is not null and v_now <= g.ends_at + 120000 then gen_clean(p_answers, g.qids) else g.answers end;
  select count(*), count(*) filter (where (v_a->>b.id::text)::int = b.answer), count(*) filter (where (v_a->>b.id::text)::int <> b.answer)
    into v_n, v_c, v_w
    from qbank b where b.id = any (g.qids) and qb_src_open(b.src);   -- v121: a held question (live test, result not out) is not marked
  update gen_tests set answers = v_a, submitted_at = least(v_now, ends_at + 120000), correct = v_c, wrong = v_w, skipped = v_n - v_c - v_w,
         score = v_c * plus - v_w * minus, used_seconds = greatest(0, (least(v_now, ends_at) - started_at) / 1000)::int
   where id = p_id;
end $$;
revoke all on function cbt_private.gen_mark(uuid, jsonb) from public, anon, authenticated;

-- open (or resume) a test: questions without answers; the timer starts on the first open
create or replace function public.cbt_gen_start(p_mobile text, p_code text, p_device text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; g gen_tests%rowtype; v_now bigint := now_ms();
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  select * into g from gen_tests where id = p_id and student_id = sid for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if g.submitted_at is null and g.started_at is not null and g.ends_at + 120000 < v_now then
    perform gen_mark(g.id, null); select * into g from gen_tests where id = p_id;
  end if;
  if g.submitted_at is not null then return jsonb_build_object('ok', false, 'error', 'done'); end if;
  if g.starts_at > v_now then return jsonb_build_object('ok', false, 'error', 'not_open', 'at', g.starts_at); end if;
  if g.started_at is null then
    if not rate_ok(sid, 'qbs', 30) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
    update gen_tests set started_at = v_now, ends_at = v_now + duration::bigint * 60000 where id = g.id returning * into g;
  end if;
  return jsonb_build_object('ok', true, 'now', v_now, 'test', gen_card(g), 'answers', g.answers,
    'questions', coalesce((select jsonb_agg(qb_open(b) order by u.o) from unnest(g.qids) with ordinality u(id, o) join qbank b on b.id = u.id
                           where qb_src_open(b.src)), '[]'::jsonb));   -- v121: held questions are left out
end $$;
revoke all on function public.cbt_gen_start(text, text, text, uuid) from public, authenticated;
grant execute on function public.cbt_gen_start(text, text, text, uuid) to anon;

create or replace function public.cbt_gen_create(p_mobile text, p_code text, p_device text, p_d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'cbt_private', 'pg_temp'
AS $function$
declare
  a jsonb; sid uuid; d jsonb := case when jsonb_typeof(p_d) = 'object' then p_d else '{}'::jsonb end;
  f jsonb; v_n int; v_dur int; v_plus numeric; v_minus numeric; v_at bigint; v_now bigint := now_ms(); v_ids uuid[];
  v_title text; v_ord text; g gen_tests%rowtype; v_id uuid; v_p jsonb;
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if (select count(*) from gen_tests where student_id = sid and submitted_at is null) >= 30 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  if not rate_ok(sid, 'qbg', 20) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  -- v115 (P-05): at most 60 new tests a day per student
  if (select count(*) from gen_tests where student_id = sid and created_at > now() - interval '24 hours') >= 60 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  v_at := case when d->>'at' ~ '^\d{10,15}$' then (d->>'at')::bigint else v_now end;
  if v_at < v_now then v_at := v_now; end if;
  if v_at > v_now + 180::bigint * 86400000 then return jsonb_build_object('ok', false, 'error', 'bad_time'); end if;

  if d ? 'copy' then   -- retake: same questions and settings, new attempt
    v_p := plan_use(sid, 'gen', false);   -- v91: a retake is not counted
    if v_p is not null and (v_p->>'lim')::int = 0 then return v_p; end if;
    select * into g from gen_tests where id = case when d->>'copy' ~ '^[0-9a-f-]{36}$' then (d->>'copy')::uuid end and student_id = sid;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    -- v121: a retake leaves out questions that are held now (their live test's result is not out)
    v_ids := array(select u.id from unnest(g.qids) with ordinality u(id, o) join qbank b on b.id = u.id where qb_src_open(b.src) order by u.o);
    if cardinality(v_ids) = 0 then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
    insert into gen_tests (student_id, title, qids, duration, plus, minus, opts, starts_at)
    values (sid, left(regexp_replace(g.title, ' \(retake( \d+)?\)$', '') || ' (retake)', 80), v_ids, g.duration, g.plus, g.minus, g.opts, v_at)
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'n', cardinality(v_ids));
  end if;

  f := case when jsonb_typeof(d->'f') = 'object' then d->'f' else '{}'::jsonb end;
  v_n := case when d->>'n' ~ '^\d{1,3}$' then (d->>'n')::int end;
  v_dur := case when d->>'dur' ~ '^\d{1,3}$' then (d->>'dur')::int end;
  if v_n is null or v_n not between 5 and 200 or v_dur is null or v_dur not between 5 and 360 then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;
  v_plus := case when d->>'plus' in ('1', '2', '3', '4') then (d->>'plus')::numeric else 4 end;
  v_minus := case when d->>'minus' in ('0', '0.25', '0.5', '1') then (d->>'minus')::numeric else 1 end;
  v_ord := case when d->>'order' = 'subject' then 'subject' else 'mix' end;
  v_title := left(btrim(regexp_replace(coalesce(d->>'title', ''), '[\x00-\x1f<>]', '', 'g')), 80);
  if v_title = '' then v_title := 'My test'; end if;

  v_p := plan_use(sid, 'gen', false); if v_p is not null then return v_p; end if;   -- v91 (counted once the test is made)
  -- an even share of every subject, then of every chapter (round-robin), questions not practised first
  select array_agg(id order by case when v_ord = 'subject' then subject end, ord2) into v_ids from (
    select id, subject, random() ord2 from (
      select b.id, b.subject,
             row_number() over (partition by b.subject order by rn_c, seen, random()) rn_s
        from (select b.*, row_number() over (partition by b.subject, b.chapter order by random()) rn_c,
                     exists (select 1 from qb_log l where l.student_id = sid and l.qid = b.id) seen
                from qbank b where qb_match(b, f)) b) x
     order by rn_s, random() limit v_n) y;
  if v_ids is null or cardinality(v_ids) = 0 then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  v_p := plan_use(sid, 'gen', true); if v_p is not null then return v_p; end if;   -- v91
  insert into gen_tests (student_id, title, qids, duration, plus, minus, opts, starts_at)
  values (sid, v_title, v_ids, v_dur, v_plus, v_minus,
          jsonb_build_object('f', f, 'order', v_ord, 'want', v_n), v_at)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'n', cardinality(v_ids), 'want', v_n);
end $function$;
revoke all on function public.cbt_gen_create(text, text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_gen_create(text, text, text, jsonb) to anon;

notify pgrst, 'reload schema';
select 'v121 installed: own tests leave held questions out' as status;
