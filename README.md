# Aspiron Education

Static website on Cloudflare (since 26 Dec 2026, see "Hosting on Cloudflare") + Supabase (database functions). A change merged to `main` is live in a few minutes.

**Pending work, task by task:** `PENDING.md`.

## Pages
| Page | What it is | Scripts |
|---|---|---|
| `index.html` | Student app (test series store + My tests, results, mistakes, tracker, PYQ, reviews, Refer & earn) | `config.js`, `app1.js` … `app29.js` (+ `login.css`, `landing.css`), `pyq-syllabus.js`, `v3.js` + `v3.css` (new design, beta, off by default) |
| `cp-dt764twzf54s5m.html` | Admin panel (needs the private access key + admin password) | `config.js`, `parser.js`, `qrcode.js`, `cx/core.js`, `cx/ui.js`, `cx/amsg.js`, `cx/lang.js`, `cx/m-*.js` (incl. `cx/m-ops.js`: Storage + Billing & costs, needs `supabase_v70_ops.sql`), `cx/shell.js` |
| `store.html` | Public store, in the admin console's design (menu on the left on computers, menu bar at the bottom and a ☰ menu drawer at the top left on phones): a welcome in five animated steps, once (name, class 9 / 10 / 11 / 12 / Dropper, exam NEET / JEE / CBSE / CUET, mobile, city; no Google or email; filled in from the student app on the same phone); pages Home (the student's course in rows by section — Full syllabus, Subject-wise …, arranged in Store setup), Books & PDFs (Class 10 / 12 sample paper books, My books), Search, Reviews, Help and Profile & settings (details, course, theme, the last order, Sign out / Delete account — opened from the Settings button in the top bar), Explore page (description, schedule, demo tests, reviews), Coming soon · Notify me, UPI payment, verify on Telegram / WhatsApp (message + payment screenshot), light / dark / auto theme | `store-theme.js`, `store.css`, `config.js`, `qrcode.js`, `store.js` `store.html?ref=CODE` is a promotion link: the visit and the orders made after it are counted in Admin → Store → Promotions. Links: `#/books`, `#/search`, `#/reviews`, `#/help`, `#/me` open a page, `#x=<id>` a series' Explore page |
| `admin.html` | Decoy "404" page (the real admin page has a hidden name); looks exactly like `404.html` | – |

Scripts load in number order; a later file adds to or replaces functions of earlier ones.
After changing a script, raise its `?v=` number in the page that loads it so phones get the new copy — **always**: the service worker keeps a file with the same number on the phone and never asks for it again. A file loaded by several pages (e.g. `config.js`) must have the same number on all of them.

Other files: `sw.js` (installable app, always loads the newest pages), `manifest.webmanifest` /
`cp-dt764twzf54s5m.webmanifest` (app icons and names), `pyq-data/` (past papers for the admin PYQ import),
`lib/` (exact copies of pdf.js 3.11.174, JSZip 3.10.1 and Tesseract.js 5.1.1 from npm, so the admin page runs no script from a third-party CDN;
the OCR worker and language data still load from jsDelivr / tessdata as before),
`supabase/functions/send-push` (phone notifications and 🔔 test-live alerts).

## SEO pages (`scripts/build_seo_pages.py`, `seo.css`)
- **Public, pre-rendered pages** (plain HTML, readable without JavaScript): `/about`, `/neet`, `/jee`, `/cbse`, `/cbt`, `/test-series`, `/cbt-test-store`, `/faq`,
  `/blog/` with 3 guides, and Hindi pages `/hi/neet`, `/hi/faq` (linked both ways with `hreflang`).
  Each has one h1, a 2–3 line direct answer at the top, "Last updated", breadcrumbs, FAQ, Open Graph / Twitter tags and
  JSON-LD (Organization, WebSite, BreadcrumbList, Course / Article / FAQPage).
- **To change the text:** edit `scripts/build_seo_pages.py`, set `UPDATED`, run `python3 scripts/build_seo_pages.py`.
  It rewrites those pages and `sitemap.xml`, and stops if a title is not 50–60 or a description not 140–160 characters.
  Add YouTube / Facebook links to `SAME_AS` there once the profiles exist.
- `robots.txt` lets search engines and AI crawlers (GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended …)
  read every public page; `llms.txt` is a short summary for AI assistants. `og-image.jpg` / `.webp` (1200×630) is the share picture.
- `404.html` is the branded "Page not found". `admin.html` and the admin page's no-key screen show the **same** page, so the
  decoy still cannot be told apart from a real missing page. Change all three together.
- The first addresses `/neet-test-series`, `/jee-test-series`, `/hi/neet-test-series` are small "moved" pages (noindex + canonical) that send visitors to the new ones.
- The home page has a `<noscript>` block (h1, summary, links) for crawlers that do not run JavaScript; students never see it.
- The student app (`/`) stays as it is: login, dashboard and tests are `#` addresses on one page, so they are not separate pages for Google.

## Brand: name, logo, start-up animation (`index.html`, `config.js`, `manifest.webmanifest`)
- **Name:** "Aspiron Education" everywhere (`SITE_NAME` in `config.js`, page titles, app name on the home screen, store, messages). Under ASPIRON it is always **EDUCATION** (never "Study Hub").
- **Logo:** the letters, cap, swoosh and star are traced from the official logo into vector shapes, kept once in the hidden `#bsprite` at the top of `index.html` (`#bA` the A, `#bCap` + `#bArc` + `#bTas` the cap and tassel, `#bSw` swoosh, `#bSt` star, `#bWord` ASPIRON, `#bEdu` + `#bLnL` / `#bLnR` EDUCATION and its lines). Dark parts take the text colour, so the logo turns white in dark mode; the gold is the `#bG` gradient.
- **Header:** ASPIRON in the logo's own letters (the cut P and R), spaced out, navy-to-slate colour, with a small grey EDUCATION below as real text, so it stays sharp (`.brand .bmk`). A soft shine passes over the name every 8 s (16 s in lite mode), never while the app is in the background or in a test. No glow behind the name (it looked smudgy); the shine that sweeps over the letters takes the colour picked in Theme settings: `--brand-glow` / `--brand-shine` are defined in the CSS, and `brandGlow()` (`app1.js`, run from `syncTheme()`) writes the chosen colour into the root variable after every colour or mode change. There is no profile picture in the header any more — the menu opens the profile (*View Profile*). The name's shape is a mask (`data:` SVG in the CSS), so the shine is moved by the phone's graphics chip.
- **Start-up animation** (`#splash`): the A rises, the gold swoosh sweeps across, the cap drops onto the A and its tassel swings, the star sparkles, then ASPIRON / EDUCATION appear with a shine (about 1.8 s, tap to skip). Every part is its own small layer and only `transform` / `opacity` move, so it stays smooth while the scripts load underneath. It plays in full once per app launch; a reload in the same session shows the logo only briefly. With *reduce motion* on, the logo shows without movement.
- **Sound:** a soft whoosh, tap and chime made in the browser (no sound file). It plays only where the phone allows sound without a tap (the installed app on Android; not on iPhone). Students can turn it off: Settings → *Opening Sound* (`cbt_snd`).
- **Lite mode** (`html[data-lite]`, set in the `<head>` before the first paint): phones with 4 cores or fewer or 2 GB memory or less, data saver on, or battery at 20% or less and not charging. It keeps the frosted header and menu bar (lighter blur) but drops the blur behind sheets and the menu drawer, uses the plain page slide instead of the full-page transition, and stops decorative loops. Decorations that used to loop for ever (home card glow, live-test pulse, notification bell) now play a few times and stop, for everyone.
- **Faster opening:** Google Fonts no longer hold up the first paint, and the service worker serves every file that has a `?v=` number straight from the phone (fetched once per new number). **So a changed script or style must get a new `?v=` number, or phones keep the old copy.** Pages themselves still always come from the network first.
- **App icons:** `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` show the logo symbol on ivory. Phones that installed the app pick up the new icon and name by themselves (Android can take a day or so).

## New student design, beta (`v3.js`, `v3.css`)
- **Off by default.** The classic design stays exactly as it is. A student turns the new design on from the classic menu
  (*Try the new design (beta)*, also in Settings) and back off from the new menu (*Switch to the classic design*). The choice is
  saved on the phone (`localStorage` `cbt_v3`); nothing is stored on the server.
- **Only screens, no new system.** It reads the same data as the classic app (`cbt_catalog`, `cbt_notice`, `cbt_store`, `cbt_banners`)
  and uses the classic functions for every action: `openTest` (exam screen), `openReview` (result and solutions), the store page
  for buying, and the classic pages for question bank, PYQ, test generator, mistakes, saved questions, notes, tracker, results
  and refer. When a classic page opens, a small *New design* button brings the student back.
- **Separate styles.** Everything is drawn inside a Shadow DOM (`#v3host`), so `v3.css` cannot change the classic design and the
  classic CSS cannot change the new one. It has its own theme (Light / Dark / Black, 5 palettes each, `cbt_v3_theme`); the exam
  screen keeps the classic theme.
- **One feature, one way to open (`FEAT` + `openF(key)` in `v3.js`).** Every place that opens a feature uses this one list:
  Home (quick buttons and the tiles lower down), the menu, quick search, Library, Tools, the computer's side buttons and the
  Ultra Learning cards on a series page. So *Results* is always the Results page (Waiting, History, Leaderboard, Analysis,
  Mistakes), *Test history* is always the history list, and *3D models* is always the 3D Lab (it checks the plan inside, so
  no plan wall is shown in front of it, from anywhere). An Ultra Learning card finds its feature by its name in Admin → Plans
  (the words in the list), so "3D models", "3-D Models" or "3D Lab" all open the Lab.
  **A new feature:** add one line to `FEAT` and use `data-a="f" data-k="<key>"` on any button; never write a second opener.
  `tests/e2e/features.js` checks this (and that every menu item goes through the list).
- **Addresses:** `#/` Home, `#/x/test`, `#/x/tools`, `#/x/lib`, `#/x/stats`. Every other address opens the classic page.
- **Home** follows the test series picked in the top band (▾): *Upcoming Events* and the *Weekly Schedule* show only that
  series. The schedule can go to any week (‹ ›) or month (month name or the calendar button).
- **Tests:** the poster from **Admin → Tests page** (edge to edge, search bar on it, the two big buttons on its bottom), then
  offer boxes, the Admin → Broadcasts → Home banners as a slider, and the test series. *My Test Series* opens its own page.
  The filter is Exam / Class / Subject, set in Admin → Tests page (see v61 below).
- **Not built yet** (shown as *Coming soon* in the Library): books reader, handwritten notes and DPPs, mindmaps and flashcards,
  download manager. Syllabus progress needs new data and is not shown (XP, streak and the overall leaderboard: see Level Up below).
- **To remove it:** delete `v3.js`, `v3.css` and the `<script src="v3.js?v=…">` line in `index.html`.

> **Every time `v3.css` or `v3.js` changes, raise BOTH numbers together:** `const V3VER=…` at the top of `v3.js` (this is the `?v=` of `v3.css`) and `v3.js?v=…` in `index.html`.
> If `V3VER` is left alone, phones keep the old stylesheet and new screens look unstyled. `tests/e2e/purchases.js` checks that the two match.

## Explain like a teacher (`teach.js`)

On a result's Solutions the written solution stays closed until tapped, and a question with an explanation has the button
*Explain like a teacher*: a small pen writes on a board while the phone's own voice explains (no paid service, nothing
stored, no extra database call). The admin types the explanation as usual. All of these are optional:

- `[HI]`, `[EN]`, `[HINGLISH]` on their own line start that language (the student picks it at the top).
- `Step: title` or a blank line starts a new step.
- A line starting `>` is only spoken (and shown under the board): the teacher's talk for the lines above it.
- `Answer:` / `उत्तर:` = circled, `Remember:` / `याद रखो:` = highlighted, `Mistake C:` / `गलती C:` = only for a student who chose C.

A test that has Hindi text (test builder) also gets the हिंदी / English buttons: run `supabase_v153_solution_langs.sql` once
(after v152). `cbt_solution_langs` sends the student's own result only, one question at a time, when the teacher page opens.
Only languages that exist have a button. When both exist there is also Hinglish: the pen writes the English solution and the
voice speaks the Hindi one (an explanation with its own `[HINGLISH]` part uses that instead). In that Hinglish speech the
science words are said in English (`TERMS` in `teach.js`: परमाणु → atom); add a word there if one still sounds bookish.

The font is in `lib/kalam/`. After changing `teach.js`, raise `teach.js?v=` in `app4.js` (`teachOpen`).

## My purchases, receipts and account deletion (`v3.js`, `supabase_v101_orders_delete.sql`)
- **Profile** is ONE calm page (v130): a dark hero (photo with the pencil badge outside the circle, name, level, XP / Average / Day streak as plain numbers, no boxes); the details slide over it as you scroll, the hero fades and the photo + name move into the top bar. Details are read-only; **Edit** opens a sheet (v131): First | Last name, E-mail, mobile with a fixed +91 (read-only, Change goes to support), Male / Female, State | City (pick from a list or type), date of birth, then Optional: school or coaching, parent | dream college, about; *Update details* stays at the bottom. The edit icon everywhere (student app, store, admin) is a plain pencil. A ⋮ menu has: My purchases, Exam countdown, Settings, Chat with support, Account deletion, Log out.
- **My purchases** (Profile ⋮, Settings, menu): the student's own PAID store orders, free ones too (`cbt_my_orders`). An order opens as a receipt printer (v140): a small POS printer (cutter teeth on its slot, a window with the paper roll turning, a green LCD, a status light) prints a real-looking thermal slip that rises out of the slot header first, one phone tick per printed line. Pull the slip sideways: it bends at the cutter, tears off (torn edge, a stub stays in the cutter), follows the finger anywhere, and you drop it on **Download** (the paper window then closes in place; *Print it again* reprints). Tapping Download first tears it by itself. The slip shows receipt no., date & time, billed to, mobile, e-mail, paid via (v105), item, coupon / wallet, total and the amount in words, with a barcode.
  (one smooth print from the top, the machine shakes and its roller turns; then a finger hint "swipe down", and the paper tears off into the Download button; CSS + a little JS in `rcpView`, off with reduced motion). **Download / Share receipt** draw a PNG invoice on the phone (canvas, brand logo, billed-to, table with lines, totals, PAID stamp, amount in words); nothing is uploaded. Address, GSTIN and email are printed only if you fill `INVOICE` in `config.js` (they are empty now, so nothing is invented).
- **Flash cards** (`supabase_v106_flash_cards.sql`, then `supabase_v35_admin_team.sql` again): Admin → Flash cards (Tests & questions) makes decks; type one card per line as `Front || Back`. Students open them from Ultra Learning, the Library (With Ultra) or quick search (`FEAT.flash` → `openFlash`): a deck list, then cards that flip, *Again* / *Got it*, and a review-only round. The plan is the new feature row `flash` (Ultra only) in Plans → Access; like the others it is only locked once the owner turns the locks on. A plan label with no page yet (a new row in Admin → Plans) opens a "being prepared" sheet instead of doing nothing: add it to `FEAT` when its page exists. Browser test: `PGDATABASE=e2e node tests/e2e/flash.js`.
- **Series page extras** (`supabase_v104_series_extra.sql`, then `supabase_v35_admin_team.sql` again): Admin → Series page → *More on the Description tab* holds, per series, an orientation video link, Other details (numbered list), FAQs (`Question || Answer`) and Recommended study material (`Title || picture link || open link`). Students read them with `cbt_series_extra()`; without the SQL they are simply not shown. The series page top bar has SP points (XP number), a bell (Announcements, no longer a tab) and three dots (Share, SP points, Receipt). The *Pro & Ultra* tab lists what the Pro and Ultra plans add (from Admin → Plans). Browser test: `PGDATABASE=e2e node tests/e2e/seriespage.js`.
- **Description page** (`supabase_v129_description_page.sql`, run once after v104): the Description tab of a series page is a validity ring, tiles (orientation video, Tests, Schedule, Syllabus, Answer keys), How it works, What you get, a Compare plans table, Inside this series, study material, About and FAQs with an *Ask us* button. In Admin → Series page → *Description page* the admin sets the video title, language and parts (`0:00 || Part name`, tapping one jumps there; the video plays inside the app with YouTube's privacy mode), the How it works steps (`When || Title || One line`), the Ask us link (empty = the student's Doubts page), which tiles show, and the order and visibility of every section. A section with nothing in it is never shown. Browser test: `PGDATABASE=e2e node tests/e2e/description_admin.js`.
- **Name on the series page** (`supabase_v130_series_heading.sql`, run once after v129): in Admin → Series page, each series can set the font of its name (7 to pick from, shown with the series name), its size and colour, its own words, a small line above it and whether the numbers row shows. The series page and its folders take their colours from the student's theme, and on phones that support it the name and cover move with the scroll on the compositor (smooth, no lag).
- **Free access** (`supabase_v103_free_access.sql`): a series given in Students → access is listed in My purchases as *Free access* with its own receipt (`FREE-XXXXXX`, "ACCESS RECEIPT", FREE stamp). A series already bought in the store appears only as the order; the Free-for-everybody tag is not listed. New grants keep their date (`cbt_private.access_dates`, a trigger on `series_access`); older ones show "Earlier".
- **Account deletion** (Settings → Additional settings, or Profile ⋮): warning, then a sheet that needs the word DELETE, then `cbt_delete_request`. It is only a request in
  `cbt_private.delete_requests`; the owner deletes the student in Admin and sets the request to `done`. The student can withdraw it (`cbt_delete_cancel`).
