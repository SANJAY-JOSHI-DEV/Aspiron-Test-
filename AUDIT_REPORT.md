# Aspiron Education: Audit Report (egress, security, code, owner questions)

**Date:** 7 Dec 2026. **Code checked:** `main` at commit `a64dad0` (what GitHub Pages serves today).
**How:** read-only. No project file was changed and nothing was written to your Supabase database. I read the code, rebuilt the
database **from the repository** in a throw-away PostgreSQL on the audit machine (not yours) to measure answers and run the
attack tests, scanned the full git history, and read three repository settings through GitHub's API.
**Labels:** **CONFIRMED** = I verified it in code, config, the test database or GitHub's API. **UNCONFIRMED** = a doubt only
your dashboards can settle (see the questions at the end). No secret value is printed anywhere in this report.

---

## 1. One-page summary

| Area | Score /10 | In one line |
|---|---|---|
| Security | **7.0** | Strong design and 445 passing attack tests, but 6 fixes from 24 Nov are not on `main` yet, `main` has no branch protection, and backups sit in a public repo. |
| Database rules | **8.5** | All 111 tables locked (RLS on, no grants); every read goes through a checked function. |
| Admin panel | **7.5** | Secret page key + password + optional 2-step + short sessions. The old full hash of the page key is still in a public SQL file. |
| Code quality | **5.5** | Works and is very well tested, but 29 `app*.js` files patch each other 62 times and `v3.js` is 601 KB. |
| Performance and cost | **3.0** | **Pictures are sent as text through the database API on almost every page open, with no cache.** This is the egress problem. |
| Privacy | **6.0** | No trackers, deletion on request; two statements on the privacy page do not match what the code stores. |
| **Overall** | **6.3** | Safe for students' data; wasteful with bandwidth; needs a few owner settings and one merge. |

**The egress answer in one sentence (CONFIRMED in code):** the store list, the banners, the store poster and the review photos are
stored **inside the database as base64 text** (each picture up to about 260,000 characters) and are **downloaded again on every visit**:
on the home page for logged-out visitors, on the store page, and on the student app's Home, with **no cache** anywhere.
One such visit costs roughly **2-3 MB**; about 4,000 of them make your 10 GB.

**The request answer (CONFIRMED by arithmetic):** about **40,320 of the ~40,000 Edge Function calls a week are the database's own
timer** (4 workers every minute: 4 x 1,440 x 7 = 40,320), not students.

**Top 5 things to do, in order:** (1) merge the waiting security fixes (v113); (2) stop sending pictures through the database
(biggest saving); (3) call the timer only when an alert is due; (4) protect the `main` branch; (5) make a new long admin page key.

---

## 2. Part 1: Why is Supabase egress so high?

### 2.1 Every place the app talks to Supabase (CONFIRMED)

| Where | How | File:line |
|---|---|---|
| Store page | `rpc()` POSTs to `/rest/v1/rpc/<fn>` | `store.js:26-32` |
| Student app (classic engine, used by the new design too) | `rpc()` with retry | `app1.js:80-90`; logout `app1.js:246` |
| Student app, test autosave | `cbt_save` plus a keep-alive copy when the page hides | `app3.js:222-235` |
| Cheat guard submit | `cbt_submit` keep-alive | `xguard.js:71` |
| E-mail / Google login | `/auth/v1/...` and RPC with the login token | `app28.js:31, 48, 194` |
| Social links (every page that loads `config.js`) | `cbt_social` once per page | `config.js:90-95` |
| Service worker | only `cbt_push_rotate` when the phone's push address changes | `sw.js:53` |
| Admin console | `/rest/v1/rpc/<fn>` and `/functions/v1/Send-push` | `cx/core.js:115, 150, 173` |
| Database timer | `pg_cron` calls the Edge Function `send-push` mode `due` **every minute with 4 workers** | `supabase_v36_notice_audience.sql:315-321` |

The new student design (`v3.js`) makes about 86 different calls and the classic files about 100 more. The full list of names
is in the code; the ones that matter for egress are below.

### 2.2 Calls that carry pictures or files (CONFIRMED in SQL)

