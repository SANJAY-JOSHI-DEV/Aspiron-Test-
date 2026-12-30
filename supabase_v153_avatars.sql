-- =====================================================================
--  v153: the 3D avatar a student chose is kept on the account and shown to the others
--
--  • Level Up has 3D avatars now (12 of them), backgrounds and frames. Before this file is run everything works, but the
--    choice stays on that phone, and in the league and the ranks the others see an avatar worked out from the name.
--  • cbt_keep (v66) also keeps: avatar, background, frame, opened daily boxes, the medals on the profile, the target marks
--    and the dream college. Every value is checked here; anything else is dropped.
--  • cbt_league (v99) and cbt_xp_board (v98) also return the avatar, background and frame of each student.
--  • A student's OWN PHOTO is never sent to anyone else. Only the student sees it.
--
--  Run in Supabase → SQL Editor. Safe to run again. Needs v66 and v99 (again after re-running v66, v98 or v99).
--  v35 is not needed. Check: supabase_check_installed.sql row 76.
-- =====================================================================

-- the picture choices out of a profile, only known values (also the opened boxes and the medals on the profile)
create or replace function cbt_private.keep_face(p jsonb) returns jsonb language sql immutable as $$
  select case when jsonb_typeof(p) <> 'object' then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
    'av', case when p->>'av' ~ '^[mf][1-6]$' then p->>'av' end,
    'bg', case when p->>'bg' ~ '^([0-9]|1[0-3])$' then (p->>'bg')::int end,
    'fr', case when p->>'fr' ~ '^[0-4]$' then (p->>'fr')::int end,
    'box', case when p->>'box' ~ '^[0-6]$' then (p->>'box')::int end,
    'pins', case when jsonb_typeof(p->'pins') = 'array' then (
              select coalesce(jsonb_agg(x.k order by x.o), '[]'::jsonb)
                from (select e.k, e.o from jsonb_array_elements_text(p->'pins') with ordinality e(k, o)
                       where e.k in ('first','climb1','s7','top3','live10','p500','champ','acc5','full25','s30','climb5','c5000','s100','dr')
                       order by e.o limit 3) x) end)) end
$$;
-- what the other students may see: the avatar, its background and frame. Never the photo.
create or replace function cbt_private.face_of(p_keep jsonb) returns jsonb language sql immutable as $$
  select cbt_private.keep_face(p_keep->'pf') - 'box' - 'pins'
$$;
revoke all on function cbt_private.keep_face(jsonb), cbt_private.face_of(jsonb) from public, anon, authenticated;

