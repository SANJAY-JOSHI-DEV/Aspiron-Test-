# Security tests

Everything here runs against a **throw-away** PostgreSQL, never the real Supabase database. No secret is needed.

- `db/build.sh` builds the test database: Supabase stand-ins (`00`), mock tables (`01`), the exported base functions (`02`),
  every `supabase_v*.sql` in README order, then fake data (`seed.sql`). Add new SQL files to its `ORDER` list.
- `db/break_it.sql`: an attacker's attempts (signed out, student A vs B, tampered score, expired timer, live end time,
  hidden answers, rate limits, XSS payloads, direct table access, store/promo abuse, tokens, admin permissions, 2FA,
  database hardening). Every check must PASS. **Never weaken or delete a check to make it pass.**
- `db/open_findings.sql`: open findings from `SECURITY_REVIEW.md`, written as the safe behaviour (they show OPEN until fixed).
- `e2e/xss_admin_store.js`: a script payload in (almost) every text column of the test database; the owner opens every admin page and tab, and the store page is opened; the payload must never run. By hand, like `v3_xss.js`.
- `e2e/v3_xss.js`: the new student design (v3.js) with a script payload in every name, title, notice, banner, question and file; it must never run (phone and computer size). Run it by hand like the others (not in CI, to keep Actions minutes low).
- `e2e/student.js`, `e2e/admin.js`: the real pages in Chromium, every Supabase call answered by the test database.

Run locally (PostgreSQL 16 + Node 20):
```
export PGHOST=localhost PGUSER=postgres PGPASSWORD=… ; createdb breakit
PGDATABASE=breakit bash tests/db/build.sh && PGDATABASE=breakit psql -v ON_ERROR_STOP=1 -f tests/db/break_it.sql
createdb e2e && PGDATABASE=e2e bash tests/db/build.sh
(cd tests/e2e && npm ci && npx playwright install chromium) && PGDATABASE=e2e node tests/e2e/student.js && PGDATABASE=e2e node tests/e2e/admin.js
```
CI: `.github/workflows/tests.yml` on every push and pull request.
- `e2e/results.js`: v185, the Results page and the page of one series: every segment empty and with data, the countdown and bell, back, long names, phone widths and themes. `PART=main` / `PART=themes` runs one half. Run by hand (not in CI).
- `e2e/features.js`: one feature, one way to open (v3.js `FEAT`): Results from the Home quick button, the Home tile and the menu is the same page; the 3D Lab opens the same from the Library, Tools and a series page's Ultra Learning card. Run by hand (not in CI).
- `e2e/levelup.js`: v183, Level Up and My profile (four tabs for a new student, one in the middle and a Dr.; profile set-up, own photo, share card, daily box; the chosen avatar on the account, the photo never sent to others). `PART=setup,box` runs only those parts, `SHOTS=<folder>` keeps pictures. Run by hand (not in CI).
- `e2e/one_open.js`: v110, one open test per account. An attempt whose time ran out with nothing saved does not stop the next test,
  and a second test on the same phone says which test is still running (with a button back to it). Run by hand (not in CI).
- `e2e/test_txt.js`: Admin → ⋮ of a test → Download as TXT: six tick boxes, everything ticked in one file, nothing left out, the import reads the files back the same, and no request beyond loading the test once. Run by hand (not in CI).
- `e2e/pics_pdf.js`: Admin → test editor → Pictures PDF: every diagram and match table of one PDF goes into its own question by its number; unknown numbers are never guessed, the check list, Undo, and what is saved. `WIDTH=390` or `1440` runs one size. Run by hand (not in CI).
- `e2e/syllabus.js`: Admin → test editor → Details: the syllabus of a new and of an old test, its draft, a failed save, and the text the student app gets. Run by hand (not in CI).
- `e2e/more_series.js`: Admin → test editor → Details → Also add to these series: copies of a new and of an old test, a failed copy and its retry, same questions, Hindi, syllabus and times. Run by hand (not in CI).