| Function | What heavy field it sends | Size limit of one picture | Defined in |
|---|---|---|---|
| `cbt_store` | `image` of **every active item** | about 260,000 chars (admin compresses to this) `cx/m-store.js:99` | `supabase_v32_store_layout.sql:16` |
| `cbt_store_reviews` | `photo` of up to **30 reviews per item** | 30,000 chars each | `supabase_v23_reviews.sql:125` |
| `cbt_banners` | `img` of **every active banner** | about 260,000 chars (admin), SQL allows 1,500,000 | `supabase_v9_banners.sql:21` |
| `cbt_store_look` | store `poster` | up to 600,000 chars `cx/m-look.js:15` | `supabase_v61_tests_page.sql:55` |
| `cbt_plans` | add-on `img` | up to 400,000 chars | `supabase_v90_plans.sql:69` |
| `cbt_start` | question / option / explanation images of the test | about 260,000 chars each `cx/m-import.js:371` | `supabase_v110_open_test_fix.sql:27` |
| `cbt_cover` | series cover | up to 400,000 chars | **cached in the phone by version** `app1.js:338-350` (good) |
| `cbt_notice_img`, `cbt_file_part`, `cbt_store_demo`, `cbt_store_schedule` | a notice picture / file part | per file | only when the student opens that item |

On the test database with **no pictures**, the same answers are tiny: `cbt_store` 377 bytes, `cbt_store_reviews` 134,
`cbt_banners` 267, `cbt_catalog` 2.3 KB. So almost all the egress is pictures. (CONFIRMED by measurement.)

### 2.3 How often they run (CONFIRMED in code)

| Trigger | What is fetched again | File:line |
|---|---|---|
| **Every logged-out visit to aspironeducation.com** (landing page) | `cbt_banners` + `cbt_store` (all pictures) + `cbt_store_reviews` (photos) | `app29.js:76` |
| **Every visit to store.html** | `cbt_store` + langs + offers + public coupons + promo switch (5 calls at once); explore, schedules, reviews when those parts open | `store.js:255, 489, 1084, 1141` |
| **Every time the student app opens Home** (new design) | `cbt_store` (`loadStore`) + `loadExtras` = explore + reviews + schedules + langs + map | `v3.js:704` -> `v3.js:525`, `v3.js:791` |
| Opening the Tests tab / a series page | `cbt_store_look` (poster) + series meta + extras | `v3.js:980, 1066, 830` |
| **Coming back to the app after 30 seconds** (phone unlocked, tab switched) | `route()` -> `cbt_catalog` again | `app1.js:263` |
| Coming back to the app, and every 10 minutes while open | `cbt_notice` | `app6.js:589-590` |
| During a test | `cbt_save` at most once per 10-15 s, only when answers changed (small) | `app3.js:222` |
| Every minute, day and night | 4 calls to the Edge Function (`due` mode) | `supabase_v36_notice_audience.sql:321` |

**Caching (CONFIRMED):** none for these answers.
- `rpc()` uses POST; browsers never cache POST answers.
- The service worker ignores anything that is not a same-site GET, so it never touches Supabase (`sw.js:10`).
- In the new design the store list lives only in memory (`STORE`, `v3.js:525`): every new page load or app start downloads it again.
  (The old classic shop kept a 24-hour copy, `app23.js:24`, but the new design does not use it.)
- Banners are saved to the phone (`cbt_promo`) but always downloaded again anyway (`app29.js:253`).

### 2.4 Top 10 calls by egress per visitor (estimate, with the maths)

Assumptions (UNCONFIRMED: replace with your real counts from the questions at the end): **8** active store items with a picture of
about **250 KB** each; **3** banners of 250 KB; poster 400 KB; **10** review photos of 20 KB; 2 add-on pictures of 150 KB; a test with
10 pictures of 100 KB; catalog about 40 KB. If Supabase compresses answers (gzip), base64 pictures shrink only about 25%.

