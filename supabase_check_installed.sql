-- Which SQL files are installed? Read only: it changes nothing. Run in Supabase → SQL Editor.
-- Every row is one supabase_v*.sql file and one function that only that file makes.
-- "MISSING" = run that file (in the order shown, top to bottom), then run supabase_v35_admin_team.sql once at the end.
-- one result table (the SQL Editor shows only the last result of a script)
select n, file, status from (
select f.n, f.file, case when to_regproc(f.fn) is not null then 'ok' else 'MISSING — run this file' end as status
from (values
  (1, 'supabase_v52_coupons_refer.sql',        'public.cbt_admin_refer'),
  (2, 'supabase_v53_refer_fixes.sql',          'public.cbt_admin_refer_min'),
  (3, 'supabase_v54_store_map.sql',            'public.cbt_store_map'),
  (4, 'supabase_v55_qbank.sql',                'public.cbt_admin_qbank'),
  (5, 'supabase_v57_social.sql',               'public.cbt_admin_social'),
  (6, 'supabase_v58_wallet_history.sql',       'public.cbt_admin_refer_put'),
  (7, 'supabase_v59_money_month.sql',          'public.cbt_admin_money'),
  (8, 'supabase_v60_coupons_many.sql',         'public.cbt_store_coupons_public'),
  (9, 'supabase_v61_tests_page.sql',           'public.cbt_admin_store_look'),
  (10, 'supabase_v62_admin_guard.sql',         'cbt_private.sec_cat'),
  (11, 'supabase_v63_telegram_alerts.sql',     'public.cbt_admin_telegram'),
  (12, 'supabase_v64_series_page.sql',         'public.cbt_admin_series_meta'),
  (13, 'supabase_v65_auth.sql',                'public.student_signin'),
  (14, 'supabase_v66_tracker_keep.sql',        'cbt_private.keep_trk'),
  (15, 'supabase_v67_test_reviews.sql',        'public.cbt_admin_test_reviews'),
  (16, 'supabase_v68_reattempt_cheat_pdf.sql', 'public.cbt_admin_suspects'),
  (17, 'supabase_v69_test_chapters.sql',       'public.cbt_test_chapters'),
  (18, 'supabase_v70_ops.sql',                 'public.cbt_admin_ops'),
  (19, 'supabase_v72_owner_profile.sql',       'public.cbt_admin_profile'),
  (21, 'supabase_v80_access_check.sql',        'public.cbt_admin_access_check'),
  (23, 'supabase_v88_qotd.sql',                'public.cbt_admin_qotd')
  ) as f(n, file, fn)
union all
-- v71 changes an existing function: 'ok' when its text has the new code
select 22, 'supabase_v71_refer_code.sql', case when to_regprocedure('cbt_private.refer_code_for(text,text,text)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.refer_code_for(text,text,text)')) like '%''asp''%' then 'ok' else 'MISSING — run this file' end
union all
-- v73 makes no function: 'ok' when its one-time step has run
select 23, 'supabase_v73_contacts.sql', case when exists (select 1 from cbt_private.settings where key = 'contacts_perm_seeded') then 'ok' else 'MISSING — run supabase_v35_admin_team.sql, then this file' end
union all
-- v74 changes existing functions: 'ok' when the email/Google login must type the access code once (review F-02)
select 24, 'supabase_v74_login_code_once.sql', case when to_regprocedure('public.student_signin(text)') is not null
  and pg_get_functiondef(to_regprocedure('public.student_signin(text)')) like '%need_code%' then 'ok' else 'MISSING — run this file' end
union all
-- v82 makes no function: 'ok' when the cron key exists and the minute job sends it (review F-05; then set CRON_KEY in send-push)
select 25, 'supabase_v82_cron_key.sql', case when exists (select 1 from cbt_private.settings where key = 'cron_key')
  and (exists (select 1 from cron.job where jobname = 'cbt-test-alerts' and command like '%x-cron-key%')
       or (exists (select 1 from cron.job where jobname = 'cbt-test-alerts' and command like '%alerts_tick%')   -- v116 sends the header itself
           and coalesce(pg_get_functiondef(to_regprocedure('cbt_private.alerts_tick()')), '') like '%x-cron-key%')) then 'ok' else 'MISSING — run this file' end
