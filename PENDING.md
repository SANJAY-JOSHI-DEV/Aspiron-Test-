# Pending kaam: task list (Aspiron Education)

Shuru: 4 Nov 2026. Ek-ek task karke chalenge. Jo task ho jaye, uska `[ ]` badal kar `[x]` kar do.
**Cloudflare par website 26 Dec 2026 se chal rahi hai (Phase 7).** Razorpay sabse aakhir me; analytics tabhi jab owner kahe.

## ⭐ Abhi kya baaki hai, isi order me (27 Dec 2026)
**👤 Owner, abhi (is order me):**
1. Free JEE series ki setting (1.44)
2. Influencer codes, commission, check (PB.2–PB.4)
3. PYQ: free chapters, limits, answer key, baaki papers (P.2–P.5)
4. Notification email `VAPID_SUBJECT` (2.3), Google login ka check (4.3), header check computer se (1.30)

**👤 Owner, baad me:**
5. Purane backup hatane par haan / na, phir repo private (7.7)
6. `supabase_check_installed.sql` ka result dikhana (1.44, 1.45, 1.46) + ek line ka check (1.32)
7. Backup password 24+ akshar, aur 2FA codes ke saath kagaz par (1.42, 1.9)
8. Dependabot security updates ON (1.41)
9. Backup ka read-only login (1.7)
10. Google Search Console (3.6)
11. UptimeRobot (6.2)
12. 20–30 students ke saath practice launch (6.3)
13. Razorpay KYC (4.1), sabse aakhir me

**🤖 Claude, baad me** (27 Dec ko ho gaye: 9.1, 9.2, 9.6, 5.3, 7.4, 7.6)**:**
1. Student app ka CSP, bada kaam, thoda-thoda (5.4)
2. Email ka design, phir logo (9.3, 9.4)
3. Repo private hone ke baad deploy, backup aur site ki jaanch (7.7)
4. Backup ki copy Google Drive me (9.5)
5. Analytics, jab owner kahe (7.5)
6. Razorpay jodna, sabse aakhir me (4.2)

**Kaun karega:** 👤 Aap (owner) · 🤖 Claude (isi repo me code) · 👥 Dono milkar

**Ye order kyon:**
- Naam, logo aur email sabse pehle chahiye, kyunki legal pages, homepage aur payment gateway teeno me lagte hain.
- Legal pages ke bina Razorpay / Cashfree approve nahi karte.
- (Purana plan) Cloudflare aakhir me, taaki DNS ek hi baar shift ho aur saare records (email, Search Console) ek saath copy ho jayein.

**Har 🤖 task ke baad:** Claude branch par push karega → aap PR merge karoge → yahan tick.

---

## Phase 1: Jo pehle se bana hai, use on karo (👤 Aap, lagbhag 1 ghanta)
Live database Claude ko nahi dikhta. Jo kaam pehle hi ho chuka ho, use seedha tick kar do.

- [x] **1.1 SQL files chalao.** Supabase → SQL Editor me, isi order me:
  `supabase_v47_alerts_results.sql` → `supabase_v35_admin_team.sql` → `supabase_v48_review_low.sql` → `supabase_v35_admin_team.sql`
  → `supabase_v49_v50_all_in_one.sql` → `supabase_v51_test_pdf.sql` → `supabase_v52_coupons_refer.sql` → `supabase_v35_admin_team.sql`.
  *Kaise pata chalega ho gaya:* Admin → Coupons & Refer khulta hai aur "setup" nahi maangta.
- [x] **1.2 `send-push` redeploy karo** (Verify JWT off rakhna). Edge Function secret `VAPID_SUBJECT` me ek asli `mailto:` email daalo
  (Task 2.3 ke baad naya email daal dena). *Check:* Admin → Broadcasts se test notification phone par aata hai.
- [x] **1.3 2FA on karo:** GitHub, Supabase, dono Gmail, Telegram, domain registrar.
- [x] **1.4 GitHub settings:** Settings → Code security → Secret scanning + Push protection ON. Settings → Pages → Enforce HTTPS ON.
- [x] **1.5 GitHub Actions** → "Backup restore drill" → Run workflow. "Security alerts" → Run workflow. *Check:* dono green.
- [x] **1.6 Admin → Team & access:** jo log chale gaye unhe hatao, jahan ho sake Full ki jagah View do, "Require two-step sign-in" ON karo.
- [x] **1.11 Clean referral code:** Supabase → SQL Editor: `supabase_v71_refer_code.sql` (nothing after it).
  *Check:* a new student's Refer & earn link looks like `store?r=asp48213`.
- [x] **1.12 Owner profile + hidden phone numbers:** Supabase → SQL Editor: `supabase_v72_owner_profile.sql` → `supabase_v35_admin_team.sql` → `supabase_v73_contacts.sql`.
- [x] **1.13 Access check (owner only):** Supabase → SQL Editor: `supabase_v80_access_check.sql` → `supabase_v35_admin_team.sql` (done, with the review fix).
- [x] **1.14 Question of the Day (stories on the student Home):** Supabase → SQL Editor: `supabase_v88_qotd.sql` → `supabase_v35_admin_team.sql`. Then Admin → Tests & questions → Question of the Day → Add questions (they come from the Question bank). Until the SQL is run the student app shows no stories.
  *Check:* Team & access → a member has a "Contact details" row; an account without it sees numbers as `98••• ••210`.
- [x] **1.14 send-push "due" ke liye secret (F-05):** SQL Editor → `supabase_v82_cron_key.sql` → `select value from cbt_private.settings where key = 'cron_key';`
  → value copy karo → Edge Functions → Secrets → `CRON_KEY` → `send-push` redeploy (Verify JWT off). **Order zaroori hai:** pehle SQL, phir secret.
  *Check:* Admin → Messaging → Check setup OK, aur "LIVE now" alert aata hai.
- [ ] **1.7 R11, backup ke liye read-only login:** `supabase_backup_role.sql` chalao + GitHub secret `SUPABASE_BACKUP_DB_URL` (`BACKUP.md` → "Read-only login").
- [x] **1.8 R7, purani Supabase keys band karo:** `SECURITY_RUNBOOK.md` §7 (naya secret key → test notification → tab legacy keys off). ✅ (7 Dec: legacy JWT keys band hain; notifications nayi keys par chal rahe hain. "Re-enable" mat dabana)
  Notification test kiye bina keys band mat karna.
