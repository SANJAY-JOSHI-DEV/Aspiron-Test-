-- =====================================================================
--  v149: Orders and Payments ask only for orders that are new or changed (less egress)
--
--  27 Dec: the full-screen pages read every order at each opening: 3,045 orders = about 1.2 MB each time, growing with the orders.
--  New: cbt_admin_store('get') with {"sync": {"<group>": "<fingerprint>", ...}}
--    The orders are split by their code into 256 groups. The panel sends the fingerprints of the groups it has; the answer holds
--    only the groups that differ (an order added, changed or deleted), at most about 2000 orders at a time ("more").
--    "key": the phone keeps the orders locked (AES-GCM) with this key and never keeps the key itself, so the kept orders can be
--    read only after signing in with the right to see the Store.
--  Rights: those of cbt_admin_store 'get' (Store, view). Changes no order. Run once after v146 (v35 not needed). Safe to run again.
-- =====================================================================
create table if not exists cbt_private.sync_key (one boolean primary key default true check (one), key text not null);
insert into cbt_private.sync_key (key) values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict do nothing;
alter table cbt_private.sync_key enable row level security;
revoke all on cbt_private.sync_key from public, anon, authenticated;

do $do$
declare p regprocedure := coalesce(to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)'), to_regprocedure('public.cbt_admin_store(text,text,jsonb)'));
        d text; b text := '  if p_action = ''get'' and jsonb_typeof(p_data->''range'') = ''object'' then';
begin
  if p is null then raise exception 'v149: run supabase_v13_store.sql first'; end if;
  d := pg_get_functiondef(p);
  if d like '%v149%' then return; end if;
  if (length(d) - length(replace(d, b, ''))) <> length(b) then raise exception 'v149: run supabase_v146_orders_by_date.sql first, then this file; nothing was changed'; end if;
  d := replace(d, b, $n$  if p_action = 'get' and jsonb_typeof(p_data->'sync') = 'object' then   -- v149: only the groups of orders that changed
    return (with r as materialized (
        select (hashtext(o.code) & 255)::text as b, o.code,
               (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(o) - 'ip') where value not in ('null', '""')) as j
          from public.cbt_store_orders o),
      h as materialized (select r.b, count(*) as n, left(md5(string_agg(r.j::text, '' order by r.code)), 12) as h from r group by r.b),
      c as (select h.b, h.h, h.n, sum(h.n) over (order by h.b) - h.n as before from h where (p_data->'sync'->>h.b) is distinct from h.h),
      g as (select c.b, jsonb_build_object('h', c.h, 'o', jsonb_agg(r.j order by r.code)) as v from c join r on r.b = c.b where c.before < 2000 group by c.b, c.h)
      select jsonb_build_object('ok', true, 'sync', true, 'key', (select k.key from cbt_private.sync_key k), 'count', (select count(*) from r),
        'more', exists (select 1 from c where c.before >= 2000),
        'groups', coalesce((select jsonb_object_agg(g.b, g.v) from g), '{}'::jsonb),
        'gone', coalesce((select jsonb_agg(k) from jsonb_object_keys(p_data->'sync') k where not exists (select 1 from h where h.b = k)), '[]'::jsonb)));
  end if;

$n$ || b);
  execute d;   -- the same function with the same owner and rights
end $do$;

notify pgrst, 'reload schema';
select 'v149 installed: Orders and Payments ask only for what changed' as status;
