-- =====================================================================
--  v154: Gender, Date of birth and State of the profile are kept on the account
--
--  Before this they stayed on the phone they were typed on, although the page says "Saved to your account". Phones that
--  already have them send them up by themselves the next time the app is opened. Only the student (signed in) gets them
--  back; the league, the ranks and other students never see them.
--  This is cbt_keep of v153 with three more fields, each one checked.
--
--  Run once in Supabase → SQL Editor. Safe to run again. Needs supabase_v153_avatars.sql (again after re-running it or v66).
--  v35 is not needed. Check: supabase_check_installed.sql row 77.
-- =====================================================================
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
    return jsonb_build_object('ok', true, 'pf', cur->'pf', 'cd', cur->'cd', 'cdgone', cur ? 'cdgone', 'more', true, 'more2', true,
                              'trk', cur->'trk', 'trkd', cur->'trkd', 'trkat', cur->'trkat');
  end if;
  if p_action <> 'save' then return jsonb_build_object('ok', false, 'error', 'action'); end if;

  -- profile details: short text only, no markup characters; the photo must be a small picture
  if d ? 'pf' then
    if jsonb_typeof(d->'pf') = 'object' then
      pf := '{}'::jsonb;
      foreach k in array array['name', 'email', 'phone', 'school', 'city', 'cls', 'exam', 'about', 'dream', 'target', 'state'] loop
        s := left(btrim(regexp_replace(coalesce(d->'pf'->>k, ''), '[<>"`]', '', 'g')),
                  case k when 'about' then 300 when 'email' then 120 when 'school' then 100 when 'dream' then 80 when 'target' then 5 else 60 end);
        if s <> '' then pf := pf || jsonb_build_object(k, s); end if;
      end loop;
      s := coalesce(d->'pf'->>'photo', '');
      if length(s) <= 120000 and s ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then
        pf := pf || jsonb_build_object('photo', s);
      end if;
      -- v154: gender (the two choices of the app) and date of birth (a real date, 1940 to today)
      s := coalesce(d->'pf'->>'gender', '');
      if s in ('Male', 'Female') then pf := pf || jsonb_build_object('gender', s); end if;
      s := coalesce(d->'pf'->>'dob', '');
      if s ~ '^\d{4}-\d\d-\d\d$' then
        begin
          if s::date between date '1940-01-01' and current_date + 1 then pf := pf || jsonb_build_object('dob', s); end if;
        exception when others then null;   -- 2009-02-31: not a date, not kept
        end;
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

notify pgrst, 'reload schema';
