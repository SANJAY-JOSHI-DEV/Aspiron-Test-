-- =====================================================================
--  v131: Books & PDFs on the store — sample papers in the Class 10 / Class 12 board format, sold like a test series
--
--  What it adds:
--  • A store item can now be a test series (as before) or a book: cbt_store_items.kind = 'series' | 'book', and
--    cbt_store_items.book = what the store shows about it: format (pdf = eBook / PDF, print = printed book), class (9–12),
--    board, subject, number of papers, pages, edition, language and whether solutions are inside.
--    Books are bought with the same checkout (UPI → payment details → verify), coupons and wallet work as before, and the
--    free sample is the item's "Demo test 1 / 2" upload (Admin → Store → Explore pages).
--  • The paid file of a PDF book: a https:// link (for example a Google Drive file) kept in cbt_private.store_book_files.
--    It is NEVER in a public list. The store hands it out with cbt_store_book_get(order code, mobile) only when that
--    order is approved (status 'paid') and the code and the mobile number belong together. Wrong tries are counted per
--    device and the store stops answering a device after 12 wrong tries in an hour (and everyone after 3000).
--  • A printed book asks for the delivery address once (cbt_store_ship); the admin sees it on the order.
--  • Admin: cbt_admin_store_book ('get' · 'save' · 'opts') — Store permission; team members without Contacts see the phone cut.
--  • Two switches in Admin → Store → Books & PDFs (cbt_private.store_book_opts): the whole Books section on / off
--    (default on) and printed books with home delivery on / off (default OFF — online PDFs only). What is switched off is
--    not in the public list, cannot be ordered (a check on new orders) and takes no delivery address.
--
--  Run ONCE in Supabase → SQL Editor (after v129). Safe to run again. Nothing that exists is changed or deleted.
--  Then run supabase_v35_admin_team.sql again (this file adds a new admin function: cbt_admin_store_book).
-- =====================================================================

-- ---------- what a store item is ----------
alter table public.cbt_store_items add column if not exists kind text not null default 'series';
alter table public.cbt_store_items add column if not exists book jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cbt_store_items_kind_chk') then
    alter table public.cbt_store_items add constraint cbt_store_items_kind_chk check (kind in ('series', 'book'));
  end if;
end $$;

-- plain text helper (made by v64 / v104 / v106 too; here so this file also runs alone)
create or replace function cbt_private.meta_txt(p text, n int) returns text language sql immutable as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '[<>\\]', '', 'g')), n)
$$;
revoke all on function cbt_private.meta_txt(text, int) from public, anon, authenticated;

-- the book details the admin sends, cleaned (only known keys, short plain text, numbers in range). Raises 'book'.
create or replace function cbt_private.book_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = cbt_private, public, pg_temp as $$
declare v_fmt text; v_cls text; v_lang text; v_pages int; v_papers int;
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'::jsonb; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'book'; end if;
  v_fmt  := coalesce(nullif(p->>'format', ''), 'pdf');
  v_cls  := coalesce(p->>'cls', '');
  v_lang := coalesce(p->>'lang', '');
  if v_fmt not in ('pdf', 'print') or v_cls not in ('', '9', '10', '11', '12') or v_lang not in ('', 'en', 'hi', 'both') then
    raise exception 'book';
  end if;
  begin
    v_pages  := coalesce(nullif(p->>'pages', ''), '0')::int;
    v_papers := coalesce(nullif(p->>'papers', ''), '0')::int;
  exception when others then raise exception 'book'; end;
  if v_pages < 0 or v_pages > 5000 or v_papers < 0 or v_papers > 500 then raise exception 'book'; end if;
  return jsonb_build_object('format', v_fmt, 'cls', v_cls, 'lang', v_lang, 'pages', v_pages, 'papers', v_papers,
    'board', meta_txt(p->>'board', 24), 'subject', meta_txt(p->>'subject', 40), 'edition', meta_txt(p->>'edition', 30),
    'solved', coalesce((p->>'solved')::boolean, false));
exception when invalid_text_representation then raise exception 'book';
end $$;
revoke all on function cbt_private.book_clean(jsonb) from public, anon, authenticated;