union all
-- v81 changes an existing function: 'ok' when submitting a test has the size limits (review V1)
select 26, 'supabase_v81_submit_limits.sql', case when to_regprocedure('public.cbt_submit(text,text,text,uuid,jsonb,text)') is not null
  and pg_get_functiondef(coalesce(to_regprocedure('cbt_private.cbt_submit__v81(text,text,text,uuid,jsonb,text)'), to_regprocedure('public.cbt_submit(text,text,text,uuid,jsonb,text)'))) like '%v81: the same limit%' then 'ok' else 'MISSING — run this file' end
union all
-- v83 changes existing functions: 'ok' when both push functions have the owner check (review V2)
select 27, 'supabase_v83_push_owner.sql', case when to_regprocedure('public.cbt_push_save(text,text,text,jsonb,boolean)') is not null
  and to_regprocedure('public.cbt_push_rotate(text,jsonb,text)') is not null
  and pg_get_functiondef(to_regprocedure('public.cbt_push_save(text,text,text,jsonb,boolean)')) like '%v83: a link already saved%'
  and pg_get_functiondef(to_regprocedure('public.cbt_push_rotate(text,jsonb,text)')) like '%v83: a link already saved for another%' then 'ok' else 'MISSING — run this file' end
union all
-- v84 makes no function: 'ok' when all 12 database rules are there; a lower number means some were skipped (see the file)
select 28, 'supabase_v84_table_checks.sql', case (select count(*) from pg_constraint where conname like 'v84\_%' and connamespace = 'cbt_private'::regnamespace)
  when 12 then 'ok' when 0 then 'MISSING — run this file'
  else 'PARTLY — ' || (select count(*) from pg_constraint where conname like 'v84\_%' and connamespace = 'cbt_private'::regnamespace) || ' of 12 rules; run the file again and read its table' end
union all
select 29, 'supabase_v85_resource_folders.sql', case when exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'series_meta' and column_name = 'res_order')
  and exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'test_pdfs' and column_name = 'folder')
  and to_regprocedure('cbt_private.cbt_admin_files__core(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_files__core(text,text,jsonb)')) like '%''order''%' then 'ok'
  when exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'series_meta' and column_name = 'res_order')
  then 'run supabase_v35_admin_team.sql again' else 'MISSING — run this file' end
union all
select 30, 'supabase_v87_doubts.sql', case when to_regprocedure('public.cbt_doubt_ask(text,text,text,text,integer,text,text)') is not null
  and to_regprocedure('public.cbt_doubts_list(text,text,text)') is not null and to_regprocedure('public.cbt_admin_doubts(text,text,jsonb)') is not null
  and to_regprocedure('cbt_private.cbt_admin_doubts__core(text,text,jsonb)') is not null then 'ok'
  when to_regprocedure('public.cbt_doubt_ask(text,text,text,text,integer,text,text)') is not null then 'run supabase_v35_admin_team.sql again'
  else 'MISSING — run this file' end
union all
select 31, 'supabase_v90_plans.sql', case when to_regprocedure('public.cbt_plans()') is not null
  and to_regprocedure('cbt_private.cbt_admin_plans__core(text,text,jsonb)') is not null then 'ok'
  when to_regprocedure('public.cbt_plans()') is not null then 'run supabase_v35_admin_team.sql again'
  else 'MISSING — run this file' end
union all
select 32, 'supabase_v91_plan_access.sql', case when to_regprocedure('public.cbt_my_plan(text,text,text)') is not null
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
         and p.proname in ('cbt_qb_next', 'cbt_qb_check', 'cbt_gen_create', 'cbt_pyq_chapter', 'cbt_doubt_ask')
         and pg_get_functiondef(p.oid) like '%plan_use%') < 5 then 'run this file again (an older file took the plan checks out)'
  when to_regprocedure('public.cbt_my_plan(text,text,text)') is not null
  and to_regprocedure('cbt_private.cbt_admin_plan_access__core(text,text,jsonb)') is not null then 'ok'
  when to_regprocedure('public.cbt_my_plan(text,text,text)') is not null then 'run supabase_v35_admin_team.sql again'
  else 'MISSING — run this file' end