-- ---------- the student's own copy of the profile, countdown and tracker (v66 + the picture) ----------
create or replace function public.cbt_keep(p_mobile text, p_code text, p_device text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  a jsonb; v_sid uuid; cur jsonb; d jsonb;
  pf jsonb; cd jsonb; k text; s text; u jsonb; tr jsonb;
begin
  a := auth(p_mobile, p_code, p_device);
  if not coalesce((a->>'ok')::boolean, false) then return a; end if;
  v_sid := (a->>'id')::uuid;
  d := case when jsonb_typeof(p_data) = 'object' then p_data else '{}'::jsonb end;
  select coalesce(keep, '{}'::jsonb) into cur from cbt_private.students where id = v_sid;

  if p_action = 'get' then
    -- cdgone: the countdown was removed on purpose (another phone must not bring it back)
    return jsonb_build_object('ok', true, 'pf', cur->'pf', 'cd', cur->'cd', 'cdgone', cur ? 'cdgone', 'more', true,
                              'trk', cur->'trk', 'trkd', cur->'trkd', 'trkat', cur->'trkat');
  end if;
  if p_action <> 'save' then return jsonb_build_object('ok', false, 'error', 'action'); end if;

  -- profile details: short text only, no markup characters; the photo must be a small picture
  if d ? 'pf' then
    if jsonb_typeof(d->'pf') = 'object' then
      pf := '{}'::jsonb;
      foreach k in array array['name', 'email', 'phone', 'school', 'city', 'cls', 'exam', 'about', 'dream', 'target'] loop
        s := left(btrim(regexp_replace(coalesce(d->'pf'->>k, ''), '[<>"`]', '', 'g')),
                  case k when 'about' then 300 when 'email' then 120 when 'school' then 100 when 'dream' then 80 when 'target' then 5 else 60 end);
        if s <> '' then pf := pf || jsonb_build_object(k, s); end if;
      end loop;
      s := coalesce(d->'pf'->>'photo', '');
      if length(s) <= 120000 and s ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then
        pf := pf || jsonb_build_object('photo', s);
      end if;
      -- v153: the 3D avatar, its background and frame, the opened daily boxes and the medals shown on the profile
      pf := pf || cbt_private.keep_face(d->'pf');
      cur := cur || jsonb_build_object('pf', pf);
    elsif jsonb_typeof(d->'pf') = 'null' then
      cur := cur - 'pf';
    end if;
  end if;

  -- exam countdown: a name, an ISO date, when it was set and which units to show
  if d ? 'cd' then
    if jsonb_typeof(d->'cd') = 'object' then
      s := left(btrim(regexp_replace(coalesce(d->'cd'->>'name', ''), '[<>"`]', '', 'g')), 60);
      if s <> '' and coalesce(d->'cd'->>'date', '') ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' then
        -- only the six known units, once each, in the app's order
        u := coalesce((select jsonb_agg(t.unit order by t.ord)
                         from unnest(array['months', 'weeks', 'days', 'hours', 'minutes', 'seconds']) with ordinality as t(unit, ord)
                        where t.unit in (select jsonb_array_elements_text(
                                case when jsonb_typeof(d->'cd'->'units') = 'array' then d->'cd'->'units' else '[]'::jsonb end))),
                      '["days","hours","minutes"]'::jsonb);
        cd := jsonb_build_object('name', s, 'date', d->'cd'->>'date', 'units', u);
        if coalesce(d->'cd'->>'start', '') ~ '^\d{10,14}$' then cd := cd || jsonb_build_object('start', (d->'cd'->>'start')::bigint); end if;
        cur := (cur - 'cdgone') || jsonb_build_object('cd', cd);
      end if;
    elsif jsonb_typeof(d->'cd') = 'null' then
      cur := (cur - 'cd') || jsonb_build_object('cdgone', true);
    end if;
  end if;

  -- study tracker (v66): the whole plan, rebuilt clean; null clears it ("Delete everything")
  if d ? 'trk' then
    if jsonb_typeof(d->'trk') = 'null' then
      cur := cur - 'trk';
    else
      if length((d->'trk')::text) > 150000 then return jsonb_build_object('ok', false, 'error', 'too_big'); end if;
      tr := cbt_private.keep_trk(d->'trk');
      if tr is null then return jsonb_build_object('ok', false, 'error', 'trk'); end if;
      cur := cur || jsonb_build_object('trk', tr);
    end if;
    -- when it was changed on the phone (ms); never in the future
    cur := cur || jsonb_build_object('trkat', case when coalesce(d->>'trkat', '') ~ '^\d{10,14}$'
                    then least((d->>'trkat')::bigint, (extract(epoch from now()) * 1000)::bigint) else (extract(epoch from now()) * 1000)::bigint end);
  end if;
  if d ? 'trkd' then
    if jsonb_typeof(d->'trkd') = 'null' then cur := cur - 'trkd';
    else cur := cur || jsonb_build_object('trkd', cbt_private.keep_trkd(d->'trkd')); end if;
  end if;

  if length(cur::text) > 400000 then return jsonb_build_object('ok', false, 'error', 'too_big'); end if;
  update cbt_private.students set keep = cur where id = v_sid;
  return jsonb_build_object('ok', true);
end $$;
-- the site calls with the public (anon) key; like every cbt_* function, not open to the authenticated role
revoke all on function public.cbt_keep(text, text, text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_keep(text, text, text, text, jsonb) to anon;

-- ---------- my league this week (v99 + the avatars) ----------
create or replace function public.cbt_league(p_mobile text, p_code text, p_device text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; wk date := xp_week(); me jsonb; mm league_member%rowtype; n int; third int; L jsonb; hist jsonb; mk int;
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if not rate_ok(sid, 'league', 240) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  perform league_tick();
  perform xp_refresh();
  me := xp_save(sid) || league_me(sid);
  select * into mm from league_member where week = wk and student_id = sid;
  if found then
    mk := lv_mark(mm.level + 1);
    select count(*) into n from league_member where week = wk and level = mm.level and grp = mm.grp;
    third := n / 3;
    select coalesce(jsonb_agg(z.row order by z.rk), '[]'::jsonb) into L from (
      select q.rk, jsonb_build_object('rank', q.rk, 'name', short_name(q.name), 'xp', q.wx, 'me', q.student_id = sid,
               'dr', coalesce(q.best, 1) >= 10, 'series', coalesce(q.series, ''), 'streak', q.alive, 'mark', q.tx >= mk,
               'zone', case when q.rk <= third and q.wx >= 100 and mm.level < 10 then case when q.tx >= mk then 'up' else 'ready' end
                            when q.rk > n - third and mm.level > 1 then 'down' else 'stay' end) || face_of(q.keep) row
        from (select m.student_id, s.name, s.keep, l.best, b.series, coalesce(xp_alive(b), 0) alive, coalesce(b.xp, 0) tx,
                     case when b.week_start = wk then b.week_xp else 0 end wx,
                     row_number() over (order by case when b.week_start = wk then b.week_xp else 0 end desc, m.joined_at, m.student_id) rk
                from league_member m join students s on s.id = m.student_id
                left join xp_board b on b.student_id = m.student_id
                left join league_level l on l.student_id = m.student_id
               where m.week = wk and m.level = mm.level and m.grp = mm.grp) q) z;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('week', h.week, 'level', h.level, 'rank', h.rank, 'zone', h.zone, 'xp', h.final_xp) order by h.week desc), '[]'::jsonb)
    into hist from (select * from league_member where student_id = sid and zone is not null order by week desc limit 12) h;
  return jsonb_build_object('ok', true, 'me', me, 'in', mm.week is not null, 'level', coalesce(mm.level, (me->>'level')::int),
    'n', coalesce(n, 0), 'third', coalesce(third, 0), 'min_xp', 100, 'next_mark', lv_mark(coalesce(mm.level, (me->>'level')::int) + 1),
    'members', coalesce(L, '[]'::jsonb), 'history', hist,
    'week_start', wk, 'ends_at', (extract(epoch from ((wk + 7)::timestamp at time zone 'Asia/Kolkata')) * 1000)::bigint);
end $$;
revoke all on function public.cbt_league(text, text, text) from public, authenticated;
grant execute on function public.cbt_league(text, text, text) to anon;

-- ---------- all students (v98 + the avatars) ----------
create or replace function public.cbt_xp_board(p_mobile text, p_code text, p_device text, p_period text default 'week')
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; me jsonb; wk date := xp_week(); per text; top jsonb; my jsonb; total int;
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  if not rate_ok(sid, 'xpboard', 120) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  per := case when p_period = 'all' then 'all' else 'week' end;
  perform league_tick();
  perform xp_refresh();
  me := xp_save(sid) || league_me(sid);
  select count(*), coalesce(jsonb_agg(q.row order by q.rk) filter (where q.rk <= 50), '[]'::jsonb),
         (array_agg(q.row) filter (where q.student_id = sid))[1]
    into total, top, my
    from (select z.student_id, z.rk, jsonb_build_object('name', short_name(z.name), 'pts', z.pts, 'xp', z.xp, 'rank', z.rk,
                   'me', z.student_id = sid, 'series', z.series, 'tests', z.tests, 'live', z.live, 'full', z.full_tests,
                   'correct', z.correct, 'attempted', z.attempted, 'practice', z.practice, 'acc90', z.acc90,
                   'streak', z.alive, 'best_streak', z.best_streak, 'level', z.lv, 'dr', z.lbest >= 10,
                   'promos', z.promos, 'top3', z.top3, 'wins', z.wins) || face_of(z.keep) row
            from (select b.*, s.name, s.keep, xp_alive(b) alive, y.pts, coalesce(l.level, 1) lv, coalesce(l.best, 1) lbest,
                         coalesce(l.promos, 0) promos, coalesce(l.top3, 0) top3, coalesce(l.wins, 0) wins,
                         row_number() over (order by y.pts desc, b.xp desc, b.best_streak desc, b.at asc, b.student_id) rk
                    from xp_board b join students s on s.id = b.student_id
                    left join league_level l on l.student_id = b.student_id
                    cross join lateral (select case when per = 'all' then b.xp when b.week_start = wk then b.week_xp else 0 end pts) y
                   where s.status = 'approved' and y.pts > 0) z) q;
  return jsonb_build_object('ok', true, 'period', per, 'total', total, 'top', top, 'mine', my, 'me', me,
                            'week_start', wk, 'week_end', wk + 6);
end $$;
revoke all on function public.cbt_xp_board(text, text, text, text) from public, authenticated;
grant execute on function public.cbt_xp_board(text, text, text, text) to anon;

notify pgrst, 'reload schema';
