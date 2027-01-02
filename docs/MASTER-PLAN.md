# EduNova by BlackPrism — Master Plan & Live Checklist

> **This is the single source of truth.** It replaces the planning parts of
> PRODUCTION-PLAN.md, FULL-APPLICATION-CHECKLIST.md and WEB-AND-MOBILE-PRODUCTION-PLAN.md.
> Reference docs stay where they are: [ARCHITECTURE](ARCHITECTURE.md) (how it's built),
> [DEPLOYMENT](DEPLOYMENT.md) (how to run it),
> [PRICING-SHEET](PRICING-SHEET.md), [PROPOSAL-TEMPLATE](PROPOSAL-TEMPLATE.md) and
> [SALES-QUESTIONNAIRE](SALES-QUESTIONNAIRE.md) (sales templates; their pricing and scope sections still need updating to match this plan, see Section 8).
>
> **How to keep it live:** tick `[x]` when an item is *verified* (a test passes, a school
> signs off, or a store accepts the build), not just when the code is written. Put the owner in
> `@name` form and the date in `(dd Mon)`. Update **Last updated** and the **Status
> snapshot** whenever you push a change to this file.

**Last updated:** 2 Jan 2027 · **Target:** pilot school live **1 Apr 2027** (parallel run from mid-March)

### Status snapshot

| Area | State |
|---|---|
| Live demo web (schooldemo.blackprism.in) | 🟢 Up (HTTP 200, 15 Dec) |
| Live demo API (edunova-api on Render, Singapore) | 🟡 Up on the free plan, so it sleeps; awake, most pages take 0.5–0.7 s |
| Database (Supabase EduNova, Mumbai, free plan) | 🟢 Up, migrations 0001–0021 applied; free plan pauses when unused |
| Office web app (8 modules) | 🟢 Built, demo-ready |
| Parent / teacher mobile apps | 🟡 Teacher app tested on an Android phone against the live school (1 Jan 2027); parent app still to test. Teacher design: [TEACHER-MODULE.md](TEACHER-MODULE.md) |
| Online payments, messaging, Tally | 🟡 Razorpay payments and phone alerts built, waiting for keys; WhatsApp used for sign-in codes only; Tally not started |
| Security baseline | 🟡 Strong design; dependency advisories open |
| Performance | 🔴 Too slow even with one user; see B1–B3 in [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md) |

---

## 1. What we sell, in one paragraph

EduNova is a school ERP for the Siliguri belt. It covers fees with online payment, a parent app, notices that
actually arrive, and teacher attendance, all on one secure backend. Local, same-day support is available in
Bengali, Hindi and Nepali. We compete on **reliability, money correctness and local service**, not on
having the longest module list. We **export to Tally** and do not replace it.

---

## 2. Feature comparison: us vs competitors

Competitor marks come from each vendor's own pages, as collected in *School ERP competitor research
and MVP plan* (Dec 2026). ✅ = has it · — = not seen. EduNova columns: **Today** = in the current code;
**Plan** = phase in which we ship it (P1 = April 2027).

| # | Module | Vawsum | Entab | Teachmint | Tachy | TechnoDG | **EduNova today** | **EduNova plan** |
|---|---|---|---|---|---|---|---|---|
| 1 | Student records, guardians, promotion | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ Built (CRUD, enrolment, promotion, CSV import, guardian links + consent) | P1: Excel import, documents |
| 2 | Fees: heads, structures, concessions, receipts | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 Built for manual collection (gapless receipts, reversals, daybook, outstanding) | P1: instalments, fines, defaulters, reminders |
| 3 | Online fee payment (UPI/cards) + reconciliation | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 Built with Razorpay Route (webhook-confirmed, one receipt), not switched on yet; no nightly reconciliation | **P1** |
| 4 | Parent app with sibling switcher | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 Built (app and website), not yet in the stores | **P1** |
| 5 | Notices: push/WhatsApp/SMS, read receipts, search | ✅ | ✅ | ✅ | — | — | 🟡 In-app notices with targeting + read receipts; phone alerts built, need the Firebase key | P1: push/WA/SMS, delivery status, search, attachments |
| 6 | Student attendance, teacher app, absence alerts | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 Web register, corrections, reports, teacher app with offline register, absence alerts built | P1: teacher app (offline), parent alerts |
| 7 | Admin dashboard & reports | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ Dashboard, daybook, outstanding, attendance report, fee and attendance trends with Excel | |
| 8 | Tally export | — | — | — | — | ✅ | ⚪ | **P1** |
| 9 | Exams, grading, report cards (CBSE/ICSE/WBBSE) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 Exams, bounded marks, moderation, publish, result snapshots; no PDFs | P2: report-card PDFs, admit cards |
| 10 | Homework & diary | ✅ | — | ✅ | — | — | ✅ Built (files, seen by families) | P2 |
| 11 | Timetable & substitutions | ✅ | ✅ | — | — | ✅ | ✅ Built (clash checks, cover from approved leave) | P2 |
| 12 | Certificates (TC, bonafide, ID) | ✅ | — | — | ✅ | — | ✅ Transfer, bonafide and student ID cards, with a register | P2: staff cards, requests from parents |
| 13 | Compliance exports (UDISE+, APAAR, CBSE LOC, Banglar Shiksha) | — | — | — | ✅ (no Banglar Shiksha) | — | ⚪ | P2, **incl. Banglar Shiksha (nobody advertises it)** |
| 14 | Principal / owner analytics | — | ✅ | — | — | — | ⚪ | P2 |
| 15 | Admissions CRM & online forms | ✅ | ✅ | — | — | — | ⚪ | P3 |
| 16 | Staff, leave, payroll | ✅ | ✅ | — | — | ✅ | 🟡 Staff records and leave; no payroll | P3 |
| 17 | Transport & bus tracking | ✅ | ✅ | — | — | — | ⚪ | P3 |
| 18 | School website | ✅ | — | — | — | ✅ | ⚪ | P3 |
| 19–22 | Library, inventory, hostel/visitors, LMS | ✅ | partly | LMS | — | partly | ⚪ | P4 |
| 23 | Fee instalment credit / autopay | — | — | ✅ | — | — | ⚪ | P4 (via gateway partner) |
| 24 | Biometric/RFID, multi-branch | ✅ | ✅ | — | — | — | 🟡 Multi-tenant ready (tenant isolation in DB) | P4 |

**Pricing and presence**

| | Vawsum | Entab | Teachmint | Tachy | TechnoDG | Fee gateways (Qfix, Easebuzz…) | **EduNova** |
|---|---|---|---|---|---|---|---|
| Published price | No (quote) | No | Free tier + quote | ₹49/₹99/₹199 per student/yr | No (custom) | Free software, earn on MDR | **Yes, published** (Section 8) |
| Local Siliguri team | Yes | No | No | No (remote) | Yes | No | **Yes** |
| Known complaints | Late notices, "Something went wrong", no search, fee-payment distrust | Sibling accounts vanish, slow attachments (iOS 3.7★) | UI churn, weak support | Remote only | Custom per school, slow to improve | Failed-but-debited payments | — |

---

## 3. Where we are best (honest version)

**What we can claim today (true in the current code):**

1. **Money correctness.** Receipt numbers are gapless and enforced by a locked counter in the database. Payments are immutable (a trigger blocks edits). A reversal is its own document (REV/), not a deletion. Exact decimal money is used everywhere. Most competitors' complaints are about money, and this is the hardest part to get right.
2. **Data isolation and audit.** Each school's data is isolated by Postgres row-level security under a non-bypass role. Every write is audited with who and when, and the audit log is append-only. Teachers see only their sections and parents only their children; this is enforced on the server, not just hidden in the UI.
3. **Security built in from day one.** Argon2id passwords, 2-factor (TOTP + recovery codes), lockout and rate limits, hashed session tokens, httpOnly/Secure cookies, forced password change, and DPDP consent and data-subject-request records.
4. **Transparent price + local team.** Only Tachy publishes prices, and Tachy has no local team.

**What we can claim after Phase 1 (only once the checklist proves it):**

| Their known complaint | Our answer | Proven by checklist item |
|---|---|---|
| Notices arrive hours late | Push → WhatsApp → SMS fallback with per-parent delivery and read status | R1-MSG-* |
| "Something went wrong" | Sentry on every surface, offline-tolerant apps, release only after a pilot week | R0-OPS-*, R1-APP-* |
| Can't search messages | Full-text search across notices | R1-NOT-2 |
| Sibling accounts break | One guardian login, child switcher, sibling isolation tests | R1-PAR-* |
| Failed-but-debited payments | Webhook-driven receipts, nightly reconciliation, parent sees status and refund date | R1-PAY-* |
| Slow support | Same-day, in person, in Bengali/Hindi/Nepali | Commercial |

**Do not claim yet:** "data stays in India" (the API is hosted in Singapore; see decision D5), feature parity,
report cards, or mobile apps.

---

## 4. Who uses it and how (use cases)

| Role | Device | How often | Their main jobs |
|---|---|---|---|
| **Owner / trustee** | Phone (web), occasionally laptop | Weekly | See collections and dues; approve price, concessions policy, and the contract |
| **Principal** | Laptop + phone | Daily | Dashboard; publish notices; approve result publication; attendance overview |
| **Office admin** | Desktop (office) | All day | Admissions to records, enrolment, promotion, setup, user accounts, imports |
| **Accountant** | Desktop | Daily, with peaks at due dates | Fee structures, concessions, counter collection, receipts, reversals, daybook, defaulters, Tally export, reconciliation queue |
| **Teacher** | Phone (app), sometimes classroom PC | Every morning + during exams | Mark attendance, class notices, enter marks |
| **Parent / guardian** | Phone (app, or web link from WhatsApp) | A few times a week; peaks at fee deadlines | Pay fees, download receipts, read notices, see attendance and results, switch between children |
| **Student** | Phone/web | Occasionally | Notices, own attendance and results (read only) |
| **BlackPrism support** (superadmin) | Laptop | On request | Onboard a school, run imports, investigate issues. Audited; no silent access to data |

### Key use cases (each must pass before Phase 1 sign-off)

**UC-1 Parent pays a fee (the most important flow).**
Parent gets a WhatsApp reminder → taps the link (app or web) → sees the child's dues with the breakdown and any convenience fee → pays by UPI →
the gateway **webhook** (not the browser redirect) creates exactly one receipt → the parent gets the receipt on WhatsApp/push
within 60 seconds → the accountant sees it in the daybook. *If the UPI app says "debited" but the webhook is late:* the parent
sees "Pending, we're confirming with the bank", never "Failed". The nightly reconciliation resolves it or sends it to the office queue.

**UC-2 Teacher marks attendance.**
At 9:00 the teacher opens the app and their sections are listed. Everyone is "Present" by default; they tap the absentees and Submit. With no network
it saves a draft and syncs later. If someone else has edited the register since, the teacher is shown the conflict and must confirm, and
nothing is overwritten. Absent students' guardians get an alert within 5 minutes. Corrections after the edit window need
the `attendance.correct` permission and are audited.

**UC-3 Principal sends a notice.**
The principal writes the notice, targets it (whole school, classes or sections), attaches a PDF and publishes. The admin screen shows sent, delivered and read
per parent, plus a list of failures (wrong number, no app) to fix. Goal: 95% of parents reached in 5 minutes.

**UC-4 Accountant closes the day.**
The accountant opens the daybook (counter and online totals by mode), clears the reconciliation queue (gateway vs receipts vs
settlement), exports the day's Tally XML and imports it into Tally. The export ledger stops the same day being exported twice.

**UC-5 Office onboards a school.**
The office uploads Excel files for students, guardians, fee structures and opening dues. A dry run shows errors as a downloadable
workbook; the office fixes them and imports again. Reconciliation counts (rows in vs rows out) are signed by the school. Done in under one working day.

**UC-6 Guardian with siblings.**
One phone number is linked to two children (from the office's verified guardian links). After OTP login the guardian sees both
children and switches between them. Nothing from another family is ever visible, and a test proves it.

**UC-7 Year-end promotion.**
The office previews the promotion (pass, detain, leave), commits it in one transaction, and the new session opens. Fee history stays attached
to the previous session.

---

## 5. Secure: requirements

### Already in place ✅
- Tenant isolation through Postgres RLS under a non-bypass `erp_app` role; tenant tests in CI
- RBAC with 26 permissions and 6 roles, plus row scope (all / sections / enrolments) checked on the server
- Argon2id passwords, TOTP 2FA + recovery codes, lockout, per-IP login rate limit, forced password change
- Opaque session tokens stored as SHA-256 hashes; cookies httpOnly + Secure + SameSite=Lax; HSTS, nosniff, frame-deny
- Immutable payments, gapless receipts, bounded marks, locked exams (DB-enforced)
- Append-only audit log with actor; DPDP consent and data-subject-request tables
- Production refuses to boot without SMTP or secure cookies

### Must add (tracked in the checklist)
- Patch runtime dependency advisories (fastify, nodemailer, zod, fast-uri, vue): **R0-SEC-1**
- API Content-Security-Policy: **R0-SEC-2**
- Mobile bearer tokens in Keychain/Keystore, device list with revoke, short-lived payment confirmation: **R1-AUTH-***
- Parent phone OTP: rate-limited, only for numbers on a verified guardian link: **R1-AUTH-2**
- Gateway webhook signature verification, idempotency on provider event IDs, amounts fixed on the server: **R1-PAY-***
- Private file storage with signed, expiring URLs; file type and size limits: **R1-NOT-3**
- Secrets only in host env vars; key rotation runbook; off-site backups + restore drill: **R0-OPS-***
- Verifiable parental consent before the DPDP Rule 10 deadline (≈ May 2027): **R1-DPDP-***
- External penetration test before the first real school's data goes in: **R1-GATE-7**

---

## 6. Fast: performance targets

These are targets until they are measured. Each target has a checklist item that proves it.

| Measure | Target | How we hit it |
|---|---|---|
| API read p95 (lists, dues, register) | **< 300 ms** at 200 concurrent users | Indexed queries, pooled connections (session pooler), no N+1, pagination |
| API write p95 (attendance submit, payment webhook) | **< 500 ms** | One transaction per request; messages sent by a background queue, not inline |
| Fee-deadline peak | **1,500 parents in 30 min** without errors | k6 load test: R0-PERF-1 |
| Web first load on 4G | **LCP < 2.5 s**, JS < 250 KB gzip | Route code-splitting, CDN (Vercel), cache headers |
| App cold start on a low-end Android (2–3 GB RAM) | **< 2.5 s** | Small bundle, cached last data, lazy screens |
| Receipt after successful UPI | **< 60 s** | Webhook → receipt → push/WhatsApp queue |
| Notice delivery | **95% of parents < 5 min** | Push first; WhatsApp/SMS fallback; queue workers |
| Availability | **99.5%** monthly during school hours | Health checks, uptime alerts, paid (non-sleeping) instances, rollback runbook |

> Hosting note: the API runs in Render **Singapore**, and North Bengal users add a network round-trip. If p95 misses the
> target, or schools require India residency, move the API and DB to Mumbai (decision D5).

---

## 7. Architecture (decided)

One backend serves three front doors. Every school is a tenant in one database.

```
 Office web (Vue 3)      Parent web portal (Vue, PWA)     Parent + Teacher app (Android/iOS)
        │ cookie session          │ cookie session              │ bearer token (Keychain/Keystore)
        └────────────────┬────────┴─────────────────────────────┘
                 Fastify API  /v1  (Zod-validated, OpenAPI)
                         │
     Postgres (Supabase) + RLS ── Storage (private) ── Job queue (pg-boss)
                         │                                  │
      Payment gateway webhooks             Push (FCM/APNs) · WhatsApp · SMS (DLT)
                                           Tally XML export · Sentry · uptime
```

Keep Vue + Fastify + Postgres; the research PDF's React/NestJS suggestion is rejected because a rewrite would use up
the launch window. Mobile framework is decision **D1** (Flutter if a Flutter developer is on the team, otherwise
Capacitor wrapping the Vue app). It is one app with parent and teacher roles.

---

## 8. Decisions needed (owner: founder)

- [x] **D1** Mobile framework: **Flutter** (founder writes Flutter; Flutter 3.41 installed locally) (15 Dec)
- [x] **D2** Team Dec–Mar: **founder + Claude**, so the cut order in Section 10 applies (15 Dec)
- [x] **D3** Money flow: **platform split (Razorpay Route)**, with each school as a linked account; needs Razorpay approval of the Route use case (15 Dec)
- [x] **D4** Pricing is kept out of the apps; the sales docs are left as they are for now (15 Dec)
- [x] **D5** Hosting: DB is already in **Supabase Mumbai (ap-south-1)**; API stays on **Render free (Singapore)** for the demo and **moves to India (AWS or similar)** when the first school signs (15 Dec)
- [x] **D6** Parent login: **WhatsApp OTP**, with SMS as fallback (15 Dec)
- [x] **D7** Launch languages: **English, Bengali, Hindi, Nepali** (15 Dec)
- [x] **D11** White-label at launch: **level 1 only**: school branding (logo, colours, name, receipt header) inside the shared EduNova app and portal. Own domains and per-school store apps come later. A per-school iOS app must be submitted from the school's own Apple account (App Review guideline 4.2.6) (15 Dec)
- [x] **D12** WhatsApp sender: **one BlackPrism number**, with the school name in every template (15 Dec)
- [x] **D13** Repo stays **public**, including the business docs (founder's call) (15 Dec)
- [x] **D10** Backend shape: **modular monolith + background workers** (payments, messaging); split into services only when load or team size demands it (15 Dec)
- [ ] **D8** Tea leaf-intake product: later, or now (it competes for the same developers)
- [ ] **D9** Pilot school(s) chosen from the prime leads

---

## 9. Live checklist

Legend: `[x]` done and verified · `[ ]` open · **🔒** security · **⚡** performance · **⛔** blocks go-live

### Release 0: make the current core dependable (now → early Jan)

**Live demo**
- [x] Web deployed on Vercel at schooldemo.blackprism.in (HTTP 200, 15 Dec)
- [x] API deployed on Render; demo data seeded in Supabase (login verified earlier)
- [x] ⛔ **R0-LIVE-1** Un-suspend the Render API service and confirm `/health` returns 200
- [ ] R0-LIVE-2 Upgrade Render to a non-sleeping paid plan before any school demo
- [x] R0-LIVE-3 Push the merged `main` to GitHub so Vercel/Render deploy from the same commit

**Security**
- [ ] 🔒⛔ **R0-SEC-1** Patch runtime advisories (API: fastify, nodemailer, zod, fast-uri; web: vue); `npm audit --omit=dev` clean in CI
- [ ] 🔒 **R0-SEC-2** API CSP enabled and tested
- [ ] 🔒 R0-SEC-3 Rotate the demo passwords and secrets used while setting up; document the rotation steps

**Quality**
- [x] API 208 tests, web 28 tests, schema/tenant smoke tests pass; lint and builds clean
- [ ] R0-QA-1 All Playwright journeys green (exam journey expects an admission number the table doesn't show)
- [ ] R0-QA-2 WCAG AA: fix contrast and unnamed controls; axe suite green in CI

**Ops**
- [ ] R0-OPS-1 Sentry on web and API, with alert routing to a phone
- [x] R0-OPS-2 Uptime monitor on web + `/health`
- [ ] ⛔ R0-OPS-3 Off-site backup + **restore drill**, with recovery time and data-loss window recorded
- [ ] R0-OPS-4 Incident + rollback runbook
- [x] ⚡ **R0-PERF-1** Load test (fee deadline, attendance burst, result publish). Done 2 Jan 2027 with our own script, not k6. With the server beside the database, at half a processor: p95 0.15 s or less to read, 0.13 s to save a register, no errors. On today's free hosting the targets are not met: p95 2 s to save a register. Figures in `LAUNCH-CHECKLIST.md`

**Docs**
- [ ] R0-DOC-1 README/ARCHITECTURE match the code (CI exists, email wired, staff leave not built)

### Release 1: Phase 1 MVP (Jan → mid-Mar), pilot live 1 Apr

**External tasks with long lead times (start this week)**
- [x] R1-EXT-1 D-U-N-S number for BlackPrism
- [x] R1-EXT-2 Google Play **organisation** developer account (avoids the 12-tester/14-day rule for personal accounts); confirmed by founder (15 Dec)
- [ ] R1-WL-1 `tenant_branding` (logo, colours, display name, receipt header/signature) + web theming + Flutter app loads branding after school selection/login
- [ ] R1-WL-2 Receipts, notices, emails and WhatsApp templates carry the school's name and logo
- [ ] R1-EXT-3 Apple Developer Program (organisation)
- [ ] R1-EXT-4 Firebase project; APNs key uploaded
- [ ] R1-EXT-5 Gateway onboarding for BlackPrism + first school's settlement account (D3)
- [ ] R1-EXT-6 WhatsApp Business account; utility + authentication templates approved
- [ ] R1-EXT-7 SMS DLT entity + templates registered
- [ ] R1-EXT-8 Lawyer review: privacy policy, school data-processing agreement, terms

**Auth & API for mobile**
- [ ] 🔒 R1-AUTH-1 Mobile token sessions (same hashed session table, `client=mobile`, device id); list/revoke devices
- [x] 🔒 R1-AUTH-2 Parent phone OTP login, only for numbers on a verified guardian link (D6)
- [ ] R1-AUTH-3 `device` table (FCM token, platform, app version); force-upgrade check
- [ ] R1-API-1 `/v1` prefix + OpenAPI generated from Zod; contract check in CI
- [x] 🔒 R1-API-2 Guardian read APIs (children, dues, receipts, notices, attendance, results) + sibling/cross-family isolation tests

**Fees v2**
- [x] R1-FEE-1 Multiple instalments with due dates per structure
- [x] R1-FEE-2 Fine rules (flat/per day, cap) with approved waiver
- [x] R1-FEE-3 Partial payments; session rollover of dues tested
- [x] R1-FEE-4 Defaulter list (print + export) and one-click reminders with preview, opt-out and delivery results

**Online payments**
- [x] 🔒 R1-PAY-1 Server-side gateway order tied to an invoice; amount fixed on the server; convenience fee shown before paying
- [x] 🔒⛔ R1-PAY-2 Webhook: signature verified, provider event id unique, out-of-order safe, **exactly one receipt**
- [ ] R1-PAY-3 Pending/failed/succeeded/refunded states visible to parent and office
- [ ] ⛔ R1-PAY-4 Nightly reconciliation (gateway ↔ settlement ↔ receipts) + office resolution queue
- [ ] R1-PAY-5 Tested: failed-but-debited, duplicate webhook, timeout, refund, partial refund

**Messaging & notices**
- [x] R1-MSG-1 Job queue + message/delivery-attempt model (the `alert` table is the queue; pg-boss was not needed)
- [x] ⚡ R1-MSG-2 Push → WhatsApp fallback with retries, quiet hours, per-recipient status (no SMS for now)
- [x] R1-MSG-3 Receipt and absence messages from templates (built; waiting for Meta's approval)
- [x] R1-NOT-1 Admin delivery/read dashboard with a failed-delivery fix list
- [ ] R1-NOT-2 Full-text notice search (Postgres)
- [ ] 🔒 R1-NOT-3 Attachments in private storage, signed URLs, type/size limits

**Apps (D1)**
- [ ] R1-APP-1 Parent: login, child switcher, dues, pay, receipts, notices, attendance, account deletion
- [x] R1-APP-2 Teacher: assigned sections, attendance with offline draft + conflict confirm, class notices, marks entry
- [ ] R1-APP-3 Parent web portal (same features as R1-APP-1, mobile-first, opens from payment links)
- [ ] R1-APP-4 Sentry in apps; tested on a low-end Android device and a current iPhone
- [ ] ⚡ R1-APP-5 Cold start and LCP measured against Section 6
- [ ] R1-APP-6 Play closed testing → production; TestFlight → App Review (reviewer account, privacy labels, data safety form)

**Accounts & onboarding**
- [ ] R1-TAL-1 Tally XML export of receipts and reversals + export ledger (no double export). **Needs a pilot accountant's sample file**
- [x] R1-IMP-1 `.xlsx` import (students, guardians, marks, fee structures, opening dues): mapping, dry run, error workbook (2 Jan)
- [x] R1-DASH-1 Dashboard: collection trend, dues, attendance summary, exports

**Privacy (DPDP)**
- [ ] 🔒 R1-DPDP-1 Guardian consent capture + withdrawal in app/portal (uses `consent_record`)
- [ ] 🔒 R1-DPDP-2 Retention/deletion process; data-subject requests handled end to end

**Go-live gate** (all must be ticked before the pilot goes live)
- [ ] ⛔ R1-GATE-1 Pilot's full student list + fee structure imported and reconciled in ≤ 1 working day
- [ ] ⛔ R1-GATE-2 Real low-value UPI payment on Android **and** iOS → correct school settlement, one receipt, message < 60 s
- [ ] ⛔ R1-GATE-3 Accountant imports a real daily Tally file; totals match the daybook and bank
- [ ] ⛔ R1-GATE-4 Notice reaches 95% of parents in < 5 min on pilot traffic
- [ ] ⛔ R1-GATE-5 One full billing cycle run in parallel, zero unexplained differences, **written school sign-off**
- [ ] ⛔ R1-GATE-6 Privacy policy, processing agreement, support terms published
- [ ] 🔒⛔ R1-GATE-7 External penetration test; criticals/highs fixed

### Release 2: academics & compliance (Apr → Jun 2027)
- [ ] R2-1 Grading/weighted terms, report-card PDFs, admit cards (CBSE/ICSE/WBBSE layouts approved by the school)
- [x] R2-2 Homework/diary with attachments and parent acknowledgement
- [x] R2-3 Timetable + substitutions with conflict checks
- [x] R2-4 TC, bonafide, ID cards with approval and audit
- [x] R2-5 UDISE+, APAAR and CBSE records (from the official forms)
- [ ] R2-5b **Banglar Shiksha** (needs a sample from a school)
- [ ] R2-6 Principal analytics

### Release 3: operations (Jul → Sep 2027)
- [ ] R3-1 Admissions enquiry CRM + online application with payment
- [x] R3-2 Staff attendance, leave, self-service
- [ ] R3-3 Payroll (after statutory sign-off with an accountant)
- [ ] R3-4 Transport routes/fees, then GPS tracking (after a provider contract)
- [ ] R3-5 School website tied to notices and admissions

### Release 4: wider parity, ordered by what paying schools ask for (Oct → Dec 2027)
- [ ] R4-1 Library · R4-2 Inventory/expenses → Tally · R4-3 Hostel, infirmary, visitors, gate pass
- [ ] R4-4 LMS · R4-5 Instalment credit/autopay via gateway partner · R4-6 Biometric/RFID · R4-7 Multi-branch groups

### Commercial (in parallel, starting now)
- [ ] C-1 Call the ~22 unchecked schools and the prime leads (St. Xavier's, Nirmala Convent, Sri Sri, St. Michael's boys, Siliguri Model High, Wheaton); log the results in the lead tracker
- [ ] C-2 Pick 1–2 pilot schools (D9); collect the fee schedule, a receipt sample, a Tally sample, the student sheet and notice templates
- [ ] C-3 Interview office staff, the accountant, teachers and parents separately before finalising screens
- [ ] C-4 Update PRICING-SHEET, PROPOSAL-TEMPLATE and SALES-QUESTIONNAIRE to match D4 and this scope
- [ ] C-5 Demo script built on UC-1…UC-7, using the competitor complaints in Section 3

---

## 10. If time or people run short (cut order)

Never cut: payment correctness, reconciliation, consent and privacy, security items.
Cut or postpone in this order: (1) Tally export → manual CSV for the pilot, (2) notice attachments,
(3) the teacher app (teachers use the responsive web register), (4) iOS (Android first, iOS in April–May).

## 11. Effort

Release 1 is about 28–32 developer-weeks with Flutter or about 25–28 with Capacitor, so roughly 2.5 full-time developers for
the 13 weeks to mid-March. Re-estimate once D1, D2 and D9 are answered.
