# Admin panel rebuild plan (Dec 2026)

**Rule #1: no data risk.** UI only (`cx/`, `cp-dt764twzf54s5m.html`). No SQL file is changed or added, no server
function is called in a new way. Live tests and student data are untouched.

## Problems found
1. Menu: 12 departments, ~35 items marked "Soon" (AI & Automation, Refunds, Invoices…) — features that do not exist.
2. Same page in 2–3 places under different names (Test Series vs Test Series Pages vs Store items).
3. Three looks stacked on each other: `cx.css` (base) + `cx2.css` (gold) + `cx3.css` (indigo) + `acad.css` (navy, Academic pages only).
4. Live monitor → Series & history: 6 tests fail (show more, search, open old test).
5. Dead / half-built bits in modules ("Soon" cards on Home, Store, Plans…).

## New menu (7 sections, every page once, nothing "Soon")
| Section | Pages |
|---|---|
| Home | Command centre · Notifications |
| Students | All students · Verification · Access requests · Segments · Access check · Deletion requests |
| Content | Test studio · Calendar · Question bank · PYQ bank · Flash cards · Question of the day |
| Exams | Live monitor · Results · Analytics · Question reports · Integrity |
| Sales | Orders · Payments · Store · Tests page · Series page · Plans · Coupons & refer · Promotions |
| Messages | Broadcasts · Push · Doubts · Reviews · Test feedback · Social |
| Admin | Team · Roles · Activity log · Security · Storage · Billing & costs · Settings |

Routes (`#/…`) stay the same, so old links and bookmarks work.

## Phases
| # | Work | Who |
|---|---|---|
| 1 ✓ | New menu, remove every "Soon" item/card, fix Live history (6 fails) | Sonnet |
| 2 ✓ | One theme: merge 4 CSS files into `cx.css` (tokens, light + dark, one accent), smooth motion, reduce-motion | Sonnet |
| 3 ✓ | Remove dead code, simplify, update `cx/README.md` + `ADMIN_REDESIGN.md` | Sonnet |
| 4 ✓ | Security: `break_it.sql`, `admin.js`, `xss_admin_store.js`, `admin_tour.js` all pass; review of the diff | Opus |

Each phase: `admin_tour.js` (every page × phone/computer × light/dark) must pass before the next.

## Round 2 (owner's list, Dec 2026) — still UI only, no SQL, no data risk
| # | Work | Files |
|---|---|---|
| 5 ✓ | Phone + desktop polish: no logo in the phone top bar, new back/breadcrumb bar, every page fits 390 px and 1440 px | `cx/shell.js`, `cx/cx.css` |
| 6 ✓ | Test upload by copy-paste: paste → live preview side by side → fix in place → answer key → save. OCR/PDF move behind "More sources" | `cx/m-import.js`, `parser.js` |
| 7 ✓ | Payments: one ledger, status pipeline, search by name/mobile/UTR, filters, day/month totals, per-student history, CSV | `cx/m-payments.js`, `cx/m-orders.js` |
| 8 ✓ | Student profile: one page with Overview · Series & access · Tests & results · Payments · Devices · Activity, all actions in one place | `cx/m-students.js` |
| 9 ✓ | Google Drive links in folders: paste any Drive link → checked, file/folder detected, preview/open/copy, clear errors | `cx/m-tests.js` (resources) |
| 10 ✓ | Security + full test run, review, PR | Opus |

Module styles go through `AX.css(id, …)` inside the module; only phase 5 edits `cx/cx.css`.
Admin key gate: CSP hash now matches the gate script (the gate runs before the CSP meta, so it already worked; this keeps them in step).

## Round 3 — premium redesign (owner's skill pack "premium-ux-ui-design")
UI only, no SQL, no server call changed.
| # | Work | Files |
|---|---|---|
| 11 ✓ | New tokens: Inter, soft glass frame + white inset panel (computer), icon rail (tablet), mist header + floating dock (phone), dark glass theme | `cx/cx.css`, `cx/core.js` |
| 12 ✓ | Black primary pill, pastel cards (`.pc`), KPI hero, sliding black tab pill, count-up numbers, stagger / blur-in / grow motion, reduced-motion respected | `cx/cx.css`, `cx/shell.js` |
| 13 ✓ | Student profile restructured: big header with actions, 3 stat cards (score + sparkline, tests + score bars, activity), 4 pastel cards that open their tab, results + series panels | `cx/m-students.js` |
| 14 ✓ | Home: live chips, black hero KPI + pastel KPIs, pastel order/exam stats | `cx/m-home.js` |
