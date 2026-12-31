# DPDP Act 2023: what is done and what is open (checked 31 Dec 2026)

Not legal advice: a lawyer / CA should read `privacy.html`, `terms.html` and this list once.
**Dates (DPDP Rules 2025, notified Nov 2025; confirm in the Gazette):** the Board rules are already in force; consent managers
(Rule 4) from Nov 2026; **notice, consent, security, breach, retention, children and rights duties (Rules 3, 5–16, 22, 23) from 13 May 2027.**

## Done in the repository
| Duty | Where |
|---|---|
| Notice of what / why / who / how long / rights / grievance | `privacy.html` (updated 31 Dec 2026 to the real data list) |
| Consent before collection, with an age / guardian line | store welcome (mobile step, `#gok`) and email sign-up (`#sok`), both must be ticked; access-code sign-in is for students who already bought |
| Delete my account + data, withdraw request | app: Profile → More → Account deletion (`cbt_delete_request`, v101/v102); owner completes it in Admin → Deletion requests |
| Correct my data | app: Profile → Edit profile |
| No ads, no tracking, no analytics | nothing of the kind in the code (children: no behavioural monitoring) |
| Security safeguards | `SECURITY_*.md`, break-it tests in CI, encrypted backups, 2-step sign-in for the team |
| Breach plan and notice wording | `SECURITY_RUNBOOK.md` §4 |
| Retention | `privacy.html` §4 (IP hash 30 days, backups 90 days, orders as tax law needs) |

## Open: only the owner can do these
1. **Grievance Officer: name + e-mail / phone**, then show them in `privacy.html` §8 and `contact.html`. (PENDING 3.1)
2. **Legal name and address** of the business in `privacy.html` and `contact.html`. (PENDING 3.1)
3. **Lawyer / CA reads** the privacy notice, terms and the age wording. Ask especially: is a tick box enough for students under 18
   before 13 May 2027, or must a parent's consent be verified (Rule 10; educational institutions may be exempt)?
4. **Where is the Supabase project hosted** (region)? Say it in `privacy.html` §3 if the data leaves India.
5. **Retention of orders / payment records:** pick the exact period with your CA and write it in `privacy.html` §4.
6. **Run the open security items** that protect the data: PENDING 1.7 (backup login), 1.8 (old Supabase keys), 1.14 (`CRON_KEY`).
7. When Razorpay / Cashfree, Cloudflare Analytics, Resend / Zoho or Google login are switched on: add them to `privacy.html` §3.

## Open: needs code or SQL (ask Claude; each has a cost of ₹0)
- **Proof of consent:** the tick is enforced in the page, but the time and notice version are not saved on the server. Needs a small
  SQL table + RPC (owner runs it) and a break-it test.
- **"Download my data"** button (access right). Today it is by chat.
- **Parent consent for under-18s:** a flow that asks the parent's mobile number and confirms it (decide with the lawyer first).
- Google sign-in has only the "By continuing you agree" line, not a tick box (it is switched off today).
- Hindi pages under `hi/` have no privacy page yet.
