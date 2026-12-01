-- =====================================================================
--  v111: "Rate your test series" requests that the admin sends, and test feedback → series reviews
--
--  • Admin → Reviews → "Ask students to rate": the admin starts a rating request (a title, a short message and how many
--    days it stays on). It is never automatic: nothing is asked until the admin starts one (once or twice a month).
--    While it is on, every student who opens the app (or comes back to it) sees a popup "Rate your test series" once:
--    stars and a comment (15+ letters) for one of their unlocked series. The review goes to Reviews as "Waiting"
--    (always, whatever the "check first" switch says): the admin shows it on the store or keeps it hidden.
--    "Not now" asks again after a day, at most 3 times per request. A student who already wrote a review for every
--    unlocked series, or has no unlocked series, is not asked. Starting a new request stops the old one.
--  • Admin → Test feedback → "Add to series reviews": a good comment about one test is copied into the reviews of
--    that test's series (shown now, or waiting), so students see it on the series / store page.
--  • cbt_reviews gets two columns: source ('' = the student wrote it on the series page, 'ask' = from a rating request,
--    'test' = copied from test feedback) and src (the request id or the test feedback id).
--
--  Run ONCE in Supabase → SQL Editor → New query → paste → Run, after v110 (needs v23 reviews and v67 test feedback),
--  then run supabase_v35_admin_team.sql again. Safe to run again. Then supabase_check_installed.sql (row 52).
-- =====================================================================
do $$ begin
  if to_regclass('public.cbt_reviews') is null then raise exception 'Run supabase_v23_reviews.sql first.'; end if;
  if to_regclass('cbt_private.test_reviews') is null then raise exception 'Run supabase_v67_test_reviews.sql first.'; end if;
end $$;

alter table public.cbt_reviews add column if not exists source text not null default '';
alter table public.cbt_reviews add column if not exists src    text not null default '';

create table if not exists cbt_private.review_asks (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default '',
  msg        text not null default '',
  started_at timestamptz not null default now(),
  ends_at    timestamptz not null,
  stopped_at timestamptz,
  who        text not null default ''
);
create index if not exists review_asks_started on cbt_private.review_asks (started_at desc);
revoke all on cbt_private.review_asks from public, anon, authenticated;

-- what each student did with a request: done (sent a review), later (Not now; asked again after a day), shows = popups
create table if not exists cbt_private.review_ask_seen (
  ask_id     uuid not null references cbt_private.review_asks(id) on delete cascade,
  student_id uuid not null references cbt_private.students(id) on delete cascade,
  state      text not null default 'later' check (state in ('later', 'done')),
  shows      int  not null default 0,
  at         timestamptz not null default now(),
  primary key (ask_id, student_id)
);
revoke all on cbt_private.review_ask_seen from public, anon, authenticated;

-- the request that is on now (null when none)
create or replace function cbt_private.review_ask_live() returns cbt_private.review_asks
language sql stable set search_path = cbt_private, pg_temp as $$
  select * from review_asks where stopped_at is null and ends_at > now() order by started_at desc limit 1
$$;
revoke all on function cbt_private.review_ask_live() from public, anon, authenticated;