| # | Call | Per call | Calls per visitor | Egress per visitor |
|---|---|---|---|---|
| 1 | `cbt_store` | 8 x 250 KB = **2.0 MB** | 1 per landing visit, store visit and app start | **2.0 MB** each |
| 2 | `cbt_start` (test pictures) | 10 x 100 KB = 1.0 MB | 1 per test started | 1.0 MB per test |
| 3 | `cbt_banners` | 3 x 250 KB = 0.75 MB | 1 per landing visit (and classic home) | 0.75 MB |
| 4 | `cbt_store_look` | 0.4 MB | 1 per Tests tab opening in a session | 0.4 MB |
| 5 | `cbt_plans` | 2 x 150 KB = 0.3 MB | when plans open | 0.3 MB |
| 6 | `cbt_store_reviews` | 10 x 20 KB = 0.2 MB (can reach 30 x 30 KB = 0.9 MB **per item**) | 1 per landing visit / app start / store reviews | 0.2 MB (worst case several MB) |
| 7 | `cbt_cover` | up to 0.4 MB per series | first time only (cached) | 0.4 MB once |
| 8 | `cbt_catalog` | about 40 KB | app start + every return after 30 s (say 5 a day) | 0.2 MB a day |
| 9 | `cbt_notice` | a few KB | every return + every 10 min | under 0.05 MB |
| 10 | `cbt_save` | under 2 KB | up to one per 10-15 s in a test | under 0.3 MB per test |

**Per visit:** landing page = 2.0 + 0.75 + 0.2 = **about 3 MB**; store page = **about 2.1 MB**; student app start = 2.0 + 0.2 + 0.04 =
**about 2.3 MB** (+0.4 MB with the Tests tab, +1 MB per test started).
**10 GB / 2.5 MB = about 4,100 heavy page loads.** With about 45 students, that is about 20-30 app starts a day each over a few days,
**or** many logged-out visitors (people, search-engine crawlers and link previews that run the page) on the landing and store pages.
Your Supabase Reports per endpoint will show which (question Q3).

### 2.5 Timers and loops (CONFIRMED)

- No timer refetches the store or pictures. The ones that call the network: notices every 10 minutes (`app6.js:589`), the
  suspension check every 20 s **only while a student is suspended** (`app15.js:53`), and test autosave (`app3.js:222`).
  The rest (`app1.js:335`, `app6.js:34`, `app8.js:39`, `app29.js:264`, `v3.js:706`, `v3.js:710`) are clocks and banner sliders with no network.
- **Coming back to the app refetches** the catalog after 30 seconds (`app1.js:263`) and notices every time (`app6.js:590`). Not a loop,
  but a student who switches apps 50 times a day makes about 100 calls.
- **The timer is the biggest request source:** `cbt-test-alerts` runs **every minute with 4 workers** even when nothing is due, which gives
  **5,760 Edge Function calls a day** (`supabase_v36_notice_audience.sql:315-321`). That matches your **about 40,000 a week** exactly.
  Mode `due` also needs no key until you set `CRON_KEY` (`supabase/functions/send-push/index.ts:71`): anyone who knows the address can
  add more calls (it only sends alerts that are already due).

### 2.6 Where pictures and PDFs are stored (CONFIRMED)

- **Pictures:** as `data:image/jpeg;base64,...` text **inside database tables**: `cbt_store_items.image`, `cbt_banners.image`,
  `store_look.poster`, `cbt_reviews.photo`, `plan_addons.img`, `series.cover`, `announcements.image`, `students.keep` (profile photo)
  and inside `tests.data` (question pictures).
- **PDFs / files:** as text chunks in `cbt_private.file_parts` and `cbt_store_files` / `cbt_store_demos`, or as Google Drive links.
- **Supabase Storage is not used** (that is why your Storage numbers are 0). The repository has only the site's icons and OG images as files.
- Biggest rows: the code limits are above. Real sizes are only in your database (question Q1 gives a read-only query).

### 2.7 Fix plan for egress (priority order)

| # | Fix | Effort | Expected saving |
|---|---|---|---|
| E1 | **Send pictures separately and cache them in the phone by version**, exactly like series covers already do (`app1.js:338-350`): `cbt_store`, `cbt_banners`, `cbt_store_look` return a version number instead of the picture; the picture is fetched once per version and kept. | 4-6 h | **70-90%** of picture egress for returning students |
| E2 | **Move store / banner / poster pictures to plain files on GitHub Pages** (or a public Storage bucket behind a CDN). Files are cached by browsers and by the CDN, and GitHub Pages traffic is not Supabase egress. | 6-10 h (admin upload flow + moving old pictures) | **almost all** picture egress, also for first-time visitors |
| E3 | **Cache the whole store answer for 15-30 minutes** in the phone (store page, landing page and app Home). | 2-3 h | 50% or more of the remaining store calls |
| E4 | **Light list first:** the landing page shows 6 items; send only those, and reviews **without photos** (photo only when a review is opened, or 10 KB thumbnails). | 2-3 h | 0.2 MB to several MB per landing visit |
| E5 | **Timer only when needed:** the minute job first checks in SQL whether any alert is due, and calls the Edge Function only then; 1 worker instead of 4. | 1-2 h | about **40,000 calls a week** -> a few hundred; about half of all API requests |
| E6 | Return to the app: refetch the catalog after **5 minutes** instead of 30 s; notices only if 10 minutes passed. | 1 h | 50-80% of return calls |
| E7 | Test pictures: cache a started test's data per test id in the phone (or files as in E2). | 4-6 h | 1 MB per repeated test start |
| E8 | Set `CRON_KEY` (already coded, owner step). | 10 min | stops strangers adding calls |