- [x] **1.10 Admin redesign (Storage + Billing & costs + PYQ fix):** Supabase → SQL Editor: `supabase_v70_ops.sql` → `supabase_v35_admin_team.sql`.
  *Check:* Admin → Storage shows the database size; Admin → PYQ bank → Papers opens.
- [x] **1.15 Level Up (XP, streak, levels, leaderboard):** Supabase → SQL Editor: `supabase_v97_levelup.sql` (nothing after it).
  *Check:* app → menu → *XP Leaderboard* shows students (not "coming soon"), and Level Up shows *Practice questions* XP.
- [x] **1.16 Weekly leagues (level by league, not by total XP):** Supabase → SQL Editor: `supabase_v98_leagues.sql` (nothing after it).
  *Check:* `supabase_check_installed.sql` row 38 says ok; app → menu → *Weekly League* shows your league (after your first XP this week).
- [x] **1.17 Two keys per level (XP Mark + Climb zone):** Supabase → SQL Editor: `supabase_v99_xp_marks.sql` (after v98, nothing after it).
  *Check:* `supabase_check_installed.sql` row 39 says ok; Level Up shows "XP Mark + Climb zone" under your level.
- [x] **1.18 Class + exam for every student (CBSE / CUET in the store):** Supabase → SQL Editor: `supabase_v100_student_category.sql` (after v32 and v61, nothing after it).
  Then Admin → Tests page: Exam list me CBSE, CUET aur Class list me Class 9, Class 10 add karo (agar nahi hain), phir har test series ke liye Exam aur Class tick karo.
  Jis series par koi tag nahi, wo sabko dikhti hai. Admin → Store → Edit → "Show for" me ab CBSE only / CUET only bhi hai.
  *Check:* `supabase_check_installed.sql` row 40 says ok; naya student sign-in karta hai to class aur exam chune bina aage nahi badhta,
  aur Tests page par "Test series for you · NEET · Class 12" dikhta hai.
- [x] **1.19 My purchases (receipts) + Account deletion request:** Supabase → SQL Editor: `supabase_v101_orders_delete.sql` (after v100, nothing after it).
  Until it is run, My purchases says "coming soon" and the deletion request says "not available yet".
  Deletion requests arrive in Supabase → Table editor → schema `cbt_private` → `delete_requests` (status `pending`). The app never deletes anything itself:
  after you check one, delete the student in Admin → Students, then set the request's status to `done`.
  *Check:* `supabase_check_installed.sql` row 41 says ok; app → Profile → ⋮ → My purchases lists the student's paid and free orders; tap one for the receipt.
- [x] **1.20 Deletion requests in the admin (who handles them):** Supabase → SQL Editor: `supabase_v102_delete_requests.sql` (after v101) → `supabase_v35_admin_team.sql`.
  Then Admin → Students & accounts → **Deletion requests**: each request shows with Reject / Delete now. The student sees the 24-hour promise; nothing is deleted by itself, an old request turns red (Overdue) and shows in the dashboard's attention list.
  Accept and delete removes the student and their data (like Students → Delete). Store orders / payment records stay; the student's Supabase login (email / Google) stays until you remove it in Supabase → Authentication → Users.
  *Check:* `supabase_check_installed.sql` row 42 says ok.
- [x] **1.21 Free access in My purchases (with a receipt):** Supabase → SQL Editor: `supabase_v103_free_access.sql` (after v101, nothing after it).
  A test series you give a student in Students → access now also shows in their My purchases as "Free access", with a receipt (number `FREE-XXXXXX`).
  A series they already bought in the store is shown only as the order. Series that are free for everybody (the Free tag) are not listed.
  The date is remembered for new grants from now on; older grants show "Earlier".
  *Check:* `supabase_check_installed.sql` row 43 says ok.
- [x] **1.22 "Paid via" on the receipt:** Supabase → SQL Editor: `supabase_v105_receipt_payment.sql` (after v103, nothing after it).
  The receipt then says "Paid via UPI ··4821" (only the last 4 of the transaction id), "Wallet", "Free" or "Online". Until it is run that line is left out.
  *Check:* `supabase_check_installed.sql` row 45 says ok.
- [x] **1.23 Series page extras (video, other details, FAQs, study material):** Supabase → SQL Editor: `supabase_v104_series_extra.sql` (after v64) → `supabase_v35_admin_team.sql`.
  *Check:* `supabase_check_installed.sql` row 44 says ok.
- [x] **1.24 Flash cards (decks you write):** Supabase → SQL Editor: `supabase_v106_flash_cards.sql` (after v91 and v104) → `supabase_v35_admin_team.sql`.
  *Check:* row 46 says ok; Admin → Academic Management → Flashcards opens without "setup".
- [x] **1.25 One open test per account, on one device:** Supabase → SQL Editor: `supabase_v107_one_device.sql` (after v106, nothing after it).
  A second phone is refused on start, save and submit while a test is open on the first one.
  *Check:* row 47 says ok.
- [x] **1.26 Question of the Day: write a question, or take one from a test series:** Supabase → SQL Editor: `supabase_v108_qotd_sources.sql` (after v107) → `supabase_v35_admin_team.sql`.
  *Check:* row 48 says ok; Admin → Question of the Day → Add questions asks how (write / from a test / from the Question bank).
- [x] **1.27 Drive resources inside test folders (one or two PDFs per card):** Supabase → SQL Editor: `supabase_v107_folder_cards.sql` (after v106) → `supabase_v35_admin_team.sql`.
  Without it, a folder's **Resource** button says "Run supabase_v107_folder_cards.sql first". Not sure it was ever run on the live database: row 49 tells.
  *Check:* row 49 says ok.
- [x] **1.28 Edit and preview a Drive resource:** Supabase → SQL Editor: `supabase_v109_resource_edit.sql` (after 1.27) → `supabase_v35_admin_team.sql`.
  *Check:* row 50 says ok; Test studio → a folder → a resource ⋮ → Preview link opens the PDF, Edit name or link saves.