-- Student, when the app opens: is there a request for me now? → {ok, ask: null | {id, title, msg, series:[{id,title}]}}
-- series = my unlocked series that I have not reviewed with a comment yet (taken from my own catalog, so it can't be faked).
create or replace function public.cbt_review_ask(p_mobile text, p_code text, p_device text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; c jsonb; k review_asks; v_sid uuid; s review_ask_seen; v_ser jsonb;
begin
  a := auth(p_mobile, p_code, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  k := review_ask_live();
  if k.id is null then return jsonb_build_object('ok', true, 'ask', null); end if;
  v_sid := (a->>'id')::uuid;
  select * into s from review_ask_seen where ask_id = k.id and student_id = v_sid;
  if found and (s.state = 'done' or s.shows >= 3 or s.at > now() - interval '20 hours') then
    return jsonb_build_object('ok', true, 'ask', null);
  end if;
  c := (public.cbt_catalog(p_mobile => p_mobile, p_code => p_code, p_device => p_device))::text::jsonb;
  if coalesce((c->>'ok')::boolean, false) is not true then return jsonb_build_object('ok', true, 'ask', null); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', x->>'id', 'title', x->>'title')), '[]'::jsonb) into v_ser
    from jsonb_array_elements(coalesce(c->'series', '[]'::jsonb)) x
   where coalesce((x->>'unlocked')::boolean, false)
     and not exists (select 1 from public.cbt_reviews r where r.series_id = x->>'id' and r.student_id = v_sid
                       and length(btrim(r.body)) >= 15);
  if jsonb_array_length(v_ser) = 0 then return jsonb_build_object('ok', true, 'ask', null); end if;
  return jsonb_build_object('ok', true, 'ask', jsonb_build_object('id', k.id, 'title', k.title, 'msg', k.msg, 'series', v_ser));
end $$;

-- Student: "Not now" (p_action 'later') — asked again after 20 hours, at most 3 popups per request
create or replace function public.cbt_review_ask_later(p_mobile text, p_code text, p_device text, p_ask text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; v_id uuid;
begin
  a := auth(p_mobile, p_code, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  begin v_id := p_ask::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'ask'); end;
  if not exists (select 1 from review_asks where id = v_id) then return jsonb_build_object('ok', false, 'error', 'ask'); end if;
  insert into review_ask_seen (ask_id, student_id, state, shows, at) values (v_id, (a->>'id')::uuid, 'later', 1, now())
  on conflict (ask_id, student_id) do update set shows = review_ask_seen.shows + 1, at = now()
   where review_ask_seen.state <> 'done';
  return jsonb_build_object('ok', true);
end $$;

-- Student: send the review from the popup. Always 'pending' (the admin decides); a review the admin hid stays hidden.
create or replace function public.cbt_review_ask_save(p_mobile text, p_code text, p_device text, p_ask text, p_series text,
                                                      p_rating int, p_body text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; c jsonb; k review_asks; v_sid uuid; v_ask uuid; r public.cbt_reviews; v_st text;
        v_body text := left(btrim(regexp_replace(coalesce(p_body, ''), '[<>"`\r\t]', '', 'g')), 600);
begin
  if p_rating is null or p_rating < 1 or p_rating > 5 then return jsonb_build_object('ok', false, 'error', 'rating'); end if;
  if length(v_body) < 15 then return jsonb_build_object('ok', false, 'error', 'short'); end if;
  begin v_ask := p_ask::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'ask'); end;
  select * into k from review_asks where id = v_ask;
  if not found or k.stopped_at is not null or k.ends_at < now() - interval '1 hour' then
    return jsonb_build_object('ok', false, 'error', 'ended');
  end if;
  a := auth(p_mobile, p_code, p_device);
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;
  v_sid := (a->>'id')::uuid;
  c := public.cbt_review_can(p_mobile, p_code, p_device, p_series);
  if coalesce((c->>'ok')::boolean, false) is not true then return c; end if;
  select * into r from public.cbt_reviews where series_id = p_series and student_id = v_sid;
  if found then
    if r.updated_at > now() - interval '10 seconds' then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
    v_st := case when r.status = 'hidden' then 'hidden' else 'pending' end;
    update public.cbt_reviews set rating = p_rating, body = v_body, status = v_st, source = 'ask', src = v_ask::text,
      name = public.cbt_review_name(a->>'name'), mobile = coalesce(a->>'mobile', mobile), updated_at = now()
     where id = r.id;
  else
    v_st := 'pending';
    insert into public.cbt_reviews (series_id, student_id, mobile, name, rating, body, status, source, src)
    values (p_series, v_sid, coalesce(a->>'mobile', p_mobile), public.cbt_review_name(a->>'name'), p_rating, v_body, v_st, 'ask', v_ask::text)
    on conflict (series_id, student_id) do nothing;
  end if;
  insert into review_ask_seen (ask_id, student_id, state, shows, at) values (v_ask, v_sid, 'done', 1, now())
  on conflict (ask_id, student_id) do update set state = 'done', at = now();
  return jsonb_build_object('ok', true, 'status', v_st);
end $$;

revoke all on function public.cbt_review_ask(text, text, text) from public, authenticated;
revoke all on function public.cbt_review_ask_later(text, text, text, text) from public, authenticated;
revoke all on function public.cbt_review_ask_save(text, text, text, text, text, int, text) from public, authenticated;
grant execute on function public.cbt_review_ask(text, text, text) to anon;
grant execute on function public.cbt_review_ask_later(text, text, text, text) to anon;
grant execute on function public.cbt_review_ask_save(text, text, text, text, text, int, text) to anon;

-- Admin (Reviews = View for 'get', Full access for the rest; see supabase_v35_admin_team.sql):
--   get     → {on: request or null, asks: last 12 with numbers, sources: {review id: 'ask'|'test'}, promoted: [test feedback ids]}
--   start   {title, msg, days 1–30} → stops the request that is on, starts a new one
--   stop    {id}
--   promote {id: test feedback id, status: 'shown'|'pending', replace: bool} → copies it into the series reviews
create or replace function public.cbt_admin_review_ask(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_id uuid; k review_asks; t test_reviews; v_ser text; st students; rv public.cbt_reviews; v_st text;
        v_days int; v_title text; v_msg text;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    k := review_ask_live();
    return jsonb_build_object('ok', true,
      'on', case when k.id is null then null else jsonb_build_object('id', k.id, 'title', k.title, 'msg', k.msg,
              'started_at', k.started_at, 'ends_at', k.ends_at) end,
      'asks', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'msg', x.msg, 'started_at', x.started_at,
                 'ends_at', x.ends_at, 'stopped_at', x.stopped_at, 'who', x.who,
                 'live', x.stopped_at is null and x.ends_at > now(),
                 'done', (select count(*) from review_ask_seen s where s.ask_id = x.id and s.state = 'done'),
                 'later', (select count(*) from review_ask_seen s where s.ask_id = x.id and s.state = 'later'),
                 'reviews', (select count(*) from public.cbt_reviews r where r.source = 'ask' and r.src = x.id::text),
                 'waiting', (select count(*) from public.cbt_reviews r where r.source = 'ask' and r.src = x.id::text and r.status = 'pending'))
                 order by x.started_at desc)
               from (select * from review_asks order by started_at desc limit 12) x), '[]'::jsonb),
      'sources', coalesce((select jsonb_object_agg(r.id, r.source) from public.cbt_reviews r where r.source <> ''), '{}'::jsonb),
      'promoted', coalesce((select jsonb_agg(r.src) from public.cbt_reviews r where r.source = 'test'), '[]'::jsonb));

  elsif p_action = 'start' then
    v_title := left(btrim(regexp_replace(coalesce(p_data->>'title', ''), '[<>"`\r\t\n]', '', 'g')), 80);
    v_msg := left(btrim(regexp_replace(coalesce(p_data->>'msg', ''), '[<>"`\r\t]', '', 'g')), 300);
    begin v_days := coalesce((p_data->>'days')::int, 7); exception when others then v_days := 7; end;
    v_days := greatest(1, least(30, v_days));
    update review_asks set stopped_at = now() where stopped_at is null and ends_at > now();
    insert into review_asks (title, msg, ends_at, who)
    values (coalesce(nullif(v_title, ''), 'Rate your test series'), v_msg, now() + make_interval(days => v_days),
            left(coalesce(nullif(current_setting('cbt.who', true), ''), 'Owner'), 60))
    returning * into k;
    perform set_config('cbt.detail', k.title, true);
    return jsonb_build_object('ok', true, 'id', k.id, 'ends_at', k.ends_at);

  elsif p_action = 'stop' then
    begin v_id := (p_data->>'id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'id'); end;
    update review_asks set stopped_at = now() where id = v_id and stopped_at is null;
    return jsonb_build_object('ok', true);

  elsif p_action = 'promote' then
    begin v_id := (p_data->>'id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'id'); end;
    v_st := case when p_data->>'status' = 'shown' then 'shown' else 'pending' end;
    select * into t from test_reviews where id = v_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    select tt.series_id::text into v_ser from tests tt where tt.id = t.test_id;
    if v_ser is null then return jsonb_build_object('ok', false, 'error', 'no_series'); end if;
    select * into st from students where id = t.student_id;
    select * into rv from public.cbt_reviews where series_id = v_ser and student_id = t.student_id;
    if found then
      if coalesce((p_data->>'replace')::boolean, false) is not true then
        return jsonb_build_object('ok', false, 'error', 'exists', 'status', rv.status, 'body', rv.body, 'rating', rv.rating);
      end if;
      update public.cbt_reviews set rating = t.rating, body = t.body, status = v_st, source = 'test', src = t.id::text, updated_at = now()
       where id = rv.id;
    else
      insert into public.cbt_reviews (series_id, student_id, mobile, name, rating, body, status, source, src)
      values (v_ser, t.student_id, coalesce(st.mobile, ''), public.cbt_review_name(st.name), t.rating, t.body, v_st, 'test', t.id::text);
    end if;
    return jsonb_build_object('ok', true, 'status', v_st);
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_review_ask(text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_admin_review_ask(text, text, jsonb) to anon;

notify pgrst, 'reload schema';
select 'v111 installed: rating requests — now run supabase_v35_admin_team.sql again' as status;