union all
-- v92 changes existing functions: 'ok' when a page offset in "My mistakes" is capped and the admin reviews / suspects read their input after the admin check
select 33, 'supabase_v92_error_hardening.sql', case when to_regprocedure('public.cbt_mistakes(text,text,text,integer,integer,text,text)') is not null
  and to_regprocedure('cbt_private.cbt_admin_reviews__core(text,text,jsonb)') is not null
  and to_regprocedure('cbt_private.cbt_admin_suspects__core(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('public.cbt_mistakes(text,text,text,integer,integer,text,text)')) like '%100000%'
  and pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_reviews__core(text,text,jsonb)')) like '%v92: the id is read only after%'
  and pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_suspects__core(text,text,jsonb)')) like '%v92: read only after the admin check%' then 'ok' else 'MISSING — run this file' end
union all
-- v94: 'ok' when "Turn locks on", the overall rank and the admin sign-in pause no longer clear a table without WHERE
select 34, 'supabase_v94_where_fix.sql', case when to_regprocedure('cbt_private.cbt_admin_plan_access__core(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_plan_access__core(text,text,jsonb)')) like '%delete from plan_usage where true%'
  and pg_get_functiondef(to_regprocedure('cbt_private.overall_refresh()')) like '%delete from overall_rank where true%'
  and pg_get_functiondef(to_regprocedure('cbt_private.admin_ok(text)')) like '%delete from admin_fail_log where true%' then 'ok'
  when to_regprocedure('public.cbt_admin_plan_access(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('public.cbt_admin_plan_access(text,text,jsonb)')) like '%delete from plan_usage where true%'
  then 'run supabase_v35_admin_team.sql again'
  else 'MISSING — run this file, then supabase_v35_admin_team.sql' end
union all
-- v95: 'ok' when the promotions board is in: influencer codes, leads, commission per series in the admin function
select 35, 'supabase_v95_promo_board.sql', case when to_regprocedure('public.cbt_promo_lead(text,text,text,text)') is not null
  and to_regprocedure('public.cbt_promo_use(text,text,text)') is not null
  and to_regprocedure('cbt_private.cbt_admin_promos__core(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_promos__core(text,text,jsonb)')) like '%cbt_promo_rates%' then 'ok'
  else 'MISSING — run this file' end
union all
-- v96: 'ok' when a promotion commission can be a % of the price and set for everyone at once
select 36, 'supabase_v96_promo_percent.sql', case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cbt_promo_rates' and column_name = 'pct')
  and to_regprocedure('cbt_private.cbt_admin_promos__core(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_promos__core(text,text,jsonb)')) like '%rates_all%' then 'ok'
  else 'MISSING — run this file (after v95)' end
union all
-- v97: 'ok' when Level Up is in: XP, streak and the leaderboard of every student
select 37, 'supabase_v97_levelup.sql', case when to_regclass('cbt_private.xp_board') is not null
  and to_regprocedure('public.cbt_xp_me(text,text,text)') is not null
  and to_regprocedure('public.cbt_xp_board(text,text,text,text)') is not null then 'ok'
  else 'MISSING — run this file' end
union all
-- v98: 'ok' when the weekly leagues are in: level by league, climb / hold / drop zones
select 38, 'supabase_v98_leagues.sql', case when to_regclass('cbt_private.league_member') is not null
  and to_regprocedure('public.cbt_league(text,text,text)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.xp_save(uuid)')) like '%league_join%' then 'ok'
  else 'MISSING — run this file (after v97)' end
union all
-- v99: 'ok' when a climb needs the XP Mark too (zone "ready")
select 39, 'supabase_v99_xp_marks.sql', case when to_regprocedure('cbt_private.lv_mark(integer)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.league_close(date)')) like '%lv_mark%' then 'ok'
  else 'MISSING — run this file (after v98)' end
union all
-- v100: 'ok' when the store can set a series for CBSE / CUET
-- (after v35 the real code is in cbt_private.cbt_admin_store_layout__core; the public one is only the permission wrapper)
select 40, 'supabase_v100_student_category.sql', case when coalesce(pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_store_layout__core(text,text,jsonb)')),
    pg_get_functiondef(to_regprocedure('public.cbt_admin_store_layout(text,text,jsonb)'))) like '%cuet%' then 'ok'
  else 'MISSING — run this file' end
