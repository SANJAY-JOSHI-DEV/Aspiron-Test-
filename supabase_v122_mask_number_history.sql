-- =====================================================================
--  v122: phone numbers in a student's number-change history are cut for team members without "Contacts" (security audit)
--  Admin -> a student -> Edit details (cbt_admin_edit 'info') lists the student's number changes as "old" and "new".
--  The v73 cutting (98•••••210 for team members without the Contacts permission) only looked at "…mobile" / "phone"
--  names, so these numbers were shown in full. Now "old" and "new" 10-digit numbers are cut too. The owner and members
--  with Contacts see everything as before.
--  The same change is in supabase_v35_admin_team.sql, so running v35 again keeps it.
--  Run in Supabase -> SQL Editor after v121. Safe to run again. v35 does not need to run again.
-- =====================================================================

create or replace function cbt_private.mask_contacts(j jsonb) returns jsonb language sql immutable set search_path = cbt_private, public, pg_temp as $$
  select regexp_replace(regexp_replace(j::text,
    '("(?:[a-z_]*mobile|phone|old|new)": ")([0-9]{2})[0-9]{5}([0-9]{3})"', '\1\2•••••\3"', 'g'),
    '("[a-z_]*email": ")([^"@\\]{1,2})[^"@\\]*@([^"\\]*)"', '\1\2•••@\3"', 'g')::jsonb
$$;
revoke all on function cbt_private.mask_contacts(jsonb) from public, anon, authenticated;

select 'v122 installed: number-change history is cut without the Contacts permission' as status;
