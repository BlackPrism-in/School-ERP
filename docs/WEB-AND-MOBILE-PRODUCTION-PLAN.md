> **Superseded (15 Dec 2026):** the current plan and live checklist are in [MASTER-PLAN.md](MASTER-PLAN.md). This file is kept for history.

# EduNova: production web and Android/iOS plan

_15 Dec 2026. Built from the files added to `docs/` (competitor research and MVP plan, Siliguri market research, lead tracker, full application checklist, pricing sheet, proposal template, sales questionnaire), read against the code in this repository. Read it alongside [FULL-APPLICATION-CHECKLIST.md](FULL-APPLICATION-CHECKLIST.md). That file is the task list; this one covers the decisions, the mobile architecture, the effort, and where the documents disagree._

## 1. What the documents say, in short

- **Market.** About 60–75 private board-affiliated schools in the Siliguri belt. Vawsum holds about 26 of them. Tachy already publishes ₹49/₹99/₹199 per student per year. About a dozen schools show no ERP at all; the prime leads are St. Xavier's, Nirmala Convent, Sri Sri Academy, St. Michael's (boys), Siliguri Model High and Wheaton. About 22 more were never checked. The lead tracker lists 93 schools, 21 tea entries and 41 factories, and no outreach has been logged yet.
- **The selling point is reliability, not modules.** Competitors are criticised for notices that arrive late, "Something went wrong" errors, no message search, broken sibling accounts, and payments that fail but still debit the parent. The new Phase 1 is built to answer exactly those complaints.
- **New Phase 1 scope for April 2027:** student records, fees with instalments, fines and a defaulter list, **online payment with reconciliation**, a **parent app**, **notices with push/WhatsApp/SMS, delivery status and search**, a **teacher app** for attendance, an admin dashboard, **Tally export** and **Excel onboarding**. Exams and report cards are moved to Phase 2.
- **Revenue model:** per-student tiers (Core ₹60, Standard ₹100, Complete ₹160, minimum ₹30,000 a year), plus an optional disclosed convenience fee of ₹10–15 on each online payment.

## 2. Where the documents conflict (settle these before you sell)

| # | Conflict | Effect | Recommendation |
|---|---|---|---|
| 1 | The research PDF proposes **React/Next.js + NestJS + AWS Mumbai**. The repo is **Vue 3 + Fastify + Supabase**, hosted on Render (Singapore) and Vercel. | A rewrite would use up the whole runway before April. | Keep the current stack, as the checklist also says. The fees, RLS and audit core is the hard part and it already works. |
| 2 | The PDF tells schools that **"data stays in India"**. The Render API runs in **Singapore**, and the Supabase region still has to be confirmed. | You would be making a false claim in a sales pitch. DPDP does not generally require data to stay in India, but schools may ask. | Either stop making the claim, or move to Indian hosting before the pilot (Supabase `ap-south-1` Mumbai plus an API host in Mumbai, e.g. AWS/Railway/Fly). See Q5. |
| 3 | [PRICING-SHEET.md](PRICING-SHEET.md) charges **₹40k–₹2L for implementation** and quotes the gateway, messaging and mobile apps **separately**. The PDF puts **setup free** and includes the **gateway, messaging and parent app in Core ₹60**. | Two incompatible price lists. | Choose one (Q4). Then rewrite the pricing sheet and section 3 of the proposal template ("Explicit exclusions") to match. |
| 4 | [SALES-QUESTIONNAIRE.md](SALES-QUESTIONNAIRE.md) §13 describes the "live-ready core" using the **old** office-only scope. | Sales would promise one product while engineering builds another. | Update it once Q1 is answered. |
| 5 | The PDF plans for **3 developers, the founder and a designer**. | All effort figures below depend on this. | Confirm the actual team (Q2). |
| 6 | The checklist records **14 failing browser tests**, and `npm audit` (run today) finds **high-severity advisories in runtime packages**: `fastify`, `nodemailer`, `zod`, `fast-uri` (API) and `vue` (web). Fixes are available. | The demo works, but it is not yet a safe baseline for real data. | Release 0 (section 5). Fix this first, because it is cheap. |

## 3. Production web application: what changes

The admin web app keeps its current shape. Phase 1 adds the following to it:

