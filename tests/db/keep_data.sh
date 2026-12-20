#!/usr/bin/env bash
# Proves that installing the new database files changes NO existing data: builds a throw-away database as it was
# before them, adds made-up students (results, XP, ranks, series access, orders, coupons, wallet, referrals, phones,
# logins), takes a snapshot of every row and of what each student and the owner see, runs the new files, compares,
# runs them a second time and compares again. Never point this at the real database.
# Usage (PG* variables point at an EMPTY throw-away database):
#   tests/db/keep_data.sh [BASE_DIR]
#   BASE_DIR: a checkout of the commit before the new files (git worktree add /tmp/base <commit>); without it this
#   checkout is built up to the first new file.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${PGHOST:-}" in *supabase*) echo "Refusing to run against Supabase."; exit 1 ;; esac
NEW="v117_new_code_unlinks_login v118_qbank_picture_check v119_check_code_like_auth v120_practice_key_after_lock
 v121_own_test_held_questions v122_mask_number_history v123_lang_orders_need_store v124_wallet_moves_with_number
 v125_coupon_claims_expire v126_refer_follows_student v127_my_orders_after_delete v128_social_link_userinfo"
export PGOPTIONS='-c client_min_messages=warning'
Q() { psql -v ON_ERROR_STOP=1 -q -X "$@"; }
first=$(echo $NEW | cut -d' ' -f1)
if [ -n "${1:-}" ]; then ( cd "$1" && bash tests/db/build.sh ); else ORDER_UNTIL=$first bash tests/db/build.sh; fi
Q -t -f tests/db/keep_data.sql
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
run_new() {
  for f in $NEW; do
    sed -E 's/^\s*create extension if not exists (pg_cron|pg_net)[^;]*;//I' "supabase_$f.sql" > "$tmp"
    Q -f "$tmp" >/dev/null || { echo "FAILED while running supabase_$f.sql ($1)"; exit 1; }
  done
}
run_new "first run";  Q -t -c "select keep_data.snap('after1')"
run_new "second run"; Q -t -c "select keep_data.snap('after2')"
Q -t -A -F ' | ' <<'SQL'
\set ON_ERROR_STOP 1
select 'views that change by themselves (clock), not compared: ' || count(*) from keep_data.out x join keep_data.out y
  on y.call = x.call and y.tag = 'before_b' where x.tag = 'before_a' and y.res is distinct from x.res;
select 'CHANGED by the first run: ' || kind || ' ' || item, was, now from keep_data.diff('before_a', 'after1');
select 'CHANGED by the second run: ' || kind || ' ' || item, was, now from keep_data.diff('after1', 'after2');
do $$
declare v_bad int; v_old text; v_new text;
begin
  -- the only function that may go: check_code(text, text), replaced by check_code(text, text, text default null)
  -- (one transaction in the SQL Editor, so there is no moment without it) with the same grants and settings
  select split_part(meta, ' | ', 1) || split_part(meta, ' | ', 2) || split_part(meta, ' | ', 3) into v_old
    from keep_data.fn where tag = 'before_a' and sig = 'cbt_private.check_code(text,text)';
  select split_part(meta, ' | ', 1) || split_part(meta, ' | ', 2) || split_part(meta, ' | ', 3) into v_new
    from keep_data.fn where tag = 'after1' and sig = 'cbt_private.check_code(text,text,text)';
  if v_old is distinct from v_new then raise exception 'check_code: grants/settings differ: % vs %', v_old, v_new; end if;
  select count(*) into v_bad from (select * from keep_data.diff('before_a', 'after1') union all select * from keep_data.diff('after1', 'after2')) d
   where not (d.kind = 'function' and d.item = 'cbt_private.check_code(text,text)' and d.now = 'GONE')
     -- v119 on purpose: a waiting request (no account yet) typed with a WRONG code now hears "invalid", not "pending"
     and not (d.kind = 'view' and d.item like '9100000005 %' and d.was = '{"ok": false, "error": "pending"}'
              and d.now = '{"ok": false, "error": "invalid"}');
  if v_bad > 0 then raise exception '% thing(s) that existed before the new files are different after them (listed above)', v_bad; end if;
  -- the new column and table start empty: nothing is filled in for the past
  if exists (select 1 from cbt_private.sessions where locked <> '{}'::jsonb) then raise exception 'sessions.locked was filled in'; end if;
  if exists (select 1 from cbt_private.vacated_mobiles) then raise exception 'vacated_mobiles was filled in'; end if;
end $$;
select 'KEEP-DATA PASSED: ' || (select count(*) from keep_data.tab where tag = 'after2') || ' tables, '
       || (select count(*) from keep_data.fn where tag = 'before_a') || ' functions/triggers, '
       || (select count(*) from keep_data.out where tag = 'before_a') || ' student/owner views identical after running the new files twice';
SQL