- **Who handles a deletion request:** the owner, in Admin → Students & accounts → Deletion requests (`cx/m-delreq.js`, `supabase_v102_delete_requests.sql`, then v35 again). Needs Full access to Students; a viewer can only look.
  The app shows the student the 24-hour promise; the app and the server never delete by themselves. Delete now = Students → Delete, and the request keeps only the last 4 digits of the number.
- Log out asks "Do you want to log out?" first (same sheet from the menu, Settings and Profile).
- Test by hand: `PGDATABASE=e2e node tests/e2e/purchases.js` (SHOTS=dir for screenshots). `break_it.sql` sections 58 and 59 cover the SQL; `tests/e2e/delreq_admin.js` the admin page.

## Class + exam: first-time setup and test series for each student (`v3.js`, `store.js`, `supabase_v100_student_category.sql`)
- **Categories:** class Class 9 / Class 10 / Class 11 / Class 12 / Dropper; exam NEET / JEE / CBSE / CUET (`PF3` in `v3.js`,
  `CLS` and `CN` in `store.js`; the classic profile in `app6.js` uses the same lists).
- **App, first sign-in:** a full-screen setup in five steps — welcome, *How the app works* (test series, live tests and
  All-India rank, result analysis, PYQ), class tiles, exam tiles (a tapped tile moves on by itself), *All set* with
  notifications and install. **There is no Skip:** until the class and exam are saved, the setup opens again on every page
  and every app open. They are saved in the profile (`cbt_pf_<mobile>`) and on the account (`cbt_keep`), so another phone
  does not ask again. A student whose old profile has *College*, *Boards* or *Other* is asked once (Boards → CBSE is ticked).
- **Change any time:** Settings → *Class and exam*, the line under the name in the menu, Profile, or **Change** on the
  Tests page. The new design only; the classic design keeps its own profile sheet.
- **Test series for the student:** the Tests page shows only the series tagged (Admin → Tests page) with the student's exam
  and class, with a bar *Test series for you · NEET · Class 12* — **See all** shows every series, **Change** switches the
  category. A series with no tags shows for everyone.
- **Store welcome:** five steps, one at a time with motion (name → class → exam → mobile → city; progress bar, each step
  slides in, tiles pop with a tick, a finishing ring). No Google or email. Filled in from the student app on the same
  phone. Saved in `store_me` (`{name, mobile, course, cls, city}`); Profile & settings → Edit changes class and city, the
  exam tiles switch the store's series. Admin → Store → Edit → *Show for*: Everyone / NEET / JEE / CBSE / CUET only.
- **Setup:** PENDING.md → 1.18. Test by hand: `PGDATABASE=e2e node tests/e2e/onboarding.js` (not in CI).

## Landing page before sign-in (`app29.js`, `landing.css`, `landing/`)
- Anyone not signed in first sees the landing page (not the sign-in form): top bar (☰ menu · logo · links · light / dark ·
  **Login / Register**), eight full-screen parts told by one 3D picture that follows the scroll (logo, home screen, a question you
  can answer, analytics, 3D Lab, rank slider, ten features, four steps), then NEET / JEE / CBSE, **Get the App**, social links and
  a footer with Privacy, Terms and Refund. How to rebuild the 3D file: `landing/README.md`.
- **No server calls** (owner's rule, saves egress): nothing on this page or the sign-in screen asks Supabase. So Admin → Banners,
  the live store list and the reviews are **not** on the landing page (they are in the Store and the app). Social links are the
  ones kept on the device, or those in `config.js`. `tests/e2e/student.js` and `media_cache.js` check this.
- The 3D is drawn straight to the screen at the screen's own sharpness (up to 2.6x on phones, never below 1.5x) with no softening
  effects, and runs at the screen's own rate (60 to 180 Hz). A phone too slow for that, data saver or "reduce motion" gets the
  same page with still pictures. Every 3D object is measured and fitted into the free space, so it never covers the words or the bar.
- The menu slides in from the left and closes with ✕. Login / Register opens the usual sign-in; the ✕ on the sign-in screen and the
  phone's Back button come back to the landing page.
- **Get the app pop-up**: on every opening or refresh in a browser tab, a few seconds after the page opens or once the sample question is passed; closed, it stays closed until the page is opened again (never while the question is being answered, never in the installed app): *Install App* (Chrome's install prompt; on
  iPhone or when the browser offers none, short steps: Share → Add to Home Screen / menu ⋮ → Install app) or *Continue on Web*.
- Skipped (sign-in shows at once) when the student comes back from Google / an email link, has a link to open after sign-in, or
  after a "please sign in again" message.
- **No access requests any more**: "New student?" and every old "Request access" link open *New here? Get your access code*:
  1 buy a test series in the Store → 2 verify the payment on Telegram / WhatsApp → 3 get the access code → 4 sign in with mobile + code.
- **Founder**: Sanjay Joshi — on `/about` (and its FAQ) and as `founder` in the Organization
  JSON-LD of every page (`index.html`, `scripts/build_seo_pages.py`).
- Colours: graphite + gold (`--acc`, `--grad` in `landing.css`, which also colours the sign-in).
- On a computer (or "Desktop site" on a phone) the sign-in has the student pass on the left and the form
  on the right; without 3D it is one column.
- **Continue with Google** is shown. While `EMAIL_LOGIN` is `false` it opens the same steps with "Google sign-in is coming soon";
  once it is `true` (PENDING.md 4.3) it signs in with Google as before. Email + password stays locked ("Coming soon").

## Student login: email + password or Google (`app28.js`, `supabase_v65_auth.sql`)
- Look (`login.css`): a graphite and gold **student pass** drawn with CSS 3D (sharp on every phone, works without WebGL). The mobile number or email is written on it while it is typed; for the access code it turns round and shows only dots. Nothing is sent while typing. The gold ribbon behind it (`landing/scene.js`) grows with each digit. *Access code* and *Email* are two tabs over one form; on a computer the pass is on the left and the form on the right. Loops stop in lite mode and with reduce motion.
- The login screen opens on **Access code** (mobile number + code). The **Email** tab has email + password (create account, forgot password), and **Continue with Google** is below both.
- Supabase Auth is used only to prove who the student is: the database (`student_signin`) then gives the usual sign-in token (`st1.…`), the app keeps that, and the Supabase session is ended. Every other function, the 2-device limit, block and sign-out work as before.
- A login is joined to **one** student (`students.auth_uid`). An existing student joins it once with mobile number + access code (`student_link`, 10 wrong codes an hour per login). A new student sends a request with name + mobile (`student_request`); after approval the login alone signs in. A request never joins a number that already has an account, and the answer never says whether it has one.
- Only a confirmed email counts (Google logins are confirmed). The three `student_*` functions are open only to the `authenticated` role; everything `cbt_*` stays closed to it (v35).
- Supabase sends the student back to the site with the login in the address (`#access_token=…`); `app28.js` keeps it for that tab only and cleans the address before the app reads it.
- Admin: unjoin a login (student lost that account): `update cbt_private.students set auth_uid = null where mobile = '…';`
- **Setup:** PENDING.md → 4.3.

## Series page: validity, upgrade plans, syllabus, review request (`cx/m-seriespage.js`, `supabase_v64_series_page.sql`)
- **My Test Series** (new design): one card per series with its photo, *Starts on … · Ends on …*, *Upgrade* / *Details*
  and **Open Test Series**. After the end date the series moves to *Expired*.
- **Series page** tabs: **Description** (validity, *Choose a plan* with the upgrade plans and *Upgrade now*, what the
  series includes, about), **Resources** (the series' files from Admin → Tests → series: schedule, syllabus, notes),
  **Tests** (groups = the series' folders, a filter All / Attempted / Not attempted / Resume / Upcoming / Missed, the
  banner, then the tests in order: live, continue, upcoming, available, waiting for result, attempted, missed) and
  **Reviews**.
- **Admin → Series page** (Commerce): per series the start and end dates, the lines *This series includes*, up to 4
  upgrade plans (store items, with the name shown) and a syllabus for each test; plus one banner for the Tests tab.
  Who can change it: Store = Full access (View only can look).
- **Review request** (both designs): after every submitted test the student is asked to rate the series with stars
  and a comment of at least 15 letters. Closing once shows a short "just 20 seconds" note, closing again lets them go.
  Not asked again once they have written a review with a comment. Saved with the existing `cbt_review_save` (v23).
- **Setup:** run `supabase_v64_series_page.sql` once (after v63), then `supabase_v35_admin_team.sql` again. Until then the
  pages show no dates, plans or syllabus.

## Chapter-wise test analysis (`supabase_v69_test_chapters.sql`)

- **Setup:** run `supabase_v69_test_chapters.sql` once (after v68). No need to run v35 again. Until then the Analytics
  page simply leaves out *Chapters in your tests*.
- **How the chapter is found:** a test question has no chapter of its own. Add the test's questions to the bank
  (Admin → Question bank → *From a test*): each is saved with its subject and chapter and linked to its test question.
  Analytics then counts the student's right / wrong / skipped answers and time per chapter (latest attempt, only after
  the result time). Tests not added to the bank are left out, and the page says how much of the student's tests the
  chapter list covers.
- Read only: no table is created or changed. A student sees only their own numbers.

## Resources folders: order and the folder of an answer key (`supabase_v85_resource_folders.sql`)
- **Arrange the folders:** Test studio → a series → **Arrange Resources** (or the series menu ⋯). The list shows the
  folders of the student's Resources tab (files from *Cover & files*, test folders with an answer key, folders chosen
  for an answer key). Move them with ↑ ↓ and *Save order*: Schedule on top, then any information folder, and so on.
  A folder that is not in the saved list (a new one) comes after the arranged ones.
- **The folder of an answer-key PDF:** a test's menu → *PDF notes link*. Under *Folder in Resources* choose a folder
  (for example Schedule or Cumulative) or *+ New folder*. *Same as the test* keeps it in the test's own folder.
- Nothing is deleted; links saved before stay where they were.
- **Setup:** run `supabase_v85_resource_folders.sql` once (after v84), then `supabase_v35_admin_team.sql` again.
  Until then the app works as before and the admin panel says to run it.

## Database rules on results, students and tests (`supabase_v84_table_checks.sql`, review V3)
- 12 rules in the database itself (a second wall behind the functions): no negative counts, marks or times, no unknown
  student status (only pending / approved / blocked), a mobile of 10 digits, and wide size limits on text and answers.
- Negative marks are typed as a positive number in the test editor (1 for −1); a −1 there is now refused, because it
  would ADD a mark for every wrong answer.
- **Setup:** run `supabase_v84_table_checks.sql` once (after v83), at a quiet time when no test is live (sign-ins and
  submits wait for the few seconds it runs). The table at the end must say *added* on every row.
  A rule that old rows already break is *skipped* (nothing is changed or deleted) and the table shows how many rows;
  send that table to your developer. Busy during a live test? Run it again later.

## Clean answers for bad input (`supabase_v92_error_hardening.sql`)
- Found by running every student function with broken input (wrong ids, huge numbers, 50,000-letter text): 3 of 143 gave a raw database error. "My mistakes" with a huge page offset overflowed a number (the offset is now capped at 100,000; a page is 15–30 items). The admin reviews and suspects pages read their id / number *before* the admin password was checked, so even a visitor could trigger the error; they now read it after the check and answer `{"ok": false, "error": "id" | "days"}`.
- Nothing else in those functions changes.
- **Setup:** first run `supabase_check_installed.sql` and get every row to "ok" (v92 installs the current repo versions of these three functions), then run `supabase_v92_error_hardening.sql` once (after v90). If an older file that makes these functions is run again, run v35 and then v92 again after it.

## Notifications: only the student or the phone itself (`supabase_v83_push_owner.sql`, review V2)
- A phone's notification link can be turned off or moved only by the student it belongs to, or by the phone that made
  it (it has the link's secret key; the app always sends it). Someone who only knows a saved link changes nothing.
- The same phone used by another student after sign-out still moves to the new student, as before. No app change.
- A phone renewing its own link (the service worker does this) cannot renew it into another student's saved link.
- **Setup:** run `supabase_v83_push_owner.sql` once (after v81; it does not need v82). Nothing else. If v10, v36, v45 or v76 is ever run
  again, run v83 again after it.

## Size limits on submitting a test (`supabase_v81_submit_limits.sql`, review V1)
- A submit with answers longer than 60,000 characters (or not a list of answers per question) is refused, the same
  limit the auto-save already has. A 200-question test sends about 3.6 KB, so real students never reach it.
- Only the answers and times of the test's real questions are saved; the attempt's id is cut to 80 characters.
  Score and grading are unchanged.
- **Setup:** run `supabase_v81_submit_limits.sql` once (after v80). Nothing else. If v30 or v41 is ever run again,
  run v81 again after it.

## Weekly schedule shows what was added (`supabase_v78_series_feed.sql`)

- **Setup:** run `supabase_v78_series_feed.sql` once (after v77). Nothing else.
- Weekly schedule (Home → View Weekly Schedule): each day shows its tests (by the time they go live) and, under
  *Added this day*, the files, announcements and answer-key PDFs added to the series that day (`cbt_series_feed`;
  announcements and answer keys only for students who have the series, files open by the v77 rules).
- Home shows only ONE test of the chosen series: the one live now, else the next one. The one after it shows once
  this one is over ("N more in the schedule").

## Security review fixes, Nov 2026 (`supabase_v82_cron_key.sql`, `send-push` CRON_KEY)

- **Section names can no longer run as code (F-04):** section / topic names in the exam screen (both designs), the
  results and mistakes filters and the PYQ topic list are put into their buttons as escaped text
  (`esc(JSON.stringify(…))`). Test: `tests/e2e/v3_xss.js` presses section buttons whose name holds `&quot;`.
- **send-push "due" only for the database's minute job (F-05):** `supabase_v82_cron_key.sql` makes a random key in
  `cbt_private.settings` (`cron_key`), and the minute job sends it as `x-cron-key`. When the Edge Function secret
  `CRON_KEY` is set to the same value, other callers of mode `due` get 401 before any work is done. Until it is set,
  everything works as before. A refused call still counts as an Edge Function invocation: limiting floods of calls
  needs Cloudflare (or similar) in front.
  - **Owner steps, in this order:**
    1. Run `supabase_v82_cron_key.sql`.
    2. Run `select value from cbt_private.settings where key = 'cron_key';` and copy the value.
    3. Edge Functions → Secrets → add `CRON_KEY` with that value, then redeploy `send-push` (Verify JWT off).
    4. Check: mode `info` shows `secrets.CRON_KEY: true`; a few minutes later
       `select status_code, count(*) from net._http_response where created > now() - interval '10 minutes' group by 1;`
       shows only 200 (401 = the secret and `cron_key` differ).
  - If the secret is set **before** step 1, LIVE-now / result alerts stop until step 1 is run.
  - `v36_notice_audience` now builds the same job with the header, so re-running it is safe. Re-running the older
    `v12_test_alerts` / `v22_alerts_via_send_push` removes the header: run `v36` again after them.
- **GitHub Actions pinned to commit SHAs (F-08)** (`# vX.Y.Z` comments; Dependabot keeps updating them).
- **`supabase_v49_v50_all_in_one.sql` is an old file (F-13):** on a database with v62 or later it stops with an error,
  because its copy of v35 has no admin-key check. Run `v49_answer_sheet`, `v50_rank_order` and `v35_admin_team` instead.
- New in the install order: `… → v80_access_check → v35_admin_team → v81_submit_limits → v82_cron_key`. `supabase_check_installed.sql`
  now also shows v74 and v82.

## Files: free or paid one by one, and Google Drive links (`supabase_v89_file_access.sql`)
- **Admin → series → Settings → Cover photo & files:** every file (Syllabus, Notes, PDFs) can be **Everyone (free)** or
  **Students with the series**; a row has a **Make free / Make buyers only** button. The Schedule is always free.
  A file can also be added as a **Google Drive link** (share it as "Anyone with the link"); only the link is stored.
- **Student:** a free file opens without buying (upload: View; Drive link: View and Download from Google). Paid files stay locked.
  The Drive link is never in the catalog or the feed: the server gives it (`cbt_file_link`) only to a student who may open it now
  (lock and "opens at" time checked). A buyer can still forward a paid Drive link, so uploads are safer for paid content.
- **Setup:** run `supabase_v89_file_access.sql` once (after v88), then `supabase_v35_admin_team.sql` again. Until then the
  admin form hides the new options; nothing changes for students. Existing files stay "buyers only".

## Plans: Basic / Pro / Ultra and Upgrade (`supabase_v90_plans.sql`)
- **Student:** the gold **Upgrade** pill on Home opens the plans. Basic (any paid test series), Pro and Ultra cards, then
  the compare list (✓, ✕, Demo or a short text like “4 a month”), the price with MRP and % off, and **Upgrade now**.
  The order summary shows the plan, **add-ons** (handwritten notes, test pass …, with a picture), a **donation**
  (₹10 / 25 / 50 / 100 …), a **coupon** and the bill. **Payments are not open yet:** Proceed to buy says so and offers
  **Notify me** (the choice is kept; nothing is charged, bought or unlocked).
- **Admin → Plans** (Sales & billing): names, prices (empty = “Price coming soon”), days, the compare list rows,
  add-ons with pictures, donation amounts, plan coupons and the Notify me list. Store = View reads, Store = Full access
  changes. The store website and its coupons are not touched.
- Locks: see *Plan access* below (v92).
- **Setup:** run `supabase_v90_plans.sql` once (after v89), then `supabase_v35_admin_team.sql` again. Until then the
  Upgrade pill works as before.

## PYQ Analyzer (`supabase_v93_pyq_analyzer.sql`, `v3.js`, `cx/m-pyq.js`)
- **Student (Library → PYQ Analyzer):** three steps, each its own page.
  1. `#/pyq`: how many years of real papers we have (questions, papers, chapters), then **Choose your exam**: NEET (UG),
     JEE Main and JEE Advanced (the JEE ones say *Coming soon*). *Data coverage* lists the years not added yet (never shown as 0).
  2. `#/pyq/NEET`: the three subjects (Biology, Chemistry, Physics: questions, chapters, most asked chapter), a search for any
     chapter or topic, then **Your practice**: Continue where you left off, Smart practice, My performance, Wrong answers, Saved
     questions; a short *How to use* (can be closed) and the plan card.
  3. `#/pyq/NEET/s/bio`: Class 11 / Class 12, the most asked chapters of that class, and the chapters: **Biology by NCERT unit**
     (Unit 1 Diversity in the Living World … Unit 10 Ecology; `PYQ_UNITS` in `pyq-syllabus.js`), a unit opens its chapters in
     place; Physics and Chemistry as a chapter list. *By unit / NCERT order* or *Most asked*.
- **Chapter (`#/pyq/NEET/<chapter>`):** questions, per paper, years, papers, repeated; syllabus status; **Practice chapter PYQs**;
  year-wise bar chart (5 / 10 / all years, tap a year; years without a paper are hatched); topic weightage (tap → its questions);
  key insights (most asked topic, recent years, repeats, numerical vs theory, formulas and concepts when the admin added them);
  the question list with search, topic / year / status (not tried, wrong, right, saved) and *Repeated*, with active filters and *Clear all*.
- **Practice:** one question at a time — paper, year, Q no., topic, *Verified* (only when the admin verified it), *Asked 2×*;
  pick → **Submit answer** → right / wrong → correct answer, step-by-step solution, formula, concept, NCERT reference, related
  PYQs (each a fold-out, shown only when the data exists — nothing is made up); Save, Revise later, Report error; Previous / Next,
  the list of all question numbers (right / wrong / not answered) and a summary with *Practise the wrong ones*. `x^2`, `H_2O`
  style text is shown as superscript / subscript.
- **Smart practice (`#/pyq/practice`):** chapter-wise, topic-wise, year-wise (a whole paper in question order), repeated, weak
  chapters, wrong answers, mixed; subject, chapter, topic, years, difficulty (only if set), 10–45 questions, *only current
  syllabus*. The server picks **real PYQs only** (no AI questions).
- **My performance (`#/pyq/me`):** answered / right / wrong / left, accuracy, each subject, chapter strength (Strong 75%+,
  Improving 50–74%, Needs practice below 50%, after 3 answers) and revision lists (wrong, saved, revise later, all) with *Practice again*.
  Progress is saved to the student's account (`cbt_private.pyq_progress`); a student only ever gets their own rows.
- **Plans:** the analysis (counts, charts, weightage) is open to every student. Questions follow Plans → Access & limits
  (feature *PYQ bank*): Ultra (and any plan set to unlimited) opens every chapter; Free / Basic open only the **free chapters**
  the admin picks. A locked chapter shows its full analysis and an *Unlock* card, and opening it spends nothing.
- **Admin → PYQ bank → Add questions:** 1) choose the paper, 2) choose how: Paste text, PDF, Word, Text file, Photo (OCR),
  Excel / CSV or From a test (the same reader as Test studio; an answer key at the end is read too), 3) check the chapter of each
  question (filled in automatically) and save. A paper already in the bank can get more questions (e.g. only Biology).
