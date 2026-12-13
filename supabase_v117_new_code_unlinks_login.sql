-- =====================================================================
--  v117: "New code" also unjoins the email / Google login of the student (security audit, student_link)
--  Before: a Supabase login joined to a student with the access code (student_link) kept signing in after the admin
--  made a new code ("New code" / approve again) and reset the devices. Someone who once knew a student's code could
--  join their own login and keep the account, and the real student could not join theirs ("taken").
--  Now: when the admin makes a new access code for a student (cbt_admin student_code / student_approve), any login
--  joined to that student is unjoined. The student's own login simply types the NEW code once (mobile + code), as
--  the admin's message says ("The old code and all their devices will stop working").
--  Nothing else changes: a request login that is approved for the first time (no code before) stays joined and types
--  the code once (v74), and the automatic bcrypt upgrade of a code on sign-in (v48) never unjoins anyone.
--  Run in Supabase -> SQL Editor after v116. Safe to run again. v35 does not need to run again.
-- =====================================================================

create or replace function cbt_private.students_new_code_unlink() returns trigger
language plpgsql security definer set search_path = cbt_private, pg_temp as $$
begin
  -- only the admin's "new code" (the v35 wrapper names the action); the code was there before and it changed
  if old.code_hash is not null and new.code_hash is distinct from old.code_hash and new.auth_uid is not null
     and coalesce(current_setting('cbt.fn', true), '') = 'cbt_admin'
     and coalesce(current_setting('cbt.act', true), '') in ('student_code', 'student_approve') then
    new.auth_uid := null;
    new.auth_ok := null;
  end if;
  return new;
end $$;
revoke all on function cbt_private.students_new_code_unlink() from public, anon, authenticated;
drop trigger if exists students_new_code_unlink on cbt_private.students;
create trigger students_new_code_unlink before update of code_hash on cbt_private.students
  for each row execute function cbt_private.students_new_code_unlink();

select 'v117 installed: a new access code also unjoins the student''s email / Google login' as status;