1. **Parent web portal**, served by the same Vue app with a parent role layout. Parents land here from a WhatsApp payment link without installing anything, so treat it as required, not optional. It needs: child switcher, dues, pay, receipts, notices, attendance. Mobile-first layout, installable as a PWA.
2. **Fees v2:** multiple instalments per structure, due dates, fine rules (flat or per day, with a cap and an approval to waive), partial payments, a defaulter list and printouts. The schema already has invoices and the `invoice_balance` view. Instalments become several invoices, or invoice lines with their own due dates, generated from a structure.
3. **Online payments.** These need new tables: `payment_order`, `gateway_event` (keyed on the provider event id so duplicates are ignored), `settlement` and `recon_exception`. The flow:
   - The server creates an order against an invoice, with the amount fixed on the server.
   - The parent pays through the gateway checkout (UPI intent on mobile).
   - A **webhook**, not the browser redirect, records the payment. It does this through the existing immutable-payment and gapless-receipt path, so **one receipt per successful payment** is enforced in the database.
   - A nightly reconciliation job matches gateway payments, settlements and ERP receipts, and puts every mismatch in an office queue.
   - Funds settle **directly to the school's own account**. With Razorpay that means [Route](https://razorpay.com/docs/payments/route/) linked accounts, or the equivalent in Cashfree. Route settles to linked accounts in about 2 working days, and refunds come out of the linked account's unsettled balance. The convenience-fee split and the school-as-merchant versus BlackPrism-as-platform question have to be agreed with the gateway in writing (Q3).
4. **Messaging service.** A `message`/`delivery_attempt` model with channels `push → WhatsApp → SMS`, retries, per-recipient status, quiet hours and opt-out. It needs a job runner; use Postgres-backed `pg-boss`, or a Render background worker, rather than adding Redis this early. SMS in India needs **DLT-registered** templates. WhatsApp needs Meta-approved **utility** templates. Both take days to approve, so start now.
5. **Notices:** attachments (Supabase Storage, private buckets with signed URLs), full-text search using Postgres `tsvector` (no external search engine), and a delivery/read dashboard.
6. **Tally export:** daily receipts and reversals as Tally XML vouchers, plus an export ledger so the same day can't be imported twice. This is blocked until you have a real Tally import sample from a pilot accountant.
7. **Excel onboarding:** `.xlsx` import of students, guardians, fee structures and opening dues, with column mapping, a dry run and an error workbook. It extends the existing all-or-nothing CSV import.
8. **Operations:** Sentry on web, API and mobile; uptime alerts; a backup restore drill; a k6 load test at the fee deadline; an API CSP.

## 4. Android and iOS apps

### 4.1 Framework choice