- **Admin → PYQ bank:** verified count, **Verify all** per paper (only after checking the official key), **Edit** every
  field (question, options, answer, solution, difficulty, type, concept, formula, NCERT / source reference, session, paper
  code, syllabus status, verified) with **History** (who changed what, when), **Add one question**, **Import CSV** (checks every
  row, explains bad rows, chapter by name; Excel → Save as CSV UTF-8; template button), **Student reports** (open / fixed /
  dismissed), **Free chapters**, **Duplicates & repeats**. Imported questions are never marked verified.
- **Setup:** run `supabase_v93_pyq_analyzer.sql` once (after v92), then `supabase_v35_admin_team.sql` again. Nothing is deleted:
  new columns have empty defaults, existing questions start as not verified. Then Admin → PYQ bank → Free chapters, and
  Admin → Plans → Access & limits (PYQ bank: Free / Basic 0, Ultra unlimited; Pro as you like) and turn the locks on when ready.
- **Tests:** `tests/db/break_it.sql` section 52; by hand `tests/e2e/pyq.js` (student walk-through on phone + computer, plan lock)
  then `tests/e2e/pyq_admin.js`.

## Level Up: XP, streak, levels, awards, one leaderboard (`supabase_v97_levelup.sql`, `v3.js`)
- **XP is worked out on the server** from what the student really did (the phone cannot change it). Per **right answer** in a test:
  live attempt **3 XP**, first attempt on another day **2 XP**, the 2nd attempt **1 XP** (3rd and later 0, so one test cannot be farmed).
  **Full test bonus**: first attempt with 90%+ questions answered (10+ questions) **+20** live, **+10** otherwise.
  **Practice**: each PYQ Analyzer / Question bank / Question of the Day question answered right **1 XP** (once per question).
  A test flagged for cheating gives 0; a held-back live result counts once its result is out.
- **Streak:** a day counts when the student answers **25 questions** that day (India time): questions answered in tests (right or wrong) and practice questions together (no lectures, so no 10-minute rule). **Streak Shield**: 1 to start, +1 for every 7 days in a row
  (2 at most). One missed day uses a shield (the streak stays); two days in a row, or one without a shield, start it again.
- **Weekly leagues decide the level** (`supabase_v98_leagues.sql`): every Monday (India time) students play in leagues of up to 45 at
  their own level, from every test series together; a student joins with their first XP of the week. Sunday night each league is
  ranked by that week's XP: **Climb zone** (top third, 15 of 45, needs 100+ XP) → one level up; **Hold zone** (middle third) → same
  level; **Drop zone** (bottom third) → one level down. Level 1 has no Drop zone, level 10 no Climb zone; a small league uses
  thirds of its size, so a student alone cannot climb. So level 10 takes at least 9 good weeks. A week is closed the first time
  anyone opens the app after it ends (no scheduled job). No XP in a week = not in that league, level kept.
- **Two keys per level** (`supabase_v99_xp_marks.sql`): a student goes up only with BOTH the next level's **XP Mark** (total XP:
  Seeker 250 · Scholar 750 · Achiever 1,500 · Ranker 2,500 · Topper 4,000 · Elite 6,000 · Legend 9,000 · Mastermind 13,000 ·
  Aspiron Doctor 20,000) AND a **Climb-zone** finish that week. Climb zone without the mark = **Ready to climb**: the level stays and
  the student climbs in a later week once the mark is reached. So Dr. needs 20,000 XP and at least 9 good weeks. The Level Up page
  shows both keys with their progress; the level road shows each XP Mark; league rows show an "XP Mark" lock.
- **10 levels:** Aspirant · Seeker · Scholar · Achiever · Ranker · Topper · Elite · Legend · Mastermind · **Aspiron Doctor**, each with
  its own crest. At level 10 the name shows a shining golden **Dr.** in front and the Golden Stethoscope badge after it (menu,
  profile, leagues, leaderboard); the title stays for good. Names and colours: `LVL3` in `v3.js`.
- **14 awards** (bronze, silver, gold, platinum), harder than before and tied to the leagues: first climb, podium (top 3), league champion,
  5 climbs, streaks of 7 / 30 / 100 days, live tests, accuracy, full tests, practice, right answers, Golden Stethoscope (`AW3`).
  Level road and awards slide left-right with ‹ › buttons.