---

## 3. Part 2: Security audit, thinking like an attacker

**Tested on `main`:** `tests/db/break_it.sql` gives **ALL 445 CHECKS PASSED** on a database built from `main`. 111 tables, **0 without RLS**,
**0 grants** to the browser roles, 181 SECURITY DEFINER functions, **0 without a fixed search_path**, 168 functions callable without
sign-in (each checks the caller itself), 0 `cbt_*` functions open to the login role.

### 3.1 Confirmed findings, most serious first

| # | Severity | Finding | Where | Simple meaning | Fix |
|---|---|---|---|---|---|
| C1 | **High** (cost) | Pictures sent as base64 through the API on most page opens, no cache | `supabase_v32_store_layout.sql:16`, `app29.js:76`, `v3.js:525/704`, `store.js:255` | Pays for bandwidth again and again; a script that reloads the landing page can burn your quota on purpose | E1-E4 |
| C2 | **Medium** | **Six security fixes from 24 Nov are not on `main`**: league XP farming (P-01), a few addresses can block all new joins (P-02), anyone can block a buyer's purchases (P-03), one student can create about 480 tests a day (P-05), anyone can overwrite another person's lead (P-06), attackers can use up the Telegram alert budget (P-07) | functions in `supabase_v93:176`, `v91:170/189`, `v98:65`, `v45:139` (cap at line 155), `v42:221`, `v95:107`, `v63:37` | These attacks work on the live code today | Merge branch `ccr-c50d872f-cvdgho` and run `supabase_v113_pentest_fixes.sql` |
| C3 | **Medium** | `main` branch is **not protected** (GitHub API: "Branch not protected") | GitHub settings | Anyone with write access, or a stolen token, can push straight to the live site | Protect `main` (Q8) |
| C4 | **Medium** | The **full SHA-256 hash of the old admin page key** is in a public SQL file | `supabase_v35_admin_team.sql:165` | It can be guessed offline (one quick hash per guess) if the key is short | Make a new long random key in the SQL editor only (never in a file) |
| C5 | **Medium** | Encrypted database backups are downloadable from the public repo for 30 days | `.github/workflows/db-backup.yml:67` | Safe only while `BACKUP_PASSWORD` is long and random | Long random passphrase (Q11) |
| C6 | Low | Edge Function `due` mode works without a key until `CRON_KEY` is set | `supabase/functions/send-push/index.ts:71` | Strangers can add function calls | Set `CRON_KEY` |
| C7 | Low | Student app allows inline script (CSP `'unsafe-inline'`) | `index.html:9` | A future cross-site-scripting bug would be easier to use | Planned refactor (Part 4) |
| C8 | Low | Admin page allows `unsafe-eval` and all of jsDelivr (for OCR) | `cp-dt764twzf54s5m.html:24` | Same as C7, admin side | Pin the exact OCR paths |
| C9 | Low | Privacy page says the profile photo stays only on the phone, but the server stores it | `privacy.html:61` vs `supabase_v66_tracker_keep.sql:107-109` | The notice is not accurate | Fix the text (or stop saving the photo) |
| C10 | Low | Privacy page says IPs are scrambled; security logs keep full IPs for a short time | `privacy.html` section 1 vs `security_events`, `admin_fail_ips`, `code_fail_ips` | The notice is not accurate | One sentence in the notice |
| C11 | Low | Dependabot security updates are **off** (only weekly Actions updates are on) | GitHub settings, `.github/dependabot.yml` | Fewer automatic warnings | Turn on (free) |
| C12 | Info | `lib/pdfjs-3.11.174` is old (2023); the known crafted-PDF bug is switched off (`isEvalSupported: false`, `cx/m-import.js:70`), admin-only | `lib/` | Low risk today | Update when convenient |