union all
-- v101: 'ok' when My purchases (receipts) and the account deletion request are in
select 41, 'supabase_v101_orders_delete.sql', case when to_regprocedure('public.cbt_my_orders(text,text,text)') is not null
  and to_regprocedure('public.cbt_delete_request(text,text,text,text)') is not null
  and to_regclass('cbt_private.delete_requests') is not null then 'ok'
  else 'MISSING — run this file (after v100)' end
union all
-- v102: 'ok' when the owner can see and handle account deletion requests (run v35 again after it)
select 42, 'supabase_v102_delete_requests.sql', case when to_regprocedure('public.cbt_admin_delreq(text,text,jsonb)') is not null
  and to_regprocedure('cbt_private.cbt_admin_delreq__core(text,text,jsonb)') is not null then 'ok'
  when to_regprocedure('public.cbt_admin_delreq(text,text,jsonb)') is not null then 'run supabase_v35_admin_team.sql again'
  else 'MISSING — run this file (after v101), then v35 again' end
union all
-- v103: 'ok' when free access (given in Students → access) shows in My purchases with a receipt
select 43, 'supabase_v103_free_access.sql', case when to_regclass('cbt_private.access_dates') is not null
  and pg_get_functiondef(to_regprocedure('public.cbt_my_orders(text,text,text)')) like '%''free''%' then 'ok'
  else 'MISSING — run this file (after v101)' end
union all
-- v104: 'ok' when the series page extras (video, other details, FAQs, study material) are installed
select 44, 'supabase_v104_series_extra.sql', case when to_regprocedure('public.cbt_admin_series_extra(text,text,jsonb)') is not null
  and to_regclass('cbt_private.series_extra') is not null then 'ok'
  else 'MISSING — run this file (after v64), then v35 again' end
union all
-- v105: 'ok' when the receipt can say how an order was paid (UPI / Wallet / Free, last 4 of the transaction id)
select 45, 'supabase_v105_receipt_payment.sql', case when pg_get_functiondef(to_regprocedure('public.cbt_my_orders(text,text,text)')) like '%''via''%' then 'ok'
  else 'MISSING — run this file (after v103)' end
union all
-- v106: 'ok' when Flash cards (decks the admin writes) are installed
select 46, 'supabase_v106_flash_cards.sql', case when to_regprocedure('public.cbt_admin_flash(text,text,jsonb)') is not null
  and to_regclass('cbt_private.flash_decks') is not null then 'ok'
  else 'MISSING — run this file (after v91 and v104), then v35 again' end
union all
-- v107: 'ok' when one open test per account and the device check are in
select 47, 'supabase_v107_one_device.sql', case when exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'sessions' and column_name = 'device')
  and pg_get_functiondef(to_regprocedure('public.cbt_start(text,text,text,uuid)')) like '%running_elsewhere%' then 'ok'
  else 'MISSING — run this file (after v106)' end
union all
-- v108: 'ok' when Question of the Day can take a written question or one from a test series (run v35 again after it)
select 48, 'supabase_v108_qotd_sources.sql', case when to_regprocedure('cbt_private.cbt_admin_qotd_add__core(text,text,jsonb)') is not null then 'ok'
  when to_regprocedure('public.cbt_admin_qotd_add(text,text,jsonb)') is not null then 'run supabase_v35_admin_team.sql again'
  else 'MISSING — run this file' end
union all
-- v107 (folder cards): 'ok' when a test folder can hold Drive entries of one or two PDFs (Test studio → folder → Resource)
select 49, 'supabase_v107_folder_cards.sql', case when exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'series_files' and column_name = 'grp') then 'ok'
  else 'MISSING — run this file (after v106), then v35 again' end
union all
-- v109: 'ok' when a Drive resource can be edited and previewed from its folder (run v35 again after it)
select 50, 'supabase_v109_resource_edit.sql', case when to_regprocedure('cbt_private.cbt_admin_files__core(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_files__core(text,text,jsonb)')) like '%''v109''%' then 'ok'
  when pg_get_functiondef(to_regprocedure('public.cbt_admin_files(text,text,jsonb)')) like '%''v109''%' then 'run supabase_v35_admin_team.sql again'
  else 'MISSING — run this file (after v107 folder cards), then v35 again' end
