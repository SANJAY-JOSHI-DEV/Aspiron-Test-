-- =====================================================================
--  v128: a social media link cannot hide another site behind "user@" (security audit, social_url_ok)
--  Admin -> Social media accepts a link only when it goes to the platform's own site. The check took the site as the
--  text up to the first ':' or '@', so "https://instagram.com:@evil.example/" passed as Instagram, but a browser opens
--  evil.example (the "instagram.com:" part is a user name). Now the site must be followed by nothing but an optional
--  port number and then / ? # or the end, so any user@ part is refused. config.js (socialUrlOk) has the same check.
--  Links already saved are checked again whenever they are shown, so such a link simply stops showing.
--  Normal links (https://www.instagram.com/yourname, https://youtube.com/@channel ...) are unchanged.
--  The function is the current one (v57) with only the marked line changed.
--  Run in Supabase -> SQL Editor after v127. Safe to run again. v35 does not need to run again.
-- =====================================================================

create or replace function cbt_private.social_url_ok(p text, u text) returns boolean language sql immutable set search_path = cbt_private, public, pg_temp as $$
  select coalesce(u, '') = '' or (
    length(u) <= 300
    and u ~ '^https://[^\s"''<>\\]+$'
    -- v128: the site is letters, digits, dots and dashes, then only an optional :port (no user@ part before or after a ':')
    and exists (select 1 from unnest(cbt_private.social_hosts(p)) h, lower(substring(u from '^https://([A-Za-z0-9.-]+)(?::[0-9]{1,5})?(?:[/?#]|$)')) host
                 where host = h or host like ('%.' || h)))
$$;
revoke all on function cbt_private.social_url_ok(text, text) from public, anon, authenticated;

select 'v128 installed: social links with a user@ part are refused' as status;