### 3.2 Scores per area

| Area | Score | Reasons |
|---|---|---|
| 1. Secrets | **8.5** | Full history (1,293 commits, 74 branches) scanned: **no real secret**. Only the publishable key (`config.js`, some SQL cron jobs) and the VAPID public key. Two look-alikes are harmless: a placeholder in `BACKUP.md` and a fake test token in `tests/db/break_it.sql`. Workflows read secrets only through `env`, with `permissions: contents: read`. GitHub **secret scanning and push protection are ON** (API). Secrets inside the database (Telegram token, 2-step seeds) live in backups, see C5. |
| 2. Public repo risk | **5.0** | See 3.3. |
| 3. Admin panel | **7.5** | Hidden file name is public, but a page key is checked by the database, then password (bcrypt), optional 2-step (enforcement UNCONFIRMED), locks per address and globally, sessions 12 h (team) / 24 h (owner), fresh sign-in for risky changes, the owner password works only through the sign-in. Weak point: C4. |
| 4. Database | **8.5** | RLS everywhere, zero grants, identity always taken from the checked token. No stranger-callable function returns other students' data, orders, mobiles, payments or access codes (tested). Riskiest no-sign-in functions: `cbt_store_order`, `cbt_request_access`, `cbt_promo_lead` (C2 bugs), `cbt_store_paid` (needs order code + mobile), `cbt_refer_me` (any number gets a referral code; rewards still go to that number), `cbt_store_notify`, `cbt_push_rotate` (needs the phone's old push key). |
| 5. Student login | **7.0** | Access code = 8 hex characters (about 4 billion), 8 wrong tries lock 15 minutes, 100 wrong per hour block an address, 2 devices, tokens stored as SHA-256 and tied to device and code. Mobile numbers cannot be listed through the request form; the login shows "locked" only after 8 wrong tries. Header-faking of addresses is UNCONFIRMED (Q12). |
| 6. Payments | **6.5** | See 3.4. |
| 7. Front-end | **6.5** | Payload tests pass (scripts in every name and title never run). C7, C8. **GitHub Pages cannot send security headers**, so there is no HSTS, frame-ancestors, nosniff, Referrer-Policy or Permissions-Policy header; pages use a meta CSP and a frame-buster. Cloudflare (free) can add all of these with Transform Rules. Links are checked against an allow-list. |
| 8. Edge Function send-push | **7.0** | Sending needs an admin **session** with messaging permission; CORS allows only your two site addresses; push only to the real push services. C6. Mass notifications: only owner or team with "messaging: manage". |
| 9. Privacy | **6.0** | Stored: name, mobile, optional e-mail, old numbers, device ids, answers, scores, reviews (name, photo), orders (payer name, UTR), referral and wallet, push addresses, profile photo, short-lived IPs. No trackers. C9, C10. |
| 10. Dependencies and Actions | **7.0** | Actions pinned by commit; Edge Function packages pinned exactly (`web-push@3.6.7`, `@supabase/supabase-js@2.118.0`); `lib/` copies are local; C11, C12. |

### 3.3 What an attacker learns from the public repository

| What | Where | How it could be abused | How to reduce it |
|---|---|---|---|
| Admin page file name | `cp-dt764twzf54s5m.html` | Finds the admin sign-in page | Fine: the database checks the page key before any password; keep 2-step on |
| Old admin page key hash | `supabase_v35_admin_team.sql:165` | Offline guessing of a short key | New long random key, set only in the SQL editor (C4) |
| Every function and table name, all rules | `supabase_v*.sql` | Saves an attacker time | Security does not depend on hiding them; keep the tests |
| Test passwords | `tests/`, allow-listed in `.gitleaks.toml` | Only work on the throw-away test database | Never reuse them for real accounts |
| Support WhatsApp number and Telegram links (masked here) | `config.js:14-15` | Someone could pretend to be your support | Tell students: support never asks for codes or payments outside UPI |
| Security notes and attack reports | `SECURITY_*.md`, `security-audit/` | A to-do list for an attacker while items are open | Close the open items (C2-C6) quickly |

### 3.4 Payment abuse cases (manual UPI + WhatsApp)