-- ---------- private: the paid file, delivery addresses, wrong tries ----------
create table if not exists cbt_private.store_book_files (
  item_id    uuid primary key references public.cbt_store_items(id) on delete cascade,
  url        text not null check (length(url) <= 500 and url ~ '^https://[^\s"''<>\\]+$'),
  updated_at timestamptz not null default now()
);
create table if not exists cbt_private.store_ship (
  code   text primary key references public.cbt_store_orders(code) on delete cascade,
  name   text not null, phone text not null, line1 text not null, line2 text not null default '',
  city   text not null, state text not null, pin text not null,
  at     timestamptz not null default now()
);
create table if not exists cbt_private.store_book_tries (ip text not null default '', at timestamptz not null default now());
create index if not exists store_book_tries_ip on cbt_private.store_book_tries (ip, at desc);
alter table cbt_private.store_book_files enable row level security;
alter table cbt_private.store_ship enable row level security;
alter table cbt_private.store_book_tries enable row level security;
revoke all on cbt_private.store_book_files, cbt_private.store_ship, cbt_private.store_book_tries from public, anon, authenticated;

-- the two switches (one row; no row = Books on, printed books off)
create table if not exists cbt_private.store_book_opts (
  id         int primary key default 1 check (id = 1),
  books_on   boolean not null default true,
  print_on   boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table cbt_private.store_book_opts enable row level security;
revoke all on cbt_private.store_book_opts from public, anon, authenticated;
create or replace function cbt_private.book_opts() returns jsonb language sql stable set search_path = cbt_private, pg_temp as $$
  select jsonb_build_object('on', coalesce((select books_on from store_book_opts where id = 1), true),
                            'print', coalesce((select print_on from store_book_opts where id = 1), false))
$$;
revoke all on function cbt_private.book_opts() from public, anon, authenticated;
-- is this item sold right now? (a test series always; a book only while Books — and, for a printed one, printed books — are on)
create or replace function cbt_private.book_sold(p_kind text, p_book jsonb) returns boolean language sql stable set search_path = cbt_private, pg_temp as $$
  select coalesce(p_kind, 'series') <> 'book'
      or ((cbt_private.book_opts()->>'on')::boolean
          and (coalesce(p_book->>'format', 'pdf') <> 'print' or (cbt_private.book_opts()->>'print')::boolean))
$$;
revoke all on function cbt_private.book_sold(text, jsonb) from public, anon, authenticated;
-- a new order for a book that is switched off is refused, whichever order function makes it
create or replace function cbt_private.store_book_order_guard() returns trigger language plpgsql security definer
set search_path = cbt_private, public, pg_temp as $$
declare i record;
begin
  select kind, book into i from public.cbt_store_items where id = new.item_id;
  if found and not cbt_private.book_sold(i.kind, i.book) then raise exception 'book_off'; end if;
  return new;
end $$;
revoke all on function cbt_private.store_book_order_guard() from public, anon, authenticated;
drop trigger if exists store_book_order_guard on public.cbt_store_orders;
create trigger store_book_order_guard before insert on public.cbt_store_orders
  for each row execute function cbt_private.store_book_order_guard();

-- ---------- public: what the store page shows (as in v54, plus kind and book; prebook read safely) ----------
create or replace function public.cbt_store()
returns jsonb language sql security definer set search_path = public, pg_temp stable as $$
  select jsonb_build_object('ok', true,
    'settings', (select jsonb_build_object('upi', upi, 'payee', payee, 'telegram', telegram, 'note', note, 'sections', sections) from public.cbt_store_settings where id = 1),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'subtitle', i.subtitle, 'price', i.price, 'mrp', i.mrp, 'badge', i.badge,
              'features', i.features, 'color', i.color, 'image', i.image, 'buy_on', i.buy_on, 'course', i.course, 'section', i.section,
              'prebook', coalesce((to_jsonb(i)->>'prebook')::boolean, false),   -- v54 (Pre-booking), false where v54 is not installed
              'kind', i.kind, 'book', case when i.kind = 'book' then i.book else '{}'::jsonb end)
              order by i.sort_order, i.created_at) from public.cbt_store_items i where i.active and cbt_private.book_sold(i.kind, i.book)), '[]'::jsonb),
    'books', cbt_private.book_opts());
$$;
grant execute on function public.cbt_store() to anon, authenticated;

-- a hashed device address, as the store's other public functions count it
create or replace function cbt_private.book_ip() returns text language sql stable set search_path = pg_temp as $$
  select case when v = '' then '' else md5('cbt-store|' || v) end
    from (select btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), '')) v
            from (select coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json) h) a) b
$$;
revoke all on function cbt_private.book_ip() from public, anon, authenticated;

