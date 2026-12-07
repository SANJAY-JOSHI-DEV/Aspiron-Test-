# Fix list for the developer: what was done (7 Dec 2026)

Answers to `Aspiron_Fix_List_for_Developer.pdf`, task by task. Branch: `ccr-c50d872f-cvdgho` (merged with `main` at `a64dad0`).
Nothing here was run on the live database: the SQL files below must be run by the owner in Supabase.

| Task | Done? | What |
|---|---|---|
| 1. Pentest fixes | **Code done** | Renamed `supabase_v115_pentest_fixes.sql` (main now uses v113 and v114 for other work), rebuilt from main's current functions (the 9 functions are unchanged on main, so nothing is overwritten). Owner: run it, then `supabase_v35_admin_team.sql` (PENDING 1.36). |
| 2. Pictures on every visit | **Done (version + phone cache)** | See below. Pictures as files on GitHub Pages / R2 is **not** done: see "Not done". |
| 3. Cache rarely changing calls | **Done** | Store page lists kept 10 minutes; return-to-app refetch 30 s -> 5 min; notices on return only after 2 min. |
| 4. Minute timer | **Done** | Calls send-push only when an alert is due. Owner: `CRON_KEY` (PENDING 1.38). |
| 5. Admin page hardening | **Partly** | Old public key hash removed from `supabase_v35_admin_team.sql`; rename and test passwords **not done on purpose**. |
| 6. Supabase / GitHub settings | Owner | Cannot be done from code. |
| 7. Measure, decide the plan | Owner, after 7 days | Numbers below to compare with. |
| 8. Code health | Plan only | Below. |

## Task 2 + 3: what changed
- **`supabase_v116_light_store_and_timer.sql`** (new): `cbt_store_lite`, `cbt_banners_lite`, `cbt_store_look_lite` send the same lists with a
  12-character version code (`img_v`, `poster_v`) instead of the picture. They are built FROM the old functions, so a field added there later
  appears here too. `cbt_media(kind, id)` sends one picture (store item / banner / poster), only for active items, the same pictures the
  public lists already show. The old functions stay, so an older copy of the app keeps working.
- **`media.js`** (new, loaded by `index.html` and `store.html`): asks for a picture only when its version is not in the phone yet and keeps it in
  Cache Storage (room for pictures; localStorage has not). When the version changes the old copy is removed. Before the SQL is run, it falls back
  to the old full lists, so merging the website first breaks nothing.
- **Changed loaders** (drawing code unchanged): `store.js` (store page), `v3.js` (app Home store rail, poster), `app29.js` (landing page store +
  banners), `app8.js` (classic banners), `app23.js` (classic shop).
- **Store page lists cached 10 minutes** (`store.js`, `localStorage` key `store_cache`, only when all 5 calls succeeded and only the light list,
  never picture text). `store.html?fresh` loads them new. A store / banner / coupon change saved in the admin on the same phone clears it
  (`cx/core.js`). The amount to pay always comes from the server's order, never from this copy.
- **Student app**: coming back to the app reloads the catalog only after 5 minutes (`app1.js`, was 30 s); notices on coming back only when the
  last check is over 2 minutes old (`app6.js`; the 10-minute timer stays). Nothing private is cached.
- **Service worker** (`sw.js`): keeps the picture cache when it updates.
- **Versions raised**: app1 43, app6 39, app8 17, app23 4, app29 3, v3 153, store 44, admin core 18, media 1.

**Measured (test database, one 250,000-character picture):** `cbt_store` **251,721 bytes -> `cbt_store_lite` 1,827 bytes**. In the browser test:
first store visit = 1 list + 1 picture; second visit within 10 minutes = **0 calls**; landing page again = **0 picture downloads**.
**Expected in real use (estimate):** a returning student or visitor no longer downloads about 2-3 MB per visit; a first-time visitor still
downloads each picture once (move them to files later to remove that too).

## Task 4: the timer
`cbt_private.alerts_tick()` counts the due "test is LIVE" and "result is out" alerts (the same conditions as the claim functions) and calls
send-push only then, 1 worker per 100 due alerts (max 4), with the `x-cron-key` header. Old-alert clean-up moved into it (once an hour).
**Before:** 4 calls x 1,440 minutes = **5,760 calls a day, about 40,320 a week**, also when nothing is due.
**After:** **0 calls in a quiet minute**; during a live test start, 1-4 calls a minute for the few minutes the alerts take. Expected: tens a day.
Re-running v36 or v82 later puts the old job back (`supabase_check_installed.sql` row 57 says so).

## Task 5: decisions
- **Rename the admin page file: not done.** The repository is public, so a new file name is public the moment it is pushed; it adds no
  protection, and it breaks the owner's saved link and the installed admin app. The real lock is the database check of the page key,
  then the password, then 2-step.
- **Old key hash: removed** from `supabase_v35_admin_team.sql` (it was public). Your database keeps whatever key it has. Make a NEW long key
  in the SQL Editor only; steps are in the comment of that file (PENDING 1.29). Then the page's `var H` needs the new 4-character prefix.
- **Change the test passwords: not done.** They exist only in the throw-away test database, are listed as fake in `.gitleaks.toml`, and are
  public anyway; changing them protects nothing. Rule instead: never use them, or any password from this repository, for a real account.
- **2-step and the 5-try lock for the owner:** the code is there (tested); whether 2-step is ON is an owner check.

## Not done, and why
- **Pictures as plain files (GitHub Pages or Cloudflare R2).** Pictures are uploaded from the admin panel on a phone; saving them as files in
  the repository would need a GitHub token inside the admin panel (unsafe) or a hand step per picture. R2 would mean a new account (owner
  decision, zero-bill rule). The version + phone cache above removes most of the egress without either. If first-time visitors still cost too
  much after 7 days, the next step is a public Supabase Storage bucket (needs an owner decision).
- **Review photos** (`cbt_store_reviews`, up to 30 small photos per item): left as they are; small next step if Reports show them high.
- **Question pictures in tests** (`cbt_start`): sent once per test start; caching them per test is a later step.

## Tests run (all on throw-away databases)
- `tests/db/break_it.sql`: **ALL 458 CHECKS PASSED** (main's checks + 115a-115h + new 116a-116e; CK2 updated to the new timer, still strict).
- `supabase_check_installed.sql`: every row ok (row 25 accepts the new timer, row 57 is new).
- New `tests/e2e/media_cache.js`: **ALL PASS** (15 checks, run by hand; not added to CI, so no extra Actions minutes).
- Browser suites student, admin, features, v3_xss, xss_admin_store, seriespage, purchases: results in the commit message / reply.

## Task 8: code health plan (proposal, nothing changed)
1. **Map first (1 day):** list the 62 places where a later `appN.js` wraps an earlier function; write the final effective version of each in
   `ARCHITECTURE.md`.
2. **Fold one file at a time (half a day each):** move a wrapper's code into the original function, delete the wrapper, run the browser tests;
   start with files that only wrap (`app18.js`, `app15.js`), keep the load order.
3. **Split `v3.js` by screen (2-3 days):** store, tests, Level Up, profile, analytics as separate files loaded when first opened; `FEAT` and
   `openF` stay the single way to open a feature (CLAUDE.md); run `tests/e2e/features.js` after each step.
4. **One data layer:** the store list is loaded by three paths (`app29.js`, `app23.js`, `v3.js`); after the split, keep one.
Each step is its own pull request with all tests green.