| Option | Reuses the existing code | Native feel and offline support | Effort for parent + teacher apps | When to choose it |
|---|---|---|---|---|
| **Flutter** (PDF's choice) | API only; all UI rewritten in Dart | Strong. Mature Razorpay/Cashfree SDKs, FCM, secure storage | ~6–8 dev-weeks | **Someone on the team already ships Flutter.** |
| **Capacitor wrapping the Vue app** | Most of the UI (Vue components, API client, types) | Adequate. Native push and secure storage come from plugins; offline needs extra work | ~3–4 dev-weeks | No mobile developer, and you need iOS and Android out quickly. |
| React Native / Expo | Little (would be a React rewrite) | Strong | ~7–9 dev-weeks | Don't. It combines the cost of Flutter with none of its advantages here. |

**Recommendation:** use Flutter if the PDF's statement that "the team already knows it" is true and a developer is dedicated to it (Developer 1 in the PDF). Otherwise use **Capacitor**: you get one codebase, and the parent portal (section 3.1) doubles as the app. Most of the reliability complaints competitors face come from the backend (late notices, failed payments, sibling data), not from the UI toolkit. This is Q1.

Both options use **one app with role-based navigation** (parent or teacher after login), not two store listings. That halves the store, review and release work. Split into two apps later only if schools ask for it.

### 4.2 Backend changes the apps need (needed for either framework)

- **Token sessions for mobile.** Cookies with `Domain=.schooldemo…` don't suit native apps. Add `POST /auth/mobile/login`, which returns an opaque token stored in the **same hashed `session` table** with `client='mobile'`, a `device_id` and a longer sliding expiry. It is sent as `Authorization: Bearer`, so CSRF does not apply, and it is kept in Keychain/Keystore. Validation is the same two-phase lookup, so RLS and row scope are untouched. The user can list and revoke devices.
- **Parent sign-in by phone OTP.** Most Indian parents have no school email and won't remember a password. OTP goes out over SMS (DLT) or a WhatsApp authentication template, with rate limits and lockout. The guardian's phone number must already be on a verified guardian link, and identity is never created from the OTP alone. Q6.
- **`device` table:** FCM token, platform, app version, last seen. Used for push and to force upgrades.
- **Guardian read APIs** scoped to `guardian` enrolments. The RBAC scope model already supports this, but no routes or UI exist for it yet. Add sibling-isolation tests.
- **Versioned API** (`/v1`) with an OpenAPI document generated from the existing Zod schemas, so mobile clients can be checked against it. Installed apps can't be updated the way the web app is.
- **Offline attendance (teacher):** keep a draft register on the device. Sync sends the register version it was based on, and the server rejects a stale version with 409 so the teacher sees the conflict and confirms. The register is never silently overwritten.

### 4.3 Store and compliance work (start this week; it has fixed lead times)

- **Google Play:** a *personal* account created after Nov 2023 must run a [closed test with at least 12 testers opted in for 14 continuous days](https://support.google.com/googleplay/android-developer/answer/14151465) before it can go to production. **Register as an organisation** instead (BlackPrism, which needs a D-U-N-S number, reportedly up to ~30 days). Fill in the Data safety form. Set the target audience to adults (parents and teachers), so the app is not in the Families programme.
- **Apple:** Developer Program as an organisation (same D-U-N-S number), TestFlight, App Review with a reviewer demo account, privacy "nutrition" labels and a privacy policy URL. Both stores require **in-app account deletion** (or a deletion request path). This maps onto the existing `data_subject_request` table. School fees pay for a real-world service, so they go through the payment gateway, not in-app purchase.
- **Push:** FCM for both platforms, with an APNs auth key uploaded to Firebase for iOS.
- **DPDP:** the DPDP Rules were notified in Nov 2025, and most obligations, including **verifiable parental consent** for children's data (Rule 10), take effect **18 months later, around May 2027**. ([Bar & Bench](https://www.barandbench.com/view-point/meity-notifies-final-digital-personal-data-protection-rules-2025), [Legal500](https://www.legal500.com/intelligence/india/privacy/a-closer-look-at-the-dpdp-rules-2025); reports say the government may shorten this.) Your April pilot lands just before that date. Build the guardian consent flow into Phase 1 rather than retrofitting it. The schema already has `consent_record`. Have counsel review the school processing agreement and privacy terms.

## 5. Phased plan from today (15 Dec 2026)

The target is a pilot school running in parallel by mid-March and live on **1 April 2027**. That is about **13 working weeks**, including the Christmas and New Year break.

| Weeks | Work | Effort (dev-weeks) |
|---|---|---|
| **0 (now)** | **Release 0:** patch the vulnerable dependencies, fix the 14 failing browser and a11y tests, restore drill, Sentry, API CSP. **External tasks (start now):** D-U-N-S number, Play and Apple organisation accounts, Firebase project, gateway onboarding, WhatsApp Business account and template approval, DLT registration. | 2 |
| 1–3 | Mobile auth and devices, `/v1` and OpenAPI, guardian read APIs, Fees v2 (instalments, fines, defaulters) | 5 |
| 3–6 | Gateway orders, webhooks and reconciliation queue; messaging service with delivery status | 6–7 |
| 4–9 | Parent app and portal (child switcher, dues, pay, receipts, notices, attendance); teacher app (attendance with offline drafts, class notices) | 6–8 (Flutter) / 3–4 (Capacitor) |
| 7–10 | Notice search and attachments, Tally XML export, `.xlsx` onboarding, dashboard collection and dues widgets | 4–5 |
| 10–12 | Load test; closed testing and TestFlight with pilot parents; App Review; import the pilot school's data | 2–3 |
| 12–15 | **Parallel run** for one billing cycle, then go live 1 Apr | support |

**Total: about 28–32 developer-weeks with Flutter, or about 25–28 with Capacitor.** That needs roughly **2.5 full-time developers** over 13 weeks, which matches the PDF's three developers. With fewer people, keep payment, reconciliation and consent, and push things back in this order: Tally export, notice attachments, the teacher app (teachers can use the responsive web register), and iOS (Android first, as the PDF already proposes).

Phases 2–4 (exams and report cards before the first term, admissions before October, then parity modules) follow the PDF and the checklist unchanged. Re-plan them after the pilot.

## 6. Decisions only you can make

1. **Q1: Mobile framework.** Does someone on the team actually build Flutter apps today? If not, I recommend Capacitor.
2. **Q2: Team.** Who is available from now until March: the PDF's three developers, the founder and a designer, or fewer?
3. **Q3: Gateway and money flow.** Razorpay or Cashfree? Is each school its own merchant with settlement to its own account (simplest and safest), or is BlackPrism a platform taking a split? Do you want the ₹10–15 convenience fee?
4. **Q4: Price list.** The PDF's per-student tiers with free setup, or the old pricing sheet with an implementation fee? I'll update the pricing sheet, proposal and questionnaire to match.
5. **Q5: Hosting region.** Keep Render Singapore and drop "data stays in India", or move the API and DB to Mumbai before the pilot? Which region is the Supabase project in?
6. **Q6: Parent login.** Phone OTP (recommended, but needs DLT or WhatsApp auth templates), or email and password like staff?
7. **Q7: Languages at launch.** English only, or also Bengali/Hindi/Nepali in the apps? Translating is cheap if planned now and expensive to retrofit.
8. **Q8: Other domains.** The market research suggests **tea leaf-intake** may be the more open market. Is that a separate product later, or does it compete with EduNova for the same developers this quarter?
9. **Q9: Pilot school.** Which one or two prime leads will you call first? Their fee sheet, bank details and Tally sample determine what gets built in weeks 3–10.