-- ---------- public: the student's PDF, only for an approved order of that number ----------
-- p_code = the order code (ASP-…), p_mobile = the number the order was made with.
-- Answers: {ok, title, format, url} (PDF) · {ok, title, format:'print'} · {ok:false, error: order | pending | rejected |
-- not_book | file_soon | busy}
create or replace function public.cbt_store_book_get(p_code text, p_mobile text)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_code text := upper(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_ip text := cbt_private.book_ip(); o record; v_url text;
begin
  if (select count(*) from store_book_tries where ip = v_ip and at > now() - interval '1 hour') >= 12
     or (select count(*) from store_book_tries where at > now() - interval '1 hour') >= 3000 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if v_code !~ '^ASP-[A-Z0-9]{4,12}$' or v_m !~ '^[6-9][0-9]{9}$' then
    insert into store_book_tries (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  select so.code, so.status, so.item_title, i.kind, i.book, i.id as item_id into o
    from public.cbt_store_orders so left join public.cbt_store_items i on i.id = so.item_id
   where so.code = v_code and so.mobile = v_m;
  if not found then
    insert into store_book_tries (ip) values (v_ip);
    if random() < 0.02 then delete from store_book_tries where at < now() - interval '1 day'; end if;
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  if coalesce(o.kind, '') <> 'book' then return jsonb_build_object('ok', false, 'error', 'not_book'); end if;
  if o.status = 'rejected' then return jsonb_build_object('ok', false, 'error', 'rejected', 'title', o.item_title); end if;
  if o.status <> 'paid' then return jsonb_build_object('ok', false, 'error', 'pending', 'title', o.item_title); end if;
  if coalesce(o.book->>'format', 'pdf') = 'print' then
    return jsonb_build_object('ok', true, 'title', o.item_title, 'format', 'print',
      'shipped', exists (select 1 from store_ship where code = o.code));
  end if;
  select url into v_url from store_book_files where item_id = o.item_id;
  if v_url is null then return jsonb_build_object('ok', false, 'error', 'file_soon', 'title', o.item_title); end if;
  return jsonb_build_object('ok', true, 'title', o.item_title, 'format', 'pdf', 'url', v_url);
end $$;
revoke all on function public.cbt_store_book_get(text, text) from public;
grant execute on function public.cbt_store_book_get(text, text) to anon, authenticated;

-- ---------- public: the delivery address of a printed book (once per order; can be corrected until it is approved) ----------
create or replace function public.cbt_store_ship(p_code text, p_mobile text, p_ship jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare v_code text := upper(btrim(coalesce(p_code, '')));
        v_m text := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
        v_ip text := cbt_private.book_ip(); o record;
        s jsonb := case when jsonb_typeof(p_ship) = 'object' then p_ship else '{}'::jsonb end;
        v_name text := meta_txt(regexp_replace(s->>'name', '[\r\n\t"`]', ' ', 'g'), 60);
        v_ph text := right(regexp_replace(coalesce(s->>'phone', ''), '\D', '', 'g'), 10);
        v_l1 text := meta_txt(regexp_replace(s->>'line1', '[\r\n\t"`]', ' ', 'g'), 120);
        v_l2 text := meta_txt(regexp_replace(s->>'line2', '[\r\n\t"`]', ' ', 'g'), 120);
        v_city text := meta_txt(regexp_replace(s->>'city', '[\r\n\t"`]', ' ', 'g'), 40);
        v_st text := meta_txt(regexp_replace(s->>'state', '[\r\n\t"`]', ' ', 'g'), 40);
        v_pin text := regexp_replace(coalesce(s->>'pin', ''), '\D', '', 'g');
begin
  if (select count(*) from store_book_tries where ip = v_ip and at > now() - interval '1 hour') >= 12 then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if length(v_name) < 2 or v_ph !~ '^[6-9][0-9]{9}$' or length(v_l1) < 5 or length(v_city) < 2 or length(v_st) < 2
     or v_pin !~ '^[1-9][0-9]{5}$' then
    return jsonb_build_object('ok', false, 'error', 'address');
  end if;
  select so.code, so.status, i.kind, i.book into o
    from public.cbt_store_orders so left join public.cbt_store_items i on i.id = so.item_id
   where so.code = v_code and so.mobile = v_m and v_m ~ '^[6-9][0-9]{9}$';
  if not found then
    insert into store_book_tries (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'error', 'order');
  end if;
  if coalesce(o.kind, '') <> 'book' or coalesce(o.book->>'format', 'pdf') <> 'print' then
    return jsonb_build_object('ok', false, 'error', 'not_print');
  end if;
  if o.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  if not (book_opts()->>'print')::boolean then return jsonb_build_object('ok', false, 'error', 'print_off'); end if;
  insert into store_ship (code, name, phone, line1, line2, city, state, pin)
  values (o.code, v_name, v_ph, v_l1, v_l2, v_city, v_st, v_pin)
  on conflict (code) do update set name = excluded.name, phone = excluded.phone, line1 = excluded.line1, line2 = excluded.line2,
    city = excluded.city, state = excluded.state, pin = excluded.pin, at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.cbt_store_ship(text, text, jsonb) from public;
grant execute on function public.cbt_store_ship(text, text, jsonb) to anon, authenticated;

-- ---------- admin: 'get' (kind, book details, file link of every item; delivery addresses) · 'save' ----------
-- save {item, kind:'series'|'book', book:{…}, file:'https://…' | ''}
create or replace function public.cbt_admin_store_book(p_pw text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = cbt_private, public, pg_temp as $$
declare a jsonb; v_item uuid; v_kind text; v_book jsonb; v_file text;
begin
  a := (public.cbt_admin(p_pw, 'ping', '{}'))::text::jsonb;
  if coalesce((a->>'ok')::boolean, false) is not true then return a; end if;

  if p_action = 'get' then
    return jsonb_build_object('ok', true, 'opts', book_opts(),
      'items', coalesce((select jsonb_object_agg(i.id::text, jsonb_build_object('kind', i.kind, 'book', i.book, 'file', coalesce(f.url, '')))
                           from public.cbt_store_items i left join store_book_files f on f.item_id = i.id), '{}'::jsonb),
      'ship', coalesce((select jsonb_object_agg(s.code, jsonb_build_object('name', s.name, 'phone', s.phone, 'line1', s.line1, 'line2', s.line2,
                          'city', s.city, 'state', s.state, 'pin', s.pin, 'at', s.at))
                          from (select * from store_ship order by at desc limit 1000) s), '{}'::jsonb));
  elsif p_action = 'save' then
    begin v_item := nullif(p_data->>'item', '')::uuid; exception when others then v_item := null; end;
    if v_item is null or not exists (select 1 from public.cbt_store_items where id = v_item) then
      return jsonb_build_object('ok', false, 'error', 'item');
    end if;
    v_kind := coalesce(nullif(p_data->>'kind', ''), 'series');
    if v_kind not in ('series', 'book') then return jsonb_build_object('ok', false, 'error', 'kind'); end if;
    begin v_book := case when v_kind = 'book' then book_clean(p_data->'book') else '{}'::jsonb end;
    exception when others then return jsonb_build_object('ok', false, 'error', 'book'); end;
    v_file := btrim(coalesce(p_data->>'file', ''));
    if v_file <> '' and (v_kind <> 'book' or length(v_file) > 500 or v_file !~ '^https://[^\s"''<>\\]+$') then
      return jsonb_build_object('ok', false, 'error', 'file');
    end if;
    if v_kind = 'book' and v_book->>'format' = 'print' and not (book_opts()->>'print')::boolean then
      return jsonb_build_object('ok', false, 'error', 'print_off');
    end if;
    perform set_config('cbt.detail', left(v_kind || ' ' || v_item::text, 120), true);
    update public.cbt_store_items set kind = v_kind, book = v_book where id = v_item;
    if v_file = '' then delete from store_book_files where item_id = v_item;
    else insert into store_book_files (item_id, url) values (v_item, v_file)
         on conflict (item_id) do update set url = excluded.url, updated_at = now();
    end if;
    return jsonb_build_object('ok', true);
  elsif p_action = 'opts' then
    -- {books: true|false, print: true|false}; a missing key keeps its value
    if (p_data ? 'books' and jsonb_typeof(p_data->'books') <> 'boolean') or (p_data ? 'print' and jsonb_typeof(p_data->'print') <> 'boolean') then
      return jsonb_build_object('ok', false, 'error', 'opts');
    end if;
    perform set_config('cbt.detail', left('books ' || coalesce(p_data->>'books', '-') || ' print ' || coalesce(p_data->>'print', '-'), 120), true);
    insert into store_book_opts (id, books_on, print_on)
    values (1, coalesce((p_data->>'books')::boolean, (book_opts()->>'on')::boolean), coalesce((p_data->>'print')::boolean, (book_opts()->>'print')::boolean))
    on conflict (id) do update set books_on = excluded.books_on, print_on = excluded.print_on, updated_at = now();
    return jsonb_build_object('ok', true, 'opts', book_opts());
  end if;
  return jsonb_build_object('ok', false, 'error', 'action');
end $$;
revoke all on function public.cbt_admin_store_book(text, text, jsonb) from public;
grant execute on function public.cbt_admin_store_book(text, text, jsonb) to anon, authenticated;

select 'v131 installed: Books & PDFs on the store — now run supabase_v35_admin_team.sql again' as status;