| Abuse | What stops it today | Gap |
|---|---|---|
| Fake payment screenshot | The server never marks an order paid; a person approves | Approve only when the UTR shows in the **bank statement**, never from a screenshot |
| Same UTR used twice | The store flags a repeated UTR (`utr_seen`) | The approver must notice the flag |
| Access-code replay | Codes are hashed, tied to the student, 2 devices max | Students sharing one account (accepted) |
| Coupon abuse | Coupon rules and use limits checked in SQL under a lock | - |
| Wallet abuse | Balance checked under a lock at order and at payment | - |
| Referral abuse | Only new numbers with no account and no paid order count; the referrer's own number is refused | A second SIM still works (they did pay) |
| Order takeover / guessing codes | Needs order code + mobile; 20 wrong tries an hour per address | - |
| Blocking a buyer | **Open on `main` (C2, P-03)** | Merge v113 |
| Insider approves unpaid orders | Team permissions, owner alerts, audit log | Keep the team small |

---

## 4. Part 3: Code quality and maintainability. **Score 5.5 / 10**

| Topic | Finding |
|---|---|
| Structure | 29 classic files (`app1.js` ... `app29.js`, 6,189 lines) load in order, and **62 times** a later file wraps or replaces an earlier function. The new design `v3.js` is **601 KB in one file** and still calls the classic engine. |
| Dead code | The classic shop (`app23.js`) and classic screens stay for older paths; hard to tell what still runs without the browser tests. |
| Duplication | The same store data is loaded by three different code paths (`app29.js`, `app23.js`, `v3.js`), each with its own (or no) cache. |
| Tests | **Very good:** 445 database attack checks and 23 browser test files, run on every pull request. |
| Documentation | Very good: README, PENDING, SECURITY_*, BACKUP, RESTORE (about 1,850 lines), plus SQL headers. |
| Backup and restore | Daily encrypted backup with Supabase Auth users, monthly restore drill; the last drill result is UNCONFIRMED (Q11). |
| Error handling | Database functions answer clean errors; the apps show friendly messages and retry. |
| Taking over | A new developer needs about 1-2 weeks to be safe here, mainly because of the file overrides and the hand-run SQL order. |

**Three refactors with the best value:**
1. **One data layer for the store** (one function, one cache with versions, pictures as files): fixes egress and removes three duplicate paths (8-12 h).
2. **Fold the classic overrides into their original functions** file by file, guarded by the browser tests (2-3 days, in steps).
3. **Split `v3.js` into a few modules** (store, tests, level up, profile), loaded only when used: faster first open on phones (1-2 days).

---

## 5. Part 4: Answers to the owner's questions

### 5.1 Why is the repository public, and what changes if it becomes private?
- **Why public:** GitHub Pages on the **free** plan works only for public repositories; Actions minutes are free and unlimited for public repositories. Your rule is a zero bill.
- **If you make it private:** GitHub Pages stops on the free plan (the site goes down) unless you buy a paid GitHub plan (about USD 4 a month, UNCONFIRMED price). Actions get only **2,000 minutes a month**; this repository gets very many pull requests and each runs about 10 minutes of tests, so the minutes would very likely run out (tests stop or cost money). The `CNAME` file and the Namecheap domain keep working with any host. Backups would become private (good).
- **Safe move with no downtime (if you want it private):**
  1. Create a free **Cloudflare Pages** project (it can deploy private repositories) or Netlify, connected to this repository; output folder = the repository root; add a small step that leaves out `*.md`, `*.sql`, `tests/`, `supabase/`, `security-audit/` (today `_config.yml` does this for GitHub Pages only).
  2. Test it on the free `*.pages.dev` address with the store, app login and a test.
  3. Add your domain in Cloudflare (DNS moves to Cloudflare; keep the same records), point `aspironeducation.com` and `www` to the Pages project.
  4. Wait until the new address serves everywhere (hours), keep GitHub Pages on until then.
  5. Turn off GitHub Pages, then make the repository private.
  6. Reduce Actions use (run the browser tests by hand or only on `main`), or accept the 2,000-minute limit.
  Cloudflare Pages / Netlify free limits are UNCONFIRMED here; check their pricing pages.
- **My advice:** stay public for now; there is no secret in it. Fix C2-C5 first.

### 5.2 Why is Claude Code "not connected" to the GitHub repository?
**In this session it is connected:** the repository is cloned and I could push to a branch. If you see "not connected" elsewhere, one of these is missing:
- your GitHub account is not linked to Claude: open `https://claude.ai/connect-github` and connect;
- the **Claude GitHub App** is not installed on this repository: install it from the same page (an owner of the repository must do it);
- the session was started without the repository selected: a session's repositories are chosen when it starts, so start a new session and pick `SANJAY-JOSHI-DEV/Aspiron-Test-`;
- for Claude Code on your own computer: `git clone` the repository and sign in to GitHub on that computer.

