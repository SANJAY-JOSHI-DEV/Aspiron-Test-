#!/usr/bin/env bash
# Builds a throw-away test database: Supabase stand-ins + mock tables + the exported base functions + every
# supabase_v*.sql file in the order of README.md, then fake test data. Never point this at the real database.
# Uses the usual PostgreSQL variables (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE).
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${PGHOST:-}" in *supabase*) echo "Refusing to run against Supabase."; exit 1 ;; esac
export PGOPTIONS='-c client_min_messages=warning'
P() { psql -v ON_ERROR_STOP=1 -q -X -f "$1" >/dev/null; }
# the order of README.md (re-runs included); add new files here when the README order changes
ORDER="v9_banners v10_push v11_pyq v12_test_alerts v13_store v17_store_fix v18_store_schedule v19_store_security
 v20_store_payer v21_devices v22_alerts_via_send_push v23_reviews v24_cheating v25_cheat_leaderboard v26_lift_fix
 v27_lift_fix2 v28_store_followup v29_payments v30_promotions v30_store_explore v31_store_soon v30_result_time
 v32_store_layout v33_live_one_attempt v34_attack_fixes v35_admin_team v36_notice_audience v35_admin_team
 v38_store_cleanup v39_scale v40_series_msg v35_admin_team v41_medium v35_admin_team
 v25_cheat_leaderboard v30_result_time v33_live_one_attempt v34_attack_fixes v39_scale v41_medium
 v42_audit_fixes v43_test_rules v44_edit_details v45_checklist_cd v46_order_trash v47_alerts_results v48_review_low v35_admin_team
 v49_answer_sheet v50_rank_order v51_test_pdf v35_admin_team v52_coupons_refer v53_refer_fixes v35_admin_team
 v54_store_map v55_qbank v35_admin_team v56_student_keep v57_social v35_admin_team
 v58_wallet_history v59_money_month v60_coupons_many v35_admin_team v61_tests_page v62_admin_guard v63_telegram_alerts v35_admin_team v64_series_page v35_admin_team v65_auth v66_tracker_keep v67_test_reviews v35_admin_team v68_reattempt_cheat_pdf v35_admin_team v69_test_chapters v70_ops v35_admin_team v71_refer_code v72_owner_profile v35_admin_team v73_contacts v74_login_code_once v75_qbank_live_guard v35_admin_team v76_low_fixes v77_free_vs_paid v35_admin_team v78_series_feed v79_result_alerts v80_access_check v35_admin_team v81_submit_limits v82_cron_key v83_push_owner v84_table_checks v85_resource_folders v35_admin_team v86_rank_first_attempt v87_doubts v35_admin_team v88_qotd v35_admin_team v89_file_access v35_admin_team v90_plans v35_admin_team v91_plan_access v35_admin_team v92_error_hardening v93_pyq_analyzer v35_admin_team v94_where_fix v35_admin_team v95_promo_board v96_promo_percent v97_levelup v98_leagues v99_xp_marks v100_student_category v101_orders_delete v102_delete_requests v103_free_access v35_admin_team v104_series_extra v105_receipt_payment v106_flash_cards v35_admin_team v107_folder_cards v107_one_device v108_qotd_sources v35_admin_team v109_resource_edit v35_admin_team v110_open_test_fix v111_keep_reviews v35_admin_team v112_freeze_reviews v35_admin_team v113_regrade_on_key_change v114_question_reports v115_pentest_fixes v116_light_store_and_timer v117_new_code_unlinks_login v118_qbank_picture_check v119_check_code_like_auth v120_practice_key_after_lock v121_own_test_held_questions v122_mask_number_history v123_lang_orders_need_store v124_wallet_moves_with_number v125_coupon_claims_expire v126_refer_follows_student v127_my_orders_after_delete v128_social_link_userinfo v129_description_page v130_series_heading v131_store_books v132_free_enrol v35_admin_team v133_review_photos v137_order_status v138_admin_light_store v35_admin_team v139_free_gift v141_gift_missed v142_all_gifts v35_admin_team v143_pics_from_cloudflare v144_wallet_guard v145_orders_not_hidden v146_orders_by_date v147_wallets v148_wallet_in_totals v149_orders_sync v150_series_schedule v151_change_number_safely v152_gift_time_over v153_avatars v153_solution_langs v154_profile_details v155_launch_hardening v156_one_schedule"
# ORDER_UNTIL=<file>: stop before that file (tests/db/keep_data.sh builds the database as it was before the new files)
if [ -n "${ORDER_UNTIL:-}" ]; then ORDER="${ORDER%%"$ORDER_UNTIL"*}"; fi
P tests/db/00_supabase_stubs.sql
P tests/db/01_mock_schema.sql
P tests/db/02_base_functions.sql
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
for f in $ORDER; do
  # pg_cron / pg_net do not exist in a plain PostgreSQL: their stand-ins are in 00_supabase_stubs.sql
  sed -E 's/^\s*create extension if not exists (pg_cron|pg_net)[^;]*;//I' "supabase_$f.sql" > "$tmp"
  P "$tmp" || { echo "FAILED while running supabase_$f.sql"; exit 1; }
done
P tests/db/seed.sql
echo "test database ready"
