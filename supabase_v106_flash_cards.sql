-- =====================================================================
--  v106: Flash cards (an Ultra Learning feature): decks of front / back cards the admin writes, flipped on the phone
--
--  • Admin → Flash cards: make a deck (title, optional subject) and type its cards, one per line: Front || Back.
--  • Students: Ultra Learning → Flash cards (or Library / quick search) lists the decks, a deck flips card by card.
--  • Plan: a new feature row "flash" in Admin → Plans → Access (v91). Starting value: Ultra only. Like every plan
--    feature it is only locked once the owner switches the locks on; until then every student can open it.
--  • Students read decks with cbt_flash_decks / cbt_flash_deck (they check the student and the plan on the server).
--    Only the admin can change decks (cbt_admin_flash, Content permission). Nothing that exists is changed.
--
--  Run ONCE in Supabase → SQL Editor (after v91 and v104). Safe to run again (it never overwrites saved decks).
--  Then run supabase_v35_admin_team.sql again (permission check for the new cbt_admin_flash function).
-- =====================================================================

create table if not exists cbt_private.flash_decks (
  id         uuid primary key default gen_random_uuid(),
  title      text  not null check (length(title) between 1 and 80),
  subject    text  not null default '' check (length(subject) <= 40),
  cards      jsonb not null default '[]'::jsonb,   -- [{"f":"front text","b":"back text"}]
  active     boolean not null default true,
  sort       int   not null default 0,
  updated_at timestamptz not null default now()
);
alter table cbt_private.flash_decks enable row level security;
revoke all on cbt_private.flash_decks from public, anon, authenticated;

-- the plan feature (Ultra only; locks are off until the owner turns them on)
insert into cbt_private.plan_features (key, title, unit, period, free, basic, pro, ultra, sort)
values ('flash', 'Flash cards', 'decks', 'total', 0, 0, 0, -1, 5)
on conflict (key) do nothing;

-- plain text helper (made by v64 / v104 too; here so this file also runs alone)
create or replace function cbt_private.meta_txt(p text, n int) returns text language sql immutable as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '[<>\\]', '', 'g')), n)
$$;
revoke all on function cbt_private.meta_txt(text, int) from public, anon, authenticated;

-- ---------- student: the list of decks ----------
create or replace function public.cbt_flash_decks(p_mobile text, p_code text, p_device text)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; v_p jsonb;
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  v_p := plan_use(sid, 'flash', false); if v_p is not null then return v_p; end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'subject', d.subject, 'n', jsonb_array_length(d.cards))
                     order by d.sort, d.title, d.id)
      from flash_decks d where d.active and jsonb_array_length(d.cards) > 0), '[]'::jsonb));
end $$;
revoke all on function public.cbt_flash_decks(text, text, text) from public, authenticated;
grant execute on function public.cbt_flash_decks(text, text, text) to anon;

-- ---------- student: the cards of one deck ----------
create or replace function public.cbt_flash_deck(p_mobile text, p_code text, p_device text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare a jsonb; sid uuid; v_p jsonb; d flash_decks%rowtype;
begin
  a := auth(p_mobile, p_code, p_device);
  if not (a->>'ok')::boolean then return a; end if;
  sid := (a->>'id')::uuid;
  v_p := plan_use(sid, 'flash', true); if v_p is not null then return v_p; end if;
  select * into d from flash_decks where id = p_id and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'deck'); end if;
  return jsonb_build_object('ok', true, 'id', d.id, 'title', d.title, 'subject', d.subject, 'cards', d.cards);
end $$;
revoke all on function public.cbt_flash_deck(text, text, text, uuid) from public, authenticated;
grant execute on function public.cbt_flash_deck(text, text, text, uuid) to anon;

-- ---------- admin: 'list' · 'save' {id?, title, subject, cards[{f,b}], active, sort} · 'delete' {id} ----------
create or replace function public.cbt_admin_flash(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, pg_temp as $$
declare
  e text; d jsonb := case when jsonb_typeof(p_data) = 'object' then p_data else '{}'::jsonb end;
  v_id uuid; v_title text; v_sub text; v_cards jsonb; v_active boolean; v_sort int; x jsonb;
begin
  e := admin_ok(p_pw);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;

  if p_action = 'list' then
    return jsonb_build_object('ok', true, 'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'subject', f.subject, 'cards', f.cards, 'active', f.active, 'sort', f.sort)
                       order by f.sort, f.title, f.id) from flash_decks f), '[]'::jsonb));
  end if;

  if p_action = 'save' then
    v_title := meta_txt(d->>'title', 80);
    if v_title = '' then return jsonb_build_object('ok', false, 'error', 'title'); end if;
    v_sub := meta_txt(d->>'subject', 40);
    v_cards := coalesce(d->'cards', '[]'::jsonb);
    if jsonb_typeof(v_cards) <> 'array' or jsonb_array_length(v_cards) > 300
       or exists (select 1 from jsonb_array_elements(v_cards) v where jsonb_typeof(v) <> 'object') then
      return jsonb_build_object('ok', false, 'error', 'cards');
    end if;
    v_cards := coalesce((select jsonb_agg(jsonb_build_object('f', meta_txt(v->>'f', 300), 'b', meta_txt(v->>'b', 600)))
                           from jsonb_array_elements(v_cards) v
                          where meta_txt(v->>'f', 300) <> '' and meta_txt(v->>'b', 600) <> ''), '[]'::jsonb);
    v_active := coalesce((d->>'active')::boolean, true);
    begin v_sort := coalesce(nullif(d->>'sort', '')::int, 0); exception when others then return jsonb_build_object('ok', false, 'error', 'sort'); end;
    if v_sort not between -1000 and 100000 then return jsonb_build_object('ok', false, 'error', 'sort'); end if;
    if coalesce(d->>'id', '') = '' then
      if (select count(*) from flash_decks) >= 100 then return jsonb_build_object('ok', false, 'error', 'limit'); end if;
      insert into flash_decks (title, subject, cards, active, sort) values (v_title, v_sub, v_cards, v_active, v_sort) returning id into v_id;
    else
      begin v_id := (d->>'id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'deck'); end;
      update flash_decks set title = v_title, subject = v_sub, cards = v_cards, active = v_active, sort = v_sort, updated_at = now() where id = v_id;
      if not found then return jsonb_build_object('ok', false, 'error', 'deck'); end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'n', jsonb_array_length(v_cards));
  end if;

  if p_action = 'delete' then
    begin v_id := (d->>'id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'deck'); end;
    delete from flash_decks where id = v_id;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_flash(text, text, jsonb) from public, authenticated;
grant execute on function public.cbt_admin_flash(text, text, jsonb) to anon;

notify pgrst, 'reload schema';
select 'v106 installed: flash cards — now run supabase_v35_admin_team.sql again' as status;