### 5.3 Why so many requests for 45 monthly users?
- **Store visit:** 6 calls at load (store, langs, offers, public coupons, promo switch, social links) + up to 3 more when explore/schedules/reviews open + 3-6 during an order = **about 6-15**.
- **Student session:** about 10-15 calls when the app opens (catalog, notices, store and its 5 extras, social, plan, Level Up, push status...) + 2 every time the student comes back + test start, saves (one per 10-15 s only when answers change) and submit.
- **Compare (estimate):** your API gateway shows about 83,000 a week. About **40,300** of those are the minute timer (C-arithmetic above), leaving about 43,000 from people: about 6,100 a day. At about 13 calls per app open that is about 470 app opens a day, about 10 per student a day, which fits normal phone use (lock, unlock, switch apps). The 282,000 in the success-rate panel is UNCONFIRMED (it may count a longer period or several services, see Q4).

### 5.4 Is the paid Supabase plan needed?
- **Today: yes, keep it until the fixes are live.** At about 10 GB in a few days you would pass the free 5 GB a month within days.
- **After E1-E6 (estimate):** pictures no longer go through Supabase; an app open costs about 0.05-0.1 MB. 45 students x 15 opens a day x 30 days x 0.1 MB = **about 2 GB a month** (free limit 5 GB). Edge Function calls fall from about 172,800 a month to a few thousand (free limit 500,000). The **database size** must be under 500 MB on Free: moving pictures out also frees space; your real size is Q1.
- So the app can very likely go back to **Free (Rs. 0)** after the fixes, checked against one week of real numbers. Pro is USD 25 a month (about Rs. 2,100-2,300).

### 5.5 Move away from Supabase to save money?
| Option | Monthly cost | Work | Risk |
|---|---|---|---|
| **Fix the app, stay on Supabase Free** | **Rs. 0** | E1-E6, about 2-4 days | Low |
| Stay on Supabase Pro | about Rs. 2,100-2,300 | none | Low; money only |
| Own server (Postgres + PostgREST on a small VPS) | a few USD a month (UNCONFIRMED) | 2-4 weeks: move about 400 functions, login, timers, push, backups, HTTPS | **High**: you become responsible for security updates, backups and outages |
| Another managed Postgres | free tiers exist | Same as above, plus an API server to write | High |

If you ever move: take a backup with the existing workflow, restore it on the new database with the same SQL files, run PostgREST (or
another API layer) with the same function names, rebuild the Edge Function as a small service, move e-mail login, then change the
address in `config.js`. **Honest advice:** fixing the app is much cheaper and safer than moving.

---

## 6. Unconfirmed doubts

| # | Doubt | Why it matters |
|---|---|---|
| U1 | How many store items, banners, review photos and add-on pictures are active, and their sizes | The egress maths above uses guesses |
| U2 | Whether Supabase compresses (gzip) these answers | Changes the egress by up to about 25% |
| U3 | Which endpoints carry the most egress in Supabase Reports | Proves the top 3 directly |
| U4 | What the 282,000 in the success-rate panel counts | Could be a different period or service |
| U5 | Whether owner / team 2-step sign-in is on | Admin score drops to about 6 without it |
| U6 | Whether the legacy anon and service_role keys are switched off | Old powerful keys still working |
| U7 | Supabase Auth settings (confirm e-mail, password length, mail sender) | E-mail login is switched on in `config.js` |
| U8 | Whether production has every SQL file (including v110-v112) | The repository is not the live database |
| U9 | The length of the admin page key | Decides how serious C4 is |
| U10 | The backup restore drill result | A backup is only good if it restores |
| U11 | Whether the store's address headers can be faked from outside | Decides if per-address limits can be bypassed |
| U12 | Database size and biggest tables | Decides whether Free (500 MB) is possible |

---

## 7. Fix plan in priority order