- **Leaderboard:** *My league* (this week's league with the three zones, a countdown to Sunday night and past weeks) and
  *All students* (all-time XP, every test series); rows show the level crest, Dr. title, test series, questions, awards and streak.
  Only the first name is shown (as on the test ranks). The board copy (`cbt_private.xp_board`) is brought up to date when someone opens it
  (at most every 2 minutes, 300 students per time): no scheduled job, no extra cost.
- **3D design (v183, 30 Dec):** one *Level Up* page with four tabs, **Level · League · Ranks · Medals**; a dark studio fills the top of the
  screen behind the header, a sheet lies over it, and *My profile* has the same top. Badges, medals, avatars, frames and scenes are pictures
  made in Blender, in `lvl-img/` (about 5 MB, WebP; the turning ones load only when a medal is opened, never in lite mode). To change
  one, keep its name and raise `?v=` in `LIM` (`v3.js`). *Level* has three tasks for the day (25 questions, 15 practice questions, one full
  test); all three done open the **daily box**, which gives a background for the avatar (6 in all), never XP. The full road is *All 10 levels*.
- **Profile set-up (`custom` in `FEAT`):** a 3D avatar (12; the two doctors open at Level 10) with a background and a frame (they open at
  Levels 1, 3, 5 and 10), or the student's own photo with zoom and drag; then name, exam, class, city; then target and dream college.
  The best medals can be shown on the profile, and *Share card* makes a picture on the phone.
  **The own photo is seen by that student only.** The others see the 3D avatar, and one worked out from the name if none was chosen.
- `supabase_v153_avatars.sql` (once, after v99; v35 not needed; check row 76) keeps the avatar, background, frame, boxes, shown medals,
  target and dream college on the account and shows the avatar in the league and the ranks. Before it is run they stay on that phone.
- `supabase_v154_profile_details.sql` (once, after it; check row 77) also keeps gender, date of birth and state on the account. Only the student gets them back.
- `supabase_v155_launch_hardening.sql` (once, last of all; check row 78): limits count a whole IPv6 network as one address, the full picture lists are closed (the app uses the light ones), pictures that come from Supabase have a limit (60 MB an hour for one address, 150 MB a day for everyone; Cloudflare still comes first), caps for everyone together on orders, leads, refer codes and alerts, 8-character order codes. `cbt_lite` also leaves out what the phone already has: the phone keeps the lists of `cbt_catalog`, the questions of a test and the solutions of a result with a fingerprint (`p_have`, cache `cbt-media-ans-v1`, removed at sign-out) and only changed parts are sent. The ranks of a test are kept (`rank_kept`) and worked out again only when a result, a cheating mark or the test changed. A student's "I know this now" marks are taken only for real questions, and the newest 20 notification phones of a student are kept. Run it again after re-running an older file that row 78 reports.
- **Explained in stories (v111):** full-screen pages with bars on top, Next / Back and a tap on either side; colours and art
  animate on every page. *Level Up story* (7 pages: XP, tests, practice, weekly league, 10 levels, the two keys) plays once on
  the first open (`cbt_v3_lvintro`) and from the quick buttons on Level Up and the ⓘ on the league. *Streak story* (4 pages: the
  25-question ring fills, Streak Shield, +1 shield per 7 days, two missed days break it) opens from *What's a streak?*.
  The streak sheet shows today's ring (N/25), the week and two buttons: *Complete my streak* and *What's a streak?*.
  Level Up is shorter: hero with the two keys, 4 quick buttons, streak, level road, awards. Crests have crystal facets
  and a twinkle. **Every test card and live / upcoming card shows the XP per right answer for this student** (3 live,
  2 first attempt, 1 one re-attempt; nothing once no more XP is possible).
- **Where:** Home top line (XP and streak chips open Level Up / the streak sheet), menu → *Level Up & Streak* and *XP Leaderboard*,
  Results → Leaderboard, `#/lvl`, `#/xpb`. A new level plays a full-screen celebration (confetti off in lite mode / reduced motion);
  new XP since the last look shows a small "+N XP".
- **Before the SQL is run** the app works out the same test XP on the phone (no practice XP), and the leaderboard says *coming soon*.
- Tests: `tests/e2e/levelup.js` (tabs, profile set-up, photo, card, box, account); `tests/db/break_it.sql` sections 56 (XP) and 57 (leagues); `tests/e2e/v3_xss.js` opens Level Up and the leaderboard with a script payload in names.

## Promotions board (`supabase_v95_promo_board.sql`, `cx/m-promos.js`, `store.js`)
- **Board:** Admin → Sales & billing → Promotions opens as a table, one line per influencer: code, clicks, leads, orders,
  paid, conversion, revenue, commission, owed (tap a column title to sort; totals at the bottom). *Cards* shows the old cards,
  unchanged (the view is remembered on the computer).
- **Influencer dashboard:** tap a line or a card. Actions (Edit, Share, Payouts, Report for influencer, Pause), 10 numbers,
  and four tabs: **Leads** (every student the link brought: name, mobile, course, when, bought / order waiting / not bought,
  what they bought and the commission; Call / WhatsApp; CSV), **Orders** (as before: count / do not count), **By test series**
  (orders, paid, revenue, commission per series) and **Commission** (a different ₹ per test series; empty = the normal
  commission). The rate is saved on the order when it is marked paid, as before, so a change never alters past orders.
- **Report for influencer:** clicks, students joined, paid students, commission per series, earned / paid / balance due.
  No student name or number. Screenshot it, *Copy text* or *WhatsApp*.
- **Influencer code (optional):** Edit → *Influencer code* (3–20 letters or numbers, e.g. RAHUL10) and *Code is on*. A student
  who types it in the store's coupon box is counted for that influencer (the box shows even when coupons are off). It gives no
  discount by itself; a coupon in Coupons & Refer with the same code gives its discount too. A typed code wins over a link
  opened earlier. Wrong codes count toward the store's "too many tries" limit.
- **Leads:** a student who opens `store?ref=CODE` and enters name + mobile is saved for that link (`cbt_promo_leads`), even
  before buying (at most 10 new leads per connection per hour). Only the admin panel sees them; team members without
  *Contact details* get the numbers cut, as everywhere.
- **Setup:** run `supabase_v95_promo_board.sql` once (after v94). It replaces only the real function behind the v35 wrapper,
  so v35 does not need to run again. If `supabase_v30_promotions.sql` is ever run again, run `v35_admin_team` and then
  v95 again. `supabase_check_installed.sql` row 35 then says "ok".
- **Tests:** `tests/db/break_it.sql` section 54.
- **Phone layout (m-promos v6):** on a phone the board is a list (name, clicks · leads · paid, owed). The influencer page shows
  Report / Pay / Share / Edit, three numbers (paid students, commission earned, owed now), the funnel clicks › leads › orders ›
  paid, and four equal tabs. Series and Commission are tables on a computer and two-line cards on a phone. The commission is
  set only in the **Commission** tab (the *Default* row = any series left empty); Edit no longer asks for it.
- **Commission in ₹ or % (`supabase_v96_promo_percent.sql`):** every commission (normal and per series) is ₹ per paid
  student or a % of what the student paid (10% → ₹30 on ₹299, ₹80 on ₹799; rounded to the rupee, saved on the order when
  it is paid). Commission tab: *Same for every series* (Fill all / Clear all), a live "= ₹30 on ₹299", and *Save + use
  for every influencer* (copies the per-series list and the normal commission to every other influencer). Promotions page:
  **Commission for everyone** sets the normal commission of every active influencer (optionally paused ones too) and, with
  *Same for every test series*, removes their per-series commissions. Setup: run v96 once after v95 (v35 not needed);
  `supabase_check_installed.sql` row 36 says "ok". Tests: `break_it.sql` section 55.

## "DELETE requires a WHERE clause" fix (`supabase_v94_where_fix.sql`)
- Supabase refuses a DELETE or UPDATE without WHERE that comes through the app's API, even inside our functions. Three
  places cleared a whole table that way: **Turn locks on** (Admin → Plans → Access & limits) always failed with
  "DELETE requires a WHERE clause" and the locks stayed Off; the students' overall rank could not be rebuilt; and the
  admin sign-in pause after 100 wrong passwords in an hour was never set. Each now says `where true` (same rows as before).
- `tests/db/break_it.sql` check 53 reads every function and fails if any DELETE / UPDATE has no WHERE.
- **Setup:** run `supabase_v94_where_fix.sql` once (after v93), then `supabase_v35_admin_team.sql` again.
  `supabase_check_installed.sql` row 34 then says "ok".

## Question of the Day: three ways to add (`supabase_v88_qotd.sql`, `supabase_v108_qotd_sources.sql`)
- Admin → Question of the Day → **Add questions** first asks how:
  1. **Write a question:** subject (chapter optional), the question, 4 options, the right one, the explanation.
  2. **From a test series:** pick a series, one of its tests, tick its questions, and choose their subject.
  3. **From the Question bank** (as before).
- Written and test questions are saved in the Question bank too (a test question once, linked as `test:<test>:<n>`), so
  students can practise them later. Text questions only, at most 40 a day. A test whose result is not out yet is refused,
  so its answers never show early.
- **Setup:** run `supabase_v108_qotd_sources.sql` once (after v92), then `supabase_v35_admin_team.sql` again.

## Plan access: what each plan may use (`supabase_v91_plan_access.sql`)
- **The server decides.** One list of features with a limit per plan: -1 = unlimited, 0 = not in the plan, N = N uses a
  day / a month (India time) / in total. Start: Question bank and PYQ = Pro and Ultra, Test generator = 4 a month on Pro
  and unlimited on Ultra, Doubts = 2 to try on Free. `cbt_qb_next`, `cbt_qb_check`, `cbt_gen_create`,
  `cbt_pyq_chapter` and `cbt_doubt_ask` check it inside the function, so the old app and direct calls follow the same
  rule. A retake of a generated test is not counted; tests already made stay open.
- **A student's plan:** a plan given by the admin (until its end date) → Basic if the student has a paid test series →
  Free. Payments are not open, so **Give a plan** is the only way to Pro / Ultra for now.
- **Locks are OFF** until the owner turns them on (Admin → Plans → **Access & limits**). While off, everything works as
  before; the Library only shows the plan of each tool. Uses are counted either way.
- **Library:** your plan card (Upgrade / Go Ultra), PRO tags, "3 of 4 tests left this month", "Unlimited", or
  "Comes with Pro" + **Upgrade to Pro** when locked; Revise and track (mistakes, saved, doubts, notes, study tracker);
  the Ultra corner (PYQ analyzer, question practice, flash cards, 3D models: coming soon). A refused call opens one
  "… comes with Pro" sheet with **See plans**.
- Features that load from static files (Tools, the periodic table) can only be hidden in the app, not locked on the
  server.
- **Setup:** run `supabase_v91_plan_access.sql` once (after v90), then `supabase_v35_admin_team.sql` again. Without it
  the Library looks as before, without the plan card.

## Doubts (`supabase_v87_doubts.sql`)
- **Student:** in a test result, every question has a **?** button. The student writes the doubt (text only, 5 to 1200
  letters) and picks a subject; it can be asked once the result is out. **My Doubts** (the third tile on Home) keeps
  every doubt and the answer, with Waiting / Answered, subject chips and a test-series filter. A waiting doubt can be
  taken back. Doubts are private: other students never see them.
- **Teacher:** Admin → **Doubts** (group Communication): waiting doubts first, filters, search, **Answer** (a link
  button can be added with `[button text](https://link)`), **Close** without an answer, **Delete**, and **Open
  question**. Messaging = View reads; Messaging = Full access answers, closes and deletes. The dashboard shows how many are
  waiting.
- Limits: 20 doubts an hour and 30 a day per student, 3 waiting on one question. No photos and no AI answers (they
  would cost money); no notification yet.
- **Setup:** run `supabase_v87_doubts.sql` once (after v86), then `supabase_v35_admin_team.sql` again. Until then the
  app says doubts are being set up and the admin page asks for the setup.

## Rank: every student's first attempt counts (`supabase_v86_rank_first_attempt.sql`)

- **Setup:** run `supabase_v86_rank_first_attempt.sql` once (after v85). Nothing else.
- A test's rank (leaderboard, "Your rank", percentile, admin Top students) now counts each student's **first attempt
  whenever it was taken**, live or days later. Second and later attempts never count. A first attempt submitted late
  (more than 2 minutes after its own timer, e.g. kept offline) still does not count. The overall rank is unchanged.
- DB checks 38a-38c.

## "Result is out" notification (`supabase_v79_result_alerts.sql` + `send-push` with `result_alerts`)

- A student who submitted a live test sees it under **Test history → Waiting for result** (and on the Home *Attempted* card)
  with a **Notify me** bell. When the result time comes the phone gets "Result is out: <test>" even if the app is closed;
  tapping it opens Test history (`#/h`).
- **Owner steps, in this order:** (1) run `supabase_v79_result_alerts.sql` once; (2) redeploy the `send-push` Edge Function
  (Verify JWT off). Check that mode `info` returns `result_alerts: true` (`v` stays 2: the admin panel needs exactly 2); (3) test: submit a live test whose result time is ~5 minutes away,
  tap the bell, wait. The bell hides itself until step 1 is done, and the "LIVE now" alerts work as before without step 2.
- Its own table and claim: the "LIVE now" alerts are not touched. The result time is read from the test when the alert goes out,
  so moving "Result & answer key at" later never sends an early notification. Sent by the same minute job: no new cost.
- Test: `tests/e2e/result_alert.js`; DB checks 36a-36f in `tests/db/break_it.sql`.

## Live-test guard (`xguard.js`, no SQL)

- A **live-window attempt** (not practice, and its result time, or "Live ends" when there is no result time, has not come
  yet) is a closed-book screen. Practice tests and re-attempts after the result time are not restricted.
- Leaving the page (another app, home, a call, the screen locking, a reload) **submits the test at once**; a window that loses
  focus for 3 s (floating or split-screen app) submits it too, after a "come back" countdown. Back asks "Leave test?" first.
- Copy, cut, paste, select, drag, long-press, print and the usual copy / save / print keys are blocked, and links do not open.
  The screen is kept awake (Wake Lock) so it does not lock by itself. A faint watermark (name and masked number) is drawn over
  the screen. **A web page or installed web app cannot block screenshots or screen recording**; the watermark makes a leaked one traceable.
- It sends the same `cbt_submit` (safe to send twice: the client id returns the same result). Test: `tests/e2e/xguard.js`.

## Free vs paid inside a test series (`supabase_v77_free_vs_paid.sql`)

- **Setup:** run `supabase_v77_free_vs_paid.sql` once (after v76), then `supabase_v35_admin_team.sql` again.
- A student who has not bought a series can open it in *explore* mode (new design): Description in full, the
  **Schedule** files, the **first test** (first in the admin's order), and Reviews to read. Everything else is locked:
  other files, other tests, answer-key PDFs, the new **Announcements** tab, and writing a review. The database checks
  every one of these (`cbt_catalog`, `cbt_start`, `cbt_file_part`, `cbt_test_pdfs`, `cbt_series_posts`, `cbt_review_save`).
- **Admin:** Test studio → series ⋯ → *Cover & files*: *New folder*, ↑ ↓ to order folders and the files inside, *Folder…* to move a file (students see gold
  folder tiles that open with an animation). Series ⋯ → *Announcements (buyers only)*: post, pin, delete.
- Files open with one **View** button (no Save button). A PDF viewer can still let people save what they view.

## Re-attempt, cheating alerts, answer-key PDF (`supabase_v68_reattempt_cheat_pdf.sql`)

- **Setup:** run `supabase_v68_reattempt_cheat_pdf.sql` once (after v67), then `supabase_v35_admin_team.sql` again.
- **Re-attempt:** on the live day a student gets one attempt; after the "Result & answer key" time the test opens again
  and can be re-attempted any number of times. Re-attempts never change the live result or rank (rank = first attempt).
  Fixed: a test with only "Live ends" set (no result time) used to stay *Closed* for ever; now it opens at "Live ends".
- **Cheating alerts:** Admin → Integrity → *Suspicious attempts* lists first attempts with 90 %+ marks in 6 minutes or
  less (and under half the test time). The admin home shows a *Possible cheating* alert. Tag 🚩 or mark *Looks fine*.
- **Answer-key PDF:** upload the PDF to Google Drive (Share → Anyone with the link → Viewer), copy the link, and paste it
  in Admin → Test studio → a test's ⋯ → *PDF notes link*. Students get an *Answer key PDF* button on the test and
  *Open / Download* in Library → Notes & PDFs. Nothing is stored in Supabase. For a live test the link is given only
  after its result time, so the answer key cannot leak during the test.

## Test feedback (`cx/m-testfb.js`, `supabase_v67_test_reviews.sql`)
- After a student submits a test the app asks **How was your test?** about that test: stars and a comment of at least 15
  letters. One rating per student per test (it can be changed); only a student who submitted the test can rate it.
- These ratings are private: **Admin → Test feedback** shows every rated test with its average, the 1–2 star ones, and
  each comment with name and mobile. Who can see it: Reviews = View; deleting needs Reviews = Full access.
- The series review on the store (v23) stays as it was and is still written from the series page.
- **Setup:** run `supabase_v67_test_reviews.sql` once (after v66), then `supabase_v35_admin_team.sql` again. Until then
  the app asks for the series review after a test, as before.

## Study tracker on the account (`supabase_v66_tracker_keep.sql`)
- The study tracker (weeks, subjects, tasks, targets) and the *done today* counts are now kept on the student's account
  with the profile and countdown (`cbt_keep`, v56). A new phone or a cleared browser gets the plan back after sign-in.
  The newest copy wins; *done today* counts are merged. Every value is checked and cut to size on the server.
- **Setup:** run `supabase_v66_tracker_keep.sql` once (after v56). Until then the tracker stays on the phone as before.

## Tests page poster and filter (`cx/m-look.js`, `supabase_v61_tests_page.sql`)
- **Admin → Tests page** (Commerce): the poster at the top of the Tests tab of the new design (best 1080 × 1350 px, 4 : 5;
  keep the top 15% and bottom 25% plain because the search bar and the two big buttons sit there), an optional link, the
  filter lists (Exam, Class, Subject: names separated by commas) and, for each store test series, which of them it is for.
  An empty row means "all" (a full package shows for every subject). Who can change it: Store = Full access (View only can look).
- Students read it with `cbt_store_look` (public, read only). Until the SQL is run the app shows a plain dark poster and
  guesses the filter from each series' course and name.
- **Setup:** run `supabase_v61_tests_page.sql` once (after v60), then `supabase_v35_admin_team.sql` again.

## Social media links (`config.js`, `app27.js`, `cx/m-social.js`, `supabase_v57_social.sql`)
- **Admin → Social media** (Engagement): Instagram, Facebook, YouTube, X (Twitter), Telegram, WhatsApp Channel, LinkedIn,
  Pinterest and Threads, each with a link and an On / Off switch, plus a live preview. Saved links stay even when Off, so a
  platform can be switched back On later without pasting it again. Who can change them: the owner and team members with
  Broadcasts = Full access (View only can look).
- **Where they show** (only platforms that are On and have a link, as round icon buttons): the website footer (sign-in page
  and big screens), the side menu and the phone menu (installed app too: *Follow us*), the store's welcome card and
  footer, and the Contact page. All Off = nothing shows, not even the heading.
- **Safe links:** a link must be `https://` on that platform's own site (an Instagram link must be on instagram.com, etc.);
  the admin page and the database (`cbt_private.social_url_ok`) both check it, so a wrong or harmful link never reaches the
  website. The list of platforms is `SOCIAL_PLATFORMS` in `config.js` and `cbt_private.social_hosts` in the SQL: keep both the same.
- Pages fetch the links once per visit (`cbt_social`, public, read only) and keep them on the device, so they show at once next time.
- **Setup:** run `supabase_v57_social.sql` once (it fills in today's Instagram, Telegram and WhatsApp Channel links, On),
  then `supabase_v35_admin_team.sql` again. Until then the pages show the links in `CBT_CONFIG.SOCIAL` (`config.js`).

## Profile and countdown kept on the account (`app26.js`, `supabase_v56_student_keep.sql`)
- The profile (photo, alternate phone, school, city, class, exam, about) and the exam countdown used to live only in one
  browser's storage, so clearing site data, a full phone, or another browser / phone showed them empty. Name, email and
  mobile number were already on the account (v44).
- Now every save is also sent to the student's own account (`cbt_keep`, one small row of the student, checked and cut to size
  on the server). After sign-in the account fills what this phone lacks (this phone's own values win), and a profile that
  only exists on a phone is backed up automatically. A countdown the student removes stays removed on their other phones.
- Saving on the phone no longer fails silently when the browser storage is full: cached covers, the store list and PYQ
  summaries (all downloaded again when needed) are dropped first.
- **Setup:** run `supabase_v56_student_keep.sql` once. Until then everything works as before (details stay on the phone).

## Start-up sound and header
- The opening sound plays at start where the phone allows it (installed app). A browser tab (Chrome) keeps sound blocked until
  the first tap, so the first tap within 45 s plays the chime once. Never in a test, never if Opening Sound is off in Settings.
- The ASPIRON mark in the header is one solid colour from end to end (no faded middle), sized to whole pixels so its edges are
  sharp; its shine uses the theme colour.

## Question bank and Test generator (`app25.js`, `cx/m-qbank.js`, `supabase_v55_qbank.sql`)
- **Question bank** (`#/qb`, side menu → Question Bank, home tile): students choose subjects (one or more = mixed), chapters,
  topics, level (Easy / Medium / Hard), question type (Multiple choice, Statement based, Match the following, Fill in the
  blanks, Assertion & reason) and source (NCERT based, Previous year / PYQ, Extra · out of NCERT), then practise without
  limit, one question at a time. Questions not tried yet come first. The answer and explanation come from the server only
  after an option is picked; practice numbers per subject are kept.
- **Test generator** (`#/gen`): the student makes their own test with the same choices plus number of questions (5–200),
  time (5–360 min), marking (+4/−1 or +1/0) and order (mixed or subject by subject), then **starts now or schedules it for
  any day and time** (up to 60 days ahead in the picker). The test goes live at that time (home card "Your test is live now",
  list with countdown; the time can be changed or the test deleted before it starts). The server picks the questions (an
  even share of each subject and chapter), keeps the timer, auto-saves, auto-submits at the end and marks it. Result:
  score, right / wrong / skipped, accuracy, time used, subject-wise and chapter-wise (weakest first), every solution with
  explanation, and **Retake**. Up to 30 waiting tests and 20 new tests an hour per student.
- **Admin → Question bank** (Tests & content): *Add all PYQs* (copies the PYQ bank, chapter and topic kept), *Add the questions
  of a test* (auto-tagged chapter / topic / type with pyq-syllabus.js, choose source and level, check and save; adding the
  same test again updates it; *Remove from bank*), *Add one question*, and *All questions* (filter, search, edit, bulk set
  level / type / source, switch off, delete). Add only tests whose live time is over.
- **Limits** (stop bulk copying): 800 practice questions and 800 checked answers an hour per student. English only for now.
- **Setup:** run `supabase_v55_qbank.sql` once (after v54), then `supabase_v35_admin_team.sql` again. Until then the
  student pages say "coming soon". Then Admin → Question bank → *Add all PYQs* and add finished tests. No cost: same database.

## Test series design (`app24.js`)
- **Covers:** the whole photo at 16:9 — never cropped and never covered by text (a soft blur of the same photo fills the
  sides when its shape is different). A series without a photo gets a clean mark (exam + class), not its title again.
- **Test series list:** every series once. Store sections are swipe rows on a phone and a grid on a computer; search or a
  chip shows one list. Each card: cover, exam · class, rating, title, short line, tests / folders / next date, price,
  Details and Buy now. **My tests:** purchased series with progress and the next test.
- **Series page:** cover and details side by side on a computer, progress (owned / free) or the price with Buy now
  (locked), the next or live test, then four separate tabs: **Tests** (folders, then tests outside folders) ·
  **Schedule** (dated tests: live now, upcoming, earlier) · **Material** (files) · **Reviews** (rating, reviews and the
  student's own review — shown only here).
- **Folder page:** folder header, progress, its tests, previous / next folder.
- Colours, radii and shadows come from tokens (`--x-*` on `:root`, built from the theme tokens), so every mode and
  palette works. Access rules are unchanged: locked tests, files and PDFs stay closed on the server.

## Books & PDFs on the store (`store.js`, `store.css`, `cx/m-store.js`, `cx/m-orders.js`, `supabase_v131_store_books.sql`)
- **Setup:** run `supabase_v131_store_books.sql` once in Supabase → SQL Editor, then `supabase_v35_admin_team.sql` again
  (it adds the admin function `cbt_admin_store_book`). Run v131 again if you ever re-run v13 or v54 (they rewrite `cbt_store()`).
  `supabase_check_installed.sql` shows row 58.
- **Two switches — Admin → Store → Books & PDFs:** *Books & PDFs section on the store* (on by default) and *Printed books —
  home delivery* (**off by default**: only PDF books are sold online). A switched-off book is left out of the store list by
  the server, and a new order for it is refused (`book_off`); a printed book's address step answers `print_off`. Orders
  already paid stay: with Books off, a student who bought a PDF still opens it in *My books* (the *My orders* tab).
  The same tab lists every book with its state (On sale / Hidden / Printed off / No PDF link) and an *Add book* button.
- **Admin → Store → Items → Add / Edit:** *What are you selling?* → **Test series** or **Book / PDF**. A book has: format
  (PDF / eBook or Printed book), class 9–12, board, subject (big on the drawn cover), number of sample papers, pages, edition,
  language, "Solutions inside", and for a PDF the **link to the full PDF** (`https://` only — e.g. Google Drive set to
  "Anyone with the link"). Free sample pages: Explore pages → Demo test 1 / 2 (the store shows them as *Sample 1 / 2*).
- **Look (v133, premium; v134 font and dark):** one typeface (Plus Jakarta Sans since v134; Noto Sans Devanagari for Hindi),
  a plain background (no colour washes), black and white with one blue for links, hairline borders, smaller type. Light and
  dark; since v134 dark is a soft charcoal like the student app (`#17181B`), with clearer lines and text.
- **Wordmark (v134):** no logo picture at the top. The top bar (phones, centred), the sidebar and the ☰ menu show the
  student app's **ASPIRON / EDUCATION** wordmark (the same letter shapes, `.bmk` in `store.css`); a light shine runs across it
  on load and when it is tapped (tapping it opens Home).
- **Profile (v134, `#/me`):** your card (initial, name, mobile, exam / class / city, ✎ edit), three tiles (book orders,
  wallet, store rating), the open order, then grouped rows: *Your store* (My orders, Refer & earn, Reviews), *Your exam*
  and *Theme* (switches), coming-soon items you asked about, *Help* (Help & FAQ, Chat with us) and *Account* (Sign out,
  Delete account).
- **Checkout (v135, full screen):** Buy now opens the payment on the whole screen (computers: one centred column). A dark
  top shows the amount (it counts up; coupon and wallet show as chips, the price before them is struck through), the series,
  the medium and who it is for (*Change*). Below it the three steps are cards: **1 Pay** (a ticket: *Scan QR* or *Pay to
  UPI ID*, then *Pay to* and the order code; the coupon box, wallet switch and the "pay only if your UPI app shows <name>"
  line), **2 Payment details** (name on the account, UTR; the address for a printed book) and **3 Verify on chat** (a receipt
  with *Edit*, then Telegram / WhatsApp; no stamp since v138). A done step folds into one green line (*Change* goes back to
  Pay); the later steps wait with a lock. ← goes back or closes, and so does the phone's Back button (one step at a time: Verify → Payment details → Pay → closed). The green **Help** button (top right, v136) opens WhatsApp (else Telegram) with the order code, series, amount and mobile already written. The
  bottom bar keeps *Save QR* (phones) and *Payment done* (v137). Moving forward slides the next card up, going back slides down;
  reaching step 3 the first time bursts confetti. Everything stops with *reduce motion*.
- **Pay step, Waiting, Approved (v137, `supabase_v137_order_status.sql`):**
  - **Setup:** run `supabase_v137_order_status.sql` once in Supabase → SQL Editor (after v131). Without it the store still
    works; the Waiting card just does not turn green by itself.
  - **Top of Pay:** the series name first, then the medium, the student and *Change*, a thin line, then *Amount to pay*
    with the old price struck and a green chip (*Save ₹…*, or the coupon). The logo is a small, light watermark on the
    right (`store-img/wm.png`); no circles.
  - **Coupon box** sits right under *Pay ₹…*, above the ways to pay: one box with *Apply* inside (dashed when empty, dark
    while typing). Applied, it turns into a green ticket with the code and *Remove*; the amount counts down and the QR
    changes to the new amount.
  - **Two ways to pay:** *Scan QR* (a plain QR, no logo; the grey box says "Scan the QR code and pay ₹…") and *UPI ID*
    (UPI ID, amount and order code with copy buttons; the student pays with *Pay to UPI ID* in any UPI app). The pill slides
    under the picked tab and the card grows or shrinks to it.
  - **Bottom:** *Save QR* and *Payment done →* are the same size (Save QR shows only with Scan QR; computers: one button).
  - **After WhatsApp / Telegram** the step becomes **Waiting for verification**: the order code and amount on top, a
    status list (Paid → Sent on WhatsApp → Checking your payment → Subscription active), the receipt under *View*, and
    "You can close this page … no need to pay again". It asks `cbt_store_order_status(code, mobile)` every 8 seconds
    while open and on screen (then every 20 s, then every minute). When the admin approves the order (Admin → Orders),
    the top turns green with confetti: **Your subscription is approved!** and *Open in student app* (books: *Open My
    books*). A rejected order says *Not approved* with *Message support*.
  - **A changed decision (v138):** the Approved / Not approved card keeps asking (every 30 s, then every minute), and the
    store asks again about the 3 newest orders of the last 30 days each time it opens. So if the admin approves an order
    and rejects it later (or the other way round), the card, the banner and *Bought* follow the latest decision.
  - **Store page:** for orders sent from this phone with this number, a yellow *Payment is being checked* banner (tap: the
    status), a green *Subscription approved · Open* banner (× hides it) or a red *Payment not approved*. An approved series
    shows *Already yours* and *Bought* instead of Buy now, so no one pays twice. The phone keeps this in `store_sent`
    (cleared on sign-out).
  - **Motion:** only the changed card moves: it grows or shrinks to its new height (0.45 s, soft ease-out, no bounce), the
    tab pill slides, a coupon or status change keeps the place on the page. Everything stops with *reduce motion*.
  - **Fix:** after a tap on WhatsApp / Telegram the button no longer turns white on phones (the hover colour stuck).
- **Motion (v134):** pages glide in, Profile's parts follow one after another, a soft ripple where a finger lands, cards lean
  to the mouse on a computer. All of it stops with *reduce motion*.
- **Home (v133):** a short greeting and *Pick your NEET test series* (the words rise in), then a **3D stack** of the
  course's top three series (with a photo first): swipe it or tap a side cover to bring it forward, it turns by itself every
  few seconds while untouched and on screen, and on a computer it tilts towards the mouse; the line under it shows the front
  series' name, price and *Explore*. Then **jump chips** — one per section set in *Store setup* (the "batches"), Books and
  Reviews — the section rows, the **book shelf** (books stand in 3D; a tap opens one), one strip of four reasons, Refer & earn,
  reviews and the checkout card (its steps behind an ⓘ). The exam is changed in the ☰ menu or on Profile.
- **Dock and menu (v133; v134 like the student app):** phones: **Home · Books · My orders · Profile** on a floating bar
  at the bottom (the student app's bar: a soft pill glides to the open tab; press and slide along the bar, the pill follows,
  let go to open that tab); Search is the 🔍 in the top bar
  (computers: the search box, or `/`); Help, Reviews, Refer & earn, the exam and the theme are in the ☰ menu.
  **My orders** (`#/orders`) shows the open order (continue paying or verify), *My books* and a link to the student app,
  where bought test series open.
- **Cards (v132, clean; v133 smaller):** photo (the medium, *English + हिंदी*, on the photo), name, rating, price, then
  **Explore now** and **Buy now** side by side in one line. The short description is on the Explore page. Cards grow as they
  slide into a row. Every motion stops with the phone's *reduce motion* setting.
- **ⓘ info buttons (v132, the whole store page):** explanations are not written out on the page. The line under a page's
  title, Books' points, an empty box's text, the reviews note, the privacy line and the sidebar's safe-UPI
  note sit behind an ⓘ next to their heading; tapping it shows them in a small bubble (tap outside, scroll or Esc closes it).
  One observer in `store.js` (`tipify`) adds the ⓘ to anything drawn later. Sheets (checkout, forms, menu) keep their words.
- **☰ Menu (phones):** the three-line button at the top left opens a drawer from the left: your details, every page
  (Home, Books & PDFs, My orders, Search, Reviews, Refer & earn), your open order, Help & FAQ, Chat with us, Profile, your
  exam, the theme and the store's pages (FAQ, About, Contact, Privacy, Terms, Refunds). Back or Esc closes it.
- **Store page:** a *Books & PDFs* page (menu, dock on phones, `#/books`) with class chips (the student's class first),
  PDF / Printed filter, book cards with a drawn cover, and a row of books on Home. Checkout is the same UPI checkout as a test
  series (coupons and wallet work). A printed book asks for the **delivery address** after paying (`cbt_store_ship`).
- **After approval** (Admin → Orders → *Approve* on a book order: no student account, no series): the student opens
  *Books → My books* → **Open PDF**. The PDF link comes only from the server (`cbt_store_book_get`), only for an approved order
  and only with that order code + its mobile number; it is never saved on the phone. 12 wrong tries per hour from one
  connection → "wait an hour". Bought on another phone: type the order code in *My books*. A printed book shows the address
  on the order card and in the approval message.
- Books never show in the student app's test series lists (`app23.js`, `app29.js`, `v3.js` skip `kind = 'book'`).
- **Optional safety:** `STORE_UPI: ["yourid@bank"]` in `config.js` — the store then shows a UPI ID only if it is one of these,
  so a wrong ID saved in the admin panel pauses payments instead of sending money elsewhere.
- Tests: `tests/db/break_it.sql` section 130 (links, PINs, tries, private tables, the two switches, refused orders).

## Test series page like a store (`app23.js`, `supabase_v54_store_map.sql`, `store.js`)
- **Test series** (`#/series`): search bar, **exam (NEET / JEE) and class (11 / 12 / Dropper)** — first taken from the student's
  profile, then saved on the phone — and category chips (the store's sections + Free). Cards show the store's price, offer,
  badge and rating, the number of tests / folders / free previews, and **Explore** + **Buy now**.
- A series the student has **bought leaves this list and moves to My tests** (`#/my`, the box next to the title), with progress
  and the next test. Free series stay in the list (everyone has them) and also show in My tests once started.
- **Unpaid students see everything except the content:** every series, test name, date, folder and file name, demo tests,
  description and reviews. Locked tests, files and PDF notes stay closed on the server (`cbt_start`, `cbt_file_part`,
  `cbt_test_pdfs` check access; a locked file says "opens after you buy"). Free preview tests open as before.
- **Explore** (bottom sheet): Overview (description from Store → Explore, "What you get" = the item's features, facts),
  Resources (folders, tests, study material, demo tests), Reviews (rating, stars, list, replies).
- **Buy now** shows a short "secure checkout" screen and opens the store's payment for that series (`store.html#b=<item>`),
  always for the app's own name and mobile number, so the series unlocks on this account once the payment is approved.
  A locked test or a locked series page offers the same Explore / Buy now instead of "ask the admin". A series with no store
  item shows **Get access** (WhatsApp / support); an item set to "Coming soon" shows **Notify me**.
- **Exam** comes from the store item's course; **class** from words in the series name or description: "Class 11",
  "Class 12" (or "11th", "12th", "11 & 12"), "Dropper". A series without them shows for every exam / class.
- **Setup:** run `supabase_v54_store_map.sql` once. Without it the store item is found by its name, so a store item named
  differently from its test series shows "Get access" instead of "Buy now".

## Coupons and Refer & earn (`supabase_v52_coupons_refer.sql`, `store.js`, `app22.js`, `cx/m-offers.js`)
- **Coupons — Admin → Coupons & Refer → Coupons → New coupon:** a code (e.g. `DIWALI`), *Works till* (and an optional start), then a discount on each series: % off or ₹ off (Biology ₹100 off, Chemistry 20% off …). A series left empty does not take that code. **Each series has one coupon only**: only that code works for it, any other code is refused; a new code on a series replaces its old one. *Remove* stops it at once on every series; at the end time it stops by itself. *Message* copies a ready WhatsApp text with the code and the discounts. **Coupon box on the store** (switch at the top of the Coupons tab): off = students do not see “Have a coupon code?” at all and no code works (checked in the database too); on = the box is back. Your coupons are kept either way. (Needs `supabase_v52_coupons_refer.sql` run again, then `supabase_v35_admin_team.sql`.)
- **Store checkout:** step 1 (Pay) has *Have a coupon code?* → **Apply**. The discount is worked out in the database from the database price; the UPI amount, QR and the Telegram / WhatsApp message show the new amount (price, coupon, wallet, amount). The amount cannot change any more after “Payment done” (earlier: “I have paid”). Wrong codes count towards the store's 20-wrong-tries-an-hour limit.
- **Refer & earn — store page:** menu → *Refer & earn* (also a card on Home and on Profile). Every student gets the link `store.html?r=asp48213` (a short code, `supabase_v71_refer_code.sql`; students who joined earlier keep their old `<first name + last 5 digits>` link) (e.g. `rahul43210`) with Share, WhatsApp and Copy message, and sees friends joined, friends bought, total earned and wallet balance. **Student app:** Profile → *Refer & earn* (and a card on Home, which can be hidden for 7 days) — the same link: it always opens the **store**, never the app; the app page also lists the friends (first name, last 3 digits, bought or not).
- **Who counts:** a **new** number (no paid order, no student account yet, not the sharer's own number) that opens the link and enters its details on the store is *joined* (the first link wins). Joining gives nothing. When you approve that student's **first** paid order (amount above ₹0), the sharer gets the reward — **₹25** by default (Coupons & Refer → Refer & earn → Settings; can be paused). Undo / reject / delete of that order takes the reward back.
- **Wallet:** cannot be withdrawn. At checkout the student turns on **Use wallet balance**: it pays part of the price, or all of it (then there is no UPI step — *Confirm order*, and the order shows *Wallet balance* in Orders to approve as usual). The money is held by the order; a rejected or deleted order, or a pending order left unpaid for 48 h, gives it back by itself. Orders show the price, coupon and wallet used. Admin → Refer & earn lists every sharer (joined, bought, earned, used, balance, details) and **Wallet** adds or removes money by hand (never below ₹0).
- **Safety note:** the store has no sign-in yet — the wallet belongs to the mobile number typed on the store. An order paid with the wallet always needs your approval; approve it only when the student messages you from that number (the order card says so). The planned email / password sign-in for the store closes this.
- **Setup:** run `supabase_v52_coupons_refer.sql` once (after v48 or later), then `supabase_v35_admin_team.sql` again. Until then the store hides the coupon box, the Refer & earn pages say “coming soon” and the admin section asks for the setup. A mobile number changed later (v44) does not move its wallet / referral code — add the money to the new number by hand (Refer & earn → Wallet).

## Push renewal, code guessing, sign-out (`supabase_v76_low_fixes.sql`, review A3–A5)
- **Notifications:** when a phone's browser renews its notification link, the old link's secret key must come with it; nobody else can move a student's notifications to their own device.
- **Access codes:** 100 wrong codes (or unknown numbers) in an hour from one address stop code sign-ins from it for that hour, and you get an alert. Students already signed in are not affected.
- **Sign out:** the sign-in ends on the server at once (even if the app is closed right away), and an email / Google session is ended too.
- **Setup:** run `supabase_v76_low_fixes.sql` (after v75).

## Question bank: no live answers before the result (`supabase_v75_qbank_live_guard.sql`)
- The questions of a test can go into the Question bank only after its result time; the panel says how many were held back. Questions of a live test already in the bank stay hidden from practice and students' own tests (and their answers are not given) until the result time, then appear by themselves.
- **Setup:** run `supabase_v75_qbank_live_guard.sql` (after v74), then `supabase_v35_admin_team.sql` again.

## Email / Google login: the access code once (`supabase_v74_login_code_once.sql`)
- A student who asked for access with email / Google (a request) types the access code **once** after you approve (you send it to that number on WhatsApp, as always). From then on the email / Google login alone is enough. This stops anyone from claiming someone else's new number with their own Google account.
- **Setup:** run `supabase_v74_login_code_once.sql` (after v73). Logins joined before it also type the code once.

## Admin panel guard (`supabase_v62_admin_guard.sql` + `supabase_v35_admin_team.sql`)
- **Team sign-in switch:** Team & access → Members → *Team sign-in* (off after setup). Off = no team username can sign in and members already signed in stop at once; only the owner signs in.
- **Owner:** 5 wrong passwords from one place lock that place for 1 hour. A sign-in from a new place shows on the bell.
- **Admin key checked by the database:** the sign-in must carry the private admin key (from the `#k=` link; the panel sends it). Without it no password is even checked, so the sign-in cannot be guessed from outside the panel. Lost the key? SQL Editor: `delete from cbt_private.settings where key = 'admin_gate';` (turns the check off).
- **Automatic block:** 15 wrong passwords in 24 hours from one address block it for 7 days (never an address you signed in from correctly). Blocked yourself? SQL Editor: `delete from cbt_private.admin_ip_blocks;`
- **Security alerts:** groups *Risky sign-ins · Admin changes · Students*; tap an alert for the full IP address, device, the username tried and what to do; *Who is it?* opens ipinfo.io; the busiest addresses are listed and can be **Blocked** (no admin / team sign-in from them; your own address cannot be blocked). Full addresses are kept 30 days.
- **Alerts on Telegram, at once (`supabase_v63_telegram_alerts.sql`):** Security alerts → *Get alerts on Telegram*: make a bot with @BotFather, paste its token, press Start in the bot, tap Check. Serious alerts (many wrong passwords, blocked address, 2FA off, recovery code, owner sign-in from a new place, team / money changes, a sign-in try without the admin key) arrive the moment they happen; at most 30 an hour. Free (the database sends them). Off: same card, or `delete from cbt_private.settings where key in ('tg_token','tg_chat','tg_req');`
- **Setup:** run `supabase_v62_admin_guard.sql` (after v61), then `supabase_v35_admin_team.sql` again. Then `supabase_v63_telegram_alerts.sql`, then `supabase_v35_admin_team.sql` again.

## Refer & earn safety (`supabase_v53_refer_fixes.sql`)
- The reward goes only to the link the new student ordered from (the code is kept on that order); putting someone's number under your link earlier gives nothing.
- No reward when the new student paid less than **₹99** by UPI (Admin → Coupons & Refer → Refer & earn → *Reward only if the new student paid at least*).
- The wallet is seen and used only by its owner, signed in to the student app on the same phone; nobody can see or spend another number's wallet.
- Wallet money cannot pay two orders: an unconfirmed order gives it back after 48 h (it then asks for the full price), and an order is never approved when its wallet money is already used.
- A team member changing wallets, the reward or coupons shows on the owner's bell (Security alerts).
- **Setup:** run `supabase_v53_refer_fixes.sql` (after v52), then `supabase_v35_admin_team.sql` again.

## Store: Settings, Sign out, Delete account (`store.js`, `store.html`, `store.css`)
- The top bar has the **theme** button and a **Settings** (sliders) button that opens **Profile & settings**: details (Edit), the NEET / JEE course, the theme, and the **Account** card. The NEET / JEE switch is no longer in the top bar — the student picks the course once on the welcome screen and can change it in Settings.
- **Sign out** (asks first) removes the name, mobile, course and open order from this phone and returns to the welcome screen. **Delete account** (asks first) also removes the “Notify me” list and the referral link saved on the phone. Nothing is sent to the server: the store has no real login (only a typed mobile number), so a delete call on the server could be abused to erase someone else's data. Paid orders and payment records stay (Privacy page, section 4); the delete screen has a button that opens a prefilled message to support to remove server-side data.
- The student app's own sign-in (`cbt_auth`) is separate and is not touched.
- No SQL to run.

## Pre-booking (`supabase_v54_prebook.sql`, `store.js`, `cx/m-store.js`, `cx/m-orders.js`)
- **Admin → Store → Edit → Pre-booking:** for a series with Buy now off (Coming soon). On = the store shows **“Pre-book · ₹price”** instead of “Notify me”; the student pays the full price now with the same checkout as Buy now (UPI → payment details → verify on Telegram / WhatsApp).
- The orders come to **Orders** tagged **Pre-booking** (and “(Pre-booking)” in the student's verify message). Verify the payment as usual and *Approve & unlock* when the series launches. Turning Pre-booking off stops new pre-bookings at once (checked in the database too); when you turn Buy now on, the series is simply live.
- **Setup:** run `supabase_v54_prebook.sql` (after v53), then `supabase_v35_admin_team.sql` again.

## Reading question papers from PDF (`cx/m-import.js`, `parser.js`)
- **Two-column papers** are read column by column (left, then right), in bands between full-width lines such as titles, so questions no longer mix. Words on one line keep their spaces; a wide gap (side-by-side options, Match-the-following tables) keeps 3 spaces.
- **Headers / footers** repeated at the top or bottom of most pages, and bare page numbers, are left out. A line that starts like a question is always kept.
- **Pictures** in a PDF are cut out and go into their question or option (and into solutions read from a PDF), like pictures from Word.
- **Hindi PDFs:** the "ि" written before its letter is put back in order, and loose matras are removed. If the font hides joined letters, the app offers to read the PDF with OCR (Hindi + English).
- **Numbering:** `1.` `1)` `Q.1` `Q1` `Que 1:` `Question 1 -`; options `(A)` `A.` `A)` `(1)` `[A]`. A sentence the PDF broke over two lines is joined again; list lines (statements `A.` / `(i)`, table rows) keep their own lines.

## Wallet: money we keep for a student (`supabase_v58_wallet_history.sql`)
- **Overpaid?** Don't refund it. Admin → Orders → the order → **To wallet**: enter the extra amount. It goes into the student's **wallet** (the same wallet that holds Refer & earn rewards) and is used on their next test series purchase. The line the student sees is written in the box *Line the student sees*; the internal note stays private.
- **Anywhere else:** Admin → Coupons & Refer → Refer & earn → **Wallet** (or *Add wallet money to any number*) adds or removes money with a note.
- **Student:** the wallet history (in the store's Refer & earn page and in the app's Refer & earn page) lists every entry: referral rewards and money we added, with the line we wrote. Nobody can withdraw wallet money: it only pays for test series purchases.
- **Setup:** run `supabase_v58_wallet_history.sql` once (after v56 / v57_social), then `supabase_v35_admin_team.sql` again.

## Money for the month (Payments page, `supabase_v59_money_month.sql`)
- **Admin → Payments** now opens with a **Money this month** card (‹ › to go back up to 23 months): sales at full price, discount given, net sales, cash by UPI, wallet money used, **returned to wallets** (overpayments and gifts put in wallets, minus money taken back), referral rewards, promotion commission, sales that came from referrals, and **profit**. Below it: every wallet entry of the month (student, amount, the line the student sees).
- Definitions: *Earnings after returns* = net sales − returned to wallets. *Profit* = earnings after returns − referral rewards − promotion commission.
- **Setup:** run `supabase_v59_money_month.sql` once, then `supabase_v35_admin_team.sql` again.

## Many coupon codes, limits and the scratch card (`supabase_v60_coupons_many.sql`)
- **Many codes at once** (changed from one per series): Admin → Coupons & Refer → **New coupon** as often as you like. Each code works on any series you put it on, with its own discount. Making a new code never switches off another one.
- **Limit:** *Valid for how many orders?* — the code stops when that many orders (pending or paid) have it. Empty = no limit. Edit a code later to change its limit, end date or discounts; the card shows *used of … · left*. Remove one series from a code (✕ on the line) or delete the whole code (Remove).
- **Store:** the cards do not show coupon offers (v132): the student sees the code on the scratch card at checkout and types it in the coupon box. The codes are never shown on the store.
- **Scratch card:** when a student taps **Buy now** and a live code exists, a card opens: scratch it, the code appears, **Copy code**, then **Continue to pay** and paste it in the coupon box. A successful apply bursts confetti.
- **Private code:** switch off *Show on the scratch card and the store* (e.g. a code for one promoter). It works only when typed; the card shows **Private**.
- **Safety:** an unpaid order holds a use of a limited code only for 24 hours (or once payment details are sent), so a limit cannot be used up by orders that are never paid; two orders at the same moment cannot pass the limit.
- **Setup:** run `supabase_v60_coupons_many.sql` once (after v59), then `supabase_v35_admin_team.sql` again.

## Live tests: result time and auto-save (`supabase_v30_result_time.sql`)
- In the admin test form, a test can get **Live ends** (no new start after it) and **Result & answer key at**. The link "Fill: live till 9 PM, result 10 PM" fills both for the start day.
- Until the result time, a student who submits sees only "Test submitted ✓ — result, rank and answer key after …": no score, rank, answer key, mistakes, insights or bookmarked answers for that test. After it, everything shows by itself. Tests without a result time and practice tests show results at once, as before.
- Leaderboards and the overall rank count each student's **first** attempt of a test, only if it was on time (and, for a test with a result time, submitted before that time). Re-attempts are allowed for practice and show in the student's own results.
- While a test runs, the answers are also saved online every few seconds. If a student leaves (Back, closed app, lost network at the end) and does not come back, the server submits the saved answers at the end time, on time.
- The answer key is never sent to the phone during a test: `cbt_start` leaves answers out unless the test is **practice**. So for a live test keep practice off, and the key only reaches the student through the server after the result time. The key can be entered the day before without any risk.
- When a student switches app or tab during a test (or on the instructions page), a warning in English pops up on return (`app3.js`, `leaveWarn`). The count is kept with the test progress on the phone only; nothing is sent to the server.
- **One attempt while live** (`supabase_v33_live_one_attempt.sql`, `app17.js`): a student who has submitted a live test cannot start it again until the result time (or "Live ends" if no result time is set); the row shows "Submitted · Result & re-attempt after …". After that time it can be re-attempted any number of times (rank still counts only the first attempt). Practice tests are not affected.

## Notices by test series, "Haan, padh liya" and phone notifications (`supabase_v36_notice_audience.sql`)
- **Who gets it:** a notice or a phone notification goes to *Everyone* or only to the students of chosen test series (Admin → Broadcasts → "Who gets it"). A student is in a series' group when the series is free or the student has access to it, so a student who gets a series later joins its group by themselves (and sees its older notices); a student without that series never sees them. The database filters `cbt_notice`, so no copy of the app can show them.
- **"Haan, padh liya":** every notice on the student's Notifications page has the button (and "Sab padh liya" for all); the admin sees "N read" on each notice and who read it.
- **Delivery:** the admin panel sends phone notifications page by page (150 phones per call) so a long list is never cut off by the Edge Function time limit, and shows sent / failed with the reason ("Check setup" tells if the VAPID key in Supabase is not the one in `config.js`). Only approved students get them. The student app subscribes again when its key is old, re-registers a phone the server dropped (checked once a day), moves the phone to the new student on sign-in and removes it on sign-out; `sw.js` follows a push address that the browser changed (`cbt_push_rotate`). "Test is LIVE" alerts are claimed 100 at a time by 4 workers per minute, and an alert that failed only because the push service was busy is tried again the next minute.
- **Setup order:** run `supabase_v36_notice_audience.sql`, run `supabase_v35_admin_team.sql` again, then deploy `supabase/functions/send-push` again (Verify JWT off). The live function address is `…/functions/v1/Send-push` (capital S); the site and the minute job call that address. Set the secret `VAPID_SUBJECT` to a real `mailto:` address. Until the function is deployed, the panel refuses to send a test-series notification (it never falls back to everyone).

## Approval message and Telegram channel per test series (`supabase_v40_series_msg.sql`, `cx/amsg.js`)
- **Where:** Admin → Test studio → open a series → **Approval message & Telegram** (also in the series ⋮ menu; **Approval messages** on the library page lists every series). The message you write there is exactly what the student gets when you approve a payment for that series (Orders → Approve & unlock, or Students → give access → *Send message*).
- **Words that are filled in:** `{name}` `{series}` `{order}` `{mobile}` `{code}` `{website}` `{telegram}`. A line whose word is empty (no order code, no Telegram link) is left out. Write `*bold*` / `_italic_` as on WhatsApp.
- **Telegram link per series:** each series can have its own channel, so Biology students no longer get the Chemistry link. A series without one uses the default link (Default message → Telegram link, else `TG_CHANNEL` in `config.js`); the list shows which series still use the default.
- **Telegram copy:** Telegram cannot be pre-filled, so the message is copied. The copy now uses Telegram's own `**bold**` / `__italic__`, which Telegram turns into bold / italic, so no stray `*` stars show. WhatsApp still gets `*bold*`.
- **Notice / phone notification to one series:** the same series page has **Notice to this series** and **Phone notification** — the series is already chosen, and only its students see it (uses v36).
- **Setup:** run `supabase_v40_series_msg.sql` once, then `supabase_v35_admin_team.sql` again. Until then every series uses the built-in message and the `config.js` link.

## Edit a student's details, number changes, rejected requests, order amount (`supabase_v44_edit_details.sql`, `app20.js`)
- **Admin → Students → a student → Account → Details:** name, **mobile number** and **email**. A new number moves everywhere at once (sign-in, store orders, payments, phone notifications, 🔔 test alerts, reviews, Notify me). The access code stays the same and the student's phones stay signed in (the app finds its new number by itself). The header shows "Number changed · old: …" and Account → **Mobile number history** lists every old → new number, when and by whom.
- **Student app → Profile → Account details (saved online):** the student changes their own name and email, and their mobile number with **Change** (typed twice; at most 2 changes in 30 days; a number that already has an account is refused). The admin sees the change in the history.
- **Admin → Students on phones (28 Dec 2026, `cx/m-students.js`, no SQL):** the page's name in the top bar, three tabs (**Directory**, **To do** = payments to check + access requests + deletion requests, **Access** = Access check + enrolments), five small tiles, students grouped by joining day.
  A name opens a short sheet (Call, WhatsApp, Send login, Copy, series on/off; taking a series away asks first) with *Open full profile*. *Select* shows the ticks; Segments and sorting are in the filter button. Old links still work; computers keep the earlier page.
  The pages behind the tabs have the same look on phones: one series under Access (All · Paid order · Gift / other · No record; a gift written on an order shows as *Gift*), All enrolments, Deletion requests, Segments (its own page) and the student page. A student opened from Home, Orders or Access shows the same short sheet.
  **Switching is smooth:** the lists stay in memory, so a tab draws at once and new data comes in behind it (at most every 20 seconds, only what changed is redrawn). On phones the header and the tab strip stay in place (`soft` of a module, used by `route()` in `cx/shell.js`), and Back returns to the same place in the list.
- **The whole admin panel on phones (29 Dec 2026, `cx/shell.js`, `cx/cx.css`, no SQL):** every page has the same top: menu (or a back arrow on an inner page), the page's name in the middle, the bell; below it the tabs in one glass pill and the page's buttons as round buttons beside it (more than two: the main one and **⋯**). Search and the profile are in the menu.
  **Smooth switching everywhere:** a page that was open before is shown at once, as it was left, and the fresh one is drawn behind it and takes its place when it is complete (`KEEP`, `putAway()`, `takeOver()` in `cx/shell.js`). Nothing more is asked from the server than before. The copy is in memory only, for the signed-in person, the last 10 pages; a page with something typed in it is never kept. A part that loads only when it is looked at carries `data-later`, so the page does not wait for it. A module can read `ctx.again` (the page is on the screen already) to leave out its opening effects.
- **Change my number, safely (`supabase_v151_change_number_safely.sql`, `v3.js` `openMob`):** Profile or Settings → **Mobile number → Change**: new number twice + the access code (10 tries an hour, 2 changes in 30 days). Orders, wallet, referral, alerts, leads and the courier's number follow; reviews keep the old number (v112). The store never changes the account's number: signed in on the phone, its number field is locked; after a change it follows by itself, also on the student's other phone. The e-mail and name of **Edit profile** go to the account. Admin → Students: "old: …" under the number, the filter **Number changed**, and a search by the old number finds the student. No OTP is sent, so the database cannot prove that a new number belongs to the student: numbers with an account or an order are refused and the admin sees every change. Setup: run v151 once after v150_series_schedule (v35 not needed; again after re-running v44 or v126); check row 74. Tests: `break_it.sql` 151, `tests/e2e/change_number.js`.
- **Wrong store amount** (e.g. order made for ₹399 but ₹250 was paid): Students → student → Payments → ✏️ on the Store row, or Orders → the order → **Amount**. The new amount counts everywhere at once; the first amount is kept and shown as "was ₹399" with your note.
- **Delete any order:** Orders → every section (Payment done, Not paid yet, Approved, Rejected, All) → 🗑 on the order. It is removed for good; an approved order's payment stops counting (the series stays unlocked — remove it on the student's page if needed). Access requests there also have **Delete** and **Reject**. A full copy of every deleted order (and who deleted it) stays in `cbt_private.order_trash` (`supabase_v46_order_trash.sql`; how to see or restore one is at the top of that file).
- **Access requests:** **Delete** removes a request (they can ask again). **Reject** removes it and stops that number from asking again (the website says the request was not accepted). **Rejected numbers** at the bottom of the requests page → **Allow again**.
- **Setup:** run `supabase_v44_edit_details.sql`, then `supabase_v35_admin_team.sql` again. Re-run v44 after re-running v34 or v42. Until then the panel and app work as before (name only).

## Less egress, part 6: test pictures, covers, notices, schedules and demos from Cloudflare (`supabase_v143_pics_from_cloudflare.sql`, `media.js`, `cloudflare/media-worker.js`)
- Pictures were about 88% of the test data and were sent inside every `cbt_start` and `cbt_review`. Now `rpc()` in `app1.js` sends these calls through `cbtLite.heavy()`: `cbt_lite(function, arguments)` runs the same function with the same checks and gives `pic:<md5>` where a picture or PDF was. The phone loads each code once (phone, then the picture Worker `/p/<md5>`, then `cbt_pic`) and puts it back, so every screen gets the same answer as before.
- Covered: `cbt_start`, `cbt_review`, `cbt_mistakes`, `cbt_bookmarks`, `cbt_gen_result`, `cbt_cover`, `cbt_notice_img`, `cbt_store_schedule`, `cbt_store_demo`. To add one: a line in `cbt_lite` and its name in `HEAVY` (`media.js`); only functions that may safely be asked twice.
- Safety: the code is the md5 of the picture, so it cannot be guessed, and a student gets it only where the picture itself was sent before. Answer pictures still come only after the question is locked or the result is out.
- The tests stay in Supabase. The copies are in the schema `cbt_pics` (not in the daily backup; made again by themselves). Without v143, or if a picture cannot be loaded, the app uses the old full answer.
- Setup: run `supabase_v143_pics_from_cloudflare.sql` once after v142 (v35 not needed); `supabase_check_installed.sql` shows row 66. Tests: `tests/e2e/pics_cdn.js`, `tests/worker/media_worker.test.mjs`, checks 143a-143f in `tests/db/break_it.sql`.

## Admin → Orders: which orders are loaded (`supabase_v145_orders_not_hidden.sql`)
- The panel loads the latest 300 orders + every payment waiting for a check (any age) + what was approved in the last 8 days. Before v145 a payment made on an older order did not show. The search (Orders, Students, top search) asks the server for older orders by code, mobile, UTR or name.
- Setup: run it once after v144 (v35 not needed; run it again after re-running v138); `supabase_check_installed.sql` shows row 68. Tests: `break_it.sql` 145, `tests/e2e/wallet_close.js` 13–15.

## Admin: full-screen pages of the Orders and Payments tiles (`cx/chart.js`, `supabase_v146_orders_by_date.sql`)
- A tap on a tile (or a number in the Orders summary) opens a full-screen page: 1D … All or own dates, line / bars / running total / busiest hours / split / table + CSV, and every entry of that time with the exact second; an entry opens its order. A page is one line: `AX.sheets[key] = () => ({title, foot, go, body: UI.chart.pro({...})})` and `data-sheet="key"` on the tile.
- `AX.sto.all()` loads every order (2000 at a time, kept 10 minutes in memory, read again after a change), so the cards count all orders. About 1.5 MB for 3000 orders before compression. Before v146 is run the pages show only the loaded orders, as before.
- Less egress (`supabase_v149_orders_sync.sql`, once after v148; check row 72): the orders stay on the phone in Cache Storage `cx-orders-v1`, locked with AES-GCM. The key comes from the server after sign-in and is never kept, so without signing in the copy cannot be read; "Sign out" in the menu deletes it. The panel sends the fingerprints of its 256 groups of orders and gets only the groups that changed. Test: `break_it.sql` 149, `money_full.js` 19.
- Setup: run v146 once after v145 (v35 not needed; again after re-running v138); check row 69. Tests: `break_it.sql` 146, `tests/e2e/money_full.js`.

## Admin → Test series: one place for a series (`cx/m-series.js`, 28 Dec)

- Content → Test series (`#/series`) makes a series and changes everything about it: name, description, photo, type and price, store card (exam, section, badge, colour, Buy now, pre-booking), dates, points, schedule (PDF or Google Drive link), medium, delete. One Save writes the app and the store card.
- Two switches at the top: Live in the app, Live on the store. A new series starts hidden in both.
- The same strip of tabs on every page of a series: Details · Schedule & files · Tests · Page design · Students · Messages.
- Old places lead here: Test studio → Settings / Edit, Store → Edit (a card that sells a series), Series page. The store drawer is only for books and cards without a series. "Add from your series" is gone.
- `supabase_v150_series_schedule.sql` (once, after v149; check row 73): the store shows the schedule of the series, a Drive link opens in Google Drive. A schedule uploaded earlier for the store only stays until it is replaced. Before v150 is run a PDF is saved in both places, a Drive link shows only in the app (the page says so).
- Test: `tests/e2e/series_hub.js`.

## Store: the notices at the top (`store.js` `banList`, `openCheck`, 27 Dec)

- Every notice ("Did you pay …?", "Payment is being checked", "Subscription approved", "Payment not approved") has an X. Approved and not approved show during one visit only; My orders keeps the waiting and refused ones.
- "Did you pay …?" is not shown when the same series was bought, or is being checked, with another order. When the student app is signed in on this phone with the same number, the store asks `cbt_my_orders`; without the sign-in nothing about other orders is told (a stranger could type any number). One small call, only while such an order is open.
- Test: `tests/e2e/store_banner.js`. No SQL.

## Admin → Wallets (`cx/m-wallets.js`, `supabase_v147_wallets.sql`)
- One list of every wallet: money left, used, in an open order, and **Bought without it** (an order made after the money came that did not use it). Add / remove money, history, and **Make login** for a number without an account (such a number cannot see its wallet).
- **Approve** asks when the student has wallet money that the order does not use: how much came in the bank? "₹100 came" takes the rest from the wallet (`cbt_admin_refer` 'take': order total = UPI part + wallet part), "the full amount came" leaves it.
- **Store:** a signed-in student with wallet money chooses before the QR shows: use it, or pay in full. Not signed in: a line says to sign in to the app first; the balance is never shown by mobile number alone.
- Setup: run v147 once after v146 (v35 not needed; again after re-running v52); check row 70. Tests: `break_it.sql` 147, `tests/e2e/wallets.js`.
- Totals (`supabase_v148_wallet_in_totals.sql`, once after v147; check row 71): an order of ₹100 by UPI + ₹699 from the wallet counts as ₹799 in Orders and Payments. Refer & earn rewards are not counted. Orders → Collected also counts the payments added by hand. Test: `break_it.sql` 148.
- On a phone a side window (`UI.drawer`: order, student, store item…) fills the whole screen (27 Dec); test: `money_full.js` 10a.

## `?v=` numbers
A phone keeps `file.js?v=N` until N changes (`sw.js`), so a number must never be used again for other content, also not after a rollback. Check before a pull request: `python3 tests/asset_versions.py`.

## Leaving the test screen: 3 warnings (`app3.js` `leaveOut`, `app19.js` Hindi)
- A normal test: warnings 1, 2 and "last warning"; the 4th time it is submitted with the answers so far and the student is told why. Practice mode: warnings only. A live-window test is submitted the first time (`xguard.js`, unchanged). Tests: `tests/e2e/xguard.js` part 7.

## Wallet orders: undo, reject, delete and approve (`supabase_v144_wallet_guard.sql`, `cx/m-orders.js`)
- **Undo / Reject / Delete:** if the order opened a series the student still has (and no other approved order pays for it), the panel asks whether to close the series too (bought series + free gifts). Rejecting or deleting a wallet order puts the wallet money back.
- **Approve:** an order that uses the wallet is marked paid first (the server checks the wallet there) and only then unlocked, so an order whose wallet money is already gone unlocks nothing.
- Setup: run `supabase_v144_wallet_guard.sql` once after v143 (v35 not needed; run it again after re-running v53); `supabase_check_installed.sql` shows row 67. Tests: `break_it.sql` 144, `tests/e2e/wallet_close.js` (by hand).

## Hosting on Cloudflare (`wrangler.jsonc`, `scripts/build_site.js`)

Cloudflare Workers "static assets" (Free plan, plain files, no Worker code): on every change to `main` Cloudflare runs
`node scripts/build_site.js` and serves the folder `dist/`.
- Only public website files are copied. SQL, notes, tests, tools and reports are never in `dist/`.
- **Less egress, part 5:** the store, banner and poster pictures are downloaded from Supabase once per build and served as
  `/media/…` files. `media.js` gets the list (`STATIC`); a new visitor downloads 0 store pictures from Supabase (before:
  about 0.7 MB each). A picture changed in the admin panel comes from Supabase until the next deploy (Cloudflare → the
  Worker → Deployments → retry the last build puts it in the files). Prices and lists are always live.
- Student review photos and test pictures (paid) are not copied.
- **Smaller files:** the build shrinks the scripts and styles with esbuild (one fixed version, by `npx`; global names stay). The repository keeps
  the readable files. If esbuild fails, the readable files are published. Phones keep `.js` / `.css` for a day, so **always raise `?v=`** in the page when
  a file changes (as before).
- Security headers are in `_headers`, written by the build (`SECURITY_MAP.md` §11).
- If Supabase does not answer, the build stops and the old site stays; `ALLOW_NO_MEDIA=1` publishes without pictures.
- GitHub Pages still works as before (there `STATIC` is empty; pictures come from the picture Worker below).
- **Picture Worker** (`cloudflare/`, `MEDIA_URL` in `config.js`): a second Worker, `aspiron-media`, keeps the store, banner, poster and
  shown review pictures in Workers KV. `media.js` asks: phone → website file (`STATIC`) → this Worker → Supabase. It also covers pictures
  changed after the last build. If it is off or over its free daily limit, Supabase is asked as before.
- Test: `tests/e2e/cloudflare_build.js`.

**Domain (since 26 Dec 2026):** registered at Namecheap, DNS at Cloudflare (Free plan).
- `aspironeducation.com`: Workers Route `aspironeducation.com/*` → Worker `aspiron`; its 4 A records must stay **Proxied** (orange).
- `www` and `store`: Proxied, with Redirect Rules to `https://aspironeducation.com/…` and `https://aspironeducation.com/store`.
- Email: MX, SPF, DKIM, DMARC (Zoho), `resend._domainkey`, and the CNAMEs `send` / `rsend` (Resend) must stay **DNS only** (grey).
- SSL/TLS: Always Use HTTPS on, minimum TLS 1.2. Way back while GitHub Pages is on: set the 4 A records to DNS only.

**Private repository on GitHub Free:** GitHub Pages stops; Actions have 2,000 free minutes a month and 500 MB for artifacts.
One tested pull request costs about 15 minutes, its merge 1, the nightly backup about 4. If the minutes run out, **the backup stops too**
until the next month. So: collect small changes in one pull request, keep it a draft until it is ready, notes-only changes skip the tests.

## Security documents
`SECURITY_REPORT.md` (summary, status, top risks, manual checklist) · `SECURITY_REVIEW.md` (attacker review, open findings)
· `SECURITY_MAP.md` (map + every check) · `SECURITY_RUNBOOK.md` (what to do in an incident) · `RESTORE.md` (backups) · `tests/` (break-it tests).

## Security checks (repository)
- `scripts/check-exposed.sh --local` scans the repository; `scripts/check-exposed.sh` asks the live site for files that must not be served. `.github/workflows/security.yml` runs gitleaks (whole history) on every push and the live check every Monday.
- Pre-commit hook against committing secrets: `git config core.hooksPath .githooks` (uses gitleaks if installed). `.env.example` lists the secret names; the values live only in Supabase / GitHub settings.
- `send-push` answers browsers only from the site's own addresses: `https://aspironeducation.com` and `https://www.aspironeducation.com` (the old github.io address is no longer used) (Edge Function secret `ALLOWED_ORIGINS`, comma separated). Full map: `SECURITY_MAP.md`.

## Rank in one fixed order (`supabase_v50_rank_order.sql`)
- No two students share a rank: 1. more marks, 2. fewer wrong answers, 3. more marks in Biology, 4. Chemistry, 5. Physics, 6. less time, 7. submitted earlier. Used by the student leaderboard / "Your rank" and Admin → Results → a test → Top students (`cbt_admin_ranks`).
- **Setup:** run `supabase_v49_answer_sheet.sql`, `supabase_v50_rank_order.sql`, then `supabase_v35_admin_team.sql` (the old `supabase_v49_v50_all_in_one.sql` stops on databases with v62 or later).

## Answer sheet of an attempt (`supabase_v49_answer_sheet.sql`)
- Admin → Results → the list icon on a result opens its **answer sheet**: every question with the student's option, the correct option today, right / wrong / skipped, seconds spent, and the medium (हिंदी attempts show the Hindi text next to the English).
- It counts the score again with today's answer key. If that differs from the saved score, the key or marks were changed after the attempt; **Re-grade** (Results · manage) saves the new score. It also lists saves of the test after the attempt and the student's other attempts of that test.
- **Setup:** run `supabase_v49_answer_sheet.sql` (after v48), then `supabase_v35_admin_team.sql` again.

## Low-risk review fixes (`supabase_v48_review_low.sql`)
- Buyers' IP addresses: keyed hash, cleared after 30 days (nightly job). A test marked practice that still has a Live ends / result time ahead gives no instant answers until then (the admin is warned).
- Team members giving access or changing orders / payments show on the owner's bell. Promotions → orders mark an order from the promoter's own number.
- Student access codes are changed over to bcrypt at the next sign-in with the code (signed-in phones stay signed in). "Too many requests" answers HTTP 429.
- Admin console: no inline script allowed (CSP). `send-push` can use a new secret key (`SB_SECRET_KEY`, SECURITY_RUNBOOK.md §7); the backup can use a read-only login (BACKUP.md).
- **Setup:** run `supabase_v48_review_low.sql` (after v47), then `supabase_v35_admin_team.sql` again; redeploy `send-push`.

## Results, data deletion and security alerts (`supabase_v47_alerts_results.sql`)
- **Result time:** score, rank and answer key stay hidden until the result time; a live test with only **Live ends** keeps them hidden until Live ends.
- **Delete student** (Admin → Students) now removes everything about the student (results, saved questions, reports, phones, notifications, reviews, number history). Store orders and payments stay. Students cannot download or delete their data themselves; they ask on chat (privacy notice, section 6).
- **Security alerts:** Admin → Team & access → **Security alerts** (owner only, also on the bell): wrong passwords, wrong 2FA codes, locked sign-ins, student lock-outs, too many requests, refused actions, team / password / 2FA changes, recovery codes, members giving access or changing orders. Serious ones fail the GitHub check **Security alerts** every hour, so GitHub e-mails you (uses the `SUPABASE_DB_URL` secret of the backup).
- **Setup:** run `supabase_v47_alerts_results.sql` (after v46), then `supabase_v35_admin_team.sql` again.

## Checklist C + D fixes (`supabase_v45_checklist_cd.sql`)
- The access-request form gives the same answer for every number; a student changing their own number cannot take a number with someone else's store order, "Notify me", rejected request or recent previous owner; push subscriptions only for the real push services.
- In `supabase_v35_admin_team.sql`: Team & access → **Require two-step sign-in for the team**; a password reset in the SQL Editor signs the owner out everywhere.
- Also in v35 (runs last): the `authenticated` role (Supabase Auth, not used here) can run no `cbt_*` function, and trigger functions cannot be called directly; the website's `anon` access is kept function by function.
- App: banner links only http/https or `#/`; a file opens in "View" only if its first bytes are a real PDF/photo. Admin: new passwords are checked against leaked-password lists.
- **Setup:** run `supabase_v45_checklist_cd.sql` (after v44), then `supabase_v35_admin_team.sql` again, then redeploy `send-push`.

## Live test end time, rank cut-off and limits (`supabase_v43_test_rules.sql`)
- A live test attempt ends at **Live ends** at the latest: started at 8:58 with Live ends 9:00 → auto-submitted at 9:00. No new attempt until the result time; after it, re-attempts are open, but the test rank and the overall rank count only first attempts submitted by Live ends (+2 minutes).
- Per student per hour: 30 new attempts, 120 opened reviews, 60 PYQ chapters (stops bulk copying of the question bank); a sign-in token works only with its own phone.
- Admin → Tests → Cover & files → **Opens at** on a file: students can open it only from that time (e.g. solutions after the test).
- **Setup:** run `supabase_v43_test_rules.sql`, then `supabase_v35_admin_team.sql` again. Re-run v43 after re-running v11, v30, v33, v39, v41 or v42. See `SECURITY_MAP.md` for the full security map.

## Security fixes from the audit (`supabase_v42_audit_fixes.sql`)
- Files (PDFs) of a paid series open only for students who have that series.
- Store: an order code is never handed out again (a new order every time); 20 wrong order codes an hour from one connection are refused.
- Student sign-in: after the code is typed once, the phone keeps a sign-in token (`st1.…`), not the code. It ends on sign-out, after 180 days without use, or when the admin gives a new code. Phones that still keep a code switch to a token by themselves on the next open.
- Promotion clicks: one per connection per link per hour. Waiting list: only the last 7 days count towards its limit.
- Admin (in `supabase_v35_admin_team.sql`): a connection that signed in correctly in the last 60 days is not stopped by the shared lock. `send-push` accepts only an admin sign-in session (redeploy it).
- All pages refuse to show inside another site's frame; pdf.js runs with `isEvalSupported: false`.
- **Setup:** run `supabase_v42_audit_fixes.sql`, then `supabase_v35_admin_team.sql` again, then redeploy `supabase/functions/send-push` (Verify JWT off).
- Also in `supabase_v35_admin_team.sql` (v35.3): admin and team passwords are kept with bcrypt (an old password changes to bcrypt at its next correct sign-in); every admin request starts with clean permission notes; no `cbt_private` function can be run from outside and every SECURITY DEFINER function has `pg_temp` last in its search path. `send-push` no longer returns internal error text.

## English + हिंदी medium in the same series (`supabase_v41_medium.sql`, `app19.js`, `cx/lang.js`)
One test series, one store item, one price — each student gets the tests in their own medium.
- **Series:** Admin → Test studio → a series → **Medium → English + हिंदी**. The store then shows "English + हिंदी medium" on the card and Explore page, and asks *English medium / हिंदी माध्यम* at **Buy now**. The order keeps the medium (shown on the order in Admin → Orders and in the student's Telegram / WhatsApp message), and when you unlock the series for that student (Approve & unlock, or Students → access) their medium for that series is set by itself.
- **Making a test (6 simple steps, nothing mixed):** **1 Details** (name, series, marks) → **2 Questions** — only questions and options: English paper on the left, हिंदी paper on the right, both with the same tool (Paste text / PDF / Word / Photo with Hindi OCR / old file) and a review before adding; each Hindi question is shown next to the English one of the same number, and a different count is flagged. Hindi numbers (१ २ ३), "प्रश्न 1", (अ)…(द) and (क)…(घ) options are read. *Copy English paper* copies it to translate → **3 Answer key** — English key on the left, हिंदी key on the right (optional): a question has one answer for both languages, the Hindi key is checked against the English one and every difference is listed (tap the right letter to settle it) → **4 Solutions** (optional) — English and हिंदी solutions with the same tool → **5 Check & edit** — every question with an English | हिंदी switch; a question's हिंदी tab has its Hindi question, options and solution (images, section and answer are shared) → **6 Time & publish** — live / result times, checklist, Publish (the Hindi is saved with the test).
- **When Hindi is given:** only when **every** question and option has Hindi text, saved after the last change of the English questions. The builder, the series page and the test list show *हिंदी ✓*, *हिंदी 30/50* or *हिंदी out of date*. An incomplete or outdated Hindi is never mixed in: Hindi-medium students get that whole test in English, and their instructions page says so before the start. A Hindi solution left empty shows the English solution.
- **No switching mid-test:** the language is fixed by the server when the attempt starts (`sessions.lang`) and only that language is sent. Resume, refresh, another phone or a medium change while the test runs all keep it. The result, answer key and solutions of that attempt come in the same language (`results.lang`); mistakes and saved questions follow the student's current medium.
- **Student app:** the series page shows *Your medium* with **Change** (or asks to choose); the new instructions page shows questions, minutes, max marks, the marking scheme, the medium the questions will come in, the timer / palette / buttons rules and the live-test times — all in Hindi for a Hindi-medium student. The test bar shows a हिंदी badge, the leave-screen warning is in Hindi too, and the result shows the medium. The admin can see / change a student's medium in Students → the student → Access → *Medium*.
- **Setup:** run `supabase_v41_medium.sql` once, then `supabase_v35_admin_team.sql` again. Until then the app, store and panel work as before in English only. v41 replaces `cbt_start`, `cbt_submit`, `cbt_review`, `cbt_mistakes` and `cbt_bookmarks`: run it again after re-running `v30_result_time` or `v33_live_one_attempt`.

## Many students at once (`supabase_v39_scale.sql`, `app1.js`, `app3.js`)
Made for 500–1000 students taking a test at the same time.
- **Database:** indexes for start, auto-save, submit, home page and leaderboard (added only where none exists). The sign-in check that runs on every request no longer rewrites the student's row each time (only on a wrong code, a new phone, or every 5 minutes for "last seen"). The overall rank (home page leaderboard, Insights) is worked out at most once every 30 seconds and kept in a table, instead of ranking every result on every visit, so a new result shows there within 30 seconds; the test leaderboard is still instant.
- **App:** auto-save during a test goes to the server at most every 10–15 s (answers are still kept on the phone at once, and sent when the app is closed or hidden). When time runs out, phones submit within a random 0–5 s instead of all in the same second (still on time: the server allows 2 minutes). A failed submit is tried again after 5, 10, 20 … 60 s with a little randomness. Requests that are safe to repeat (loading tests, starting a test, auto-save, results, leaderboards …) are tried up to 2 more times when the server says it is busy.
- **Setup:** run `supabase_v39_scale.sql` once; re-run it after re-running v34, v30 or v25.

## Admin console (`cx/`) and team access (`supabase_v35_admin_team.sql`)
- The admin console is built from `cx/core.js`, `cx/ui.js`, `cx/shell.js`, one `cx/m-*.js` file per section and `cx/cx.css`; see `cx/README.md` for how modules are written.
- **Owner** signs in with the admin password. **Team members** get their own username + password from *Team & access*, with No access / View / Full per section (Students, Payments, Tests & content, Results, Integrity, Store & orders, Promotions, Messaging, Reviews). The database checks these permissions on every request (every `cbt_admin…` function is wrapped by v35).
- Every sign-in is a session: *Team & access → Where signed in* shows device, approximate IP and last activity, and can sign out any session or everyone. Sessions end after 30 days without use (180 days at most). With **Keep me signed in** ticked there is no 15-minute auto sign-out on that device (Settings can turn it on again). *Activity log* lists every change and every refused request.
- Before v35 is run, the owner can still sign in with the password (no team, sessions or log).
- **Two-step sign-in (2FA)**, in v35: Settings → *Two-step sign-in* → Turn on (password, scan the QR code with Google / Microsoft Authenticator, type the code, save the 10 recovery codes). From then on that account needs the password **and** the 6-digit code; for the owner the password alone opens nothing anywhere (backup panel included, which also asks for the code). The owner sees who has it on in *Team & access* and can reset a member's (lost phone). Owner lost the phone and the recovery codes: Supabase → SQL Editor → `delete from cbt_private.admin_totp where acct = 'owner';`
- **Passwords and limits:** new admin and team passwords need 10+ characters with letters and numbers (not "aspiron", "admin", "password"…). Wrong passwords lock that connection for 15 minutes after 10 tries; 100 wrong owner passwords (or 100 wrong team passwords) in an hour from everywhere lock that sign-in for 15 minutes; 5 wrong codes lock the account's codes for 15 minutes.

 (run once each, in this order, in SQL Editor — on top of the original base setup)
`supabase_v9_banners` → `v10_push` → `v11_pyq` → `v12_test_alerts` → `v13_store` → `v17_store_fix` →
`v18_store_schedule` → `v19_store_security` → `v20_store_payer` → `v21_devices` → `v22_alerts_via_send_push` →
`v23_reviews` → `v24_cheating` → `v25_cheat_leaderboard` → `v26_lift_fix` → `v27_lift_fix2` → `v28_store_followup` → `v29_payments` → `v30_promotions` → `v30_store_explore` → `v31_store_soon` → `v30_result_time` → `v32_store_layout` → `v33_live_one_attempt` → `v34_attack_fixes` → `v35_admin_team` → `v36_notice_audience` (then run `v35_admin_team` once more) → `v38_store_cleanup` (only removes the unused store function of the dropped v37 “Let's study”; safe if v37 was never run) → `v39_scale` → `v40_series_msg` (then run `v35_admin_team` once more) → `v41_medium` (then run `v35_admin_team` once more) → `v42_audit_fixes` → `v43_test_rules` → `v44_edit_details` → `v45_checklist_cd` → `v46_order_trash` → `v47_alerts_results` → `v48_review_low` → `v49_answer_sheet` → `v50_rank_order` (then `v35_admin_team` once more; do **not** use the old `v49_v50_all_in_one` file for this, see "Security review fixes"). Every file is safe to run again; run `v42_audit_fixes` again after re-running v19, v20, v21, v31, v34 or v39; if you re-run an older file (for example `v25_cheat_leaderboard`), run `v30_result_time`, `v33_live_one_attempt`, `v34_attack_fixes`, `v39_scale`, `v41_medium`, `v43_test_rules`, `v47_alerts_results` and `v48_review_low` again afterwards (and v48 after any re-run of v47), because it replaces some of the same functions. Run `v35_admin_team` again after any file that (re)creates a `cbt_admin…` function (for example after re-running v30_result_time): until then team members cannot use that part (the owner's password always works). Then `v52_coupons_refer` (then `v35_admin_team` once more). Then `v53_refer_fixes` (then `v35_admin_team` once more) → `v54_store_map` (Test series page: the store item of each series; read only) → `v55_qbank` (Question bank + Test generator; then `v35_admin_team` once more). → `v56_student_keep` (profile details and exam countdown kept on the account) → `v57_social` (Social media links; then `v35_admin_team` once more). `supabase_check_alerts.sql` only reads (for checking alerts). `supabase_security_check.sql` only reads too: it lists the permissions, RLS and public functions, so run it after any database change.

**Database backup:** every night GitHub Actions saves a locked (AES-256) copy of the whole database for 90 days (`.github/workflows/db-backup.yml`); setup from a phone and restore steps: `BACKUP.md`.

Never put the admin password or a secret / service_role key in `config.js` or anywhere in this repository.

## New look (Aspiron Lux) and Classic — `design-v2.css`, `app21.js`
> **Switched off.** The student app uses the original (Classic) design for everyone again; `design-v2.css` is not loaded
> and the Design switch is hidden. To bring the new look back: load `design-v2.css` in `index.html` again and set `ds` from `cbt_ds`
> in the theme script (see PR #121). The PDF notes button (`app21.js`, `supabase_v51_test_pdf.sql`) stays on in the original design.

- The student app opens in the **new look** by default. Theme settings (palette button) → **Design** → *New look* / *Classic*.
  Classic is the old design exactly (its CSS is untouched; `design-v2.css` only applies to `html[data-ds="v2"]`).
  The choice is saved on the phone (`cbt_ds`); each design keeps its own colour (`cbt_accent_v2` / `cbt_accent`). No data changes.
- Colours: Black (Dark / True Black) and Light, each with Champagne gold (default), Yellow, Emerald, Blue ice, Graphite, Rose.
- Menu (new look): Home · Tests · Library · Store · Me. Phones: bar at the bottom; computers/tablets: menu on the left.
  **Library** (`#/lib`): Mistakes, Saved, PYQ, Notes & PDFs (`#/notes`), tools (Marks calculator, Focus timer).
  **Me** (`#/me`): Results & ranks, Study tracker, Notices, Profile, Appearance, Help, Sign out.
- Look: flat surfaces, thin lines, one solid accent colour (no gradients or glow), serif page titles, underlined tabs.
- **PDF notes per test** (`supabase_v51_test_pdf.sql`, run once in Supabase): Admin → Test studio → a test's ⋯ menu → *PDF notes link*
  (owner only). Paste a Google Drive / Docs link shared as "Anyone with the link → Viewer". Students see a **PDF** button next to the
  test and the file in Library → Notes & PDFs. Only `https://drive.google.com/…` and `https://docs.google.com/…` links are accepted
  (checked on the server and in the app), and a student only gets links of tests they can open.

## Free enrolment and giving a series to many students (`supabase_v132_free_enrol.sql`, `cx/m-tests.js`, `cx/m-store.js`, `store.js`, `v3.js`)
- **Setup:** run `supabase_v132_free_enrol.sql` once in Supabase → SQL Editor, then `supabase_v35_admin_team.sql` again. `supabase_check_installed.sql` shows row 59.
- **Two types of series (Admin → Test studio → Edit):** *Free for every student* (`is_free`: opens for ALL students, any exam) and *Students need access* (paid, or free enrolment from the store). Switching a series from the first to the second asks: remove it from everyone, or keep it for the students who already attempted a test of it.
- **Price 0:** a store item may cost ₹0 (the item table check now allows 0 to 200000). The student app and `store.html` show **Free / Enrol free**. `cbt_store_enrol_free` (signed-in student only) checks the item is active, on sale, free, a test series whose series is not free for everybody, and that the student's exam (from their profile) matches the item's course / exam tags; then it adds the access and one paid ₹0 "Free enrolment" order (Admin → Orders shows a *Free* pill; totals stay in rupees).
- **Series → Students tab:** every student with exam, class, access and "attempted"; filters, search, Select all shown, **Give access / Remove access** (up to 2000 per call, `cbt_admin_access_bulk`, Students permission).
- Browser test: `tests/e2e/free_enrol.js` (by hand). DB checks 132a-132v in `tests/db/break_it.sql`.

## Less egress, part 2: review photos and Home lists (`supabase_v133_review_photos.sql`, `media.js`, `v3.js`)
- `cbt_store_reviews()` sent every review's profile photo (up to 30 KB of base64 each, 30 reviews per series) on each visit of the store, the landing page and the student app Home. `cbt_store_reviews_lite()` sends the same list with a version code `photo_v` and the review `id` instead of the picture; `cbt_media('review', id)` gives one photo (only of a review that is shown). `cbtLite.reviews(rpc)` in `media.js` loads the light list and fills the photos from the picture cache (Cache Storage, once per version); if v133 is not installed it uses the old function. The old `cbt_store_reviews()` is unchanged.
- The student app Home keeps its five lists (explore, reviews, schedules, languages, store map) in `localStorage` key `v3_extras` for 10 minutes (the map per mobile, no picture text). `cx/core.js` clears it with the other store copies after an admin store, banner, coupon, promo or refer change.
- Setup: run `supabase_v133_review_photos.sql` once after v132 and v116; `supabase_check_installed.sql` shows row 60. Tests: `tests/db/break_it.sql` checks 133a-133c, `tests/e2e/media_cache.js`.
- Not changed in this round (owner decision): question pictures inside tests (`cbt_start`) and moving pictures to files / Storage.

## Less egress, part 3: the admin panel (`supabase_v138_admin_light_store.sql`, `cx/core.js`, `cx/m-store.js`, `cx/shell.js`, `cx/m-reviews.js`)
- `cbt_admin_store('get')` sent every store item WITH its photo (base64, up to about 260 KB each) plus the last 300 orders. The panel asks for it when Home, Orders, Students or Store open, after every change, and for the bell (Payments to verify) every 2 minutes while the panel is open: several MB each time, all day.
- Now `get` sends `image = '__keep'` and a version code `img_v` instead of the photo (a photo that is a https:// link stays). `AX.storeImg(id, v)` (`cx/core.js`) fetches ONE photo with the new action `image` and keeps it in the phone (Cache Storage `cx-media-v1`) per version; any `<img data-sti data-stv>` on the page is filled by itself. `save_item` with `image = '__keep'` keeps the saved photo, so hiding, editing or "Update from series" never removes it. `''` still removes a photo.
- The bell (attention centre) refreshes every 10 minutes (was 2) and on return to the panel only after 5 minutes (was 1). The shared store list is kept 2 minutes (was 30 s; any change made in the panel still drops it at once) and the review list (profile photos) 5 minutes (was 30 s).
- Before v138 is run the new panel still works with the old answer (full photos). The student app and `store.html` are not changed.
- Setup: run `supabase_v138_admin_light_store.sql` once after v137, then `supabase_v35_admin_team.sql` again; `supabase_check_installed.sql` shows row 62. Tests: `tests/e2e/admin_light_store.js` (by hand), `tests/db/break_it.sql` all pass.

## Free gift with a series (`supabase_v139_free_gift.sql`, `store.js`, `cx/m-offers.js`, `cx/m-orders.js`)
- For a while a series brings ONE more series free (for example a Christmas gift for 2 days). Admin → *Coupons & refer* → **Free gift** → *New gift offer*: tick the series the student buys, tick the gifts they may choose from, give the gift a name and an end time (*2 days*). It starts and stops by itself; *Edit*, *Turn off* and *Remove* are on the card, with how many students chose each gift.
- Store: the series shows *+ 1 series free*. **Buy now** opens the gift window (after the medium, before the QR): the series on top, the gifts below with *Details* and *Add* (one at a time), then *Click here to pay* → the scratch card / coupon and the payment as before. *Continue without a gift* is always there. A gift the student already bought is not offered.
- The window does not come back: the answer is kept with the order (24 hours, `store_ord`). On the pay page a line shows the gift with *Change*, or *Add your free gift*, until the payment details are sent. The receipt, the chat message and the Waiting / Approved cards name the gift.
- Server: the choice is saved by `cbt_store_gift(code, mobile, gift)`, which checks the offer, its time and the list again. The price never changes. A gift chosen in time stays with its order when the offer ends only if the payment details were sent before that (v152).
- Admin → Orders: the order shows *Free gift: …*; **Approve & unlock** opens both series (if the gift could not be opened, the order stays *Payment done* and Approve can be tapped again). Undo does not take the series away, as before.
- Egress: no extra call. `cbt_store_gifts()` (about 200 bytes) took the place of `cbt_store_coupons_public()`, which nobody read, and is kept 10 minutes with the store lists (`store_cache3`). So a new or changed offer can take up to 10 minutes to show on a phone that has just opened the store.
- **Several gifts with one order** (`supabase_v142_all_gifts.sql` after v141, then v35 again; check row 65): *How many can the student take?* on the offer: all of them (`store_gifts.pick` = 0, also for the offers that exist), or 1 to 4. The store card says *+ 3 series free*, the series page names them, and the gift window has *Select* on each and *Select all 3*, then *Continue to payment*. The order keeps them in `gift_items` (`gift_item` = the first, `gift_title` = all names); Approve opens every one. *Gift not received* also lists who got fewer than the offer gives, with a tick for each. Without v142 the store allows one gift, as before.
- **Gift not received** (`supabase_v141_gift_missed.sql`, then v35 again; check row 64): Admin → Free gift lists the approved orders placed between the start and end of an offer whose student has no gift (none chosen, or the chosen one is not open). Choose the gift, *Give gift*: `cbt_admin_gift_missed` writes it on the order and the normal `grant` opens the series (needs Store and Students full access). In the student app *My Test Series* a gift is listed under **Free** (`gift` on the series in `cbt_catalog`, `underFree` in `v3.js`), the bought one under **Paid**; a series that was also bought stays under Paid. One order, one gift. The list follows the offer's start and end, so moving them changes who is listed.
- **Has all series** (28 Dec, `#/offers/gift/set`): lists the students who have every chosen series (Physics, Chemistry and Biology Pro at first) and gives them a gift by hand (NEET Rankers). *Bought all 3* · *Other way* (one came as a gift or was opened by hand) · *Has gift*. Give gift is the normal `grant`; no SQL to run. The chosen series are kept on the device. Test: `tests/e2e/gift_set.js`.
- **When the time is over** (29 Dec, `supabase_v152_gift_time_over.sql`, once after v142; v35 not needed; check row 75): turning an offer off ends it at that moment (`store_gifts.off_at`). *Gift not received* leaves out orders placed after that, and orders without a chosen gift that were paid after it. A gift chosen in time also needs the payment in time: details sent (or approved without them) after the offer stopped take the gift off the order, the pay page tells the student, and Approve does not open it. Details sent in time and approved later keep it. *Has all series* has a **Last date** (27 Dec 2026 at first; *Change* sets another or none, kept on the device): students who completed the series later, or had one opened by hand (no date), are only counted, not offered the gift. Checks 152a-152k, `tests/e2e/gift_set.js` 14-17.
- Setup: run `supabase_v139_free_gift.sql` once after v138, then `supabase_v35_admin_team.sql` again; `supabase_check_installed.sql` shows row 63. Without it the store works as before. Tests: `tests/db/break_it.sql` 139a-139j, `tests/e2e/gift.js` (by hand).

## Unfinished orders (`store.js`, no SQL)
- Many students paid in the UPI app and never came back to *Payment done* (the phone often closes the page meanwhile). An order of the last 24 hours that is not finished now shows on Home: **Did you pay ₹…?** with *Yes, I have paid* (payment details) and *Pay now*; or *One step left* when only the chat message is missing. The Pay step says *Paid? Come back here and tap Payment done*.
- If the server does not answer when the payment details are saved, the page tries once more, still lets the student send the chat message, and saves the details again later (`unsv` on `store_ord`). Before, they were lost for the admin.
- After the chat opens the card says *WhatsApp opened, press Send there* (the page cannot know that the message was sent), with a big *Message not sent? Send again* button.
- The Pay card was a little wider than a 360 px phone; fixed.

## Less egress, part 4: never the heavy list by accident (`media.js`)
- Measured on the live database (function call counts only, no student data): the OLD heavy lists were still asked far more often than the light ones: `cbt_store` (about 600 KB, all store pictures) about 42,000 times against about 5,600 for `cbt_store_lite` (4 KB); `cbt_banners` (about 300 KB) 11,600 against 800. Cause: `light()` in `media.js` fell back to the heavy list on ANY failure of the light call (weak network, timeout, busy server), not only when the light function is not installed. The admin store list (`cbt_admin_store`, about 600 KB with pictures) was asked about 6,500 times (fixed in part 3).
- Now the heavy list is asked ONLY when the light function answers 404 (not installed). On any other failure the last kept light copy is shown (or the page's normal error).
- The last good light answers (`cbt_store_lite` 10 minutes, banners / poster / reviews 30 minutes) are kept in `localStorage` keys `cbt_lite_<function>` (a few KB, no picture text); within that time the page does not ask the server at all. `?fresh=1` on the page address skips them; the admin panel clears them on the owner's phone after a store, banner, coupon, promo or refer change (`cx/core.js`). Pictures stay in Cache Storage once per version, as before.
- Tests: `tests/e2e/media_cache.js` (new: server busy → no heavy list, an old kept copy is shown).

## Code audit fixes (31 Dec 2026, no SQL)
- Store: an order paid fully from the wallet is shown as placed only when the server saved it (before, a busy server also looked like success). Details changed with *Edit* that were not saved are sent again later (`unsv`).
- Exam: an old test still waiting to be sent no longer takes over the screen of a test that is running; *Submit* tapped after the time already ended the test gives no error; the online copy sent when the app is closed is sent again if it did not arrive.
- Student app: the store list, series details and ranks that did not load are asked for again when the internet is back, or on the next tab after 15 s (before: empty until the app was reopened). Home no longer redraws every second when a running test is past its live end. An edited series review shows at once. *Retake* tapped twice makes one test.
- Admin: answer key text like `13 Bonus` is not read as question 1 = option 3; *Money this month* shows the month in its heading when the arrows are tapped fast.
- `send-push`: *Check setup* can again say that the VAPID key is a different one (a comment had swallowed `key_ok`), and one phone address that is skipped no longer ends the sending early. **Owner: deploy `supabase/functions/send-push` again (Verify JWT off).**
- Test: `node tests/e2e/audit_fixes.js` (no database needed; by hand, not in CI).