union all
-- v110: 'ok' when an attempt whose time is over can no longer block the next test (fix for v107)
select 51, 'supabase_v110_open_test_fix.sql', case when pg_get_functiondef(to_regprocedure('public.cbt_start(text,text,text,uuid)')) like '%other_open%' then 'ok'
  else 'MISSING — run this file (after v107 one device)' end
union all
-- v111: 'ok' when a student's reviews stay after the student is deleted (run v35 again after it)
select 52, 'supabase_v111_keep_reviews.sql', case when exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'test_reviews' and column_name = 'name')
  and not exists (select 1 from pg_constraint where conrelid = 'cbt_private.test_reviews'::regclass and contype = 'f' and confrelid = 'cbt_private.students'::regclass)
  and pg_get_functiondef(to_regprocedure('cbt_private.student_wipe()')) like '%v111%' then 'ok'
  else 'MISSING — run this file (after v67 and v47), then v35 again' end
union all
-- v112: 'ok' when old reviews keep their name and number (a review is a snapshot); run v35 again after it
select 53, 'supabase_v112_freeze_reviews.sql', case when to_regprocedure('public.cbt_review_freeze()') is not null
  and exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'test_reviews' and column_name = 'mobile') then 'ok'
  else 'MISSING — run this file (after v111), then v35 again' end
union all
-- v113: 'ok' when a corrected answer key (or marks) counts every result of the test again
select 54, 'supabase_v113_regrade_on_key_change.sql', case when to_regprocedure('cbt_private.regrade_test(uuid)') is not null
  and exists (select 1 from pg_trigger where tgname = 'test_regrade' and tgrelid = 'cbt_private.tests'::regclass) then 'ok'
  else 'MISSING — run this file (after v112)' end
union all
-- v114: 'ok' when students can report a question from a result (reports show in Admin → Doubts)
select 55, 'supabase_v114_question_reports.sql', case when to_regprocedure('public.cbt_q_report(text,text,text,text,integer,text,text)') is not null
  and exists (select 1 from information_schema.columns where table_schema = 'cbt_private' and table_name = 'doubts' and column_name = 'kind')
  and (pg_get_functiondef(coalesce(to_regprocedure('cbt_private.cbt_admin_doubts__core(text,text,jsonb)'), to_regprocedure('public.cbt_admin_doubts(text,text,jsonb)'))) like '%v114%') then 'ok'
  else 'MISSING — run this file (after v113)' end
union all
-- v115: 'ok' when the attacker-test fixes are in (XP dated by the first right answer, request limits per day)
select 56, 'supabase_v115_pentest_fixes.sql', case when exists (select 1 from information_schema.columns
    where table_schema = 'cbt_private' and table_name = 'pyq_progress' and column_name = 'first_ok_at')
  and pg_get_functiondef(to_regprocedure('cbt_private.xp_calc(uuid)')) like '%first_ok_at%'
  and pg_get_functiondef(to_regprocedure('public.cbt_request_access(text,text)')) like '%P-02%' then 'ok'
  else 'MISSING — run this file (after v114; again after re-running v42, v45, v63, v91, v93, v95 or v98)' end
union all
-- v116: 'ok' when the light store lists exist and the minute timer calls send-push only when an alert is due
select 57, 'supabase_v116_light_store_and_timer.sql', case when to_regprocedure('public.cbt_store_lite()') is not null
  and to_regprocedure('public.cbt_media(text,text)') is not null
  and exists (select 1 from cron.job where jobname = 'cbt-test-alerts' and command like '%alerts_tick%') then 'ok'
  else 'MISSING — run this file (after v115; again after re-running v36 or v82)' end
union all
-- v131: 'ok' when the store sells Books & PDFs (book details, the paid PDF link, delivery addresses); run v35 again after it
select 58, 'supabase_v131_store_books.sql', case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cbt_store_items' and column_name = 'kind')
  and to_regprocedure('public.cbt_store_book_get(text,text)') is not null and to_regprocedure('public.cbt_store_ship(text,text,jsonb)') is not null
  and pg_get_functiondef(to_regprocedure('public.cbt_store()')) like '%''kind''%' then 'ok'
  else 'MISSING — run this file, then v35 again (run it again after re-running v13 or v54)' end