- [x] **1.29 Admin security fixes (audit 2026-12-01, A27-01..03):** Supabase → SQL Editor: `supabase_v35_admin_team.sql` (nothing after it).
  Then make a **new admin key** (the old one's full hash is in GitHub history and can be guessed offline), SQL Editor:
  `with k as (select replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','') as key), u as (update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:' || (select key from k), 'UTF8')), 'hex') where key = 'admin_gate' returning value) select (select key from k) as new_key, left((select value from u), 4) as page_prefix;`
  → `new_key` sirf apne paas rakho (password manager), kisi ko mat bhejo. `page_prefix` (4 akshar) Claude ko do: wo `cp-dt764twzf54s5m.html` me `var H` badal dega. Naya link: `…/cp-dt764twzf54s5m.html#k=<new_key>`.
  Dhyan do: SQL chalane se le kar Claude ka change merge hone tak admin page "404" dikhayega (kuch minute). Isliye SQL tabhi chalao jab merge kar sako.
  *Check:* naya link se login hota hai; purana link "404" dikhata hai.
- [x] **1.31 🔴 SABSE PEHLE: students ka test start na hona (v107 ka bug, scan 2026-12-01):** Supabase → SQL Editor: `supabase_v110_open_test_fix.sql` (nothing after it).
  Bug: v107 ke baad ek student ka purana attempt (time khatam, ek bhi answer server par save nahi hua: app band, net gaya, phone off) hamesha "open" rehta tha,
  aur us student ka **koi bhi naya test start nahi hota tha** (database error; app "No connection" dikhata tha). Same phone par doosra test kholne par bhi yahi hota tha.
  Fix: time khatam wale attempts pehle band (answers save the to grade), aur doosra test chal raha ho to app batata hai kaunsa test pehle submit karna hai.
  *Check:* `supabase_check_installed.sql` row 51 says ok.
- [x] **1.32 Student ke reviews delete/block ke baad bhi rahein:** Supabase → SQL Editor: `supabase_v111_keep_reviews.sql` (after v110) → `supabase_v35_admin_team.sql`.
  Pehle student delete karne par uska series review (Store reviews) aur test review (Test feedback) bhi ud jaata tha. Ab review, stars, text aur reply wahi rehte hain, naam ke saath ("Riya S."); sirf phone number hata diya jaata hai. Block karne se kuch nahi badalta.
  *Check:* row 52 says ok.
- [x] **1.33 Purane review kabhi nahi badalte (naam/number badalne par bhi):** Supabase → SQL Editor: `supabase_v112_freeze_reviews.sql` (after v111) → `supabase_v35_admin_team.sql`.
  Student naam Raman se Aman kare ya number badle: purana review Raman + purane number ke saath hi rehta hai; naya review Aman ke naam se. Date bhi nahi badalti. Student apna review khud dobara likhe (stars/text badle) to wo naye naam se hota hai. Account delete: baaki data jaata hai, review rehta hai (number hat jaata hai).
  *Check:* row 53 says ok.
- [x] **1.34 🔴 ABHI: sahi answer ko wrong ginna (result glitch):** Supabase → SQL Editor: `supabase_v113_regrade_on_key_change.sql` (after v112; v35 ki zarurat nahi).
  Bug: result submit ke waqt ek hi baar gina jaata tha. Test submit hone ke baad answer key sudhari gayi (Answer key / Replace questions → Save) to Solutions screen nayi key dikhata tha,
  par marks, right/wrong aur rank purani key se hi rehte the. Ab key ya marks badalte hi us test ke saare results apne aap dobara gine jaate hain,
  aur ye file chalate hi purane saare results ek baar dobara gine jaate hain (`results_fixed` = kitne results sudhre).
  *Check:* row 54 says ok; jis student ki complaint thi uska result dobara kholo, marks sahi dikhein.
- [x] **1.35 Result me har question par "Report" (aur "Ask doubt"):** Supabase → SQL Editor: `supabase_v114_question_reports.sql` (after v113; v35 ki zarurat nahi).
  Student result → Solutions → har question ke neeche **Ask doubt** aur **Report** button. Report me reason (answer key galat / question me galti / option galat / solution galat / kuch aur) + note.
  Reports Admin → Doubts me lal "Report" tag ke saath aate hain ("Reports" filter). Question theek karo (key sudharne par results apne aap dobara gine jaate hain, v113), phir reply ya close; student ko My Doubts me reply dikhta hai.
  *Check:* row 55 says ok.
- [x] **1.36 🔒 Attacker-test fixes (24 Nov 2026):** Supabase → SQL Editor: `supabase_v115_pentest_fixes.sql` (after v114) → `supabase_v35_admin_team.sql`.
  League XP farming, signup blocking, buyer blocking, test-generator flood, lead overwrite, Telegram alert hiding band. List: `security-audit/2026-11-24/PENTEST_FINDINGS.md`.
  *Check:* row 56 says ok.
- [x] **1.37 💰 Kam bandwidth (egress) + kam Edge Function calls:** Supabase → SQL Editor: `supabase_v116_light_store_and_timer.sql` (after v115; v35 ki zarurat nahi).
  Store / banner / poster ki tasveerein ab har visit par nahi aatin: list halki (sirf version code), tasveer phone me ek baar rakhi jaati hai (`media.js`).
  Store page apni list 10 minute phone me rakhta hai (`store.html?fresh` = turant nayi). Minute timer ab send-push ko sirf tab bulata hai jab koi alert due ho
  (pehle 5,760 calls / din). Website ki files pehle merge ho jaayein to bhi kuch nahi tootta: SQL chalne tak purani list chalti rehti hai.
  *Check:* row 57 says ok; row 25 (v82) bhi ok. Agle din Supabase → Reports → Edge Functions me calls bahut kam; 7 din baad Egress dekho (`AUDIT_REPORT.md` Task 7).
- [x] **1.38 🔒 CRON_KEY:** SQL Editor → `select value from cbt_private.settings where key = 'cron_key';` → value copy → Supabase → Edge Functions → Secrets →
  `CRON_KEY` = woh value → send-push redeploy. *Check:* `select status_code, count(*) from net._http_response where created > now() - interval '1 day' group by 1;` → sirf 200 (401 = key galat).
- [x] **(7 Dec)** Saari SQL files chal chuki hain: `supabase_check_installed.sql` me har row ok. send-push ka naya code deploy ho gaya, `CRON_KEY` = true (info check), JWT off.
- [x] **1.39 🔒 Admin panel ki NAYI lambi key (purani key ka hash public tha):** ✅ 7 Dec: nayi key database me, page sirf nayi key maanta hai, doosre phone se sign-in check ho gaya. 15 minute, laptop ho to aasaan.
  1. Ek nayi key socho: kam se kam 20 random akshar (jaise password manager se). Kahin file ya chat me mat likhna.
  2. Supabase → SQL Editor me (NEW-KEY ki jagah apni key):
     `insert into cbt_private.settings (key, value) values ('admin_gate', encode(sha256(convert_to('aspiron-admin:' || 'NEW-KEY', 'UTF8')), 'hex')) on conflict (key) do update set value = excluded.value;`
  3. Phir: `select left(encode(sha256(convert_to('aspiron-admin:' || 'NEW-KEY', 'UTF8')), 'hex'), 4);` → ye 4 akshar 🤖 ko batao (secret nahi hain): wo `cp-dt764twzf54s5m.html` me `var H` badlega.
  4. Dono queries SQL Editor se hata do (wo history rakhta hai). 🤖 ka change live hone ke baad admin panel ek baar `…/cp-dt764twzf54s5m.html#k=NEW-KEY` se kholo.
  *Check:* bina `#k=` wale link se sign-in "no admin key" bole; naye link se sign-in ho jaaye. Poore steps: `supabase_v35_admin_team.sql` ki comment.
- [x] **1.40 🔒 2-step login sab jagah:** GitHub, Supabase, dono Gmail, Namecheap, Telegram, Resend, Zoho. Admin → Team & access → owner ka 2-step ON + "Require two-step sign-in" for team. ✅ (7 Dec: GitHub, Supabase, Gmail, Namecheap, Telegram, admin panel, Resend, Zoho admin@ - sab ON. `support@` mailbox ka bhi ek baar dekh lena)
- [ ] **1.41 🔒 GitHub settings (free):** ✅ 7 Dec: `main` protected (delete + force push band). Baaki sirf: Settings → Code security → **Dependabot security updates** ON (secret scanning + push protection pehle se ON hain).
- [ ] **1.42 🔒 Backup password:** GitHub → Settings → Secrets → `BACKUP_PASSWORD` kam se kam 24 random akshar ho (sirf kagaz par). Phir Actions → **Backup restore drill** → Run workflow → hara aaye. (1 Dec wala drill hara tha; password badlo to dobara chalao.)
- [x] **1.46 💰 Admin panel ka egress kam (Free plan se pehle, 21 Dec):** Supabase → SQL Editor, isi order me: `supabase_v133_review_photos.sql` (agar 1.45 abhi baaki hai) → `supabase_v138_admin_light_store.sql` → `supabase_v35_admin_team.sql`. ✅ (27 Dec: live database me v138 laga hua dekha)
  *Check:* `supabase_check_installed.sql` me row 60 aur row 62 "ok". Admin → Store kholo: photos dikhni chahiye (pehli baar ek-ek karke aati hain, phir phone me rehti hain). Ek item Edit → Save karo: photo wahi rahe.
  Free plan par jaane se pehle: Admin → **Storage** me Database **500 MB se kam** hona chahiye (Free plan ki limit).
- [x] **1.45 Egress kam (review photos + Home lists):** Supabase → SQL Editor: `supabase_v133_review_photos.sql` chalao (v116 pehle se chala hona chahiye; v132 aur v35 ke **baad**). v35 dobara chalane ki zarurat nahi (isme koi admin function nahi). *Check:* `supabase_check_installed.sql` row 60 "ok". Iske baad reviews ki profile photos har baar nahi, sirf ek baar download hoti hain, aur student app Home ki 5 lists 10 minute phone me rehti hain (admin store change turant clear karta hai). Agar kabhi v116 dobara chalao to v133 bhi dobara chalao. ✅ (27 Dec: live database me v133 laga hua dekha)
- [ ] **1.44 Free JEE series sirf JEE students ko (free enrolment):** pehle "Free for everyone" lagane se series NEET wale 300 students ko bhi mil gayi thi. Ab price 0 chalta hai.
  1. Supabase → SQL Editor: `supabase_v132_free_enrol.sql` chalao, **uske turant baad** `supabase_v35_admin_team.sql` (dono order me; v35 naya admin function aur permission wapas lagata hai). *Check:* `supabase_check_installed.sql` row 59 "ok".
  2. Admin → Test studio → JEE series → **Name, price & visibility** (Edit) → Type = **"Students need access"** → Save. Ek sheet puchegi: **Remove it from everyone** (kisi ke paas nahi rahegi) ya **Keep it for students who already attempted** (jinhone test diya unke paas rahegi).
  3. Admin → Store → JEE series wala item → **Price = 0** → Save. Students ko "Free" aur **"Enrol free"** dikhega. Koi bhi student (NEET, JEE, koi bhi class) khud tap karke enrol kar sakta hai; bina enrol kiye kisi ko nahi milti. "Show for" sirf ye tay karta hai ki store me kahan dikhe.
  4. Ya hath se: Test studio → series → **Students** tab → Exam = JEE → **Select all shown** → **Give access** (Remove access se wapas).
  Free enrolment Admin → Orders me ₹0 "Free enrolment" order ban kar dikhta hai (paise me nahi gina jata). Agar kisi se access hatana ho to Students tab se Remove karo, aur store item hide/inactive kar do warna wo dobara Enrol free dabakar le sakta hai.
- [ ] **1.43 💰 Egress par nazar:** (26 Dec: project Free plan par hai: 5 GB egress / 0.5 GB database; is cycle me 1.888 GB laga, 21 Jan tak chalega. Tasveerein ab Cloudflare se aati hain, v143.) *Purana note:* Supabase → Reports → **Egress** aur **Edge Functions** ke numbers 🤖 ko bhejo. Egress mahine me 5 GB se kaafi kam ho to Free plan par wapas aane ka faisla (lagbhag ₹2,100-2,300/mahina bachat; Free me 1 hafta use na ho to project ruk jaata hai, daily backup nahi). `security-audit/2026-12-07/FIX_LIST_STATUS.md`
- [x] **1.32 👤 Ek chhota check (Mistakes → "Mastered"):** student app `cbt_mistake_done` function bulata hai, jo repo ki kisi SQL file me nahi hai (shuru wale base setup me hogi). ✅ (27 Dec: live database me `cbt_mistake_done` maujood hai)
  SQL Editor: `select to_regprocedure('public.cbt_mistake_done(text,text,text,uuid,integer,boolean)');` → naam aaye = theek, tick kar do. `null` aaye = Claude ko batao (Mistakes me "Mark as mastered" kaam nahi karega).
- [ ] **1.30 Header-spoofing check (A26-05):** apne computer se ek baar (password ya key nahi lagti, request pehle hi refuse hoti hai):
  `curl -s -X POST https://klvvhbqkhbdzysgpykpr.supabase.co/rest/v1/rpc/cbt_admin_login -H "apikey: <config.js wali SUPABASE_KEY>" -H "Content-Type: application/json" -H "X-Forwarded-For: 203.0.113.99" -H "X-Real-IP: 203.0.113.99" -d '{"p_user":"","p_pw":"x"}'`
  → answer `gate`. Phir Admin → Team & access → Security me "Sign-in without the admin key" event dekho: IP `203.0.113.99` dikhe = header fake ho sakta hai (Claude ko batao, fix chahiye); aapka asli IP dikhe = safe, tick kar do.
- [ ] **1.9** Backup password aur 2FA recovery codes kagaz par likh kar offline rakho.

## Phase 2: Brand aur email (pehchaan)
- [x] **2.1 👤 Naam aur logo final karo.** Ye chahiye: ✅ (7 Dec: "Aspiron Education" naam + logo / icons har jagah lage hain)
  - Poora naam jo har jagah dikhega (jaise "Aspiron Education")
  - Chhota naam, phone icon ke neeche dikhne wala (lagbhag 12 letters)
  - Tagline
  - Logo PNG, 1024×1024, transparent background
  - Brand colour

  Tool: Canva.
- [x] **2.2 🤖 Branding lagana:** `config.js` (SITE_NAME), `manifest.webmanifest`, page titles, app icons (192 / 512 / maskable / apple-touch), ✅ (7 Dec: config.js, manifest, titles, icons me laga hai)
  app aur store ka header. Admin console ka naam ("Aspiron Control") waisa hi rahega. *Check:* phone par app install karo, naam aur icon sahi dikhein.
- [x] **2.3 👥 Professional email:** Zoho Mail (free plan) → domain add karo → registrar ke DNS me ye records daalo: ✅ (Zoho Mail me admin@ aur support@ bane hue hain)
  TXT (verify), MX, SPF, DKIM, DMARC → `support@aspironeducation.com` banao (chaho to `admin@` bhi). Claude records ki list aur check me madad karega.
  *Check:* Gmail se support@ par mail bhejo aur jawab do. mail-tester.com par score 9 ya usse zyada.
  **Saare DNS records yahan note kar lo, Cloudflare (Phase 7) me copy karne honge.**
  - [ ] Naya email `VAPID_SUBJECT` (1.2) me daalo.

## Promotions board: influencer list, commission per series, code, leads (v95)
- [x] **PB.0 👤 SQL chalao (v96):** Supabase → SQL Editor: `supabase_v96_promo_percent.sql` (sirf yahi; v30 / v35 dobara NAHI).
  *Check:* `supabase_check_installed.sql` row 36 = "ok". Phir Promotions → **Commission for everyone** me 10 aur % chuno.
- [x] **PB.1 👤 SQL chalao:** Supabase → SQL Editor: `supabase_v95_promo_board.sql` (v35 dobara chalane ki zarurat nahi).
  Kuch delete nahi hota. *Check:* `supabase_check_installed.sql` row 35 = "ok"; Admin → Promotions par **Board** table dikhe.
- [ ] **PB.2 👤 Har influencer ka code (optional):** Promotions → influencer par tap → Edit → *Influencer code* (jaise RAHUL10) → *Code is on*.
  Store ke coupon box me ye code likhne wala bachcha usi influencer ke naam count hoga.
- [ ] **PB.3 👤 Series-wise commission:** influencer par tap → *Commission* tab → jis series ka alag ₹ chahiye wahan likho → Save.
- [ ] **PB.4 👤 Check:** apne phone se `store?ref=<code>` kholo, naam + number daalo → Admin → Promotions → us influencer → *Leads* me dikhe.

## Plan locks "DELETE requires a WHERE clause" fix (v94)
- [x] **W.1 👤 SQL chalao:** Supabase → SQL Editor: `supabase_v94_where_fix.sql` → `supabase_v35_admin_team.sql`.
  Kuch delete ya add nahi hota. *Check:* `supabase_check_installed.sql` row 34 = "ok"; Admin → Plans → Access & limits →
  **Turn locks on** dabao: "Locks are on" aata hai aur pill **On** ho jata hai (test karke chaho to wapas Off kar do).

## PYQ Analyzer upgrade (v93)
- [x] **P.1 👤 SQL chalao:** Supabase → SQL Editor: `supabase_v93_pyq_analyzer.sql` → `supabase_v35_admin_team.sql`.
  Kuch delete nahi hota; purane sawal "not verified" se shuru hote hain.
  *Check:* Admin → PYQ bank par "Verified answers", "Student reports", "Free chapters", "Import CSV" dikhte hain.
- [ ] **P.2 👤 Free chapters chuno:** Admin → PYQ bank → Free chapters (jo chapter Free / Basic bachche practice kar sakein).
- [x] **P.3 👤 Plan limits:** Admin → Plans → Access & limits → *PYQ bank*: Free 0, Basic 0, Ultra unlimited (Pro aapki marzi). ✅ (27 Dec: live: PYQ bank Free 0, Basic 0, Pro aur Ultra unlimited)
  Phir locks ON karo. (Analysis — charts, weightage — sabke liye khula rehta hai; sirf sawal lock hote hain.)
- [ ] **P.4 👤 Answer key verify karo:** har paper ki official key se milao, phir Admin → PYQ bank → paper ke saamne *Verify all*.
- [ ] **P.5 👤 Baaki papers daalo:** 2002–2009 aur jo saal missing hain (app me "Data coverage" me dikhte hain) — Import CSV ya test se.

## Phase 3: Public pages (legal, homepage, SEO)
- [x] **3.1 👤 Business details do:** ✅ (7 Dec: refund / terms / contact pages live hain)
  - Legal naam (proprietor ya firm)
  - Poora address
  - Support email
  - Refund ka niyam (jaise "series start hone se 7 din pehle tak poora refund, koi test attempt karne ke baad refund nahi")
  - Grievance officer ka naam + email (DPDP Act 2023 ke liye)
  - GST number (agar hai)
- [x] **3.2 🤖 Legal pages, public address par:** ✅ bane: privacy.html, terms.html, refund.html (refund + delivery), contact.html. Baaki: email (aaj) aur address milte hi Contact page me jodna. `privacy.html`, `terms.html`, `refund.html`, `contact.html`, aur Delivery policy
  (digital product ka access kab milta hai, ye payment gateway maangte hain). App aur store me inke links lagenge.
  App ke andar wale Terms aur privacy notice inhi se match karenge. 👤 Ek baar CA / lawyer se padhwa lena.
- [x] **3.3 👤 Homepage ke liye content do:** ✅ (7 Dec: homepage content laga hai)
  - Courses: NEET / JEE, kaunsi series, fees
  - Toppers: photo + naam + marks (unki permission ke saath)
  - Faculty: photo, naam, subject, experience
  - 4–6 student reviews aur 6–8 FAQ
  - Social links: YouTube, Instagram, Telegram
- [x] **3.4 🤖 Homepage banana:** hero, courses, results, faculty, reviews, FAQ, contact, aur footer me legal links. "Login" (app) aur ✅ (7 Dec: landing page + about / NEET / JEE / FAQ / blog pages live)
  "Buy test series" (store) ke buttons. Student app kis address par khulega, ye isi task me decide karenge, taaki phone me
  installed app, notifications aur purane links na tootein. *Check:* phone aur computer dono par sahi dikhe, PageSpeed 85 ya usse zyada.
- [x] **3.5 🤖 SEO:** ✅ Public pages (home, store, NEET / JEE test series, FAQ, blog, Hindi pages, policies): title 50–60,
  description 140–160, canonical, Open Graph + Twitter (1200×630 `og-image.jpg`), JSON-LD, sitemap with hreflang, robots.txt
  (AI crawlers allowed), llms.txt, branded 404. Details: README → *SEO pages*.
  👤 Baaki aapke kaam:
  - GitHub → repo Settings → Pages → **Enforce HTTPS** ✔. DNS me `www` ka CNAME `<github-user>.github.io` hona chahiye, tab www → bina-www apne aap redirect hota hai.
  - YouTube / Facebook page bane to link do, `SAME_AS` me jod denge (Google aur AI ko pata chalega ye aapka brand hai).
  - Instagram, YouTube, Facebook, WhatsApp channel ke bio me `https://aspironeducation.com` daalo, aur sab jagah naam same rakho: **Aspiron Education**.

- [ ] **3.6 👤 Google Search Console:** URL-prefix property `https://aspironeducation.com/` → "HTML file" se verify karo (file 🤖 repo me daal dega;
  isse DNS nahi chhedna padta aur Cloudflare par shift karne ke baad bhi verify bana rehta hai) → sitemap submit karo.
  Bing Webmaster Tools → "Import from Google Search Console". Agar coaching ka physical centre hai to Google Business Profile bhi banao.

## Phase 4: Payment gateway aur store login
- [ ] **4.1 👤 Razorpay ya Cashfree me se ek choose karo aur KYC apply karo.** Chahiye: PAN, bank account, address proof, business / proprietor proof.
  Approval me kuch din lagte hain, isliye legal pages (3.2) live hote hi apply kar dena. Form me website aur legal pages ke links dena.
- [ ] **4.2 🤖 Gateway jodna:**
  - Supabase Edge Functions banenge (order create + webhook signature check)
  - Payment hote hi order approve, series unlock aur approval message apne aap
  - Coupon aur wallet wala amount sahi lage
  - Manual UPI backup ke liye rahega

  👤 Key ID aur Secret sirf Supabase secrets me daalna, repo me kabhi nahi.
  *Check:* test mode me ₹1 ka order → series apne aap unlock. Galat signature → refuse. Iske break-it tests bhi add honge.
- [ ] **4.3 👥 Student login (email + password, Google):** 🤖 code taiyaar hai (`app28.js`, `supabase_v65_auth.sql`). 👤 Aapke steps:
  1. Supabase → SQL Editor → `supabase_v65_auth.sql` run karo.
  2. Supabase → Authentication → URL Configuration: Site URL `https://aspironeducation.com`, Redirect URLs me `https://aspironeducation.com/**` add karo.
  3. Authentication → Providers → Email: ON, *Confirm email* ON, password kam se kam 8 characters.
  4. Google Cloud Console (free) → OAuth consent screen (sirf email + profile) → Credentials → OAuth Client ID (Web application),
     Authorized redirect URI: `https://klvvhbqkhbdzysgpykpr.supabase.co/auth/v1/callback`. Client ID + Secret → Supabase → Providers → Google → ON.
  5. Resend (free: 3,000 mail/mahina, 100/din) → domain verify (DNS records, 2.3 ke saath) → Supabase → Authentication → SMTP me Resend daalo.
     Iske bina Supabase sirf ~2 email/ghanta bhejta hai: confirm / password reset mail atak jayenge.
  6. Email Templates (Confirm signup, Reset password) me apna naam / text daalo.
  *Check:* naye email se account → confirm mail → access code se join → sign out → sirf email/Google se wapas sign in.
  ⚠️ *Security (ON karne se pehle):* email/Google login se aayi **nayi request** me mobile number verify nahi hota (koi bhi kisi ka number likh sakta hai). Approve karne se pehle us number par WhatsApp/call karke confirm karo, ya 🤖 se kaho: "approve ke baad bhi access code se join zaroori karo".

## Phase 5: Safai aur speed
- [x] **5.1 Purana admin panel hatana (ho gaya, 10 Nov):** 👤 confirm karo ki naya admin console poori tarah use ho raha hai, phir 🤖 purana panel hatayega
  (`cp-dt764twzf54s5m-old.html` aur `admin1.js`–`admin19.js`). Isse security finding R9 bhi kam hoti hai.
- [x] **5.2 "New look" design (`design-v2.css`):** file pehle hi hat chuki hai (scan 2026-12-01 me confirm).
- [x] **5.4 🤖 Student app CSP (`index.html`):** ✅ 31 Dec: sab buttons `acts.js` se chalte hain, page me koi inline code nahi, `unsafe-inline` band. *Purana note:* abhi `script-src 'unsafe-inline'` hai (inline `onclick` bahut jagah). Dheere-dheere inline handlers hata kar
  `unsafe-inline` band karna, taaki koi XSS galti se bach bhi jaye to script na chale. Bada kaam, ek-ek page karke.
  *30 Dec, pehla hissa:* bahar se ghusa `<script>` aur `javascript:` link ab nahi chalte (`script-src-elem`), aur data sirf hamare Supabase project ko ja sakta hai. Baaki: `onclick` / `onerror` jaise attributes.
- [x] **5.5 👤 Website par sirf zaruri files (scan 2026-12-01):** `_config.yml` ab `*.md`, `*.sql`, `tests/`, `scripts/`, `supabase/`, `security-audit/` ko website par publish nahi karta ✅ (7 Dec: GitHub ki live jaanch "live" hari)
  (repo me rehte hain). *Check (merge ke 5 minute baad):* `https://aspironeducation.com/PENDING.md` aur `https://aspironeducation.com/supabase_v35_admin_team.sql` dono "404" dikhayein,
  aur homepage, store, admin page normal khulein.
- [x] **5.3 🤖 Speed:** ✅ (27 Dec) pehli baar khulne par lagbhag 200 KB kam download: Inter, Syne, DM Sans fonts hate (ab Geist + Hindi), JS / CSS files
  Cloudflare build me chhoti hoti hain (`scripts/build_site.js`), aur phone unhe 1 din tak dobara nahi poochta. Store ki photos pehle se Cloudflare se aati hain.

## Phase 6: Launch se pehle
- [x] **6.1 👤 Supabase Pro** (lagbhag $25/month, current price check kar lena): bade live test (500+ students) se pehle le lo. Spend cap ON rakhna. ✅ (26 Dec: ab Free plan par hai, 1.43 dekho)
- [ ] **6.2 👤 UptimeRobot (free):** `https://aspironeducation.com/` aur `store.html` monitor karo, alert email / Telegram par.
- [ ] **6.3 👥 Practice launch:** 20–30 students ke saath poora flow chala kar dekho: live test → result → payment → notification.

## Phase 7: Cloudflare (sabse aakhir me)
- [x] **7.1 👤 Cloudflare account (free) → Add site.** Cloudflare purane DNS records khud import karta hai. **Check karo** ki list me ye sab hain:
  email (MX, SPF, DKIM, DMARC), Brevo / Resend, aur GitHub Pages ke records.
- [x] **7.2 👤 Nameservers badlo:** registrar me Cloudflare wale nameservers lagao. Poori tarah lagne me kuch ghante lagte hain.
- [x] **7.3 👥 DNS records:** ✅ (26 Dec: website Cloudflare Worker `aspiron` se chalti hai, abhi ki settings: README "Hosting on Cloudflare") *Purana plan:* `@` ke liye 4 A records `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.
  `www` ke liye CNAME `sanjay-joshi-dev.github.io` (jis GitHub account par repo hai uska naam; ye sirf DNS ke andar rehta hai, kisi ko dikhta nahi). Pehle "DNS only" (grey cloud) rakhna. GitHub Pages me domain aur HTTPS check karo,
  phir proxy ON (orange cloud) aur SSL/TLS mode = Full.
- [x] **7.4 🤖 Security headers:** ✅ (27 Dec) `scripts/build_site.js` ki `_headers` file se: nosniff, X-Frame-Options, Referrer-Policy, HSTS (6 mahine, sirf is
  domain par), `frame-ancestors 'self'`, Permissions-Policy. Cloudflare me koi rule nahi banana.
- [ ] **7.5 👤 Cloudflare Web Analytics ON** (sirf homepage aur store par). 🤖 CSP aur privacy notice update karega.
- [x] **7.6 🤖 Aakhri check:** ✅ (27 Dec) `scripts/check-exposed.sh` ka live check aur saare tests green. README aur SECURITY docs update.
- [ ] **7.7 👥 Repo private karna:** 👤 pehle haan / na: GitHub par 16 Dec 2026 aur usse purane backup hatayein? (17 Dec se aage wale rahenge; Free plan me
  private repo ko 500 MB jagah aur 2,000 Actions minute / mahina milte hain). Haan ke baad 🤖 hatayega → 👤 repo Settings → Change visibility → Private →
  🤖 deploy, raat ka backup aur site jaanchega.

## Phase 8: Optional
- [ ] **8.1 Play Store app:** PWABuilder → Android package → Google Play Console ($25, ek baar ka) → `.well-known/assetlinks.json`.

## Phase 9: Baad me karna hai (26 Dec 2026 ko likha)
- [x] **9.1 🤖 Test me 3 warning ke baad auto submit:** ✅ (27 Dec) 3 warning tak chetavni, chauthi baar bahar jaane par test apne aap submit (`leaveOut()` in
  `app3.js`, English + Hindi). Practice mode me sirf warning. Live test ka niyam pehle jaisa: pehli baar me hi submit (`xguard.js`).
- [x] **9.2 🤖 Admin → Students ke search me order code:** ✅ (27 Dec) `ASP-8515E` ya sirf `8515E`; upar wale search me bhi.
- [ ] **9.3 🤝 Email ka design theek karna** ("Reset your password" aur baaki login wali emails: confirm, magic link): owner ne 26 Dec ko Gmail (dark mode)
  me dekha ki logo halka / dhundhla lagta hai aur design adhura lagta hai (text, button aur neeche wali line chipki hui hain). Chahiye: saaf logo, sahi
  jagah, light aur dark dono me achha, English + Hindi. *Kahan:* template repo me nahi hai: Supabase → Authentication → Emails → Templates
  (Claude HTML banayega, owner paste karega).
- [ ] **9.4 🤝 Email ke upar gol photo me Aspiron ka logo** (abhi Gmail sirf "A" dikhata hai). *Muft tareeka pehle:* bhejne wale pate
  ka Google account banakar uski photo me logo lagana (Gmail me dikhne ki guarantee nahi). *BIMI* ke liye certificate kharidna padta hai: owner se pooche bina nahi.
- [ ] **9.5 🤝 Raat wale backup ki doosri copy Google Drive me** (muft, 15 GB, card nahi; file `BACKUP_PASSWORD` se lock rehti hai). `db-backup.yml` me
  Drive wala step pehle se hai (`RCLONE_CONFIG`, 90 din), par usme computer chahiye. *Phone wala tareeka:* apna OAuth client (Google Cloud Console, scope
  `drive.file`, "In production", warna token 7 din me khatam) + OAuth Playground se refresh token → 3 GitHub secrets, workflow unse rclone config banaye.
  Service account key kaam nahi karegi (personal Drive me uski apni jagah nahi hoti). `RESTORE.md` me "kept 90 days" bhi theek karna.
- [x] **9.6 👤 Wallet ke 2 raaste band:** ✅ (27 Dec: SQL owner ne chala di) order Undo / Reject / Delete karte waqt panel ab poochta hai "series bhi band karein?",
  aur wallet wala order pehle jaancha jaata hai, phir series khulti hai. SQL: `supabase_v144_wallet_guard.sql`
  (v143 ke baad; v35 ki zarurat nahi). *Check:* `supabase_check_installed.sql` row 67 "ok".
- [x] **9.7 👤 Purane order ki payment admin me nahi dikhti thi (27 Dec, ASP-ABB20, ASP-43B93):** panel sirf naye 300 order laata tha. Supabase → SQL Editor:
  `supabase_v145_orders_not_hidden.sql` ek baar chalao (v144 ke baad; v35 ki zarurat nahi). *Check:* Orders → Payment done me dono order dikhein; `supabase_check_installed.sql` row 68 "ok".
- [x] **9.8 👤 Orders aur Payments ke poori-screen page (27 Dec):** Supabase → SQL Editor: `supabase_v146_orders_by_date.sql` ek baar chalao (v145 ke baad; v35 ki zarurat nahi). ✅ (27 Dec: v146 chal gaya; page live)
  *Check:* Payments → Wallet & coupons me saare order gine jayein (27 Dec ko ₹7,450+); `supabase_check_installed.sql` row 69 "ok".
- [x] **9.9 👤 Admin → Wallets (27 Dec):** Supabase → SQL Editor: `supabase_v147_wallets.sql` ek baar chalao (v146 ke baad; v35 ki zarurat nahi). ✅ (27 Dec: v147 chal gaya; page live. Baaki sirf ASP-BB0C8 ka Check)
  *Check:* Admin → Wallets khule; "Bought without it" me ASP-BB0C8 → Check → bank me jitna aaya wahi chuno.

- [x] **9.10 👤 Wallet se diya paisa bhi kul jod me (27 Dec):** Supabase → SQL Editor: `supabase_v148_wallet_in_totals.sql` ek baar chalao (v147 ke baad; v35 ki zarurat nahi).
  *Check:* `supabase_check_installed.sql` row 71 "ok"; Payments → Total collected → ASP-B64BB par ₹799. ✅ (27 Dec: v148 chal gaya; kul ₹1,88,460)
- [x] **9.11 👤 Orders/Payments ka data kam (27 Dec):** Supabase → SQL Editor: `supabase_v149_orders_sync.sql` ek baar chalao (v148 ke baad; v35 ki zarurat nahi). *Check:* `supabase_check_installed.sql` row 72 "ok". ✅ (27 Dec: v149 chal gaya)

- [x] **9.12 👤 Ek jagah se test series (28 Dec):** Supabase → SQL Editor: `supabase_v150_series_schedule.sql` ek baar chalao (v149 ke baad; v35 ki zarurat nahi). Isse schedule ka Google Drive link store par bhi khulega. *Check:* `supabase_check_installed.sql` row 73 "ok". ✅ (28 Dec: v150 chal gaya)
- [x] **9.13 👤 Level Up me chuna hua 3D avatar sabko dikhe (30 Dec):** Supabase → SQL Editor: `supabase_v153_avatars.sql` ek baar chalao (v99 ke baad; v35 ki zarurat nahi). Bina iske bhi sab chalta hai, bas avatar usi phone par rehta hai. Student ki apni photo kisi aur ko kabhi nahi jaati. *Check:* `supabase_check_installed.sql` row 76 "ok". ✅ (30 Dec: v153 chal gaya)
- [x] **9.14 👤 Gender, Date of birth aur State account me rahe (30 Dec):** Supabase → SQL Editor: `supabase_v154_profile_details.sql` ek baar chalao (v153_avatars ke baad; v35 ki zarurat nahi). *Check:* `supabase_check_installed.sql` row 77 "ok".
- [x] **9.15 👤 Launch se pehle ki suraksha (30 Dec):** Supabase → SQL Editor: `supabase_v155_launch_hardening.sql` ek baar chalao (sabse aakhir me; v35 ki zarurat nahi). 31 Dec: live database milaya, sirf yahi ek SQL baaki hai. *Check:* `supabase_check_installed.sql` row 78 "ok". Picture Worker `aspiron-media` merge ke baad khud deploy hota hai. `supabase/functions/send-push` dobara deploy karo (Verify JWT OFF).