| # | Fix | Who | Effort | Benefit |
|---|---|---|---|---|
| 1 | Merge branch `ccr-c50d872f-cvdgho`; run `supabase_v113_pentest_fixes.sql` then `supabase_v35_admin_team.sql` | Developer + owner | 1 h | Closes the 6 live security bugs (C2) |
| 2 | E5 timer only when needed + set `CRON_KEY` (E8) | Developer + owner | 2 h | About half of all API requests gone; C6 closed |
| 3 | E1 pictures by version with a phone cache, E3 cache the store answer, E4 light list | Developer | 8-12 h | **Most of the egress gone** |
| 4 | Protect `main`, turn on Dependabot security updates | Owner | 15 min | C3, C11 |
| 5 | New long random admin page key, set in the SQL editor only | Owner | 15 min | C4 |
| 6 | `BACKUP_PASSWORD` random 24+ characters; run the restore drill | Owner | 20 min | C5, U10 |
| 7 | E6 calmer refetch on return | Developer | 1 h | Fewer calls |
| 8 | E2 pictures as files on GitHub Pages | Developer | 6-10 h | Egress near zero for pictures, database smaller |
| 9 | Privacy page: photo and IP sentences | Developer | 30 min | C9, C10 |
| 10 | After one week of new numbers: move back to Supabase Free | Owner | 10 min | Rs. 2,100-2,300 a month saved |
| 11 | Cloudflare Free for security headers | Owner | 1-2 h | Front-end score up |
| 12 | Refactors in Part 3 | Developer | days | Easier to maintain |

---

## 8. QUESTIONS FOR ROHIT

Each question can be answered from a dashboard. Do **not** send me any key or password; only numbers, on/off and yes/no.

1. **How big is the database and which tables are biggest?** Supabase -> your project -> **SQL Editor** -> New query -> paste and Run (it only reads):
   `select relname, pg_size_pretty(pg_total_relation_size(c.oid)) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public','cbt_private') and c.relkind = 'r' order by pg_total_relation_size(c.oid) desc limit 10;`
2. **How heavy are the pictures?** Same place, Run:
   `select 'store items', count(*), pg_size_pretty(sum(length(image))::bigint) from public.cbt_store_items where active union all select 'banners', count(*), pg_size_pretty(sum(length(image))::bigint) from public.cbt_banners where active union all select 'review photos', count(*), pg_size_pretty(sum(length(photo))::bigint) from public.cbt_reviews where photo <> '';`
3. **Which endpoints use the most?** Supabase -> **Reports** -> **API Gateway** (or Edge Functions) -> sort by requests and by egress for the last 7 days. Which 5 paths are at the top?
4. **What is the 282,000?** Supabase -> **Reports** -> the success-rate panel: which period and which service does it show?
5. **Is gzip on?** In Chrome on the store page: right-click -> Inspect -> **Network** -> click `cbt_store` -> Headers: does the response say `content-encoding: gzip` or `br`? And the size shown for it?
6. **Legacy keys off?** Supabase -> **Project Settings -> API Keys**: are the legacy `anon` and `service_role` keys disabled?
7. **Network restrictions and Auth?** Supabase -> **Project Settings -> Database -> Network Restrictions**: on or off? **Authentication -> Sign In / Providers -> Email**: is "Confirm email" on, and what is the minimum password length? **Authentication -> Emails / SMTP**: is a custom sender (Resend) set?
8. **Branch protection?** GitHub -> repository -> **Settings -> Branches** (or Rules -> Rulesets): today `main` has none. Will you add "Require a pull request before merging"?
9. **Secret scanning and Dependabot?** GitHub -> **Settings -> Code security**: secret scanning and push protection are ON (I saw this). Is **Dependabot security updates** OK to turn on? It is free.
10. **2-step sign-in?** Admin panel -> **Team & access**: does the owner show 2-step ON? Is "Require two-step sign-in" on for the team? And 2-step on GitHub, Supabase, Namecheap and both Gmail accounts?
11. **Backups:** GitHub -> **Actions -> Backup restore drill**: is the latest run green? Is `BACKUP_PASSWORD` at least 24 random characters (yes / no only)?
12. **SQL installed?** Supabase -> SQL Editor -> open `supabase_check_installed.sql` from the repository -> Run: which rows do **not** say `ok`?
13. **Admin page key:** is it at least 20 random characters (yes / no only)? If not, will you make a new one?
14. **Plan:** Supabase -> **Organization -> Billing**: which plan and spend cap setting is on, and what does the Usage page show for egress this month?
15. **Visitors:** roughly how many people open the website or store each day who are not students (ads, Instagram, WhatsApp shares)?