union all
-- v132: 'ok' when a store item may cost 0 (free enrolment) and an admin can give a series to many students; run v35 again after it
select 59, 'supabase_v132_free_enrol.sql', case when to_regprocedure('public.cbt_store_enrol_free(uuid,text,text,text)') is not null
  and to_regprocedure('public.cbt_admin_access_bulk(text,text,jsonb)') is not null
  and pg_get_constraintdef((select oid from pg_constraint where conname = 'cbt_store_items_safe')) like '%price >= 0%' then 'ok'
  else 'MISSING — run this file (after v131), then v35 again' end
union all
-- v133: 'ok' when the light review list exists and cbt_media can give one review photo (needs v116)
select 60, 'supabase_v133_review_photos.sql', case when to_regprocedure('public.cbt_store_reviews_lite()') is not null
  and (pg_get_functiondef('public.cbt_media(text,text)'::regprocedure) like '%review%'
       or coalesce(pg_get_functiondef(to_regproc('cbt_private.media_raw')), '') like '%review%') then 'ok'   -- v155 moved the pictures to media_raw
  else 'MISSING — run this file (after v116; run it again if you ever re-run v116)' end
union all
-- v137: 'ok' when the store can tell a student whether their order is approved (waiting / approved card, Bought)
select 61, 'supabase_v137_order_status.sql', case when to_regprocedure('public.cbt_store_order_status(text,text)') is not null
  then 'ok' else 'MISSING — run this file (after v131)' end
union all
-- v138: 'ok' when the admin store list sends a photo version (img_v) instead of the photo; run v35 again after it
-- (after v35 the real code is in cbt_private.cbt_admin_store__core)
select 62, 'supabase_v138_admin_light_store.sql', case when coalesce(pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)')),
    pg_get_functiondef('public.cbt_admin_store(text,text,jsonb)'::regprocedure)) like '%img_v%'
  then 'ok' else 'MISSING — run this file (after v137), then v35 again (run it again after re-running v132)' end
union all
-- v139: 'ok' when a series can bring a free gift (Admin -> Coupons & refer -> Free gift); run v35 again after it
select 63, 'supabase_v139_free_gift.sql', case when to_regprocedure('public.cbt_store_gift(text,text,text)') is null then 'MISSING — run this file (after v138), then v35 again'
  when to_regprocedure('cbt_private.cbt_admin_store_gift__core(text,text,jsonb)') is null then 'Run supabase_v35_admin_team.sql again (team members)' else 'ok' end
union all
-- v141: 'ok' when Admin -> Free gift can list the students who did not get their gift; run v35 again after it
select 64, 'supabase_v141_gift_missed.sql', case when to_regprocedure('public.cbt_admin_gift_missed(text,text,jsonb)') is null then 'MISSING — run this file (after v139), then v35 again'
  when pg_get_functiondef('public.cbt_catalog(text,text,text)'::regprocedure) not like '%gift_marks%' then 'Run this file again (gifts under Free in My Test Series)'
  when to_regprocedure('cbt_private.cbt_admin_gift_missed__core(text,text,jsonb)') is null then 'Run supabase_v35_admin_team.sql again (team members)' else 'ok' end
