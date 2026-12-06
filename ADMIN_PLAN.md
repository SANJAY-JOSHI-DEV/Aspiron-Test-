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
