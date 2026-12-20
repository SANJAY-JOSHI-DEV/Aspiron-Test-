-- =====================================================================
--  v123: the order codes list of the language page needs the Store permission (security audit, admin_need)
--  cbt_admin_lang 'orders' (which language each store order was made in) gives the codes of every store order of the
--  last 120 days. It was open to every signed-in team member, even one with no permissions, while the orders
--  themselves need Store (view). Now it needs Store (view) too; "overview" stays open to every member.
--  The Orders page already needs Store, so nothing changes for the team in normal use.
--  This is the permission list of supabase_v35_admin_team.sql (admin_need) with only the marked line changed; the same
--  change is in v35, so running v35 again keeps it. If v35 gets new lines later, run v35 (not this file) again.
--  Run in Supabase -> SQL Editor after v122. Safe to run again. v35 does not need to run again.
-- =====================================================================

-- 'module:view' | 'module:manage' | 'any' (every signed-in member) | 'any_write' (same, but logged)
-- | 'owner' | 'owner_read' | 'ping' | null (unknown = refused for team members)
create or replace function cbt_private.admin_need(p_fn text, p_act text) returns text language sql immutable set search_path = cbt_private, public, pg_temp as $$
  select case p_fn
    when 'cbt_admin' then case
      when p_act = 'ping' then 'ping'
      when p_act in ('catalog', 'usage') then 'any'
      when p_act = 'students' then 'students:view'
      when p_act in ('student_add', 'student_approve', 'student_code', 'student_block', 'student_devices_reset',
                     'student_update', 'student_delete', 'grant') then 'students:manage'
      when p_act in ('test_get', 'reports') then 'content:view'
      when p_act in ('series_save', 'series_delete', 'folder_save', 'folder_delete', 'test_save', 'test_delete', 'test_stage',
                     'series_cover', 'file_put', 'file_delete', 'report_status', 'report_delete') then 'content:manage'
      when p_act in ('results', 'bookmark_stats') then 'results:view'
      when p_act = 'result_delete' then 'results:manage'
      when p_act = 'set_password' then 'password_only'
    end
    -- base-setup functions (their code is not in this repository)
    when 'cbt_admin2' then case when p_act = 'overview' then 'any' when p_act = 'analytics' then 'results:view'
                                when p_act = 'duplicate' then 'content:manage' when p_act = 'students_export' then 'students:view' end
    when 'cbt_admin3' then case when p_act = 'activity' then 'students:view' when p_act in ('live_tests', 'live') then 'results:view' end
    when 'cbt_admin_ann' then case when p_act in ('list', 'img') then 'messaging:view' else 'messaging:manage' end
    when 'cbt_admin_ann_aud'        then case when p_act = 'set' or p_act = 'forget' then 'messaging:manage' else 'messaging:view' end   -- v36
    when 'cbt_admin_practice' then case when p_act = 'list' then 'any' else 'content:manage' end
    when 'cbt_admin_pyq'            then case when p_act in ('list', 'papers', 'get', 'reports', 'free_get', 'dups', 'audit') then 'content:view' else 'content:manage' end   -- v93: + get, reports, free_get, dups, audit
    when 'cbt_admin_series_cover'   then case when p_act = 'get' then 'content:view' else 'content:manage' end
    when 'cbt_admin_series_msg'     then case when p_act = 'get' then 'any' else 'content:manage' end   -- v40
    when 'cbt_admin_lang'           then case when p_act = 'overview' then 'any' when p_act = 'orders' then 'store:view'   -- v123: orders = Store view
                                              when p_act = 'test_get' then 'content:view'
                                              when p_act = 'student_get' then 'students:view' when p_act = 'student_set' then 'students:manage'
                                              else 'content:manage' end   -- v41
    when 'cbt_admin_cheat'          then case when p_act = 'get' then 'integrity:view' else 'integrity:manage' end
    when 'cbt_admin_payments'       then case when p_act = 'get' then 'payments:view' else 'payments:manage' end
    when 'cbt_admin_store'          then case when p_act in ('get', 'series_cover') then 'store:view' else 'store:manage' end
    when 'cbt_admin_store_audit'    then 'store:view'
    when 'cbt_admin_store_explore'  then case when p_act = 'get' then 'store:view' else 'store:manage' end
    when 'cbt_admin_store_launch'   then case when p_act = 'get' then 'store:view' else 'store:manage' end
    when 'cbt_admin_store_layout'   then 'store:manage'
    when 'cbt_admin_store_order'    then 'store:manage'
    when 'cbt_admin_store_schedule' then 'store:manage'
    when 'cbt_admin_promos'         then case when p_act in ('get', 'orders', 'ping') then 'promotions:view' else 'promotions:manage' end
    when 'cbt_admin_banners'        then case when p_act = 'list' then 'messaging:view' else 'messaging:manage' end
    when 'cbt_admin_push_count'     then 'messaging:view'
    when 'cbt_admin_reviews'        then case when p_act = 'get' then 'reviews:view' else 'reviews:manage' end
    when 'cbt_admin_me'             then 'any'
    when 'cbt_admin_team'           then case when p_act = 'self_sessions' then 'any'
                                              when p_act in ('self_password', 'self_revoke') then 'any_write'
                                              when p_act = 'get' then 'owner_read' else 'owner' end
    when 'cbt_admin_2fa'            then case when p_act = 'status' then 'any' when p_act = 'reset' then 'owner' else 'any_write' end
    when 'cbt_admin_files'          then case when p_act = 'get' then 'content:view' else 'content:manage' end   -- v43
    when 'cbt_admin_edit'           then case when p_act in ('info', 'req_blocked') then 'students:view'
                                              when p_act in ('order_edit', 'order_delete') then 'store:manage' else 'students:manage' end   -- v44
    when 'cbt_admin_security'       then case when p_act in ('get', 'count') then 'owner_read' else 'owner' end   -- v47
    when 'cbt_admin_telegram'       then case when p_act = 'status' then 'owner_read' else 'owner' end   -- v63
    when 'cbt_admin_sheet'          then case when p_act = 'regrade' then 'results:manage' else 'results:view' end   -- v49
    when 'cbt_admin_ranks'          then 'results:view'   -- v50
    when 'cbt_admin_coupons'        then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v52
    when 'cbt_admin_refer'          then case when p_act in ('get', 'detail') then 'store:view' else 'store:manage' end   -- v52
    when 'cbt_admin_refer_put'      then 'store:manage'   -- v58
    when 'cbt_admin_money'          then 'payments:view'   -- v59
    when 'cbt_admin_refer_min'      then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v53
    when 'cbt_admin_qbank'          then case when p_act in ('stats', 'list', 'get') then 'content:view' else 'content:manage' end   -- v55
    when 'cbt_admin_qotd'           then case when p_act = 'list' then 'content:view' else 'content:manage' end   -- v87: Question of the Day
    when 'cbt_admin_qotd_add'       then case when p_act in ('series', 'test') then 'content:view' else 'content:manage' end   -- v93
    when 'cbt_admin_social'         then case when p_act = 'get' then 'messaging:view' else 'messaging:manage' end   -- v57
    when 'cbt_admin_store_look'     then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v61
    when 'cbt_admin_series_meta'    then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v64
    when 'cbt_admin_series_extra'   then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v104
    when 'cbt_admin_flash'          then case when p_act = 'list' then 'content:view' else 'content:manage' end   -- v106: Flash cards
    when 'cbt_admin_test_reviews'   then case when p_act = 'get' then 'reviews:view' else 'reviews:manage' end   -- v67
    when 'cbt_admin_series_posts'   then case when p_act = 'get' then 'content:view' else 'content:manage' end   -- v77
    when 'cbt_admin_doubts'         then case when p_act = 'get' then 'messaging:view' else 'messaging:manage' end   -- v87
    when 'cbt_admin_delreq'         then case when p_act = 'get' then 'students:view' else 'students:manage' end   -- v102
    when 'cbt_admin_plans'          then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v90
    when 'cbt_admin_plan_access'    then case when p_act = 'get' then 'store:view' else 'store:manage' end   -- v91
    when 'cbt_admin_suspects'       then case when p_act = 'ok' then 'integrity:manage' else 'integrity:view' end   -- v68
    when 'cbt_admin_test_pdf'       then case when p_act = 'get' then 'owner_read' else 'owner' end   -- v51: owner only, changes are logged
    when 'cbt_admin_profile'        then case when p_act = 'get' then 'owner_read' else 'owner' end   -- v72: owner only, changes are logged
    when 'cbt_admin_access_check'   then 'owner_read'   -- v80: owner only, read only
    when 'cbt_admin_ops'            then case when p_act in ('storage', 'costs') then 'owner_read' else 'owner' end   -- v70: owner only, changes are logged
  end
$$;
revoke all on function cbt_private.admin_need(text, text) from public, anon, authenticated;

select 'v123 installed: language orders list needs Store view' as status;