union all
-- v142: 'ok' when a student can take all the gifts of an offer; run v35 again after it
select 65, 'supabase_v142_all_gifts.sql', case when to_regprocedure('cbt_private.gift_names(uuid[])') is null then 'MISSING — run this file (after v141), then v35 again'
  when coalesce(pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_store_gift__core(text,text,jsonb)')), '') not like '%excluded.pick%'
    or coalesce(pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_gift_missed__core(text,text,jsonb)')), '') not like '%v142%' then 'Run this file again, then supabase_v35_admin_team.sql' else 'ok' end
union all
-- v143: 'ok' when test pictures, covers, notice pictures, schedules and demo files can come from Cloudflare
select 66, 'supabase_v143_pics_from_cloudflare.sql', case when to_regprocedure('public.cbt_lite(text,jsonb)') is not null
  and to_regprocedure('public.cbt_pic(text)') is not null and to_regclass('cbt_pics.pics') is not null
  then 'ok' else 'MISSING — run this file (after v142)' end
union all
-- v144: 'ok' when a wallet order that was rejected is checked before it is approved again
select 67, 'supabase_v144_wallet_guard.sql', case when coalesce(pg_get_functiondef(to_regprocedure('cbt_private.wallet_guard()')), '') like '%v144%'
  then 'ok' else 'MISSING — run this file (after v143)' end
union all
-- v145: 'ok' when Admin -> Orders shows every waiting payment, not only those of the latest 300 orders
select 68, 'supabase_v145_orders_not_hidden.sql', case when coalesce(pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)')),
    pg_get_functiondef('public.cbt_admin_store(text,text,jsonb)'::regprocedure)) like '%v145%'
  then 'ok' else 'MISSING — run this file (after v144; again after re-running v138)' end
union all
-- v146: 'ok' when Orders and Payments can load every order of a period
select 69, 'supabase_v146_orders_by_date.sql', case when coalesce(pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)')),
    pg_get_functiondef('public.cbt_admin_store(text,text,jsonb)'::regprocedure)) like '%v146%'
  then 'ok' else 'MISSING — run this file (after v145; again after re-running v138)' end
union all
-- v147: 'ok' when Admin -> Wallets works
select 70, 'supabase_v147_wallets.sql', case when coalesce(pg_get_functiondef(coalesce(to_regprocedure('cbt_private.cbt_admin_refer__core(text,text,jsonb)'),
    to_regprocedure('public.cbt_admin_refer(text,text,jsonb)'))), '') like '%v147%'
  then 'ok' else 'MISSING — run this file (after v146; again after re-running v52)' end
union all
-- v148: 'ok' when money paid from the wallet counts in Payments
select 71, 'supabase_v148_wallet_in_totals.sql', case when coalesce(pg_get_functiondef(coalesce(to_regprocedure('cbt_private.cbt_admin_payments__core(text,text,jsonb)'),
    to_regprocedure('public.cbt_admin_payments(text,text,jsonb)'))), '') like '%v148%'
  then 'ok' else 'MISSING — run this file (after v147; again after re-running v29)' end
union all
-- v149: 'ok' when Orders and Payments ask only for new or changed orders
select 72, 'supabase_v149_orders_sync.sql', case when coalesce(pg_get_functiondef(to_regprocedure('cbt_private.cbt_admin_store__core(text,text,jsonb)')),
    pg_get_functiondef('public.cbt_admin_store(text,text,jsonb)'::regprocedure)) like '%v149%'
  then 'ok' else 'MISSING — run this file (after v148; again after re-running v138 + v146)' end
union all
-- v150: 'ok' when the schedule of a test series (PDF or Drive link) shows on the store too
select 73, 'supabase_v150_series_schedule.sql', case when to_regprocedure('cbt_private.store_series_schedule(uuid)') is not null
    and pg_get_functiondef('public.cbt_store_schedules()'::regprocedure) like '%v150%'
  then 'ok' else 'MISSING — run this file (after v149; again after re-running v18)' end
union all
-- v151: 'ok' when a number change asks for the access code and the admin finds students by their old number
select 74, 'supabase_v151_change_number_safely.sql', case when pg_get_functiondef('public.cbt_me(text,text,text,text,jsonb)'::regprocedure) like '%code_locked%'
    and pg_get_functiondef('cbt_private.move_mobile(uuid,text,text,boolean)'::regprocedure) like '%: a waiting deletion request%'
    and coalesce(pg_get_functiondef(coalesce(to_regprocedure('cbt_private.cbt_admin_edit__core(text,text,jsonb)'),
      to_regprocedure('public.cbt_admin_edit(text,text,jsonb)'))), '') like '%: every number change%'
  then 'ok' else 'MISSING — run this file (after v150; again after re-running v44 or v126)' end
union all
-- v152: 'ok' when nobody who pays after the gift offer stopped gets or is listed for a gift
select 75, 'supabase_v152_gift_time_over.sql', case when coalesce(pg_get_functiondef(coalesce(to_regprocedure('cbt_private.cbt_admin_gift_missed__core(text,text,jsonb)'),
    to_regprocedure('public.cbt_admin_gift_missed(text,text,jsonb)'))), '') like '%v152%'
    and coalesce(pg_get_functiondef(coalesce(to_regprocedure('cbt_private.cbt_admin_store_gift__core(text,text,jsonb)'),
    to_regprocedure('public.cbt_admin_store_gift(text,text,jsonb)'))), '') like '%v152%'
    and pg_get_functiondef('public.cbt_store_paid(text,text,text,text)'::regprocedure) like '%gift_over%'
    and exists (select 1 from pg_trigger where tgname = 'cbt_store_orders_gift_late')
  then 'ok' else 'MISSING — run this file (after v142; again after re-running v53, v139, v141 or v142)' end
union all
-- v153: 'ok' when the chosen 3D avatar is kept on the account and shown in the league and the ranks
select 76, 'supabase_v153_avatars.sql', case when to_regprocedure('cbt_private.keep_face(jsonb)') is not null
    and pg_get_functiondef('public.cbt_keep(text,text,text,text,jsonb)'::regprocedure) like '%keep_face%'
    and pg_get_functiondef('public.cbt_league(text,text,text)'::regprocedure) like '%face_of%'
    and pg_get_functiondef('public.cbt_xp_board(text,text,text,text)'::regprocedure) like '%face_of%'
  then 'ok' else 'MISSING — run this file (after v99; again after re-running v66, v98 or v99)' end
union all
-- v154: 'ok' when gender, date of birth and state are kept on the account
select 77, 'supabase_v154_profile_details.sql', case when
    pg_get_functiondef('public.cbt_keep(text,text,text,text,jsonb)'::regprocedure) like '%more2%'
  then 'ok' else 'MISSING — run this file (after v153 avatars; again after re-running it or v66)' end
union all
-- v155: 'ok' when the launch hardening is in place (also catches a later re-run of an old file that undid it)
select 78, 'supabase_v155_launch_hardening.sql', case when to_regprocedure('public.cbt_media_v(text,text,text)') is not null
    and to_regprocedure('cbt_private.ip_net(text)') is not null
    and pg_get_functiondef('cbt_private.adm_raw_ip()'::regprocedure) like '%ip_net%' and pg_get_functiondef('public.cbt_store_ip()'::regprocedure) like '%ip_net%'
    and pg_get_functiondef('cbt_private.book_ip()'::regprocedure) like '%ip_net%' and pg_get_functiondef('public.cbt_request_access(text,text)'::regprocedure) like '%ip_net%'
    and pg_get_functiondef('cbt_private.auth(text,text,text)'::regprocedure) like '%A26-04%'
    and pg_get_functiondef('public.cbt_submit(text,text,text,uuid,jsonb,text)'::regprocedure) like '%running_elsewhere%'
    and pg_get_functiondef('public.cbt_media(text,text)'::regprocedure) like '%media_raw%' and pg_get_functiondef('public.cbt_pic(text)'::regprocedure) like '%pic_ok%'
    and pg_get_functiondef('public.cbt_leaderboard(text,text,text,uuid)'::regprocedure) like '%kept_ranks%' and pg_get_functiondef('public.cbt_lite(text,jsonb)'::regprocedure) like '%p_have%'
    and (select count(*) from pg_trigger where tgname in ('mistake_done_guard', 'push_subs_cap')) = 2
    and pg_get_functiondef('public.cbt_store_order(uuid,text,text)'::regprocedure) like '%gen_random_uuid%'
    and not has_function_privilege('anon', 'public.cbt_store()', 'execute') and not has_function_privilege('anon', 'public.cbt_banners()', 'execute')
    and not has_function_privilege('anon', 'public.cbt_store_look()', 'execute') and not has_function_privilege('anon', 'public.cbt_store_reviews()', 'execute')
  then 'ok' else 'MISSING — run this file (last of all; again after re-running an older file)' endunion all
-- v156: 'ok' when a schedule saved on a store card goes into its series (app and store show the same one)
select 79, 'supabase_v156_one_schedule.sql', case when to_regprocedure('cbt_private.sched_to_series(uuid)') is not null
    and (select count(*) from pg_trigger where tgname in ('cbt_store_files_one_schedule', 'cbt_store_items_one_schedule')) = 2
  then 'ok' else 'MISSING — run this file (after v155; once)' end
) x
order by n;
